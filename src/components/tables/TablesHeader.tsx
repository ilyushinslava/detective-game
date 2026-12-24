import { GatewayPicker } from "../GatewayPicker";
import { activeGateway, subscribeGateway } from "../../config/gatewaySession";
import React, { useSyncExternalStore, useState, useRef, useEffect } from "react";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";
import { Icons } from "../ui/Icons";
import { useTranslation } from "../../i18n/context";

export type NetworkTab = "TABLES" | "FRIENDS";

interface TablesHeaderProps {
  onBack?: () => void;
  networkTab?: NetworkTab;
  onNetworkTabChange?: (tab: NetworkTab) => void;
  lobbyTab: "PUBLIC" | "PRIVATE";
  onTabChange: (tab: "PUBLIC" | "PRIVATE") => void;
  openRoomsCount: number;
  privateRoomsCount: number;
  roomFilter: string;
  onFilterChange: (filter: string) => void;
  roomFilters: Array<{ id: string; label: string }>;
  soundManager?: any;
  onToggleMockRooms?: () => void;
  useMockRooms?: boolean;
}

export const TablesHeader: React.FC<TablesHeaderProps> = ({
  onBack,
  networkTab = "TABLES",
  onNetworkTabChange,
  lobbyTab,
  onTabChange,
  openRoomsCount,
  privateRoomsCount,
  roomFilter,
  onFilterChange,
  roomFilters,
  soundManager,
  onToggleMockRooms,
  useMockRooms,
}) => {
  const { t } = useTranslation();
  const tb = t.tables;
  const gateway = useSyncExternalStore(subscribeGateway, activeGateway);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentFilter = roomFilters.find((f) => f.id === roomFilter) || roomFilters[0] || { id: "ALL", label: t.menu.filterAll };
  const showDemoButton = import.meta.env.DEV && Boolean(onToggleMockRooms);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsDropdownOpen(false);
      }
    };

    if (isDropdownOpen) {
      document.addEventListener("pointerdown", handleOutsideClick);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDropdownOpen]);

  return (
    <header className="w-full shrink-0 bg-background-main/95 sm:bg-background-main/80 sm:backdrop-blur-xl border-b border-border-subtle flex flex-col z-10">
      {/* Верхний ряд: Навигация, главный переключатель [Столы | Друзья] и под-вкладки */}
      <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between ${gateway ? "[@media(max-width:739px)]:!flex-col [@media(max-width:739px)]:!items-stretch" : ""} px-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 gap-2.5 ${showDemoButton ? "sm:flex-wrap" : ""}`}>
        <div className={`flex items-center gap-2 sm:gap-3 min-w-0 justify-between sm:justify-start ${gateway ? "[@media(max-width:859px)]:[&_.neo-tab_svg]:hidden [@media(max-width:859px)]:[&_.neo-tab]:px-1.5" : ""} ${showDemoButton ? "sm:shrink-0" : ""}`}>
          <div className="flex items-center gap-2 min-w-0">
            {onBack && (
              <Button
                variant="ghost"
                onClick={onBack}
                aria-label={tb.backToMenu}
                className="min-h-11 min-w-11 px-2 bg-white/[0.04] border border-white/10 text-zinc-400 hover:text-white hover:bg-white/[0.08] gap-1 text-[11px] font-bold uppercase tracking-widest shrink-0 transition cursor-pointer rounded-neo-card-compact"
                title={tb.backToMenu}
              >
                <Icons.ChevronLeft className="w-4 h-4" />
                <span className={gateway ? "hidden lg:inline" : "hidden md:inline"}>{tb.menu}</span>
              </Button>
            )}

            {/* Главный сегмент-контрол раздела: [ Столы | Друзья ] (монохромные иконки, 0 эмодзи) */}
            <div className="flex items-center p-1 rounded-neo-control bg-background-surface/85 sm:bg-background-surface/50 border border-white/5 sm:backdrop-blur-md shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (soundManager?.play) soundManager.play("tapMenu");
                  onNetworkTabChange?.("TABLES");
                }}
                aria-pressed={networkTab === "TABLES"}
                className="neo-tab min-h-11 py-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5"
              >
                <Icons.Radar className={`w-3.5 h-3.5 ${networkTab === "TABLES" ? "text-blue-400" : ""}`} />
                <span>{tb.tabTables}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (soundManager?.play) soundManager.play("tapMenu");
                  onNetworkTabChange?.("FRIENDS");
                }}
                aria-pressed={networkTab === "FRIENDS"}
                className="neo-tab min-h-11 py-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5"
              >
                <Icons.Users className={`w-3.5 h-3.5 ${networkTab === "FRIENDS" ? "text-blue-400" : ""}`} />
                <span>{tb.tabFriends}</span>
              </button>
            </div>
          </div>

          <GatewayPicker />
          {showDemoButton && (
            <button
              type="button"
              onClick={onToggleMockRooms}
              aria-pressed={Boolean(useMockRooms)}
              className={`min-h-11 min-w-11 text-[11px] font-mono px-2 py-1 rounded-neo-control border uppercase transition cursor-pointer select-none shrink-0 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75 ${
                useMockRooms
                  ? "bg-blue-500/20 text-blue-300 border-blue-400/40"
                  : "bg-white/5 text-zinc-400 border-white/10 hover:text-white"
              }`}
              title={tb.toggleMockTitle}
            >
              {useMockRooms ? tb.demoCount : tb.demo}
            </button>
          )}
        </div>

        {/* Стеклянный сегмент-контрол вкладок комнат (только для вкладки TABLES) */}
        {networkTab === "TABLES" && (
          <div className="flex items-center gap-1.5 bg-background-surface/80 sm:bg-background-surface/30 p-1.5 rounded-neo-panel border border-white/5 sm:backdrop-blur-sm self-start sm:self-auto shrink-0 max-w-full">
            <button
              type="button"
              onClick={() => {
                if (soundManager?.play) soundManager.play("tapMenu");
                onTabChange("PUBLIC");
              }}
              aria-pressed={lobbyTab === "PUBLIC"}
              className="neo-tab min-h-11 min-w-0 py-1.5 px-2.5 sm:px-3.5 rounded-neo-control text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 sm:gap-2"
            >
              <Icons.Globe className={`size-3.5 shrink-0 transition-colors ${lobbyTab === "PUBLIC" ? "text-blue-400" : ""}`} />
              <span className={`whitespace-normal leading-tight ${lobbyTab === "PUBLIC" ? "text-white drop-shadow-[0_0_8px_rgba(59,130,246,0.4)]" : ""}`}>{tb.publicRooms}</span>
              <Badge pill variant={lobbyTab === "PUBLIC" ? "law" : "neutral"} className="shrink-0 px-1.5 py-0">
                {openRoomsCount}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => {
                if (soundManager?.play) soundManager.play("tapMenu");
                onTabChange("PRIVATE");
              }}
              aria-pressed={lobbyTab === "PRIVATE"}
              className="neo-tab min-h-11 min-w-0 py-1.5 px-2.5 sm:px-3.5 rounded-neo-control text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 sm:gap-2"
            >
              <Icons.Lock className={`size-3.5 shrink-0 transition-colors ${lobbyTab === "PRIVATE" ? "text-blue-400" : ""}`} />
              <span className={`whitespace-normal leading-tight ${lobbyTab === "PRIVATE" ? "text-white drop-shadow-[0_0_8px_rgba(59,130,246,0.4)]" : ""}`}>{tb.privateRooms}</span>
              <Badge pill variant={lobbyTab === "PRIVATE" ? "law" : "neutral"} className="shrink-0 px-1.5 py-0">
                {privateRoomsCount}
              </Badge>
            </button>
          </div>
        )}
      </div>

      {/* Мобильная версия фильтра: только для вкладки TABLES */}
      {networkTab === "TABLES" && (
        <div className="md:hidden relative w-full px-4 py-2 border-t border-white/[0.04] shrink-0" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => {
              if (soundManager?.play) soundManager.play("tapMenu");
              setIsDropdownOpen((prev) => !prev);
            }}
            aria-expanded={isDropdownOpen}
            aria-haspopup="listbox"
            className="w-full flex items-center justify-between px-3.5 min-h-11 rounded-neo-control text-xs font-sans font-bold uppercase tracking-wider neo-control neo-button-primary cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Icons.Filter aria-hidden="true" className="w-4 h-4 shrink-0 text-zinc-400" />
              <span className="text-zinc-400 font-semibold shrink-0">{tb.modePrefix}</span>
              <span className="text-white font-extrabold whitespace-normal break-words leading-tight text-left">{currentFilter.label}</span>
            </div>
            <Icons.ChevronDown aria-hidden="true" className={`w-4 h-4 shrink-0 text-zinc-400 transition-transform duration-300 ease-out ${isDropdownOpen ? "rotate-180 text-white" : ""}`} />
          </button>

          {/* Выпадающий список режимов */}
          {isDropdownOpen && (
            <div role="listbox" className="absolute left-4 right-4 top-full mt-1.5 z-50 max-h-[50dvh] overflow-y-auto overscroll-contain custom-scrollbar rounded-neo-panel bg-zinc-950/95 border border-white/15 p-1.5 sm:backdrop-blur-2xl shadow-[0_12px_36px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.1)] space-y-1 animate-dropdownSlideDown">
              {roomFilters.map((filter) => {
                const isSelected = roomFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      if (soundManager?.play) soundManager.play("tapMenu");
                      onFilterChange(filter.id);
                      setIsDropdownOpen(false);
                    }}
                    className={`w-full min-h-11 flex items-center justify-between px-3.5 py-2.5 rounded-neo-control text-xs font-sans font-bold uppercase tracking-wider transition-colors duration-100 cursor-pointer touch-manipulation text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75 ${
                      isSelected
                        ? "bg-white/15 text-white border border-white/20 shadow-xs"
                        : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] border border-transparent"
                    }`}
                  >
                    <span className="whitespace-normal break-words leading-tight">{filter.label}</span>
                    {isSelected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-400 shadow-[0_0_6px_rgba(59,130,246,0.8)] shrink-0 ml-2" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Десктопная / планшетная версия: только для вкладки TABLES */}
      {networkTab === "TABLES" && (
        <div className="hidden md:flex flex-wrap w-full items-center justify-center gap-2 px-6 py-2 border-t border-white/[0.04] shrink-0">
          {roomFilters.map((filter) => {
            const isActive = roomFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  if (soundManager?.play) soundManager.play("tapMenu");
                  onFilterChange(filter.id);
                }}
                className="neo-tab min-h-11 py-2 px-3.5 text-neo-caption font-sans font-bold uppercase tracking-wider rounded-lg shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75 active:scale-95"
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
