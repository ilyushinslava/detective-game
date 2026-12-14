import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ShiftTrailCell } from '../board/ShiftTrailCell';
import { renderSilhouette } from '../CharacterCard';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import { characterHasCoin, isManiacMode, isSecretServiceMode } from '../../constants/gameMeta';
import { SPY_COLORS, type Character, type GameModeType } from '../../types/game';
import { TvBoardIcons as Icons } from './TvBoardIcons';

interface TvCellProps {
  char: Character;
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

export const TvCell: React.FC<TvCellProps> = React.memo(({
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
      className={`tv-board-cell relative w-full h-full sm:h-auto sm:aspect-square rounded-neo-control sm:rounded-neo-panel overflow-hidden bg-zinc-950/90 border transition-all duration-300 flex flex-col justify-between select-none shadow-md ${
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
      <div className="flex items-center justify-between p-0.5 sm:p-1.5 z-10 w-full pointer-events-none">
        <span
          className={`text-[11px] leading-none sm:text-xs 2xl:text-sm font-mono font-bold px-1 sm:px-1.5 py-0.5 rounded-md drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${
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
                  <span className={`hidden sm:inline-block w-2 h-2 rounded-full shrink-0 ${spyMeta.bg || 'bg-rose-500'}`} />
                )}
                <span>
                  {isSecretService || char.unmaskedSpyIndex !== undefined
                    ? <>РАСКРЫТ{spyMeta?.name && <span className="hidden sm:inline">: {spyMeta.name.toUpperCase()}</span>}</>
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
      <div className="relative sm:absolute inset-x-0 bottom-0 z-10 sm:pt-5 pb-0.5 sm:pb-1.5 px-0.5 sm:px-1 bg-gradient-to-t from-black/95 via-black/80 to-transparent flex items-end justify-center pointer-events-none">
        <span
          title={char.name}
          className={`block w-full font-bold text-zinc-100 uppercase tracking-tight whitespace-normal text-center leading-[1.15] text-[11px] sm:text-xs 2xl:text-sm drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] font-sans [overflow-wrap:anywhere] ${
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
