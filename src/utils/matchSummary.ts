import { BRAND } from '../config/brand';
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
  return `https://ilyushinslava.github.io${basePath}`;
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

export type ShareCaseResult =
  | 'shared'
  | 'downloaded_and_copied'
  | 'copied'
  | 'downloaded'
  | 'cancelled'
  | 'failed';

export const CASE_SHARE_CARD_SIZE = 1080;

export interface CaseCardRenderInput extends CaseShareInput {
  tone?: 'law' | 'threat';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Рендерит виральную нео-нуар карточку 1080×1080 без спойлеров и без кодов комнат.
 * Возвращает HTMLCanvasElement или null, если 2D-контекст недоступен.
 */
export function renderCaseShareCardCanvas({
  lang,
  mode = 'MANIAC_VS_OPERATIVE',
  elapsedTime,
  turnCount,
  matchTitle,
  titleLabel,
  timeLabel,
  turnsLabel,
  tone = 'law',
  url = getShareableGameUrl(),
}: CaseCardRenderInput): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = CASE_SHARE_CARD_SIZE;
  canvas.height = CASE_SHARE_CARD_SIZE;

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  const S = CASE_SHARE_CARD_SIZE;
  const isThreat = tone === 'threat';
  const accentHex = isThreat ? '#E11D48' : '#2563EB';
  const accentSoft = isThreat ? 'rgba(225, 29, 72, 0.22)' : 'rgba(37, 99, 235, 0.24)';
  const accentBorder = isThreat ? 'rgba(225, 29, 72, 0.5)' : 'rgba(37, 99, 235, 0.55)';
  const accentText = isThreat ? '#FDA4AF' : '#93C5FD';

  // 1. Базовый угольный фон Neo-Noir (#07080B)
  ctx.fillStyle = '#07080B';
  ctx.fillRect(0, 0, S, S);

  // 2. Радиальный прожектор сверху
  const glow = ctx.createRadialGradient(S / 2, 160, 40, S / 2, 340, 680);
  glow.addColorStop(0, accentSoft);
  glow.addColorStop(1, 'rgba(7, 8, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);

  // 3. Едва заметная тактическая сетка
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  for (let pos = 60; pos < S; pos += 60) {
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(S, pos);
    ctx.stroke();
  }

  // 4. Основная карточка досье (#151922)
  const cardX = 72;
  const cardY = 72;
  const cardW = S - 144;
  const cardH = S - 144;

  ctx.save();
  ctx.fillStyle = '#151922';
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Верхний цветовой акцентный блик
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.clip();
  ctx.fillStyle = accentHex;
  ctx.fillRect(cardX, cardY, cardW, 10);
  ctx.restore();

  // 5. Классификационная шапка досье
  const classificationText =
    lang === 'en' ? 'CASE DOSSIER // NO SPOILERS' : 'ДЕЛО ЗАКРЫТО // БЕЗ СПОЙЛЕРОВ';
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(classificationText, S / 2, 152);

  // 6. Заголовок игры
  const gameTitle = (GAME_TITLE[lang] || GAME_TITLE.ru).toUpperCase();
  ctx.fillStyle = '#F4F4F5';
  ctx.font = '900 72px "Oswald", "Inter", system-ui, sans-serif';
  ctx.fillText(gameTitle, S / 2, 254);

  // 7. Плашка режима
  const modeTitle = getGameModeTitle(mode, lang).toUpperCase();
  ctx.font = '700 26px "Oswald", "Inter", system-ui, sans-serif';
  const modeTextWidth = ctx.measureText(modeTitle).width;
  const pillW = Math.min(cardW - 120, Math.max(280, modeTextWidth + 72));
  const pillH = 56;
  const pillX = (S - pillW) / 2;
  const pillY = 294;

  ctx.fillStyle = '#0E1117';
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 28);
  ctx.fill();
  ctx.strokeStyle = accentBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = accentText;
  ctx.textBaseline = 'middle';
  ctx.fillText(modeTitle, S / 2, pillY + pillH / 2 + 1);
  ctx.textBaseline = 'alphabetic';

  // 8. Центральный блок: Нуарный титул матча
  const titleBoxX = cardX + 64;
  const titleBoxY = 408;
  const titleBoxW = cardW - 128;
  const titleBoxH = 220;

  ctx.fillStyle = '#0E1117';
  drawRoundedRect(ctx, titleBoxX, titleBoxY, titleBoxW, titleBoxH, 24);
  ctx.fill();
  ctx.strokeStyle = accentBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 24px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(titleLabel.replace(/:$/, '').toUpperCase(), S / 2, titleBoxY + 66);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 74px "Oswald", "Inter", system-ui, sans-serif';
  ctx.fillText(matchTitle.toUpperCase(), S / 2, titleBoxY + 158);

  // 9. Перфорированная линия досье
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(cardX + 64, 676);
  ctx.lineTo(cardX + cardW - 64, 676);
  ctx.stroke();
  ctx.restore();

  // 10. Статистика партии: Время и Ходы
  const hasTurns = typeof turnCount === 'number' && turnCount > 0;
  const statY = 720;
  const statH = 148;
  const gap = 28;

  if (hasTurns) {
    const statW = (cardW - 128 - gap) / 2;
    const leftX = cardX + 64;
    const rightX = leftX + statW + gap;

    // Время
    ctx.fillStyle = '#0E1117';
    drawRoundedRect(ctx, leftX, statY, statW, statH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(timeLabel.replace(/:$/, '').toUpperCase(), leftX + statW / 2, statY + 48);

    ctx.fillStyle = '#F4F4F5';
    ctx.font = '700 50px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(elapsedTime, leftX + statW / 2, statY + 114);

    // Ходы
    ctx.fillStyle = '#0E1117';
    drawRoundedRect(ctx, rightX, statY, statW, statH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(turnsLabel.replace(/:$/, '').toUpperCase(), rightX + statW / 2, statY + 48);

    ctx.fillStyle = '#F4F4F5';
    ctx.font = '700 50px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(String(turnCount), rightX + statW / 2, statY + 114);
  } else {
    const statW = cardW - 128;
    const boxX = cardX + 64;
    ctx.fillStyle = '#0E1117';
    drawRoundedRect(ctx, boxX, statY, statW, statH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(timeLabel.replace(/:$/, '').toUpperCase(), S / 2, statY + 48);

    ctx.fillStyle = '#F4F4F5';
    ctx.font = '700 50px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(elapsedTime, S / 2, statY + 114);
  }

  // 11. Чистая публичная ссылка без query-параметров и кодов комнат
  const cleanUrlLabel = url.replace(/^https?:\/\//, '').replace(/[?#].*$/, '');
  ctx.fillStyle = '#71717A';
  ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(cleanUrlLabel, S / 2, cardY + cardH - 46);

  return canvas;
}

/**
 * Генерирует PNG-файл карточки 1080×1080 через Canvas.
 * Возвращает null, если окружение не поддерживает Canvas/Blob (например, jsdom без canvas).
 */
export async function generateCaseSharePng(input: CaseCardRenderInput): Promise<File | null> {
  const canvas = renderCaseShareCardCanvas(input);
  if (!canvas) return null;

  try {
    const blob = await new Promise<Blob | null>((resolve) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((result) => resolve(result), 'image/png');
      } else {
        resolve(null);
      }
    });
    if (!blob) return null;
    return new File([blob], BRAND.shareCardFilename, { type: 'image/png' });
  } catch {
    return null;
  }
}

/**
 * Запускает локальное скачивание PNG-карточки в браузере.
 */
export function downloadCaseSharePng(file: File): boolean {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }
  try {
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = file.name || BRAND.shareCardFilename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (typeof URL.revokeObjectURL === 'function') {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
    return true;
  } catch {
    return false;
  }
}

async function copyCaseText(fullText: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(fullText);
      return true;
    } catch {
      // Переходим к legacy-фоллбэку ниже
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = fullText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Отправляет карточку (с PNG-файлом, если браузер поддерживает navigator.share({ files }))
 * либо скачивает PNG + копирует текст в буфер обмена.
 */
export async function shareOrCopyCase(
  payload: CaseSharePayload,
  cardFile?: File | null
): Promise<ShareCaseResult> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    if (cardFile && typeof navigator.canShare === 'function') {
      try {
        if (navigator.canShare({ files: [cardFile] })) {
          await navigator.share({
            title: payload.title,
            text: payload.body,
            url: payload.url,
            files: [cardFile],
          });
          return 'shared';
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Переходим к фоллбэку ниже
      }
    } else if (!cardFile) {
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
      }
    }
  }

  const downloaded = cardFile ? downloadCaseSharePng(cardFile) : false;
  const copied = await copyCaseText(payload.fullText);

  if (downloaded && copied) return 'downloaded_and_copied';
  if (copied) return 'copied';
  if (downloaded) return 'downloaded';
  return 'failed';
}
