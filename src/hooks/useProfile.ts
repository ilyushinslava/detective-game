import { DAILY_CHANGE, dailyCredits } from "../utils/dailyCase";
// src/hooks/useProfile.ts
// Реактивный хук работы с профилем агента Supabase (с Offline-First кэшированием)

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import type { UserProfile, MatchHistoryEntry } from "../types/profile";
import { flushProfile, pendingProfile, queueProfile } from "../lib/profileQueue";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { localProfileApi } from "../lib/localProfileApi";
import { partyService } from "../utils/partyPeer";
import { useAuth } from "../contexts/AuthContext";
import { storage, safeLocalStorage } from "../utils/storage";
import { getCurrentLanguage } from "../i18n/context";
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
import type { RecoveredMatch } from "../types/profile";
import {
  applyRecoveredRewards,
  listRecoveredMatches,
  listRecoveredSeatsForLocalSync,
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

type LocalResult = Parameters<typeof localProfileApi.recordMatch>[0];

// Записываем до отправки. Повтор с тем же matchId идемпотентен в SQLite.
function offlineQueue(playerId: string) {
  const key = "crime_city_pending_matches:" + playerId;
  const read = () => safeLocalStorage.getJSON<LocalResult[]>(key, []);
  return {
    read,
    add(result: LocalResult) {
      const jobs = read();
      if (!jobs.some(job => job.matchId === result.matchId)) safeLocalStorage.setJSON(key, [...jobs, result]);
    },
    acknowledge(matchId: string) {
      const rest = read().filter(job => job.matchId !== matchId);
      if (rest.length) safeLocalStorage.setJSON(key, rest);
      else safeLocalStorage.removeItem(key);
    },
  };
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
  rank: getLocalMatchRank(1000),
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
  const profile = useMemo(() => stored?.key === profileKey
    ? stored.profile
    : storage.getSyncItem(profileKey, DEFAULT_LOCAL_PROFILE), [stored, profileKey]);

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
  const recoveredMatches = useMemo(() => recovery?.key === profileKey ? recovery.matches : [], [recovery, profileKey]);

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

  // Подписка на прямые обновления профиля из AuthContext (init / register / login / recover)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onLocalSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; profile: UserProfile }>).detail;
      if (detail && detail.key === currentKey.current && detail.profile) {
        setStored({ key: detail.key, profile: migrateProfileStats(detail.profile) });
      }
    };
    window.addEventListener("noir_local_profile_synced", onLocalSynced);
    return () => window.removeEventListener("noir_local_profile_synced", onLocalSynced);
  }, []);

  const cloudKey = profileKey + ":cloud";
  const [cloud, setCloud] = useState<{ key: string; profile: UserProfile }>();
  const cloudProfile = useMemo(() => cloud?.key === cloudKey
    ? cloud.profile
    : storage.getSyncItem<UserProfile | null>(cloudKey, null), [cloud, cloudKey]);
  const cloudHistoryKey = profileKey + ":history";
  const [cloudHistory, setCloudHistory] = useState<{ key: string; entries: MatchHistoryEntry[] }>();
  const confirmedHistory = useMemo(() => cloudHistory?.key === cloudHistoryKey
    ? cloudHistory.entries
    : storage.getSyncItem<MatchHistoryEntry[]>(cloudHistoryKey, []), [cloudHistory, cloudHistoryKey]);
  const syncGeneration = useRef(0);
  const retryTimer = useRef<number | undefined>();
  const attempts = useRef(0);
  const pending = owner ? pendingProfile(owner) : undefined;

  const [isLoading, setIsLoading] = useState(false);
  const isLoadingRef = useRef(false);
  isLoadingRef.current = isLoading;
  const lastFocusSyncAt = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [latestUnlockedAchievement, setLatestUnlockedAchievement] = useState<Achievement | null>(null);

  const clearLatestUnlockedAchievement = useCallback(() => {
    setLatestUnlockedAchievement(null);
  }, []);

  // Синхронизация с Supabase при наличии авторизованного пользователя
  const syncWithCloud = useCallback(async (userId: string) => {
    if (!isCloudConnected || currentKey.current !== profileKey) return;
    window.clearTimeout(retryTimer.current);
    const generation = ++syncGeneration.current;
    const isCurrent = () => currentKey.current === profileKey && syncGeneration.current === generation;
    setIsLoading(true);
    setError(null);

    try {
      // A rejected callsign must not block reading match history.
      let writeError: unknown;
      await flushProfile(userId, async patch => {
        if (currentKey.current !== profileKey) throw new Error("Смена аккаунта");
        const { data, error } = await supabase.from("profiles").update(patch).eq("id", userId).select("id").maybeSingle();
        if (error) throw error;
        if (!data) {
          const { error: insertError } = await supabase.from("profiles").insert({
            id: userId, agent_name: guestRegistry.generateCallsign(), avatar_id: DEFAULT_AVATAR_ID, ...patch,
          });
          if (insertError) throw insertError;
        }
      }).catch(error => { writeError = error; });
      if (!isCurrent()) return;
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
      } else if (!writeError) {
        // Профиль еще не создан — создаем начальный профиль в Supabase
        const initialName = guestRegistry.generateCallsign();

        const { error: insertError } = await supabase.from("profiles").insert({
          id: userId,
          agent_name: initialName,
          avatar_id: DEFAULT_AVATAR_ID,
          ...pendingProfile(userId),
        });

        if (insertError) throw insertError;
      }

      const historyKey = profileKey + ":history";
      const merged = await storage.updateItem<MatchHistoryEntry[]>(historyKey, [], saved =>
        mergeMatchHistory(saved, history)
      );
      if (isCurrent()) {
        setCloudHistory({ key: historyKey, entries: merged });
        if (writeError) throw writeError;
        attempts.current = 0;
      }
    } catch (err) {
      if (!isCurrent()) return;
      const code = (err as { code?: string } | null)?.code;
      setError((err as Error | null)?.message || (getCurrentLanguage() === "en" ? "Sync error" : "Ошибка синхронизации"));
      if (!code || !["23505", "42501", "22023", "23514"].includes(code)) {
        const delay = Math.min(300_000, 1000 * 2 ** attempts.current++);
        retryTimer.current = window.setTimeout(() => void syncWithCloud(userId), delay);
      }
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [cloudKey, isCloudConnected, profileKey]);

  const syncWithLocalServer = useCallback(async () => {
    if (isCloudConnected || currentKey.current !== profileKey) return;
    const generation = ++syncGeneration.current;
    const isCurrent = () => currentKey.current === profileKey && syncGeneration.current === generation;

    try {
      const base = storage.getSyncItem(profileKey, DEFAULT_LOCAL_PROFILE);
      const targetPlayerId = owner ?? base.id;
      const initRes = await localProfileApi.initProfile({
        playerId: targetPlayerId,
        agentName: base.agentName || base.nickname,
        avatarId: base.avatarId || base.avatar,
      });

      if (!initRes.reachable || !initRes.data?.ok || !initRes.data.profile || !isCurrent()) {
        return;
      }

      let serverProfile = migrateProfileStats(initRes.data.profile);
      if (owner && serverProfile.id !== owner) return;
      const queue = offlineQueue(serverProfile.id);
      for (const job of queue.read()) {
        if (!isCurrent() || job.playerId !== serverProfile.id) return;
        const replay = await localProfileApi.recordMatch(job);
        if (!isCurrent() || !replay.data?.ok || replay.data.profile?.id !== serverProfile.id) return;
        serverProfile = migrateProfileStats(replay.data.profile);
        queue.acknowledge(job.matchId);
      }

      // Если на устройстве есть восстановленные ТВ/онлайн-места (MATCH_RECOVERY), принадлежащие текущему профилю,
      // синхронизируем их криптографические квитанции на сервер.
      const seats = owner ? await listRecoveredSeatsForLocalSync(owner).catch(() => []) : [];
      const recordedIds = new Set((serverProfile.recentMatches ?? []).map((m) => m.matchId));
      for (const seat of seats) {
        if (recordedIds.has(seat.matchId)) continue;
        const syncSeatRes = await localProfileApi.recordMatch({
          playerId: serverProfile.id,
          agentName: serverProfile.agentName || serverProfile.nickname,
          matchId: seat.matchId,
          seatNo: seat.seatNo,
          endpoint: seat.endpoint,
          recoveryKey: seat.key,
          mode: seat.result.mode,
          role: seat.result.seat.role,
          winnerRole: seat.result.winnerRole || "DRAW",
          isWinner: seat.result.seat.outcome === "win",
          durationSeconds: Math.max(11, seat.result.durationSeconds || 30),
          isOnline: true,
        });
        if (syncSeatRes.reachable && syncSeatRes.data?.ok && syncSeatRes.data.profile) {
          serverProfile = migrateProfileStats(syncSeatRes.data.profile);
          recordedIds.add(seat.matchId);
        }
      }

      if (isCurrent() && !queue.read().length) {
        setStored({ key: profileKey, profile: serverProfile });
      }
    } catch {
      // При недоступности локального сервера бесшовно продолжаем работать на localStorage
    }
  }, [isCloudConnected, owner, profileKey]);

  useEffect(() => {
    if (isCloudConnected) {
      if (!owner) return;
      const sync = () => void syncWithCloud(owner);
      const syncOnFocus = () => {
        const now = Date.now();
        if (now - lastFocusSyncAt.current < 5_000) return;
        lastFocusSyncAt.current = now;
        sync();
      };
      const unsubscribe = subscribeToRecoveredMatches(sync);
      window.addEventListener("online", sync);
      window.addEventListener("focus", syncOnFocus);
      sync();
      return () => {
        syncGeneration.current++;
        window.clearTimeout(retryTimer.current);
        attempts.current = 0;
        unsubscribe();
        window.removeEventListener("online", sync);
        window.removeEventListener("focus", syncOnFocus);
      };
    }

    const syncLocal = () => void syncWithLocalServer();
    const syncLocalOnFocus = () => {
      const now = Date.now();
      if (now - lastFocusSyncAt.current < 5_000) return;
      lastFocusSyncAt.current = now;
      syncLocal();
    };
    const unsubscribe = subscribeToRecoveredMatches(syncLocal);
    window.addEventListener("online", syncLocal);
    window.addEventListener("focus", syncLocalOnFocus);
    syncLocal();
    return () => {
      syncGeneration.current++;
      unsubscribe();
      window.removeEventListener("online", syncLocal);
      window.removeEventListener("focus", syncLocalOnFocus);
    };
  }, [isCloudConnected, owner, syncWithCloud, syncWithLocalServer, authContext?.session?.access_token]);

  const awaitingCloud = recoveredMatches.some(match => !confirmedHistory.some(entry =>
    entry.matchId === match.matchId && entry.seatNo === match.seat.seatNo
  ));
  useEffect(() => {
    if (!owner || !awaitingCloud) return;
    const interval = window.setInterval(() => {
      if (!attempts.current && !isLoadingRef.current) void syncWithCloud(owner);
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [owner, awaitingCloud, syncWithCloud]);

  const claimTutorialReward = useCallback(async () => {
    if (isCloudConnected || !profile.id || currentKey.current !== profileKey) return false;
    const res = await localProfileApi.applyEconomy({
      playerId: profile.id,
      action: "TUTORIAL_REWARD",
      txId: `tutorial:${profile.id}`,
    });
    const updated = res.data?.profile;
    if (!res.reachable || !res.data?.ok || !updated || updated.id !== profile.id || currentKey.current !== profileKey) return false;
    setProfile(() => migrateProfileStats(updated));
    return true;
  }, [profile.id, profileKey, isCloudConnected, setProfile]);

  // Обновление позывного или аватара
  const updateProfile = useCallback(async (updates: Partial<UserProfile> & { isTutorialReward?: boolean }) => {
    const { isTutorialReward, ...profilePatch } = updates;
    if (isTutorialReward) {
      await claimTutorialReward();
      return;
    }
    const rawName = profilePatch.agentName || profilePatch.nickname;
    const sanitizedName = rawName ? sanitizePlayerName(rawName, guestRegistry.generateCallsign()) : undefined;
    const safeUpdates: Partial<UserProfile> = {
      ...profilePatch,
      ...(sanitizedName ? { nickname: sanitizedName, agentName: sanitizedName } : {}),
    };

    let currentProfileId = owner ?? profile.id;
    setProfile((prev) => {
      currentProfileId = owner ?? prev.id;
      const next = { ...prev, ...safeUpdates };

      if (sanitizedName && !owner) {
        safeLocalStorage.setItem("crime_city_callsign", sanitizedName);
      }
      return next;
    });

    if (!isCloudConnected) {
      if (sanitizedName || profilePatch.avatarId || profilePatch.avatar) {
        const res = await localProfileApi.updatePublicProfile({
          playerId: currentProfileId,
          agentName: sanitizedName,
          avatarId: profilePatch.avatarId || profilePatch.avatar,
        });
        if (res.reachable && res.data?.ok && res.data.profile) {
          setProfile(() => migrateProfileStats(res.data!.profile!));
        }
      }
      return;
    }

    if (user?.id && isCloudConnected) {
      const dbUpdates: {
        agent_name?: string;
        avatar_id?: string;
      } = {};
      if (sanitizedName) {
        dbUpdates.agent_name = sanitizedName;
      }
      if (profilePatch.avatarId || profilePatch.avatar) {
        dbUpdates.avatar_id = profilePatch.avatarId || profilePatch.avatar;
      }

      if (queueProfile(user.id, dbUpdates)) void syncWithCloud(user.id);
    }
  }, [user?.id, owner, profile.id, isCloudConnected, setProfile, syncWithCloud, claimTutorialReward]);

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
    isWin: boolean | "draw",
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
    const isDraw = isWin === "draw" || matchDetails?.winnerRole === "DRAW";
    const winnerRole = isDraw ? "DRAW" :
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
    const isWinner = resolveMatchOutcome({ mode, role, winnerRole, fallbackIsWinner: isWin === true });
    const mmrDelta = isDraw ? 0 : calculateMmrDelta(isWinner);
    const cashAwarded = isDraw ? 0 : calculateMatchCashReward(isWinner);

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
      const newLosses = (prev.stats?.losses || 0) + (isWinner || isDraw ? 0 : 1);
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
        ...(isDraw ? { outcome: "draw" as const } : {}),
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

    if (!isCloudConnected) {
      const playerId = owner ?? profile.id;
      const job = {
        playerId,
        agentName: profile.agentName || profile.nickname,
        matchId,
        mode,
        role,
        winnerRole,
        isWinner,
        durationSeconds,
        isOnline: Boolean(matchDetails?.isOnline),
        isTvParty: Boolean(matchDetails?.isTvParty),
        isFlawless: Boolean(matchDetails?.isFlawless),
        shiftsCount: matchDetails?.shiftsCount,
      };
      const queue = offlineQueue(playerId);
      queue.add(job);
      ++syncGeneration.current;
      const serverRes = await localProfileApi.recordMatch(job);
      if (serverRes.reachable && serverRes.data?.ok && serverRes.data.profile?.id === playerId) {
        queue.acknowledge(matchId);
        const synced = migrateProfileStats(serverRes.data.profile);
        finalMmr = synced.mmr;
        if (serverRes.data.newlyUnlocked && serverRes.data.newlyUnlocked.length > 0) {
          newlyUnlockedList = serverRes.data.newlyUnlocked;
          setLatestUnlockedAchievement(serverRes.data.newlyUnlocked[0]);
        }
        if (!queue.read().length) setProfile(() => synced);
      }
    }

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
  }, [profileKey, setProfile, isCloudConnected, owner, profile.id, profile.agentName, profile.nickname, profile.rank, profile.mmr]);

  // Банк выплачивается при финализации. Клиент может только перечитать баланс.
  const awardPrize = useCallback((_pot: number) => {
    if (!isCloudConnected) void syncWithLocalServer();
  }, [isCloudConnected, syncWithLocalServer]);

  const submitBet = useCallback(async (action: "RESERVE_BET" | "REFUND_BET", amount: number) => {
    const seat = partyService.activeMatchSeat;
    const playerId = owner ?? profile.id;
    if (!seat || !playerId || isCloudConnected || currentKey.current !== profileKey ||
        !Number.isSafeInteger(amount) || amount <= 0 || amount > 10_000) return false;
    try {
      const res = await localProfileApi.applyEconomy({
        playerId, action, amount, ...seat,
        txId: `${action}:${seat.matchId}:${seat.seatNo}`,
      });
      const confirmed = res.data?.profile;
      if (!res.reachable || !res.data?.ok || !confirmed || confirmed.id !== playerId ||
          currentKey.current !== profileKey || partyService.activeMatchSeat?.matchId !== seat.matchId ||
          partyService.activeMatchSeat.seatNo !== seat.seatNo) return false;
      setProfile(prev => ({ ...prev, cash: confirmed.cash }));
      return true;
    } catch {
      return false;
    }
  }, [owner, profile.id, profileKey, isCloudConnected, setProfile]);

  const reserveBet = useCallback((amount: number) => submitBet("RESERVE_BET", amount), [submitBet]);
  const refundBet = useCallback((amount: number) => submitBet("REFUND_BET", amount), [submitBet]);

  const creditOwner = cloudProfile?.id ?? profile.id;
  const [daily, setDaily] = useState(() => ({ owner: creditOwner, coins: dailyCredits(creditOwner) }));
  useEffect(() => {
    const refresh = () => setDaily({ owner: creditOwner, coins: dailyCredits(creditOwner) });
    refresh();
    window.addEventListener(DAILY_CHANGE, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(DAILY_CHANGE, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [creditOwner]);
  const bonus = daily.owner === creditOwner ? daily.coins : 0;
  const displayProfile = useMemo(() => {
    const cash = bonus + profile.cash + ((cloudProfile?.cash ?? DEFAULT_LOCAL_PROFILE.cash) - DEFAULT_LOCAL_PROFILE.cash);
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
      ...(pending?.agent_name && { nickname: pending.agent_name, agentName: pending.agent_name }),
      ...(pending?.avatar_id && { avatarId: pending.avatar_id, avatar: pending.avatar_id }),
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
  }, [profile, cloudProfile, confirmedHistory, recoveredMatches, bonus, owner, pending?.agent_name, pending?.avatar_id]);
  return {
    profile: displayProfile,
    isLoading,
    error,
    latestUnlockedAchievement,
    clearLatestUnlockedAchievement,
    updateProfile,
    claimTutorialReward,
    recordMatchResult,
    awardPrize,
    reserveBet,
    refundBet,
    refetch: () => (isCloudConnected ? user?.id && syncWithCloud(user.id) : syncWithLocalServer()),
  };
}
