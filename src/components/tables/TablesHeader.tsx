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
    <header className="w-full shrink-0 bg-background-main/95 border-b border-white/[0.08] flex flex-col z-10">
      {/* Верхний ряд: плоская навигация, переключатель [Столы | Друзья] и вкладки комнат */}
      <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between ${gateway ? "[@media(max-width:739px)]:!flex-col [@media(max-width:739px)]:!items-stretch" : ""} px-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 gap-2.5 ${showDemoButton ? "sm:flex-wrap" : ""}`}>
        <div className={`flex items-center gap-2 sm:gap-3 min-w-0 justify-between sm:justify-start ${gateway ? "[@media(max-width:859px)]:[&_.neo-tab_svg]:hidden [@media(max-width:859px)]:[&_.neo-tab]:px-1.5" : ""} ${showDemoButton ? "sm:shrink-0" : ""}`}>
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            {onBack && (
              <Button
                variant="ghost"
                onClick={onBack}
                aria-label={tb.backToMenu}
                className="min-h-11 min-w-11 px-2 text-zinc-400 hover:text-white hover:bg-white/[0.05] gap-1 text-xs font-bold uppercase tracking-wider shrink-0 transition cursor-pointer rounded-neo-control"
                title={tb.backToMenu}
              >
                <Icons.ChevronLeft className="w-4 h-4" />
                <span className={gateway ? "hidden lg:inline" : "hidden md:inline"}>{tb.menu}</span>
              </Button>
            )}

            {/* Главные вкладки раздела без вложенной коробки */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0 border-l border-white/[0.08] pl-2 sm:pl-4">
              <button
                type="button"
                onClick={() => {
                  if (soundManager?.play) soundManager.play("tapMenu");
                  onNetworkTabChange?.("TABLES");
                }}
                aria-pressed={networkTab === "TABLES"}
                className={`neo-tab min-h-11 py-1.5 px-2.5 sm:px-3 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border-b-2 transition-colors ${
                  networkTab === "TABLES"
                    ? "border-blue-500 text-white"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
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
                className={`neo-tab min-h-11 py-1.5 px-2.5 sm:px-3 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border-b-2 transition-colors ${
                  networkTab === "FRIENDS"
                    ? "border-blue-500 text-white"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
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

        {/* Плоские вкладки Открытые / Приватные с подчёркиванием */}
        {networkTab === "TABLES" && (
          <div className="flex items-center gap-4 self-start sm:self-auto shrink-0 max-w-full">
            <button
              type="button"
              onClick={() => {
                if (soundManager?.play) soundManager.play("tapMenu");
                onTabChange("PUBLIC");
              }}
              aria-pressed={lobbyTab === "PUBLIC"}
              className={`neo-tab min-h-11 min-w-0 py-1.5 px-1 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                lobbyTab === "PUBLIC"
                  ? "border-blue-500 text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Icons.Globe className={`size-3.5 shrink-0 transition-colors ${lobbyTab === "PUBLIC" ? "text-blue-400" : ""}`} />
              <span className="whitespace-normal leading-tight">{tb.publicRooms}</span>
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
              className={`neo-tab min-h-11 min-w-0 py-1.5 px-1 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                lobbyTab === "PRIVATE"
                  ? "border-rose-500 text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Icons.Lock className={`size-3.5 shrink-0 transition-colors ${lobbyTab === "PRIVATE" ? "text-rose-400" : ""}`} />
              <span className="whitespace-normal leading-tight">{tb.privateRooms}</span>
              <Badge pill variant={lobbyTab === "PRIVATE" ? "threat" : "neutral"} className="shrink-0 px-1.5 py-0">
                {privateRoomsCount}
              </Badge>
            </button>
          </div>
        )}
      </div>

      {/* Мобильная версия фильтра: только для вкладки TABLES */}
      {networkTab === "TABLES" && (
        <div className="md:hidden relative w-full px-4 py-2 border-t border-white/[0.06] shrink-0" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => {
              if (soundManager?.play) soundManager.play("tapMenu");
              setIsDropdownOpen((prev) => !prev);
            }}
            aria-expanded={isDropdownOpen}
            aria-haspopup="listbox"
            className="w-full flex items-center justify-between px-3.5 min-h-11 rounded-neo-control text-xs font-sans font-bold uppercase tracking-wider border border-white/10 bg-background-surface/70 text-zinc-200 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75"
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
            <div role="listbox" className="absolute left-4 right-4 top-full mt-1.5 z-50 max-h-[50dvh] overflow-y-auto overscroll-contain custom-scrollbar rounded-neo-panel bg-background-surface border border-white/15 p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.85)] space-y-1 animate-dropdownSlideDown">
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
                        ? "bg-white/12 text-white border border-white/20"
                        : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] border border-transparent"
                    }`}
                  >
                    <span className="whitespace-normal break-words leading-tight">{filter.label}</span>
                    {isSelected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0 ml-2" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Десктопная / планшетная полоса фильтров на тонкой линии */}
      {networkTab === "TABLES" && (
        <div className="hidden md:flex flex-wrap w-full items-center gap-1.5 px-6 py-2 border-t border-white/[0.06] shrink-0">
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
                className={`min-h-10 py-1.5 px-3 text-xs font-sans font-bold uppercase tracking-wider rounded-neo-badge border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75 ${
                  isActive
                    ? "bg-white/10 border-white/20 text-white"
                    : "bg-transparent border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
                }`}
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
