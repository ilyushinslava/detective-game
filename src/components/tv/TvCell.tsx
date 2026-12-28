import { useTranslation } from "../../i18n/context";
import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ShiftTrailCell } from '../board/ShiftTrailCell';
import { renderSilhouette } from '../CharacterCard';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import { characterHasCoin, characterStatus, isManiacMode, isSecretServiceMode } from '../../constants/gameMeta';
import { SPY_COLORS, type Character, type GameModeType } from '../../types/game';
import { TvBoardIcons as Icons } from './TvBoardIcons';

const STAMP_SPRING = { type: 'spring', stiffness: 420, damping: 24, delay: 0.16 } as const;
const STAMP_FADE = { duration: 0.25, ease: 'easeOut' } as const;

interface TvCellProps {
  char: Character;
  index: number;
  isLineActive: boolean;
  inRadarCenter: boolean;
  inRadarArea: boolean;
  isTargetVictim: boolean;
  isUniformedOfficer: boolean;
  mode: GameModeType;
  boardSize: number;
  row: number;
  col: number;
  isError?: boolean;
  shiftTrail: React.ComponentProps<typeof ShiftTrailCell>["shift"];
  isSuspenseSpotlight?: boolean;
  isSuspenseDimmed?: boolean;
  suspenseStampText?: string | null;
  suspenseTone?: 'law' | 'threat';
  suspenseOutcome?: 'caught' | 'exposed' | 'alibi' | 'killed';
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
  if (prev.isError !== next.isError) return false;
  if (prev.isSuspenseSpotlight !== next.isSuspenseSpotlight) return false;
  if (prev.isSuspenseDimmed !== next.isSuspenseDimmed) return false;
  if (prev.suspenseStampText !== next.suspenseStampText) return false;
  if (prev.suspenseTone !== next.suspenseTone) return false;
  if (prev.suspenseOutcome !== next.suspenseOutcome) return false;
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
  boardSize,
  row,
  col,
  isError = false,
  shiftTrail,
  isSuspenseSpotlight = false,
  isSuspenseDimmed = false,
  suspenseStampText = null,
  suspenseTone = 'law',
  suspenseOutcome,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const [imgError, setImgError] = useState(false);
  const { active, isDead, isExonerated } = characterStatus(char);
  const isSecretService = isSecretServiceMode(mode);
  const hasCoin = characterHasCoin(char, mode);
  const spyMeta =
    char.unmaskedSpyIndex !== undefined
      ? SPY_COLORS[char.unmaskedSpyIndex % SPY_COLORS.length]
      : null;
  const portraitUrl = getCharacterPortraitPath(char.id);
  const resolvedSuspenseOutcome =
    suspenseOutcome ?? (suspenseTone === 'threat' ? 'killed' : 'alibi');

  return (
    <div
      data-tv-cell-id={char.id}
      data-tv-suspense-spotlight={isSuspenseSpotlight ? 'true' : undefined}
      data-tv-suspense-dimmed={isSuspenseDimmed ? 'true' : undefined}
      className={`tv-board-cell relative w-full h-full rounded-neo-control overflow-hidden bg-[#0B0E14] border transition-colors duration-150 flex flex-col select-none ${
        isSuspenseSpotlight
          ? resolvedSuspenseOutcome === 'killed'
            ? 'border-rose-300 border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-rose-400'
            : resolvedSuspenseOutcome === 'caught'
              ? 'border-slate-200 border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-slate-300'
              : resolvedSuspenseOutcome === 'exposed'
                ? 'border-[#b85d4b] border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-[#b85d4b]'
                : 'border-sky-300 border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-sky-400'
          : isSuspenseDimmed
            ? 'border-white/5 bg-zinc-950 opacity-25 scale-[0.98] z-0'
            : isError
              ? 'border-rose-500 z-30 ring-2 ring-rose-500/80'
              : isLineActive
                ? 'border-blue-400 border-t-2 border-t-white z-30 ring-2 ring-blue-400/85'
                : active && inRadarCenter
                  ? 'border-rose-500 ring-1 ring-rose-500/70 z-20'
                  : active && inRadarArea
                    ? 'border-blue-400/85 ring-1 ring-blue-400/60 z-10'
                    : char.isArrested
                      ? 'border-2 border-slate-400/90'
                      : isExonerated
                        ? 'border-dashed border-sky-500/60'
                        : isDead
                          ? isSecretService || char.unmaskedSpyIndex !== undefined
                            ? 'border-[#b85d4b]/75'
                            : 'border-rose-800/75'
                          : 'border-[color:var(--neo-card-edge)]'
      }`}
    >
      {/* 1. Зона портрета (flex-1 min-h-0): лицо всегда хорошо видно и не перекрывается нижней плашкой имени */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-zinc-950">
        {/* Луч прожектора на подозреваемом во время паузы саспенса */}
        {isSuspenseSpotlight && (
          <div
            aria-hidden="true"
            data-testid="tv-spotlight-beam"
            className="absolute inset-0 pointer-events-none z-20"
            style={{
              background:
                resolvedSuspenseOutcome === 'killed'
                  ? 'radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(225,29,72,0.24) 48%, transparent 82%)'
                  : resolvedSuspenseOutcome === 'caught'
                    ? 'radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(148,163,184,0.24) 48%, transparent 82%)'
                    : resolvedSuspenseOutcome === 'exposed'
                      ? 'radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(184,93,75,0.28) 48%, transparent 82%)'
                      : 'radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(56,189,248,0.24) 48%, transparent 82%)',
            }}
          />
        )}

        {/* Фоновое изображение персонажа или силуэт */}
        <div className="absolute inset-0 pointer-events-none z-0">
          {!imgError && portraitUrl ? (
            <img
              src={portraitUrl}
              alt={char.name}
              className={`w-full h-full object-cover object-top ${
                isDead ? 'grayscale brightness-50 opacity-75' : 'opacity-95'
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

        <ShiftTrailCell shift={shiftTrail} row={row} col={col} rows={boardSize} cols={boardSize} tv />

        {/* Верхняя сервисная строчка (Номер ячейки и статусы офицера/прицела/радара) — строго поверх решётки */}
        <div className="absolute top-0 inset-x-0 flex items-center justify-between p-0.5 sm:p-1 z-30 w-full pointer-events-none">
          <span
            className={`text-[11px] leading-none sm:text-xs font-mono font-bold px-1 py-0.5 rounded ${
              char.isArrested && !(isDead && (isSecretService || char.unmaskedSpyIndex !== undefined))
                ? 'bg-background-main/90 text-slate-100 border border-slate-400/45'
                : isDead
                  ? isSecretService || char.unmaskedSpyIndex !== undefined
                    ? 'bg-zinc-950/90 text-[#e6b8ae] border border-[#b85d4b]/45 line-through'
                    : 'bg-zinc-950/90 text-zinc-500 line-through'
                  : isExonerated
                    ? 'bg-sky-950/90 text-sky-300 border border-sky-500/35'
                    : 'bg-black/80 text-zinc-200 border border-white/10'
            }`}
          >
            #{char.id.replace('c', '').padStart(2, '0')}
          </span>

          <div className="flex items-center gap-0.5">
            {isTargetVictim && active && (
              <span className="p-0.5 rounded bg-rose-950/90 border border-rose-500/70 text-rose-400">
                <Icons.Crosshair />
              </span>
            )}
            {isUniformedOfficer && active && (
              <span className="p-0.5 rounded bg-blue-950/90 border border-blue-500/70 text-blue-400">
                <Icons.Shield />
              </span>
            )}
            {inRadarCenter && active && (
              <span className="p-0.5 rounded bg-blue-950/90 border border-blue-500/70 text-blue-300">
                <Icons.Radar />
              </span>
            )}
          </div>
        </div>

        {/* Облегающая лента-штамп досье (ЖЕРТВА / ВЫБЫЛ, РАСКРЫТ, АЛИБИ, АРЕСТОВАН) */}
        <AnimatePresence>
          {isSuspenseSpotlight && suspenseStampText && (
            resolvedSuspenseOutcome === 'caught' ? (
              <div key={`tv_climax_${char.id}_${suspenseStampText}`} className="neo-arrest-gate neo-arrest-gate--animate z-30">
                <div className="neo-arrest-bars" aria-hidden="true" />
                <div className="neo-arrest-flash" aria-hidden="true" />
                <div
                  data-testid="tv-climax-stamp"
                  className="neo-arrest-stamp neo-arrest-stamp--large neo-stamp-band--arrested"
                >
                  <span className="neo-stamp-band-text">{suspenseStampText}</span>
                </div>
              </div>
            ) : (
              <React.Fragment key={`tv_climax_${char.id}_${suspenseStampText}`}>
                {resolvedSuspenseOutcome === 'alibi' && (
                  <div className="neo-fx-alibi-scan z-20" aria-hidden="true" />
                )}
                {resolvedSuspenseOutcome === 'exposed' && (
                  <div className="neo-fx-exposed-frame z-20" aria-hidden="true">
                    <span /><span /><span /><span />
                  </div>
                )}
                {resolvedSuspenseOutcome === 'killed' && (
                  <>
                    <div className="neo-fx-killed-shadow z-20" aria-hidden="true" />
                    <div className="neo-fx-killed-glint z-20" aria-hidden="true" />
                  </>
                )}
                <div className="neo-stamp-band-zone neo-stamp-band-zone--large inset-0 z-30">
                  <motion.div
                    data-testid="tv-climax-stamp"
                    initial={{ opacity: 0, scale: 1.08, y: '-50%', rotate: -6 }}
                    animate={{ opacity: 1, scale: 1, y: '-50%', rotate: -6 }}
                    exit={{ opacity: 0, scale: 0.95, y: '-50%', rotate: -6 }}
                    transition={STAMP_SPRING}
                    className={`neo-stamp-band neo-stamp-band--large -left-[9%] -right-[9%] w-[118%] -rotate-6 ${
                      resolvedSuspenseOutcome === 'killed'
                        ? 'neo-stamp-band--dead'
                        : resolvedSuspenseOutcome === 'exposed'
                          ? 'neo-stamp-band--exposed'
                          : 'neo-stamp-band--alibi'
                    }`}
                  >
                    <span className="neo-stamp-band-text">{suspenseStampText}</span>
                  </motion.div>
                </div>
              </React.Fragment>
            )
          )}

          {isDead && !(isSuspenseSpotlight && suspenseStampText) && (
            char.isArrested && !(isSecretService || char.unmaskedSpyIndex !== undefined) ? (
              <div key={`tv_dead_arrest_${char.id}`} className="neo-arrest-gate neo-arrest-gate--animate">
                <div className="neo-arrest-bars" aria-hidden="true" />
                <div className="neo-arrest-flash" aria-hidden="true" />
                <div
                  data-testid="tv-eliminated-stamp"
                  className="neo-arrest-stamp neo-arrest-stamp--large neo-stamp-band--arrested"
                >
                  <span className="neo-stamp-band-text">{g.arrested}</span>
                </div>
              </div>
            ) : (
              <React.Fragment key={`tv_dead_${char.id}`}>
                {isSecretService || char.unmaskedSpyIndex !== undefined ? (
                  <div className="neo-fx-exposed-frame" aria-hidden="true">
                    <span /><span /><span /><span />
                  </div>
                ) : (
                  <>
                    <div className="neo-fx-killed-shadow" aria-hidden="true" />
                    <div className="neo-fx-killed-glint" aria-hidden="true" />
                  </>
                )}
                <div className="neo-stamp-band-zone neo-stamp-band-zone--large inset-0">
                  <motion.div
                    data-testid="tv-eliminated-stamp"
                    initial={{ opacity: 0, scale: 1.08, y: '-50%', rotate: -6 }}
                    animate={{ opacity: 1, scale: 1, y: '-50%', rotate: -6 }}
                    exit={{ opacity: 0, scale: 0.95, y: '-50%', rotate: -6 }}
                    transition={STAMP_FADE}
                    className={`neo-stamp-band neo-stamp-band--large -left-[9%] -right-[9%] w-[118%] -rotate-6 ${
                      isSecretService || char.unmaskedSpyIndex !== undefined
                        ? 'neo-stamp-band--exposed'
                        : 'neo-stamp-band--dead'
                    }`}
                  >
                    <span className="neo-stamp-band-text">
                      {spyMeta && (
                        <span className={`hidden sm:inline-block w-2 h-2 rounded-full shrink-0 ${spyMeta.bg || 'bg-[#b85d4b]'}`} />
                      )}
                      <span>
                        {isSecretService || char.unmaskedSpyIndex !== undefined
                          ? <>{g.exposed}{spyMeta?.name && <span className="hidden sm:inline">: {spyMeta.name.toUpperCase()}</span>}</>
                          : isManiacMode(mode)
                            ? g.victim
                            : g.out}
                      </span>
                    </span>
                  </motion.div>
                </div>
              </React.Fragment>
            )
          )}

          {isExonerated && !(isSuspenseSpotlight && suspenseStampText) && (
            <React.Fragment key={`tv_alibi_${char.id}`}>
              <div className="neo-fx-alibi-scan" aria-hidden="true" />
              <div className="neo-stamp-band-zone neo-stamp-band-zone--large inset-0">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: '-50%', rotate: -6 }}
                  animate={{ opacity: 1, scale: 1, y: '-50%', rotate: -6 }}
                  exit={{ opacity: 0, scale: 0.95, y: '-50%', rotate: -6 }}
                  transition={STAMP_FADE}
                  className="neo-stamp-band neo-stamp-band--large neo-stamp-band--alibi -left-[9%] -right-[9%] w-[118%] -rotate-6"
                >
                  <span className="neo-stamp-band-text">{g.alibi}</span>
                  <span className="neo-stamp-band-sub">{g.confirmed}</span>
                </motion.div>
              </div>
            </React.Fragment>
          )}

          {char.isArrested && !isDead && !(isSuspenseSpotlight && suspenseStampText) && (
            <div key={`tv_arrest_${char.id}`} className="neo-arrest-gate neo-arrest-gate--animate">
              <div className="neo-arrest-bars" aria-hidden="true" />
              <div className="neo-arrest-flash" aria-hidden="true" />
              <div className="neo-arrest-stamp neo-arrest-stamp--large neo-stamp-band--arrested">
                <span className="neo-stamp-band-text">{g.arrested}</span>
              </div>
            </div>
          )}
        </AnimatePresence>

        {char.isRobbed && active && (
          <span className="absolute top-1 right-1 z-20 rounded-neo-badge bg-background-main px-1 text-[11px] font-display text-zinc-100">{g.robbedCaps}</span>
        )}

        {/* Индикатор монеты в правом нижнем углу портрета (не перекрывает имя) */}
        {hasCoin && !isDead && (
          <div
            data-testid="tv-coin-indicator"
            title={g.goldCoin}
            className="absolute bottom-1 right-1 z-20 pointer-events-none flex items-center justify-center"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4 sm:w-5 sm:h-5"
              fill="none"
            >
              <circle cx="12" cy="12" r="9" fill="var(--neo-coin-fill)" stroke="var(--neo-coin-stroke)" strokeWidth="1.5" />
              <path d="M12 7v10M15 9.5a3 3 0 0 0-6 0c0 3 6 2 6 5a3 3 0 0 1-6 0" stroke="var(--neo-coin-glyph)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        )}
      </div>

      {/* 2. Компактная нижняя плашка имени (shrink-0, строго под портретом без перекрытия лица) */}
      <div className="shrink-0 w-full bg-[#090B10] border-t border-white/10 px-1 py-0.5 sm:py-1 flex items-center justify-center pointer-events-none z-10">
        <span
          title={char.name}
          className="block w-full font-bold text-zinc-100 uppercase tracking-tight whitespace-normal text-center leading-[1.08] text-[11px] xl:text-xs 2xl:text-sm font-sans [overflow-wrap:anywhere]"
        >
          {char.name}
        </span>
      </div>
    </div>
  );
}, areTvCellPropsEqual);
