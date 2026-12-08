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
  <div className={`flex items-center justify-center gap-2 py-1 px-3 rounded-xl bg-blue-950/40 border border-blue-500/30 text-blue-300 text-xs font-bold uppercase tracking-wider ${className}`}>
    <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
    {label}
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
              isDead ? 'grayscale opacity-35 brightness-75' : 'opacity-90 contrast-110'
            }`}
            onError={() => setImgError(true)}
            decoding="async"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center opacity-30">
            {renderSilhouette(char.id)}
          </div>
        )}
      </div>

      {/* 2. Тонкий стеклянный блик на верхней кромке карточки */}
      <div className="absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-white/[0.1] to-transparent pointer-events-none rounded-t-xl z-base" />

      {!inRadarArea && !inRadarCenter && (
        <ShiftTrailCell shift={shiftTrail} row={row} col={col} rows={boardSize} cols={boardSize} tv />
      )}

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

      {/* 4. Центральные статус-штампы (УБИТ, РАСКРЫТ, АЛИБИ, АРЕСТОВАН) через AnimatePresence */}
      <AnimatePresence>
        {isDead && (
          <div className="absolute top-1/2 inset-x-0 -translate-y-1/2 flex items-center justify-center z-20 pointer-events-none px-1">
            <motion.div
              key={`tv_dead_${char.id}`}
              style={{ willChange: 'transform, opacity', transform: 'translateZ(0)' }}
              initial={{ opacity: 0, scale: 0.6, rotate: -25 }}
              animate={{ opacity: 1, scale: 1, rotate: -12 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            >
              <div className={`border whitespace-nowrap font-display font-black uppercase tracking-wider text-xs 2xl:text-sm px-2 py-0.5 rounded shadow-[0_0_15px_rgba(220,38,38,0.7)] text-center max-w-full truncate ${
                spyMeta
                  ? `${spyMeta.border} bg-zinc-950/95 ${spyMeta.text}`
                  : isSecretService || char.unmaskedSpyIndex !== undefined
                    ? 'border-rose-600 bg-rose-950/95 text-rose-300'
                    : char.isArrested
                      ? 'border-blue-500/80 bg-blue-950/95 text-blue-300 shadow-[0_0_12px_rgba(59,130,246,0.5)]'
                      : 'border-rose-600 bg-rose-950/95 text-rose-300'
              }`}>
                {isSecretService || char.unmaskedSpyIndex !== undefined
                  ? (spyMeta?.name ? `РАСКРЫТ: ${spyMeta.name.toUpperCase()}` : 'РАСКРЫТ')
                  : char.isArrested
                    ? 'АРЕСТОВАН'
                    : 'УБИТ'}
              </div>
            </motion.div>
          </div>
        )}

        {isExonerated && !isDead && !char.isArrested && (
          <div className="absolute top-1/2 inset-x-0 -translate-y-1/2 flex items-center justify-center z-20 pointer-events-none px-1">
            <motion.div
              key={`tv_alibi_${char.id}`}
              style={{ willChange: 'transform, opacity', transform: 'translateZ(0)' }}
              initial={{ opacity: 0, scale: 0.6, rotate: 18 }}
              animate={{ opacity: 1, scale: 1, rotate: 6 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            >
              <div className="border border-blue-500/80 bg-zinc-950/95 text-blue-400 whitespace-nowrap font-display font-black uppercase tracking-wider text-xs 2xl:text-sm px-2 py-0.5 rounded shadow-[0_0_12px_rgba(59,130,246,0.4)] text-center max-w-full truncate">
                АЛИБИ
              </div>
            </motion.div>
          </div>
        )}

        {char.isArrested && !isDead && (
          <div className="absolute top-1/2 inset-x-0 -translate-y-1/2 flex items-center justify-center z-20 pointer-events-none px-1">
            <motion.div
              key={`tv_arrest_${char.id}`}
              style={{ willChange: 'transform, opacity', transform: 'translateZ(0)' }}
              initial={{ opacity: 0, scale: 0.6, rotate: -25 }}
              animate={{ opacity: 1, scale: 1, rotate: -12 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            >
              <div className="border border-blue-500/80 bg-blue-950/95 text-blue-300 whitespace-nowrap font-display font-black uppercase tracking-wider text-xs 2xl:text-sm px-2 py-0.5 rounded shadow-[0_0_12px_rgba(59,130,246,0.5)] text-center max-w-full truncate">
                АРЕСТОВАН
              </div>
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

  // Синхронизация процедурного геймплейного звука при обновлении логов или действий
  const prevLogsCountRef = useRef<number>(gameState?.log?.length || (gameState as any)?.logs?.length || 0);
  const prevLastShiftRef = useRef<any>(gameState?.lastShift);

  useEffect(() => {
    const logs = gameState?.log || (gameState as any)?.logs || [];
    if (logs.length > prevLogsCountRef.current) {
      const newEntries = logs.slice(prevLogsCountRef.current);
      for (const entry of newEntries) {
        const text = (typeof entry === 'string' ? entry : '').toLowerCase();
        if (
          text.includes('ликвид') ||
          text.includes('убит') ||
          text.includes('устран') ||
          text.includes('арест') ||
          text.includes('раскрыт') ||
          text.includes('погиб')
        ) {
          playEliminateSound();
        } else if (
          text.includes('маневр') ||
          text.includes('сдвиг') ||
          text.includes('ряд') ||
          text.includes('столбец')
        ) {
          playShiftSound();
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
      prevLogsCountRef.current = logs.length;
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
          title: `ХОД АГЕНТА: ${spyName.toUpperCase()}`,
          subtitle: 'Тактическая фаза',
          tone: 'primary',
        }, 1500);
      } else {
        const isKillerTurn = gameState.currentTurn === 'KILLER';
        showBanner({
          id: `turn_${Date.now()}`,
          priority: 3,
          title: isKillerTurn ? 'ХОД ПРЕСТУПНИКА' : 'ХОД ДЕТЕКТИВА',
          subtitle: isKillerTurn ? 'Ликвидация или маневр поля' : 'Проверка алиби или арест',
          tone: isKillerTurn ? 'danger' : 'primary',
        }, 1500);
      }
    }
    prevTurnRef.current = currentTurnKey;
  }, [gameState?.currentTurn, gameState?.activeSpyIndex, gameState?.winner, gameState?.mode, gameState?.spies]);

  // Звуковой отклик и баннер на сдвиг поля (Приоритет 2, единый источник истины)
  useEffect(() => {
    if (gameState?.lastShift && gameState.lastShift !== prevLastShiftRef.current) {
      playShiftSound();
      prevLastShiftRef.current = gameState.lastShift;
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
  }, [gameState?.lastShift]);

  // Реакция на входящие действия с мобильного пульта и сетевые события
  useEffect(() => {
    const unsub = partyService.subscribe("action", (action: any) => {
      if (
        action?.type === 'KILL_CHARACTER' ||
        action?.type === 'DUEL_ACCUSE' ||
        action?.type === 'ACCUSE_CHARACTER' ||
        action?.type === 'SPY_CATCH'
      ) {
        playEliminateSound();
        showBanner({
          id: `kill_${Date.now()}`,
          priority: 1,
          title: 'ПОКУШЕНИЕ!',
          subtitle: 'Совершена ликвидация',
          tone: 'danger',
        }, 2000);
      } else if (action?.type === 'ACCUSE' || action?.type === 'CAPTURE_SPY') {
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
        playStealSound();
        showBanner({
          id: `steal_${Date.now()}`,
          priority: 1,
          title: 'КРАЖА ТРОФЕЯ!',
          subtitle: 'Золотая монета похищена',
          tone: 'warning',
        }, 2000);
      } else if (action?.type === 'EXONERATE') {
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
    <div ref={boardRef} className="tv-root flex h-screen w-screen flex-col bg-background-main text-zinc-100 select-none overflow-hidden p-3 sm:p-4 lg:p-6 gap-2 sm:gap-2.5 font-sans relative box-border">
      {/* Кинематографичный радиальный градиент Neo-Noir */}
      <div aria-hidden="true" className="absolute inset-0 bg-[image:var(--neo-tv-atmosphere)] pointer-events-none" />

      {/* Верхний компактный хедер телевизора */}
      <div className="neo-card flex items-center justify-between px-neo-panel py-2 rounded-neo-panel border-t-2 border-t-rose-500/50 shadow-[0_4px_24px_rgba(0,0,0,0.7)] shrink-0 z-10">
        {/* Статусы и счета участников */}
        <div className="flex items-center gap-6 lg:gap-8">
          {isSecretService && spies.length > 0 ? (
            spies.map((spy, idx) => {
              const color = SPY_COLORS[idx % SPY_COLORS.length];
              return (
                <div key={spy.id || idx} className="flex items-center gap-2.5">
                  <span className={`h-3 w-3 rounded-full ${color.bg} border ${color.border} shadow-[0_0_8px_rgba(255,255,255,0.4)]`} />
                  <span className="text-base sm:text-lg font-bold tracking-wide text-zinc-200 font-display">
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
              <div className="h-7 w-px bg-white/10" />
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

        {/* Кнопка вызова меню паузы */}
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            data-tv-pause-btn="true"
            tabIndex={0}
            onClick={() => setFocusedControl('CONTINUE')}
            className="px-4 py-2 text-xs sm:text-sm font-display font-bold uppercase tracking-wider gap-2 focus:outline-none focus:scale-105 focus:border-white focus:bg-white/20 focus:shadow-[0_0_20px_rgba(255,255,255,0.35)]"
          >
            <Icons.Settings />
            <span>МЕНЮ ПАУЗЫ [ESC]</span>
          </Button>
        </div>
      </div>

      {/* Основная рабочая зона экрана ТВ: строго 2 зоны (~68% Игровое поле | ~32% Инфо-панель) */}
      <div className="flex-1 flex gap-3 sm:gap-4 lg:gap-5 min-h-0 overflow-hidden z-10">
        {/* ЛЕВАЯ ЗОНА (~68%): Primary Stage (Поле 5×5 с монолитной тактической плитой) */}
        <div className="w-[66%] lg:w-[68%] h-full flex items-center justify-center min-w-0">
          <div className="neo-card relative w-full h-full max-w-[min(100%,calc(100vh-110px))] max-h-full aspect-square p-2 sm:p-2.5 2xl:p-3 rounded-2xl sm:rounded-3xl border-t-2 border-t-rose-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.9)] flex items-center justify-center">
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
                    className={`neo-card flex items-center gap-3 px-5 py-2 rounded-2xl shadow-2xl border backdrop-blur-xl ${
                      currentBanner.tone === 'danger'
                        ? 'bg-rose-950/95 border-rose-500/80 text-rose-100 shadow-[0_0_35px_rgba(225,29,72,0.5)]'
                        : currentBanner.tone === 'warning'
                          ? 'bg-amber-950/95 border-amber-500/80 text-amber-100 shadow-[0_0_35px_rgba(245,158,11,0.5)]'
                          : 'bg-zinc-950/95 border-blue-500/80 text-zinc-100 shadow-[0_0_35px_rgba(37,99,235,0.5)]'
                    }`}
                  >
                    {currentBanner.shiftDir && (
                      <div className="p-1 rounded-lg bg-white/10 text-blue-400">
                        {currentBanner.shiftDir === 'LEFT' && <Icons.ArrowLeft />}
                        {currentBanner.shiftDir === 'RIGHT' && <Icons.ArrowRight />}
                        {currentBanner.shiftDir === 'UP' && <Icons.ArrowUp />}
                        {currentBanner.shiftDir === 'DOWN' && <Icons.ArrowDown />}
                      </div>
                    )}
                    <div className="flex flex-col text-center">
                      <span className="font-display font-black text-xs sm:text-sm tracking-wider uppercase drop-shadow">
                        {currentBanner.title}
                      </span>
                      {currentBanner.subtitle && (
                        <span className="text-xs font-display tracking-wider text-zinc-300 opacity-90 uppercase font-bold">
                          {currentBanner.subtitle}
                        </span>
                      )}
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
                  <div className="neo-card flex items-center gap-3 bg-rose-950/95 border border-rose-500/70 text-rose-100 rounded-2xl px-5 py-3 shadow-2xl">
                    <span className="shrink-0 text-rose-300" aria-hidden="true">
                      <Icons.AlertCircle />
                    </span>
                    <span className="font-display text-base sm:text-lg 2xl:text-xl uppercase tracking-wider leading-snug whitespace-normal break-words">
                      Действие отклонено
                    </span>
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

          {/* БЛОК 1: ТЕКУЩИЙ АКТИВНЫЙ ХОД (МАКСИМАЛЬНО КОМПАКТНЫЙ) */}
          <div className={`neo-card p-2.5 sm:p-3 rounded-2xl border border-white/10 border-t-2 transition-all duration-500 shadow-xl relative overflow-hidden shrink-0 ${
            isKillerTurn
              ? 'border-t-rose-500/80 bg-gradient-to-br from-rose-950/45 via-white/[0.04] to-black/80 shadow-[0_8px_30px_rgba(225,29,72,0.25)]'
              : 'border-t-blue-500/80 bg-gradient-to-br from-blue-950/45 via-white/[0.04] to-black/80 shadow-[0_8px_30px_rgba(37,99,235,0.25)]'
          }`}>
            <div className="flex items-center mb-1">
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-display font-bold uppercase tracking-wider border shadow-xs ${
                isKillerTurn
                  ? 'bg-rose-950/80 border-rose-500/40 text-rose-200'
                  : 'bg-blue-950/80 border-blue-500/40 text-blue-200'
              }`}>
                <span className={`h-1.5 w-1.5 rounded-full ${isKillerTurn ? 'bg-rose-400' : 'bg-blue-400'} animate-pulse`} />
                {canonicalGameModeName}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center font-display text-xl sm:text-2xl font-black text-white shrink-0 shadow-md ${
                isKillerTurn
                  ? 'bg-gradient-to-br from-rose-600 to-rose-700 border-white/30 shadow-[0_0_15px_rgba(225,29,72,0.5)]'
                  : 'bg-gradient-to-br from-blue-600 to-blue-800 border-white/30 shadow-[0_0_15px_rgba(37,99,235,0.5)]'
              }`}>
                {activeTurnName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-display uppercase tracking-widest text-zinc-400 font-bold leading-none mb-0.5">
                  АКТИВНЫЙ ИГРОК
                </div>
                <div className="text-base sm:text-lg 2xl:text-xl font-black tracking-wider uppercase truncate text-white drop-shadow leading-tight font-display">
                  {activeTurnName.toUpperCase()}
                </div>
                <div className="text-white/50 text-xs font-sans truncate leading-tight">
                  {canonicalGameModeName}
                </div>
              </div>
            </div>
          </div>

          {/* БЛОК 2: ДОСТУПНЫЕ ДЕЙСТВИЯ ТЕКУЩЕЙ РОЛИ (FLEX-1 СО СКРОЛЛОМ) */}
          <div className="neo-card px-2.5 py-2 sm:px-3 2xl:py-3 rounded-2xl border border-white/10 border-t-2 border-t-blue-500/50 shadow-xl flex-1 min-h-0 flex flex-col gap-1 2xl:gap-2 overflow-hidden">
            {/* Блок «Выбранная линия» */}
            {selectedLine ? (
              <div className="px-2 py-1 2xl:p-2 rounded-xl bg-blue-950/40 border border-blue-400/50 shadow-[0_0_15px_rgba(37,99,235,0.25)] flex items-center justify-between gap-2 2xl:block 2xl:space-y-0.5 shrink-0">
                <div className="text-xs font-display uppercase tracking-widest text-blue-300 flex items-center gap-1 font-bold">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-pulse shadow-[0_0_4px_rgba(37,99,235,0.8)]" />
                  ВЫБРАННАЯ ЛИНИЯ
                </div>
                <div className="text-sm sm:text-base font-black text-white tracking-wide flex items-center justify-between gap-2 font-display">
                  <span>{selectedLineType === 'ROW' ? `РЯД #${selectedLineIdx}` : `СТОЛБЕЦ #${selectedLineIdx}`}</span>
                  {selectedLineDir && (
                    <span className="text-xs font-display uppercase text-blue-100 font-black px-2 py-0.5 rounded-md bg-blue-950/90 border border-blue-400/60 shadow-xs">
                      {selectedLineType === 'ROW'
                        ? (selectedLineDir === 'FORWARD' ? 'ВПРАВО →' : '← ВЛЕВО')
                        : (selectedLineDir === 'FORWARD' ? 'ВНИЗ ↓' : '↑ ВВЕРХ')}
                    </span>
                  )}
                </div>
              </div>
            ) : null}

            {/* Заголовок блока действий */}
            <div className="flex items-center text-xs font-display font-bold uppercase tracking-widest text-zinc-300 shrink-0">
              <span className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${isKillerTurn ? 'bg-rose-500' : 'bg-blue-500'}`} />
                ДЕЙСТВИЯ: {activeTurnName.toUpperCase()}
              </span>
            </div>

            {/* Список действий со скроллом */}
            <div className="flex-1 overflow-y-auto min-h-0 space-y-0.5 2xl:space-y-1 pr-1 custom-scrollbar">
              {/* Маневр поля */}
              <div className={`px-1.5 py-1 sm:px-2.5 rounded-xl border flex items-center justify-between transition-all ${
                selectedLine
                  ? 'bg-gradient-to-r from-blue-900/80 via-blue-950/90 to-zinc-950 border-blue-400 shadow-[0_0_15px_rgba(37,99,235,0.35)]'
                  : 'bg-white/[0.04] border-white/10 hover:border-white/20'
              }`}>
                <div className="flex items-center gap-2 flex-1 min-w-0 pr-2">
                  <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-blue-600/20 border border-blue-400/50 flex items-center justify-center text-blue-300 shrink-0">
                    <ActionIcons.Shift className="w-3.5 h-3.5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-base lg:text-lg leading-tight font-black uppercase text-white tracking-wide truncate font-display">МАНЕВР ПОЛЯ</div>
                    <div data-tv-action-description className="font-sans text-base 2xl:text-lg leading-tight text-zinc-300">
                      {selectedLine ? 'Маневр линии активен' : 'Сдвиг ряда или столбца'}
                    </div>
                  </div>
                </div>
                {selectedLine && (
                  <span className="shrink-0 text-xs font-display font-bold px-2 py-0.5 rounded border bg-blue-600 text-white border-blue-400">
                    В ПРОЦЕССЕ
                  </span>
                )}
              </div>

              {/* Специфические действия роли */}
              {roleSpecificActions.map((act, i) => {
                const borderClass = act.tone === 'red'
                  ? 'border-rose-600/35 bg-gradient-to-r from-rose-950/50 via-zinc-900/60 to-black/60'
                  : act.tone === 'blue'
                  ? 'border-blue-500/35 bg-gradient-to-r from-blue-950/50 via-zinc-900/60 to-black/60'
                  : act.tone === 'amber'
                  ? 'border-amber-500/35 bg-gradient-to-r from-amber-950/50 via-zinc-900/60 to-black/60'
                  : 'border-white/10 bg-white/[0.04]';

                return (
                  <div key={i} className={`px-1.5 py-1 sm:px-2.5 rounded-xl border flex items-center justify-between transition-all ${borderClass}`}>
                    <div className="flex items-center gap-2 flex-1 min-w-0 pr-2">
                      <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-black/40 border border-white/10 flex items-center justify-center shrink-0">
                        {act.icon}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-base lg:text-lg leading-tight font-black uppercase text-white tracking-wide truncate font-display">{act.name}</div>
                        <div data-tv-action-description className="font-sans text-base 2xl:text-lg leading-tight text-zinc-300">{act.desc}</div>
                      </div>
                    </div>
                    {act.badge && act.badge !== 'ДОСТУПНО' && (
                      <span className="shrink-0 text-xs font-display font-bold px-2 py-0.5 rounded border bg-amber-950/80 text-amber-300 border-amber-500/50 font-black">
                        {act.badge}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* БЛОК 3: ХРОНИКА РАССЛЕДОВАНИЯ (КОМПАКТНЫЙ СНИЗУ) */}
          <div className="neo-card p-2.5 sm:p-3 rounded-2xl border border-white/10 border-t-2 border-t-amber-500/50 shadow-xl h-[130px] sm:h-[150px] 2xl:h-[180px] shrink-0 flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center text-base lg:text-lg font-display uppercase tracking-widest text-zinc-300 mb-1.5 font-bold shrink-0">
              <span className="flex items-center gap-1.5">
                <Icons.Terminal />
                ХРОНИКА РАССЛЕДОВАНИЯ
              </span>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto min-h-0 pr-1 text-sm lg:text-base font-sans custom-scrollbar">
              {gameState?.log && gameState.log.length > 0 ? (
                gameState.log.slice(-8).map((entry, idx) => (
                  <div
                    key={idx}
                    className="p-1.5 sm:p-2 rounded-lg bg-white/[0.03] border border-white/5 text-zinc-200 flex items-start gap-1.5 shadow-xs backdrop-blur-sm font-sans leading-relaxed"
                  >
                    <span className="text-amber-400 font-mono font-bold shrink-0">›</span>
                    <span className="flex-1 text-sm lg:text-base">{entry}</span>
                  </div>
                ))
              ) : (
                <div className="text-zinc-500 italic text-center my-auto font-sans text-sm lg:text-base">
                  Ожидание тактических действий...
                </div>
              )}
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
