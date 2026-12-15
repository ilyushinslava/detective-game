import type { GameState } from '../types/game';

/** Длительность кинематографичной паузы саспенса перед экраном итогов (1.2–1.5 с). */
export const TV_SUSPENSE_CLIMAX_MS = 1350;

export interface SuspenseClimaxState {
  targetId: string;
  targetName?: string;
  stampText: string;
  tone: 'law' | 'threat';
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

/**
 * Определяет, завершилась ли партия задержанием/обвинением/разоблачением,
 * и возвращает цель для прожектора и штампа саспенса.
 * Для побед без обвинения (например, 4 жертвы или 10 монет) возвращает null.
 */
export function resolveAccusationSuspenseClimax(params: {
  gameState: GameState | null | undefined;
  prevArrestedIds: Set<string>;
  prevUnmaskedSpyIds: Set<string>;
  prevDuelAccusationsCount: number;
  recentAction?: RecentAccusationAction | null;
  now?: number;
}): SuspenseClimaxState | null {
  const {
    gameState,
    prevArrestedIds,
    prevUnmaskedSpyIds,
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
      stampText: 'АРЕСТОВАН',
      tone: 'law',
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
        stampText: isMiss ? 'ОШИБКА' : 'РАЗОБЛАЧЁН',
        tone: isMiss ? 'threat' : 'law',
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
      stampText: 'РАСКРЫТ',
      tone: 'threat',
    };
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
        stampText: isSpyCatch ? 'РАСКРЫТ' : isMiss ? 'ОШИБКА' : 'АРЕСТОВАН',
        tone: isSpyCatch || isMiss ? 'threat' : 'law',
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
      return {
        targetId: targetChar.id,
        targetName: targetChar.name,
        stampText: gameState.mode === 'SECRET_SERVICE' ? 'РАСКРЫТ' : 'АРЕСТОВАН',
        tone: gameState.winner === 'DETECTIVE' ? 'law' : 'threat',
      };
    }
  }

  return null;
}

/**
 * Безопасный лёгкий виброотклик на мобильном контроллере (если поддерживается браузером).
 */
export function triggerClimaxVibration(): boolean {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return Boolean(navigator.vibrate([35, 45, 75]));
    }
  } catch {
    // Игнорируем ограничения WebKit / политику автовоспроизведения
  }
  return false;
}
