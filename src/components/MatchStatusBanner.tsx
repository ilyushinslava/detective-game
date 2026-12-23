import { useTranslation } from "../i18n/context";
import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { formatRemainingMs } from "../utils/serverEvents";
import { Button } from "./ui/Button";
import { Icons } from "./ui/Icons";

export interface MatchStatusBannerProps {
  /** Сервер поставил таймер хода на паузу. */
  isTurnTimerPaused: boolean;
  /** Оставшееся время хода (мс) на момент паузы/возобновления. */
  turnTimerRemainingMs?: number | null;
  /** Оба игрока оффлайн — матч на паузе. */
  isDualDisconnectPaused: boolean;
  /** Длительность окна ожидания возвращения игроков (мс). */
  dualDisconnectGraceMs?: number | null;
  /** Понятная причина отказа сервера (неблокирующая плашка). */
  rejectMessage?: string | null;
  /** Ручное закрытие плашки отказа. */
  onDismissReject?: () => void;
  /** Опциональная лаконичная метка активной фазы/хода (без секретных имён и #XX). */
  activeTurnLabel?: string | null;
  /** Сторона активного хода для цветового корешка и нейтральной иконки. */
  activeTurnTone?: "law" | "threat";
}

const ClockIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="7" x2="12" y2="12" />
    <line x1="12" y1="12" x2="16" y2="14" />
  </svg>
);

const DisconnectIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <path d="M2 8.5a15 15 0 0 1 20 0" />
    <path d="M5 12a10 10 0 0 1 14 0" />
    <path d="M8.5 15.5a5 5 0 0 1 7 0" />
    <line x1="3" y1="3" x2="21" y2="21" />
  </svg>
);

const CloseIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <line x1="5" y1="5" x2="19" y2="19" />
    <line x1="19" y1="5" x2="5" y2="19" />
  </svg>
);

const LawBadgeIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <line x1="20" y1="20" x2="16.2" y2="16.2" />
  </svg>
);

const ThreatBadgeIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8" />
    <line x1="22" y1="12" x2="18" y2="12" />
    <line x1="6" y1="12" x2="2" y2="12" />
    <line x1="12" y1="6" x2="12" y2="2" />
    <line x1="12" y1="22" x2="12" y2="18" />
  </svg>
);

const bannerPosition = "fixed top-[max(0.75rem,env(safe-area-inset-top))] inset-x-0 z-toast flex justify-center px-3 pointer-events-none select-none";

/**
 * Тактический «ярлык доступа» состояния матча: пауза таймера хода, пауза из-за
 * двойного дисконнекта, краткий отказ действия или лаконичный статус хода.
 * Не выводит портрет, номер #XX или имя секретного персонажа.
 */
export const MatchStatusBanner: React.FC<MatchStatusBannerProps> = ({
  isTurnTimerPaused,
  turnTimerRemainingMs,
  isDualDisconnectPaused,
  dualDisconnectGraceMs,
  rejectMessage,
  onDismissReject,
  activeTurnLabel,
  activeTurnTone = "law",
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const hasReject = Boolean(rejectMessage && rejectMessage.trim().length > 0);
  const hasTurnLabel = Boolean(activeTurnLabel && activeTurnLabel.trim().length > 0);
  const isVisible = hasReject || isTurnTimerPaused || isDualDisconnectPaused || hasTurnLabel;
  const enterEase = [0.22, 1, 0.36, 1] as const;

  if (!isVisible) {
    return <AnimatePresence>{null}</AnimatePresence>;
  }

  // Краткий отказ действия имеет приоритет над паузами: он требует внимания игрока.
  if (hasReject) {
    return (
      <div className={bannerPosition}>
        <AnimatePresence mode="wait">
          <motion.div
            key={`reject-${rejectMessage}`}
            role="status"
            aria-live="polite"
            data-testid="clearance-status-tag"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -12, x: 0 }}
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, x: [0, -6, 6, -4, 3, 0] }
            }
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : {
                    opacity: { duration: 0.18, ease: enterEase },
                    y: { duration: 0.2, ease: enterEase },
                    x: { duration: 0.34, ease: "easeOut" },
                  }
            }
            className="neo-clearance-tag neo-clearance-tag--threat border-rose-500/70 text-rose-100 max-w-[calc(100vw-1.5rem)]"
          >
            <div className="neo-clearance-spine" aria-hidden="true" />
            <div className="relative z-10 flex items-center gap-2.5 px-3.5 py-2 min-w-0">
              <span className="text-rose-400 shrink-0">
                <Icons.AlertCircle className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-sm font-sans font-semibold leading-snug break-words whitespace-normal">
                {rejectMessage}
              </span>
              {onDismissReject && (
                <Button
                  variant="ghost"
                  onClick={onDismissReject}
                  aria-label={g.dismissNotification}
                  className="shrink-0 w-11 min-w-[44px] min-h-[44px] px-0 touch-manipulation pointer-events-auto -mr-1.5"
                >
                  <CloseIcon />
                </Button>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  if (isTurnTimerPaused || isDualDisconnectPaused) {
    const isDual = isDualDisconnectPaused;
    const graceSeconds =
      typeof dualDisconnectGraceMs === "number" && Number.isFinite(dualDisconnectGraceMs)
        ? Math.max(0, Math.ceil(dualDisconnectGraceMs / 1000))
        : null;
    const formattedRemaining =
      turnTimerRemainingMs !== null && turnTimerRemainingMs !== undefined
        ? formatRemainingMs(turnTimerRemainingMs)
        : null;
    const timerText = isDual
      ? graceSeconds !== null
        ? g.serverSeconds(graceSeconds)
        : null
      : formattedRemaining;

    return (
      <div className={bannerPosition}>
        <AnimatePresence mode="wait">
          <motion.div
            key={isDual ? "pause-dual" : "pause-timer"}
            role="status"
            aria-live="polite"
            data-testid="clearance-status-tag"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: enterEase }}
            className={`neo-clearance-tag max-w-[calc(100vw-1.5rem)] ${
              isDual
                ? "neo-clearance-tag--threat border-rose-500/70 text-rose-100"
                : "neo-clearance-tag--law border-blue-500/65 text-blue-100"
            }`}
          >
            <div className="neo-clearance-spine" aria-hidden="true" />
            <div className="relative z-10 flex items-center gap-2.5 px-3.5 py-2 min-w-0">
              <span className={`shrink-0 ${isDual ? "text-rose-400" : "text-blue-400"}`}>
                {isDual ? <DisconnectIcon /> : <ClockIcon />}
              </span>
              <span className="font-display text-sm sm:text-base font-bold uppercase tracking-wider leading-tight break-words whitespace-normal text-white">
                {isDual ? g.matchPausedBothPlayersAreOffline : g.turnTimerPaused}
              </span>
            </div>
            {timerText && (
              <div
                data-testid="clearance-timer-slot"
                className="neo-clearance-timer relative z-10 flex flex-col items-center justify-center px-3 py-1.5 min-w-[76px] shrink-0"
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 leading-none">
                  {isDual ? g.waiting : g.timer}
                </span>
                <span className="text-sm sm:text-base font-bold tabular-nums leading-tight mt-0.5">
                  {timerText}
                </span>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  const isThreat = activeTurnTone === "threat";
  const formattedTurnTimer =
    turnTimerRemainingMs !== null && turnTimerRemainingMs !== undefined
      ? formatRemainingMs(turnTimerRemainingMs)
      : null;

  return (
    <div className={bannerPosition}>
      <AnimatePresence mode="wait">
        <motion.div
          key={`turn-${activeTurnTone}-${activeTurnLabel}`}
          role="status"
          aria-live="polite"
          data-testid="clearance-status-tag"
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
          animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: enterEase }}
          className={`neo-clearance-tag max-w-[calc(100vw-1.5rem)] ${
            isThreat
              ? "neo-clearance-tag--threat border-rose-500/70 text-rose-100"
              : "neo-clearance-tag--law border-blue-500/65 text-blue-100"
          }`}
        >
          <div className="neo-clearance-spine" aria-hidden="true" />
          <div className="relative z-10 flex items-center gap-2.5 px-3.5 py-2 min-w-0">
            <span
              data-testid="clearance-side-icon"
              className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                isThreat
                  ? "bg-rose-950/80 border-rose-500/45 text-rose-300"
                  : "bg-blue-950/80 border-blue-500/45 text-blue-300"
              }`}
            >
              {isThreat ? <ThreatBadgeIcon /> : <LawBadgeIcon />}
            </span>
            <span className="font-display text-sm sm:text-base font-bold uppercase tracking-wider leading-tight break-words whitespace-normal text-white">
              {activeTurnLabel}
            </span>
          </div>
          {formattedTurnTimer && (
            <div
              data-testid="clearance-timer-slot"
              className="neo-clearance-timer relative z-10 flex flex-col items-center justify-center px-3 py-1.5 min-w-[76px] shrink-0"
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 leading-none">
                {g.timer}
              </span>
              <span className="text-sm sm:text-base font-bold tabular-nums leading-tight mt-0.5">
                {formattedTurnTimer}
              </span>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
