import type { RecoveredMatch } from "../types/profile";

export type { RecoveredMatch };

export type MatchDeliveryFormat = "standalone_online" | "standalone_rematch";

export interface MatchResult {
  matchId: string;
  mode: string;
  finishedAt: string;
  durationSeconds: number;
  turnCount?: number;
  reason: string;
  winnerRole: string | null;
  matchPot?: number;
  startedAt?: string;
  format?: MatchDeliveryFormat;
  seats: Array<{
    seatNo: number;
    role: string;
    keyHash: string;
    profileId?: string;
    outcome: "win" | "loss" | "draw" | "annulled";
    isFlawless?: boolean;
    shiftsCount?: number;
  }>;
}

// An adapter must atomically commit the result and queue jobs, preserve the
// first committed outcome, and support reads after its runtime restarts.
// Standalone uses SQLite, Worker uses Durable Object storage and alarms.
export interface MatchResultStore {
  createCredentials(): { key: string; keyHash: string };
  createMatchId(): string;
  finalize(result: MatchResult): void | Promise<void>;
  recover(matchId: string, seatNo: number, key: string):
    RecoveredMatch | null | Promise<RecoveredMatch | null>;
  claim(matchId: string, seatNo: number, key: string, profileId: string):
    MatchSeatClaim | Promise<MatchSeatClaim>;
}

export type MatchSeatClaim = "bound" | "already_bound" | "conflict" | "not_found";
export type MatchIdentity =
  | { status: "verified"; profileId: string; expiresAt: number }
  | { status: "guest" | "invalid" | "unavailable" };
export type VerifyMatchIdentity = (token: string, signal?: AbortSignal) => Promise<MatchIdentity>;
