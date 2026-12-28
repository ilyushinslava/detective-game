import { DailyCaseCard } from "./DailyCaseCard";
import React from "react";
import { LobbyGrid } from "./LobbyGrid";
import { NetworkSidebar } from "./NetworkSidebar";
import { BiometricSlider } from "../BiometricSlider";
import { Icons } from "../ui/Icons";
import { Card } from "../ui/Card";
import { useTranslation } from "../../i18n/context";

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
      localDuel?: string;
      tvMode?: string;
      onlineOps?: string;
      rulebook?: string;
      rulebookDesc?: string;
      tutorial?: string;
      tutorialDesc?: string;
    };
  };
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
  onlineRoomsCount = 0,
  onOpenRules,
  onOpenTutorial,
  t,
}) => {
  const { t: i18n } = useTranslation();
  const m = { ...i18n.menu, ...t?.menu };
  const daily = onDailyCase && <DailyCaseCard onStart={onDailyCase} disabled={isCreating} />;
  const desktopDaily = onDailyCase && <DailyCaseCard onStart={onDailyCase} disabled={isCreating} className="h-full px-3.5 py-2" />;
  const menuTitle = title || m.title;
  const tagline = m.tagline;
  const tvMobileDesc = m.tvMobileDesc;
  const utilityCount = (desktopDaily ? 1 : 0) + 1 + (onOpenRules ? 1 : 0);
  const utilityGridCols = utilityCount === 3 ? "grid-cols-3" : utilityCount === 2 ? "grid-cols-2" : "grid-cols-1";

  return (
    <>
      <main className="hidden lg:flex flex-col justify-center px-6 xl:px-10 py-3 xl:py-5 w-full max-w-[1260px] mx-auto select-none flex-1 gap-4 xl:gap-5 min-h-0 overflow-hidden [@media(max-height:760px)]:gap-2.5 [@media(max-height:760px)]:py-2">
        {/* Чистый центрированный заголовок */}
        <div className="flex flex-col justify-center items-center py-0.5 xl:py-1 px-4 text-center select-none shrink-0">
          <h1 className="text-3xl xl:text-4xl font-display font-black tracking-tight uppercase text-zinc-100 leading-tight">
            {menuTitle}
          </h1>
          <p className="text-xs sm:text-sm font-sans text-zinc-300/90 tracking-wide mt-1 max-w-xl leading-snug">
            {tagline}
          </p>
        </div>

        {/* Основная 2-колоночная сетка: Онлайн слева | Соло, локальная и ТВ справа */}
        <div className="grid grid-cols-12 gap-4 xl:gap-6 w-full shrink-0 items-stretch">
          <NetworkSidebar
            className="col-span-5"
            hasActiveGame={hasActiveGame}
            onResumeGame={onResumeGame}
            isCreating={isCreating}
            onQuickPlay={onQuickPlay}
            onCancelQuickPlay={onCancelQuickPlay}
            onOpenOnline={onOpenOnline || (() => {})}
            onlineRoomsCount={onlineRoomsCount}
            t={t}
          />

          <LobbyGrid
            className="col-span-7"
            onSelectSolo={onSelectSolo}
            onSelectLocalDuel={onSelectLocalDuel}
            onOpenTvParty={onOpenTvParty}
            t={t}
          />
        </div>

        {/* Полоса утилит в одну ровную строку: Дело дня, Обучение, Справочник */}
        <div className={`grid ${utilityGridCols} gap-3 xl:gap-4 w-full shrink-0 items-stretch`}>
          {desktopDaily}

          <button
            type="button"
            onClick={onOpenTutorial}
            data-testid="open-tutorial-btn"
            onPointerEnter={() => import("../TutorialScreen")}
            className="flex items-center justify-between gap-2.5 w-full min-h-[52px] xl:min-h-[56px] px-3.5 py-2 text-left rounded-neo-card neo-card-interactive text-zinc-200 hover:text-white transition-[transform,color,border-color] cursor-pointer group active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75"
            title={m.tutorialTitle}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5 text-zinc-400 group-hover:text-blue-300 transition-colors shrink-0">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <span className="flex flex-col flex-1 min-w-0 leading-tight">
              <span className="font-display font-bold uppercase text-sm text-zinc-100 group-hover:text-white whitespace-normal break-words">
                {m.tutorial}
              </span>
              <span className="text-xs text-zinc-400 whitespace-normal break-words">
                {m.tutorialDesc}
              </span>
            </span>
            <Icons.ArrowRight aria-hidden="true" className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-[transform,color] shrink-0" />
          </button>

          {onOpenRules && (
            <button
              type="button"
              onClick={onOpenRules}
              className="flex items-center justify-between gap-2.5 w-full min-h-[52px] xl:min-h-[56px] px-3.5 py-2 text-left rounded-neo-card neo-card-interactive text-zinc-200 hover:text-white transition-[transform,color,border-color] cursor-pointer group active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75"
              title={m.rulebookTitle}
            >
              <Icons.Shield aria-hidden="true" className="w-5 h-5 text-zinc-400 group-hover:text-blue-300 transition-colors shrink-0" />
              <span className="flex flex-col flex-1 min-w-0 leading-tight">
                <span className="font-display font-bold uppercase text-sm text-zinc-100 group-hover:text-white whitespace-normal break-words">
                  {m.rulebook}
                </span>
                <span className="text-xs text-zinc-400 whitespace-normal break-words">
                  {m.rulebookDesc}
                </span>
              </span>
              <Icons.ArrowRight aria-hidden="true" className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-[transform,color] shrink-0" />
            </button>
          )}
        </div>
      </main>

      <main className="lobby-mobile-showcase lg:hidden flex-1 flex flex-col justify-between px-3.5 sm:px-5 pt-1.5 pb-2.5 overflow-hidden w-full select-none min-h-0 gap-2 sm:gap-3 [@media(min-height:621px)_and_(max-height:700px)]:gap-1.5 [@media(min-height:621px)_and_(max-height:700px)]:pb-1.5 h-compact:gap-1 h-compact:py-1">
        <div className="lobby-mobile-hero relative flex-1 flex flex-col justify-center items-center py-1.5 sm:py-4 px-4 text-center select-none shrink-0 overflow-visible [@media(min-height:621px)_and_(max-height:700px)]:py-1 h-compact:py-0.5">
          <h1 className="text-2xl xs:text-3xl sm:text-5xl font-display font-black tracking-tight uppercase text-zinc-100 leading-[1.08] py-0.5 max-w-[340px] xs:max-w-md sm:max-w-xl">
            {menuTitle}
          </h1>

          <p className="text-xs sm:text-sm font-sans text-zinc-300/90 tracking-wide mt-1 max-w-xs sm:max-w-md leading-snug h-compact:hidden">
            {tagline}
          </p>
        </div>

        <div className="lobby-mobile-controls w-full flex flex-col gap-2.5 shrink-0 [@media(min-height:621px)_and_(max-height:700px)]:gap-2 h-compact:gap-1">
          {/* Сетка 3-х режимов: 2 карточки сверху + 1 широкая карточка ТВ снизу */}
          {daily}
          <div className="lobby-mobile-modes grid grid-cols-2 gap-2 sm:gap-2.5 w-full h-compact:gap-y-1">
            <Card
              as="button"
              variant="interactive"
              onClick={onSelectSolo}
              className="min-h-[84px] sm:min-h-[96px] p-3 sm:p-3.5 flex flex-col justify-between cursor-pointer active:scale-[0.99] group text-left relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 h-compact:min-h-16 h-compact:p-2"
            >
              <Icons.User className="w-5 h-5 text-blue-400 group-hover:text-blue-300 transition-colors shrink-0" />
              <span className="font-bold text-xs sm:text-sm whitespace-normal leading-tight text-zinc-100 uppercase tracking-wider group-hover:text-white transition-colors mt-2">
                {m.soloCases}
              </span>
            </Card>

            <Card
              as="button"
              variant="interactive"
              onClick={onSelectLocalDuel}
              className="min-h-[84px] sm:min-h-[96px] p-3 sm:p-3.5 flex flex-col justify-between cursor-pointer active:scale-[0.99] group text-left relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 h-compact:min-h-16 h-compact:p-2"
            >
              <Icons.Users className="w-5 h-5 text-blue-400 group-hover:text-blue-300 transition-colors shrink-0" />
              <span className="font-bold text-xs sm:text-sm whitespace-normal leading-tight text-zinc-100 uppercase tracking-wider group-hover:text-white transition-colors mt-2">
                {m.localDuel}
              </span>
            </Card>

            <Card
              as="button"
              variant="interactive"
              onClick={onOpenTvParty}
              className="col-span-2 min-h-[76px] sm:min-h-[88px] p-3 sm:p-3.5 flex items-center justify-between cursor-pointer active:scale-[0.99] group text-left relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 h-compact:min-h-14 h-compact:p-2"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Icons.Tv className="w-5 h-5 text-rose-400 group-hover:text-rose-300 transition-colors shrink-0" />
                <div className="flex flex-col min-w-0">
                  <span className="font-bold text-xs sm:text-sm whitespace-normal leading-tight text-zinc-100 uppercase tracking-wider group-hover:text-white transition-colors">
                    {m.tvMode}
                  </span>
                  <span className="text-xs text-zinc-400 mt-0.5 leading-snug">
                    {tvMobileDesc}
                  </span>
                </div>
              </div>
              <Icons.ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-1 transition-[transform,color] shrink-0" />
            </Card>
          </div>

          {/* Блок «Быстрая игра» */}
          <div className="lobby-mobile-quickplay w-full flex flex-col gap-2">
            {hasActiveGame && onResumeGame && (
              <button
                type="button"
                onClick={onResumeGame}
                className="w-full min-h-[52px] px-3.5 py-2.5 rounded-neo-card bg-blue-950/50 border border-blue-500/45 hover:border-blue-400/75 transition-colors cursor-pointer group flex items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icons.Play className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-white group-hover:text-blue-200 transition-colors whitespace-normal leading-tight">
                    {m.resume}
                  </span>
                </div>
                <Icons.ArrowRight className="w-4 h-4 text-blue-300 shrink-0" />
              </button>
            )}

            <div className="w-full">
              <BiometricSlider
                onTrigger={onQuickPlay}
                onCancel={onCancelQuickPlay}
                disabled={isCreating}
                text={isCreating ? m.searching : m.quickPlay}
              />
            </div>
          </div>

          <div className="w-full grid grid-cols-2 gap-2 sm:gap-2.5">
            <Card
              as="button"
              variant="interactive"
              onClick={onOpenTutorial}
              data-testid="open-tutorial-btn"
              onPointerEnter={() => import("../TutorialScreen")}
              className="min-h-11 sm:min-h-12 py-2 flex items-center justify-center gap-2 px-3 text-zinc-300 hover:text-white cursor-pointer active:scale-[0.99] group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-zinc-400 group-hover:text-white transition-colors shrink-0">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-100 group-hover:text-white whitespace-normal">
                {m.tutorial}
              </span>
            </Card>

            <Card
              as="button"
              variant="interactive"
              onClick={onOpenRules}
              className="min-h-11 sm:min-h-12 py-2 flex items-center justify-center gap-2 px-3 text-zinc-300 hover:text-white cursor-pointer active:scale-[0.99] group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <Icons.Shield className="w-4 h-4 text-zinc-400 group-hover:text-white transition-colors shrink-0" />
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-100 group-hover:text-white whitespace-normal">
                {t.menu.rulebook || "Правила"}
              </span>
            </Card>
          </div>
        </div>
      </main>
    </>
  );
};
