import { randomUUID } from 'node:crypto';

function safeJsonParse(raw, fallback) {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function createMatchStats({ stmts, achievements, rewards }) {
  const { createDefaultDetailedStats, evaluateAchievements, migrateProfileStats } = achievements;
  const {
    calculateMatchCashReward, calculateMmrDelta, clampMatchDuration, getLocalMatchRank,
    normalizeMode, normalizeRole, resolveMatchOutcome,
  } = rewards;

  function rowToUserProfile(row) {
    const historyRows = stmts.selectHistory.all(row.id);
    const recentMatches = historyRows.map((h) => ({
      id: h.id,
      matchId: h.match_id,
      ...(h.seat_no !== null && h.seat_no !== undefined ? { seatNo: h.seat_no } : {}),
      ...(h.outcome ? { outcome: h.outcome } : {}),
      mode: h.mode,
      winnerRole: h.winner_role,
      role: h.role,
      isWinner: Boolean(h.is_winner),
      mmrDelta: h.mmr_delta,
      durationSeconds: h.duration_seconds,
      createdAt: h.created_at,
    }));

    const drawsCount = historyRows.filter((h) => h.outcome === 'draw').length;
    const totalWins = (row.wins_detective || 0) + (row.wins_maniac || 0) + (row.wins_operative || 0);
    const totalLosses = Math.max(0, (row.matches_played || 0) - totalWins - drawsCount);

    return migrateProfileStats({
      id: row.id,
      nickname: row.agent_name,
      agentName: row.agent_name,
      avatar: row.avatar_id || 'c1',
      avatarId: row.avatar_id || 'c1',
      level: row.level || 1,
      xp: row.xp || 0,
      cash: row.cash ?? 1500,
      chips: 10,
      rank: row.rank || getLocalMatchRank(row.mmr ?? 1000),
      mmr: row.mmr ?? 1000,
      matchesPlayed: row.matches_played || 0,
      winsDetective: (row.wins_detective || 0) + (row.wins_operative || 0),
      winsManiac: row.wins_maniac || 0,
      stats: {
        wins: totalWins,
        losses: totalLosses,
      },
      recentMatches,
      unlockedAchievements: safeJsonParse(row.unlocked_achievements, []),
      achievementProgress: safeJsonParse(row.achievement_progress, {}),
      detailedStats: safeJsonParse(row.detailed_stats, null) || createDefaultDetailedStats(),
    });
  }

  function applyMatchToProfileRow(row, params, reservedPot = 0) {
    const nowIso = params.finishedAt || new Date().toISOString();
    const mode = normalizeMode(params.mode);
    const rawRole = normalizeRole(params.role) || 'DETECTIVE';
    const role = rawRole === 'THIEF' ? 'KILLER' : rawRole;
    const winnerRole = normalizeRole(params.winnerRole) || (params.isWinner ? role : 'DRAW');
    const rawId = String(params.matchId || '').trim();
    const isServerVerified = params.resultSource === 'server';
    const matchId = isServerVerified ? rawId : 'offline:' + rawId;
    const stored = stmts.findMatchSource.get(matchId);
    if (stored && (stored.result_source === 'server') !== isServerVerified) {
      return { ok: false, status: 409, error: 'Источник результата не совпадает' };
    }

    const hasSeatNo = isServerVerified && params.seatNo !== undefined && params.seatNo !== null && Number.isInteger(Number(params.seatNo));
    const seatNoInt = hasSeatNo ? Number(params.seatNo) : null;

    if (hasSeatNo) {
      const existingSeat = stmts.findParticipantBySeat.get(matchId, seatNoInt);
      if (existingSeat) {
        if (existingSeat.profile_id !== row.id) {
          return {
            ok: false,
            status: 409,
            code: '23505',
            error: 'Место матча уже использовано другим профилем',
          };
        }
        return {
          ok: true,
          idempotent: true,
          matchId,
          isWinner: Boolean(existingSeat.is_winner),
          mmrDelta: 0,
          cashAwarded: 0,
          newMmr: row.mmr,
          newCash: row.cash,
          durationSeconds: existingSeat.duration_seconds,
          newlyUnlocked: [],
          profile: rowToUserProfile(row),
        };
      }
    }

    const existing = stmts.findParticipant.get(matchId, row.id);
    if (existing && params.requireSeatProfileMatch && existing.seat_no !== seatNoInt) {
      return { ok: false, status: 409, error: 'Профиль занимает другое место в матче' };
    }
    if (existing) {
      return {
        ok: true,
        idempotent: true,
        matchId,
        isWinner: Boolean(existing.is_winner),
        mmrDelta: 0,
        cashAwarded: 0,
        newMmr: row.mmr,
        newCash: row.cash,
        durationSeconds: existing.duration_seconds,
        newlyUnlocked: [],
        profile: rowToUserProfile(row),
      };
    }

    const durationSeconds =
      params.resultSource === 'server'
        ? Math.max(0, Math.round(Number(params.durationSeconds) || 0))
        : clampMatchDuration(mode, params.durationSeconds);

    const isDraw = params.outcome === 'draw' || winnerRole === 'DRAW';
    const isNonCompetitive = params.competitive === false || !isServerVerified;
    const isWinner = isDraw
      ? false
      : params.outcome === 'win'
        ? true
        : params.outcome === 'loss'
          ? false
          : resolveMatchOutcome({
              mode,
              role,
              winnerRole,
              fallbackIsWinner: params.isWinner,
            });

    const resolvedOutcome = isDraw ? 'draw' : isWinner ? 'win' : 'loss';
    const mmrDelta = isDraw || isNonCompetitive ? 0 : calculateMmrDelta(isWinner);
    const potTxId = `pot_${matchId}`;
    const potBonus = !isNonCompetitive && isWinner && reservedPot > 0 &&
      !stmts.findLedgerTx.get(potTxId) ? reservedPot : 0;
    const baseCashReward = isDraw || isNonCompetitive ? 0 : calculateMatchCashReward(isWinner);
    const xpAwarded = isNonCompetitive ? 0 : isDraw ? 15 : isWinner ? 50 : 15;

    const currentProfile = rowToUserProfile(row);
    const newMmr = Math.max(100, currentProfile.mmr + mmrDelta);
    const newXp = currentProfile.xp + xpAwarded;
    const newLevel = Math.floor(newXp / 100) + 1;
    const newRank = getLocalMatchRank(newMmr);
    const winsDetInc = !isNonCompetitive && isWinner && (role === 'DETECTIVE' || role === 'SPY') ? 1 : 0;
    const winsManInc = !isNonCompetitive && isWinner && role === 'KILLER' ? 1 : 0;

    const preEvalProfile = {
      ...currentProfile,
      cash: Math.max(0, currentProfile.cash + baseCashReward + potBonus),
      xp: newXp,
      level: newLevel,
      rank: newRank,
      mmr: newMmr,
      matchesPlayed: currentProfile.matchesPlayed + 1,
      winsDetective: (row.wins_detective || 0) + winsDetInc,
      winsManiac: (row.wins_maniac || 0) + winsManInc,
    };

    let evaluatedProfile = preEvalProfile;
    let newlyUnlocked = [];
    if (!isDraw && !isNonCompetitive) {
      const evalRes = evaluateAchievements(preEvalProfile, {
        mode,
        role,
        isWin: isWinner,
        durationSeconds,
        isOnline: Boolean(params.isOnline),
        isTvParty: Boolean(params.isTvParty),
        isFlawless: Boolean(params.isFlawless),
        shiftsCount: Number(params.shiftsCount) || 0,
      });
      evaluatedProfile = evalRes.updatedProfile;
      newlyUnlocked = evalRes.newlyUnlocked;
    }

    const totalCashAwarded = evaluatedProfile.cash - currentProfile.cash;

    stmts.insertMatch.run(
      matchId,
      mode,
      winnerRole,
      durationSeconds,
      params.resultSource || 'local_api',
      params.finishReason || 'GAME_COMPLETED',
      nowIso,
      nowIso
    );

    const participantInserted = stmts.insertParticipant.run(
      randomUUID(),
      matchId,
      row.id,
      seatNoInt,
      resolvedOutcome,
      role,
      isWinner ? 1 : 0,
      mmrDelta,
      totalCashAwarded,
      xpAwarded,
      nowIso
    ).changes;

    if (participantInserted === 0) {
      const fresh = stmts.findProfileById.get(row.id);
      return {
        ok: true,
        idempotent: true,
        matchId,
        isWinner,
        mmrDelta: 0,
        cashAwarded: 0,
        newMmr: fresh.mmr,
        newCash: fresh.cash,
        durationSeconds,
        newlyUnlocked: [],
        profile: rowToUserProfile(fresh),
      };
    }

    if (potBonus > 0) {
      stmts.insertLedgerTx.run(potTxId, row.id, 'AWARD_POT', potBonus, nowIso);
    }

    stmts.updateStatsAfterMatch.run(
      evaluatedProfile.matchesPlayed,
      evaluatedProfile.winsDetective,
      evaluatedProfile.winsManiac,
      row.wins_operative || 0,
      evaluatedProfile.mmr,
      evaluatedProfile.cash,
      evaluatedProfile.xp,
      evaluatedProfile.level,
      evaluatedProfile.rank,
      JSON.stringify(evaluatedProfile.unlockedAchievements || []),
      JSON.stringify(evaluatedProfile.achievementProgress || {}),
      JSON.stringify(evaluatedProfile.detailedStats || createDefaultDetailedStats()),
      nowIso,
      row.id
    );

    const updatedRow = stmts.findProfileById.get(row.id);
    return {
      ok: true,
      idempotent: false,
      matchId,
      isWinner,
      mmrDelta,
      cashAwarded: totalCashAwarded,
      newMmr: updatedRow.mmr,
      newCash: updatedRow.cash,
      durationSeconds,
      newlyUnlocked,
      profile: rowToUserProfile(updatedRow),
    };
  }

  return { rowToUserProfile, applyMatchToProfileRow };
}
