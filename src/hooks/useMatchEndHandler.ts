import { finishDailyCase } from "../utils/dailyCase";
import { useEffect, useRef, type MutableRefObject } from "react";
import { soundManager } from "../utils/audio";
import { triggerHaptic } from "../utils/haptics";
import { createMatchId, localOutcome } from "../utils/matchRewards";
import type { GameState } from "../types/game";

export interface MatchDetails {
  outcome?: "win" | "loss" | "draw";
  mode?: string;
  winnerRole?: string;
  role?: string;
  durationSeconds?: number;
  mmrDelta?: number;
  isOnline?: boolean;
  isTvParty?: boolean;
  isFlawless?: boolean;
  shiftsCount?: number;
  /** UUID матча — ключ идемпотентности награды/MMR */
  matchId?: string;
}

export interface UseMatchEndHandlerParams {
  gameState: GameState;
  profileId?: string;
  matchResultRecordedRef: MutableRefObject<boolean>;
  awardPrize?: (amount: number) => void;
  recordMatchResult: (
    isWin: boolean | "draw",
    details?: MatchDetails
  ) => Promise<{ newMmr?: number; mmrDelta: number } | void> | void;
  secondsElapsed?: number;
  onRatingCalculated?: (ratingInfo: { newMmr?: number; mmrDelta: number; isWin: boolean }) => void;
}

export function useMatchEndHandler({
  gameState,
  profileId,
  matchResultRecordedRef,
  recordMatchResult,
  secondsElapsed,
  onRatingCalculated,
}: UseMatchEndHandlerParams) {
  const completedMatchRef = useRef(false);

  useEffect(() => {
    // Аннулированный матч (оба игрока оффлайн) не имеет победителя:
    // победа/поражение и запись результата в Supabase не выполняются.
    const isAnnulledMatch =
      gameState.gameEndReason === "MATCH_ANNULLED" ||
      gameState.gameResult?.reason === "DRAW_DISCONNECT";
    if (isAnnulledMatch) {
      return;
    }

    if (!gameState.winner && completedMatchRef.current) {
      soundManager.stopJingles?.();
      completedMatchRef.current = false;
      matchResultRecordedRef.current = false;
    }

    if (gameState.winner && !matchResultRecordedRef.current) {
      // Защита от повторной фиксации результата матча
      matchResultRecordedRef.current = true;
      completedMatchRef.current = true;

      if (profileId && gameState.dailyCaseDate) finishDailyCase(gameState, profileId);
      const outcome = localOutcome(gameState);
      const localRole = gameState.mode === "SECRET_SERVICE" ? "DETECTIVE" : gameState.playerRole;
      if (outcome === "draw") {
        if (gameState.opponent !== "ONLINE") {
          void recordMatchResult("draw", {
            outcome, mode: gameState.mode, role: localRole, winnerRole: "DRAW",
            durationSeconds: secondsElapsed, mmrDelta: 0, matchId: createMatchId(),
            isOnline: false, isTvParty: false,
          });
        }
        return;
      }
      const isLocalWin = outcome === "win";
      soundManager.play(isLocalWin ? "win" : "lose");
      triggerHaptic(isLocalWin ? "success" : "error");

      if (gameState.opponent === "ONLINE") return;

      // Расчет дельты рейтинга (+25 за победу, -20 за поражение)
      const mmrDelta = isLocalWin ? 25 : -20;

      const matchDetails: MatchDetails = {
        mode: gameState.mode,
        winnerRole: gameState.winner,
        role: localRole,
        // Фактическая длительность матча (без искусственного завышения)
        durationSeconds: secondsElapsed,
        mmrDelta,
        isOnline: false,
        isTvParty: false,
        isFlawless: isLocalWin && !gameState.falseAccusations && !gameState.lostClues && (gameState.playerRole === "DETECTIVE" ? (gameState.killCount || 0) === 0 : true),
        shiftsCount: gameState.shiftsCount ?? 0,
        matchId: createMatchId(),
      };

      // Фиксация результатов матча (Supabase + локальный офлайн-кэш)
      const resPromise = recordMatchResult(isLocalWin, matchDetails);

      if (onRatingCalculated) {
        if (resPromise && typeof (resPromise as any).then === "function") {
          (resPromise as Promise<{ newMmr?: number; mmrDelta: number } | void>)
            .then((res) => {
              onRatingCalculated({
                newMmr: res?.newMmr,
                mmrDelta,
                isWin: isLocalWin,
              });
            })
            .catch(() => {
              onRatingCalculated({
                mmrDelta,
                isWin: isLocalWin,
              });
            });
        } else {
          onRatingCalculated({
            mmrDelta,
            isWin: isLocalWin,
          });
        }
      }
    }
  }, [
    profileId,
    gameState.winner,
    gameState.gameEndReason,
    gameState.gameResult,
    gameState.opponent,
    gameState.mode,
    gameState.playerRole,
    gameState.mySpyIndex,
    gameState.spies,
    gameState.spyTargetTrophies,
    secondsElapsed,
    recordMatchResult,
    matchResultRecordedRef,
    onRatingCalculated,
  ]);
}
