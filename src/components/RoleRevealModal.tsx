import { DAILY_TARGET } from "../utils/dailyCase";
import { useTranslation } from "../i18n/context";
import { spyGoal, TROPHIES_REQUIRED } from "../constants/gameRules";
import { useState, useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { partyService } from "../utils/partyPeer";
import type {
  Character,
  GameModeType,
  OpponentType,
  Role,
} from "../types/game";
import { GAME_MODES_META, getDetectiveRoleName, getKillerRoleName } from "../constants/gameMeta";
import {
  RoleRevealIcons,
  ActionTilesGrid,
  DetectiveChoiceStep,
  WaitingOpponentOverlay,
  FullscreenCharacterPreview,
  CharacterRevealCard,
} from "./roleReveal";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";

const ROLE_REVEAL_FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface RoleRevealModalProps {
  daily?: boolean;
  onReady?: () => void;
  mode: GameModeType;
  opponent: OpponentType;
  playerRole: Role;
  killer: Character | undefined;
  detective: Character | undefined;
  inspectorChoices: Character[];
  spyTargetTrophies?: number;
  role1Name?: string;
  role2Name?: string;
  isOpponentConnected?: boolean;
  onSelectDetectiveRole: (id: string) => void;
  onComplete: () => void;
  onCancelMatch?: () => void;
}

export const RoleRevealModal = ({
  daily,
  onReady,
  mode,
  opponent,
  playerRole,
  killer,
  detective,
  inspectorChoices,
  spyTargetTrophies = spyGoal(),
  role1Name: propRole1Name,
  role2Name: propRole2Name,
  onSelectDetectiveRole,
  onComplete,
  onCancelMatch,
}: RoleRevealModalProps) => {
  const { t: { gameplay: g, dailyCase }, lang } = useTranslation();
  const shouldReduceMotion = useReducedMotion();

  let role1Name = propRole1Name || getKillerRoleName(mode, lang);
  let role2Name = propRole2Name || getDetectiveRoleName(mode, lang);
  let role1Goal = g.eliminateTheOperativeOrClaim4Victims;
  let role2Goal = g.identifyTheManiacByCheckingAlibis;

  if (mode === "MANIAC_VS_OPERATIVE") {
    role1Goal = g.eliminate4TargetsInOrderOrThe;
    role2Goal = daily ? dailyCase.goal(DAILY_TARGET) : g.identifyTheManiacBeforeTheFourthQualifying;
  } else if (mode === "THIEF_HUNT") {
    role1Goal = g.thiefGoal(TROPHIES_REQUIRED);
    role2Goal = g.deployPatrolsAndArrestTheThief;
  } else if (mode === "LINE_UP") {
    role1Goal = g.askQuestionsToIdentifyYourOpponentAnd;
    role2Goal = g.askQuestionsToIdentifyYourOpponentAnd;
  }

  const isSoloOrOnline = opponent === "AI" || opponent === "ONLINE";

  const [phase, setPhase] = useState<string>(() => {
    if (mode === "SECRET_SERVICE") {
      return isSoloOrOnline ? "SECRET_SERVICE_SOLO" : "SPY_P1_PROMPT";
    }
    if (isSoloOrOnline) {
      return playerRole === "KILLER"
        ? "SOLO_KILLER"
        : "SOLO_DETECTIVE_REVEAL";
    }
    return "KILLER_PROMPT";
  });

  const spyGoalDescription = g.spyGoal(spyTargetTrophies);

  const [selectedInspectorId, setSelectedInspectorId] = useState<string | null>(null);
  const [fullscreenImage, setFullscreenImage] = useState<{ url: string; name: string; id: string } | null>(null);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const modalRootRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (fullscreenImage) {
          e.preventDefault();
          e.stopPropagation();
          setFullscreenImage(null);
          return;
        }
        if (showExitConfirm) {
          return;
        }
        if (onCancelMatch) {
          e.preventDefault();
          e.stopPropagation();
          setShowExitConfirm(true);
        }
        return;
      }

      if (e.key === "Tab" && !fullscreenImage && !showExitConfirm) {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(ROLE_REVEAL_FOCUSABLE_SELECTOR)
        ).filter(
          (el) =>
            !el.hasAttribute("hidden") &&
            el.getAttribute("aria-hidden") !== "true" &&
            el.getAttribute("tabindex") !== "-1"
        );
        if (focusables.length === 0) {
          e.preventDefault();
          dialog.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (!dialog.contains(active) || active === first || active === dialog) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (!dialog.contains(active) || active === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreenImage, showExitConfirm, onCancelMatch]);

  useEffect(() => {
    if (fullscreenImage || showExitConfirm) return;
    const rafId = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (document.activeElement && dialog.contains(document.activeElement)) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(ROLE_REVEAL_FOCUSABLE_SELECTOR)
      ).filter(
        (el) =>
          !el.hasAttribute("hidden") &&
          el.getAttribute("aria-hidden") !== "true" &&
          el.getAttribute("tabindex") !== "-1"
      );
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        dialog.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [phase, fullscreenImage, showExitConfirm]);

  // Фикс сдвига вьюпорта на iOS после закрытия полноэкранного фото персонажа
  useEffect(() => {
    if (fullscreenImage !== null || typeof window === "undefined") return;
    const resetViewportScroll = () => {
      if (import.meta.env.MODE !== "test") {
        window.scrollTo(0, 0);
      }
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      if (modalRootRef.current) {
        modalRootRef.current.scrollTop = 0;
      }
    };
    resetViewportScroll();
    const raf = requestAnimationFrame(resetViewportScroll);
    const timer = setTimeout(resetViewportScroll, 180);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [fullscreenImage]);

  // Онлайн-ожидание и АФК-таймер
  const [isWaitingRemote, setIsWaitingRemote] = useState(false);
  const [afkSecondsLeft, setAfkSecondsLeft] = useState(15);
  const completedRef = useRef(false);
  const isWaitingRemoteRef = useRef(false);

  useEffect(() => {
    if (opponent !== "ONLINE") return;
    const complete = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete();
    };
    const unsubReady = partyService.subscribe("allPlayersReady", complete);
    const unsubStatus = partyService.subscribe("roomStatus", (data: any) => {
      if ((data?.status ?? data) === "PLAYING") complete();
    });
    const unsubRestore = partyService.subscribe("sessionRestored", (data: any) => {
      // Сокет мог закрыться между нажатием и доставкой команды.
      if (isWaitingRemoteRef.current && !completedRef.current &&
          (data.status === "WAITING" || data.status === "READY_TO_START")) {
        partyService.sendAction({ type: "PLAYER_READY" });
      }
    });
    if (partyService.lastSyncedStatus === "PLAYING") complete();
    return () => {
      unsubReady();
      unsubStatus();
      unsubRestore();
    };
  }, [opponent, onComplete]);

  const onCancelMatchRef = useRef(onCancelMatch);
  useEffect(() => {
    onCancelMatchRef.current = onCancelMatch;
  }, [onCancelMatch]);

  useEffect(() => {
    if (!isWaitingRemote || completedRef.current) return;

    if (afkSecondsLeft <= 0) {
      if (!completedRef.current) {
        onCancelMatchRef.current?.();
      }
      return;
    }

    const timer = setInterval(() => {
      setAfkSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [isWaitingRemote, afkSecondsLeft]);

  const handleOnlineReady = () => {
    if (isWaitingRemoteRef.current || completedRef.current) return;
    isWaitingRemoteRef.current = true;
    setIsWaitingRemote(true);
    if (selectedInspectorId) onSelectDetectiveRole(selectedInspectorId);
    partyService.sendAction({ type: "PLAYER_READY" });
    onReady?.();
  };

  const handleConfirmChoices = () => {
    if (opponent === "ONLINE") return handleOnlineReady();
    if (selectedInspectorId) onSelectDetectiveRole(selectedInspectorId);
    onComplete();
  };

  const getOpponentText = (roleName: string) => {
    if (opponent === "ONLINE") return g.onlinePlayerRole(roleName);
    if (opponent === "PVP") return g.secondPlayerRole(roleName);
    return g.aiRole(roleName);
  };

  // ЭКРАН ОЖИДАНИЯ СОПЕРНИКА В ОНЛАЙНЕ
  if (isWaitingRemote) {
    return (
      <WaitingOpponentOverlay
        afkSecondsLeft={afkSecondsLeft}
        onCancelMatch={onCancelMatch}
      />
    );
  }

  const isPhaseRed =
    phase === "SECRET_SERVICE_SOLO" ||
    phase === "SPY_P1_PROMPT" ||
    phase === "SPY_P1_REVEAL" ||
    phase === "SOLO_KILLER" ||
    phase === "KILLER_PROMPT" ||
    phase === "KILLER_REVEAL";

  const isRevealPhase =
    phase === "SECRET_SERVICE_SOLO" ||
    phase === "SPY_P1_REVEAL" ||
    phase === "SPY_P2_REVEAL" ||
    phase === "SOLO_KILLER" ||
    phase === "SOLO_DETECTIVE_REVEAL" ||
    phase === "KILLER_REVEAL" ||
    phase === "DETECTIVE_REVEAL";

  const glowBackground = isPhaseRed
    ? "radial-gradient(circle, rgb(var(--neo-threat) / 0.22) 0%, transparent 70%)"
    : "radial-gradient(circle, rgb(var(--neo-law) / 0.22) 0%, transparent 70%)";

  const renderRoleBrief = (params: {
    character: Character | undefined;
    roleName: string;
    contextLine: string;
    goalText: string;
    actionRole: "KILLER" | "DETECTIVE";
    isRed: boolean;
    ctaLabel: string;
    onCtaClick: () => void;
    ctaTestId?: string;
  }) => (
    <div className="relative z-10 grid grid-cols-1 md:grid-cols-[304px_1fr] lg:grid-cols-[336px_1fr] flex-1 min-h-0 w-full overflow-y-auto md:overflow-hidden overscroll-contain">
      {onCancelMatch && (
        <button
          type="button"
          onClick={() => setShowExitConfirm(true)}
          aria-label={g.leaveMatch}
          className="absolute top-3 right-3 md:top-5 md:right-5 z-20 w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors duration-150 motion-reduce:transition-none cursor-pointer touch-manipulation"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      )}

      {/* Левая колонка: портрет + плашка имени под фото */}
      <div className="flex flex-col items-center md:items-stretch pt-4 px-4 pb-0 md:p-6 md:pr-0 md:min-h-0">
        <CharacterRevealCard
          character={params.character}
          titleLabel={params.roleName}
          isRed={params.isRed}
          onOpenFullscreen={setFullscreenImage}
        />
      </div>

      {/* Правая колонка: роль, цель, вкладки действий и главный CTA */}
      <div className="flex flex-col min-h-0 px-4 pt-3 pb-4 sm:px-5 sm:pb-5 md:p-7 md:pl-8 text-center md:text-left">
        <div className="flex items-center justify-center md:justify-start gap-2 mb-1.5 md:mb-2.5 md:pr-10">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              params.isRed ? "bg-rose-500" : "bg-blue-500"
            }`}
          />
          <span
            className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${
              params.isRed ? "text-rose-300" : "text-blue-300"
            }`}
          >
            {params.contextLine}
          </span>
        </div>

        <h2 className="font-display font-bold text-[28px] sm:text-4xl md:text-[40px] text-white uppercase tracking-wide leading-[1.04] mb-2.5 md:mb-3.5 break-words">
          {params.roleName}
        </h2>

        <p className="text-[13px] sm:text-sm md:text-[15px] text-zinc-200 leading-relaxed pb-3.5 md:pb-5 border-b border-white/[0.08]">
          {params.goalText}
        </p>

        <div className="pt-2.5 md:pt-4 flex-1 flex flex-col min-h-0">
          <ActionTilesGrid mode={mode} role={params.actionRole} />
        </div>

        <div className="pt-2 md:pt-3 mt-auto shrink-0">
          <button
            type="button"
            data-testid={params.ctaTestId}
            onClick={params.onCtaClick}
            className={`w-full h-12 min-h-[48px] ${
              params.isRed ? "neo-button-danger" : "neo-button-primary"
            } disabled:opacity-40 disabled:cursor-not-allowed text-white font-display text-base font-semibold uppercase tracking-[0.08em] rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-lg touch-manipulation`}
          >
            <span>{params.ctaLabel}</span>
            <RoleRevealIcons.ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  const renderPassPrompt = (params: {
    contextLine: string;
    heading: string;
    description: string;
    ctaLabel: string;
    isRed: boolean;
    onCtaClick: () => void;
  }) => (
    <div className="relative z-10 flex flex-col justify-between flex-1 min-h-0 w-full p-5 sm:p-7 text-center">
      <div className="my-auto w-full flex flex-col items-center">
        <div
          className={`w-14 h-14 rounded-xl flex items-center justify-center mb-4 border ${
            params.isRed
              ? "bg-rose-950/35 border-rose-500/35 text-rose-400"
              : "bg-blue-950/35 border-blue-500/35 text-blue-400"
          }`}
        >
          <RoleRevealIcons.Lock className="w-6 h-6" />
        </div>
        <span
          className={`font-mono text-[11px] font-semibold uppercase tracking-wider mb-2 ${
            params.isRed ? "text-rose-300" : "text-blue-300"
          }`}
        >
          {params.contextLine}
        </span>
        <h2 className="text-2xl sm:text-3xl font-display font-bold text-white uppercase tracking-wide mb-2.5">
          {params.heading}
        </h2>
        <p className="text-xs sm:text-sm text-zinc-300 max-w-xs leading-relaxed">
          {params.description}
        </p>
      </div>
      <div className="pt-4 mt-4 border-t border-white/[0.08] w-full shrink-0">
        <button
          type="button"
          onClick={params.onCtaClick}
          className={`w-full h-12 min-h-[48px] touch-manipulation ${
            params.isRed ? "neo-button-danger" : "neo-button-primary"
          } text-white font-display text-base font-semibold uppercase tracking-[0.08em] rounded-xl transition flex items-center justify-center gap-2 cursor-pointer`}
        >
          <span>{params.ctaLabel}</span>
          <RoleRevealIcons.ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      ref={modalRootRef}
      className="fixed inset-0 top-0 left-0 w-full h-[100dvh] overflow-hidden z-50 flex items-center justify-center bg-background-main/95 sm:backdrop-blur-xl p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5 select-none modal-backdrop touch-none overscroll-contain"
      onTouchMove={(e) => e.stopPropagation()}
    >
      <FullscreenCharacterPreview
        character={fullscreenImage}
        onClose={() => setFullscreenImage(null)}
      />

      <Modal
        isOpen={showExitConfirm}
        onClose={() => setShowExitConfirm(false)}
        variant="danger"
        title={g.leaveMatch}
        maxWidth="max-w-sm"
        zIndexClass="z-[60]"
      >
        <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed mb-4">
          {g.thisMatchWillEndAndYouLl}
        </p>
        <div className="grid grid-cols-2 gap-2.5 w-full">
          <Button
            variant="secondary"
            onClick={() => setShowExitConfirm(false)}
            className="min-h-[44px] text-xs font-bold uppercase tracking-wider"
          >
            {g.stay}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setShowExitConfirm(false);
              onCancelMatch?.();
            }}
            className="min-h-[44px] text-xs font-bold uppercase tracking-wider"
          >
            {g.leave}
          </Button>
        </div>
      </Modal>

      <div
        ref={dialogRef}
        tabIndex={-1}
        data-testid="role-reveal-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={g.roleRevealLabel}
        className={`w-full ${
          isRevealPhase
            ? "max-w-[400px] sm:max-w-[440px] md:max-w-[900px] max-h-[calc(100dvh-1.5rem)] md:h-[min(540px,calc(100dvh-2.5rem))]"
            : phase === "DETECTIVE_CHOOSE"
              ? "max-w-lg h-[min(600px,calc(100dvh-1.5rem))] p-4 sm:p-5"
              : "max-w-md min-h-[340px] max-h-[calc(100dvh-1.5rem)]"
        } bg-background-surface border border-white/15 rounded-2xl shadow-[0_32px_72px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col relative overflow-hidden`}
      >
        {/* Мягкое фоновое свечение фракции через токены Neo-Noir */}
        <div
          aria-hidden="true"
          style={{ background: glowBackground }}
          className="pointer-events-none absolute -top-28 -left-16 w-[440px] h-[440px]"
        />

        <motion.div
          key={phase}
          initial={
            shouldReduceMotion ? false : { opacity: 0, y: 10, scale: 0.985 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{
            duration: shouldReduceMotion ? 0 : 0.22,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="relative z-10 flex flex-col flex-1 min-h-0 w-full"
        >
          {/* Одиночная Директива "Ноль" */}
          {phase === "SECRET_SERVICE_SOLO" &&
            renderRoleBrief({
              character: killer,
              roleName: role1Name,
              contextLine: GAME_MODES_META.SECRET_SERVICE.title[lang],
              goalText: spyGoalDescription,
              actionRole: "KILLER",
              isRed: true,
              ctaLabel: opponent === "ONLINE" ? g.ready : g.startOperation,
              onCtaClick: opponent === "ONLINE" ? handleOnlineReady : onComplete,
            })}

          {/* PVP Директива "Ноль": Игрок 1 */}
          {phase === "SPY_P1_PROMPT" &&
            renderPassPrompt({
              contextLine: GAME_MODES_META.SECRET_SERVICE.title[lang],
              heading: `${g.agent1} ${role1Name}`,
              description: g.passTheDeviceToTheFirstAgent,
              ctaLabel: g.showIdentity,
              isRed: true,
              onCtaClick: () => setPhase("SPY_P1_REVEAL"),
            })}

          {phase === "SPY_P1_REVEAL" &&
            renderRoleBrief({
              character: killer,
              roleName: role1Name,
              contextLine: g.agent1,
              goalText: spyGoalDescription,
              actionRole: "KILLER",
              isRed: true,
              ctaLabel: g.hideAndPassToAgent2,
              onCtaClick: () => setPhase("SPY_P2_PROMPT"),
            })}

          {/* PVP Директива "Ноль": Игрок 2 */}
          {phase === "SPY_P2_PROMPT" &&
            renderPassPrompt({
              contextLine: GAME_MODES_META.SECRET_SERVICE.title[lang],
              heading: `${g.agent2} ${role2Name}`,
              description: g.passTheDeviceToTheSecondAgent,
              ctaLabel: g.showIdentity,
              isRed: false,
              onCtaClick: () => setPhase("SPY_P2_REVEAL"),
            })}

          {phase === "SPY_P2_REVEAL" &&
            renderRoleBrief({
              character: detective,
              roleName: role2Name,
              contextLine: g.agent2,
              goalText: spyGoalDescription,
              actionRole: "DETECTIVE",
              isRed: false,
              ctaLabel: g.startSpyDuel,
              onCtaClick: onComplete,
            })}

          {/* Режимы MANIAC, THIEF, LINE_UP */}
          {phase === "SOLO_KILLER" &&
            renderRoleBrief({
              character: killer,
              roleName: role1Name,
              contextLine: getOpponentText(role2Name),
              goalText: role1Goal,
              actionRole: "KILLER",
              isRed: true,
              ctaLabel: opponent === "ONLINE" ? g.ready : g.startOperation,
              onCtaClick: opponent === "ONLINE" ? handleOnlineReady : onComplete,
              ctaTestId: "ready-button",
            })}

          {phase === "SOLO_DETECTIVE_REVEAL" &&
            renderRoleBrief({
              character: detective,
              roleName: role2Name,
              contextLine: getOpponentText(role1Name),
              goalText: role2Goal,
              actionRole: "DETECTIVE",
              isRed: false,
              ctaLabel: opponent === "ONLINE" ? g.ready : g.startOperation,
              onCtaClick: opponent === "ONLINE" ? handleOnlineReady : onComplete,
              ctaTestId: "ready-button",
            })}

          {/* PVP Пошаговое раскрытие */}
          {phase === "KILLER_PROMPT" &&
            renderPassPrompt({
              contextLine: g.sharedDevice,
              heading: `${g.player1} ${role1Name}`,
              description: g.passTheDeviceToPlayer1Make,
              ctaLabel: g.viewSecretRole,
              isRed: true,
              onCtaClick: () => setPhase("KILLER_REVEAL"),
            })}

          {phase === "KILLER_REVEAL" &&
            renderRoleBrief({
              character: killer,
              roleName: role1Name,
              contextLine: g.player1,
              goalText: role1Goal,
              actionRole: "KILLER",
              isRed: true,
              ctaLabel: g.hideAndPassToOpponent,
              onCtaClick: () => setPhase("DETECTIVE_PROMPT"),
            })}

          {phase === "DETECTIVE_PROMPT" &&
            renderPassPrompt({
              contextLine: g.sharedDevice,
              heading: `${g.player2} ${role2Name}`,
              description: g.passTheDeviceToPlayer2Make,
              ctaLabel: g.viewSecretRole,
              isRed: false,
              onCtaClick: () => setPhase("DETECTIVE_REVEAL"),
            })}

          {phase === "DETECTIVE_REVEAL" &&
            renderRoleBrief({
              character: detective,
              roleName: role2Name,
              contextLine: g.player2,
              goalText: role2Goal,
              actionRole: "DETECTIVE",
              isRed: false,
              ctaLabel: g.startMatch,
              onCtaClick: onComplete,
            })}

          {phase === "DETECTIVE_CHOOSE" && (
            <DetectiveChoiceStep
              inspectorChoices={inspectorChoices}
              selectedInspectorId={selectedInspectorId}
              onSelectInspectorId={setSelectedInspectorId}
              onConfirmChoices={handleConfirmChoices}
            />
          )}
        </motion.div>
      </div>
    </div>
  );
};
