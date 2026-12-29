// src/types/game.ts
export type GameModeType =
  | "MANIAC_VS_OPERATIVE"
  | "THIEF_HUNT"
  | "SECRET_SERVICE"
  | "LINE_UP";

export type Role = "KILLER" | "DETECTIVE";
export type OpponentType = "PVP" | "AI" | "ONLINE";

export interface Character {
  id: string;
  name: string;
  isAlive: boolean;
  isExonerated: boolean;
  isRobbed?: boolean;
  hasCoin?: boolean;
  isArrested?: boolean;
  unmaskedSpyIndex?: number;
}

export interface LastShift {
  type: "ROW" | "COL";
  index: number;
  direction: "FORWARD" | "BACKWARD";
}

export type ShiftPayload = LastShift;

export interface InterrogationResult {
  interrogator: Role;
  targetName: string;
  isNear: boolean;
}

export interface SpyPlayer {
  id: string;
  name: string;
  secretId: string;
  trophies: number;
  isAI: boolean;
  departed?: boolean;
}

export interface GameState {
  mode: GameModeType;
  opponent: OpponentType;
  playerRole: Role;
  sessionId?: string;
  roomId?: string;
  boardSize: number;
  board: Character[][];
  currentTurn: Role;
  phase?: string;
  killerSecretId: string;
  detectiveSecretId: string;
  detectiveHand: string[];
  evidenceDeck: string[];
  canCallPatrol?: boolean;
  canEscapeManiac?: boolean;
  victimList: string[];
  killCount: number;
  trophiesKiller?: number;
  trophiesDetective?: number;
  blockedShift?: { type: "ROW" | "COL"; index: number } | null;
  tvFinalNames?: Partial<Record<Role, string>>;
  winner: Role | "DRAW" | null;
  winReason?: "ACCUSATION" | "ACCUSATIONS_EXHAUSTED" | "TIE_BREAK_PENALTIES" | "TIE_BREAK_CANDIDATES" | "TIE_BREAK_DRAW";
  gameResult?: { winner: Role | "DRAW" | null; reason: string };
  gameEndReason?: string;
  log: string[];
  /** Only present on a locally started daily AI match. */
  dailyCaseDate?: string;
  turnCount?: number;
  shiftsCount?: number;
  falseAccusations?: number;
  lostClues?: boolean;
  tvClock?: { remainingMs: number; paused: boolean };
  lastShift: LastShift | null;
  showLastShiftTrail?: boolean;
  lastInterrogation: InterrogationResult | null;
  lastRobbedId?: string | null;
  inspectorChoices?: string[];
  uniformedOfficers?: string[];
  killerHand?: string[];
  spies?: SpyPlayer[];
  /** Номер места получателя после раскрытия всех агентов. */
  mySpyIndex?: number;
  winningSpyIndex?: number;
  activeSpyIndex?: number;
  spyTargetTrophies?: number;
  maxTurns?: number;
  lastSpyInterrogation?: {
    interrogatorName: string;
    targetName: string;
    raisedHandsPlayerNames: string[];
  } | null;
  justCaughtSpyId?: string;
  lastSpyCapture?: { logLength: number; hit: boolean };
  interrogationRadar?: { targetId: string; interrogatorIndex: number } | null;
  isHotseatCoverOpen?: boolean;
  isPrivacyScreenActive?: boolean;
  matchBet?: number;
  matchPot?: number;
  restartRequestedBy?: "HOST" | "GUEST" | null;
  pendingRematchMode?: "SWAP" | "SAME" | "RANDOM";
  disguisedNotification?: { roleName: string; newSecretId: string; targetRole?: Role } | null;
  duelClock?: { remainingMs: number; paused: boolean };
  duelHistory?: Array<{
    id: string;
    askerRole: Role;
    questionId: string;
    questionText: string;
    answer: boolean;
    timestamp: number;
  }>;
  duelPenalties?: Record<Role, number>;
  accusedTargets?: Record<Role, string[]>;
  duelAccusations?: Array<{
    id: string;
    accuserRole: Role;
    targetId: string;
    targetName: string;
    isHit: boolean;
    timestamp: number;
  }>;
  maxAccusations?: number;
  inspectorTargetId?: string | null;
}
export const SPY_COLORS = [
  { name: "Зенит", text: "text-red-400", bg: "bg-red-950", border: "border-red-500", ring: "ring-red-500/80" },
  { name: "Дамаск", text: "text-blue-400", bg: "bg-blue-950", border: "border-blue-500", ring: "ring-blue-500/80" },
  { name: "Филин", text: "text-rose-300", bg: "bg-rose-950", border: "border-rose-400", ring: "ring-rose-400/80" },
  { name: "Вектор", text: "text-stone-300", bg: "bg-stone-800", border: "border-stone-400", ring: "ring-stone-400/80" },
  { name: "Агат", text: "text-zinc-400", bg: "bg-zinc-900", border: "border-zinc-500", ring: "ring-zinc-500/80" },
  { name: "Норд", text: "text-blue-200", bg: "bg-blue-900", border: "border-blue-300", ring: "ring-blue-300/80" },
  { name: "Спектр", text: "text-neutral-100", bg: "bg-neutral-800", border: "border-neutral-200", ring: "ring-neutral-200/80" },
  { name: "Орион", text: "text-rose-400", bg: "bg-rose-950", border: "border-rose-600", ring: "ring-rose-600/80" },
  { name: "Барс", text: "text-blue-300", bg: "bg-blue-950", border: "border-blue-400", ring: "ring-blue-400/80" },
];
