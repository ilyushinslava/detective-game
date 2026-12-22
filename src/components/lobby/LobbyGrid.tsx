import React from "react";
import { ModeCard } from "./ModeCard";
import { Icons } from "../ui/Icons";

export interface LobbyGridProps {
  onSelectSolo: () => void;
  onSelectLocalDuel: () => void;
  onOpenTvParty: () => void;
  onOpenTutorial: () => void;
  onOpenRules?: () => void;
  t: {
    menu: {
      soloCases?: string;
      soloCardDesc?: string;
      soloAction?: string;
      localDuel?: string;
      localCardDesc?: string;
      localAction?: string;
      tvMode?: string;
      tvCardDesc?: string;
      tvAction?: string;
      tutorial?: string;
      tutorialTitle?: string;
      rulebook?: string;
      rulebookTitle?: string;
    };
  };
}

export const LobbyGrid: React.FC<LobbyGridProps> = ({
  onSelectSolo,
  onSelectLocalDuel,
  onOpenTvParty,
  onOpenTutorial,
  onOpenRules,
  t,
}) => {
  return (
    <div className="w-[58%] xl:w-[60%] flex flex-col">
      {/* Аккуратная верхняя строка быстрых ссылок: Обучение и Справочник */}
      <div className="flex items-center gap-2 mb-2 xl:mb-2.5 shrink-0">
        <button
          onClick={onOpenTutorial}
          data-testid="open-tutorial-btn"
          onPointerEnter={() => import("../TutorialScreen")}
          className="min-h-[44px] min-w-[44px] px-3 xl:px-3.5 rounded-neo-control neo-card-interactive text-zinc-200 hover:text-white flex items-center gap-2 text-xs font-sans font-bold tracking-wider uppercase transition-[transform,color] cursor-pointer group active:scale-[0.98]"
          title={t.menu.tutorialTitle || "Интерактивный обучающий курс"}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors shrink-0">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
          <span>{t.menu.tutorial || "Обучение"}</span>
        </button>

        {onOpenRules && (
          <button
            onClick={onOpenRules}
            className="min-h-[44px] min-w-[44px] px-3 xl:px-3.5 rounded-neo-control neo-card-interactive text-zinc-200 hover:text-white flex items-center gap-2 text-xs font-sans font-bold tracking-wider uppercase transition-[transform,color] cursor-pointer group active:scale-[0.98]"
            title={t.menu.rulebookTitle || "Справочник правил"}
          >
            <Icons.Shield className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors shrink-0" />
            <span>{t.menu.rulebook || "Справочник"}</span>
          </button>
        )}
      </div>

      {/* Сетка 3-х локальных режимов: 2 одиночных слота сверху + 1 широкий ТВ-режим снизу */}
      <div className="grid grid-cols-2 gap-2.5 xl:gap-3.5">
        {/* Карточка 1 (1 колонка): Одиночные дела (PVE) */}
        <ModeCard
          variant="pve"
          title={t.menu.soloCases || "Одиночные дела"}
          description={t.menu.soloCardDesc || "Матч против ИИ."}
          actionText={t.menu.soloAction || "НАЧАТЬ РАССЛЕДОВАНИЕ"}
          icon={<Icons.User className="w-5 h-5 xl:w-6 xl:h-6" />}
          onClick={onSelectSolo}
        />

        {/* Карточка 2 (1 колонка): На одном экране (PVP) - в синем стиле PVE */}
        <ModeCard
          variant="pvp"
          title={t.menu.localDuel || "На одном экране"}
          description={t.menu.localCardDesc || "Передавайте устройство друг другу после хода."}
          actionText={t.menu.localAction || "ОТКРЫТЬ ДУЭЛЬ"}
          icon={<Icons.Users className="w-5 h-5 xl:w-6 xl:h-6" />}
          onClick={onSelectLocalDuel}
        />

        {/* Карточка 3 (2 колонки - широкий формат): ТВ Режим (TV PARTY) */}
        <ModeCard
          wide
          variant="tv"
          title={t.menu.tvMode || "ТВ РЕЖИМ"}
          description={t.menu.tvCardDesc || "Поле на телевизоре, пульты на смартфонах."}
          actionText={t.menu.tvAction || "ПОДКЛЮЧИТЬ ТВ ПАРТИЮ"}
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5 xl:w-6 xl:h-6">
              <rect x="2" y="7" width="20" height="15" rx="2" ry="2" />
              <polyline points="17 2 12 7 7 2" />
            </svg>
          }
          onClick={onOpenTvParty}
        />
      </div>
    </div>
  );
};
