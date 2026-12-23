import type { GameModeType, Role } from '../types/game';
import { GAME_TITLE, getGameModeTitle } from '../constants/gameMeta';

export type MatchTitleId =
  | 'paranoid'
  | 'surgeon'
  | 'spy'
  | 'ghost'
  | 'hunter'
  | 'skeptic'
  | 'burned'
  | 'bystander';

export interface MatchTitleInput {
  winner: Role | 'DRAW';
  playerRole?: Role;
  mode?: GameModeType;
  turnCount?: number;
  falseAccusations?: number;
}

/**
 * Вычисляет один короткий ироничный/нуарный титул по итогам партии
 * на основе существующих полей матча.
 */
export function computeMatchTitleId({
  winner,
  playerRole,
  mode,
  turnCount,
  falseAccusations = 0,
}: MatchTitleInput): MatchTitleId {
  if (falseAccusations >= 2) {
    return 'paranoid';
  }

  const isVictory = winner !== 'DRAW' && (playerRole ? winner === playerRole : true);
  const effectiveRole: Role | undefined = playerRole ?? (winner !== 'DRAW' ? winner : undefined);

  if (isVictory && falseAccusations === 0 && typeof turnCount === 'number' && turnCount > 0 && turnCount <= 10) {
    return 'surgeon';
  }

  if (mode === 'SECRET_SERVICE' && isVictory) {
    return 'spy';
  }

  if (isVictory && effectiveRole === 'KILLER') {
    return 'ghost';
  }

  if (isVictory && effectiveRole === 'DETECTIVE') {
    return 'hunter';
  }

  if (winner === 'DRAW') {
    return 'ghost';
  }

  if (falseAccusations === 1) {
    return 'skeptic';
  }

  if (effectiveRole === 'KILLER') {
    return 'burned';
  }

  return 'bystander';
}

export interface CaseShareInput {
  lang: 'ru' | 'en';
  mode?: GameModeType;
  elapsedTime: string;
  turnCount?: number;
  matchTitle: string;
  titleLabel: string;
  timeLabel: string;
  turnsLabel: string;
  url?: string;
}

export interface CaseSharePayload {
  title: string;
  body: string;
  url: string;
  fullText: string;
}

/**
 * Возвращает чистую публичную ссылку на игру без query-параметров и кодов комнат.
 */
export function getShareableGameUrl(): string {
  const basePath = (import.meta.env.BASE_URL || '/detective-game/').replace(/\/?$/, '/');
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return `${window.location.origin}${basePath}`;
  }
  return `https://elink-dev.github.io${basePath}`;
}

/**
 * Формирует компактную карточку результата без спойлеров:
 * название игры, режим, титул, время, ходы и чистая ссылка.
 */
export function buildCaseSharePayload({
  lang,
  mode = 'MANIAC_VS_OPERATIVE',
  elapsedTime,
  turnCount,
  matchTitle,
  titleLabel,
  timeLabel,
  turnsLabel,
  url = getShareableGameUrl(),
}: CaseShareInput): CaseSharePayload {
  const gameTitle = GAME_TITLE[lang] || GAME_TITLE.ru;
  const modeTitle = getGameModeTitle(mode, lang);
  const statsParts = [`${timeLabel} ${elapsedTime}`];

  if (typeof turnCount === 'number' && turnCount > 0) {
    statsParts.push(`${turnsLabel} ${turnCount}`);
  }

  const body = [
    `${gameTitle} — ${modeTitle}`,
    `${titleLabel} ${matchTitle}`,
    statsParts.join(' • '),
  ].join('\n');

  return {
    title: gameTitle,
    body,
    url,
    fullText: `${body}\n${url}`,
  };
}

export type ShareCaseResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Отправляет карточку через Web Share API с фоллбэком в буфер обмена.
 */
export async function shareOrCopyCase(payload: CaseSharePayload): Promise<ShareCaseResult> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.body,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Фоллбэк в буфер обмена при ошибке native share
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(payload.fullText);
      return 'copied';
    } catch {
      // Переходим к legacy-фоллбэку ниже
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = payload.fullText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok ? 'copied' : 'failed';
    } catch {
      return 'failed';
    }
  }

  return 'failed';
}
