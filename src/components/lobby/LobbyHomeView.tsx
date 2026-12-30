import React from "react";
import type { UserProfile } from "../../types/profile";
import { LobbyHeader } from "./LobbyHeader";
import { ModeShowcase } from "./ModeShowcase";
import { DesktopLobbyView } from "./DesktopLobbyView";
import lobbyBg from "../../assets/lobby_background.webp";

interface LobbyHomeViewProps {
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

export const LobbyHomeView: React.FC<LobbyHomeViewProps> = ({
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
  t,
}) => {
  return (
    <div className="relative flex-1 flex flex-col bg-background-main w-full max-w-full min-h-0 overflow-hidden">
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden select-none">
        <img
          src={lobbyBg}
          alt=""
          aria-hidden="true"
          decoding="async"
          {...({ fetchpriority: "high" } as Record<string, string>)}
          className="w-full h-full object-cover object-center opacity-50 scale-100 transition-opacity duration-700"
        />
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-blue-600/15 hidden sm:block blur-3xl" />
        <div className="absolute -bottom-24 right-1/4 w-96 h-96 rounded-full bg-rose-600/[0.08] hidden sm:block blur-3xl" />
        <div className="absolute inset-0 bg-gradient-to-t from-background-main via-background-main/50 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-background-main/85 via-transparent to-background-main" />
        <div className="absolute inset-0 bg-[image:var(--neo-lobby-vignette)] opacity-90" />
      </div>

      {/* Десктопная компоновка (lg+) */}
      <DesktopLobbyView
        title={title}
        profile={profile}
        onOpenProfile={onOpenProfile}
        onOpenDevPanel={onOpenDevPanel}
        onOpenSettings={onOpenSettings}
        onOpenLogin={onOpenLogin}
        hasActiveGame={hasActiveGame}
        onResumeGame={onResumeGame}
        isCreating={isCreating}
        onQuickPlay={onQuickPlay}
        onCancelQuickPlay={onCancelQuickPlay}
        onDailyCase={onDailyCase}
        onSelectSolo={onSelectSolo}
        onSelectLocalDuel={onSelectLocalDuel}
        onOpenTvParty={onOpenTvParty}
        onOpenOnline={onOpenOnline}
        onlineRoomsCount={onlineRoomsCount}
        onOpenRules={onOpenRules}
        onOpenTutorial={onOpenTutorial}
        t={t}
      />

      {/* Мобильная и планшетная компоновка (< lg) */}
      <div className="relative z-10 flex-1 flex flex-col lg:hidden pt-[max(0.5rem,env(safe-area-inset-top))] w-full max-w-full min-h-0 overflow-hidden">
        <LobbyHeader
          title={title}
          profile={profile}
          onOpenProfile={onOpenProfile}
          onOpenDevPanel={onOpenDevPanel}
          onOpenSettings={onOpenSettings}
          onOpenLogin={onOpenLogin}
        />

        <ModeShowcase
          onDailyCase={onDailyCase}
          title={title}
          hasActiveGame={hasActiveGame}
          onResumeGame={onResumeGame}
          isCreating={isCreating}
          onQuickPlay={onQuickPlay}
          onCancelQuickPlay={onCancelQuickPlay}
          onSelectSolo={onSelectSolo}
          onSelectLocalDuel={onSelectLocalDuel}
          onOpenTvParty={onOpenTvParty}
          onOpenOnline={onOpenOnline}
          onlineRoomsCount={onlineRoomsCount}
          onOpenRules={onOpenRules}
          onOpenTutorial={onOpenTutorial}
          t={t}
        />
      </div>
    </div>
  );
};
