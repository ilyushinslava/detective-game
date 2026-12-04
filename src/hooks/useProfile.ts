// src/hooks/useProfile.ts
// Реактивный хук работы с профилем агента Supabase (с Offline-First кэшированием)

import { useState, useEffect, useCallback, useRef } from "react";
import type { UserProfile, MatchHistoryEntry } from "../types/profile";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import { storage, safeLocalStorage } from "../utils/storage";
import { guestRegistry } from "../utils/guestManager";
import { sanitizePlayerName, validatePlayerName } from "../utils/nameFilter";
import { migrateProfileStats, evaluateAchievements, type MatchOutcomeContext } from "../utils/achievementEngine";
import {
  calculateMatchCashReward,
  calculateMmrDelta,
  clampMatchDuration,
  createMatchId,
  getLocalMatchRank,
  normalizeMode,
  resolveMatchOutcome,
} from "../utils/matchRewards";
import type { RecoveredMatch } from "../server/matchResults";
import {
  applyRecoveredRewards,
  listRecoveredMatches,
  mergeMatchHistory,
  recoveredHistoryEntry,
  recoverPendingMatches,
  subscribeToRecoveredMatches,
} from "../utils/matchRecovery";
import type { Achievement } from "../data/achievements";

const DEFAULT_AVATAR = "c1";
const DEFAULT_AVATAR_ID = "c1";

function getInitialCallsign(): string {
  if (typeof window !== "undefined") {
    const saved = safeLocalStorage.getItem("crime_city_callsign");
    if (saved && validatePlayerName(saved).isValid) {
      return saved;
    }
  }
  return guestRegistry.generateCallsign();
}

function generateLocalId(): string {
  return "id_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9);
}

const DEFAULT_LOCAL_PROFILE: UserProfile = migrateProfileStats({
  id: generateLocalId(),
  nickname: getInitialCallsign(),
  agentName: getInitialCallsign(),
  avatar: DEFAULT_AVATAR,
  avatarId: DEFAULT_AVATAR_ID,
  level: 1,
  xp: 0,
  cash: 1500,
  chips: 10,
  rank: "Стажёр",
  mmr: 1000,
  matchesPlayed: 0,
  winsDetective: 0,
  winsManiac: 0,
  stats: {
    wins: 0,
    losses: 0,
  },
  recentMatches: [],
});

export function useProfile() {
  let authContext: ReturnType<typeof useAuth> | null = null;
  try {
    authContext = useAuth();
  } catch (_) {
    // Безопасный fallback при рендере вне AuthProvider (например, в изолированных тестах)
  }
  const sessionUser = authContext?.session?.user ?? (isSupabaseConfigured ? null : authContext?.user);
  const user = sessionUser && !sessionUser.is_anonymous ? sessionUser : null;
  const isCloudConnected = authContext?.isCloudConnected ?? isSupabaseConfigured;
  const owner = user?.id ?? null;
  const profileKey = "crime_city_owned_profile:" + (owner ?? "guest");
  const currentKey = useRef(profileKey);
  currentKey.current = profileKey;
  const [stored, setStored] = useState<{ key: string; profile: UserProfile }>();
  const profile = stored?.key === profileKey
    ? stored.profile
    : storage.getSyncItem(profileKey, DEFAULT_LOCAL_PROFILE);

  const setProfile = useCallback((update: (previous: UserProfile) => UserProfile) => {
    setStored(previous => {
      if (currentKey.current !== profileKey) return previous;
      const base = previous?.key === profileKey
        ? previous.profile
        : storage.getSyncItem(profileKey, DEFAULT_LOCAL_PROFILE);
      return { key: profileKey, profile: update(base) };
    });
  }, [profileKey]);

  const [recovery, setRecovery] = useState<{ key: string; matches: RecoveredMatch[] }>();
  const recoveredMatches = recovery?.key === profileKey ? recovery.matches : [];

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void listRecoveredMatches(owner).then(matches => {
        if (active) setRecovery({ key: profileKey, matches });
      }).catch(() => {});
    };
    const retry = () => void recoverPendingMatches().catch(() => {});
    const unsubscribe = subscribeToRecoveredMatches(refresh);
    window.addEventListener("online", retry);
    refresh();
    retry();
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("online", retry);
    };
  }, [owner, profileKey, authContext?.session?.access_token]);

  useEffect(() => {
    void storage.archiveLegacyProfile().catch(() => {});
  }, []);

  useEffect(() => {
    if (stored?.key === profileKey) storage.setSyncAndPersist(profileKey, stored.profile);
  }, [profileKey, stored]);

  const cloudKey = profileKey + ":cloud";
  const [cloud, setCloud] = useState<{ key: string; profile: UserProfile }>();
  const cloudProfile = cloud?.key === cloudKey
    ? cloud.profile
    : storage.getSyncItem<UserProfile | null>(cloudKey, null);
  const cloudHistoryKey = profileKey + ":history";
  const [cloudHistory, setCloudHistory] = useState<{ key: string; entries: MatchHistoryEntry[] }>();
  const confirmedHistory = cloudHistory?.key === cloudHistoryKey
    ? cloudHistory.entries
    : storage.getSyncItem<MatchHistoryEntry[]>(cloudHistoryKey, []);
  const syncGeneration = useRef(0);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestUnlockedAchievement, setLatestUnlockedAchievement] = useState<Achievement | null>(null);

  const clearLatestUnlockedAchievement = useCallback(() => {
    setLatestUnlockedAchievement(null);
  }, []);

  // Синхронизация с Supabase при наличии авторизованного пользователя
  const syncWithCloud = useCallback(async (userId: string) => {
    if (!isCloudConnected || currentKey.current !== profileKey) return;
    const generation = ++syncGeneration.current;
    const isCurrent = () => currentKey.current === profileKey && syncGeneration.current === generation;
    setIsLoading(true);
    setError(null);

    try {
      // Запрашиваем всю приватную историю постранично.
      const pageSize = 100;
      const history: MatchHistoryEntry[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data: participants, error: matchesError } = await supabase
          .from("match_participants")
          .select(`
          id,
          match_id,
          seat_no,
          outcome,
          role,
          is_winner,
          mmr_delta,
          created_at,
          matches:match_id (
            id,
            mode,
            winner_role,
            duration_seconds
          )
        `)
          .eq("profile_id", userId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + pageSize - 1);

        if (matchesError) throw matchesError;
        if (!isCurrent()) return;
        history.push(...(participants ?? []).map(p => ({
          id: p.id,
          matchId: p.match_id,
          seatNo: p.seat_no ?? undefined,
          outcome: p.outcome ?? undefined,
          mode: p.matches?.mode || "MANIAC_VS_OPERATIVE",
          winnerRole: p.matches?.winner_role || "DETECTIVE",
          role: p.role,
          isWinner: p.is_winner,
          mmrDelta: p.mmr_delta,
          durationSeconds: p.matches?.duration_seconds || 0,
          createdAt: p.created_at,
        })));
        if ((participants?.length ?? 0) < pageSize) break;
      }
      // Читаем баланс после истории, чтобы увидеть уже подтверждённые начисления.
      const { data: dbProfile, error: fetchError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (!isCurrent()) return;
      if (fetchError) throw fetchError;

      if (dbProfile) {
        // Профиль найден в БД — обновляем локальное состояние
        const cloudProfile: UserProfile = {
          id: dbProfile.id,
          nickname: dbProfile.agent_name,
          agentName: dbProfile.agent_name,
          avatar: dbProfile.avatar_id === DEFAULT_AVATAR_ID ? DEFAULT_AVATAR : dbProfile.avatar_id,
          avatarId: dbProfile.avatar_id,
          level: dbProfile.level,
          xp: dbProfile.xp,
          cash: dbProfile.cash,
          chips: 10,
          rank: dbProfile.rank,
          mmr: dbProfile.mmr,
          matchesPlayed: dbProfile.matches_played,
          winsDetective: dbProfile.wins_detective,
          winsManiac: dbProfile.wins_maniac,
          stats: {
            wins: dbProfile.wins_detective + dbProfile.wins_maniac,
            losses: Math.max(0, dbProfile.matches_played - (dbProfile.wins_detective + dbProfile.wins_maniac)),
          },
        };

        storage.setSyncAndPersist(cloudKey, cloudProfile);
        setCloud({ key: cloudKey, profile: cloudProfile });
      } else {
        // Профиль еще не создан — создаем начальный профиль в Supabase
        const initialName = guestRegistry.generateCallsign();

        const { error: insertError } = await supabase.from("profiles").insert({
          id: userId,
          agent_name: initialName,
          avatar_id: DEFAULT_AVATAR_ID,
        });

        if (insertError) {
          console.warn("[useProfile] Ошибка создания профиля в Supabase:", insertError.message);
        }
      }

      const historyKey = profileKey + ":history";
      const merged = await storage.updateItem<MatchHistoryEntry[]>(historyKey, [], saved =>
        mergeMatchHistory(saved, history)
      );
      if (isCurrent()) setCloudHistory({ key: historyKey, entries: merged });
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error ? err.message : "Sync error");
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [cloudKey, isCloudConnected, profileKey]);

  useEffect(() => {
    if (!owner) return;
    const sync = () => void syncWithCloud(owner);
    const unsubscribe = subscribeToRecoveredMatches(sync);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    sync();
    return () => {
      syncGeneration.current++;
      unsubscribe();
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [owner, syncWithCloud, authContext?.session?.access_token]);

  const awaitingCloud = recoveredMatches.some(match => !confirmedHistory.some(entry =>
    entry.matchId === match.matchId && entry.seatNo === match.seat.seatNo
  ));
  useEffect(() => {
    if (!owner || !awaitingCloud) return;
    const interval = window.setInterval(() => void syncWithCloud(owner), 15_000);
    return () => window.clearInterval(interval);
  }, [owner, awaitingCloud, syncWithCloud]);

  // Обновление позывного или аватара
  const updateProfile = useCallback(async (updates: Partial<UserProfile>) => {
    const rawName = updates.agentName || updates.nickname;
    const sanitizedName = rawName ? sanitizePlayerName(rawName, guestRegistry.generateCallsign()) : undefined;
    const safeUpdates: Partial<UserProfile> = {
      ...updates,
      ...(sanitizedName ? { nickname: sanitizedName, agentName: sanitizedName } : {}),
    };

    setProfile((prev) => {
      const next = { ...prev, ...safeUpdates };

      if (sanitizedName && !owner) {
        safeLocalStorage.setItem("crime_city_callsign", sanitizedName);
      }
      return next;
    });

    if (user?.id && isCloudConnected) {
      const dbUpdates: {
        agent_name?: string;
        avatar_id?: string;
      } = {};
      if (sanitizedName) {
        dbUpdates.agent_name = sanitizedName;
      }
      if (updates.avatarId || updates.avatar) {
        dbUpdates.avatar_id = updates.avatarId || updates.avatar;
      }

      if (Object.keys(dbUpdates).length > 0) {
        const { error: updateError } = await supabase
          .from("profiles")
          .update(dbUpdates)
          .eq("id", user.id);

        if (updateError) {
          console.warn("[useProfile] Ошибка сохранения профиля в облаке:", updateError.message);
        } else {
          await syncWithCloud(user.id);
        }
      }
    }
  }, [user?.id, owner, isCloudConnected, setProfile, syncWithCloud]);

  // Офлайн-матчи обновляют только локальный профиль.
  const processedMatchesRef = useRef<
    Map<
      string,
      {
        newMmr: number;
        mmrDelta: number;
        cashAwarded: number;
        isWinner: boolean;
        matchId: string;
        newlyUnlocked: Achievement[];
      }
    >
  >(new Map());

  const recordMatchResult = useCallback(async (
    isWin: boolean,
    matchDetails?: {
      mode?: string;
      winnerRole?: string;
      role?: string;
      durationSeconds?: number;
      mmrDelta?: number;
      isOnline?: boolean;
      isTvParty?: boolean;
      isFlawless?: boolean;
      shiftsCount?: number;
      matchId?: string;
    }
  ) => {
    if (matchDetails?.isOnline) return;
    const mode = normalizeMode(matchDetails?.mode);
    const role = matchDetails?.role || (profile.rank.includes("Маньяк") ? "KILLER" : "DETECTIVE");
    const winnerRole =
      matchDetails?.winnerRole ||
      (isWin ? role : role === "DETECTIVE" ? "KILLER" : "DETECTIVE");

    // match_id — обязательный ключ идемпотентности. Повторная фиксация
    // того же матча не должна начислять награду дважды.
    const matchId = matchDetails?.matchId || createMatchId();

    const cacheKey = profileKey + ":" + matchId;
    const cached = processedMatchesRef.current.get(cacheKey);
    if (cached) {
      return cached;
    }

    // Серверные правила: не доверяем клиентским isWin/mmrDelta
    const isWinner = resolveMatchOutcome({ mode, role, winnerRole, fallbackIsWinner: isWin });
    const mmrDelta = calculateMmrDelta(isWinner);
    const cashAwarded = calculateMatchCashReward(isWinner);

    // Реальная длительность матча (без искусственного Math.max(11, ...)),
    // приведённая к серверным рамкам режима.
    const durationSeconds = clampMatchDuration(mode, matchDetails?.durationSeconds);

    const isDetWin = isWinner && role === "DETECTIVE";
    const isManWin = isWinner && role === "KILLER";
    let finalMmr = Math.max(100, profile.mmr + mmrDelta);
    let newlyUnlockedList: Achievement[] = [];

    setProfile((prev) => {
      if (prev.recentMatches?.some(entry => entry.seatNo === undefined && entry.id === matchId)) return prev;
      const newWins = (prev.stats?.wins || 0) + (isWinner ? 1 : 0);
      const newLosses = (prev.stats?.losses || 0) + (isWinner ? 0 : 1);
      const newXp = prev.xp + (isWinner ? 50 : 15);
      const newLevel = Math.floor(newXp / 100) + 1;
      const newMmr = Math.max(100, prev.mmr + mmrDelta);
      finalMmr = newMmr;

      const newRank = getLocalMatchRank(newMmr);

      const newMatchEntry: MatchHistoryEntry = {
        id: matchId,
        matchId: matchId,
        mode: mode,
        winnerRole: winnerRole,
        role: role,
        isWinner: isWinner,
        mmrDelta: mmrDelta,
        durationSeconds: durationSeconds,
        createdAt: new Date().toISOString(),
      };
      const recentMatches = mergeMatchHistory(prev.recentMatches ?? [], [newMatchEntry]);

      const nextBase: UserProfile = {
        ...prev,
        cash: Math.max(0, prev.cash + cashAwarded),
        xp: newXp,
        level: newLevel,
        rank: newRank,
        mmr: newMmr,
        matchesPlayed: prev.matchesPlayed + 1,
        winsDetective: prev.winsDetective + (isDetWin ? 1 : 0),
        winsManiac: prev.winsManiac + (isManWin ? 1 : 0),
        stats: { wins: newWins, losses: newLosses },
        recentMatches,
      };

      const outcomeContext: MatchOutcomeContext = {
        mode: mode,
        role: role,
        isWin: isWinner,
        durationSeconds: durationSeconds,
        isOnline: matchDetails?.isOnline,
        isTvParty: matchDetails?.isTvParty,
        isFlawless: matchDetails?.isFlawless,
        shiftsCount: matchDetails?.shiftsCount,
      };

      const evalRes = evaluateAchievements(nextBase, outcomeContext);
      newlyUnlockedList = evalRes.newlyUnlocked;
      if (evalRes.newlyUnlocked.length > 0) {
        setLatestUnlockedAchievement(evalRes.newlyUnlocked[0]);
      }

      return evalRes.updatedProfile;
    });

    const result = {
      newMmr: finalMmr,
      mmrDelta,
      cashAwarded,
      isWinner,
      matchId,
      newlyUnlocked: newlyUnlockedList,
    };

    processedMatchesRef.current.set(cacheKey, result);
    return result;
  }, [profileKey, setProfile, profile.rank, profile.mmr]);

  const awardPrize = useCallback((pot: number) => {
    if (pot <= 0) return;
    setProfile((prev) => {
      const next = { ...prev, cash: prev.cash + pot };

      return next;
    });
  }, [setProfile]);

  const reserveBet = useCallback((amount: number): boolean => {
    if (amount <= 0) return true;
    if (profile.cash < amount) return false;
    const next = { ...profile, cash: profile.cash - amount };
    setProfile(() => next);

    return true;
  }, [profile, setProfile]);

  const refundBet = useCallback((amount: number) => {
    if (amount <= 0) return;
    setProfile((prev) => {
      const next = { ...prev, cash: prev.cash + amount };

      return next;
    });
  }, [setProfile]);

  const cash = profile.cash + ((cloudProfile?.cash ?? DEFAULT_LOCAL_PROFILE.cash) - DEFAULT_LOCAL_PROFILE.cash);
  const mmr = profile.mmr + ((cloudProfile?.mmr ?? DEFAULT_LOCAL_PROFILE.mmr) - DEFAULT_LOCAL_PROFILE.mmr);
  const xp = profile.xp + (cloudProfile?.xp ?? 0);
  const confirmedSeats = new Set<string>();
  const gamesWithoutWinOrLoss = new Set<string>();
  for (const match of confirmedHistory) {
    if (match.seatNo === undefined) continue;
    if (match.outcome === "draw" || confirmedSeats.has(match.matchId)) gamesWithoutWinOrLoss.add(match.matchId);
    confirmedSeats.add(match.matchId);
  }
  const cloudLosses = Math.max(0, (cloudProfile?.stats?.losses ?? 0) - gamesWithoutWinOrLoss.size);
  return {
    profile: applyRecoveredRewards({
      ...profile,
      ...(cloudProfile && {
        id: cloudProfile.id,
        nickname: cloudProfile.nickname,
        agentName: cloudProfile.agentName,
        avatar: cloudProfile.avatar,
        avatarId: cloudProfile.avatarId,
        rank: cloudProfile.rank,
      }),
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
    }, recoveredMatches, Boolean(owner)),
    isLoading,
    error,
    latestUnlockedAchievement,
    clearLatestUnlockedAchievement,
    updateProfile,
    recordMatchResult,
    awardPrize,
    reserveBet,
    refundBet,
    refetch: () => user?.id && syncWithCloud(user.id),
  };
}
