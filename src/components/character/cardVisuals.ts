import {
  characterHasCoin,
  characterStatus,
  isManiacMode,
  isSecretServiceMode,
} from "../../constants/gameMeta";
import type { Character, GameModeType, GameState } from "../../types/game";

export type CardRoleColor = "red" | "blue";
export type CardNeighborRole = "red" | "blue" | "purple" | null;
export type CardStampVariant = "dead" | "alibi" | "arrested" | "exposed";
export type CardVisualStatus = "exposed" | "arrested" | "killed" | "target" | "alibi" | "active";
export type PersonalNoteMark = "NEUTRAL" | "SUSPECT" | "CLEARED";

export interface CardVisualState {
  active: boolean;
  isDead: boolean;
  isArrested: boolean;
  isExonerated: boolean;
  isExposed: boolean;
  isArrestedVisual: boolean;
  isKilledVisual: boolean;
  isTargetVictim: boolean;
  isExoneratedVisual: boolean;
  hasCoin: boolean;
  status: CardVisualStatus;
}

export const CARD_NAME_PLATE_BG_CLASS = "bg-[image:var(--neo-card-name-plate-bg)]";

export const CARD_ERROR_FRAME_CLASS =
  "bg-rose-950/40 border-rose-500 ring-2 ring-rose-500/70 shadow-[0_0_20px_rgba(244,63,94,0.6)] z-30";

export const CARD_STATUS_FRAME_CLASSES: Record<CardVisualStatus, string> = {
  exposed: "bg-zinc-950/95 border-[#b85d4b]/75 shadow-[inset_0_0_16px_rgba(184,93,75,0.28)]",
  arrested:
    "bg-slate-900/80 border-2 border-slate-400 shadow-[inset_0_1px_0_rgba(248,250,252,0.28),0_0_16px_rgba(148,163,184,0.3)] z-20",
  killed: "bg-zinc-950/95 border-rose-800/75 shadow-[inset_0_0_16px_rgba(190,18,60,0.32)]",
  target: "bg-rose-950/40 border-rose-600 shadow-[0_0_15px_rgba(220,38,38,0.4)]",
  alibi:
    "bg-gradient-to-b from-sky-950/45 to-background-surface border-dashed border-sky-500/60 shadow-[0_0_10px_rgba(56,189,248,0.2)]",
  active: "bg-[image:var(--neo-card-fill)] border-[color:var(--neo-card-edge)] shadow-neo-card",
};

export const CARD_ACTIVE_HOVER_EDGE_CLASS = "hover:border-[color:var(--neo-card-edge-hover)]";

export const TV_SUSPENSE_DIMMED_CLASS = "border-white/5 bg-zinc-950 opacity-25 scale-[0.98] z-0";
export const TV_LINE_ACTIVE_CLASS = "border-blue-400 border-t-2 border-t-white z-30 ring-2 ring-blue-400/85";
export const TV_RADAR_CENTER_CLASS = "border-rose-500 ring-1 ring-rose-500/70 z-20";
export const TV_RADAR_AREA_CLASS = "border-blue-400/85 ring-1 ring-blue-400/60 z-10";

export const LOCATOR_DEFAULT_CELL_CLASS =
  "border-white/12 border-t-white/25 bg-background-surface/85 shadow-neo-card hover:border-zinc-400 cursor-pointer active:scale-95";

export function isCharacterTargetVictim(
  characterId: string,
  mode: GameModeType,
  victimList?: string[]
): boolean {
  return Boolean(isManiacMode(mode) && victimList?.[0] === characterId);
}

export function getExcludedCharacterIds(
  gameState?: Pick<GameState, "mode" | "duelAccusations" | "accusedTargets"> | null
): Set<string> {
  if (!gameState || gameState.mode !== "LINE_UP") {
    return new Set<string>();
  }
  const ids =
    gameState.duelAccusations?.filter((entry) => !entry.isHit).map((entry) => entry.targetId) ??
    Object.values(gameState.accusedTargets ?? {}).flat();
  return new Set(ids);
}

export function resolveCardVisualState(
  character: Character,
  mode: GameModeType,
  options?: { isTargetVictim?: boolean }
): CardVisualState {
  const { active, isDead, isArrested, isExonerated } = characterStatus(character);
  const isSecretService = isSecretServiceMode(mode);
  const isExposed = isDead && (isSecretService || character.unmaskedSpyIndex !== undefined);
  const isArrestedVisual = isArrested && !isExposed;
  const isKilledVisual = isDead && !isExposed && !isArrested;
  const isTargetVictim = active && Boolean(options?.isTargetVictim);
  const isExoneratedVisual = active && isExonerated;
  const hasCoin = characterHasCoin(character, mode);

  const status: CardVisualStatus = isExposed
    ? "exposed"
    : isArrestedVisual
      ? "arrested"
      : isKilledVisual
        ? "killed"
        : isTargetVictim
          ? "target"
          : isExoneratedVisual
            ? "alibi"
            : "active";

  return {
    active,
    isDead,
    isArrested,
    isExonerated,
    isExposed,
    isArrestedVisual,
    isKilledVisual,
    isTargetVictim,
    isExoneratedVisual,
    hasCoin,
    status,
  };
}

export function getCardFrameClasses(
  visual: CardVisualState,
  options?: { isError?: boolean; interactive?: boolean }
): string {
  if (options?.isError) return CARD_ERROR_FRAME_CLASS;
  const base = CARD_STATUS_FRAME_CLASSES[visual.status];
  if (options?.interactive && visual.status === "active") {
    return `${base} ${CARD_ACTIVE_HOVER_EDGE_CLASS}`;
  }
  return base;
}

export function getNeighborHighlightRingClass(role: CardRoleColor | null): string | null {
  if (role === "red") return "border-rose-500 ring-2 ring-rose-500/85";
  if (role === "blue") return "border-blue-500 ring-2 ring-blue-500/85";
  return null;
}

export function getNeighborDashedBorderClass(
  neighborRole: CardNeighborRole,
  myRoleColor?: CardRoleColor
): string {
  if (neighborRole === "red") return "border-rose-500/80";
  if (neighborRole === "blue") return "border-blue-500/80";
  return myRoleColor === "red" ? "border-rose-500/80" : "border-blue-500/80";
}

export function getMyCharacterRingClass(myRoleColor?: CardRoleColor): string {
  return myRoleColor === "red" ? "ring-2 ring-rose-500 z-20" : "ring-2 ring-blue-500 z-20";
}

export function getMyCharacterViewfinderBorderClass(myRoleColor?: CardRoleColor): string {
  return myRoleColor === "red" ? "border-rose-500/60" : "border-blue-500/60";
}

export function getMyCharacterViewfinderColorVar(myRoleColor?: CardRoleColor): string {
  return myRoleColor === "red" ? "var(--neo-viewfinder-threat)" : "var(--neo-viewfinder-law)";
}

export function getSelectionHighlightClass(options: {
  active: boolean;
  isSelected?: boolean;
  isHandPreview?: boolean;
  hasNeighborHighlight?: boolean;
}): string {
  if (!options.active) return "";
  if (options.isHandPreview) {
    return "border-white ring-2 ring-white scale-[1.06] shadow-[0_0_24px_rgba(255,255,255,0.45)] z-40";
  }
  if (options.isSelected) {
    return `${options.hasNeighborHighlight ? "" : "border-white "}ring-2 ring-white z-30`;
  }
  return "";
}

export function getTvSuspenseSpotlightClass(
  outcome: "caught" | "exposed" | "alibi" | "killed"
): string {
  if (outcome === "killed") {
    return "border-rose-300 border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-rose-400";
  }
  if (outcome === "caught") {
    return "border-slate-200 border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-slate-300";
  }
  if (outcome === "exposed") {
    return "border-[#b85d4b] border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-[#b85d4b]";
  }
  return "border-sky-300 border-t-2 border-t-white scale-[1.05] z-40 ring-2 ring-sky-400";
}

export function getTvSuspenseBeamBackground(
  outcome: "caught" | "exposed" | "alibi" | "killed"
): string {
  if (outcome === "killed") {
    return "radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(225,29,72,0.24) 48%, transparent 82%)";
  }
  if (outcome === "caught") {
    return "radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(148,163,184,0.24) 48%, transparent 82%)";
  }
  if (outcome === "exposed") {
    return "radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(184,93,75,0.28) 48%, transparent 82%)";
  }
  return "radial-gradient(ellipse 90% 75% at 50% 10%, rgba(255,255,255,0.34) 0%, rgba(56,189,248,0.24) 48%, transparent 82%)";
}

export function getRoleTargetBorderClass(isKiller: boolean): string {
  return isKiller
    ? "border-rose-500 bg-rose-950/40 shadow-[0_0_15px_rgba(225,29,72,0.35)]"
    : "border-blue-500 bg-blue-950/40 shadow-[0_0_15px_rgba(37,99,235,0.35)]";
}

export function getLocatorCenterBorderClass(isThreat: boolean): string {
  return isThreat
    ? "border-rose-500/45 bg-rose-950/20 shadow-[0_0_12px_rgba(225,29,72,0.22)] hover:border-rose-400/70 cursor-pointer active:scale-95"
    : "border-blue-500/45 bg-blue-950/20 shadow-[0_0_12px_rgba(37,99,235,0.22)] hover:border-blue-400/70 cursor-pointer active:scale-95";
}

export function getCardNameTextClass(visual: CardVisualState): string {
  switch (visual.status) {
    case "exposed":
      return "text-[#e6b8ae] line-through";
    case "arrested":
      return "text-slate-100";
    case "killed":
      return "text-rose-300/85 line-through";
    case "target":
      return "text-rose-300";
    case "alibi":
      return "text-sky-200";
    default:
      return "text-zinc-200";
  }
}

export function getCardNumberClass(
  visual: CardVisualState,
  options?: { pill?: boolean }
): string {
  if (options?.pill) {
    switch (visual.status) {
      case "arrested":
        return "bg-background-main/90 text-slate-100 border border-slate-400/45";
      case "exposed":
        return "bg-zinc-950/90 text-[#e6b8ae] border border-[#b85d4b]/45 line-through";
      case "killed":
        return "bg-zinc-950/90 text-zinc-400 line-through";
      case "alibi":
        return "bg-sky-950/90 text-sky-300 border border-sky-500/35";
      default:
        return "bg-black/80 text-zinc-200 border border-white/10";
    }
  }

  switch (visual.status) {
    case "arrested":
      return "px-1 py-[1px] rounded bg-background-main/90 border border-slate-400/45 text-slate-100";
    case "exposed":
      return "text-[#e6b8ae] line-through";
    case "killed":
      return "text-zinc-400 line-through";
    case "alibi":
      return "text-sky-300";
    default:
      return "text-zinc-300";
  }
}

export function getCompactStatusRowClass(
  visual: CardVisualState,
  personalMark: PersonalNoteMark = "NEUTRAL"
): string {
  switch (visual.status) {
    case "exposed":
      return "bg-zinc-950/90 border-[#b85d4b]/75 text-[#e6b8ae]";
    case "arrested":
      return "bg-slate-900/80 border-slate-400 text-slate-100";
    case "killed":
      return "bg-zinc-950/90 border-rose-800/75 text-rose-300/85";
    case "alibi":
      return "bg-sky-950/45 border-dashed border-sky-500/60 text-sky-200";
    case "target":
      return "bg-rose-950/40 border-rose-600 text-rose-200";
    default:
      if (personalMark === "CLEARED") {
        return "bg-blue-600/20 border-blue-600 border-dashed text-blue-100";
      }
      if (personalMark === "SUSPECT") {
        return "bg-rose-950/35 border-rose-500/60 text-rose-200";
      }
      return "bg-zinc-900/90 border-white/15 text-zinc-200 hover:border-white/25";
  }
}

export interface OfficialStatusBadgeMeta {
  variant: CardStampVariant;
  label: string;
  className: string;
}

export function getOfficialStatusBadge(
  visual: CardVisualState,
  labels: { exposed: string; arrested: string; killed: string; alibi: string }
): OfficialStatusBadgeMeta | null {
  switch (visual.status) {
    case "exposed":
      return {
        variant: "exposed",
        label: labels.exposed,
        className:
          "bg-[color:var(--neo-stamp-exposed-bg)] border-[color:var(--neo-stamp-exposed-border)] text-[color:var(--neo-stamp-exposed-text)]",
      };
    case "arrested":
      return {
        variant: "arrested",
        label: labels.arrested,
        className:
          "bg-[color:var(--neo-stamp-arrested-bg)] border-[color:var(--neo-stamp-arrested-border)] text-[color:var(--neo-stamp-arrested-text)]",
      };
    case "killed":
      return {
        variant: "dead",
        label: labels.killed,
        className:
          "bg-[color:var(--neo-stamp-dead-bg)] border-[color:var(--neo-stamp-dead-border)] text-[color:var(--neo-stamp-dead-text)]",
      };
    case "alibi":
      return {
        variant: "alibi",
        label: labels.alibi,
        className:
          "bg-[color:var(--neo-stamp-alibi-bg)] border-[color:var(--neo-stamp-alibi-border)] text-[color:var(--neo-stamp-alibi-text)]",
      };
    default:
      return null;
  }
}
