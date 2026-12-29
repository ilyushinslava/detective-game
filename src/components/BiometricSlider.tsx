import { useTranslation } from "../i18n/context";
import { useState, useRef, useEffect } from "react";
import { motion, useReducedMotion, useMotionValue, useTransform, animate } from "framer-motion";
import { triggerHaptic } from "../utils/haptics";
import { DEFAULT_BET } from "../constants/gameRules";

export interface BiometricSliderProps {
  onTrigger: () => void;
  onCancel?: () => void;
  disabled?: boolean;
  text?: string;
  price?: number;
}

export const BiometricSlider = ({
  onTrigger,
  onCancel,
  disabled = false,
  text,
  price = DEFAULT_BET,
}: BiometricSliderProps) => {
  const { t: { gameplay: g } } = useTranslation();
  const [isTriggered, setIsTriggered] = useState(false);
  const [maxDrag, setMaxDrag] = useState(300);
  const trackRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const prevDisabledRef = useRef(disabled);
  const reducedMotion = useReducedMotion();
  const dragged = useRef(false);
  const x = useMotionValue(0);
  // Текст плавно растворяется сразу при начале движения бегунка
  const textOpacity = useTransform(x, [0, 50], [1, 0]);

  useEffect(() => {
    const updateMaxDrag = () => {
      if (trackRef.current && handleRef.current) {
        const trackWidth = trackRef.current.offsetWidth || 0;
        const handleWidth = handleRef.current.offsetWidth || 44;
        setMaxDrag(Math.max(1, trackWidth - handleWidth - 8));
      }
    };
    updateMaxDrag();
    window.addEventListener("resize", updateMaxDrag);
    return () => window.removeEventListener("resize", updateMaxDrag);
  }, []);

  // Сбрасываем слайдер, когда поиск завершился ошибкой / нет доступных игр / отменён
  useEffect(() => {
    const wasDisabled = prevDisabledRef.current;
    prevDisabledRef.current = disabled;
    if (!isTriggered) return;
    if (wasDisabled && !disabled) {
      setIsTriggered(false);
      animate(x, 0, reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 28 });
      return;
    }
    if (!disabled) {
      const resetTimer = setTimeout(() => {
        setIsTriggered(false);
        animate(x, 0, reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 28 });
      }, 450);
      return () => clearTimeout(resetTimer);
    }
  }, [disabled, isTriggered, x, reducedMotion]);

  const handleCancel = () => {
    setIsTriggered(false);
    animate(x, 0, reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 28 });
    onCancel?.();
  };

  const activate = () => {
    if (disabled || isTriggered) return;
    animate(x, maxDrag, reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 35 });
    setIsTriggered(true);
    triggerHaptic("heavy");
    onTrigger();
  };

  const handleDragEnd = () => {
    if (disabled || isTriggered) return;
    if (x.get() >= maxDrag * 0.85) {
      activate();
    } else {
      animate(x, 0, reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 28 });
    }
  };

  const isSearchingState = isTriggered || disabled;

  return (
    <div
      ref={trackRef}
      data-testid="quick-play-slider"
      role={isSearchingState ? undefined : "button"}
      tabIndex={isSearchingState ? undefined : 0}
      onPointerDownCapture={() => { dragged.current = false; }}
      onClick={(event) => {
        if (!isSearchingState && (!dragged.current || event.detail === 0)) activate();
      }}
      onKeyDown={(event) => {
        if (isSearchingState || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        if (!event.repeat) activate();
      }}
      className={`relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2 focus-visible:ring-offset-background-main motion-reduce:transition-none w-full h-12 sm:h-13 lg:h-14 rounded-full border transition-[background-color,border-color,box-shadow] duration-300 sm:backdrop-blur-md flex items-center justify-start p-1 select-none overflow-hidden touch-manipulation ${
        isSearchingState
          ? "bg-rose-600 border-rose-400/80 shadow-[0_0_25px_rgba(225,29,72,0.7)] cursor-default"
          : "bg-gradient-to-r from-rose-700/95 via-rose-800/85 to-rose-950/95 hover:from-rose-600/95 hover:via-rose-700/90 hover:to-rose-900/95 border-rose-400/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_32px_rgba(225,29,72,0.38)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_16px_40px_rgba(225,29,72,0.52)] cursor-pointer"
      }`}
    >
      {/* Слой текста: жесткий отступ слева исключает физическое пересечение с бегунком в стартовой позиции */}
      {!isSearchingState ? (
        <motion.div
          style={{ opacity: textOpacity }}
          className="absolute inset-0 flex items-center justify-start pointer-events-none z-10 font-display font-black text-sm sm:text-base lg:text-lg uppercase tracking-wider text-white select-none pl-[60px] sm:pl-[68px] lg:pl-[74px] pr-20"
        >
          <span className="leading-tight">{text ?? g.quickMatch}</span>
          {price !== undefined && (
            <span className="absolute right-3 sm:right-3.5 text-xs font-mono font-bold text-amber-300 flex items-center gap-1 bg-black/35 px-2.5 py-1 rounded-full border border-amber-400/35 shrink-0 tabular-nums">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5 text-amber-400 fill-amber-400/20 shrink-0">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 6v12M15 9.5a3 3 0 0 0-6 0c0 3 6 2 6 5a3 3 0 0 1-6 0" />
              </svg>
              {price}
            </span>
          )}
        </motion.div>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center z-30 font-black text-xs uppercase tracking-widest text-white select-none gap-2 px-12">
          <svg className="animate-spin motion-reduce:animate-none h-3.5 w-3.5 text-white shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
          <span className="pointer-events-none">{g.findingATable}</span>
          {onCancel && (
            <button
              type="button"
              onClick={handleCancel}
              aria-label={g.cancelSearch}
              className="absolute right-1.5 min-w-[44px] min-h-[44px] px-2 rounded-full bg-black/35 border border-white/25 text-white text-[11px] font-mono font-bold hover:bg-black/50 active:scale-95 transition-transform cursor-pointer touch-manipulation"
            >
              ✕
            </button>
          )}
        </div>
      )}

      {/* Бегунок с отпечатком: строго в стартовой позиции слева (x=0) */}
      <motion.div
        ref={handleRef}
        tabIndex={-1}
        aria-hidden="true"
        drag={isSearchingState ? false : "x"}
        dragConstraints={{ left: 0, right: maxDrag }}
        dragElastic={0.05}
        dragSnapToOrigin={!reducedMotion && !isSearchingState}
        dragMomentum={!reducedMotion}
        style={{ x }}
        onDragStart={() => { dragged.current = true; }}
        onDragEnd={handleDragEnd}
        whileTap={!reducedMotion && !isSearchingState ? { scale: 0.96 } : undefined}
        className={`w-10 h-10 sm:w-11 sm:h-11 lg:w-12 lg:h-12 rounded-full border-2 border-rose-400 bg-background-main flex items-center justify-center text-rose-400 z-20 relative shrink-0 transition-shadow duration-300 ${
          isSearchingState
            ? "shadow-[0_0_20px_rgba(255,255,255,0.9)] text-white border-white cursor-default"
            : "shadow-[0_0_16px_rgba(225,29,72,0.85)] cursor-grab active:cursor-grabbing"
        }`}
      >
        {/* Точный геометрический отпечаток пальца */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-4 h-4 sm:w-5 sm:h-5 pointer-events-none drop-shadow-[0_0_6px_rgba(239,68,68,0.8)]"
        >
          <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
          <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
          <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
          <path d="M2 12a10 10 0 0 1 18-6" />
          <path d="M2 16h.01" />
          <path d="M21.8 16c.2-2 .131-5.354 0-6" />
          <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
          <path d="M8.65 22c.21-.66.45-1.32.57-2" />
          <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
        </svg>
      </motion.div>
    </div>
  );
};
