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
  const { t: { gameplay: g }, lang } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  useEffect(() => {
    if (opponent === "ONLINE") {
      const unsubAction = partyService.subscribe("action", (action: any) => {
        if (action?.type === "ALL_PLAYERS_READY") {
          remoteReadyRef.current = true;
          completeOnce();
        }
      });

      const unsubAllReady = partyService.subscribe("allPlayersReady", () => {
        remoteReadyRef.current = true;
        completeOnce();
      });

      const unsubStatus = partyService.subscribe("roomStatus", (data: any) => {
        const s = typeof data === "string" ? data : data?.status;
        if (s === "PLAYING") {
          remoteReadyRef.current = true;
          completeOnce();
        }
      });

      return () => {
        unsubAction();
        unsubAllReady();
        unsubStatus();
      };
    }
  }, [opponent, onComplete]);

  let role1Name = propRole1Name || getKillerRoleName(mode, lang);
  let role2Name = propRole2Name || getDetectiveRoleName(mode, lang);
  let role1Goal = g.eliminateTheOperativeOrClaim4Victims;
  let role2Goal = g.identifyTheManiacByCheckingAlibis;

  if (mode === "MANIAC_VS_OPERATIVE") {
    role1Goal = g.eliminate4TargetsInOrderOrThe;
    role2Goal = g.identifyTheManiacBeforeTheFourthQualifying;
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
  const remoteReadyRef = useRef(false);
  const isWaitingRemoteRef = useRef(false);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const completeOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setIsWaitingRemote(false);
    onCompleteRef.current();
  };

  useEffect(() => {
    isWaitingRemoteRef.current = isWaitingRemote;
  }, [isWaitingRemote]);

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

  const handleConfirmChoices = () => {
    if (selectedInspectorId) {
      onSelectDetectiveRole(selectedInspectorId);
    }
    partyService.sendAction({ type: "PLAYER_READY", senderId: (partyService as any).myClientId || "local" } as any);
    onReady?.();
    onComplete();
  };

  const handleOnlineReady = () => {
    if (selectedInspectorId) {
      onSelectDetectiveRole(selectedInspectorId);
    }
    partyService.sendAction({ type: "PLAYER_READY", senderId: partyService.myClientId } as any);
    if (onReady) {
      onReady();
    }
    if (remoteReadyRef.current) {
      completeOnce();
    } else {
      isWaitingRemoteRef.current = true;
      setIsWaitingRemote(true);
    }
  };

  const isRedTheme = playerRole === "KILLER";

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

  return (
    <div
      ref={modalRootRef}
      className="fixed inset-0 top-0 left-0 w-full h-[100dvh] overflow-hidden z-50 flex items-center justify-center bg-background-main/95 sm:backdrop-blur-xl p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 select-none modal-backdrop touch-none overscroll-contain"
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
        className={`w-full max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[min(740px,calc(100dvh-2rem))] neo-modal-dossier ${
          isPhaseRed ? "neo-modal-dossier--danger" : ""
        } rounded-neo-panel p-4 sm:p-5 flex flex-col justify-between text-center relative overflow-hidden`}
      >
        <div className="neo-modal-spine" aria-hidden="true" />
        <motion.div
          key={phase}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 flex flex-col justify-between flex-1 min-h-0 w-full"
        >

        {/* Одиночная Директива "Ноль" */}
        {phase === "SECRET_SERVICE_SOLO" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pr-0.5">
              <div className="neo-clearance-tag neo-clearance-tag--threat mb-2.5 shrink-0">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-rose-200">
                  {GAME_MODES_META.SECRET_SERVICE.title[lang]}{g.yourIdentity}
                </span>
              </div>
              <CharacterRevealCard
                character={killer}
                titleLabel={role1Name}
                isRed={true}
                onOpenFullscreen={setFullscreenImage}
              />
              <div className="w-full text-left space-y-1.5 mt-0.5 shrink-0">
                <div className="neo-dossier-folder neo-dossier-folder--threat">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 p-2.5 flex-1">
                    <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">{g.missionObjective}</span>
                    <span className="text-xs font-bold text-zinc-100">{spyGoalDescription}</span>
                  </div>
                </div>
              </div>
              <ActionTilesGrid mode={mode} role="KILLER" />
            </div>
            <div className="relative z-10 pt-2.5 w-full shrink-0 neo-dossier-perforation mt-2.5">
              <button
                disabled={false}
                onClick={opponent === "ONLINE" ? handleOnlineReady : onComplete}
                className="w-full neo-button-danger disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-lg h-12"
              >
                <span>{opponent === "ONLINE" ? g.ready : g.startOperation}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {/* PVP Директива "Ноль": Игрок 1 */}
        {phase === "SPY_P1_PROMPT" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar">
              <div className="my-auto w-full flex flex-col items-center">
              <div
                style={{ "--neo-vf-color": "var(--neo-viewfinder-threat)" } as React.CSSProperties}
                className="relative w-16 h-16 rounded-xl bg-rose-950/35 border border-rose-500/35 flex items-center justify-center mb-4 shrink-0"
              >
                <span className="neo-vf-corner neo-vf-tl" />
                <span className="neo-vf-corner neo-vf-tr" />
                <span className="neo-vf-corner neo-vf-bl" />
                <span className="neo-vf-corner neo-vf-br" />
                <RoleRevealIcons.Lock className="w-6 h-6 text-rose-400" />
              </div>
              <div className="neo-clearance-tag neo-clearance-tag--threat mb-2.5">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-rose-200 uppercase tracking-wider">
                  {GAME_MODES_META.SECRET_SERVICE.title[lang]}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold text-white uppercase tracking-wider mb-2">
                {g.agent1} {role1Name}
              </h2>
              <p className="text-xs font-medium tracking-normal text-zinc-300 max-w-xs leading-relaxed">
                {g.passTheDeviceToTheFirstAgent}
              </p>
              </div>
            </div>
            <div className="relative z-10 pt-3 mt-3 w-full shrink-0 neo-dossier-perforation">
              <button
                onClick={() => setPhase("SPY_P1_REVEAL")}
                className="w-full h-12 min-h-[44px] touch-manipulation neo-button-danger text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{g.showIdentity}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {phase === "SPY_P1_REVEAL" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pr-0.5">
              <div className="neo-clearance-tag neo-clearance-tag--threat mb-2.5 shrink-0">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-rose-200 uppercase tracking-wider">
                  {g.agent1YourIdentity}
                </span>
              </div>
              <CharacterRevealCard
                character={killer}
                titleLabel={role1Name}
                isRed={true}
                onOpenFullscreen={setFullscreenImage}
              />
              <div className="w-full text-left space-y-1.5 mt-0.5 shrink-0">
                <div className="neo-dossier-folder neo-dossier-folder--threat">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 p-2.5 flex-1">
                    <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">{g.missionObjective}</span>
                    <span className="text-xs font-bold text-zinc-100">{spyGoalDescription}</span>
                  </div>
                </div>
              </div>
              <ActionTilesGrid mode={mode} role="KILLER" />
            </div>
            <div className="relative z-10 pt-2.5 w-full shrink-0 neo-dossier-perforation mt-2.5">
              <button
                onClick={() => setPhase("SPY_P2_PROMPT")}
                className="w-full h-12 neo-button-danger text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{g.hideAndPassToAgent2}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {/* PVP Директива "Ноль": Игрок 2 */}
        {phase === "SPY_P2_PROMPT" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar">
              <div className="my-auto w-full flex flex-col items-center">
              <div
                style={{ "--neo-vf-color": "var(--neo-viewfinder-law)" } as React.CSSProperties}
                className="relative w-16 h-16 rounded-xl bg-blue-950/35 border border-blue-500/35 flex items-center justify-center mb-4 shrink-0"
              >
                <span className="neo-vf-corner neo-vf-tl" />
                <span className="neo-vf-corner neo-vf-tr" />
                <span className="neo-vf-corner neo-vf-bl" />
                <span className="neo-vf-corner neo-vf-br" />
                <RoleRevealIcons.Lock className="w-6 h-6 text-blue-400" />
              </div>
              <div className="neo-clearance-tag neo-clearance-tag--law mb-2.5">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-blue-200 uppercase tracking-wider">
                  {GAME_MODES_META.SECRET_SERVICE.title[lang]}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold text-white uppercase tracking-wider mb-2">
                {g.agent2} {role2Name}
              </h2>
              <p className="text-xs font-medium tracking-normal text-zinc-300 max-w-xs leading-relaxed">
                {g.passTheDeviceToTheSecondAgent}
              </p>
              </div>
            </div>
            <div className="relative z-10 pt-3 mt-3 w-full shrink-0 neo-dossier-perforation">
              <button
                onClick={() => setPhase("SPY_P2_REVEAL")}
                className="w-full h-12 min-h-[44px] touch-manipulation neo-button-primary text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{g.showIdentity}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {phase === "SPY_P2_REVEAL" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pr-0.5">
              <div className="neo-clearance-tag neo-clearance-tag--law mb-2.5 shrink-0">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-blue-200 uppercase tracking-wider">
                  {g.agent2YourIdentity}
                </span>
              </div>
              <CharacterRevealCard
                character={detective}
                titleLabel={role2Name}
                isRed={false}
                onOpenFullscreen={setFullscreenImage}
              />
              <div className="w-full text-left space-y-1.5 mt-0.5 shrink-0">
                <div className="neo-dossier-folder neo-dossier-folder--law">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 p-2.5 flex-1">
                    <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">{g.missionObjective}</span>
                    <span className="text-xs font-bold text-zinc-100">{spyGoalDescription}</span>
                  </div>
                </div>
              </div>
              <ActionTilesGrid mode={mode} role="DETECTIVE" />
            </div>
            <div className="relative z-10 pt-2.5 w-full shrink-0 neo-dossier-perforation mt-2.5">
              <button onClick={onComplete} className="w-full h-12 neo-button-primary text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer">
                <span>{g.startSpyDuel}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {/* Режимы MANIAC, THIEF, LINE_UP */}
        {phase === "SOLO_KILLER" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pr-0.5">
              <div className="neo-clearance-tag neo-clearance-tag--threat mb-2.5 shrink-0">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-rose-200 uppercase tracking-wider">
                  {g.yourSecretIdentity}
                </span>
              </div>
              <CharacterRevealCard
                character={killer}
                titleLabel={role1Name}
                isRed={true}
                onOpenFullscreen={setFullscreenImage}
              />
              <div className="w-full text-left space-y-1 mt-0.5 shrink-0">
                <div className="neo-dossier-folder neo-dossier-folder--threat">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 px-2.5 py-2 flex-1">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap mb-0.5">
                      <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider">{g.roleAndObjective}</span>
                      <span className="text-xs font-bold text-rose-400">{role1Name}</span>
                    </div>
                    <span className="text-[11px] text-zinc-300 leading-snug block">{role1Goal}</span>
                  </div>
                </div>
                <div className="neo-dossier-folder neo-dossier-folder--law">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 px-2.5 py-1.5 flex-1 flex items-baseline justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider shrink-0">{g.opponent}</span>
                    <span className="text-xs font-bold text-zinc-100 leading-snug">{getOpponentText(role2Name)}</span>
                  </div>
                </div>
              </div>
              <ActionTilesGrid mode={mode} role="KILLER" />
            </div>
            <div className="relative z-10 pt-2.5 w-full shrink-0 neo-dossier-perforation mt-2.5">
              <button
                data-testid="ready-button"
                disabled={false}
                onClick={opponent === "ONLINE" ? handleOnlineReady : onComplete}
                className="w-full h-12 neo-button-danger disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-lg"
              >
                <span>{opponent === "ONLINE" ? g.ready : g.startOperation}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {phase === "SOLO_DETECTIVE_REVEAL" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pr-0.5">
              <div className="neo-clearance-tag neo-clearance-tag--law mb-2.5 shrink-0">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-blue-200 uppercase tracking-wider">
                  {g.yourSecretIdentity}
                </span>
              </div>
              <CharacterRevealCard
                character={detective}
                titleLabel={role2Name}
                isRed={false}
                onOpenFullscreen={setFullscreenImage}
              />
              <div className="w-full text-left space-y-1 mt-0.5 shrink-0">
                <div className="neo-dossier-folder neo-dossier-folder--law">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 px-2.5 py-2 flex-1">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap mb-0.5">
                      <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider">{g.roleAndObjective}</span>
                      <span className="text-xs font-bold text-blue-400">{role2Name}</span>
                    </div>
                    <span className="text-[11px] text-zinc-300 leading-snug block">{role2Goal}</span>
                  </div>
                </div>
                <div className="neo-dossier-folder neo-dossier-folder--threat">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 px-2.5 py-1.5 flex-1 flex items-baseline justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider shrink-0">{g.opponent}</span>
                    <span className="text-xs font-bold text-zinc-100 leading-snug">{getOpponentText(role1Name)}</span>
                  </div>
                </div>
              </div>
              <ActionTilesGrid mode={mode} role="DETECTIVE" />
            </div>
            <div className="relative z-10 pt-2.5 w-full shrink-0 neo-dossier-perforation mt-2.5">
              <button
                data-testid="ready-button"
                disabled={false}
                onClick={opponent === "ONLINE" ? handleOnlineReady : onComplete}
                className="w-full h-12 neo-button-primary disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-lg"
              >
                <span>{opponent === "ONLINE" ? g.ready : g.startOperation}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {/* PVP Пошаговое раскрытие */}
        {phase === "KILLER_PROMPT" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar">
              <div className="my-auto w-full flex flex-col items-center">
              <div
                style={{ "--neo-vf-color": "var(--neo-viewfinder-threat)" } as React.CSSProperties}
                className="relative w-16 h-16 rounded-xl bg-rose-950/35 border border-rose-500/35 flex items-center justify-center mb-4 shrink-0"
              >
                <span className="neo-vf-corner neo-vf-tl" />
                <span className="neo-vf-corner neo-vf-tr" />
                <span className="neo-vf-corner neo-vf-bl" />
                <span className="neo-vf-corner neo-vf-br" />
                <RoleRevealIcons.Lock className="w-6 h-6 text-rose-400" />
              </div>
              <div className="neo-clearance-tag neo-clearance-tag--threat mb-2.5">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-rose-200 uppercase tracking-wider">
                  {g.sharedDevice}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold text-white uppercase tracking-wider mb-2">
                {g.player1} {role1Name}
              </h2>
              <p className="text-xs font-medium tracking-normal text-zinc-300 max-w-xs leading-relaxed">
                {g.passTheDeviceToPlayer1Make}
              </p>
              </div>
            </div>
            <div className="relative z-10 pt-3 mt-3 w-full shrink-0 neo-dossier-perforation">
              <button
                onClick={() => setPhase("KILLER_REVEAL")}
                className="w-full h-12 min-h-[44px] touch-manipulation neo-button-danger text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{g.viewSecretRole}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {phase === "KILLER_REVEAL" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pr-0.5">
              <div className="neo-clearance-tag neo-clearance-tag--threat mb-2.5 shrink-0">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-rose-200 uppercase tracking-wider">
                  {g.player1SIdentity}
                </span>
              </div>
              <CharacterRevealCard
                character={killer}
                titleLabel={role1Name}
                isRed={true}
                onOpenFullscreen={setFullscreenImage}
              />
              <div className="w-full text-left space-y-1 mt-0.5 shrink-0">
                <div className="neo-dossier-folder neo-dossier-folder--threat">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 px-2.5 py-2 flex-1">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap mb-0.5">
                      <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider">{g.roleAndObjective}</span>
                      <span className="text-xs font-bold text-rose-400">{role1Name}</span>
                    </div>
                    <span className="text-[11px] text-zinc-300 leading-snug block">{role1Goal}</span>
                  </div>
                </div>
              </div>
              <ActionTilesGrid mode={mode} role="KILLER" />
            </div>
            <div className="relative z-10 pt-2.5 w-full shrink-0 neo-dossier-perforation mt-2.5">
              <button
                onClick={() => setPhase("DETECTIVE_PROMPT")}
                className="w-full h-12 neo-button-danger text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{g.hideAndPassToOpponent}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {phase === "DETECTIVE_PROMPT" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar">
              <div className="my-auto w-full flex flex-col items-center">
              <div
                style={{ "--neo-vf-color": "var(--neo-viewfinder-law)" } as React.CSSProperties}
                className="relative w-16 h-16 rounded-xl bg-blue-950/35 border border-blue-500/35 flex items-center justify-center mb-4 shrink-0"
              >
                <span className="neo-vf-corner neo-vf-tl" />
                <span className="neo-vf-corner neo-vf-tr" />
                <span className="neo-vf-corner neo-vf-bl" />
                <span className="neo-vf-corner neo-vf-br" />
                <RoleRevealIcons.Lock className="w-6 h-6 text-blue-400" />
              </div>
              <div className="neo-clearance-tag neo-clearance-tag--law mb-2.5">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-blue-200 uppercase tracking-wider">
                  {g.sharedDevice}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold text-white uppercase tracking-wider mb-2">
                {g.player2} {role2Name}
              </h2>
              <p className="text-xs font-medium tracking-normal text-zinc-300 max-w-xs leading-relaxed">
                {g.passTheDeviceToPlayer2Make}
              </p>
              </div>
            </div>
            <div className="relative z-10 pt-3 mt-3 w-full shrink-0 neo-dossier-perforation">
              <button
                onClick={() => setPhase("DETECTIVE_REVEAL")}
                className="w-full h-12 min-h-[44px] touch-manipulation neo-button-primary text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{g.viewSecretRole}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {phase === "DETECTIVE_REVEAL" && (
          <>
            <div className="relative z-10 flex flex-col items-center justify-start flex-1 w-full min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pr-0.5">
              <div className="neo-clearance-tag neo-clearance-tag--law mb-2.5 shrink-0">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-blue-200 uppercase tracking-wider">
                  {g.player2SIdentity}
                </span>
              </div>
              <CharacterRevealCard
                character={detective}
                titleLabel={role2Name}
                isRed={false}
                onOpenFullscreen={setFullscreenImage}
              />
              <div className="w-full text-left space-y-1 mt-0.5 shrink-0">
                <div className="neo-dossier-folder neo-dossier-folder--law">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 px-2.5 py-2 flex-1">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap mb-0.5">
                      <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider">{g.roleAndObjective}</span>
                      <span className="text-xs font-bold text-blue-400">{role2Name}</span>
                    </div>
                    <span className="text-[11px] text-zinc-300 leading-snug block">{role2Goal}</span>
                  </div>
                </div>
              </div>
              <ActionTilesGrid mode={mode} role="DETECTIVE" />
            </div>
            <div className="relative z-10 pt-2.5 w-full shrink-0 neo-dossier-perforation mt-2.5">
              <button onClick={onComplete} className="w-full h-12 neo-button-primary text-white text-xs font-black uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer">
                <span>{g.startMatch}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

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
