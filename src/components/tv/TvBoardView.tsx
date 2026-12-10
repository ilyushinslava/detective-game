import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { App as CapApp } from '@capacitor/app';
import {
  addDisconnectedPlayer,
  getPrimaryDisconnectedPlayer,
  removeReconnectedPlayer,
  syncDisconnectedPlayersFromRoomStatus,
  type TvDisconnectedPlayer,
  type TvDisconnectedPlayersMap,
} from '../../utils/tvDisconnectState';
import { TvVictoryScreen, type TvRematchRoleAction } from './TvVictoryScreen';
import { ActionIcons } from '../ui/ActionIcons';
import { ShiftTrailCell } from "../board/ShiftTrailCell";
import { renderSilhouette } from '../CharacterCard';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import type { GameState, LastShift, GameModeType } from '../../types/game';
import { SPY_COLORS } from '../../types/game';
import {
  getGameModeTitle,
  getCanonicalGameModeName,
  characterHasCoin,
  isThiefHuntMode,
  isSecretServiceMode,
  isManiacMode,
  isLineUpMode,
  getKillerRoleName,
  getDetectiveRoleName,
  getRoleName,
  GAME_MODES,
} from '../../constants/gameMeta';
import { partyService } from '../../utils/partyPeer';
import { useSpatialNavigation } from '../../hooks/useSpatialNavigation';
import { playShiftSound, playEliminateSound, playRadarPing, playArrestSound, playStealSound } from '../../utils/tvAudio';
import { soundManager } from '../../utils/audio';
import { isActionRejectReason } from '../../utils/serverEvents';
import { useWakeLock } from '../../hooks/useWakeLock';
import { Button } from '../ui/Button';
import { TvPauseModal } from './TvPauseModal';

// Длительность показа причины отказа действия на ТВ (10-foot UI).
// Чуть больше, чем на мобильном (5000 мс), чтобы текст успели прочитать с дивана.
const TV_REJECT_NOTICE_MS = 5500;

type TvCityTensionLevel = 'ROUTINE' | 'ALERT' | 'PARANOIA' | 'PANIC';

const TV_TENSION_STAGES: Array<{
  id: TvCityTensionLevel;
  label: string;
  percent: number;
  labelClass: string;
  barClass: string;
  dotClass: string;
  boardAccentClass: string;
  atmosphereGlow: string;
}> = [
  {
    id: 'ROUTINE',
    label: 'ШТАТНЫЙ РЕЖИМ',
    percent: 24,
    labelClass: 'text-blue-300',
    barClass: 'bg-gradient-to-r from-blue-600 to-blue-400',
    dotClass: 'bg-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.85)]',
    boardAccentClass:
      'border-t-blue-500/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_60px_rgba(0,0,0,0.9),0_0_40px_rgba(37,99,235,0.2)]',
    atmosphereGlow: 'radial-gradient(ellipse 95% 55% at 50% -8%, rgba(37, 99, 235, 0.24), transparent 65%)',
  },
  {
    id: 'ALERT',
    label: 'ТРЕВОГА',
    percent: 52,
    labelClass: 'text-amber-300',
    barClass: 'bg-gradient-to-r from-amber-600 to-amber-400',
    dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.85)]',
    boardAccentClass:
      'border-t-amber-500/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_60px_rgba(0,0,0,0.9),0_0_44px_rgba(245,158,11,0.22)]',
    atmosphereGlow: 'radial-gradient(ellipse 98% 58% at 50% -8%, rgba(217, 119, 6, 0.24), transparent 66%)',
  },
  {
    id: 'PARANOIA',
    label: 'ПАРАНОЙЯ',
    percent: 78,
    labelClass: 'text-rose-300',
    barClass: 'bg-gradient-to-r from-amber-500 to-rose-500',
    dotClass: 'bg-rose-400 shadow-[0_0_9px_rgba(244,63,94,0.85)]',
    boardAccentClass:
      'border-t-rose-500/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_20px_60px_rgba(0,0,0,0.92),0_0_52px_rgba(225,29,72,0.28)]',
    atmosphereGlow: 'radial-gradient(ellipse 100% 62% at 50% -8%, rgba(225, 29, 72, 0.28), transparent 68%)',
  },
  {
    id: 'PANIC',
    label: 'ПАНИКА',
    percent: 96,
    labelClass: 'text-rose-400',
    barClass: 'bg-gradient-to-r from-rose-600 to-rose-400',
    dotClass: 'bg-rose-500 shadow-[0_0_12px_rgba(225,29,72,0.95)]',
    boardAccentClass:
      'border-t-rose-400/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_22px_65px_rgba(0,0,0,0.94),0_0_65px_rgba(225,29,72,0.42)]',
    atmosphereGlow: 'radial-gradient(ellipse 105% 68% at 50% -8%, rgba(225, 29, 72, 0.4), transparent 70%)',
  },
];

const ROUND_EVIDENCE_POOL: Record<GameModeType, Array<{ text: string; code: string }>> = {
  MANIAC_VS_OPERATIVE: [
    { text: 'Камера у чёрного входа зафиксировала силуэт в длинном плаще. На брусчатке осталась пуговица с медным кантом.', code: 'УЛИКА #24-А • СЕКТОР НАБЛЮДЕНИЯ' },
    { text: 'В переулке за телефонной будкой обнаружен свежий отпечаток подошвы и обрывок маршрутной квитанции.', code: 'УЛИКА #24-Б • ТРАСОЛОГИЯ' },
    { text: 'Диспетчерская сообщила о коротком замыкании фонарей ровно за минуту до перемещения в квартале.', code: 'УЛИКА #24-В • ГОРОДСКАЯ СЕТЬ' },
    { text: 'Свидетель из ночной аптеки заметил человека, сверявшего список адресов под козырьком подъезда.', code: 'УЛИКА #24-Г • ОПРОС ОЧЕВИДЦЕВ' },
    { text: 'Криминалисты сняли частицы уличной глины у пожарной лестницы — подозреваемый меняет позицию в толпе.', code: 'УЛИКА #24-Д • ЭКСПЕРТИЗА' },
  ],
  THIEF_HUNT: [
    { text: 'Сейфовый датчик зафиксировал магнитный импульс рядом с витриной. Оцепление стягивается к перекрёстку.', code: 'СВОДКА #11-А • СИГНАЛИЗАЦИЯ' },
    { text: 'На водосточной трубе найдены волокна замшевых перчаток — грабитель уходит через соседние дворы.', code: 'СВОДКА #11-Б • КРИМИНАЛИСТИКА' },
    { text: 'Патрульный экипаж обнаружил сброшенный футляр от монет в двух кварталах от центральной площади.', code: 'СВОДКА #11-В • ПАТРУЛЬ' },
    { text: 'Камера ломбарда засекла поспешную смену верхней одежды в проходной арке.', code: 'СВОДКА #11-Г • НАРУЖНОЕ НАБЛЮДЕНИЕ' },
  ],
  SECRET_SERVICE: [
    { text: 'Пеленгатор перехватил короткую шифрограмму на резервной частоте дипломатического квартала.', code: 'ПЕРЕХВАТ #07-А • РАДИОКОНТРОЛЬ' },
    { text: 'В камере хранения вокзала оставлен пустой дипломат с двойным дном и следами микроплёнки.', code: 'ПЕРЕХВАТ #07-Б • КОНТРРАЗВЕДКА' },
    { text: 'Наружное наблюдение зафиксировало тайную закладку под скамьёй у северного сквера.', code: 'ПЕРЕХВАТ #07-В • АГЕНТУРА' },
    { text: 'Служба безопасности обнаружила поддельный пропуск с печатью закрытого сектора.', code: 'ПЕРЕХВАТ #07-Г • ДОПУСК' },
  ],
  LINE_UP: [
    { text: 'Показания ключевого свидетеля сузили круг примет: подозреваемый избегает прямого света прожекторов.', code: 'ПРОТОКОЛ #03-А • ОПОЗНАНИЕ' },
    { text: 'Сличение архивных карточек выявило несовпадение в заявленном маршруте подозреваемого.', code: 'ПРОТОКОЛ #03-Б • КАРТОТЕКА' },
    { text: 'Эксперт-физиономист отметил характерную деталь одежды на снимке с дорожной камеры.', code: 'ПРОТОКОЛ #03-В • ФОТОРОБОТ' },
  ],
};

export interface TvBoardViewProps {
  gameState: GameState;
  selectedLine?: LastShift | { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null;
  secondsLeft?: number;
  onExit?: () => void;
  onRestart?: (roleAction?: TvRematchRoleAction) => void;
  onExitToLobby?: () => void;
  disconnectedPlayer?: { nickname?: string; clientId?: string; graceTimeoutSec: number } | null;
  hideExit?: boolean;
  isAIThinking?: boolean;
  roomCode?: string;
  morseCode?: string;
  players?: Record<string, { nickname: string; isHost?: boolean }>;
}

const Icons = {
  Clock: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  ),
  AlertCircle: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  ),
  Radar: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
      <line x1="12" y1="2" x2="12" y2="12" />
    </svg>
  ),
  ArrowRight: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-6 h-6">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  ),
  ArrowLeft: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-6 h-6">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  ),
  ArrowDown: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-6 h-6">
      <path d="M12 5v14M19 12l-7 7-7-7" />
    </svg>
  ),
  ArrowUp: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-6 h-6">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  ),
  Terminal: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" y1="19" x2="20" y2="19" />
    </svg>
  ),
  Settings: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  Shield: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
  Crosshair: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5">
      <circle cx="12" cy="12" r="10" />
      <line x1="22" y1="12" x2="18" y2="12" />
      <line x1="6" y1="12" x2="2" y2="12" />
      <line x1="12" y1="6" x2="12" y2="2" />
      <line x1="12" y1="22" x2="12" y2="18" />
    </svg>
  ),
};

const ThinkingBanner: React.FC<{ label: string; className?: string }> = ({ label, className = "" }) => (
  <div className={`neo-clearance-tag neo-clearance-tag--law w-full ${className}`}>
    <div className="neo-clearance-spine" aria-hidden="true" />
    <div className="relative z-10 flex-1 flex items-center justify-center gap-2 py-1.5 px-3 text-blue-200 font-display text-xs font-bold uppercase tracking-wider">
      <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
      <span>{label}</span>
    </div>
  </div>
);

interface TvCellProps {
  char: any;
  index: number;
  isLineActive: boolean;
  inRadarCenter: boolean;
  inRadarArea: boolean;
  isTargetVictim: boolean;
  isUniformedOfficer: boolean;
  mode: GameModeType;
  selectedLineDir?: 'FORWARD' | 'BACKWARD' | null;
  selectedLineType?: 'ROW' | 'COL' | null;
  boardSize: number;
  row: number;
  col: number;
  isError?: boolean;
  shiftTrail: React.ComponentProps<typeof ShiftTrailCell>["shift"];
}

const areTvCellPropsEqual = (prev: TvCellProps, next: TvCellProps): boolean => {
  if (prev.index !== next.index) return false;
  if (prev.row !== next.row) return false;
  if (prev.col !== next.col) return false;
  if (prev.boardSize !== next.boardSize) return false;
  if (prev.isLineActive !== next.isLineActive) return false;
  if (prev.inRadarCenter !== next.inRadarCenter) return false;
  if (prev.inRadarArea !== next.inRadarArea) return false;
  if (prev.isTargetVictim !== next.isTargetVictim) return false;
  if (prev.isUniformedOfficer !== next.isUniformedOfficer) return false;
  if (prev.mode !== next.mode) return false;
  if (prev.selectedLineDir !== next.selectedLineDir) return false;
  if (prev.selectedLineType !== next.selectedLineType) return false;
  if (prev.isError !== next.isError) return false;
  if (prev.shiftTrail?.type !== next.shiftTrail?.type) return false;
  if (prev.shiftTrail?.index !== next.shiftTrail?.index) return false;
  if (prev.shiftTrail?.direction !== next.shiftTrail?.direction) return false;

  const prevChar = prev.char;
  const nextChar = next.char;

  if (prevChar.id !== nextChar.id) return false;
  if (prevChar.name !== nextChar.name) return false;
  if (prevChar.isAlive !== nextChar.isAlive) return false;
  if (prevChar.isExonerated !== nextChar.isExonerated) return false;
  if (prevChar.isRobbed !== nextChar.isRobbed) return false;
  if (characterHasCoin(prevChar, prev.mode) !== characterHasCoin(nextChar, next.mode)) return false;
  if (prevChar.hasCoin !== nextChar.hasCoin) return false;
  if (prevChar.unmaskedSpyIndex !== nextChar.unmaskedSpyIndex) return false;
  if (prevChar.isArrested !== nextChar.isArrested) return false;

  return true;
};

const TvCell: React.FC<TvCellProps> = React.memo(({
  char,
  index,
  isLineActive,
  inRadarCenter,
  inRadarArea,
  isTargetVictim,
  isUniformedOfficer,
  mode,
  selectedLineDir,
  selectedLineType,
  boardSize,
  row,
  col,
  isError = false,
  shiftTrail,
}) => {
  const [imgError, setImgError] = useState(false);
  const isDead = !char.isAlive;
  const isExonerated = char.isExonerated && !isDead;
  const isSecretService = isSecretServiceMode(mode);
  const hasCoin = characterHasCoin(char, mode);
  const spyMeta =
    char.unmaskedSpyIndex !== undefined
      ? SPY_COLORS[char.unmaskedSpyIndex % SPY_COLORS.length]
      : null;
  const portraitUrl = getCharacterPortraitPath(char.id);

  return (
    <div
      className={`relative w-full aspect-square rounded-neo-control sm:rounded-neo-panel overflow-hidden bg-zinc-950/90 border transition-all duration-300 flex flex-col justify-between select-none shadow-md ${
        isError
          ? 'border-rose-500 border-t-2 border-t-rose-400 bg-gradient-to-b from-rose-950/90 via-rose-900/40 to-black shadow-[0_0_30px_rgba(244,63,94,0.8)] z-30 ring-2 ring-rose-500/80'
          : isLineActive
            ? 'border-blue-400 border-t-2 border-t-white bg-gradient-to-b from-blue-950/70 via-blue-900/90 to-black shadow-[0_0_35px_rgba(37,99,235,0.7)] scale-[1.03] z-30 ring-2 ring-blue-300/80'
            : inRadarCenter
              ? 'border-rose-500 border-t-2 border-t-rose-300 shadow-[0_0_25px_rgba(244,63,94,0.65)] bg-gradient-to-b from-rose-950/70 to-black z-20'
              : inRadarArea
                ? 'border-blue-400/80 border-t-2 border-t-blue-300 shadow-[0_0_20px_rgba(59,130,246,0.45)] bg-gradient-to-b from-blue-950/50 to-black z-10'
                : 'border-[color:var(--neo-card-edge)] bg-[image:var(--neo-card-tv-fill)] hover:border-[color:var(--neo-card-edge-hover)] shadow-neo-card'
      }`}
    >
      {/* 1. Фоновое изображение персонажа или силуэт (bg-cover bg-center) */}
      <div className="absolute inset-0 pointer-events-none z-0">
        {!imgError && portraitUrl ? (
          <img
            src={portraitUrl}
            alt={char.name}
            className={`w-full h-full object-cover object-center ${
              isDead ? 'grayscale contrast-110 brightness-50 opacity-80' : 'opacity-90 contrast-110'
            }`}
            onError={() => setImgError(true)}
            decoding="async"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center opacity-30">
            {renderSilhouette(char.id)}
          </div>
        )}
        {isDead && !char.isArrested && (
          <div aria-hidden="true" className="absolute inset-0 bg-rose-950/35" />
        )}
      </div>

      {/* 2. Тонкий стеклянный блик на верхней кромке карточки */}
      <div className="absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-white/[0.1] to-transparent pointer-events-none rounded-t-neo-panel z-base" />

      <ShiftTrailCell shift={shiftTrail} row={row} col={col} rows={boardSize} cols={boardSize} tv />

      {/* 3. Верхняя сервисная строчка (Номер ячейки и статусы офицера/прицела/радара) */}
      <div className="flex items-center justify-between p-1 sm:p-1.5 z-10 w-full pointer-events-none">
        <span
          className={`text-xs 2xl:text-sm font-mono font-bold px-1.5 py-0.5 rounded-md drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${
            isDead
              ? 'bg-zinc-950/90 text-zinc-500 line-through'
              : isExonerated
                ? 'bg-blue-950/90 text-blue-300 border border-blue-500/30'
                : 'bg-black/85 text-zinc-300 border border-white/10'
          }`}
        >
          #{char.id.replace('c', '').padStart(2, '0')}
        </span>

        <div className="flex items-center gap-1">
          {isTargetVictim && !isDead && (
            <span className="p-0.5 sm:p-1 rounded bg-rose-950/90 border border-rose-500/70 text-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.7)]">
              <Icons.Crosshair />
            </span>
          )}
          {isUniformedOfficer && !isDead && (
            <span className="p-0.5 sm:p-1 rounded bg-blue-950/90 border border-blue-500/70 text-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.6)]">
              <Icons.Shield />
            </span>
          )}
          {inRadarCenter && !isDead && (
            <span className="p-0.5 sm:p-1 rounded bg-blue-950/90 border border-blue-500/70 text-blue-300 shadow-[0_0_8px_rgba(59,130,246,0.8)]">
              <Icons.Radar />
            </span>
          )}
        </div>
      </div>

      {/* 4. Облегающая лента-штамп досье (гибрид А + Б: ЖЕРТВА / ВЫБЫЛ, РАСКРЫТ, АЛИБИ, АРЕСТОВАН) */}
      <AnimatePresence>
        {isDead && (
          <div className="neo-stamp-band-zone neo-stamp-band-zone--large bottom-[46px]">
            <motion.div
              key={`tv_dead_${char.id}`}
              data-testid="tv-eliminated-stamp"
              style={{ willChange: 'transform, opacity' }}
              initial={{ opacity: 0, scale: 1.12, y: '-50%', rotate: -6 }}
              animate={{ opacity: 1, scale: 1, y: '-50%', rotate: -6 }}
              exit={{ opacity: 0, scale: 0.95, y: '-50%', rotate: -6 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className={`neo-stamp-band neo-stamp-band--large -left-[9%] -right-[9%] w-[118%] -rotate-6 ${
                char.isArrested && !(isSecretService || char.unmaskedSpyIndex !== undefined)
                  ? 'neo-stamp-band--alibi'
                  : 'neo-stamp-band--dead'
              }`}
            >
              <span className="neo-stamp-band-text">
                {spyMeta && (
                  <span className={`w-2 h-2 rounded-full shrink-0 ${spyMeta.bg || 'bg-rose-500'}`} />
                )}
                <span>
                  {isSecretService || char.unmaskedSpyIndex !== undefined
                    ? (spyMeta?.name ? `РАСКРЫТ: ${spyMeta.name.toUpperCase()}` : 'РАСКРЫТ')
                    : char.isArrested
                      ? 'АРЕСТОВАН'
                      : isManiacMode(mode)
                        ? 'ЖЕРТВА'
                        : 'ВЫБЫЛ'}
                </span>
              </span>
            </motion.div>
          </div>
        )}

        {isExonerated && !isDead && !char.isArrested && (
          <div className="neo-stamp-band-zone neo-stamp-band-zone--large bottom-[46px]">
            <motion.div
              key={`tv_alibi_${char.id}`}
              style={{ willChange: 'transform, opacity' }}
              initial={{ opacity: 0, scale: 1.12, y: '-50%', rotate: -6 }}
              animate={{ opacity: 1, scale: 1, y: '-50%', rotate: -6 }}
              exit={{ opacity: 0, scale: 0.95, y: '-50%', rotate: -6 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="neo-stamp-band neo-stamp-band--large neo-stamp-band--alibi -left-[9%] -right-[9%] w-[118%] -rotate-6"
            >
              <span className="neo-stamp-band-text">АЛИБИ</span>
              <span className="neo-stamp-band-sub">ПОДТВЕРЖДЕНО</span>
            </motion.div>
          </div>
        )}

        {char.isArrested && !isDead && (
          <div className="neo-stamp-band-zone neo-stamp-band-zone--large bottom-[46px]">
            <motion.div
              key={`tv_arrest_${char.id}`}
              style={{ willChange: 'transform, opacity' }}
              initial={{ opacity: 0, scale: 1.12, y: '-50%', rotate: -6 }}
              animate={{ opacity: 1, scale: 1, y: '-50%', rotate: -6 }}
              exit={{ opacity: 0, scale: 0.95, y: '-50%', rotate: -6 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="neo-stamp-band neo-stamp-band--large neo-stamp-band--alibi -left-[9%] -right-[9%] w-[118%] -rotate-6"
            >
              <span className="neo-stamp-band-text">АРЕСТОВАН</span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 5. Стрелки направления маневра на крайних карточках выбранной линии */}
      <AnimatePresence>
        {isLineActive && selectedLineDir && (
          ((selectedLineType === 'ROW' && ((selectedLineDir === 'FORWARD' && col === boardSize - 1) || (selectedLineDir === 'BACKWARD' && col === 0))) ||
           (selectedLineType === 'COL' && ((selectedLineDir === 'FORWARD' && row === boardSize - 1) || (selectedLineDir === 'BACKWARD' && row === 0)))) && (
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.2 }}
              style={{ willChange: 'transform, opacity', transform: 'translateZ(0)' }}
              className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none bg-black/85 rounded-xl"
            >
              <span className="text-white drop-shadow-[0_0_15px_rgba(255,255,255,0.9)]">
                {selectedLineType === 'ROW'
                  ? (selectedLineDir === 'FORWARD' ? <Icons.ArrowRight /> : <Icons.ArrowLeft />)
                  : (selectedLineDir === 'FORWARD' ? <Icons.ArrowDown /> : <Icons.ArrowUp />)}
              </span>
            </motion.div>
          )
        )}
      </AnimatePresence>

      {/* 6. Имя персонажа строго внизу с градиентной подложкой от черного к прозрачному */}
      <div className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-1 sm:pb-1.5 px-1 bg-gradient-to-t from-black/95 via-black/80 to-transparent flex items-end justify-center pointer-events-none">
        <span
          title={char.name}
          className={`block w-full font-bold text-zinc-100 uppercase tracking-tight whitespace-normal text-center leading-[1.15] text-xs 2xl:text-sm drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] font-sans line-clamp-2 ${
            hasCoin && !isDead ? 'pr-4 sm:pr-5' : ''
          }`}
        >
          {char.name}
        </span>
      </div>

      {/* 7. Элегантный минималистичный индикатор монеты */}
      {hasCoin && !isDead && (
        <div
          data-testid="tv-coin-indicator"
          title="Золотая монета"
          className="absolute bottom-1.5 right-1.5 z-20 pointer-events-none flex items-center justify-center"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] filter"
            fill="none"
          >
            <circle cx="12" cy="12" r="9" fill="#EAB308" stroke="#FEF08A" strokeWidth="1.5" />
            <path d="M12 7v10M15 9.5a3 3 0 0 0-6 0c0 3 6 2 6 5a3 3 0 0 1-6 0" stroke="#713F12" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      )}
    </div>
  );
}, areTvCellPropsEqual);

export const TvBoardView: React.FC<TvBoardViewProps> = ({
  gameState,
  selectedLine = null,
  secondsLeft = 60,
  onExit,
  onRestart,
  onExitToLobby,
  disconnectedPlayer,
  hideExit = false,
  isAIThinking,
  roomCode,
  morseCode,
  players,
}) => {
  useWakeLock({ enabled: true });

  const [focusedControl, setFocusedControl] = useState<'NONE' | 'CONTINUE' | 'RESTART' | 'EXIT'>('NONE');
  const isPauseOpen = focusedControl !== 'NONE';
  const isFinished = Boolean(gameState?.winner);
  const boardRef = useRef<HTMLDivElement>(null);
  const [errorCardId, setErrorCardId] = useState<string | null>(null);
  const [internalDisconnectedPlayers, setInternalDisconnectedPlayers] = useState<TvDisconnectedPlayersMap>({});
  const internalDisconnected: TvDisconnectedPlayer | null = useMemo(
    () => getPrimaryDisconnectedPlayer(internalDisconnectedPlayers),
    [internalDisconnectedPlayers]
  );
  const activeDisconnected = disconnectedPlayer ?? internalDisconnected;
  const isDisconnected = Boolean(activeDisconnected);

  useSpatialNavigation({
    containerRef: boardRef,
    initialFocusSelector: '[data-tv-pause-btn="true"]',
    preventInitialScroll: true,
    enabled: !isFinished && !isPauseOpen && !isDisconnected,
  });
  const [tvGraceLeft, setTvGraceLeft] = useState(60);

  const [showRejectNotice, setShowRejectNotice] = useState(false);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorCardTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 10-foot Режиссёрская система событийных баннеров над полем
  const [currentBanner, setCurrentBanner] = useState<{
    id: string;
    priority: 1 | 2 | 3;
    title: string;
    subtitle?: string;
    tone: 'danger' | 'primary' | 'warning' | 'neutral';
    shiftDir?: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';
  } | null>(null);
  const bannerTimeoutRef = useRef<any>(null);
  const currentBannerPriorityRef = useRef<number>(99);

  const showBanner = (
    banner: {
      id: string;
      priority: 1 | 2 | 3;
      title: string;
      subtitle?: string;
      tone: 'danger' | 'primary' | 'warning' | 'neutral';
      shiftDir?: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';
    },
    durationMs: number = 1800
  ) => {
    if (currentBanner && currentBannerPriorityRef.current < banner.priority) {
      return;
    }
    if (bannerTimeoutRef.current) {
      clearTimeout(bannerTimeoutRef.current);
    }
    currentBannerPriorityRef.current = banner.priority;
    setCurrentBanner(banner);
    bannerTimeoutRef.current = setTimeout(() => {
      setCurrentBanner((prev) => {
        if (prev?.id === banner.id) {
          currentBannerPriorityRef.current = 99;
          return null;
        }
        return prev;
      });
    }, durationMs);
  };

  const isAITurn =
    gameState.opponent === 'AI' &&
    !gameState.winner &&
    (isSecretServiceMode(gameState.mode)
      ? gameState.spies?.[gameState.activeSpyIndex ?? 0]?.isAI === true
      : gameState.currentTurn !== gameState.playerRole);
  const activeAIThinking = Boolean(isAIThinking ?? isAITurn);

  // Гарантированно глушим эмбиент лобби при входе на доску ТВ и длинные джинглы при выходе/реванше
  useEffect(() => {
    soundManager.stopTvAmbient?.();
    soundManager.stopJingles?.();
    return () => {
      soundManager.stopJingles?.();
    };
  }, []);

  // Синхронизация геймплейного звука без дублей между socket action и STATE_SYNC
  const serializeShift = (shift: any): string | null =>
    shift ? `${shift.type}:${shift.index}:${shift.direction}` : null;

  const prevLogsCountRef = useRef<number>(gameState?.log?.length || (gameState as any)?.logs?.length || 0);
  const prevLastShiftKeyRef = useRef<string | null>(serializeShift(gameState?.lastShift));
  const prevShiftLogCountRef = useRef<number>(prevLogsCountRef.current);
  const lastSocketActionSoundAtRef = useRef<number>(0);
  const prevWinnerRef = useRef<GameState['winner']>(gameState?.winner ?? null);

  useEffect(() => {
    if (prevWinnerRef.current && !gameState?.winner) {
      // Старт реванша (SWAP / RANDOM / SAME): гасим победный трек и сбрасываем курсоры лога/сдвига
      soundManager.stopJingles?.();
      const resetLogsLen = gameState?.log?.length || (gameState as any)?.logs?.length || 0;
      prevLogsCountRef.current = resetLogsLen;
      prevShiftLogCountRef.current = resetLogsLen;
      prevLastShiftKeyRef.current = serializeShift(gameState?.lastShift);
    }
    prevWinnerRef.current = gameState?.winner ?? null;
  }, [gameState?.winner, gameState?.log, gameState?.lastShift]);

  useEffect(() => {
    const logs = gameState?.log || (gameState as any)?.logs || [];
    if (logs.length < prevLogsCountRef.current) {
      prevLogsCountRef.current = logs.length;
      return;
    }
    if (logs.length > prevLogsCountRef.current) {
      const newEntries = logs.slice(prevLogsCountRef.current);
      prevLogsCountRef.current = logs.length;

      // Если звук действия уже проигран напрямую из события сокета "action", не дублируем его по STATE_SYNC
      if (Date.now() - lastSocketActionSoundAtRef.current < 800) {
        return;
      }

      for (const entry of newEntries) {
        const text = (typeof entry === 'string' ? entry : '').toLowerCase();
        if (text.includes('арест') || text.includes('раскрыт')) {
          playArrestSound();
        } else if (
          text.includes('ликвид') ||
          text.includes('убит') ||
          text.includes('устран') ||
          text.includes('погиб')
        ) {
          playEliminateSound();
        } else if (
          text.includes('допрос') ||
          text.includes('радар') ||
          text.includes('опрос') ||
          text.includes('вопрос') ||
          text.includes('импульс') ||
          text.includes('сканир') ||
          text.includes('радиоперехват')
        ) {
          playRadarPing();
        }
      }
    }
  }, [gameState?.log, (gameState as any)?.logs]);

  // Отслеживание смены хода и отображение 10-foot баннера перехода инициативы (Приоритет 3)
  const prevTurnRef = useRef<string | number | undefined>(undefined);
  useEffect(() => {
    if (!gameState || gameState.winner) return;
    const currentTurnKey = isSecretServiceMode(gameState.mode)
      ? gameState.activeSpyIndex
      : gameState.currentTurn;

    if (prevTurnRef.current !== undefined && prevTurnRef.current !== currentTurnKey) {
      soundManager.play('tapMenu', 0.45);
      if (isSecretServiceMode(gameState.mode)) {
        const spy = gameState.spies?.[gameState.activeSpyIndex ?? 0];
        const spyName = spy?.name || 'Агент';
        showBanner({
          id: `turn_${Date.now()}`,
          priority: 3,
          title: `ХОД ШПИОНА: ${spyName.toUpperCase()}`,
          tone: 'primary',
        }, 1500);
      } else {
        const isKillerTurn = gameState.currentTurn === 'KILLER';
        showBanner({
          id: `turn_${Date.now()}`,
          priority: 3,
          title: isKillerTurn ? 'ХОД ПРЕСТУПНИКА' : 'ХОД ДЕТЕКТИВА',
          tone: isKillerTurn ? 'danger' : 'primary',
        }, 1500);
      }
    }
    prevTurnRef.current = currentTurnKey;
  }, [gameState?.currentTurn, gameState?.activeSpyIndex, gameState?.winner, gameState?.mode, gameState?.spies]);

  // Звуковой отклик и баннер на сдвиг поля (Приоритет 2, единый источник истины без ложных срабатываний на STATE_SYNC)
  useEffect(() => {
    const logs = gameState?.log || (gameState as any)?.logs || [];
    if (!gameState?.lastShift) {
      prevLastShiftKeyRef.current = null;
      prevShiftLogCountRef.current = logs.length;
      return;
    }

    const nextShiftKey = serializeShift(gameState.lastShift);
    const hasNewShiftLog =
      logs.length > prevShiftLogCountRef.current &&
      logs.slice(prevShiftLogCountRef.current).some((entry: unknown) => {
        const text = (typeof entry === 'string' ? entry : '').toLowerCase();
        return (
          text.includes('маневр') ||
          text.includes('сдвиг') ||
          text.includes('ряд') ||
          text.includes('столбец')
        );
      });

    prevShiftLogCountRef.current = logs.length;

    if (nextShiftKey !== prevLastShiftKeyRef.current || hasNewShiftLog) {
      prevLastShiftKeyRef.current = nextShiftKey;
      playShiftSound();
      const { type, index, direction } = gameState.lastShift;
      const isRow = type === 'ROW';
      const isForward = direction === 'FORWARD';
      const shiftDir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' = isRow
        ? (isForward ? 'RIGHT' : 'LEFT')
        : (isForward ? 'DOWN' : 'UP');

      const dirText = isRow
        ? (isForward ? 'ВПРАВО' : 'ВЛЕВО')
        : (isForward ? 'ВНИЗ' : 'ВВЕРХ');

      showBanner({
        id: `shift_${Date.now()}`,
        priority: 2,
        title: isRow ? `СДВИГ РЯДА #${index + 1}` : `СДВИГ СТОЛБЦА #${index + 1}`,
        subtitle: `НАПРАВЛЕНИЕ: ${dirText}`,
        tone: 'primary',
        shiftDir,
      }, 1600);
    }
  }, [gameState?.lastShift, gameState?.log, (gameState as any)?.logs]);

  // Реакция на входящие действия с мобильного пульта и сетевые события
  useEffect(() => {
    const unsub = partyService.subscribe("action", (action: any) => {
      if (
        action?.type === 'KILL_CHARACTER' ||
        action?.type === 'DUEL_ACCUSE' ||
        action?.type === 'ACCUSE_CHARACTER' ||
        action?.type === 'SPY_CATCH'
      ) {
        lastSocketActionSoundAtRef.current = Date.now();
        playEliminateSound();
        showBanner({
          id: `kill_${Date.now()}`,
          priority: 1,
          title: 'ПОКУШЕНИЕ!',
          subtitle: 'Совершена ликвидация',
          tone: 'danger',
        }, 2000);
      } else if (action?.type === 'ACCUSE' || action?.type === 'CAPTURE_SPY') {
        lastSocketActionSoundAtRef.current = Date.now();
        if (action.payload?.isMiss) {
          soundManager.play('deny');
          showBanner({
            id: `deny_${Date.now()}`,
            priority: 1,
            title: 'ОШИБКА ОБВИНЕНИЯ!',
            subtitle: 'Арестован невиновный гражданин',
            tone: 'danger',
          }, 2000);
        } else {
          playArrestSound();
          showBanner({
            id: `arrest_${Date.now()}`,
            priority: 1,
            title: 'АРЕСТ ПРЕСТУПНИКА!',
            subtitle: 'Подозреваемый взят с поличным',
            tone: 'primary',
          }, 2000);
        }
      } else if (action?.type === 'ROB_NEIGHBOR') {
        lastSocketActionSoundAtRef.current = Date.now();
        playStealSound();
        showBanner({
          id: `steal_${Date.now()}`,
          priority: 1,
          title: 'КРАЖА ТРОФЕЯ!',
          subtitle: 'Золотая монета похищена',
          tone: 'warning',
        }, 2000);
      } else if (action?.type === 'EXONERATE') {
        lastSocketActionSoundAtRef.current = Date.now();
        soundManager.play('confirm');
        showBanner({
          id: `alibi_${Date.now()}`,
          priority: 1,
          title: 'АЛИБИ ПОДТВЕРЖДЕНО',
          subtitle: 'Гражданин вне подозрений',
          tone: 'primary',
        }, 2000);
      } else if (
        action?.type === 'DUEL_ASK_QUESTION' ||
        action?.type === 'INTERROGATE_SPY' ||
        action?.type === 'RADAR_SCAN'
      ) {
        lastSocketActionSoundAtRef.current = Date.now();
        playRadarPing();
      } else if (action?.type === 'SYNC_ERROR') {
        // Сервер шлёт SYNC_ERROR вместе с ACTION_REJECTED на один обычный отказ.
        // Для известных причин отказа плашку и звук обрабатывает ACTION_REJECTED,
        // иначе отказ прозвучал бы и отобразился дважды (дедупликация).
        if (isActionRejectReason(action?.reason)) {
          return;
        }
        soundManager.play('deny');
        const errId = action.payload?.errorCardId || action.payload?.targetId || action.errorCardId;
        if (errId) {
          setErrorCardId(errId);
          if (errorCardTimeoutRef.current) clearTimeout(errorCardTimeoutRef.current);
          errorCardTimeoutRef.current = setTimeout(() => setErrorCardId(null), 500);
        }
      } else if (action?.type === 'ACTION_REJECTED') {
        if (rejectTimerRef.current) {
          clearTimeout(rejectTimerRef.current);
        }
        setShowRejectNotice(true);
        rejectTimerRef.current = setTimeout(() => {
          setShowRejectNotice(false);
          rejectTimerRef.current = null;
        }, TV_REJECT_NOTICE_MS);
        soundManager.play('deny');
      } else if (action?.type === 'ERROR') {
        soundManager.play('deny');
        const errId = action.payload?.errorCardId || action.payload?.targetId || action.errorCardId;
        if (errId) {
          setErrorCardId(errId);
          if (errorCardTimeoutRef.current) clearTimeout(errorCardTimeoutRef.current);
          errorCardTimeoutRef.current = setTimeout(() => setErrorCardId(null), 500);
        }
      } else if (action?.type === 'TV_PAUSE_CHANGED') {
        setFocusedControl(action.isPaused ? 'CONTINUE' : 'NONE');
      } else if (action?.type === 'TV_TOGGLE_MUTE') {
        soundManager.toggleMute();
      } else if (action?.type === 'TV_EXIT_TO_LOBBY') {
        onExit?.();
      }
    });

    return () => {
      unsub();
      if (bannerTimeoutRef.current) {
        clearTimeout(bannerTimeoutRef.current);
      }
    };
  }, [onExit]);

  // Снятие таймеров плашки отказа и подсветки ошибки при размонтировании.
  // Отдельный эффект с пустыми зависимостями, чтобы не зависеть от [onExit].
  useEffect(() => {
    return () => {
      if (rejectTimerRef.current) {
        clearTimeout(rejectTimerRef.current);
        rejectTimerRef.current = null;
      }
      if (errorCardTimeoutRef.current) {
        clearTimeout(errorCardTimeoutRef.current);
        errorCardTimeoutRef.current = null;
      }
    };
  }, []);

  // Слушатель событий дисконнекта игроков
  useEffect(() => {
    const handleDisc = (info: { nickname?: string; clientId?: string; graceTimeoutSec: number }) => {
      setInternalDisconnectedPlayers((prev) => addDisconnectedPlayer(prev, info));
      setTvGraceLeft(info.graceTimeoutSec || 60);
    };
    const handleRec = (info?: { clientId?: string; nickname?: string }) => {
      setInternalDisconnectedPlayers((prev) => removeReconnectedPlayer(prev, info));
    };
    const handleRoomStatus = (data: { players?: Record<string, { nickname?: string; isDisconnected?: boolean }> }) => {
      if (data?.players) {
        setInternalDisconnectedPlayers((prev) => syncDisconnectedPlayersFromRoomStatus(prev, data.players));
      }
    };

    const unsubDisc = partyService.subscribe("playerDisconnected", handleDisc);
    const unsubRec = partyService.subscribe("playerReconnected", handleRec);
    const unsubStatus = partyService.subscribe("roomStatus", handleRoomStatus);

    return () => {
      unsubDisc();
      unsubRec();
      unsubStatus();
    };
  }, []);

  // Таймер грейс-периода связи
  useEffect(() => {
    if (!activeDisconnected) return;
    const interval = setInterval(() => {
      setTvGraceLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeDisconnected]);

  // Перехват аппаратной кнопки Назад на Android TV через Capacitor App API
  useEffect(() => {
    if (isFinished) return;
    let listenerHandle: any = null;
    let isMounted = true;
    const togglePause = () => setFocusedControl((current) => current === 'NONE' ? 'CONTINUE' : 'NONE');

    try {
      CapApp.addListener('backButton', togglePause).then((handle) => {
        if (isMounted) {
          listenerHandle = handle;
        } else {
          handle?.remove?.();
        }
      }).catch(() => {
        // Окружение без Capacitor App плагина (браузер / тесты)
      });
    } catch {
      // Защитный fallback
    }

    const handleDomBackButton = (e: Event) => {
      e.preventDefault();
      togglePause();
    };
    document.addEventListener('backbutton', handleDomBackButton);

    return () => {
      isMounted = false;
      document.removeEventListener('backbutton', handleDomBackButton);
      try {
        listenerHandle?.remove?.();
      } catch {
        // Защитный fallback
      }
    };
  }, [isFinished]);

  // Обработчик клавиатуры и ТВ-пульта: изоляция паузы и навигации
  useEffect(() => {
    if (isFinished) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // Escape / Back (ESCAPE = 27, KEYCODE_BACK = 4, Backspace, BrowserBack)
      if (
        e.key === 'Escape' ||
        e.key === 'Backspace' ||
        e.key === 'BrowserBack' ||
        e.keyCode === 27 ||
        e.keyCode === 4 ||
        e.keyCode === 8
      ) {
        e.preventDefault();
        e.stopPropagation();
        setFocusedControl((current) => current === 'NONE' ? 'CONTINUE' : 'NONE');
        return;
      }

      if (!isPauseOpen && !isDisconnected) return;

      const controls: (typeof focusedControl)[] = ['CONTINUE'];
      if (onRestart) controls.push('RESTART');
      if (onExit && !hideExit) controls.push('EXIT');

      if (e.key === 'Tab') {
        e.preventDefault();
        const index = controls.indexOf(focusedControl);
        const currentIndex = index === -1 ? 0 : index;
        const direction = e.shiftKey ? -1 : 1;
        setFocusedControl(controls[(currentIndex + direction + controls.length) % controls.length]);
        return;
      }

      // Модалка паузы ОТКРЫТА: управляем фокусом контролов с пульта
      // D-Pad Left: фокус на Реванш (НАЧАТЬ ЗАНОВО)
      if (e.key === 'ArrowLeft' || e.keyCode === 37 || e.keyCode === 21) {
        e.preventDefault();
        if (onRestart) setFocusedControl('RESTART');
        return;
      }

      // D-Pad Right: фокус на Выход
      if (e.key === 'ArrowRight' || e.keyCode === 39 || e.keyCode === 22) {
        e.preventDefault();
        if (onExit && !hideExit) setFocusedControl('EXIT');
        return;
      }

      // D-Pad Up: последовательно вверх (CONTINUE ↔ RESTART ↔ EXIT)
      if (e.key === 'ArrowUp' || e.keyCode === 38 || e.keyCode === 19) {
        e.preventDefault();
        const index = controls.indexOf(focusedControl);
        const currentIndex = index === -1 ? 0 : index;
        setFocusedControl(controls[(currentIndex - 1 + controls.length) % controls.length]);
        return;
      }

      // D-Pad Down: последовательно вниз (CONTINUE ↔ RESTART ↔ EXIT)
      if (e.key === 'ArrowDown' || e.keyCode === 40 || e.keyCode === 20) {
        e.preventDefault();
        const index = controls.indexOf(focusedControl);
        const currentIndex = index === -1 ? 0 : index;
        setFocusedControl(controls[(currentIndex + 1) % controls.length]);
        return;
      }

      // Enter / Select (DPAD_CENTER = 23, ENTER = 66, Space = 32, Enter = 13) -> выполнение действия
      if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13 || e.keyCode === 32 || e.keyCode === 23 || e.keyCode === 66) {
        e.preventDefault();
        if (focusedControl === 'RESTART' && onRestart) {
          setFocusedControl('NONE');
          onRestart();
        } else if (focusedControl === 'EXIT' && onExit) {
          setFocusedControl('NONE');
          onExit();
        } else if (focusedControl === 'CONTINUE') {
          setFocusedControl('NONE');
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusedControl, isPauseOpen, isDisconnected, onRestart, onExit, hideExit, isFinished]);

  useEffect(() => {
    if (isDisconnected) {
      setFocusedControl((prev) => (prev === 'NONE' ? 'CONTINUE' : prev));
    } else {
      setFocusedControl((prev) => (prev !== 'NONE' ? 'NONE' : prev));
    }
  }, [isDisconnected]);

  const prevFocusedControlRef = useRef(focusedControl);
  useEffect(() => {
    if (prevFocusedControlRef.current !== 'NONE' && focusedControl === 'NONE' && !isFinished && !isDisconnected) {
      boardRef.current?.querySelector<HTMLElement>('[data-tv-pause-btn="true"]')?.focus({ preventScroll: true });
    }
    prevFocusedControlRef.current = focusedControl;
  }, [focusedControl, isFinished, isDisconnected]);

  useEffect(() => {
    if (isFinished) setFocusedControl('NONE');
  }, [isFinished]);

  const isSecretService = gameState?.mode === 'SECRET_SERVICE';
  const spies = gameState?.spies || [];
  const activeSpyIndex = gameState?.activeSpyIndex ?? 0;
  const activeSpy = spies[activeSpyIndex];
  const currentTurn = gameState?.currentTurn || 'KILLER';
  const isKillerTurn = currentTurn === 'KILLER';

  let killerScore = 0;
  let killerTarget = 4;
  let detectiveScore = 0;
  let detectiveTarget = 1;

  if (isSecretService) {
    killerTarget = gameState?.spyTargetTrophies ?? 3;
    detectiveTarget = killerTarget;
  } else if (gameState?.mode === 'LINE_UP') {
    killerScore = gameState?.duelPenalties?.KILLER ?? 0;
    detectiveScore = gameState?.duelPenalties?.DETECTIVE ?? 0;
    killerTarget = 3;
    detectiveTarget = 3;
  } else if (gameState?.mode === 'THIEF_HUNT') {
    killerScore = gameState?.trophiesKiller ?? 0;
    killerTarget = 10;
    detectiveScore = gameState?.winner === 'DETECTIVE' ? 1 : 0;
    detectiveTarget = 1;
  } else if (gameState?.mode === 'MANIAC_VS_OPERATIVE') {
    killerScore = gameState?.killCount ?? 0;
    killerTarget = 4;
    detectiveScore = gameState?.winner === 'DETECTIVE' ? 1 : 0;
    detectiveTarget = 1;
  }

  const activeTurnName = useMemo(() => {
    if (isSecretService) return activeSpy?.name || 'Агент';
    return isKillerTurn ? getKillerRoleName(gameState?.mode) : getDetectiveRoleName(gameState?.mode);
  }, [isSecretService, activeSpy, gameState?.mode, isKillerTurn]);

  const killerRoleName = getKillerRoleName(gameState?.mode);
  const detectiveRoleName = getDetectiveRoleName(gameState?.mode);
  const canonicalGameModeName = getCanonicalGameModeName(gameState?.mode);

  const boardSize = gameState?.board?.length || 5;
  const flatCards = (gameState?.board || []).flat();

  const deadCardsCount = useMemo(() => flatCards.filter((c) => !c.isAlive).length, [flatCards]);
  const logEntriesCount = gameState?.log?.length ?? 0;
  const roundNumber = Math.max(1, Math.floor(logEntriesCount / 2) + 1);

  // Механика №3: Шкала паранойи / Накал в городе (авторасчёт из раунда и доли выбывших + ручное переключение)
  const autoTensionIdx = useMemo(() => {
    const totalCards = Math.max(1, flatCards.length);
    const eliminatedShare = deadCardsCount / totalCards;
    const goalRatio = killerTarget > 0 ? killerScore / killerTarget : 0;
    const roundProgress = Math.min(1, (roundNumber - 1) / 7);
    const metric = Math.max(goalRatio * 0.9, eliminatedShare * 2.2, roundProgress);
    if (metric >= 0.75) return 3;
    if (metric >= 0.5) return 2;
    if (metric >= 0.25) return 1;
    return 0;
  }, [flatCards.length, deadCardsCount, killerScore, killerTarget, roundNumber]);

  const [manualTensionIdx, setManualTensionIdx] = useState<number | null>(null);

  useEffect(() => {
    if (logEntriesCount === 0 && deadCardsCount === 0) {
      setManualTensionIdx(null);
    }
  }, [logEntriesCount, deadCardsCount]);

  const activeTensionIdx = manualTensionIdx ?? autoTensionIdx;
  const activeTension = TV_TENSION_STAGES[activeTensionIdx] ?? TV_TENSION_STAGES[0];

  const handleCycleTension = () => {
    soundManager.play('click');
    setManualTensionIdx((activeTensionIdx + 1) % TV_TENSION_STAGES.length);
  };

  // Механика №2: Вскрываемый конверт «Улика раунда» (автопривязка к раунду/фазе + открытие кликом или сменой раунда)
  const [isEvidenceOpen, setIsEvidenceOpen] = useState<boolean>(false);
  const prevRoundRef = useRef<number>(roundNumber);

  useEffect(() => {
    if (roundNumber !== prevRoundRef.current) {
      prevRoundRef.current = roundNumber;
      setIsEvidenceOpen(roundNumber > 1);
    }
  }, [roundNumber]);

  const roundEvidence = useMemo(() => {
    const modeKey: GameModeType = gameState?.mode || GAME_MODES.MANIAC_VS_OPERATIVE;
    const pool = ROUND_EVIDENCE_POOL[modeKey] || ROUND_EVIDENCE_POOL.MANIAC_VS_OPERATIVE;
    const phaseOffset = isKillerTurn ? 0 : 1;
    const baseItem = pool[(roundNumber - 1 + phaseOffset) % pool.length];
    const phaseTitle = isSecretService
      ? 'АГЕНТУРНАЯ СВОДКА'
      : isKillerTurn
        ? 'НОЧНОЙ ОТЧЁТ'
        : 'СВОДКА СЛЕДСТВИЯ';
    return {
      text: baseItem.text,
      meta: `${baseItem.code} • ${phaseTitle}`,
    };
  }, [gameState?.mode, roundNumber, isKillerTurn, isSecretService]);

  const radarTargetId = gameState?.interrogationRadar?.targetId;
  const radarCoords = useMemo(() => {
    if (!radarTargetId || !gameState?.board) return null;
    for (let r = 0; r < boardSize; r++) {
      for (let c = 0; c < boardSize; c++) {
        if (gameState.board[r]?.[c]?.id === radarTargetId) {
          return { row: r, col: c };
        }
      }
    }
    return null;
  }, [radarTargetId, gameState?.board, boardSize]);

  const isRadarCell = (row: number, col: number) => {
    if (!radarCoords) return false;
    return Math.abs(radarCoords.row - row) <= 1 && Math.abs(radarCoords.col - col) <= 1;
  };

  const isRadarCenter = (row: number, col: number) => {
    if (!radarCoords) return false;
    return radarCoords.row === row && radarCoords.col === col;
  };

  const isLineSelected = (row: number, col: number) => {
    if (!selectedLine) return false;
    if (selectedLine.type === 'ROW' && selectedLine.index === row) return true;
    if (selectedLine.type === 'COL' && selectedLine.index === col) return true;
    return false;
  };

  const selectedLineType = selectedLine?.type || null;
  const selectedLineIdx = selectedLine ? selectedLine.index + 1 : 0;
  const selectedLineDir = (selectedLine as any)?.direction || null;

  const roleSpecificActions = useMemo(() => {
    if (gameState?.mode === 'THIEF_HUNT') {
      if (isKillerTurn) {
        return [
          { name: 'КРАЖА', desc: 'Кража трофея у соседа в радиусе 3×3', badge: 'ДОСТУПНО', icon: <ActionIcons.Rob className="w-3.5 h-3.5 text-amber-400" />, tone: 'amber' as const },
          { name: 'КОНСПИРАЦИЯ', desc: 'Смена маскировки на новую', badge: 'ДОСТУПНО', icon: <ActionIcons.Disguise className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
        ];
      }
      return [
        { name: 'ВЫЗОВ ПАТРУЛЯ', desc: 'Оцепление сектора и допрос жителей', badge: 'ДОСТУПНО', icon: <ActionIcons.Patrol className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
        { name: 'ЗАДЕРЖАНИЕ', desc: 'Поимка грабителя с поличным', badge: '1 ПОПЫТКА', icon: <ActionIcons.Arrest className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
      ];
    }
    if (gameState?.mode === 'SECRET_SERVICE') {
      return [
        { name: 'РАЗОБЛАЧЕНИЕ', desc: 'Проверка принадлежности к спецслужбам', badge: 'ДОСТУПНО', icon: <ActionIcons.Kill className="w-3.5 h-3.5 text-rose-400" />, tone: 'red' as const },
        { name: 'ОПРОС СВИДЕТЕЛЕЙ', desc: 'Сбор агентурных данных в секторе', badge: 'ДОСТУПНО', icon: <ActionIcons.Interrogate className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
        { name: 'ЗАЧИСТКА', desc: 'Устранение раскрытого агента', badge: 'ДОСТУПНО', icon: <ActionIcons.Cleanup className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
      ];
    }
    if (gameState?.mode === 'LINE_UP') {
      return [
        { name: 'ВОПРОС', desc: 'Выяснение примет подозреваемого', badge: 'ДОСТУПНО', icon: <ActionIcons.Interrogate className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
        { name: 'ОБВИНЕНИЕ', desc: 'Окончательное задержание на очной ставке', badge: '1 ПОПЫТКА', icon: <ActionIcons.Arrest className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
      ];
    }
    if (isKillerTurn) {
      return [
        { name: 'ЛИКВИДАЦИЯ', desc: 'Устранение цели в радиусе 3×3', badge: 'ДОСТУПНО', icon: <ActionIcons.Kill className="w-3.5 h-3.5 text-rose-400" />, tone: 'red' as const },
        { name: 'ЗАЧИСТКА', desc: 'Уничтожение улик на месте преступления', badge: 'ДОСТУПНО', icon: <ActionIcons.Cleanup className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
        { name: 'КОНСПИРАЦИЯ', desc: 'Экстренная смена маскировки и уход от слежки', badge: 'ДОСТУПНО', icon: <ActionIcons.Disguise className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
      ];
    }
    return [
      { name: 'ПРОВЕРКА АЛИБИ', desc: 'Опрос свидетеля в радиусе 3×3', badge: 'ДОСТУПНО', icon: <ActionIcons.Exonerate className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
      { name: 'ЗАДЕРЖАНИЕ', desc: 'Задержание подозреваемого маньяка', badge: '1 ПОПЫТКА', icon: <ActionIcons.Arrest className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
    ];
  }, [gameState?.mode, isKillerTurn]);

  if (gameState?.winner) {
    const winningSpy = isSecretService
      ? (spies.find((s) => s.id === gameState.winner) ||
         (gameState.winner === 'KILLER' ? spies[0] : gameState.winner === 'DETECTIVE' ? spies[1] : null))
      : null;
    const isKillerWinner = gameState.winner === 'KILLER' || Boolean(winningSpy && spies[0]?.id === winningSpy.id);
    const killerTargetId =
      winningSpy?.secretId ||
      gameState.killerSecretId ||
      (gameState as any).killerId ||
      (gameState as any).criminalId;
    let finalKillerChar = flatCards.find((c) => c.id === killerTargetId);
    if (!finalKillerChar && flatCards.length > 0) {
      finalKillerChar = flatCards.find((c) => c.isAlive) || flatCards[0];
    }
    const finalDetectiveChar =
      flatCards.find((c) => c.id === gameState.detectiveSecretId) ||
      flatCards.find((c) => c.id !== finalKillerChar?.id);

    const playerList = Object.values(players || {});
    const killerNickname = playerList.find((p) => p.isHost)?.nickname || 'Преступник';
    const detectiveNickname = playerList.find((p) => !p.isHost)?.nickname || 'Детектив';

    const stateWithTurn = gameState as { turnCount?: number; turnNumber?: number; history?: unknown[] };
    const turnCount =
      stateWithTurn.turnCount ||
      stateWithTurn.turnNumber ||
      stateWithTurn.history?.length ||
      (gameState.log ? Math.max(1, Math.floor(gameState.log.length / 2)) : 1);
    const elapsedTime = (gameState as any).elapsedTime || (gameState as any).matchDuration || '--:--';

    return (
      <TvVictoryScreen
        winner={isKillerWinner ? 'KILLER' : 'DETECTIVE'}
        mode={gameState.mode}
        killer={finalKillerChar}
        detective={finalDetectiveChar}
        killerNickname={killerNickname}
        detectiveNickname={detectiveNickname}
        elapsedTime={elapsedTime}
        turnCount={turnCount}
        eliminatedCount={flatCards.filter((c) => !c.isAlive).length}
        onRestart={onRestart || (() => {})}
        onExitToLobby={onExitToLobby || onExit || (() => {})}
      />
    );
  }

  return (
    <div
      ref={boardRef}
      data-tv-tension={activeTension.id}
      className="tv-root flex h-screen w-screen flex-col bg-background-main text-zinc-100 select-none overflow-hidden p-3 sm:p-4 lg:p-6 gap-2 sm:gap-2.5 font-sans relative box-border"
    >
      {/* Кинематографичный радиальный градиент Neo-Noir + динамическое акцентное свечение накала */}
      <div aria-hidden="true" className="absolute inset-0 bg-[image:var(--neo-tv-atmosphere)] pointer-events-none" />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none transition-all duration-500"
        style={{ background: activeTension.atmosphereGlow }}
      />

      {/* Верхний компактный хедер телевизора */}
      <div className="neo-panel flex items-center justify-between gap-4 px-neo-panel py-2 rounded-neo-panel border-t-2 border-t-rose-500/50 shrink-0 z-10">
        {/* Статусы и счета участников */}
        <div className="flex items-center gap-5 lg:gap-7 min-w-0">
          {isSecretService && spies.length > 0 ? (
            spies.map((spy, idx) => {
              const color = SPY_COLORS[idx % SPY_COLORS.length];
              return (
                <div key={spy.id || idx} className="flex items-center gap-2.5">
                  <span className={`h-3 w-3 rounded-full ${color.bg} border ${color.border} shadow-[0_0_8px_rgba(255,255,255,0.4)]`} />
                  <span className="text-base sm:text-lg font-bold tracking-wide text-zinc-200 font-display whitespace-normal break-words leading-tight">
                    {spy.name}: <span className={`${color.text} font-mono font-black text-lg sm:text-2xl`}>{spy.trophies}/{killerTarget}</span>
                  </span>
                </div>
              );
            })
          ) : (
            <>
              <div className="flex items-center gap-3">
                <span className="h-3 w-3 rounded-full bg-accent-danger shadow-[0_0_10px_rgba(225,29,72,0.8)] shrink-0" />
                <div className="leading-tight">
                  <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-400 block font-bold">{killerRoleName}</span>
                  <span className="text-lg sm:text-2xl font-mono font-black text-rose-400">
                    {killerScore} <span className="text-xs sm:text-sm text-zinc-300 font-display font-bold uppercase tracking-wider">/ {killerTarget} {gameState?.mode === 'THIEF_HUNT' ? 'УКРАДЕНО' : isSecretService ? 'КОМПРОМАТА' : 'ЖЕРТВ'}</span>
                  </span>
                </div>
              </div>
              <div className="h-7 w-px bg-white/10 shrink-0" />
              <div className="flex items-center gap-3">
                <span className="h-3 w-3 rounded-full bg-accent-primary shadow-[0_0_10px_rgba(37,99,235,0.8)] shrink-0" />
                <div className="leading-tight">
                  <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-400 block font-bold">{detectiveRoleName}</span>
                  <span className="text-lg sm:text-2xl font-mono font-black text-blue-400">
                    {detectiveScore} <span className="text-xs sm:text-sm text-zinc-300 font-display font-bold uppercase tracking-wider">/ {detectiveTarget} {gameState?.mode === 'THIEF_HUNT' ? 'ПАТРУЛЕЙ' : isSecretService ? 'КОМПРОМАТА' : 'ОПРАВДАНО'}</span>
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Правый блок статус-бара: Индикатор «Накал в городе» + Кнопка меню паузы */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-testid="tv-city-tension"
            onClick={handleCycleTension}
            title="Нажмите, чтобы переключить уровень накала в городе"
            className="neo-panel neo-btn rounded-neo-control px-3 py-1.5 flex items-center gap-3 text-left border border-white/15 hover:border-white/30"
          >
            <div>
              <div className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-zinc-400 leading-none">
                <span aria-hidden="true" className={`w-2 h-2 rounded-full ${activeTension.dotClass}`} />
                <span>НАКАЛ В ГОРОДЕ</span>
              </div>
              <div
                data-testid="tv-city-tension-label"
                className={`font-display text-sm sm:text-base font-bold uppercase tracking-wider leading-tight mt-0.5 ${activeTension.labelClass}`}
              >
                {activeTension.label}
              </div>
            </div>
            <div className="w-20 sm:w-24 h-2.5 rounded-full bg-background-main border border-white/10 overflow-hidden p-0.5 shrink-0">
              <div
                className={`h-full rounded-full transition-all duration-500 ${activeTension.barClass}`}
                style={{ width: `${activeTension.percent}%` }}
              />
            </div>
          </button>

          <Button
            variant="secondary"
            data-tv-pause-btn="true"
            tabIndex={0}
            onClick={() => setFocusedControl('CONTINUE')}
            className="neo-btn neo-btn-secondary px-4 py-2 text-xs sm:text-sm font-display font-bold uppercase tracking-wider gap-2 focus:outline-none focus:scale-105 focus:border-white focus:shadow-[0_0_20px_rgba(255,255,255,0.35)]"
          >
            <Icons.Settings />
            <span>МЕНЮ ПАУЗЫ [ESC]</span>
          </Button>
        </div>
      </div>

      {/* Основная рабочая зона экрана ТВ: строго 2 зоны (~68% Игровое поле | ~32% Инфо-панель) */}
      <div className="flex-1 flex gap-3 sm:gap-4 lg:gap-5 min-h-0 overflow-hidden z-10">
        {/* ЛЕВАЯ ЗОНА (~68%): Primary Stage (Поле 5×5 с монолитной тактической плитой и свечением накала) */}
        <div className="w-[66%] lg:w-[68%] h-full flex items-center justify-center min-w-0">
          <div
            className={`neo-panel relative w-full h-full max-w-[min(100%,calc(100vh-110px))] max-h-full aspect-square p-2 sm:p-2.5 2xl:p-3 rounded-neo-panel-large border-t-2 transition-shadow duration-500 flex items-center justify-center ${activeTension.boardAccentClass}`}
          >
            {/* 10-foot Режиссёрский событийный баннер над полем */}
            <AnimatePresence>
              {currentBanner && (
                <motion.div
                  key={currentBanner.id}
                  data-testid="tv-event-banner"
                  initial={{ opacity: 0, y: -20, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.95 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="absolute top-2.5 left-1/2 -translate-x-1/2 z-40 pointer-events-none w-auto max-w-[90%]"
                >
                  <div
                    className={`neo-clearance-tag ${
                      currentBanner.tone === 'danger'
                        ? 'neo-clearance-tag--threat text-rose-100'
                        : 'neo-clearance-tag--law text-zinc-100'
                    }`}
                  >
                    <div className="neo-clearance-spine" aria-hidden="true" />
                    <div className="relative z-10 flex items-center gap-3 px-4 py-2">
                      {currentBanner.shiftDir ? (
                        <div className="p-1 rounded-neo-control bg-white/10 text-blue-300 shrink-0">
                          {currentBanner.shiftDir === 'LEFT' && <Icons.ArrowLeft />}
                          {currentBanner.shiftDir === 'RIGHT' && <Icons.ArrowRight />}
                          {currentBanner.shiftDir === 'UP' && <Icons.ArrowUp />}
                          {currentBanner.shiftDir === 'DOWN' && <Icons.ArrowDown />}
                        </div>
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`shrink-0 ${currentBanner.tone === 'danger' ? 'text-rose-300' : 'text-blue-300'}`}
                        >
                          {currentBanner.tone === 'danger' ? (
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4">
                              <circle cx="12" cy="12" r="8" />
                              <line x1="22" y1="12" x2="18" y2="12" />
                              <line x1="6" y1="12" x2="2" y2="12" />
                              <line x1="12" y1="6" x2="12" y2="2" />
                              <line x1="12" y1="22" x2="12" y2="18" />
                            </svg>
                          ) : (
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4">
                              <circle cx="11" cy="11" r="7" />
                              <line x1="20" y1="20" x2="16.2" y2="16.2" />
                            </svg>
                          )}
                        </span>
                      )}
                      <div className="flex flex-col text-left">
                        <span className="font-display font-black text-sm sm:text-base tracking-wider uppercase text-white drop-shadow">
                          {currentBanner.title}
                        </span>
                        {currentBanner.subtitle && (
                          <span className="text-xs font-mono tracking-wider text-zinc-300 opacity-90 uppercase font-semibold">
                            {currentBanner.subtitle}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {showRejectNotice && (
                <motion.div
                  key="tv-reject-banner"
                  data-testid="tv-reject-banner"
                  role="status"
                  aria-live="polite"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="absolute bottom-3 left-1/2 -translate-x-1/2 z-40 max-w-[92%] pointer-events-none"
                >
                  <div className="neo-clearance-tag neo-clearance-tag--threat text-rose-100 shadow-[0_0_32px_rgba(225,29,72,0.4)]">
                    <div className="neo-clearance-spine" aria-hidden="true" />
                    <div className="relative z-10 flex items-center gap-3 px-5 py-3">
                      <span className="shrink-0 text-rose-300" aria-hidden="true">
                        <Icons.AlertCircle />
                      </span>
                      <span className="font-display text-base sm:text-lg 2xl:text-xl uppercase tracking-wider leading-snug whitespace-normal break-words">
                        Действие отклонено
                      </span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div
              className="grid gap-1.5 sm:gap-2 2xl:gap-2.5 w-full h-full"
              style={{
                gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))`,
              }}
            >
              {flatCards.map((char, index) => {
                const row = Math.floor(index / boardSize);
                const col = index % boardSize;
                const isLineActive = isLineSelected(row, col);
                const inRadarArea = isRadarCell(row, col);
                const inRadarCenter = isRadarCenter(row, col);
                const isWrappingCell = Boolean(
                  gameState?.lastShift &&
                    ((gameState.lastShift.type === "ROW" &&
                      gameState.lastShift.index === row &&
                      (gameState.lastShift.direction === "FORWARD" ? col === 0 : col === boardSize - 1)) ||
                     (gameState.lastShift.type === "COL" &&
                      gameState.lastShift.index === col &&
                      (gameState.lastShift.direction === "FORWARD" ? row === 0 : row === boardSize - 1)))
                );
                const cellZIndex = isWrappingCell
                  ? "z-0"
                  : isLineActive
                    ? "z-30"
                    : inRadarCenter
                      ? "z-board-overlay"
                      : inRadarArea
                        ? "z-20"
                        : "z-10";

                return (
                  <motion.div
                    key={char.id || `cell_${index}`}
                    layout
                    style={{ willChange: 'transform, opacity', transform: 'translateZ(0)' }}
                    animate={char.id === errorCardId ? { x: [-8, 8, -5, 5, 0] } : undefined}
                    transition={char.id === errorCardId ? { duration: 0.4 } : { type: "spring", bounce: 0.2, duration: 0.5 }}
                    className={`w-full h-full relative ${cellZIndex}`}
                  >
                    <TvCell
                      char={char}
                      index={index}
                      isLineActive={isLineActive}
                      inRadarCenter={inRadarCenter}
                      inRadarArea={inRadarArea}
                      isTargetVictim={Boolean(isManiacMode(gameState?.mode) && gameState?.victimList?.[0] === char.id)}
                      isUniformedOfficer={Boolean(gameState?.uniformedOfficers?.includes(char.id))}
                      mode={gameState?.mode || GAME_MODES.MANIAC_VS_OPERATIVE}
                      selectedLineDir={selectedLineDir}
                      selectedLineType={selectedLineType}
                      boardSize={boardSize}
                      row={row}
                      col={col}
                      isError={char.id === errorCardId}
                      shiftTrail={gameState?.showLastShiftTrail ? gameState.lastShift : null}
                    />
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ПРАВАЯ ЗОНА (~32%): Терминал хода и хроники расследования */}
        <div className="w-[34%] lg:w-[32%] h-full flex flex-col gap-2 sm:gap-2.5 min-w-0 min-h-0 overflow-hidden">
          
          {/* Индикатор раздумий AI-бота */}
          {activeAIThinking && (
            <ThinkingBanner label="СИСТЕМА АНАЛИЗИРУЕТ" className="shrink-0" />
          )}

          {/* БЛОК 1: ТЕКУЩИЙ АКТИВНЫЙ ХОД (тактический ярлык доступа без утечки тайной роли) */}
          <div
            data-testid="tv-active-turn-card"
            className={`neo-clearance-tag shrink-0 transition-all duration-300 ${
              isKillerTurn ? 'neo-clearance-tag--threat' : 'neo-clearance-tag--law'
            }`}
          >
            <div className="neo-clearance-spine" aria-hidden="true" />
            <div className="relative z-10 flex items-center gap-3 p-2.5 sm:p-3 min-w-0 flex-1">
              <div
                aria-hidden="true"
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-neo-control flex items-center justify-center shrink-0 border ${
                  isKillerTurn
                    ? 'bg-rose-950/85 border-rose-500/50 text-rose-300'
                    : 'bg-blue-950/85 border-blue-500/50 text-blue-300'
                }`}
              >
                {isKillerTurn ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-5 h-5">
                    <circle cx="12" cy="12" r="8" />
                    <line x1="22" y1="12" x2="18" y2="12" />
                    <line x1="6" y1="12" x2="2" y2="12" />
                    <line x1="12" y1="6" x2="12" y2="2" />
                    <line x1="12" y1="22" x2="12" y2="18" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-5 h-5">
                    <circle cx="11" cy="11" r="7" />
                    <line x1="20" y1="20" x2="16.2" y2="16.2" />
                  </svg>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-base sm:text-lg 2xl:text-xl font-black tracking-wider uppercase whitespace-normal break-words text-white drop-shadow leading-tight font-display">
                  ХОД: {activeTurnName.toUpperCase()}
                </div>
              </div>
            </div>
          </div>

          {/* БЛОК 2: ДОСТУПНЫЕ ДЕЙСТВИЯ ТЕКУЩЕЙ РОЛИ (FLEX-1 СО СКРОЛЛОМ) */}
          <div
            className={`neo-dossier-folder ${
              isKillerTurn ? 'neo-dossier-folder--threat' : 'neo-dossier-folder--law'
            } flex-1 min-h-0`}
          >
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 px-2.5 py-2 sm:px-3 2xl:py-2.5 flex flex-col gap-1.5 overflow-hidden">
              {/* Блок «Выбранная линия» */}
              {selectedLine ? (
                <div className="neo-clearance-tag neo-clearance-tag--law shrink-0">
                  <div className="neo-clearance-spine" aria-hidden="true" />
                  <div className="relative z-10 flex-1 px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <div className="text-xs font-display uppercase tracking-widest text-blue-300 flex items-center gap-1.5 font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                      ВЫБРАННАЯ ЛИНИЯ
                    </div>
                    <div className="text-sm sm:text-base font-black text-white tracking-wide flex items-center justify-between gap-2 font-display">
                      <span>{selectedLineType === 'ROW' ? `РЯД #${selectedLineIdx}` : `СТОЛБЕЦ #${selectedLineIdx}`}</span>
                      {selectedLineDir && (
                        <span className="text-xs font-display uppercase text-blue-100 font-black px-2 py-0.5 rounded-neo-card-compact bg-blue-950/90 border border-blue-400/60">
                          {selectedLineType === 'ROW'
                            ? (selectedLineDir === 'FORWARD' ? 'ВПРАВО →' : '← ВЛЕВО')
                            : (selectedLineDir === 'FORWARD' ? 'ВНИЗ ↓' : '↑ ВВЕРХ')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Заголовок блока действий */}
              <div className="flex items-center text-xs font-display font-bold uppercase tracking-widest text-zinc-300 shrink-0">
                <span className="flex items-center gap-1.5 whitespace-normal break-words leading-tight">
                  <span className={`h-2 w-2 rounded-full shrink-0 ${isKillerTurn ? 'bg-[#E11D48]' : 'bg-[#2563EB]'}`} />
                  ДЕЙСТВИЯ: {activeTurnName.toUpperCase()}
                </span>
              </div>

              {/* Список действий со скроллом */}
              <div className="flex-1 overflow-y-auto min-h-0 pr-1 custom-scrollbar">
                {/* Маневр поля */}
                <div className={`py-1.5 px-2 flex items-center justify-between gap-2 transition-all rounded-lg ${
                  selectedLine ? 'bg-blue-950/35' : ''
                }`}>
                  <div className="flex items-stretch gap-2.5 flex-1 min-w-0">
                    <span aria-hidden="true" className="w-1 rounded-full bg-[#2563EB] shrink-0" />
                    <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-neo-card-compact bg-blue-600/20 border border-blue-400/50 flex items-center justify-center text-blue-300 shrink-0 self-center">
                      <ActionIcons.Shift className="w-3.5 h-3.5" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-base lg:text-lg leading-tight font-black uppercase text-white tracking-wide whitespace-normal break-words font-display">
                        МАНЕВР ПОЛЯ
                      </div>
                      <div data-tv-action-description className="font-sans text-sm lg:text-base 2xl:text-lg leading-tight text-zinc-300">
                        {selectedLine ? 'Маневр линии активен' : 'Сдвиг ряда или столбца'}
                      </div>
                    </div>
                  </div>
                  {selectedLine && (
                    <span className="shrink-0 text-xs font-display font-bold px-2 py-0.5 rounded-neo-card-compact neo-btn-law text-white">
                      В ПРОЦЕССЕ
                    </span>
                  )}
                </div>

                {/* Специфические действия роли */}
                {roleSpecificActions.map((act, i) => {
                  const markerColor = act.tone === 'red'
                    ? 'bg-[#E11D48]'
                    : act.tone === 'blue'
                      ? 'bg-[#2563EB]'
                      : act.tone === 'amber'
                        ? 'bg-[#F59E0B]'
                        : isKillerTurn
                          ? 'bg-[#E11D48]'
                          : 'bg-[#2563EB]';

                  return (
                    <div key={i} className="neo-dossier-perforation py-1.5 px-2 flex items-center justify-between gap-2">
                      <div className="flex items-stretch gap-2.5 flex-1 min-w-0">
                        <span aria-hidden="true" className={`w-1 rounded-full shrink-0 ${markerColor}`} />
                        <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-neo-card-compact bg-background-main/80 border border-white/10 flex items-center justify-center shrink-0 self-center">
                          {act.icon}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-base lg:text-lg leading-tight font-black uppercase text-white tracking-wide whitespace-normal break-words font-display">
                            {act.name}
                          </div>
                          <div data-tv-action-description className="font-sans text-sm lg:text-base 2xl:text-lg leading-tight text-zinc-300">
                            {act.desc}
                          </div>
                        </div>
                      </div>
                      {act.badge && act.badge !== 'ДОСТУПНО' && (
                        <span className="shrink-0 text-xs font-display font-black px-2 py-0.5 rounded-neo-card-compact border bg-amber-950/85 text-amber-200 border-amber-500/50">
                          {act.badge}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* БЛОК 3: МЕХАНИКА №2 — ВСКРЫВАЕМЫЙ КОНВЕРТ «УЛИКА РАУНДА» */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="tv-evidence-envelope"
            aria-expanded={isEvidenceOpen}
            onClick={() => {
              soundManager.play('click');
              setIsEvidenceOpen((prev) => !prev);
            }}
            className={`dossier-folder w-full text-left rounded-neo-panel p-2.5 sm:p-3 shrink-0 cursor-pointer transition-all hover:brightness-105 ${
              isEvidenceOpen ? 'envelope-open' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
                УЛИКА РАУНДА №{roundNumber}
              </span>
              <span
                className={`font-mono text-xs px-2 py-0.5 rounded-neo-card-compact border font-bold ${
                  isEvidenceOpen
                    ? 'bg-blue-950/80 text-blue-200 border-blue-500/50'
                    : 'bg-amber-950/75 text-amber-200 border-amber-400/35'
                }`}
              >
                {isEvidenceOpen ? 'ВСКРЫТО' : 'ЗАПЕЧАТАНО'}
              </span>
            </div>

            <div className="relative rounded-neo-control bg-gradient-to-b from-[#352b20] to-[#1d1711] border border-amber-300/25 px-3 pb-2.5 pt-6 shadow-neo-card overflow-hidden">
              {/* Верхний клапан конверта с сургучной печатью */}
              <div
                aria-hidden="true"
                className="envelope-flap absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-[#493b2b] to-[#2d241b] border-b border-amber-200/25 rounded-t-neo-control flex items-center justify-center z-20"
              >
                <span className="w-4 h-4 rounded-full bg-rose-800 border border-rose-300/60 shadow flex items-center justify-center">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-200/90" />
                </span>
              </div>

              {/* Выезжающий бланк сводки криминалиста */}
              <div className={`evidence-slip ${isEvidenceOpen ? 'opacity-100' : 'opacity-65 translate-y-0.5'}`}>
                <p
                  data-testid="tv-evidence-text"
                  className="text-xs sm:text-sm font-sans font-medium text-amber-100 leading-snug whitespace-normal break-words"
                >
                  {isEvidenceOpen
                    ? roundEvidence.text
                    : 'Конверт криминалиста опечатан. Нажмите, чтобы вскрыть сводку текущего раунда.'}
                </p>
                <p className="font-mono text-xs text-amber-400/85 mt-1 leading-tight">
                  {isEvidenceOpen ? roundEvidence.meta : 'ОТДЕЛ КРИМИНАЛИСТИКИ • ОПЕЧАТАНО'}
                </p>
              </div>
            </div>
          </button>

          {/* БЛОК 4: ХРОНИКА РАССЛЕДОВАНИЯ (ПРОТОКОЛ ОПЕРАТИВНОЙ СВОДКИ) */}
          <div className="neo-dossier-folder neo-dossier-folder--law h-[106px] sm:h-[120px] 2xl:h-[152px] shrink-0">
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 p-2 sm:p-2.5 flex flex-col min-h-0 overflow-hidden">
              <div className="flex items-center text-sm lg:text-base font-display uppercase tracking-widest text-zinc-300 mb-1 font-bold shrink-0">
                <span className="flex items-center gap-1.5">
                  <Icons.Terminal />
                  ХРОНИКА РАССЛЕДОВАНИЯ
                </span>
              </div>

              <div className="flex-1 overflow-y-auto min-h-0 pr-1 text-sm lg:text-base font-sans custom-scrollbar">
                {gameState?.log && gameState.log.length > 0 ? (
                  gameState.log.slice(-8).map((entry, idx) => {
                    const isThreatEvent = /убит|ликвид|краж|украл|арест|задерж|разоблач|выбыл|угроз|жертв|промах|ошибк|устранил|уничтож/i.test(entry);
                    return (
                      <div
                        key={idx}
                        className={`${idx > 0 ? 'neo-dossier-perforation' : ''} py-1.5 px-1 text-zinc-200 flex items-stretch gap-2 font-sans leading-snug`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-1 rounded-full shrink-0 ${isThreatEvent ? 'bg-[#E11D48]' : 'bg-[#2563EB]'}`}
                        />
                        <span className="flex-1 text-sm lg:text-base whitespace-normal break-words">{entry}</span>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-zinc-500 italic text-center my-auto font-sans text-sm lg:text-base py-2">
                    Ожидание тактических действий...
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* МОДАЛЬНОЕ МЕНЮ ПАУЗЫ И ОВЕРЛЕЙ ДИСКОННЕКТА */}
      <TvPauseModal
        isOpen={isPauseOpen}
        focusedControl={focusedControl}
        onClose={() => setFocusedControl('NONE')}
        onRestart={onRestart ? () => {
          setFocusedControl('NONE');
          onRestart();
        } : undefined}
        onExit={onExit ? () => {
          setFocusedControl('NONE');
          onExit();
        } : undefined}
        hideExit={hideExit}
        activeDisconnected={activeDisconnected}
        tvGraceLeft={tvGraceLeft}
        roomCode={roomCode || ''}
        morseCode={morseCode}
      />
    </div>
  );
};
