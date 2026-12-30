import type { MatchHistoryEntry, UserProfile } from "../types/profile";
import type { RecoveredMatch } from "../types/profile";
import { calculateMatchCashReward, calculateMmrDelta, getLocalMatchRank } from "./matchRewards";
import { evaluateAchievements } from "./achievementEngine";
import { activeGateway, gatewayOptions, resolveGatewayEndpoints } from "../config/gatewaySession";

type Seat = {
  endpoint: string;
  matchId: string;
  seatNo: number;
  key: string;
  guest: boolean;
  result?: RecoveredMatch;
  claimPending?: boolean;
  savedAt?: number;
};

const RECOVERY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const change = new EventTarget();
let database: Promise<IDBDatabase> | undefined;
let channel: BroadcastChannel | undefined;

function openDatabase() {
  if (database) return database;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("crime_city_match_recovery", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("seats");
    request.onblocked = () => reject(new Error("Match recovery database blocked"));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (database !== opening) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        db.close();
        if (database === opening) database = undefined;
      };
      resolve(db);
    };
  });
  database = opening;
  return opening;
}

// Не сбрасываем новое соединение, если завершилась старая транзакция.
async function withDatabase<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const opening = openDatabase();
  let db: IDBDatabase | undefined;
  try {
    db = await opening;
    return await run(db);
  } catch (error) {
    if (database === opening) database = undefined;
    db?.close();
    throw error;
  }
}

function seatId(seat: Pick<Seat, "matchId" | "seatNo">) {
  return `${seat.matchId}:${seat.seatNo}`;
}

async function writeSeat(seat: Seat) {
  return withDatabase(db => new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("seats", "readwrite");
    const store = transaction.objectStore("seats");
    const read = store.get(seatId(seat));
    read.onsuccess = () => {
      const previous: Seat | undefined = read.result;
      if (previous?.key !== undefined && previous.key !== seat.key) return;
      if (!previous || !previous.result || (seat.result && !previous.result.seat.profileId)) {
        store.put({ ...previous, ...seat, savedAt: previous?.savedAt ?? Date.now(), guest: previous?.guest ?? seat.guest }, seatId(seat));
      }
    };
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  }));
}

function seatOrigin(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (!["http:", "https:"].includes(url.protocol) || /(^|\.)amvera\.tech\.?$/i.test(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

async function readSeats(cleanPending = false): Promise<Seat[]> {
  return withDatabase(db => new Promise<Seat[]>((resolve, reject) => {
    const tx = db.transaction("seats", cleanPending ? "readwrite" : "readonly");
    const store = tx.objectStore("seats");
    const request = store.getAll();
    if (cleanPending) request.onsuccess = () => {
      // Не удаляем историю и места временно неактивного резервного шлюза.
      for (const seat of request.result as Seat[]) {
        if (seatOrigin(seat.endpoint)) {
          if (seat.savedAt == null) {
            store.put({ ...seat, savedAt: Date.now() }, seatId(seat));
            continue;
          }
          if (Date.now() - seat.savedAt < RECOVERY_TTL_MS) continue;
        }
        if (!seat.result) store.delete(seatId(seat));
        else if (seat.claimPending) store.put({ ...seat, claimPending: false }, seatId(seat));
      }
    };
    tx.oncomplete = () => resolve(cleanPending ? request.result.filter((seat: Seat) =>
      seatOrigin(seat.endpoint) && (seat.savedAt == null || Date.now() - seat.savedAt < RECOVERY_TTL_MS)
    ) : request.result);
    tx.onabort = () => reject(tx.error);
  }));
}

function notify() {
  change.dispatchEvent(new Event("change"));
  channel?.postMessage(null);
}

export function subscribeToRecoveredMatches(listener: () => void) {
  if (!channel && typeof BroadcastChannel !== "undefined" && typeof indexedDB !== "undefined") {
    try {
      channel = new BroadcastChannel("crime_city_recovered_matches");
      channel.onmessage = () => change.dispatchEvent(new Event("change"));
    } catch {
      // В приватном режиме остаются события текущей вкладки.
      channel = undefined;
    }
  }
  change.addEventListener("change", listener);
  return () => change.removeEventListener("change", listener);
}

function resultUrl(seat: Seat, claim = false) {
  // При запуске выбор облачного шлюза ещё может идти.
  if (!activeGateway() && gatewayOptions().length) return null;
  const { httpProtocol, host } = resolveGatewayEndpoints();
  const url = new URL(claim ? "/parties/main/match-result/claim" : "/parties/main/match-result", `${httpProtocol}//${host}`);
  if (seatOrigin(seat.endpoint) !== url.origin) return null;
  url.searchParams.set("matchId", seat.matchId);
  url.searchParams.set("seatNo", String(seat.seatNo));
  // При F5 место уже записано, хотя партия ещё может идти.
  if (!claim) url.searchParams.set("poll", "1");
  return url;
}

async function withDeadline<T>(run: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timeout);
  }
}

async function recover(seat: Seat) {
  const url = resultUrl(seat);
  if (!url) return false;
  const result = await withDeadline(async signal => {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${seat.key}` },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal,
    });
    if (seat.claimPending && [404, 409, 410].includes(response.status)) {
      await writeSeat({ ...seat, claimPending: false });
    }
    if (!response.ok || response.status === 204) return null;
    return await response.json() as RecoveredMatch;
  });
  if (result?.matchId !== seat.matchId || result.seat?.seatNo !== seat.seatNo ||
      !["MANIAC_VS_OPERATIVE", "THIEF_HUNT", "SECRET_SERVICE", "LINE_UP"].includes(result.mode) ||
      !["KILLER", "DETECTIVE", "SPY"].includes(result.seat.role) ||
      !["win", "loss", "draw", "annulled"].includes(result.seat.outcome) ||
      !Number.isSafeInteger(result.durationSeconds) || result.durationSeconds < 0 ||
      !Number.isFinite(Date.parse(result.finishedAt)) ||
      (result.matchPot !== undefined && (!Number.isSafeInteger(result.matchPot) || result.matchPot < 0))) return false;
  await writeSeat({ ...seat, result, claimPending: seat.claimPending && !result.seat.profileId });
  notify();
  return true;
}

const recovering = new Map<string, Promise<boolean>>();
function tryRecover(seat: Seat) {
  const id = seatId(seat);
  const active = recovering.get(id);
  if (active) return active;
  const task = recover(seat).catch(() => false).finally(() => recovering.delete(id));
  recovering.set(id, task);
  return task;
}

export async function rememberMatchSeat(seat: Seat) {
  if (typeof indexedDB === "undefined") return;
  await writeSeat(seat);
  const existing = (await readSeats()).find(entry => seatId(entry) === seatId(seat));
  if (existing && !existing.result) await tryRecover(existing);
}

export async function recoverPendingMatches() {
  if (typeof indexedDB === "undefined") return;
  const seats = await readSeats(true);
  const pending = seats.filter(seat => !seat.result || seat.claimPending);
  for (let i = 0; i < pending.length; i += 4) {
    await Promise.all(pending.slice(i, i + 4).map(tryRecover));
  }
}

export async function listRecoveredMatches(profileId: string | null) {
  if (typeof indexedDB === "undefined") return [];
  const seats = await readSeats();
  return seats.flatMap(({ guest, result }) => {
    if (!result || result.seat.outcome === "annulled") return [];
    if (profileId ? result.seat.profileId !== profileId : !guest || result.seat.profileId) return [];
    return [result];
  });
}

export async function listClaimableMatches() {
  return listRecoveredMatches(null);
}

export async function listRecoveredSeatsForLocalSync(
  profileId: string | null
): Promise<Array<{ matchId: string; seatNo: number; key: string; endpoint: string; result: RecoveredMatch }>> {
  if (typeof indexedDB === "undefined" || !profileId) return [];
  const seats = await readSeats();
  return seats.flatMap((seat) => {
    if (!seat.result || seat.result.seat.outcome === "annulled" || !seat.key) return [];
    if (seat.result.seat.profileId !== profileId) return [];
    return [{ matchId: seat.matchId, seatNo: seat.seatNo, key: seat.key, endpoint: seat.endpoint, result: seat.result }];
  });
}

export async function claimGuestMatch(matchId: string, seatNo: number, token: string) {
  if (typeof indexedDB === "undefined") return false;
  const seat = (await readSeats()).find(entry => entry.matchId === matchId && entry.seatNo === seatNo);
  if (!seat?.guest || !seat.result || seat.result.seat.outcome === "annulled") return false;
  if (!resultUrl(seat, true)) return false;
  const pending = { ...seat, claimPending: true };
  await writeSeat(pending);
  const url = resultUrl(seat, true);
  if (!url) return false;
  const response = await withDeadline(signal => fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "X-Match-Recovery-Key": seat.key },
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    signal,
  }));
  if (!response.ok) {
    if ([404, 409, 410].includes(response.status)) await writeSeat({ ...seat, claimPending: false });
    return false;
  }
  return recover(pending);
}

export function recoveredHistoryEntry(result: RecoveredMatch): MatchHistoryEntry {
  const { seat } = result;
  return {
    id: seatId({ matchId: result.matchId, seatNo: seat.seatNo }),
    matchId: result.matchId,
    seatNo: seat.seatNo,
    mode: result.mode,
    winnerRole: result.winnerRole ?? "DRAW",
    role: seat.role,
    isWinner: seat.outcome === "win",
    outcome: seat.outcome === "annulled" ? undefined : seat.outcome,
    mmrDelta: seat.profileId || seat.outcome === "draw" ? 0 : calculateMmrDelta(seat.outcome === "win"),
    durationSeconds: result.durationSeconds,
    createdAt: result.finishedAt,
  };
}

export function applyRecoveredRewards(
  base: UserProfile,
  matches: RecoveredMatch[],
  account: boolean,
  persistedMatchIds?: ReadonlySet<string>
): UserProfile {
  const seatCounts = new Map<string, number>();
  for (const match of matches) seatCounts.set(match.matchId, (seatCounts.get(match.matchId) ?? 0) + 1);
  const counted = new Set<string>();
  const ordered = [...matches].sort((first, second) => first.finishedAt.localeCompare(second.finishedAt));
  let profile = { ...base };
  for (const match of ordered) {
    const { seat } = match;
    if (seat.outcome === "annulled") continue;
    // Если матч уже зафиксирован в серверном SQLite-архиве профиля — пропускаем повторное начисление
    if (persistedMatchIds?.has(match.matchId)) continue;
    const isWin = seat.outcome === "win";
    if (isWin) profile.cash += match.matchPot ?? 0;
    // Облачная транзакция начисляет статистику, MMR, cash и XP аккаунта.
    if (account || counted.has(match.matchId)) continue;
    counted.add(match.matchId);
    profile.matchesPlayed++;
    if (seatCounts.get(match.matchId) !== 1 || seat.outcome === "draw") continue;
    profile.mmr = Math.max(100, profile.mmr + calculateMmrDelta(isWin));
    profile.rank = getLocalMatchRank(profile.mmr);
    profile.xp += isWin ? 50 : 15;
    profile.level = Math.floor(profile.xp / 100) + 1;
    profile.cash += calculateMatchCashReward(isWin);
    profile.stats = {
      wins: (profile.stats?.wins ?? 0) + Number(isWin),
      losses: (profile.stats?.losses ?? 0) + Number(!isWin),
    };
    profile.winsDetective += Number(isWin && seat.role === "DETECTIVE");
    profile.winsManiac += Number(isWin && seat.role === "KILLER");
    profile = evaluateAchievements(profile, {
      mode: match.mode,
      role: seat.role,
      isWin,
      durationSeconds: match.durationSeconds,
      isOnline: true,
      isFlawless: seat.isFlawless,
      shiftsCount: seat.shiftsCount,
    }).updatedProfile;
  }
  return profile;
}

export function mergeMatchHistory(...histories: MatchHistoryEntry[][]) {
  const entries = new Map<string, MatchHistoryEntry>();
  for (const history of histories) {
    for (const entry of history) {
      entries.set(entry.seatNo === undefined ? `legacy:${entry.id}` : seatId({ matchId: entry.matchId, seatNo: entry.seatNo }), entry);
    }
  }
  return [...entries.values()].sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}
