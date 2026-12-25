import type { Language } from "../i18n/types";
import type { MatchHistoryEntry, RecoveredMatch, UserProfile } from "../types/profile";
import { evaluateAchievements, type MatchOutcomeContext } from "../utils/achievementEngine";
import { applyRecoveredRewards, mergeMatchHistory, recoveredHistoryEntry } from "../utils/matchRecovery";
import { getLocalMatchRank } from "../utils/matchRewards";

interface LocalMatchReward extends MatchOutcomeContext {
  matchId: string;
  winnerRole: string;
  isDraw: boolean;
  mmrDelta: number;
  cashAwarded: number;
  createdAt: string;
  language: Language;
}

export function applyLocalMatchReward(prev: UserProfile, reward: LocalMatchReward) {
  const { matchId, mode, role, winnerRole, isWin, isDraw, mmrDelta, durationSeconds, createdAt } = reward;
  if (prev.recentMatches?.some(entry => entry.seatNo === undefined && entry.id === matchId)) return null;

  const xp = prev.xp + (isWin ? 50 : 15);
  const mmr = Math.max(100, prev.mmr + mmrDelta);
  const entry: MatchHistoryEntry = {
    id: matchId,
    matchId,
    mode,
    winnerRole,
    role,
    ...(isDraw ? { outcome: "draw" as const } : {}),
    isWinner: isWin,
    mmrDelta,
    durationSeconds,
    createdAt,
  };
  const next: UserProfile = {
    ...prev,
    cash: Math.max(0, prev.cash + reward.cashAwarded),
    xp,
    level: Math.floor(xp / 100) + 1,
    rank: getLocalMatchRank(mmr, reward.language),
    mmr,
    matchesPlayed: prev.matchesPlayed + 1,
    winsDetective: prev.winsDetective + (isWin && role === "DETECTIVE" ? 1 : 0),
    winsManiac: prev.winsManiac + (isWin && role === "KILLER" ? 1 : 0),
    stats: {
      wins: (prev.stats?.wins || 0) + (isWin ? 1 : 0),
      losses: (prev.stats?.losses || 0) + (isWin || isDraw ? 0 : 1),
    },
    recentMatches: mergeMatchHistory(prev.recentMatches ?? [], [entry]),
  };
  return evaluateAchievements(next, reward);
}

interface DisplayProfileInput {
  profile: UserProfile;
  defaults: Pick<UserProfile, "cash" | "mmr">;
  cloudProfile: UserProfile | null;
  confirmedHistory: MatchHistoryEntry[];
  recoveredMatches: RecoveredMatch[];
  bonus: number;
  owner: string | null;
  pendingName?: string;
  pendingAvatar?: string;
}

export function buildDisplayProfile({
  profile, defaults, cloudProfile, confirmedHistory, recoveredMatches,
  bonus, owner, pendingName, pendingAvatar,
}: DisplayProfileInput): UserProfile {
  const cash = bonus + profile.cash + ((cloudProfile?.cash ?? defaults.cash) - defaults.cash);
  const mmr = profile.mmr + ((cloudProfile?.mmr ?? defaults.mmr) - defaults.mmr);
  const xp = profile.xp + (cloudProfile?.xp ?? 0);
  const confirmedSeats = new Set<string>();
  const gamesWithoutWinOrLoss = new Set<string>();
  for (const match of confirmedHistory) {
    if (match.seatNo === undefined) continue;
    if (match.outcome === "draw" || confirmedSeats.has(match.matchId)) gamesWithoutWinOrLoss.add(match.matchId);
    confirmedSeats.add(match.matchId);
  }
  const cloudLosses = Math.max(0, (cloudProfile?.stats?.losses ?? 0) - gamesWithoutWinOrLoss.size);
  const persistedMatchIds = new Set<string>([
    ...(profile.recentMatches ?? []).map((m) => m.matchId),
    ...confirmedHistory.map((m) => m.matchId),
  ]);
  return applyRecoveredRewards({
    ...profile,
    ...(cloudProfile && {
      id: cloudProfile.id,
      nickname: cloudProfile.nickname,
      agentName: cloudProfile.agentName,
      avatar: cloudProfile.avatar,
      avatarId: cloudProfile.avatarId,
      rank: cloudProfile.rank,
    }),
    ...(pendingName && { nickname: pendingName, agentName: pendingName }),
    ...(pendingAvatar && { avatarId: pendingAvatar, avatar: pendingAvatar }),
    cash: Math.max(0, cash),
    mmr: Math.max(100, mmr),
    xp,
    level: Math.floor(xp / 100) + 1,
    matchesPlayed: profile.matchesPlayed + (cloudProfile?.matchesPlayed ?? 0),
    winsDetective: profile.winsDetective + (cloudProfile?.winsDetective ?? 0),
    winsManiac: profile.winsManiac + (cloudProfile?.winsManiac ?? 0),
    stats: {
      wins: (profile.stats?.wins ?? 0) + (cloudProfile?.stats?.wins ?? 0),
      losses: (profile.stats?.losses ?? 0) + cloudLosses,
    },
    recentMatches: mergeMatchHistory(
      recoveredMatches.map(recoveredHistoryEntry),
      profile.recentMatches ?? [],
      confirmedHistory,
    ),
  }, recoveredMatches, Boolean(owner), persistedMatchIds);
}
