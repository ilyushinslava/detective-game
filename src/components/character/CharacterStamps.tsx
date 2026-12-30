import { useTranslation } from "../../i18n/context";
import React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { SPY_COLORS } from "../../types/game";

import type { CardStampVariant } from "./cardVisuals";

export const ExcludedCharacters = React.createContext<ReadonlySet<string>>(new Set());

export type StampSize = "compact" | "large";

export interface StampOverride {
  key: string;
  variant: CardStampVariant;
  label: React.ReactNode;
  testId?: string;
  zIndexClass?: string;
}

interface CharacterStampsProps {
  isDead: boolean;
  isExonerated: boolean;
  isArrested: boolean;
  characterId: string;
  unmaskedSpyIndex?: number;
  isSecretService: boolean;
  size?: StampSize;
  deadLabel?: string;
  showSpyName?: boolean;
  zoneClassName?: string;
  deadStampTestId?: string;
  overrideStamp?: StampOverride | null;
}

export const CharacterStamps: React.FC<CharacterStampsProps> = ({
  isDead,
  isExonerated,
  isArrested,
  characterId,
  unmaskedSpyIndex,
  isSecretService,
  size = "compact",
  deadLabel,
  showSpyName = false,
  zoneClassName,
  deadStampTestId,
  overrideStamp = null,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const excluded = React.useContext(ExcludedCharacters).has(characterId);
  const spyMeta =
    unmaskedSpyIndex !== undefined
      ? SPY_COLORS[unmaskedSpyIndex % SPY_COLORS.length]
      : null;

  const shouldReduceMotion = useReducedMotion();
  const isLarge = size === "large";
  const resolvedZoneClass = `neo-stamp-band-zone ${
    isLarge ? "neo-stamp-band-zone--large" : ""
  } ${zoneClassName ?? (isLarge ? "bottom-[46px]" : "bottom-[28px]")}`.trim();

  const renderArrestGate = (
    key: string,
    label: React.ReactNode,
    testId = "stamp-band",
    zIndexClass = ""
  ) => (
    <motion.div
      key={key}
      initial={shouldReduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, transition: { duration: 0.18 } }}
      className={`neo-arrest-gate ${shouldReduceMotion ? "" : "neo-arrest-gate--animate"} ${zIndexClass}`.trim()}
    >
      <div className="neo-arrest-bars" aria-hidden="true" />
      <div className="neo-arrest-flash" aria-hidden="true" />
      <div
        data-testid={testId}
        data-stamp-variant="arrested"
        className={`neo-arrest-stamp neo-stamp-band--arrested ${isLarge ? "neo-arrest-stamp--large" : ""}`}
      >
        <span className="neo-stamp-band-text">{label}</span>
      </div>
    </motion.div>
  );

  const renderBand = (
    key: string,
    variant: CardStampVariant,
    label: React.ReactNode,
    subtitle?: string,
    testId = "stamp-band",
    zIndexClass = ""
  ) => {
    if (variant === "arrested") {
      return renderArrestGate(key, label, testId, zIndexClass);
    }

    const variantClass =
      variant === "dead"
        ? "neo-stamp-band--dead -rotate-6"
        : variant === "exposed"
          ? "neo-stamp-band--exposed -rotate-6"
          : "neo-stamp-band--alibi -rotate-6";

    const stampMotion = (() => {
      if (shouldReduceMotion) {
        return {
          initial: false as const,
          animate: { opacity: 1, scale: 1, y: "-50%", rotate: -6 },
          exit: { opacity: 0, transition: { duration: 0 } },
          transition: { duration: 0 },
        };
      }
      if (variant === "dead") {
        return {
          initial: { opacity: 0, scale: 1.16, y: "-50%", rotate: -7.5 },
          animate: { opacity: 1, scale: 1, y: "-50%", rotate: -6 },
          exit: { opacity: 0, scale: 0.96, y: "-50%", rotate: -6 },
          transition: { duration: 0.82, delay: 0.14, ease: [0.22, 1, 0.36, 1] as const },
        };
      }
      if (variant === "exposed") {
        return {
          initial: { opacity: 0, scale: 1.18, y: "-50%", rotate: -7.5 },
          animate: {
            opacity: [0, 1, 1],
            scale: [1.18, 0.985, 1],
            y: "-50%",
            rotate: [-7.5, -5.8, -6],
          },
          exit: { opacity: 0, scale: 0.96, y: "-50%", rotate: -6 },
          transition: {
            duration: 0.84,
            delay: 0.12,
            times: [0, 0.68, 1],
            ease: [0.22, 1, 0.36, 1] as const,
          },
        };
      }
      return {
        initial: { opacity: 0, scale: 0.94, y: "-50%", rotate: -6 },
        animate: { opacity: 1, scale: 1, y: "-50%", rotate: -6 },
        exit: { opacity: 0, scale: 0.96, y: "-50%", rotate: -6 },
        transition: { duration: 0.72, delay: 0.36, ease: [0.22, 1, 0.36, 1] as const },
      };
    })();

    return (
      <motion.div
        key={key}
        initial={{ opacity: 1 }}
        animate={{ opacity: 1 }}
        exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, transition: { duration: 0.18 } }}
        className="pointer-events-none absolute inset-0"
      >
        {!shouldReduceMotion && variant === "alibi" && (
          <div className={`neo-fx-alibi-scan ${zIndexClass ? "z-20" : ""}`.trim()} aria-hidden="true" />
        )}
        {variant === "exposed" && (
          <div className={`neo-fx-exposed-frame ${zIndexClass ? "z-20" : ""}`.trim()} aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        )}
        {variant === "dead" && (
          <>
            <div className={`neo-fx-killed-shadow ${zIndexClass ? "z-20" : ""}`.trim()} aria-hidden="true" />
            {!shouldReduceMotion && (
              <div className={`neo-fx-killed-glint ${zIndexClass ? "z-20" : ""}`.trim()} aria-hidden="true" />
            )}
          </>
        )}
        <div className={`${resolvedZoneClass} ${zIndexClass}`.trim()}>
          <motion.div
            data-testid={testId}
            data-stamp-variant={variant}
            initial={stampMotion.initial}
            animate={stampMotion.animate}
            exit={stampMotion.exit}
            transition={stampMotion.transition}
            className={`neo-stamp-band -left-[9%] -right-[9%] w-[118%] ${variantClass} ${
              isLarge ? "neo-stamp-band--large" : ""
            }`}
          >
            <span className="neo-stamp-band-text">{label}</span>
            {isLarge && subtitle && (
              <span className="neo-stamp-band-sub">{subtitle}</span>
            )}
          </motion.div>
        </div>
      </motion.div>
    );
  };

  const resolvedDeadTestId = deadStampTestId ?? "stamp-band";
  const resolvedDeadLabel = deadLabel ?? g.killed;

  const stampNodes: React.ReactNode[] = [];

  if (overrideStamp) {
    stampNodes.push(
      renderBand(
        overrideStamp.key,
        overrideStamp.variant,
        overrideStamp.label,
        undefined,
        overrideStamp.testId ?? "stamp-band",
        overrideStamp.zIndexClass ?? "z-30"
      )
    );
  } else {
    if (isDead) {
      stampNodes.push(
        spyMeta
          ? renderBand(
              `dead_stamp_${characterId}`,
              "exposed",
              showSpyName ? (
                <>
                  <span
                    className={`hidden sm:inline-block w-2 h-2 rounded-full shrink-0 ${spyMeta.bg || "bg-[#b85d4b]"}`}
                  />
                  <span>
                    {g.exposed}
                    {spyMeta.name && (
                      <span className="hidden sm:inline">: {spyMeta.name.toUpperCase()}</span>
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span
                    className={`w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full shrink-0 ${spyMeta.bg || "bg-[#b85d4b]"}`}
                  />
                  <span>{g.exposed}</span>
                  <span className="sr-only">{spyMeta.name.toUpperCase()}</span>
                </>
              ),
              undefined,
              resolvedDeadTestId
            )
          : isSecretService || unmaskedSpyIndex !== undefined
            ? renderBand(`dead_stamp_${characterId}`, "exposed", g.exposed, undefined, resolvedDeadTestId)
            : isArrested
              ? renderBand(`dead_stamp_${characterId}`, "arrested", g.arrested, undefined, resolvedDeadTestId)
              : renderBand(`dead_stamp_${characterId}`, "dead", resolvedDeadLabel, undefined, resolvedDeadTestId)
      );
    }

    if (excluded && !isDead && !isArrested) {
      stampNodes.push(renderBand(`excluded_${characterId}`, "alibi", g.ruledOut));
    }
    if (!excluded && isExonerated && !isDead && !isArrested) {
      stampNodes.push(renderBand(`alibi_stamp_${characterId}`, "alibi", g.alibi, g.confirmed));
    }
    if (isArrested && !isDead) {
      stampNodes.push(renderBand(`arrest_stamp_${characterId}`, "arrested", g.arrested));
    }
  }

  return <AnimatePresence>{stampNodes}</AnimatePresence>;
};

interface CoinIndicatorProps {
  className?: string;
  iconClassName?: string;
  testId?: string;
}

export const CoinIndicator: React.FC<CoinIndicatorProps> = ({
  className = "",
  iconClassName = "w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] filter",
  testId = "coin-indicator",
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
  <div
    data-testid={testId}
    title={g.goldCoin}
    className={`flex items-center justify-center shrink-0 pointer-events-none ${className}`.trim()}
  >
    <svg
      viewBox="0 0 24 24"
      className={iconClassName}
      fill="none"
    >
      <circle cx="12" cy="12" r="9" fill="var(--neo-coin-fill)" stroke="var(--neo-coin-stroke)" strokeWidth="1.5" />
      <path
        d="M12 7v10M15 9.5a3 3 0 0 0-6 0c0 3 6 2 6 5a3 3 0 0 1-6 0"
        stroke="var(--neo-coin-glyph)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </div>
);
};
