import React, { useEffect, useState } from "react";
import { Icons } from "../ui/Icons";
import { BiometricSlider } from "../BiometricSlider";
import { useTranslation } from "../../i18n/context";
import { ru } from "../../i18n/ru";
import { DEFAULT_BET } from "../../constants/gameRules";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { DAILY_BONUS, readDailyResult, utcDate } from "../../utils/dailyCase";

export interface ModeShowcaseProps {
  title?: string;
  hasActiveGame: boolean;
  onResumeGame?: () => void;
  isCreating: boolean;
  onQuickPlay: () => void;
  onCancelQuickPlay?: () => void;
  onDailyCase?: () => void;
  onSelectSolo: () => void;
  onSelectLocalDuel: () => void;
  onOpenTvParty: () => void;
  onOpenOnline?: () => void;
  onCreateRoom?: () => void;
  onJoinByCode?: () => void;
  onlineRoomsCount?: number;
  onOpenRules?: () => void;
  onOpenTutorial: () => void;
  t: {
    menu: {
      title?: string;
      tagline?: string;
      tvMobileDesc?: string;
      resume?: string;
      quickPlay?: string;
      searching?: string;
      soloCases?: string;
      soloCardDesc?: string;
      localDuel?: string;
      localCardDesc?: string;
      tvMode?: string;
      onlineOps?: string;
      networkTables?: string;
      rulebook?: string;
      rulebookDesc?: string;
      tutorial?: string;
      tutorialDesc?: string;
      quickCreateRoom?: string;
      quickJoinByCode?: string;
    };
  };
}

const MOBILE_HERO_CARDS = [
  {
    id: "c3",
    num: "#03",
    positionClass: "left-0 top-3 w-[78px] sm:w-[92px] aspect-[3/4]",
    rotateClass: "-rotate-[9deg]",
    zClass: "z-10",
    accent: "alibi" as const,
  },
  {
    id: "c2",
    num: "#02",
    positionClass: "right-0 top-3 w-[78px] sm:w-[92px] aspect-[3/4]",
    rotateClass: "rotate-[9deg]",
    zClass: "z-10",
    accent: "dim" as const,
  },
  {
    id: "c1",
    num: "#01",
    positionClass: "left-1/2 -translate-x-1/2 top-0 w-[88px] sm:w-[104px] aspect-[3/4]",
    rotateClass: "rotate-0",
    zClass: "z-20",
    accent: "suspect" as const,
  },
];

function todayDailyResult() {
  return readDailyResult(utcDate());
}

export const ModeShowcase: React.FC<ModeShowcaseProps> = ({
  title,
  hasActiveGame,
  onResumeGame,
  isCreating,
  onQuickPlay,
  onCancelQuickPlay,
  onDailyCase,
  onSelectSolo,
  onSelectLocalDuel,
  onOpenTvParty,
  onOpenOnline,
  onCreateRoom,
  onJoinByCode,
  onlineRoomsCount = 0,
  onOpenRules,
  onOpenTutorial,
  t,
}) => {
  const { t: i18n } = useTranslation();
  const m = { ...ru.menu, ...i18n?.menu, ...t?.menu };
  const dailyText = i18n?.dailyCase ?? ru.dailyCase;
  const g = i18n?.gameplay ?? ru.gameplay;
  const menuTitle = title || m.title;
  const tagline = m.tagline;
  const tvMobileDesc = m.tvMobileDesc;

  const [dailyResult, setDailyResult] = useState(todayDailyResult);
  useEffect(() => {
    const refresh = () => setDailyResult(todayDailyResult());
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  return (
    <main className="lobby-mobile-showcase lg:hidden flex-1 flex flex-col justify-between px-4 sm:px-6 pt-2 pb-3 overflow-hidden w-full max-w-lg mx-auto select-none min-h-0 gap-3 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:pb-2 h-compact:gap-1.5 h-compact:py-1">
      {/* Hero-зона: мини-веер из 3 карточек (без имён), заголовок и слоган */}
      <div className="lobby-mobile-hero flex-1 min-h-0 flex flex-col justify-center items-center text-center select-none">
        <div
          aria-hidden="true"
          className="relative w-[224px] sm:w-[264px] h-[120px] sm:h-[144px] mb-2.5 sm:mb-3.5 shrink-0 pointer-events-none [@media(max-height:680px)]:h-[96px] [@media(max-height:680px)]:mb-1.5 h-compact:hidden"
        >
          {MOBILE_HERO_CARDS.map((card) => {
            const portrait = getCharacterPortraitPath(card.id);
            const isSuspect = card.accent === "suspect";
            const isAlibi = card.accent === "alibi";

            return (
              <div
                key={card.id}
                className={`absolute ${card.positionClass} ${card.rotateClass} ${card.zClass} rounded-neo-badge overflow-hidden bg-background-surface shadow-[0_14px_30px_rgba(0,0,0,0.8)] border ${
                  isSuspect
                    ? "border-rose-500/75 shadow-[0_14px_34px_rgba(0,0,0,0.85),0_0_20px_rgba(225,29,72,0.22)]"
                    : isAlibi
                      ? "border-blue-500/65"
                      : "border-white/15 opacity-80"
                }`}
              >
                <img
                  src={portrait}
                  alt=""
                  decoding="async"
                  className={`w-full h-full object-cover object-top ${isAlibi ? "brightness-90 saturate-75" : ""}`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30" />

                <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/65 border border-white/15 font-mono text-[10px] font-bold text-zinc-200 leading-none">
                  {card.num}
                </span>

                {isSuspect && (
                  <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-950/85 border border-rose-500/60 flex items-center justify-center text-rose-400">
                    <Icons.Target className="w-3 h-3" />
                  </span>
                )}

                {isAlibi && (
                  <div className="neo-stamp-band-zone bottom-[14px]">
                    <div className="neo-stamp-band neo-stamp-band--alibi">
                      <span className="neo-stamp-band-text">{g.alibi || "АЛИБИ"}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <h1 className="text-[28px] xs:text-3xl sm:text-4xl font-display font-black tracking-tight uppercase text-white leading-[1.02] max-w-[340px] sm:max-w-md drop-shadow-[0_4px_16px_rgba(0,0,0,0.65)]">
          {menuTitle}
        </h1>

        <p className="text-xs sm:text-sm font-sans text-zinc-300/90 tracking-wide mt-1.5 max-w-[300px] sm:max-w-md leading-snug h-compact:hidden">
          {tagline}
        </p>
      </div>

      {/* Нижняя интерактивная зона */}
      <div className="lobby-mobile-controls w-full flex flex-col gap-3 shrink-0 [@media(max-height:700px)]:gap-2 h-compact:gap-1.5">
        {/* Возобновление активного матча (если есть) */}
        {hasActiveGame && onResumeGame && (
          <button
            type="button"
            onClick={onResumeGame}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-neo-control bg-blue-950/55 border border-blue-500/45 active:scale-[0.99] transition cursor-pointer touch-manipulation group flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Icons.Play className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="text-xs sm:text-sm font-display font-bold uppercase tracking-wider text-white whitespace-normal leading-tight">
                {m.resume}
              </span>
            </div>
            <Icons.ArrowRight className="w-4 h-4 text-blue-300 shrink-0" />
          </button>
        )}

        {/* Главный рубиновый CTA БЫСТРАЯ ИГРА с биометрическим отпечатком */}
        <div className="lobby-mobile-quickplay w-full">
          <BiometricSlider
            onTrigger={onQuickPlay}
            onCancel={onCancelQuickPlay}
            disabled={isCreating}
            text={isCreating ? m.searching : m.quickPlay}
            price={DEFAULT_BET}
          />
        </div>

        {/* Быстрые сетевые действия: Создать комнату / Войти по коду */}
        {(onCreateRoom || onJoinByCode) && (
          <div className="w-full grid grid-cols-2 gap-2">
            {onCreateRoom && (
              <button
                type="button"
                disabled={isCreating}
                onClick={onCreateRoom}
                data-testid="lobby-quick-create-room-mobile"
                className="min-h-[44px] px-2.5 py-1.5 rounded-neo-control bg-white/[0.04] border border-white/12 active:bg-white/[0.08] active:scale-[0.98] transition cursor-pointer touch-manipulation disabled:opacity-50 flex items-center justify-center gap-1.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span className="text-[11px] sm:text-xs font-display font-bold uppercase tracking-wide text-zinc-100 leading-tight whitespace-normal">
                  {m.quickCreateRoom}
                </span>
              </button>
            )}
            {onJoinByCode && (
              <button
                type="button"
                disabled={isCreating}
                onClick={onJoinByCode}
                data-testid="lobby-quick-join-code-mobile"
                className="min-h-[44px] px-2.5 py-1.5 rounded-neo-control bg-white/[0.04] border border-white/12 active:bg-white/[0.08] active:scale-[0.98] transition cursor-pointer touch-manipulation disabled:opacity-50 flex items-center justify-center gap-1.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                <Icons.Key aria-hidden="true" className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="text-[11px] sm:text-xs font-display font-bold uppercase tracking-wide text-zinc-100 leading-tight whitespace-normal">
                  {m.quickJoinByCode}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Режимы: чистый список с разделителями, как на ПК */}
        <div className="lobby-mobile-modes w-full flex flex-col divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
          <button
            type="button"
            onClick={onSelectSolo}
            className="w-full min-h-[48px] py-2.5 px-1.5 active:bg-white/[0.05] transition-colors cursor-pointer touch-manipulation group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Icons.User className="w-5 h-5 text-blue-400 shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="font-display font-bold text-sm uppercase tracking-wide text-zinc-100 leading-tight whitespace-normal">
                  {m.soloCases}
                </span>
                <span className="text-xs text-zinc-400 leading-snug whitespace-normal">
                  {m.soloCardDesc}
                </span>
              </div>
            </div>
            <Icons.ArrowRight className="w-4 h-4 text-zinc-500 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onSelectLocalDuel}
            className="w-full min-h-[48px] py-2.5 px-1.5 active:bg-white/[0.05] transition-colors cursor-pointer touch-manipulation group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Icons.Users className="w-5 h-5 text-blue-400 shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="font-display font-bold text-sm uppercase tracking-wide text-zinc-100 leading-tight whitespace-normal">
                  {m.localDuel}
                </span>
                <span className="text-xs text-zinc-400 leading-snug whitespace-normal">
                  {m.localCardDesc}
                </span>
              </div>
            </div>
            <Icons.ArrowRight className="w-4 h-4 text-zinc-500 shrink-0" />
          </button>

          {onOpenOnline && (
            <button
              type="button"
              onClick={onOpenOnline}
              className="w-full min-h-[48px] py-2.5 px-1.5 active:bg-white/[0.05] transition-colors cursor-pointer touch-manipulation group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Icons.Radar className="w-5 h-5 text-blue-400 shrink-0" />
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="font-display font-bold text-sm uppercase tracking-wide text-zinc-100 leading-tight whitespace-normal">
                    {m.networkTables}
                  </span>
                  <span className="font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-blue-300 shrink-0">
                    {onlineRoomsCount}
                  </span>
                </div>
              </div>
              <Icons.ArrowRight className="w-4 h-4 text-zinc-500 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenTvParty}
            className="w-full min-h-[48px] py-2.5 px-1.5 active:bg-white/[0.05] transition-colors cursor-pointer touch-manipulation group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Icons.Tv className="w-5 h-5 text-zinc-400 shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="font-display font-bold text-sm uppercase tracking-wide text-zinc-100 leading-tight whitespace-normal">
                  {m.tvMode}
                </span>
                <span className="text-xs text-zinc-400 leading-snug whitespace-normal">
                  {tvMobileDesc}
                </span>
              </div>
            </div>
            <Icons.ArrowRight className="w-4 h-4 text-zinc-500 shrink-0" />
          </button>
        </div>

        {/* Нижняя компактная строка: Дело дня (+50), Обучение, Справочник */}
        <div className="w-full flex items-stretch gap-1.5 sm:gap-2">
          {onDailyCase && (
            <button
              type="button"
              disabled={isCreating}
              onClick={onDailyCase}
              className="flex-1 min-h-[44px] px-2.5 py-1.5 rounded-neo-control border border-blue-500/45 bg-blue-950/55 active:scale-[0.98] transition cursor-pointer touch-manipulation disabled:opacity-50 flex items-center justify-center gap-1.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75"
            >
              <Icons.Shield aria-hidden="true" className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="text-[11px] sm:text-xs font-bold text-zinc-100 leading-tight whitespace-normal">
                {dailyText.title}
              </span>
              <span className="font-mono font-bold text-[11px] sm:text-xs text-amber-400 tabular-nums shrink-0">
                {dailyResult?.completed ? "✓" : "+"}
                {DAILY_BONUS}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenTutorial}
            data-testid="open-tutorial-btn"
            onPointerEnter={() => import("../TutorialScreen")}
            className="min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-neo-control bg-white/[0.04] border border-white/10 active:bg-white/[0.08] active:scale-[0.98] transition cursor-pointer touch-manipulation flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-zinc-400 shrink-0">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-zinc-200 leading-tight whitespace-normal">
              {m.tutorial}
            </span>
          </button>

          {onOpenRules && (
            <button
              type="button"
              onClick={onOpenRules}
              className="min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-neo-control bg-white/[0.04] border border-white/10 active:bg-white/[0.08] active:scale-[0.98] transition cursor-pointer touch-manipulation flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <Icons.Shield aria-hidden="true" className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-zinc-200 leading-tight whitespace-normal">
                {m.rulebook}
              </span>
            </button>
          )}
        </div>
      </div>
    </main>
  );
};
