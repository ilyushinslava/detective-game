import { localizeEvent } from "../../i18n/events";
import { useTranslation } from "../../i18n/context";
import React from 'react';
import type { GameModeType, LastShift, SpyPlayer } from '../../types/game';
import { ActionIcons } from '../ui/ActionIcons';
import { Icons as UiIcons } from '../ui/Icons';
import { ThinkingBanner } from '../ui/ThinkingBanner';
import { TvBoardIcons as Icons } from './TvBoardIcons';
import { TvRoundEvidence } from './TvRoundEvidence';

interface RoleSpecificActionItem {
  name: string;
  desc: string;
  badge: string;
  icon: React.ReactNode;
  tone: 'amber' | 'neutral' | 'blue' | 'red';
}

// Тактические маркеры резидентур для 2–9 агентов (Neo-Noir, без indigo/cyan/purple)
const TV_AGENT_MARKERS = [
  { dot: 'bg-rose-500', spine: 'bg-rose-500', text: 'text-rose-300' },
  { dot: 'bg-blue-500', spine: 'bg-blue-500', text: 'text-blue-300' },
  { dot: 'bg-amber-500', spine: 'bg-amber-500', text: 'text-amber-300' },
  { dot: 'bg-emerald-500', spine: 'bg-emerald-500', text: 'text-emerald-300' },
  { dot: 'bg-zinc-300', spine: 'bg-zinc-300', text: 'text-zinc-200' },
  { dot: 'bg-red-600', spine: 'bg-red-600', text: 'text-red-300' },
  { dot: 'bg-orange-400', spine: 'bg-orange-400', text: 'text-orange-300' },
  { dot: 'bg-teal-400', spine: 'bg-teal-400', text: 'text-teal-300' },
  { dot: 'bg-stone-400', spine: 'bg-stone-400', text: 'text-stone-300' },
] as const;

interface TvBoardSidebarProps {
  activeAIThinking: boolean;
  activeTurnName: string;
  isKillerTurn: boolean;
  isSecretService?: boolean;
  spies?: SpyPlayer[];
  activeSpyIndex?: number;
  spyTargetTrophies?: number;
  selectedLine: LastShift | { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null;
  selectedLineType: 'ROW' | 'COL' | null;
  selectedLineIdx: number;
  selectedLineDir: 'FORWARD' | 'BACKWARD' | null;
  roleSpecificActions: RoleSpecificActionItem[];
  mode: GameModeType | undefined;
  roundNumber: number;
  log: string[] | undefined;
}

export function isThreatLogEntry(entry: string): boolean {
  if (/^\s*(?:Зачистка поля|Cleanup)\s*:/i.test(entry)) return false;
  return /убит|ликвид|краж|украл|арест|задерж|разоблач|выбыл|угроз|жертв|промах|ошибк|устранил|уничтож|ложная проверка|\b(?:kill(?:ed)?|eliminat(?:ed|ion)|stole|theft|arrest|exposed|miss|wrong|mistake|failed|victim|threat|false lead|investigation error)\b/i.test(entry);
}

export const TvBoardSidebar: React.FC<TvBoardSidebarProps> = React.memo(({
  activeAIThinking,
  activeTurnName,
  isKillerTurn,
  isSecretService = false,
  spies = [],
  activeSpyIndex = 0,
  spyTargetTrophies = 3,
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
  const showSpyStandings = isSecretService && spies.length > 0;
  const isTwoColumnStandings = spies.length >= 7;
  return (
  <div className="w-full flex-1 sm:flex-initial sm:w-[34%] lg:w-[32%] sm:h-full flex flex-col space-y-2 sm:space-y-2.5 [@media(max-height:760px)]:space-y-1.5 min-w-0 min-h-0 overflow-hidden">
    {/* Индикатор раздумий AI-бота */}
    <div className="h-8 [@media(max-height:760px)]:h-2 shrink-0">
      {activeAIThinking && <ThinkingBanner label={g.analyzing} className="shrink-0" />}
    </div>

    {/* БЛОК 1: ТЕКУЩИЙ АКТИВНЫЙ ХОД (тактический ярлык доступа без утечки тайной роли) */}
    <div
      key={`tv-turn-${activeTurnName}`}
      data-testid="tv-active-turn-card"
      className={`neo-clearance-tag shrink-0 transition-colors duration-150 ${
        isKillerTurn
          ? 'neo-clearance-tag--threat'
          : 'neo-clearance-tag--law'
      }`}
    >
      <div className="neo-clearance-spine" aria-hidden="true" />
      <div className="relative z-10 flex items-center space-x-3 p-2.5 sm:p-3 [@media(max-height:760px)]:py-1.5 min-w-0 flex-1">
        <div
          aria-hidden="true"
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-neo-control flex items-center justify-center shrink-0 border ${
            isKillerTurn
              ? 'bg-rose-950/85 border-rose-500/50 text-rose-300'
              : 'bg-blue-950/85 border-blue-500/50 text-blue-300'
          }`}
        >
          {isKillerTurn ? (
            <UiIcons.Crosshair className="w-5 h-5" />
          ) : (
            <UiIcons.Search className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base sm:text-lg 2xl:text-xl font-black tracking-wider uppercase whitespace-normal break-words text-white leading-tight font-display">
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
      <div className="relative z-10 flex-1 min-w-0 px-2.5 py-2 sm:px-3 2xl:py-2.5 [@media(max-height:760px)]:py-0.5 flex flex-col space-y-1.5 [@media(max-height:760px)]:space-y-1 overflow-hidden">
        {/* Блок «Выбранная линия» */}
        <div className="min-h-14 xl:min-h-10 [@media(max-height:760px)]:min-h-9 shrink-0">
          {selectedLine && (
            <div className="neo-clearance-tag neo-clearance-tag--law shrink-0">
              <div className="neo-clearance-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 px-2.5 py-1.5 flex items-center justify-between space-x-2">
                <div className="text-xs font-display uppercase tracking-widest text-blue-300 flex items-center space-x-1.5 font-bold">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                  <span>{g.selectedLine}</span>
                </div>
                <div className="text-sm sm:text-base font-black text-white tracking-wide flex items-center justify-between space-x-2 font-display">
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

        {/* Заголовок блока действий или таблицы трофеев */}
        <div className="flex items-center justify-between text-xs font-display font-bold uppercase tracking-widest text-zinc-300 shrink-0">
          <span className="flex items-center space-x-1.5 whitespace-normal break-words leading-tight">
            <span className={`h-2 w-2 rounded-full shrink-0 ${isKillerTurn ? 'bg-rose-600' : 'bg-blue-600'}`} />
            <span>{showSpyStandings ? g.spies : g.availableActions}</span>
          </span>
          {showSpyStandings && (
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              0–{spyTargetTrophies}
            </span>
          )}
        </div>

        {showSpyStandings ? (
          <div className="flex-1 min-h-0 flex flex-col justify-between space-y-1.5 overflow-hidden">
            {/* Таблица трофеев всех агентов (до 9 игроков, при 7–9 — в 2 компактные колонки) */}
            <div
              data-testid="tv-spy-standings"
              data-columns={isTwoColumnStandings ? '2' : '1'}
              className={
                isTwoColumnStandings
                  ? 'grid grid-cols-2 gap-x-3 content-start min-h-0'
                  : 'flex flex-col min-h-0'
              }
            >
              {spies.map((spy, idx) => {
                const marker = TV_AGENT_MARKERS[idx % TV_AGENT_MARKERS.length];
                const isActive = idx === activeSpyIndex;
                return (
                  <div
                    key={spy.id || idx}
                    data-testid={`tv-spy-row-${idx}`}
                    data-active-spy={isActive ? 'true' : undefined}
                    className={`flex items-center space-x-2 min-w-0 ${
                      isTwoColumnStandings
                        ? 'py-1 [@media(max-height:760px)]:py-0.5 border-t border-white/10'
                        : 'py-1.5 [@media(max-height:760px)]:py-1'
                    } ${!isTwoColumnStandings && idx > 0 ? 'neo-dossier-perforation' : ''} ${
                      isActive ? 'bg-blue-950/35 px-1.5 -mx-1.5 rounded-md' : 'px-0.5'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1 self-stretch rounded-full shrink-0 ${
                        isActive ? marker.spine : 'bg-transparent'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`size-2 rounded-full shrink-0 ${marker.dot}`}
                    />
                    <span
                      className={`min-w-0 flex-1 font-display font-bold uppercase tracking-wide whitespace-normal break-words [overflow-wrap:anywhere] leading-tight ${
                        isTwoColumnStandings
                          ? 'text-xs xl:text-sm'
                          : 'text-sm lg:text-base'
                      } ${isActive ? 'text-white' : 'text-zinc-200'}`}
                    >
                      {spy.name}
                    </span>
                    <span
                      className={`shrink-0 font-mono font-black tabular-nums ${
                        isTwoColumnStandings
                          ? 'text-xs xl:text-sm'
                          : 'text-sm lg:text-base'
                      } ${marker.text}`}
                    >
                      {spy.trophies}/{spyTargetTrophies}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Компактная строка доступных действий режима */}
            <div className="neo-dossier-perforation pt-1.5 flex flex-wrap items-center -mr-2.5 -mb-0.5 text-[11px] xl:text-xs font-display uppercase tracking-wider text-zinc-400 shrink-0">
              <span className="mr-2.5 mb-0.5">{g.boardManeuver}</span>
              {roleSpecificActions.map((act, i) => (
                <span key={i} className="inline-flex items-center space-x-1 mr-2.5 mb-0.5 text-zinc-300">
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span>{act.name}</span>
                </span>
              ))}
            </div>
          </div>
        ) : (
        /* Список действий со скроллом */
        <div className="flex-1 overflow-y-auto min-h-0 px-1.5 custom-scrollbar">
          {/* Маневр поля */}
          <div className={`py-1.5 2xl:py-2 [@media(max-height:760px)]:py-0.5 px-2 flex items-center justify-between space-x-2 transition-colors rounded-lg ${
            selectedLine ? 'bg-blue-950/35' : ''
          }`}>
            <div className="flex items-stretch space-x-2.5 flex-1 min-w-0">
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
              <div key={i} className="neo-dossier-perforation py-1.5 2xl:py-2 [@media(max-height:760px)]:py-0.5 px-2 flex items-center justify-between space-x-2">
                <div className="flex items-stretch space-x-2.5 flex-1 min-w-0">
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
        )}
      </div>
    </div>

    <div className="grid grid-cols-2 items-stretch gap-2 shrink-0 sm:flex sm:flex-col sm:space-y-2.5 sm:[@media(max-height:760px)]:space-y-1.5">
      <TvRoundEvidence
        mode={mode}
        roundNumber={roundNumber}
        isKillerTurn={isKillerTurn}
      />

      {/* БЛОК 4: ХРОНИКА РАССЛЕДОВАНИЯ (ПРОТОКОЛ ОПЕРАТИВНОЙ СВОДКИ) */}
      <div className="neo-dossier-folder neo-dossier-folder--law min-w-0 h-20 sm:h-[120px] 2xl:h-[152px] sm:[@media(max-height:760px)]:h-[108px] shrink-0">
        <div className="neo-dossier-folder-spine" aria-hidden="true" />
        <div className="relative z-10 flex-1 min-w-0 p-2 sm:p-2.5 [@media(max-height:760px)]:py-1.5 [@media(max-height:760px)]:px-2 flex flex-col min-h-0 overflow-hidden">
          <div className="flex items-center text-xs sm:text-sm lg:text-base [@media(max-height:760px)]:text-xs font-display uppercase sm:tracking-widest text-zinc-300 mb-1 [@media(max-height:760px)]:mb-0.5 font-bold shrink-0">
            <span className="flex items-center space-x-1.5 [overflow-wrap:anywhere]">
              <Icons.Terminal />
              <span>{g.caseTimelineCaps}</span>
            </span>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0 pr-1 text-sm lg:text-base [@media(max-height:760px)]:text-xs font-sans custom-scrollbar">
            {log && log.length > 0 ? (
              log.slice(-8).reverse().map((entry, idx) => {
                const isThreatEvent = isThreatLogEntry(entry);
                return (
                  <div
                    key={idx}
                    className={`${idx > 0 ? 'neo-dossier-perforation' : ''} py-1.5 [@media(max-height:760px)]:py-0.5 px-1 text-zinc-200 flex items-stretch space-x-2 font-sans leading-snug`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1 rounded-full shrink-0 ${isThreatEvent ? 'bg-rose-600' : 'bg-blue-600'}`}
                    />
                    <span className="flex-1 text-sm lg:text-base [@media(max-height:760px)]:text-xs [@media(max-height:760px)]:line-clamp-2 whitespace-normal break-words">{localizeEvent(entry, g)}</span>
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
});
