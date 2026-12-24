import React from "react";
import type { UserProfile } from "../../types/profile";
import { Icons } from "../ui/Icons";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { useAuthSafe } from "../../contexts/AuthContext";
import { useTranslation } from "../../i18n/context";
import { ru } from "../../i18n/ru";
import { localizeGuestCallsign } from "../../utils/guestManager";
import { localizeRank } from "../../utils/matchRewards";

export interface LobbyHeaderProps {
  title?: string;
  profile: UserProfile;
  onOpenProfile: () => void;
  onOpenDevPanel?: () => void;
  onOpenSettings: () => void;
  onOpenLogin?: () => void;
}

export const LobbyHeader: React.FC<LobbyHeaderProps> = ({
  profile,
  onOpenProfile,
  onOpenDevPanel,
  onOpenSettings,
  onOpenLogin,
}) => {
  const { isAnonymous } = useAuthSafe();
  const { t, lang } = useTranslation();
  const h = t?.lobbyHeader ?? ru.lobbyHeader;
  const displayCallsign = localizeGuestCallsign(profile.agentName || profile.nickname, lang);
  const displayRank = localizeRank(profile.rank || h.defaultRank, lang);

  return (
    <header className="flex items-center justify-end shrink-0 py-1.5 xl:py-2.5 px-3 [@media(max-width:359px)]:px-2 sm:px-6 lg:px-10 border-b border-white/[0.06] w-full max-w-full bg-background-surface/95 sm:bg-zinc-950/40 sm:backdrop-blur-md z-30">
      {/* Правая группа: Профиль, баланс, настройки */}
      <div className="flex w-full sm:w-auto max-w-full min-w-0 items-center justify-end gap-1.5 [@media(max-width:359px)]:gap-1 sm:gap-3 ml-auto">
        {/* Profile Button */}
        {(() => {
          const avatarKey = profile.avatarId || profile.avatar || 'c1';
          const validPortraitId = avatarKey && avatarKey.startsWith('c') ? avatarKey : 'c1';
          const portraitUrl = getCharacterPortraitPath(validPortraitId);

          return (
            <button
              type="button"
              onClick={onOpenProfile}
              className="min-h-11 min-w-0 flex-1 sm:flex-initial flex items-center gap-1.5 sm:gap-neo-inline px-2 [@media(max-width:359px)]:px-1.5 py-1 sm:px-3.5 rounded-neo-pill neo-card-interactive transition cursor-pointer touch-manipulation active:scale-95 group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              title={h.profileTitle}
            >
              <div className="w-6 h-6 [@media(min-width:360px)]:w-7 [@media(min-width:360px)]:h-7 rounded-neo-pill bg-zinc-950/80 border border-white/15 flex items-center justify-center text-xs sm:text-sm shrink-0 overflow-hidden">
                {portraitUrl ? (
                  <img src={portraitUrl} alt={h.profileTitle} className="w-full h-full object-cover" />
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-zinc-400">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col leading-tight justify-center">
                <span
                  title={displayCallsign}
                  className="text-xs [@media(max-width:359px)]:text-[11px] font-bold sm:tracking-wider text-zinc-100 uppercase group-hover:text-white transition whitespace-normal break-words leading-tight max-w-full sm:max-w-[168px]"
                >
                  {displayCallsign}
                </span>
                <span className="text-xs [@media(max-width:359px)]:text-[11px] font-mono text-zinc-400 sm:tracking-wider uppercase whitespace-normal break-words leading-tight">
                  {displayRank}
                </span>
              </div>
            </button>
          );
        })()}

        {/* Dev Panel Cash Pill (кликабелен только в DEV-режиме) */}
        <div
          onClick={import.meta.env.DEV ? onOpenDevPanel : undefined}
          className={`h-11 px-2.5 [@media(max-width:359px)]:px-1.5 sm:px-3.5 rounded-neo-pill neo-card flex items-center gap-1.5 [@media(max-width:359px)]:gap-1 shrink-0 ${
            import.meta.env.DEV
              ? "hover:border-amber-500/40 cursor-pointer transition active:scale-95"
              : ""
          }`}
          title={import.meta.env.DEV ? h.openDevPanel : undefined}
        >
          <Icons.Coin aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-zinc-100 font-mono tabular-nums text-xs font-bold leading-none">{profile.cash.toLocaleString()}</span>
        </div>

        {/* Login Pill (if anonymous) */}
        {isAnonymous && onOpenLogin && (
          <button
            type="button"
            onClick={onOpenLogin}
            className="h-11 min-w-11 px-2.5 [@media(max-width:359px)]:px-1.5 sm:px-3.5 rounded-neo-pill neo-btn neo-btn-law text-blue-50 text-xs [@media(max-width:359px)]:text-[11px] font-mono font-bold uppercase whitespace-nowrap transition cursor-pointer touch-manipulation flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            title={h.signIn}
          >
            {h.signIn}
          </button>
        )}

        {/* Settings Cog Button */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={h.settings}
          className="w-11 h-11 min-h-11 min-w-11 rounded-neo-pill neo-card-interactive flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer touch-manipulation active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 shrink-0"
          title={h.settings}
        >
          <Icons.Settings className="w-4 h-4 xl:w-5 xl:h-5" />
        </button>
      </div>
    </header>
  );
};
