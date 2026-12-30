const KNOWN_ROLES = new Set(['DETECTIVE', 'KILLER', 'SPY', 'THIEF']);

function eligibleForRewards(reason, durationSeconds, turnCount) {
  return reason !== 'PLAYER_LEFT_EXPLICIT' ||
    (Number.isFinite(durationSeconds) && durationSeconds >= 11) ||
    (Number.isSafeInteger(turnCount) && turnCount >= 2);
}

export function createMatchOps({
  stmts, transaction, resolveAuthenticatedRow, rowToUserProfile, applyMatchToProfileRow, rewards,
}) {
  const { isKnownMode, normalizeRole } = rewards;

  function reservation(matchId, seat) {
    const tx = stmts.findLedgerTx.get(`stake:${matchId}:${seat.seatNo}`);
    return tx?.kind === 'RESERVE_BET' && tx.profile_id === seat.profileId ? -tx.amount : 0;
  }

  function getReservedPot({ matchId, seats, winnerRole }) {
    if (!winnerRole || winnerRole === 'DRAW' || seats.length < 2 ||
        seats.filter(s => s.outcome === 'win').length !== 1 ||
        seats.some(s => !s.profileId || !['win', 'loss'].includes(s.outcome)) ||
        new Set(seats.map(s => s.profileId)).size !== seats.length ||
        new Set(seats.map(s => s.seatNo)).size !== seats.length) return 0;
    const stake = reservation(matchId, seats[0]);
    if (!stake || stake * seats.length > 10_000 || seats.some(seat =>
      reservation(matchId, seat) !== stake || stmts.findLedgerTx.get(`refund_${matchId}_${seat.seatNo}`)
    )) return 0;
    return stake * seats.length;
  }

  return {
    paidPot(matchId) {
      const tx = stmts.findLedgerTx.get(`pot_${matchId}`);
      return tx?.kind === 'AWARD_POT' ? tx.amount : 0;
    },
    refundableStake: reservation,
    applyEconomyAction({ sessionToken, playerId, action, amount, txId, stakeSeat, verifiedServerReceipt = false } = {}) {
      const cleanTxId = action === 'RESERVE_BET' && stakeSeat
        ? `stake:${stakeSeat.matchId}:${stakeSeat.seatNo}` : String(txId || '').trim();
      if (!cleanTxId || cleanTxId.length > 128) {
        return { ok: false, status: 400, error: 'txId обязателен для идемпотентности транзакции' };
      }

      return transaction(() => {
        const resolved = resolveAuthenticatedRow({
          sessionToken,
          playerId,
          allowAnonymousPlayerId: false,
        });
        if (resolved.protectedConflict || !resolved.row) {
          return { ok: false, status: 401, error: 'Профиль не авторизован' };
        }

        const row = resolved.row;
        if (action === 'RESERVE_BET' && (!stakeSeat || stakeSeat.profileId !== row.id ||
            stakeSeat.amount !== amount || !Number.isSafeInteger(amount))) {
          return { ok: false, status: 403, error: 'Ставка не соответствует месту активного матча' };
        }
        if (action === 'TUTORIAL_REWARD' && /^(stake:|pot_|refund_)/.test(cleanTxId)) {
          return { ok: false, status: 400, error: 'Служебный идентификатор транзакции' };
        }
        const existingTx = stmts.findLedgerTx.get(cleanTxId);
        if (existingTx) {
          const value = action === 'TUTORIAL_REWARD' && amount == null ? 500 : Math.round(Number(amount));
          const delta = action === 'RESERVE_BET' ? -value : value;
          if (existingTx.profile_id !== row.id || existingTx.kind !== action || existingTx.amount !== delta) {
            return { ok: false, status: 409, error: 'txId уже связан с другой транзакцией' };
          }
          if (action === 'REFUND_BET' && !verifiedServerReceipt) {
            return { ok: false, status: 403, error: 'Требуется серверная квитанция' };
          }
          return {
            ok: true,
            status: 200,
            idempotent: true,
            profile: rowToUserProfile(row),
          };
        }

        const nowIso = new Date().toISOString();
        let nextCash = row.cash;
        let nextTutorialClaimed = row.tutorial_reward_claimed;
        let ledgerDelta = 0;

        if (action === 'TUTORIAL_REWARD') {
          if (row.tutorial_reward_claimed) {
            return {
              ok: true,
              status: 200,
              idempotent: true,
              profile: rowToUserProfile(row),
            };
          }
          ledgerDelta = 500;
          nextCash = row.cash + ledgerDelta;
          nextTutorialClaimed = 1;
        } else if (action === 'RESERVE_BET') {
          const bet = Math.round(Number(amount) || 0);
          if (bet <= 0 || bet > 10_000) {
            return { ok: false, status: 400, error: 'Некорректная сумма ставки' };
          }
          if (row.cash < bet) {
            return { ok: false, status: 409, error: 'Недостаточно монет для ставки' };
          }
          ledgerDelta = -bet;
          nextCash = row.cash - bet;
        } else if (action === 'AWARD_POT') {
          return {
            ok: false,
            status: 403,
            error: 'Выплата банка выполняется только атомарно при фиксации результата матча',
          };
        } else if (action === 'REFUND_BET') {
          if (!verifiedServerReceipt) {
            return {
              ok: false,
              status: 403,
              error: 'Начисление без подтверждённой серверной квитанции запрещено',
            };
          }
          const val = Math.round(Number(amount) || 0);
          if (val <= 0 || val > 10_000) {
            return { ok: false, status: 400, error: 'Некорректная сумма начисления' };
          }
          ledgerDelta = val;
          nextCash = row.cash + val;
        } else {
          return { ok: false, status: 400, error: 'Неизвестный тип операции' };
        }

        stmts.insertLedgerTx.run(cleanTxId, row.id, action, ledgerDelta, nowIso);
        stmts.updateCashAndTutorial.run(nextCash, nextTutorialClaimed, nowIso, row.id);
        const updated = stmts.findProfileById.get(row.id);

        return {
          ok: true,
          status: 200,
          idempotent: false,
          profile: rowToUserProfile(updated),
        };
      });
    },

    recordMatchResult(params = {}) {
      const matchId = String(params.matchId || '').trim();
      if (!matchId) {
        return {
          ok: false,
          status: 400,
          code: '22023',
          error: 'Античит: matchId обязателен для фиксации результата матча',
        };
      }

      if (!isKnownMode(params.mode)) {
        return {
          ok: false,
          status: 400,
          code: '22023',
          error: `Античит: неизвестный режим матча (${params.mode})`,
        };
      }

      const rawRole = normalizeRole(params.role);
      if (!KNOWN_ROLES.has(rawRole)) {
        return {
          ok: false,
          status: 400,
          code: '22023',
          error: `Античит: неизвестная роль игрока (${params.role})`,
        };
      }

      if (
        params.resultSource !== 'server' &&
        (params.durationSeconds === undefined ||
          params.durationSeconds === null ||
          !Number.isFinite(Number(params.durationSeconds)) ||
          Number(params.durationSeconds) <= 10)
      ) {
        return {
          ok: false,
          status: 400,
          code: 'P0001',
          error: 'Античит: подозрительная длительность матча. Матч не может завершиться быстрее 11 секунд.',
        };
      }

      return transaction(() => {
        let targetRow = null;
        if (params.internalServerCall === true && params.resultSource === 'server' && params.playerId) {
          targetRow = stmts.findProfileById.get(String(params.playerId).trim());
        } else {
          const resolved = resolveAuthenticatedRow({
            sessionToken: params.sessionToken,
            playerId: params.playerId,
            allowAnonymousPlayerId: false,
          });
          if (resolved.protectedConflict || !resolved.row) {
            return { ok: false, status: 401, error: 'Требуется токен сессии для записи результата матча' };
          }
          targetRow = resolved.row;
        }

        if (!targetRow) {
          return { ok: false, status: 404, code: 'P0002', error: 'Профиль агента не найден' };
        }

        if (params.requireSeatProfileMatch) {
          if (!params.seatProfileId) {
            return { ok: false, status: 403, error: 'Гостевое место не привязано к профилю' };
          }
          if (params.seatProfileId !== targetRow.id) {
            return { ok: false, status: 403, error: 'Чужое место матча не может быть записано в этот профиль' };
          }
        }

        const applied = applyMatchToProfileRow(targetRow,
          eligibleForRewards(params.finishReason, params.durationSeconds, params.turnCount)
            ? params : { ...params, competitive: false });
        return { ...applied, status: applied.status || 200 };
      });
    },

    recordFinalizedServerMatch(matchResult, { isTvParty = false } = {}) {
      if (!matchResult || !Array.isArray(matchResult.seats)) {
        return [];
      }

      return transaction(() => {
        const { matchId } = matchResult;
        const eligible = eligibleForRewards(matchResult.reason, matchResult.durationSeconds, matchResult.turnCount);
        const pot = eligible ? getReservedPot(matchResult) : 0;
        // При ничьей, отмене или неполном банке возвращаем только реальные списания.
        if (!pot && !stmts.findLedgerTx.get(`pot_${matchId}`)) {
          for (const seat of matchResult.seats) {
            const amount = reservation(matchId, seat);
            const txId = `refund_${matchId}_${seat.seatNo}`;
            if (!amount || stmts.findLedgerTx.get(txId)) continue;
            const row = stmts.findProfileById.get(seat.profileId);
            if (!row) continue;
            const now = new Date().toISOString();
            stmts.insertLedgerTx.run(txId, row.id, 'REFUND_BET', amount, now);
            stmts.updateCashAndTutorial.run(row.cash + amount, row.tutorial_reward_claimed, now, row.id);
          }
        }
        if (!matchResult.winnerRole) return [];
        const boundProfileIds = matchResult.seats
          .map((s) => s.profileId)
          .filter(Boolean);
        const uniqueProfiles = new Set(boundProfileIds);
        const isSelfPlay = uniqueProfiles.size < boundProfileIds.length;

        const outcomes = [];
        for (const seat of matchResult.seats) {
          if (!seat.profileId || seat.outcome === 'annulled') continue;
          const row = stmts.findProfileById.get(seat.profileId);
          if (!row) continue;

          const applied = applyMatchToProfileRow(row, {
            matchId: matchResult.matchId,
            mode: matchResult.mode,
            role: seat.role,
            winnerRole: matchResult.winnerRole,
            outcome: seat.outcome,
            isWinner: seat.outcome === 'win',
            durationSeconds: matchResult.durationSeconds,
            finishedAt: matchResult.finishedAt,
            finishReason: matchResult.reason,
            seatNo: seat.seatNo,
            isOnline: !isTvParty,
            isTvParty: Boolean(isTvParty),
            isFlawless: Boolean(seat.isFlawless),
            shiftsCount: seat.shiftsCount,
            resultSource: 'server',
            competitive: eligible && !isSelfPlay,
          }, pot);
          if (!applied.ok) throw new Error(applied.error);
          outcomes.push({ seatNo: seat.seatNo, profileId: seat.profileId, ...applied });
        }
        return outcomes;
      });
    },
  };
}
