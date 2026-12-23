import { localizeEvent } from "../../i18n/events";
import { useTranslation } from "../../i18n/context";
import React from 'react';
import type { GameModeType, LastShift } from '../../types/game';
import { ActionIcons } from '../ui/ActionIcons';
import { TvBoardIcons as Icons } from './TvBoardIcons';
import { TvRoundEvidence } from './TvRoundEvidence';

const ThinkingBanner: React.FC<{ label: string; className?: string }> = ({ label, className = "" }) => (
  <div className={`neo-clearance-tag neo-clearance-tag--law w-full ${className}`}>
    <div className="neo-clearance-spine" aria-hidden="true" />
    <div className="relative z-10 flex-1 flex items-center justify-center gap-2 py-1.5 px-3 text-blue-200 font-display text-xs font-bold uppercase tracking-wider">
      <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
      <span>{label}</span>
    </div>
  </div>
);

interface RoleSpecificActionItem {
  name: string;
  desc: string;
  badge: string;
  icon: React.ReactNode;
  tone: 'amber' | 'neutral' | 'blue' | 'red';
}

interface TvBoardSidebarProps {
  activeAIThinking: boolean;
  activeTurnName: string;
  isKillerTurn: boolean;
  selectedLine: LastShift | { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null;
  selectedLineType: 'ROW' | 'COL' | null;
  selectedLineIdx: number;
  selectedLineDir: 'FORWARD' | 'BACKWARD' | null;
  roleSpecificActions: RoleSpecificActionItem[];
  mode: GameModeType | undefined;
  roundNumber: number;
  log: string[] | undefined;
}

export const TvBoardSidebar: React.FC<TvBoardSidebarProps> = ({
  activeAIThinking,
  activeTurnName,
  isKillerTurn,
  selectedLine,
  selectedLineType,
  selectedLineIdx,
  selectedLineDir,
  roleSpecificActions,
  mode,
  roundNumber,
  log,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
  <div className="w-full flex-1 sm:flex-initial sm:w-[34%] lg:w-[32%] sm:h-full flex flex-col gap-2 sm:gap-2.5 [@media(max-height:760px)]:gap-1.5 min-w-0 min-h-0 overflow-hidden">
    {/* Индикатор раздумий AI-бота */}
    <div className="h-8 [@media(max-height:760px)]:h-6 shrink-0">
      {activeAIThinking && <ThinkingBanner label={g.analyzing} className="shrink-0" />}
    </div>

    {/* БЛОК 1: ТЕКУЩИЙ АКТИВНЫЙ ХОД (тактический ярлык доступа без утечки тайной роли) */}
    <div
      key={`tv-turn-${activeTurnName}`}
      data-testid="tv-active-turn-card"
      className={`neo-clearance-tag neo-enter-dossier shrink-0 transition-colors duration-300 ${
        isKillerTurn
          ? 'neo-clearance-tag--threat shadow-[0_0_24px_rgba(225,29,72,0.22)]'
          : 'neo-clearance-tag--law shadow-[0_0_24px_rgba(37,99,235,0.22)]'
      }`}
    >
      <div className="neo-clearance-spine" aria-hidden="true" />
      <div className="relative z-10 flex items-center gap-3 p-2.5 sm:p-3 [@media(max-height:760px)]:py-1.5 min-w-0 flex-1">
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
            {g.turnPrefix} {activeTurnName.toUpperCase()}
          </div>
        </div>
      </div>
    </div>

    {/* БЛОК 2: ДОСТУПНЫЕ ДЕЙСТВИЯ ТЕКУЩЕЙ РОЛИ (FLEX-1 СО СКРОЛЛОМ) */}
    <div
      className={`neo-dossier-folder ${
        isKillerTurn ? 'neo-dossier-folder--threat' : 'neo-dossier-folder--law'
      } flex-1 min-h-20 sm:min-h-0`}
    >
      <div className="neo-dossier-folder-spine" aria-hidden="true" />
      <div className="relative z-10 flex-1 min-w-0 px-2.5 py-2 sm:px-3 2xl:py-2.5 [@media(max-height:760px)]:py-1.5 flex flex-col gap-1.5 [@media(max-height:760px)]:gap-1 overflow-hidden">
        {/* Блок «Выбранная линия» */}
        <div className="min-h-14 xl:min-h-10 [@media(max-height:760px)]:min-h-9 shrink-0">
          {selectedLine && (
            <div className="neo-clearance-tag neo-clearance-tag--law shrink-0">
              <div className="neo-clearance-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 px-2.5 py-1.5 flex items-center justify-between gap-2">
                <div className="text-xs font-display uppercase tracking-widest text-blue-300 flex items-center gap-1.5 font-bold">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                  {g.selectedLine}
                </div>
                <div className="text-sm sm:text-base font-black text-white tracking-wide flex items-center justify-between gap-2 font-display">
                  <span>{selectedLineType === 'ROW' ? g.rowNumber(selectedLineIdx) : g.columnNumber(selectedLineIdx)}</span>
                  {selectedLineDir && (
                    <span className="text-xs font-display uppercase text-blue-100 font-black px-2 py-0.5 rounded-neo-card-compact bg-blue-950/90 border border-blue-400/60">
                      {selectedLineType === 'ROW'
                        ? (selectedLineDir === 'FORWARD' ? g.rightCaps : g.leftCaps)
                        : (selectedLineDir === 'FORWARD' ? g.downCaps : g.upCaps)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Заголовок блока действий */}
        <div className="flex items-center text-xs font-display font-bold uppercase tracking-widest text-zinc-300 shrink-0">
          <span className="flex items-center gap-1.5 whitespace-normal break-words leading-tight">
            <span className={`h-2 w-2 rounded-full shrink-0 ${isKillerTurn ? 'bg-rose-600' : 'bg-blue-600'}`} />
            {g.actions} {activeTurnName.toUpperCase()}
          </span>
        </div>

        {/* Список действий со скроллом */}
        <div className="flex-1 overflow-y-auto min-h-0 px-1.5 custom-scrollbar">
          {/* Маневр поля */}
          <div className={`py-1.5 2xl:py-2 [@media(max-height:760px)]:py-0.5 px-2 flex items-center justify-between gap-2 transition-colors rounded-lg ${
            selectedLine ? 'bg-blue-950/35' : ''
          }`}>
            <div className="flex items-stretch gap-2.5 flex-1 min-w-0">
              <span aria-hidden="true" className="w-1 rounded-full bg-blue-600 shrink-0" />
              <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-neo-card-compact bg-blue-600/20 border border-blue-400/50 flex items-center justify-center text-blue-300 shrink-0 self-center">
                <ActionIcons.Shift className="w-3.5 h-3.5" />
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-base lg:text-lg leading-tight font-black uppercase text-white tracking-wide whitespace-normal break-words font-display">
                  {g.boardManeuver}
                </div>
                <div data-tv-action-description className="font-sans text-sm lg:text-base 2xl:text-lg leading-tight text-zinc-300">
                  {selectedLine ? g.lineManeuverActive : g.shiftARowOrColumn}
                </div>
              </div>
            </div>
            {selectedLine && (
              <span className="shrink-0 text-xs font-display font-bold px-2 py-0.5 rounded-neo-card-compact neo-btn-law text-white">
                {g.inProgress}
              </span>
            )}
          </div>

          {/* Специфические действия роли */}
          {roleSpecificActions.map((act, i) => {
            const markerColor = act.tone === 'red'
              ? 'bg-rose-600'
              : act.tone === 'blue'
                ? 'bg-blue-600'
                : act.tone === 'amber'
                  ? 'bg-accent-warning'
                  : isKillerTurn
                    ? 'bg-rose-600'
                    : 'bg-blue-600';

            return (
              <div key={i} className="neo-dossier-perforation py-1.5 2xl:py-2 [@media(max-height:760px)]:py-0.5 px-2 flex items-center justify-between gap-2">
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
                {act.badge && act.badge !== g.available && (
                  <span className="shrink-0 text-xs font-display font-black px-2 py-0.5 rounded-neo-card-compact border border-blue-500/50 bg-blue-950/80 text-blue-200">
                    {act.badge}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>

    <div className="grid grid-cols-2 items-stretch gap-2 shrink-0 sm:contents">
      <TvRoundEvidence
        mode={mode}
        roundNumber={roundNumber}
        isKillerTurn={isKillerTurn}
      />

      {/* БЛОК 4: ХРОНИКА РАССЛЕДОВАНИЯ (ПРОТОКОЛ ОПЕРАТИВНОЙ СВОДКИ) */}
      <div className="neo-dossier-folder neo-dossier-folder--law min-w-0 h-20 sm:h-[120px] 2xl:h-[152px] sm:[@media(max-height:760px)]:h-20 shrink-0">
        <div className="neo-dossier-folder-spine" aria-hidden="true" />
        <div className="relative z-10 flex-1 min-w-0 p-2 sm:p-2.5 flex flex-col min-h-0 overflow-hidden">
          <div className="flex items-center text-xs sm:text-sm lg:text-base font-display uppercase sm:tracking-widest text-zinc-300 mb-1 font-bold shrink-0">
            <span className="flex items-center gap-1.5 [overflow-wrap:anywhere]">
              <Icons.Terminal />
              {g.caseTimelineCaps}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0 pr-1 text-sm lg:text-base font-sans custom-scrollbar">
            {log && log.length > 0 ? (
              log.slice(-8).map((entry, idx) => {
                const isThreatEvent = /убит|ликвид|краж|украл|арест|задерж|разоблач|выбыл|угроз|жертв|промах|ошибк|устранил|уничтож/i.test(entry);
                return (
                  <div
                    key={idx}
                    className={`${idx > 0 ? 'neo-dossier-perforation' : ''} py-1.5 px-1 text-zinc-200 flex items-stretch gap-2 font-sans leading-snug`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1 rounded-full shrink-0 ${isThreatEvent ? 'bg-rose-600' : 'bg-blue-600'}`}
                    />
                    <span className="flex-1 text-sm lg:text-base whitespace-normal break-words">{localizeEvent(entry, g)}</span>
                  </div>
                );
              })
            ) : (
              <div className="h-full flex items-center justify-center">
                <div className="w-full rounded-neo-card-compact border border-dashed border-white/12 bg-background-main/60 px-3 py-2 text-center font-display text-xs lg:text-sm uppercase tracking-wider text-zinc-400">
                  {g.noEntriesYet}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  </div>
);
};
