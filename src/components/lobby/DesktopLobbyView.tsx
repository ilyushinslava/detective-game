import React, { useEffect, useState } from "react";
import type { UserProfile } from "../../types/profile";
import { Icons } from "../ui/Icons";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { ALL_CHARACTERS } from "../../constants/characters";
import { DEFAULT_BET } from "../../constants/gameRules";
import { useAuthSafe } from "../../contexts/AuthContext";
import { useTranslation } from "../../i18n/context";
import { getCharacterName } from "../../i18n/characterNames";
import { formatPlural } from "../../i18n/plural";
import { ru } from "../../i18n/ru";
import { localizeGuestCallsign } from "../../utils/guestManager";
import { localizeRank } from "../../utils/matchRewards";
import { DAILY_BONUS, readDailyResult, utcDate } from "../../utils/dailyCase";

export interface DesktopLobbyViewProps {
  title: string;
  profile: UserProfile;
  onOpenProfile: () => void;
  onOpenDevPanel?: () => void;
  onOpenSettings: () => void;
  onOpenLogin: () => void;
  hasActiveGame?: boolean;
  onResumeGame?: () => void;
  isCreating: boolean;
  onQuickPlay: () => void;
  onCancelQuickPlay?: () => void;
  onDailyCase?: () => void;
  onSelectSolo: () => void;
  onSelectLocalDuel: () => void;
  onOpenTvParty: () => void;
  onOpenOnline: () => void;
  onlineRoomsCount: number;
  onOpenRules?: () => void;
  onOpenTutorial: () => void;
  t: any;
}

interface HeroCardSpec {
  id: string;
  num: string;
  positionClass: string;
  rotateClass: string;
  zClass: string;
  accent?: "suspect" | "alibi" | "dim";
}

const HERO_CARDS: HeroCardSpec[] = [
  {
    id: "c7",
    num: "#07",
    positionClass: "left-[2%] top-[14%] w-[144px] xl:w-[162px] aspect-[3/4]",
    rotateClass: "-rotate-[10deg]",
    zClass: "z-10",
    accent: "dim",
  },
  {
    id: "c4",
    num: "#04",
    positionClass: "right-[3%] top-[12%] w-[144px] xl:w-[162px] aspect-[3/4]",
    rotateClass: "rotate-[10deg]",
    zClass: "z-10",
    accent: "dim",
  },
  {
    id: "c3",
    num: "#03",
    positionClass: "left-[15%] top-[24%] w-[158px] xl:w-[178px] aspect-[3/4]",
    rotateClass: "-rotate-[5deg]",
    zClass: "z-20",
    accent: "alibi",
  },
  {
    id: "c2",
    num: "#02",
    positionClass: "right-[14%] top-[25%] w-[158px] xl:w-[178px] aspect-[3/4]",
    rotateClass: "rotate-[5deg]",
    zClass: "z-20",
  },
  {
    id: "c1",
    num: "#01",
    positionClass: "left-1/2 -translate-x-1/2 top-[11%] w-[176px] xl:w-[198px] aspect-[3/4]",
    rotateClass: "rotate-0",
    zClass: "z-30",
    accent: "suspect",
  },
];

function todayDailyResult() {
  return readDailyResult(utcDate());
}

export const DesktopLobbyView: React.FC<DesktopLobbyViewProps> = ({
  title,
  profile,
  onOpenProfile,
  onOpenDevPanel,
  onOpenSettings,
  onOpenLogin,
  hasActiveGame = false,
  onResumeGame,
  isCreating,
  onQuickPlay,
  onCancelQuickPlay,
  onDailyCase,
  onSelectSolo,
  onSelectLocalDuel,
  onOpenTvParty,
  onOpenOnline,
  onlineRoomsCount,
  onOpenRules,
  onOpenTutorial,
  t: propT,
}) => {
  const { isAnonymous } = useAuthSafe();
  const { t: i18n, lang } = useTranslation();
  const m = { ...ru.menu, ...i18n?.menu, ...propT?.menu };
  const h = i18n?.lobbyHeader ?? ru.lobbyHeader;
  const dailyText = i18n?.dailyCase ?? ru.dailyCase;
  const g = i18n?.gameplay ?? ru.gameplay;
  const roomsPlural = i18n?.plurals?.rooms ?? ru.plurals.rooms;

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

  const displayCallsign = localizeGuestCallsign(profile.agentName || profile.nickname, lang);
  const displayRank = localizeRank(profile.rank || h.defaultRank, lang);
  const avatarKey = profile.avatarId || profile.avatar || "c1";
  const validPortraitId = avatarKey && avatarKey.startsWith("c") ? avatarKey : "c1";
  const avatarUrl = getCharacterPortraitPath(validPortraitId);
  const menuTitle = title || m.title;

  return (
    <div className="hidden lg:flex relative z-10 flex-1 flex-col w-full max-w-full min-h-0 overflow-hidden select-none">
      {/* Единый Top Bar в одну строку */}
      <header className="shrink-0 h-16 px-8 xl:px-12 border-b border-white/[0.06] bg-zinc-950/50 backdrop-blur-md flex items-center justify-between gap-4 z-30">
        {/* Слева: название игры */}
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            aria-hidden="true"
            className="w-1.5 h-5 rounded-full bg-gradient-to-b from-blue-500 to-rose-600 shrink-0"
          />
          <span className="font-display font-black text-base xl:text-lg tracking-wider uppercase text-zinc-100 whitespace-nowrap">
            {menuTitle}
          </span>
        </div>

        {/* По центру: чистые текстовые ссылки-кнопки */}
        <nav aria-label={menuTitle} className="flex items-center gap-1 xl:gap-2">
          <button
            type="button"
            onClick={onOpenOnline}
            className="min-h-[44px] px-3.5 rounded-neo-badge text-xs xl:text-sm font-semibold uppercase tracking-wider text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <span>{m.networkTables}</span>
            <span className="font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-blue-300">
              {onlineRoomsCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenTutorial}
            data-testid="open-tutorial-btn"
            onPointerEnter={() => import("../TutorialScreen")}
            title={m.tutorialTitle}
            className="min-h-[44px] px-3.5 rounded-neo-badge text-xs xl:text-sm font-semibold uppercase tracking-wider text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            {m.tutorial}
          </button>

          {onOpenRules && (
            <button
              type="button"
              onClick={onOpenRules}
              title={m.rulebookTitle}
              className="min-h-[44px] px-3.5 rounded-neo-badge text-xs xl:text-sm font-semibold uppercase tracking-wider text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              {m.rulebook}
            </button>
          )}
        </nav>

        {/* Справа: Дело дня (+50), монеты, профиль / Войти, настройки */}
        <div className="flex items-center gap-2 xl:gap-2.5 shrink-0">
          {onDailyCase && (
            <button
              type="button"
              disabled={isCreating}
              onClick={onDailyCase}
              className="h-10 px-3 rounded-neo-pill border border-blue-500/45 bg-blue-950/55 hover:border-blue-400 hover:bg-blue-950/80 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75"
            >
              <Icons.Shield aria-hidden="true" className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="text-xs font-semibold text-zinc-100">{dailyText.title}</span>
              <span className="font-mono font-bold text-xs text-amber-400 tabular-nums">
                {dailyResult?.completed ? "✓ " : "+"}
                {DAILY_BONUS}
              </span>
            </button>
          )}

          {/* Монеты (в DEV-режиме открывает dev-панель; без дубля title для тестов) */}
          <div
            onClick={import.meta.env.DEV ? onOpenDevPanel : undefined}
            aria-label={import.meta.env.DEV ? h.openDevPanel : undefined}
            className={`h-10 px-3 rounded-neo-pill neo-card flex items-center gap-1.5 shrink-0 ${
              import.meta.env.DEV
                ? "hover:border-amber-500/40 cursor-pointer transition active:scale-95"
                : ""
            }`}
          >
            <Icons.Coin aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-zinc-100 font-mono tabular-nums text-xs font-bold leading-none">
              {profile.cash.toLocaleString()}
            </span>
          </div>

          {/* Профиль */}
          <button
            type="button"
            onClick={onOpenProfile}
            title={h.profileTitle}
            className="h-10 px-2.5 pr-3 rounded-neo-pill neo-card-interactive flex items-center gap-2 cursor-pointer transition active:scale-95 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 shrink-0"
          >
            <div className="w-6 h-6 rounded-neo-pill bg-zinc-950/80 border border-white/15 overflow-hidden shrink-0">
              {avatarUrl && (
                <img src={avatarUrl} alt={h.profileTitle} className="w-full h-full object-cover object-top" />
              )}
            </div>
            <div className="flex flex-col leading-none text-left">
              <span className="text-xs font-bold text-zinc-100 uppercase group-hover:text-white transition whitespace-nowrap">
                {displayCallsign}
              </span>
              <span className="text-[11px] font-mono text-zinc-400 uppercase mt-0.5 whitespace-nowrap">
                {displayRank}
              </span>
            </div>
          </button>

          {/* Войти (для гостя) */}
          {isAnonymous && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="h-10 px-3.5 rounded-neo-pill neo-btn neo-btn-law text-blue-50 text-xs font-mono font-bold uppercase whitespace-nowrap transition cursor-pointer flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              {h.signIn}
            </button>
          )}

          {/* Настройки */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={h.settings}
            title={h.settings}
            className="w-10 h-10 rounded-neo-pill neo-card-interactive flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 shrink-0"
          >
            <Icons.Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Основной Hero-экран: 2 колонки с воздухом */}
      <main className="flex-1 min-h-0 flex items-center px-8 xl:px-14 w-full max-w-[1380px] mx-auto overflow-hidden">
        <div className="grid grid-cols-12 gap-8 xl:gap-12 items-center w-full">
          {/* Левая колонка (~45%): заголовок, главная кнопка и вторичные режимы */}
          <div className="col-span-5 flex flex-col items-start text-left">
            <h1 className="text-5xl xl:text-6xl font-display font-black tracking-tight uppercase text-white leading-[0.96] drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]">
              {menuTitle}
            </h1>

            <p className="text-sm xl:text-base font-sans text-zinc-300/90 mt-3 max-w-md leading-relaxed">
              {m.tagline}
            </p>

            {/* Опциональное возобновление активного матча */}
            {hasActiveGame && onResumeGame && (
              <button
                type="button"
                onClick={onResumeGame}
                className="mt-5 w-full max-w-[400px] min-h-[46px] px-4 rounded-neo-control bg-blue-950/60 hover:bg-blue-950/85 border border-blue-500/45 hover:border-blue-400/80 transition-colors cursor-pointer group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icons.Play className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="text-xs font-display font-bold uppercase tracking-wider text-white">
                    {m.resume}
                  </span>
                </div>
                <Icons.ArrowRight className="w-4 h-4 text-blue-300 group-hover:translate-x-1 transition-transform shrink-0" />
              </button>
            )}

            {/* Главная мощная рубиновая кнопка БЫСТРАЯ ИГРА (без свайп-слайдера) */}
            <div className="mt-6 xl:mt-7 w-full max-w-[400px] flex items-center gap-2">
              <button
                type="button"
                disabled={isCreating}
                onClick={onQuickPlay}
                className="flex-1 min-h-[58px] xl:min-h-[62px] px-6 rounded-neo-control bg-gradient-to-b from-rose-500 to-rose-700 hover:from-rose-400 hover:to-rose-600 border border-rose-400/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_14px_34px_rgba(225,29,72,0.38)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_18px_42px_rgba(225,29,72,0.52)] active:scale-[0.99] disabled:opacity-80 disabled:cursor-wait transition-[transform,box-shadow,background-color] cursor-pointer flex items-center justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2 focus-visible:ring-offset-background-main"
              >
                <span className="flex items-center gap-3">
                  {isCreating ? (
                    <svg className="animate-spin motion-reduce:animate-none w-5 h-5 text-white shrink-0" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                  ) : (
                    <Icons.Play className="w-5 h-5 text-white shrink-0" />
                  )}
                  <span className="font-display font-black text-lg xl:text-xl uppercase tracking-wider text-white">
                    {isCreating ? m.searching : m.quickPlay}
                  </span>
                </span>

                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-neo-pill bg-black/30 border border-amber-400/30 font-mono text-xs font-bold text-amber-300 tabular-nums shrink-0">
                  <Icons.Coin aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  {DEFAULT_BET}
                </span>
              </button>

              {isCreating && onCancelQuickPlay && (
                <button
                  type="button"
                  onClick={onCancelQuickPlay}
                  aria-label={g.cancelSearch}
                  className="min-h-[58px] xl:min-h-[62px] min-w-[54px] rounded-neo-control bg-zinc-900/90 hover:bg-zinc-800 border border-white/15 text-zinc-200 hover:text-white font-mono text-sm font-bold cursor-pointer transition-colors"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Аккуратная группа вторичных режимов без громоздких рамок */}
            <div className="mt-6 xl:mt-7 w-full max-w-[400px] flex flex-col divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
              <button
                type="button"
                onClick={onSelectSolo}
                className="w-full min-h-[54px] py-3 px-2.5 hover:bg-white/[0.04] transition-colors cursor-pointer group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 rounded-sm"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Icons.User className="w-5 h-5 text-blue-400 group-hover:text-blue-300 transition-colors shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="font-display font-bold text-sm xl:text-base uppercase tracking-wide text-zinc-100 group-hover:text-white leading-tight">
                      {m.soloCases}
                    </span>
                    <span className="text-xs text-zinc-400 leading-snug mt-0.5">
                      {m.soloCardDesc}
                    </span>
                  </div>
                </div>
                <Icons.ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-1 transition-[transform,color] shrink-0" />
              </button>

              <button
                type="button"
                onClick={onSelectLocalDuel}
                className="w-full min-h-[54px] py-3 px-2.5 hover:bg-white/[0.04] transition-colors cursor-pointer group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 rounded-sm"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Icons.Users className="w-5 h-5 text-blue-400 group-hover:text-blue-300 transition-colors shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="font-display font-bold text-sm xl:text-base uppercase tracking-wide text-zinc-100 group-hover:text-white leading-tight">
                      {m.localDuel}
                    </span>
                    <span className="text-xs text-zinc-400 leading-snug mt-0.5">
                      {m.localCardDesc}
                    </span>
                  </div>
                </div>
                <Icons.ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-1 transition-[transform,color] shrink-0" />
              </button>

              <button
                type="button"
                onClick={onOpenTvParty}
                className="w-full min-h-[54px] py-3 px-2.5 hover:bg-white/[0.04] transition-colors cursor-pointer group flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 rounded-sm"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Icons.Tv className="w-5 h-5 text-zinc-400 group-hover:text-zinc-200 transition-colors shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="font-display font-bold text-sm xl:text-base uppercase tracking-wide text-zinc-100 group-hover:text-white leading-tight">
                      {m.tvMode}
                    </span>
                    <span className="text-xs text-zinc-400 leading-snug mt-0.5">
                      {m.tvCardDesc}
                    </span>
                  </div>
                </div>
                <Icons.ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-1 transition-[transform,color] shrink-0" />
              </button>
            </div>
          </div>

          {/* Правая колонка (~55%): визуальная композиция из реальных карточек персонажей */}
          <div
            aria-hidden="true"
            className="col-span-7 relative h-[410px] xl:h-[470px] flex items-center justify-center pointer-events-none select-none"
          >
            {/* Контровое нео-нуар свечение за веером карточек */}
            <div className="absolute left-1/4 top-1/4 w-72 h-72 rounded-full bg-blue-600/15 blur-3xl" />
            <div className="absolute right-1/4 bottom-1/4 w-72 h-72 rounded-full bg-rose-600/15 blur-3xl" />

            <div className="relative w-full max-w-[620px] h-full">
              {HERO_CARDS.map((card) => {
                const char = ALL_CHARACTERS.find((c) => c.id === card.id) ?? { id: card.id, name: "" };
                const portrait = getCharacterPortraitPath(card.id);
                const fullName = getCharacterName(char, lang);
                const isSuspect = card.accent === "suspect";
                const isAlibi = card.accent === "alibi";
                const isDim = card.accent === "dim";

                return (
                  <div
                    key={card.id}
                    className={`absolute ${card.positionClass} ${card.rotateClass} ${card.zClass} rounded-neo-card overflow-hidden bg-background-surface shadow-[0_24px_54px_rgba(0,0,0,0.85)] border ${
                      isSuspect
                        ? "border-rose-500/75 shadow-[0_24px_60px_rgba(0,0,0,0.9),0_0_32px_rgba(225,29,72,0.22)]"
                        : isAlibi
                          ? "border-blue-500/65 shadow-[0_20px_48px_rgba(0,0,0,0.85),0_0_24px_rgba(37,99,235,0.18)]"
                          : "border-white/15"
                    } ${isDim ? "opacity-75 brightness-75" : ""}`}
                  >
                    <img
                      src={portrait}
                      alt=""
                      decoding="async"
                      className={`w-full h-full object-cover object-top ${isAlibi ? "brightness-90 saturate-75" : ""}`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35" />

                    {/* Номер карточки в левом верхнем углу */}
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/65 border border-white/15 font-mono text-[11px] font-bold text-zinc-200 leading-none">
                      {card.num}
                    </span>

                    {/* Иконка прицела на центральной карточке подозреваемого */}
                    {isSuspect && (
                      <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-rose-950/85 border border-rose-500/60 flex items-center justify-center text-rose-400 shadow-[0_0_12px_rgba(225,29,72,0.5)]">
                        <Icons.Target className="w-4 h-4" />
                      </span>
                    )}

                    {/* Аутентичный синий штамп АЛИБИ (строго #2563EB) */}
                    {isAlibi && (
                      <div className="neo-stamp-band-zone bottom-[40px]">
                        <div className="neo-stamp-band neo-stamp-band--alibi">
                          <span className="neo-stamp-band-text">{g.alibi || "АЛИБИ"}</span>
                        </div>
                      </div>
                    )}

                    {/* Плашка имени снизу */}
                    <div className="absolute inset-x-0 bottom-0 px-2.5 py-2 bg-[var(--neo-card-name-plate-bg)] border-t border-white/10">
                      <span className="block font-display font-bold text-xs xl:text-sm uppercase tracking-wide text-zinc-100 leading-tight whitespace-normal">
                        {fullName}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Скрытое дублирование статуса комнат для скринридера */}
      <span className="sr-only">{formatPlural(onlineRoomsCount, roomsPlural, lang)}</span>
    </div>
  );
};
