import { useTranslation } from "../../i18n/context";
import React, { useMemo } from 'react';
import type { Character, GameState } from '../../types/game';
import { isActiveCharacter } from '../../constants/gameMeta';
import { hapticSelection, hapticError } from '../../utils/haptics';
import { CharacterCard } from '../CharacterCard';
import {
  ExcludedCharacters,
  LOCATOR_DEFAULT_CELL_CLASS,
  getExcludedCharacterIds,
  getLocatorCenterBorderClass,
  getMyCharacterViewfinderColorVar,
  getNeighborHighlightRingClass,
  isCharacterTargetVictim,
} from '../character';
import { ShiftTrailCell } from '../board/ShiftTrailCell';
import { ControllerIcons as Icons } from './controllerIcons';
import type { LocatorCell } from './useControllerTargetsAndActions';

interface ControllerLocatorGridProps {
  gameState: GameState;
  isDuel: boolean;
  isKiller: boolean;
  mySecretId: string | undefined;
  allowSelfTarget: boolean;
  selectedTargetId: string | null;
  setSelectedTargetId: (id: string | null) => void;
  errorTargetId: string | null;
  activeAIThinking: boolean;
  targetBorderClass: string;
  neighbors: Character[];
  patrolAnchorIds: string[];
  activeLocatorAnchorId: string | null;
  setActiveLocatorAnchorId: (id: string | null) => void;
  locatorGrid: LocatorCell[];
  marks: Record<string, string>;
  onCycleDossierStamp: (characterId: string, e?: React.MouseEvent) => void;
  onPlayDenySound: () => void;
  onFlashErrorTarget: (id: string) => void;
}

export const ControllerLocatorGrid: React.FC<ControllerLocatorGridProps> = ({
  gameState,
  isDuel,
  isKiller,
  mySecretId,
  allowSelfTarget,
  selectedTargetId,
  setSelectedTargetId,
  errorTargetId,
  activeAIThinking,
  targetBorderClass,
  neighbors,
  patrolAnchorIds,
  activeLocatorAnchorId,
  setActiveLocatorAnchorId,
  locatorGrid,
  marks,
  onCycleDossierStamp,
  onPlayDenySound,
  onFlashErrorTarget,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const mode = gameState?.mode || 'MANIAC_VS_OPERATIVE';
  const centerCell = !isDuel
    ? locatorGrid.find((cell) => cell.isCenter && !cell.isOutOfBounds)
    : undefined;
  const centerCoordLabel = centerCell
    ? (lang === 'en'
        ? `R${centerCell.nr + 1}·C${centerCell.nc + 1}`
        : `Р${centerCell.nr + 1}·С${centerCell.nc + 1}`)
    : null;
  const excludedIds = useMemo(
    () => getExcludedCharacterIds(gameState),
    [gameState?.mode, gameState?.duelAccusations, gameState?.accusedTargets]
  );
  const myRoleColor = isKiller ? 'red' : 'blue';
  const activeSectorRoleColor = isKiller && !activeLocatorAnchorId ? 'red' : 'blue';
  const renderDossierStampOverlay = (char: Character) => {
    const status = marks[char.id];
    if (status === 'CLEARED' && isActiveCharacter(char) && !char.isExonerated) {
      return (
        <div
          key="stamp-alibi"
          data-testid={`dossier-stamp-${char.id}`}
          data-stamp="alibi"
          title={g.personalAlibi}
          className="neo-personal-alibi absolute top-0.5 right-7 sm:right-8 z-[15] pointer-events-none"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-2.5 h-2.5 text-blue-300 shrink-0"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>{g.alibi}</span>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="controller-locator-slot relative z-10 flex flex-1 items-center justify-center">
      <div className="controller-locator-content">
        <div className="flex items-center justify-between gap-2 font-display text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1 sm:mb-2">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span>{g.neighbors33}</span>
            {centerCoordLabel && (
              <span
                data-testid="locator-center-coord"
                className="font-mono text-xs font-semibold normal-case tracking-normal text-zinc-400 tabular-nums"
              >
                {centerCoordLabel}
              </span>
            )}
          </span>
          {selectedTargetId && selectedTargetId !== mySecretId && gameState.board.flat().some(c => c.id === selectedTargetId && isActiveCharacter(c)) ? (
            <button
              type="button"
              data-testid="selected-target-stamp-btn"
              onClick={(e) => onCycleDossierStamp(selectedTargetId, e)}
              className={`inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2.5 py-1 -my-2 rounded-neo-badge border text-xs font-mono font-bold uppercase tracking-wider transition-[transform,background-color,border-color,color] duration-150 motion-reduce:transition-none cursor-pointer active:scale-95 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                marks[selectedTargetId] === 'CLEARED'
                  ? 'bg-blue-600/20 border-blue-600 text-blue-200 shadow-[0_0_10px_rgba(37,99,235,0.3)]'
                  : 'bg-background-surface border-white/15 text-zinc-300 hover:text-white'
              }`}
            >
              <Icons.Stamp className="w-3 h-3 shrink-0" />
              <span>
                {marks[selectedTargetId] === 'CLEARED' ? g.alibiCaps : g.alibi}
              </span>
            </button>
          ) : (
            <span className="whitespace-nowrap text-xs text-zinc-400 font-mono font-normal">{g.targets} {neighbors.length}</span>
          )}
        </div>
        {patrolAnchorIds.length > 0 && (
          <div
            data-testid="patrol-sector-switcher"
            className="flex items-center gap-1 mb-1.5"
          >
            <button
              type="button"
              data-testid="locator-anchor-chief"
              onClick={() => {
                if (activeLocatorAnchorId !== null) hapticSelection();
                setActiveLocatorAnchorId(null);
              }}
              className={`flex-1 min-h-[44px] px-2 py-1 rounded-neo-badge border text-xs font-display font-bold uppercase tracking-wider transition-[transform,background-color,border-color,color] duration-150 motion-reduce:transition-none cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                !activeLocatorAnchorId
                  ? 'bg-blue-950/90 border-blue-400 text-blue-100 shadow-[0_0_10px_rgba(37,99,235,0.35)]'
                  : 'bg-background-surface/80 border-white/15 text-zinc-300 hover:border-white/30'
              }`}
            >
              {g.chief}
            </button>
            {patrolAnchorIds.map((officerId, idx) => {
              const isActiveAnchor = activeLocatorAnchorId === officerId;
              return (
                <button
                  key={officerId}
                  type="button"
                  data-testid={`locator-anchor-officer-${idx}`}
                  onClick={() => {
                    if (activeLocatorAnchorId !== officerId) hapticSelection();
                    setActiveLocatorAnchorId(officerId);
                  }}
                  className={`flex-1 min-h-[44px] px-2 py-1 rounded-neo-badge border text-xs font-display font-bold uppercase tracking-wider transition-[transform,background-color,border-color,color] duration-150 motion-reduce:transition-none cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                    isActiveAnchor
                      ? 'bg-blue-950/90 border-blue-400 text-blue-100 shadow-[0_0_10px_rgba(37,99,235,0.35)]'
                      : 'bg-background-surface/80 border-white/15 text-zinc-300 hover:border-white/30'
                  }`}
                >
                  {g.patrolNumber(idx + 1)}
                </button>
              );
            })}
          </div>
        )}
        {locatorGrid.length === 0 ? (
          <div className="p-3 sm:p-4 rounded-neo-panel border border-dashed border-white/15 bg-background-surface/60 text-center">
            <span className="text-xs text-zinc-400 font-mono">{g.noAvailableTargets}</span>
          </div>
        ) : (
          <ExcludedCharacters.Provider value={excludedIds}>
          <div data-testid="controller-locator" data-duel={isDuel || undefined} className={`controller-locator-grid grid w-full aspect-square gap-1 sm:gap-2 ${isDuel ? 'grid-cols-5 grid-rows-5' : 'grid-cols-3 grid-rows-3'}`}>
            {locatorGrid.map((cell, idx) => {
              if (cell.isOutOfBounds) {
                return (
                  <div
                    key={`bound_${idx}`}
                    className="aspect-square rounded-neo-panel border border-dashed border-white/15 bg-background-surface/45 flex flex-col items-center justify-center pointer-events-none select-none text-[11px] sm:text-xs font-mono text-zinc-400 tracking-wider leading-tight"
                  >
                    <span>{g.board}</span>
                    <span>{g.edge}</span>
                  </div>
                );
              }
              const char = cell.char;
              if (!char) return <div key={`empty_${idx}`} className="aspect-square rounded-neo-panel bg-background-surface/25 border border-white/5" />;
              const isSelected = selectedTargetId === char.id;
              const active = isActiveCharacter(char);
              const isCenter = active && cell.isCenter;
              const currentStamp = marks[char.id] || 'NEUTRAL';
              const stampAriaLabel =
                currentStamp === 'CLEARED'
                  ? g.removePersonalAlibiFor(char.name)
                  : g.markPersonalAlibiFor(char.name);

              const isSelfCenter = isCenter && char.id === mySecretId;
              const centerToneThreat = isSelfCenter && isKiller;
              const viewfinderStyle = isCenter
                ? ({ '--neo-vf-color': getMyCharacterViewfinderColorVar(centerToneThreat ? 'red' : 'blue') } as React.CSSProperties)
                : undefined;
              const cellNeighborRole = !isDuel && !isCenter && active ? activeSectorRoleColor : null;
              const isTargetVictim = isCharacterTargetVictim(char.id, mode, gameState.victimList);
              const isRadarCenter = Boolean(gameState.interrogationRadar?.targetId === char.id);

              return (
                <div
                  key={char.id}
                  data-selected={isSelected ? true : undefined}
                  style={viewfinderStyle}
                  onClick={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (!active || (char.id === mySecretId && !allowSelfTarget)) return;
                    hapticSelection();
                    setSelectedTargetId(char.id);
                  }}
                  className={`aspect-square ${isDuel ? 'rounded-neo-card-compact p-px' : 'rounded-neo-panel p-0.5'} border transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out touch-manipulation relative overflow-visible ${
                    isSelected
                      ? `${targetBorderClass} z-10 cursor-pointer`
                      : isCenter
                        ? getLocatorCenterBorderClass(centerToneThreat)
                        : LOCATOR_DEFAULT_CELL_CLASS
                  }`}
                >
                  {isCenter && (
                    <div data-testid="locator-viewfinder-brackets" aria-hidden="true">
                      <span className="neo-vf-corner neo-vf-tl" />
                      <span className="neo-vf-corner neo-vf-tr" />
                      <span className="neo-vf-corner neo-vf-bl" />
                      <span className="neo-vf-corner neo-vf-br" />
                    </div>
                  )}
                  {isCenter && (
                    <span
                      data-testid="locator-self-sticker"
                      className="neo-agent-sticker absolute right-1.5 top-1.5 z-30"
                    >
                      {isSelfCenter ? g.you : g.patrol}
                    </span>
                  )}
                  <div className={`w-full h-full ${isDuel ? 'rounded-neo-card-compact' : 'rounded-neo-card'} overflow-hidden bg-background-card relative`}>
                    <CharacterCard
                      mode={mode}
                      character={char}
                      isSelected={isSelected}
                      neighborRole={cellNeighborRole}
                      neighborHighlightColor={getNeighborHighlightRingClass(cellNeighborRole)}
                      isUniformedOfficer={Boolean(gameState.uniformedOfficers?.includes(char.id))}
                      isTargetVictim={isTargetVictim}
                      isRadarCenter={isRadarCenter}
                      isError={char.id === errorTargetId}
                      isPVP={true}
                      myRoleColor={myRoleColor}
                      stampSize={isDuel ? 'compact' : 'large'}
                      onClick={() => {
                        if (activeAIThinking || (char.id === mySecretId && !allowSelfTarget)) return;
                        if (!active) {
                          onPlayDenySound();
                          hapticError();
                          onFlashErrorTarget(char.id);
                          return;
                        }
                        hapticSelection();
                        setSelectedTargetId(char.id);
                      }}
                    />
                    {!isCenter && renderDossierStampOverlay(char)}
                    {/* В сетке 5×5 кнопка 44×44 перекрывает центр портрета.
                        Для выбранной цели остаётся кнопка АЛИБИ над полем. */}
                    {active && char.id !== mySecretId && !isCenter && !isDuel && (
                      <button
                        type="button"
                        data-testid={`dossier-stamp-btn-${char.id}`}
                        aria-label={stampAriaLabel}
                        title={stampAriaLabel}
                        onClick={(e) => onCycleDossierStamp(char.id, e)}
                        className="group/stamp absolute z-20 -top-1.5 -right-1.5 w-11 h-11 min-w-[44px] min-h-[44px] p-2 flex items-start justify-end cursor-pointer touch-manipulation"
                      >
                        <span
                          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-md border flex items-center justify-center transition-transform duration-150 group-active/stamp:scale-90 ${
                            currentStamp === 'CLEARED'
                              ? 'bg-blue-600/90 border-blue-300 border-dashed text-white shadow-[0_2px_8px_rgba(37,99,235,0.55)]'
                              : 'bg-black/80 border-white/25 text-zinc-200 group-hover/stamp:text-white group-hover/stamp:border-white/45'
                          }`}
                        >
                          <Icons.Stamp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        </span>
                      </button>
                    )}
                    {gameState.showLastShiftTrail && !isSelected && (
                      <ShiftTrailCell
                        shift={gameState.lastShift}
                        row={cell.nr}
                        col={cell.nc}
                        rows={gameState.board.length}
                        cols={gameState.board[0].length}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </ExcludedCharacters.Provider>
        )}
      </div>
    </div>
  );
};
