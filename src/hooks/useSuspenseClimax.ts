import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../types/game';
import { useTranslation } from '../i18n/context';
import { soundManager } from '../utils/audio';
import {
  TV_SUSPENSE_CLIMAX_MS,
  SUSPENSE_BUILDUP_MS,
  collectArrestedIds,
  collectDeadIds,
  collectExoneratedIds,
  collectUnmaskedSpyIds,
  isReducedMotionPreferred,
  resolveAccusationSuspenseClimax,
  resolveMidGameAccusationSuspense,
  triggerClimaxVibration,
  type SuspenseClimaxState,
} from '../utils/tvDramaturgy';

export interface UseSuspenseClimaxOptions {
  gameState: GameState;
  isPaused?: boolean;
}

/**
 * Управляет кинематографичной паузой саспенса (1.65 с) на основном игровом экране
 * при аресте, разоблачении или ложном обвинении (АЛИБИ).
 * Учитывает prefers-reduced-motion и безопасно очищает таймеры при размонтировании,
 * паузе и реванше.
 */
export function useSuspenseClimax({
  gameState,
  isPaused = false,
}: UseSuspenseClimaxOptions) {
  const { t: { gameplay: g } } = useTranslation();
  const [suspenseClimax, setSuspenseClimax] = useState<SuspenseClimaxState | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealSoundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const prevWinnerRef = useRef<GameState['winner']>(gameState.winner ?? null);
  const prevArrestedIdsRef = useRef<Set<string>>(collectArrestedIds(gameState));
  const prevUnmaskedSpyIdsRef = useRef<Set<string>>(collectUnmaskedSpyIds(gameState));
  const prevExoneratedIdsRef = useRef<Set<string>>(collectExoneratedIds(gameState));
  const prevDeadIdsRef = useRef<Set<string>>(collectDeadIds(gameState));
  const prevFalseAccusationsRef = useRef<number>(gameState.falseAccusations ?? 0);
  const prevDuelAccusationsCountRef = useRef<number>(gameState.duelAccusations?.length ?? 0);
  const prevSpyCaptureLogLengthRef = useRef<number>(gameState.lastSpyCapture?.logLength ?? 0);

  const clearTimers = useCallback(() => {
    if (clearTimerRef.current !== null) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    if (revealSoundTimerRef.current !== null) {
      clearTimeout(revealSoundTimerRef.current);
      revealSoundTimerRef.current = null;
    }
  }, []);

  const clearSuspenseClimax = useCallback(() => {
    clearTimers();
    setSuspenseClimax(null);
  }, [clearTimers]);

  // Сброс при открытии меню паузы, чтобы не было гонки с модалкой паузы
  useEffect(() => {
    if (isPaused && suspenseClimax) {
      clearSuspenseClimax();
    }
  }, [isPaused, suspenseClimax, clearSuspenseClimax]);

  // Очистка таймеров при размонтировании
  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  useEffect(() => {
    const syncSnapshots = () => {
      prevWinnerRef.current = gameState.winner ?? null;
      prevArrestedIdsRef.current = collectArrestedIds(gameState);
      prevUnmaskedSpyIdsRef.current = collectUnmaskedSpyIds(gameState);
      prevExoneratedIdsRef.current = collectExoneratedIds(gameState);
      prevDeadIdsRef.current = collectDeadIds(gameState);
      prevFalseAccusationsRef.current = gameState.falseAccusations ?? 0;
      prevDuelAccusationsCountRef.current = gameState.duelAccusations?.length ?? 0;
      prevSpyCaptureLogLengthRef.current = gameState.lastSpyCapture?.logLength ?? 0;
    };

    // Реванш / сброс матча: мгновенно гасим саспенс
    if (prevWinnerRef.current && !gameState.winner) {
      clearSuspenseClimax();
      syncSnapshots();
      return;
    }

    // При reduced-motion или паузе — мгновенный переход без задержки
    if (isPaused || isReducedMotionPreferred()) {
      syncSnapshots();
      return;
    }

    let climax: SuspenseClimaxState | null = null;

    if (!prevWinnerRef.current && gameState.winner) {
      climax = resolveAccusationSuspenseClimax(
        {
          gameState,
          prevArrestedIds: prevArrestedIdsRef.current,
          prevUnmaskedSpyIds: prevUnmaskedSpyIdsRef.current,
          prevDeadIds: prevDeadIdsRef.current,
          prevDuelAccusationsCount: prevDuelAccusationsCountRef.current,
        },
        g
      );
    } else if (!gameState.winner) {
      climax = resolveMidGameAccusationSuspense(
        {
          gameState,
          prevUnmaskedSpyIds: prevUnmaskedSpyIdsRef.current,
          prevExoneratedIds: prevExoneratedIdsRef.current,
          prevDeadIds: prevDeadIdsRef.current,
          prevFalseAccusations: prevFalseAccusationsRef.current,
          prevDuelAccusationsCount: prevDuelAccusationsCountRef.current,
          prevSpyCaptureLogLength: prevSpyCaptureLogLengthRef.current,
        },
        g
      );
    }

    syncSnapshots();

    if (!climax) return;

    const buildupMs = climax.buildupMs ?? SUSPENSE_BUILDUP_MS;
    const durationMs = climax.durationMs ?? TV_SUSPENSE_CLIMAX_MS;

    clearTimers();
    setSuspenseClimax(climax);
    triggerClimaxVibration();
    soundManager.play('radar', climax.outcome === 'killed' ? 0.45 : 0.6);

    const outcomeTone = climax.tone;
    revealSoundTimerRef.current = setTimeout(() => {
      revealSoundTimerRef.current = null;
      soundManager.play(outcomeTone === 'threat' ? 'impact' : 'arrest', 0.75);
    }, buildupMs);

    clearTimerRef.current = setTimeout(() => {
      clearTimerRef.current = null;
      setSuspenseClimax(null);
    }, durationMs);
  }, [gameState, g, isPaused, clearTimers, clearSuspenseClimax]);

  return {
    suspenseClimax,
    clearSuspenseClimax,
  };
}
