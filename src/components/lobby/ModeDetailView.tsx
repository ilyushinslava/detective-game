import React from "react";
import type { GameModeType, OpponentType, Role } from "../../types/game";
import type { GameModeCardData } from "../../constants/gameMeta";
import { Button } from "../ui/Button";
import { Icons } from "../ui/Icons";
import { triggerHaptic } from "../../utils/haptics";
import { soundManager } from "../../utils/audio";
import { useTranslation } from "../../i18n/context";
import { formatPlural } from "../../i18n/plural";
import { ru } from "../../i18n/ru";

export interface ModeDetailViewProps {
  modeData: GameModeCardData;
  modeBanners: Record<GameModeType, string>;
  selectedOpponent: OpponentType;
  setSelectedOpponent: (opp: OpponentType) => void;
  selectedRole: Role;
  setSelectedRole: (role: Role) => void;
  playerCount: number;
  setPlayerCount: (count: number) => void;
  onBack: () => void;
  onOpenBanner: (e: React.MouseEvent<HTMLElement>, url: string, title: string) => void;
  onOpenRules?: () => void;
  onStartOnline: () => void;
  onStartOffline: (effectiveCount: number, targetTrophies: number) => void;
}

const DEFAULT_MODE_ESSENCE: Record<string, string> = {
  MANIAC_VS_OPERATIVE:
    "Оперативник вычисляет и задерживает маньяка на поле 5×5. Маньяк охотится на 4 жертв в радиусе 3×3 и скрывается среди жителей.",
  THIEF_HUNT:
    "Грабитель похищает монеты у соседей в радиусе 3×3 и уходит от погони. Полиция расставляет оцепление и блокирует пути отхода.",
  SECRET_SERVICE:
    "2–6 агентов спецслужб под прикрытием. Собирайте компромат на соперников, сдвигайте поле и не раскрывайте своего резидента.",
  LINE_UP:
    "Классическая дедукция на сетке 5×5: задавайте вопросы по каталогу улик, сужайте круг подозреваемых и назовите цель первым.",
  default:
    "Тактическая дедуктивная партия на поле 5×5: сдвигайте линии, собирайте улики и вычисляйте соперника.",
};

export const ModeDetailView: React.FC<ModeDetailViewProps> = ({
  modeData,
  modeBanners,
  selectedOpponent,
  setSelectedOpponent,
  selectedRole,
  setSelectedRole,
  playerCount,
  setPlayerCount,
  onBack,
  onOpenBanner,
  onOpenRules,
  onStartOnline,
  onStartOffline,
}) => {
  const { t, lang } = useTranslation();
  const md = t?.modeDetail;
  const essenceMap = md?.essence || DEFAULT_MODE_ESSENCE;
  const essence =
    essenceMap[modeData.id as keyof typeof essenceMap] ||
    essenceMap.default ||
    DEFAULT_MODE_ESSENCE.default;
  const bannerPath = modeBanners[modeData.id];
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const modeBannerSrc = bannerPath ? `${base}${bannerPath.startsWith("/") ? bannerPath : "/" + bannerPath}` : null;

  return (
    <div className="flex-1 flex flex-col bg-background-main overflow-hidden relative w-full h-full">
      <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 shrink-0 border-b border-border-subtle z-10 bg-background-main">
        <Button variant="ghost" onClick={onBack} className="h-11 min-h-[44px] px-2 text-zinc-400 hover:text-white gap-1">
          <Icons.ChevronLeft />
          <span className="text-xs font-bold uppercase tracking-wider">{md?.back || "Назад"}</span>
        </Button>

        {onOpenRules && (
          <Button
            variant="ghost"
            onClick={onOpenRules}
            className="h-11 min-h-[44px] px-2.5 text-blue-400 hover:text-blue-300 gap-1.5"
          >
            <Icons.FileText className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wider">{md?.fullRules || "Полные правила"}</span>
          </Button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pb-24 sm:pb-28">
        <div className="px-4 sm:px-6 py-4 w-full max-w-xl mx-auto flex flex-col gap-5">
          {/* Заголовок и лаконичная суть режима */}
          <div className="flex flex-col gap-3">
            {modeBannerSrc && (
              <div
                onClick={(e) => onOpenBanner(e, modeBannerSrc, modeData.title)}
                className="relative w-full h-[104px] sm:h-[124px] rounded-neo-panel overflow-hidden shrink-0 border border-white/10 cursor-pointer group select-none bg-zinc-950"
                title={md?.openImage || "Открыть изображение"}
              >
                <img
                  src={modeBannerSrc}
                  alt={modeData.title}
                  decoding="async"
                  className="absolute inset-0 w-full h-full object-cover object-center opacity-80 group-hover:opacity-95 transition-opacity pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-background-main via-background-main/40 to-transparent pointer-events-none" />
                <div className="absolute bottom-3 left-3.5 right-3.5 z-10 pointer-events-none">
                  <h2 className="font-display text-lg sm:text-xl font-black uppercase tracking-wider text-white leading-tight">
                    {modeData.title}
                  </h2>
                </div>
              </div>
            )}

            {!modeBannerSrc && (
              <h2 className="font-display text-lg sm:text-xl font-black uppercase tracking-wider text-white leading-tight">
                {modeData.title}
              </h2>
            )}

            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed whitespace-normal">
              {essence}
            </p>
          </div>

          {/* Выбор формата партии */}
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
              {md?.matchFormat || "Формат партии"}
            </h3>
            <div className="p-1 rounded-neo-control bg-background-surface border border-white/10 flex gap-1 w-full">
              {(["AI", "PVP", "ONLINE"] as OpponentType[]).map((opp) => {
                const isSelected = selectedOpponent === opp;
                return (
                  <button
                    key={opp}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedOpponent(opp);
                      if (opp === "PVP") setPlayerCount(2);
                    }}
                    className={`flex-1 min-h-[44px] py-2 text-xs font-bold rounded-neo-badge text-center border transition-colors duration-150 cursor-pointer touch-manipulation ${
                      isSelected
                        ? "text-white bg-background-panel border-blue-500/50"
                        : "text-zinc-400 bg-transparent border-transparent hover:text-zinc-200"
                    }`}
                  >
                    {opp === "AI" ? (md?.vsAi || "Против ИИ") : opp === "PVP" ? (md?.local || "Локально") : (md?.online || "Онлайн")}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Выбор роли */}
          {selectedOpponent === "AI" && modeData.id !== "SECRET_SERVICE" && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                {md?.yourRole || "Ваша роль"}
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={selectedRole === "DETECTIVE"}
                  onClick={() => setSelectedRole("DETECTIVE")}
                  className={`min-h-[48px] py-2.5 px-3 rounded-neo-control text-xs font-bold uppercase tracking-wider border transition-colors duration-150 cursor-pointer text-center touch-manipulation whitespace-normal leading-tight ${
                    selectedRole === "DETECTIVE"
                      ? "bg-blue-950/70 border-blue-500/60 text-white"
                      : "bg-background-surface border-white/10 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {modeData.detectiveRoleName}
                </button>
                <button
                  type="button"
                  aria-pressed={selectedRole === "KILLER"}
                  onClick={() => setSelectedRole("KILLER")}
                  className={`min-h-[48px] py-2.5 px-3 rounded-neo-control text-xs font-bold uppercase tracking-wider border transition-colors duration-150 cursor-pointer text-center touch-manipulation whitespace-normal leading-tight ${
                    selectedRole === "KILLER"
                      ? "bg-rose-950/70 border-rose-500/60 text-white"
                      : "bg-background-surface border-white/10 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {modeData.killerRoleName}
                </button>
              </div>
            </div>
          )}

          {/* Количество агентов для Директивы «Ноль» */}
          {modeData.id === "SECRET_SERVICE" && (
            <div className="flex flex-col gap-2 w-full">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  {md?.agentsCount || "Количество агентов"}
                </h3>
                <span className="text-xs font-mono text-zinc-400">
                  {playerCount >= 5 ? "6×6" : "5×5"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {[2, 3, 4, 5, 6].map((num) => {
                  const isPvpDisabled = selectedOpponent === "PVP" && num > 2;
                  const isSelected = playerCount === num && !isPvpDisabled;
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={isPvpDisabled}
                      onClick={() => !isPvpDisabled && setPlayerCount(num)}
                      className={`min-w-[44px] min-h-[44px] flex-1 max-w-[56px] rounded-neo-control border text-xs font-bold transition-colors flex items-center justify-center touch-manipulation ${
                        isSelected
                          ? "bg-blue-950/70 border-blue-500/60 text-white cursor-pointer"
                          : isPvpDisabled
                            ? "bg-zinc-950/40 border-white/5 text-zinc-400 cursor-not-allowed opacity-50"
                            : "bg-background-surface border-white/10 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-zinc-400">
                {selectedOpponent === "AI"
                  ? (md?.aiAgentsDesc || ru.modeDetail.aiAgentsDesc).replace(
                      "{agents}",
                      formatPlural(playerCount - 1, t?.plurals?.aiAgents ?? ru.plurals.aiAgents, lang)
                    )
                  : (md?.localAgentsDesc || ru.modeDetail.localAgentsDesc).replace(
                      "{players}",
                      formatPlural(playerCount, t?.plurals?.players ?? ru.plurals.players, lang)
                    )}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-background-main via-background-main/95 to-transparent pb-[max(1rem,env(safe-area-inset-bottom))] z-20">
        <div className="w-full max-w-xl mx-auto">
          <Button
            variant="danger"
            fullWidth
            onClick={() => {
              triggerHaptic("medium");
              soundManager.play("confirm");
              if (selectedOpponent === "ONLINE") {
                onStartOnline();
              } else {
                const effectiveCount = modeData.id === "SECRET_SERVICE" && selectedOpponent === "PVP" ? 2 : playerCount;
                const targetTrophies = modeData.id === "SECRET_SERVICE" ? (effectiveCount === 3 ? 4 : 3) : 3;
                onStartOffline(effectiveCount, targetTrophies);
              }
            }}
            className="h-12 flex items-center justify-center gap-2 text-xs sm:text-sm font-black tracking-widest uppercase cursor-pointer"
          >
            <span>{md?.startGame || "НАЧАТЬ ИГРУ"}</span>
            <Icons.ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};
