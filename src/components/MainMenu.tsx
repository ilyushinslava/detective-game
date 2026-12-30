import { BugReportContext } from "./BugReportContext";
import { supportsNativeDialog, useModalAccessibility } from "../hooks/useModalAccessibility";
import { LegalModal } from "./legal/LegalModal";
import { useContext, useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import { motion, AnimatePresence, useDragControls } from "framer-motion";
import type { GameModeType, OpponentType, Role } from "../types/game";
import type { UserProfile } from "../types/profile";
import { triggerHaptic } from "../utils/haptics";
import { soundManager } from "../utils/audio";
import { useBannerViewer } from "../contexts/BannerViewerContext";
import { getGameModesList, getGameModeTitle } from "../constants/gameMeta";
import { useTranslation } from "../i18n/context";
import { ru } from "../i18n/ru";
import { useLobbyNetwork } from "../hooks/useLobbyNetwork";
import { safeLocalStorage } from "../utils/storage";
import { Icons } from "./ui/Icons";
import { LiquidBackground } from "./ui/LiquidBackground";
import { NetworkAlert, TablesScreen } from "./TablesScreen";
import { ScreenFallback } from "./ui/ScreenFallback";
const ProfileScreen = lazy(() => import("./ProfileScreen").then((m) => ({ default: m.ProfileScreen })));
import {
  CreateRoomModal,
  LobbyWaitingModal,
  ModesList,
  ModeDetailView,
  LobbyBottomNav,
  TvPartyModal,
  SettingsModal,
  LoginModal,
  LobbyHomeView,
} from "./lobby";

// Асинхронный динамический чанк для тяжелого модуля Академии (TASK-ARCH-001)
const TutorialScreen = lazy(() => import("./TutorialScreen").then((m) => ({ default: m.TutorialScreen })));

const TutorialFullscreenFallback = ({ label }: { label: string }) => (
  <div className="fixed inset-0 z-curtain bg-background-main flex items-center justify-center select-none">
    <div className="flex flex-col items-center gap-3">
      <div className="w-9 h-9 border-2 border-blue-500/20 border-t-blue-400 rounded-full animate-spin" />
      <span className="text-xs font-mono tracking-widest text-zinc-400 uppercase">{label}</span>
    </div>
  </div>
);

function AcademyDialog({
  onExit,
  onFinish,
  ariaLabel,
  loadingLabel,
}: {
  onExit: () => void;
  onFinish: () => void;
  ariaLabel: string;
  loadingLabel: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const nativeDialog = supportsNativeDialog();
  useModalAccessibility({ isOpen: !nativeDialog, dialogRef, onClose: onExit, trapFocus: false });
  useLayoutEffect(() => {
    if (!nativeDialog) return;
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => dialog.close();
  }, [nativeDialog]);

  return (
    <dialog
      ref={dialogRef}
      open={nativeDialog ? undefined : true}
      tabIndex={-1}
      style={nativeDialog ? undefined : { display: "block" }}
      aria-label={ariaLabel}
      className="fixed inset-0 z-modal m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-background-main p-0"
      onCancel={(event) => {
        event.preventDefault();
        onExit();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab" || event.defaultPrevented) return;
        const dialog = event.currentTarget;
        const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
          'button, a[href], input, select, textarea, [tabindex]',
        )).filter((control) =>
          control.tabIndex >= 0 && !control.matches(":disabled") &&
          control.getClientRects().length > 0 && getComputedStyle(control).visibility === "visible"
        );
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = document.activeElement;
        if (!first || active === dialog || active === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
    >
      <Suspense fallback={<TutorialFullscreenFallback label={loadingLabel} />}>
        <TutorialScreen onExit={onExit} onFinish={onFinish} />
      </Suspense>
    </dialog>
  );
}

const MODE_BANNER_IMAGE: Record<GameModeType, string> = {
  MANIAC_VS_OPERATIVE: "/assets/modes/maniac-banner.webp",
  THIEF_HUNT: "/assets/modes/thief-banner.webp",
  SECRET_SERVICE: "/assets/modes/secret-service-banner.webp",
  LINE_UP: "/assets/modes/lineup-banner.webp",
};

const MODE_ICONS: Record<GameModeType, React.ComponentType<{ className?: string }>> = {
  MANIAC_VS_OPERATIVE: Icons.Fingerprint,
  THIEF_HUNT: Icons.ShieldLock,
  SECRET_SERVICE: Icons.RadioRadar,
  LINE_UP: Icons.Search,
};

const MENU_SCREEN_EASE = [0.22, 1, 0.36, 1] as const;

export type ScreenType = "HOME" | "MODES" | "MODE_DETAIL" | "PROFILE" | "TABLES";

export interface MainMenuProps {
  allowRoomResume?: boolean;
  onStartTvParty?: (role?: "TV_DISPLAY" | "CONTROLLER") => void;
  profile: UserProfile;
  onUpdateProfile?: (profile: Partial<UserProfile>) => void;
  activeTab: "LOBBY" | "TABLES" | "TOP";
  onTabChange: (tab: "LOBBY" | "TABLES" | "TOP") => void;
  onDailyCase?: () => void;
  onStartGame: (
    mode: GameModeType,
    opponent: OpponentType,
    playerRole?: Role,
    playersCount?: number,
    targetVictims?: number,
    targetScore?: number,
    bet?: number,
    guestNickname?: string
  ) => void;
  hasActiveGame?: boolean;
  onResumeGame?: () => void;
  onOpenRules?: () => void;
  onOpenDevPanel?: () => void;
  onActivityChange?: (isBusy: boolean) => void;
  onBackTargetChange?: (hasBackTarget: boolean) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  inviteRoomCode?: string | null;
  onInviteRoomConsumed?: () => void;
}

export const MainMenu = ({
  allowRoomResume,
  onStartTvParty,
  profile,
  onUpdateProfile,
  activeTab,
  onTabChange,
  onDailyCase,
  onStartGame,
  hasActiveGame = false,
  onResumeGame,
  onOpenRules,
  onOpenDevPanel,
  onActivityChange,
  onBackTargetChange,
  onRegisterBackHandler,
  inviteRoomCode,
  onInviteRoomConsumed,
}: MainMenuProps) => {
  const { t, lang } = useTranslation();
  const menuText = { ...ru.menu, ...t?.menu };
  const { openBanner } = useBannerViewer();

  const gameModes = useMemo(
    () => getGameModesList(lang).map((mode) => ({ ...mode, icon: MODE_ICONS[mode.id] })),
    [lang]
  );

  const roomFilters = useMemo(
    () => [
      { id: "ALL", label: menuText.filterAll },
      { id: "MANIAC_VS_OPERATIVE", label: getGameModeTitle("MANIAC_VS_OPERATIVE", lang) },
      { id: "THIEF_HUNT", label: getGameModeTitle("THIEF_HUNT", lang) },
      { id: "SECRET_SERVICE", label: getGameModeTitle("SECRET_SERVICE", lang) },
      { id: "LINE_UP", label: getGameModeTitle("LINE_UP", lang) },
    ],
    [lang, menuText.filterAll]
  );

  // Навигационные и UI состояния
  const report = useContext(BugReportContext);
  const [screen, setScreen] = useState<ScreenType>("HOME");
  const [navDirection, setNavDirection] = useState<"forward" | "backward" | "none">("none");
  const [selectedMode, setSelectedMode] = useState<GameModeType>("MANIAC_VS_OPERATIVE");
  const [selectedOpponent, setSelectedOpponent] = useState<OpponentType>("AI");
  const [selectedRole, setSelectedRole] = useState<Role>("DETECTIVE");
  const [playerCount, setPlayerCount] = useState<number>(3);
  const [isTvPartyModalOpen, setIsTvPartyModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [openJoinByCodeOnTables, setOpenJoinByCodeOnTables] = useState(false);

  // Свайп-жесты возврата назад
  const [isEdgeDragging, setIsEdgeDragging] = useState(false);
  const dragControls = useDragControls();
  const screenContainerRef = useRef<HTMLDivElement>(null);

  const handleStartGameWithReset = useCallback<MainMenuProps["onStartGame"]>((...args) => {
    setNavDirection("none");
    setScreen("HOME");
    onStartGame(...args);
  }, [onStartGame]);

  // Сетевой хук лобби (матчмейкинг, создание и поиск комнат)
  const network = useLobbyNetwork({ profile, screen, onStartGame: handleStartGameWithReset, allowRoomResume });
  const waitingRoomMeta = network as typeof network & { isHost?: boolean; isPrivate?: boolean };

  const consumedInviteRoomRef = useRef<string | null>(null);
  useEffect(() => {
    if (!inviteRoomCode || consumedInviteRoomRef.current === inviteRoomCode) return;
    consumedInviteRoomRef.current = inviteRoomCode;
    onInviteRoomConsumed?.();
    network.handleJoinRoom(inviteRoomCode);
  }, [inviteRoomCode, onInviteRoomConsumed]);

  const isMenuBusy = Boolean(
    network.isWaitingForOpponent ||
    network.isCreating ||
    network.isCreateRoomOpen ||
    isTutorialOpen ||
    isTvPartyModalOpen ||
    isSettingsOpen ||
    isLoginModalOpen ||
    isLegalModalOpen
  );

  const hasBackTarget = Boolean(
    screen !== "HOME" ||
    isTutorialOpen ||
    network.isCreateRoomOpen ||
    network.isWaitingForOpponent ||
    isTvPartyModalOpen ||
    isSettingsOpen ||
    isLoginModalOpen ||
    isLegalModalOpen
  );

  useEffect(() => {
    onActivityChange?.(isMenuBusy);
  }, [isMenuBusy, onActivityChange]);

  useEffect(() => {
    onBackTargetChange?.(hasBackTarget);
  }, [hasBackTarget, onBackTargetChange]);

  useEffect(() => {
    return () => {
      onActivityChange?.(false);
      onBackTargetChange?.(false);
    };
  }, [onActivityChange, onBackTargetChange]);

  const navigateTo = (nextScreen: ScreenType) => {
    soundManager.play("tapMenu");
    if (nextScreen !== "HOME") network.cancelQuickPlay();
    setNavDirection("forward");
    setScreen(nextScreen);
  };

  const navigateBack = (prevScreen: ScreenType) => {
    soundManager.play("tapMenu");
    if (prevScreen !== "HOME") network.cancelQuickPlay();
    setNavDirection("backward");
    setScreen(prevScreen);
  };

  // Синхронизация внешнего activeTab с внутренним screen
  useEffect(() => {
    if (activeTab === "LOBBY" && screen !== "HOME" && screen !== "MODES" && screen !== "MODE_DETAIL") {
      setNavDirection("none"); setScreen("HOME");
    } else if (activeTab === "TABLES" && screen !== "TABLES") {
      setNavDirection("none"); setScreen("TABLES");
    } else if (activeTab === "TOP" && screen !== "PROFILE") {
      setNavDirection("none"); setScreen("PROFILE");
    }
  }, [activeTab]);

  // Регистрация шага назад для единого обработчика физической кнопки Back
  const backStateRef = useRef({
    screen,
    isTutorialOpen,
    onTabChange,
    navigateBack,
  });
  backStateRef.current = { screen, isTutorialOpen, onTabChange, navigateBack };

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    onRegisterBackHandler(() => {
      const current = backStateRef.current;
      if (current.isTutorialOpen) {
        setIsTutorialOpen(false);
        return true;
      }
      if (current.screen === "MODE_DETAIL") {
        current.navigateBack("MODES");
        return true;
      }
      if (current.screen === "MODES") {
        current.navigateBack("HOME");
        return true;
      }
      if (current.screen === "TABLES" || current.screen === "PROFILE") {
        current.onTabChange("LOBBY");
        current.navigateBack("HOME");
        return true;
      }
      return false;
    });
    return () => {
      onRegisterBackHandler(null);
    };
  }, [onRegisterBackHandler]);

  // Фоновая предзагрузка Академии
  useEffect(() => {
    const prefetchTimer = setTimeout(() => {
      void import("./TutorialScreen").catch(() => undefined);
    }, 1200);
    return () => clearTimeout(prefetchTimer);
  }, []);

  const activeModeData = gameModes.find((m) => m.id === selectedMode) || gameModes[0];

  const handleFinishTutorial = () => {
    const completed = safeLocalStorage.getItem("crime_city_tutorial");
    if (!completed) {
      safeLocalStorage.setItem("crime_city_tutorial", "true");
      if (onUpdateProfile) {
        (onUpdateProfile as (patch: Partial<UserProfile> & { isTutorialReward?: boolean }) => void)({
          cash: profile.cash + 500,
          isTutorialReward: true,
        });
      }
    }
    setIsTutorialOpen(false);
  };

  // Мягкий бесшовный кроссфейд между экранами (только GPU opacity + scale, без x/y рывков)
  const screenVariants = {
    initial: { opacity: 0, scale: 0.99 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0 },
  };

  const handleEdgePointerDown = (e: React.PointerEvent) => {
    if (e.clientX <= 28 && (screen === "MODES" || screen === "MODE_DETAIL")) {
      setIsEdgeDragging(true);
      dragControls.start(e);
    }
  };

  const handleDragEnd = (_: any, info: any) => {
    const screenWidth = typeof window !== "undefined" ? window.innerWidth : 360;
    if (info.offset.x > screenWidth * 0.25 || info.velocity.x > 300) {
      triggerHaptic("light");
      if (screen === "MODE_DETAIL") navigateBack("MODES");
      else if (screen === "MODES") navigateBack("HOME");
    }
    setIsEdgeDragging(false);
  };

  // Рендеринг контента активного экрана
  const renderScreenContent = () => {
    switch (screen) {
      case "HOME":
        return (
          <LobbyHomeView
            onDailyCase={onDailyCase}
            title={t.menu.title}
            profile={profile}
            onOpenProfile={() => {
              soundManager.play("tapMenu");
              network.cancelQuickPlay();
              setNavDirection("none");
              setScreen("PROFILE");
              onTabChange("TOP");
            }}
            onOpenDevPanel={onOpenDevPanel}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenLogin={() => setIsLoginModalOpen(true)}
            hasActiveGame={hasActiveGame}
            onResumeGame={onResumeGame}
            isCreating={network.isCreating}
            onQuickPlay={network.handleQuickPlay}
            onCancelQuickPlay={network.cancelQuickPlay}
            onSelectSolo={() => { setSelectedOpponent("AI"); navigateTo("MODES"); }}
            onSelectLocalDuel={() => { setSelectedOpponent("PVP"); navigateTo("MODES"); }}
            onOpenTvParty={() => { network.cancelQuickPlay(); setIsTvPartyModalOpen(true); }}
            onOpenOnline={() => { navigateTo("TABLES"); onTabChange("TABLES"); }}
            onCreateRoom={() => {
              soundManager.play("tapMenu");
              network.cancelQuickPlay();
              network.setIsCreateRoomOpen(true);
            }}
            onJoinByCode={() => {
              soundManager.play("tapMenu");
              network.cancelQuickPlay();
              setOpenJoinByCodeOnTables(true);
              navigateTo("TABLES");
              onTabChange("TABLES");
            }}
            onlineRoomsCount={network.filteredRooms.length}
            onOpenRules={onOpenRules}
            onOpenTutorial={() => setIsTutorialOpen(true)}
            t={t}
          />
        );

      case "MODES":
        return (
          <ModesList
            modes={gameModes}
            modeBanners={MODE_BANNER_IMAGE}
            onBack={() => navigateBack("HOME")}
            onSelectMode={(modeId) => { setSelectedMode(modeId); navigateTo("MODE_DETAIL"); }}
          />
        );

      case "MODE_DETAIL":
        return (
          <ModeDetailView
            modeData={activeModeData}
            modeBanners={MODE_BANNER_IMAGE}
            selectedOpponent={selectedOpponent}
            setSelectedOpponent={setSelectedOpponent}
            selectedRole={selectedRole}
            setSelectedRole={setSelectedRole}
            playerCount={playerCount}
            setPlayerCount={setPlayerCount}
            onBack={() => navigateBack("MODES")}
            onOpenBanner={openBanner}
            onOpenRules={onOpenRules}
            onStartOnline={() => {
              network.setCreateRoomMode(selectedMode);
              network.setIsCreateRoomOpen(true);
            }}
            onStartOffline={(effectiveCount, targetTrophies) => {
              handleStartGameWithReset(selectedMode, selectedOpponent, selectedRole, effectiveCount, targetTrophies, 0, 0);
            }}
          />
        );

      case "TABLES":
        return (
          <TablesScreen
            profileId={profile.id}
            roomFilter={network.roomFilter}
            setRoomFilter={network.setRoomFilter}
            filteredRooms={network.filteredRooms}
            joinCode={network.joinCode}
            setJoinCode={network.setJoinCode}
            handleJoinRoom={network.handleJoinRoom}
            setIsCreateRoomOpen={network.setIsCreateRoomOpen}
            ROOM_FILTERS={roomFilters}
            GAME_MODES={gameModes}
            soundManager={soundManager}
            networkError={network.networkError}
            clearNetworkError={network.clearNetworkError}
            roomListStatus={network.roomListStatus}
            onRetryRooms={network.retryRooms}
            useMockRooms={network.useMockRooms}
            toggleMockRooms={network.toggleMockRooms}
            initialOpenJoinByCode={openJoinByCodeOnTables}
            onConsumeOpenJoinByCode={() => setOpenJoinByCodeOnTables(false)}
            onBack={() => { setNavDirection("none"); setScreen("HOME"); onTabChange("LOBBY"); }}
          />
        );

      case "PROFILE":
        return (
          <Suspense fallback={<ScreenFallback label={menuText.loadingProfile} />}>
            <ProfileScreen
              profile={profile}
              onUpdateProfile={onUpdateProfile || (() => {})}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onBack={() => { setNavDirection("none"); setScreen("HOME"); onTabChange("LOBBY"); }}
            />
          </Suspense>
        );

      default:
        return null;
    }
  };

  const isChildScreen = screen === "MODES" || screen === "MODE_DETAIL";

  return (
    <div
      ref={screenContainerRef}
      onPointerDown={handleEdgePointerDown}
      className="main-menu-root flex-1 w-full h-[100dvh] min-h-[100dvh] flex flex-col bg-background-main bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-background-panel/60 via-background-main to-background-main text-zinc-100 select-none overflow-hidden relative max-w-full"
    >
      {/* Фоновый слой: Liquid-анимация на всех подэкранах кроме Главного меню (HOME) */}
      {screen !== "HOME" ? (
        <LiquidBackground />
      ) : (
        <>
          <div aria-hidden="true" className="hidden sm:block absolute -top-32 -left-32 w-80 h-80 rounded-full bg-blue-600/12 blur-3xl pointer-events-none" />
          <div aria-hidden="true" className="hidden sm:block absolute bottom-0 -right-32 w-80 h-80 rounded-full bg-rose-600/[0.07] blur-3xl pointer-events-none" />
        </>
      )}

      <div className="flex-1 w-full h-full relative overflow-hidden flex flex-col min-h-0">
        {screen !== "TABLES" && network.networkError && (
          <div className="relative z-30 shrink-0">
            <NetworkAlert networkError={network.networkError} clearNetworkError={network.clearNetworkError} />
          </div>
        )}
        <div className="flex-1 w-full h-full relative overflow-hidden min-h-0">
        <AnimatePresence initial={false} custom={navDirection}>
          <motion.div
            key={screen}
            custom={navDirection}
            variants={screenVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: import.meta.env.MODE === "test" ? 0 : 0.2, ease: MENU_SCREEN_EASE }}
            drag={isChildScreen && isEdgeDragging ? "x" : false}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ left: 0, right: 300 }}
            dragElastic={{ left: 0, right: 0.2 }}
            onDragEnd={handleDragEnd}
            className="absolute inset-0 w-full h-full flex flex-col min-h-0 overflow-hidden neo-screen-stage"
          >
            {renderScreenContent()}
          </motion.div>
        </AnimatePresence>
        </div>
      </div>

      {screen === "HOME" && (
        <footer className="hidden lg:block main-menu-footer relative z-10 shrink-0 neo-dossier-footer px-3 lg:py-1.5 lg:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <div className="max-w-md lg:max-w-5xl mx-auto w-full min-h-[44px] flex items-center justify-center gap-3">
            <span
              aria-label={menuText.ageRatingAria}
              className="neo-archive-stamp shrink-0 select-none"
            >
              16+
            </span>
            <span aria-hidden="true" className="h-3.5 w-px bg-white/10 shrink-0" />
            <button
              type="button"
              onClick={() => {
                soundManager.play("tapMenu");
                setIsLegalModalOpen(true);
              }}
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-neo-badge text-xs font-medium tracking-wide text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] active:scale-[0.98] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70"
            >
              {menuText.legalInfo}
            </button>
          </div>
        </footer>
      )}

      {screen !== "MODE_DETAIL" && (
        <div className="lg:hidden shrink-0">
          <LobbyBottomNav
            currentScreen={screen}
            onNavigate={(nextScreen, nextTab) => {
              if (nextScreen !== "HOME") network.cancelQuickPlay();
              setIsEdgeDragging(false);
              setNavDirection("none");
              setScreen(nextScreen);
              onTabChange(nextTab);
            }}
            labels={t.nav}
          />
        </div>
      )}

      {network.gatewayWaking && (
        <div role="status" className="fixed top-[calc(env(safe-area-inset-top)+0.75rem)] inset-x-3 mx-auto w-fit max-w-[calc(100%-1.5rem)] z-toast neo-card rounded-neo-control shadow-neo-notice px-4 py-2 text-center text-sm font-semibold text-zinc-100 pointer-events-none">
          {menuText.wakingServer}
        </div>
      )}

      <CreateRoomModal
        isOpen={network.isCreateRoomOpen}
        onClose={() => network.setIsCreateRoomOpen(false)}
        selectedMode={network.createRoomMode}
        onSelectMode={network.setCreateRoomMode}
        isPrivate={network.createRoomIsPrivate}
        onTogglePrivate={network.setCreateRoomIsPrivate}
        onConfirm={network.handleConfirmCreateRoom}
        isCreating={network.isCreating}
      />

      <LobbyWaitingModal
        isOpen={network.isWaitingForOpponent}
        isPrivate={waitingRoomMeta.isPrivate ?? network.createRoomIsPrivate}
        roomCode={network.partyRoomCode || ""}
        morseCode={network.morseCode}
        isHost={waitingRoomMeta.isHost ?? true}
        onCancel={network.handleCancelWaiting}
      />

      {isTutorialOpen && (
        <AcademyDialog
          onExit={() => setIsTutorialOpen(false)}
          onFinish={handleFinishTutorial}
          ariaLabel={menuText.academyAriaLabel}
          loadingLabel={menuText.loadingAcademy}
        />
      )}

      <TvPartyModal
        isOpen={isTvPartyModalOpen}
        onClose={() => setIsTvPartyModalOpen(false)}
        onStartTvParty={onStartTvParty}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        bugReportContext={{ screen, phase: report.phase || "LOBBY", roomId: network.partyRoomCode || report.roomId }}
      />

      <LoginModal isOpen={isLoginModalOpen} onClose={() => setIsLoginModalOpen(false)} />

      {isLegalModalOpen && (
        <LegalModal isOpen={isLegalModalOpen} onClose={() => setIsLegalModalOpen(false)} />
      )}
    </div>
  );
};
