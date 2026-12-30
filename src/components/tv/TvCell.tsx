import { useTranslation } from "../../i18n/context";
import React, { useState } from "react";
import { ShiftTrailCell } from "../board/ShiftTrailCell";
import { renderSilhouette } from "../CharacterCard";
import {
  CARD_NAME_PLATE_BG_CLASS,
  CharacterStamps,
  CoinIndicator,
  TV_LINE_ACTIVE_CLASS,
  TV_RADAR_AREA_CLASS,
  TV_RADAR_CENTER_CLASS,
  TV_SUSPENSE_DIMMED_CLASS,
  getCardFrameClasses,
  getCardNameTextClass,
  getCardNumberClass,
  getTvSuspenseBeamBackground,
  getTvSuspenseSpotlightClass,
  resolveCardVisualState,
  type StampOverride,
} from "../character";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { characterHasCoin, isManiacMode, isSecretServiceMode } from "../../constants/gameMeta";
import type { Character, GameModeType } from "../../types/game";
import { TvBoardIcons as Icons } from "./TvBoardIcons";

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
  suspenseTone?: "law" | "threat";
  suspenseOutcome?: "caught" | "exposed" | "alibi" | "killed";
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
  suspenseTone = "law",
  suspenseOutcome,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const [imgError, setImgError] = useState(false);
  const visual = resolveCardVisualState(char, mode, { isTargetVictim });
  const { active, isDead, isArrested, isExonerated, hasCoin } = visual;
  const isSecretService = isSecretServiceMode(mode);
  const isCompactGrid = boardSize >= 6;
  const portraitUrl = getCharacterPortraitPath(char.id);
  const resolvedSuspenseOutcome =
    suspenseOutcome ?? (suspenseTone === "threat" ? "killed" : "alibi");

  const frameClass = isSuspenseSpotlight
    ? `${getCardFrameClasses(visual)} ${getTvSuspenseSpotlightClass(resolvedSuspenseOutcome)}`
    : isSuspenseDimmed
      ? TV_SUSPENSE_DIMMED_CLASS
      : isError
        ? getCardFrameClasses(visual, { isError: true })
        : isLineActive
          ? `${getCardFrameClasses(visual)} ${TV_LINE_ACTIVE_CLASS}`
          : active && inRadarCenter
            ? `${getCardFrameClasses(visual)} ${TV_RADAR_CENTER_CLASS}`
            : active && inRadarArea
              ? `${getCardFrameClasses(visual)} ${TV_RADAR_AREA_CLASS}`
              : getCardFrameClasses(visual);

  const suspenseOverrideStamp: StampOverride | null =
    isSuspenseSpotlight && suspenseStampText
      ? {
          key: `tv_climax_${char.id}_${suspenseStampText}`,
          variant:
            resolvedSuspenseOutcome === "caught"
              ? "arrested"
              : resolvedSuspenseOutcome === "killed"
                ? "dead"
                : resolvedSuspenseOutcome === "exposed"
                  ? "exposed"
                  : "alibi",
          label: suspenseStampText,
          testId: "tv-climax-stamp",
          zIndexClass: "z-30",
        }
      : null;

  return (
    <div
      data-tv-cell-id={char.id}
      data-tv-suspense-spotlight={isSuspenseSpotlight ? "true" : undefined}
      data-tv-suspense-dimmed={isSuspenseDimmed ? "true" : undefined}
      className={`tv-board-cell relative w-full h-full rounded-neo-control overflow-hidden border transition-[transform,opacity,border-color,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none flex flex-col select-none ${frameClass}`}
    >
      {/* 1. Зона портрета (flex-1 min-h-0): лицо всегда хорошо видно и не перекрывается нижней плашкой имени */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        {/* Тонкий стеклянный блик на верхней кромке карточки (SSOT с CharacterCard) */}
        <div className="absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-white/[0.1] to-transparent pointer-events-none z-base" />

        {/* Луч прожектора на подозреваемом во время паузы саспенса */}
        {isSuspenseSpotlight && (
          <div
            aria-hidden="true"
            data-testid="tv-spotlight-beam"
            className="absolute top-0 right-0 bottom-0 left-0 pointer-events-none z-20"
            style={{ background: getTvSuspenseBeamBackground(resolvedSuspenseOutcome) }}
          />
        )}

        {/* Фоновое изображение персонажа или силуэт */}
        <div className="absolute top-0 right-0 bottom-0 left-0 pointer-events-none z-0">
          {!imgError && portraitUrl ? (
            <img
              src={portraitUrl}
              alt={char.name}
              className={`w-full h-full object-cover object-top transition-[filter,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                isDead ? "grayscale contrast-110 brightness-50 opacity-80" : "opacity-95"
              }`}
              onError={() => setImgError(true)}
              decoding="async"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center opacity-30">
              {renderSilhouette(char.id)}
            </div>
          )}
          {isDead && !isArrested && (
            <div aria-hidden="true" className="absolute top-0 right-0 bottom-0 left-0 bg-rose-950/35" />
          )}
        </div>

        <ShiftTrailCell shift={shiftTrail} row={row} col={col} rows={boardSize} cols={boardSize} tv />

        {/* Верхняя сервисная строчка (Номер ячейки и статусы офицера/прицела/радара) — строго поверх решётки */}
        <div className={`absolute top-0 inset-x-0 flex items-center justify-between ${isCompactGrid ? 'p-0.5' : 'p-0.5 sm:p-1'} z-30 w-full pointer-events-none`}>
          <span
            className={
              isCompactGrid
                ? `text-[11px] leading-none font-mono font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${getCardNumberClass(visual, { pill: false })}`
                : `text-[11px] leading-none sm:text-xs font-mono font-bold px-1 py-0.5 rounded ${getCardNumberClass(visual, { pill: true })}`
            }
          >
            #{char.id.replace("c", "").padStart(2, "0")}
          </span>

          <div className="flex items-center space-x-0.5">
            {visual.isTargetVictim && (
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

        {/* Облегающая лента-штамп досье (SSOT CharacterStamps: ЖЕРТВА / ВЫБЫЛ, РАСКРЫТ, АЛИБИ, АРЕСТОВАН, ИСКЛЮЧЁН) */}
        <CharacterStamps
          isDead={isDead}
          isExonerated={isExonerated}
          isArrested={isArrested}
          characterId={char.id}
          unmaskedSpyIndex={char.unmaskedSpyIndex}
          isSecretService={isSecretService}
          size={isCompactGrid ? "compact" : "large"}
          deadLabel={isManiacMode(mode) ? g.victim : g.out}
          showSpyName={true}
          zoneClassName="top-0 right-0 bottom-0 left-0"
          deadStampTestId="tv-eliminated-stamp"
          overrideStamp={suspenseOverrideStamp}
        />

        {char.isRobbed && active && (
          <span className="absolute top-1 right-1 z-20 rounded-neo-badge bg-background-main px-1 text-[11px] font-display text-zinc-100">
            {g.robbedCaps}
          </span>
        )}

        {/* Индикатор монеты в правом нижнем углу портрета (не перекрывает имя) */}
        {hasCoin && !isDead && (
          <CoinIndicator
            testId="tv-coin-indicator"
            className="absolute bottom-1 right-1 z-20"
            iconClassName="w-4 h-4 sm:w-5 sm:h-5"
          />
        )}
      </div>

      {/* 2. Компактная нижняя плашка имени (SSOT-фон и цвет статуса с CharacterCard) */}
      <div
        className={`shrink-0 w-full ${CARD_NAME_PLATE_BG_CLASS} border-t border-white/10 ${
          isCompactGrid ? 'px-0.5 py-[1px]' : 'px-1 py-0.5 sm:py-1'
        } flex items-center justify-center pointer-events-none z-10`}
      >
        <span
          title={char.name}
          className={`block w-full font-bold uppercase tracking-tight text-center font-sans ${
            isCompactGrid
              ? 'whitespace-nowrap leading-none text-[11px] xl:text-xs'
              : 'whitespace-normal leading-[1.08] text-[11px] xl:text-xs 2xl:text-sm [overflow-wrap:anywhere]'
          } ${getCardNameTextClass(visual)}`}
        >
          {isCompactGrid ? (char.name.split(' ').pop() || char.name) : char.name}
        </span>
      </div>
    </div>
  );
}, areTvCellPropsEqual);
