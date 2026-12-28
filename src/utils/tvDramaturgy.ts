import { ru } from "../i18n/ru";
import { triggerHaptic } from './haptics';
import type { GameState } from '../types/game';

/** Длительность кинематографичной паузы саспенса перед экраном итогов (1.5–1.8 с). */
export const TV_SUSPENSE_CLIMAX_MS = 1650;

/** Фаза нагнетания (прожектор и пульсация прицела) до удара штампа исхода. */
export const SUSPENSE_BUILDUP_MS = 750;

/** Короткая фаза наведения для кинематографики убийства без затяжки. */
export const KILL_SUSPENSE_BUILDUP_MS = 380;

/** Общая длительность кинематографики убийства (прицел + удар штампа «УБИТ»). */
export const KILL_SUSPENSE_CLIMAX_MS = 1250;

export interface SuspenseClimaxState {
  targetId: string;
  targetName?: string;
  stampText: string;
  tone: 'law' | 'threat';
  outcome?: 'caught' | 'exposed' | 'alibi' | 'killed';
  buildupMs?: number;
  durationMs?: number;
}

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export interface RecentAccusationAction {
  type: string;
  targetId?: string;
  isMiss?: boolean;
  at: number;
}

const ACCUSATION_LOG_RE = /задержан|арест|обвинени|разоблач|раскрыт/i;
const ACCUSATION_ACTION_TYPES = new Set([
  'ACCUSE',
  'ARREST',
  'DUEL_ACCUSE',
  'ACCUSE_CHARACTER',
  'CAPTURE_SPY',
]);

export function collectArrestedIds(gameState: GameState | null | undefined): Set<string> {
  const ids = new Set<string>();
  const flat = (gameState?.board || []).flat();
  for (const c of flat) {
    if (c?.isArrested) ids.add(c.id);
  }
  return ids;
}

export function collectUnmaskedSpyIds(gameState: GameState | null | undefined): Set<string> {
  const ids = new Set<string>();
  const flat = (gameState?.board || []).flat();
  for (const c of flat) {
    if (c && c.unmaskedSpyIndex !== undefined) ids.add(c.id);
  }
  return ids;
}

export function collectExoneratedIds(gameState: GameState | null | undefined): Set<string> {
  const ids = new Set<string>();
  const flat = (gameState?.board || []).flat();
  for (const c of flat) {
    if (c?.isExonerated) ids.add(c.id);
  }
  return ids;
}

export function collectDeadIds(gameState: GameState | null | undefined): Set<string> {
  const ids = new Set<string>();
  const flat = (gameState?.board || []).flat();
  for (const c of flat) {
    if (c && !c.isAlive && c.unmaskedSpyIndex === undefined) ids.add(c.id);
  }
  return ids;
}

/**
 * Определяет промежуточное ключевое обвинение/разоблачение во время активного матча
 * (промах ареста → АЛИБИ, разоблачение шпиона → РАСКРЫТ, дуэльное обвинение).
 */
export function resolveMidGameAccusationSuspense(params: {
  gameState: GameState | null | undefined;
  prevUnmaskedSpyIds: Set<string>;
  prevExoneratedIds: Set<string>;
  prevDeadIds?: Set<string>;
  prevFalseAccusations: number;
  prevDuelAccusationsCount: number;
  prevSpyCaptureLogLength?: number;
}, g = ru.gameplay): SuspenseClimaxState | null {
  const {
    gameState,
    prevUnmaskedSpyIds,
    prevExoneratedIds,
    prevDeadIds,
    prevFalseAccusations,
    prevDuelAccusationsCount,
    prevSpyCaptureLogLength = 0,
  } = params;

  if (!gameState || gameState.winner) return null;

  const flatCards = (gameState.board || []).flat().filter(Boolean);
  if (flatCards.length === 0) return null;

  // 1. Разоблачение шпиона в SECRET_SERVICE во время партии
  const newlyUnmasked = flatCards.find(
    (c) => c.unmaskedSpyIndex !== undefined && !prevUnmaskedSpyIds.has(c.id)
  );
  if (newlyUnmasked) {
    return {
      targetId: newlyUnmasked.id,
      targetName: newlyUnmasked.name,
      stampText: g.exposed,
      tone: 'threat',
      outcome: 'exposed',
    };
  }

  // 2. Дуэльное обвинение в LINE_UP без завершения матча
  const duelAccusations = gameState.duelAccusations || [];
  if (duelAccusations.length > prevDuelAccusationsCount) {
    const lastAcc = duelAccusations[duelAccusations.length - 1];
    const targetChar = lastAcc?.targetId
      ? flatCards.find((c) => c.id === lastAcc.targetId)
      : undefined;
    if (targetChar) {
      const isHit = Boolean(lastAcc.isHit);
      return {
        targetId: targetChar.id,
        targetName: targetChar.name,
        stampText: isHit ? g.exposedCaps : g.alibi,
        tone: isHit ? 'threat' : 'law',
        outcome: isHit ? 'exposed' : 'alibi',
      };
    }
  }

  // 3. Ошибочный арест/обвинение: у подозреваемого подтверждено АЛИБИ (строго синий #2563EB)
  const currentFalseAccusations = gameState.falseAccusations ?? 0;
  if (currentFalseAccusations > prevFalseAccusations) {
    const newlyExonerated = flatCards.find(
      (c) => c.isExonerated && !prevExoneratedIds.has(c.id)
    );
    return {
      targetId: newlyExonerated?.id ?? 'false-accusation',
      targetName: newlyExonerated?.name,
      stampText: g.alibi,
      tone: 'law',
      outcome: 'alibi',
    };
  }

  // 4. Промах разоблачения в SECRET_SERVICE (Директива «Ноль»)
  const currentSpyCapture = gameState.lastSpyCapture;
  if (
    gameState.mode === 'SECRET_SERVICE' &&
    currentSpyCapture &&
    !currentSpyCapture.hit &&
    currentSpyCapture.logLength > prevSpyCaptureLogLength
  ) {
    return {
      targetId: `spy-miss-${currentSpyCapture.logLength}`,
      stampText: g.alibi,
      tone: 'law',
      outcome: 'alibi',
    };
  }

  // 5. Ликвидация персонажа во время партии (убийство маньяком)
  if (prevDeadIds) {
    const newlyKilled = flatCards.find(
      (c) => !c.isAlive && c.unmaskedSpyIndex === undefined && !prevDeadIds.has(c.id)
    );
    if (newlyKilled) {
      return {
        targetId: newlyKilled.id,
        targetName: newlyKilled.name,
        stampText: g.killed,
        tone: 'threat',
        outcome: 'killed',
        buildupMs: KILL_SUSPENSE_BUILDUP_MS,
        durationMs: KILL_SUSPENSE_CLIMAX_MS,
      };
    }
  }

  return null;
}

/**
 * Определяет, завершилась ли партия задержанием/обвинением/разоблачением,
 * и возвращает цель для прожектора и штампа саспенса.
 * Для побед без обвинения (например, 4 жертвы или 10 монет) возвращает null.
 */
export function resolveAccusationSuspenseClimax(params: {
  gameState: GameState | null | undefined;
  prevArrestedIds: Set<string>;
  prevUnmaskedSpyIds: Set<string>;
  prevDeadIds?: Set<string>;
  prevDuelAccusationsCount: number;
  recentAction?: RecentAccusationAction | null;
  now?: number;
}, g = ru.gameplay): SuspenseClimaxState | null {
  const {
    gameState,
    prevArrestedIds,
    prevUnmaskedSpyIds,
    prevDeadIds,
    prevDuelAccusationsCount,
    recentAction = null,
    now = Date.now(),
  } = params;

  if (!gameState?.winner) return null;

  const flatCards = (gameState.board || []).flat().filter(Boolean);
  if (flatCards.length === 0) return null;

  // 1. Новая арестованная карточка на поле (задержание преступника/грабителя)
  const newlyArrested = flatCards.find((c) => c.isArrested && !prevArrestedIds.has(c.id));
  const anyArrested = newlyArrested ?? flatCards.find((c) => c.isArrested);
  if (anyArrested) {
    return {
      targetId: anyArrested.id,
      targetName: anyArrested.name,
      stampText: g.arrested,
      tone: 'threat',
      outcome: 'caught',
    };
  }

  // 2. Очная ставка (LINE_UP): обвинение с исходом партии
  const duelAccusations = gameState.duelAccusations || [];
  if (
    gameState.winReason === 'ACCUSATION' ||
    duelAccusations.length > prevDuelAccusationsCount
  ) {
    const lastAcc = duelAccusations[duelAccusations.length - 1];
    const targetId = lastAcc?.targetId || recentAction?.targetId;
    const targetChar = targetId ? flatCards.find((c) => c.id === targetId) : undefined;
    if (targetChar) {
      const isMiss = lastAcc ? !lastAcc.isHit : Boolean(recentAction?.isMiss);
      return {
        targetId: targetChar.id,
        targetName: targetChar.name,
        stampText: isMiss ? g.error : g.exposedCaps,
        tone: isMiss ? 'law' : 'threat',
        outcome: isMiss ? 'alibi' : 'exposed',
      };
    }
  }

  // 3. Секретная служба: разоблачение шпиона
  const newlyUnmasked = flatCards.find(
    (c) => c.unmaskedSpyIndex !== undefined && !prevUnmaskedSpyIds.has(c.id)
  );
  if (newlyUnmasked) {
    return {
      targetId: newlyUnmasked.id,
      targetName: newlyUnmasked.name,
      stampText: g.exposed,
      tone: 'threat',
      outcome: 'exposed',
    };
  }

  // 3б. Финальная ликвидация (4-я жертва или убийство Оперативника без запасных карт)
  if (prevDeadIds && gameState.winner === 'KILLER') {
    const newlyKilled = flatCards.find(
      (c) => !c.isAlive && c.unmaskedSpyIndex === undefined && !prevDeadIds.has(c.id)
    );
    if (newlyKilled) {
      return {
        targetId: newlyKilled.id,
        targetName: newlyKilled.name,
        stampText: g.killed,
        tone: 'threat',
        outcome: 'killed',
        buildupMs: KILL_SUSPENSE_BUILDUP_MS,
        durationMs: KILL_SUSPENSE_CLIMAX_MS,
      };
    }
  }

  // 4. Недавнее сетевое действие обвинения/задержания/раскрытия
  if (
    recentAction &&
    ACCUSATION_ACTION_TYPES.has(recentAction.type) &&
    now - recentAction.at <= 2500 &&
    recentAction.targetId
  ) {
    const targetChar = flatCards.find((c) => c.id === recentAction.targetId);
    if (targetChar) {
      const isSpyCatch = recentAction.type === 'CAPTURE_SPY';
      const isMiss = Boolean(recentAction.isMiss);
      return {
        targetId: targetChar.id,
        targetName: targetChar.name,
        stampText: isMiss ? g.error : isSpyCatch ? g.exposed : g.arrested,
        tone: isSpyCatch || isMiss ? 'threat' : 'law',
        outcome: isMiss ? 'alibi' : isSpyCatch ? 'exposed' : 'caught',
      };
    }
  }

  // 5. Резерв по последним записям лога
  const logs = gameState.log || [];
  const lastLog = logs[logs.length - 1] || '';
  if (typeof lastLog === 'string' && ACCUSATION_LOG_RE.test(lastLog)) {
    const fallbackId =
      gameState.winner === 'DETECTIVE'
        ? gameState.killerSecretId
        : gameState.detectiveSecretId || gameState.killerSecretId;
    const targetChar = fallbackId ? flatCards.find((c) => c.id === fallbackId) : undefined;
    if (targetChar) {
      const isExposed = gameState.mode === 'SECRET_SERVICE';
      const isMissLog = /ложн|ошиб|алиби|мимо/i.test(lastLog);
      return {
        targetId: targetChar.id,
        targetName: targetChar.name,
        stampText: isMissLog ? g.error : isExposed ? g.exposed : g.arrested,
        tone: gameState.winner === 'DETECTIVE' ? 'law' : 'threat',
        outcome: isMissLog ? 'alibi' : isExposed ? 'exposed' : 'caught',
      };
    }
  }

  return null;
}

export function triggerClimaxVibration(): void {
  triggerHaptic('heavy');
}
