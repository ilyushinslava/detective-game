import { MAX_ONLINE_AGENTS } from "../constants/gameRules";
import type {
  MatchIdentity,
  MatchResult,
  MatchResultStore,
  MatchSeatClaim,
  RecoveredMatch,
  VerifyMatchIdentity,
} from "./matchResults";

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const ALLOWED_FORMATS = new Set(["standalone_online", "standalone_rematch"]);
const ALLOWED_MODES = new Set(["MANIAC_VS_OPERATIVE", "THIEF_HUNT", "SECRET_SERVICE", "LINE_UP"]);
const ALLOWED_ROLES = new Set(["DETECTIVE", "KILLER", "SPY"]);
const ALLOWED_REASONS = new Set([
  "GAME_COMPLETED",
  "TURN_TIMEOUT",
  "OPPONENT_ABANDONED",
  "ACCUSATION",
  "ACCUSATIONS_EXHAUSTED",
  "TIE_BREAK_PENALTIES",
  "TIE_BREAK_CANDIDATES",
  "TIE_BREAK_DRAW",
]);
const TRANSIENT_PG_CODES = new Set(["40001", "40P01"]);
const RPC_PATH = "/rest/v1/rpc/record_trusted_match_result";

interface QueueTransaction {
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  getAlarm(): Promise<number | null>;
  setAlarm(time: number): Promise<void>;
}

export interface PartykitRoomStorage {
  transaction?<T>(fn: (tx: QueueTransaction) => Promise<T>): Promise<T>;
  list?<T>(options: { prefix: string; limit: number }): Promise<Map<string, T>>;
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

export interface PartykitSupabaseEnvConfig {
  url?: string;
  publicKey?: string;
  serviceRoleKey?: string;
}

interface StoredMatchRecord {
  result: Omit<MatchResult, "seats"> & {
    seats: Array<Omit<MatchResult["seats"][number], "profileId">>;
  };
  owners: Record<string, string>;
  delivered?: boolean;
  attempts?: number;
  rejected?: boolean;
}

function readEnvString(env: Record<string, unknown> | null | undefined, keys: readonly string[]): string | undefined {
  if (!env) return undefined;
  for (const key of keys) {
    const raw = env[key];
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function normalizeSupabaseUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]");
    if ((!isHttps && !isLocalHttp) || parsed.username || parsed.password || parsed.search || parsed.hash) {
      return undefined;
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}

export function resolvePartykitSupabaseEnv(env?: Record<string, unknown> | null): PartykitSupabaseEnvConfig {
  const serverUrl = normalizeSupabaseUrl(readEnvString(env, ["SUPABASE_URL"]));
  const url = serverUrl ?? normalizeSupabaseUrl(readEnvString(env, ["VITE_SUPABASE_URL"]));
  const publicKey = readEnvString(env, ["SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY", "SUPABASE_PUBLIC_KEY"]);
  const serviceRoleKey = serverUrl && readEnvString(env, ["SUPABASE_SERVICE_ROLE_KEY"]);
  return { url, publicKey, serviceRoleKey };
}

function decodeBase64UrlToString(segment: string): string | null {
  try {
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return atob(padded);
  } catch {
    return null;
  }
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  if (!JWT_RE.test(token)) return null;
  const parts = token.split(".");
  const json = decodeBase64UrlToString(parts[1]);
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isServiceRoleKey(key: string): boolean {
  const payload = decodeJwtPayload(key);
  return payload?.role === "service_role";
}

function isPublicSupabaseKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  const payload = decodeJwtPayload(key);
  return payload?.role === "anon";
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Чистый синхронный SHA-256 без node:crypto для Edge/Workers runtime. */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

function buildTrustedMatchPayload(
  result: StoredMatchRecord["result"],
  owners: Record<string, string>
): Record<string, unknown> | null {
  const { matchId, format, mode, reason, startedAt, finishedAt, durationSeconds, winnerRole, seats } = result;
  if (!startedAt || !format) return null;
  const start = Date.parse(startedAt);
  const finish = Date.parse(finishedAt);
  if (
    !UUID_RE.test(matchId) ||
    !ALLOWED_FORMATS.has(format) ||
    !ALLOWED_MODES.has(mode) ||
    !ALLOWED_REASONS.has(reason) ||
    !Number.isFinite(start) ||
    !Number.isFinite(finish) ||
    finish < start ||
    new Date(start).toISOString() !== startedAt ||
    new Date(finish).toISOString() !== finishedAt ||
    durationSeconds !== Math.floor((finish - start) / 1000) ||
    durationSeconds > 2147483647 ||
    !Array.isArray(seats) || seats.some(seat => !seat)
  ) {
    return null;
  }

  if (seats.length !== 2) {
    if (mode !== "SECRET_SERVICE" || seats.length < 3 || seats.length > MAX_ONLINE_AGENTS ||
        !winnerRole || !ALLOWED_ROLES.has(winnerRole)) return null;
    const ordered = [...seats].sort((a, b) => a.seatNo - b.seatNo);
    const profiles = ordered.map(s => owners[String(s.seatNo)]);
    const winners = ordered.filter(s => s.outcome === "win").length;
    if (!winners || winners === ordered.length || (winners > 1 && reason !== "OPPONENT_ABANDONED") ||
        ordered.some((s, i) => s.seatNo !== i || !UUID_RE.test(profiles[i]) ||
          !ALLOWED_ROLES.has(s.role) || !["win", "loss"].includes(s.outcome))) return null;
    return {
      p_match_id: matchId, p_format: format, p_mode: mode, p_finish_reason: reason,
      p_started_at: startedAt, p_finished_at: finishedAt, p_duration_seconds: durationSeconds,
      p_profiles: profiles, p_roles: ordered.map(s => s.role), p_outcomes: ordered.map(s => s.outcome),
    };
  }

  const seat0 = seats.find((seat) => seat.seatNo === 0);
  const seat1 = seats.find((seat) => seat.seatNo === 1);
  if (!seat0 || !seat1 || !ALLOWED_ROLES.has(seat0.role) || !ALLOWED_ROLES.has(seat1.role)) {
    return null;
  }

  const profile0 = owners["0"];
  const profile1 = owners["1"];
  if (!profile0 || !profile1 || !UUID_RE.test(profile0) || !UUID_RE.test(profile1)) {
    return null;
  }

  if (winnerRole === "DRAW") {
    if (reason === "OPPONENT_ABANDONED" || seat0.outcome !== "draw" || seat1.outcome !== "draw") {
      return null;
    }
  } else {
    const winner = seat0.outcome === "win" ? seat0 : seat1.outcome === "win" ? seat1 : null;
    const loser = winner ? (winner.seatNo === 0 ? seat1 : seat0) : null;
    if (
      reason === "TIE_BREAK_DRAW" ||
      !winnerRole ||
      !ALLOWED_ROLES.has(winnerRole) ||
      !winner ||
      !loser ||
      loser.outcome !== "loss"
    ) {
      return null;
    }
  }

  return {
    p_match_id: matchId,
    p_format: format,
    p_mode: mode,
    p_finish_reason: reason,
    p_started_at: startedAt,
    p_finished_at: finishedAt,
    p_duration_seconds: durationSeconds,
    p_winning_seat: winnerRole === "DRAW" ? null : seat0.outcome === "win" ? 0 : 1,
    p_profile_0: profile0,
    p_role_0: seat0.role,
    p_outcome_0: seat0.outcome,
    p_profile_1: profile1,
    p_role_1: seat1.role,
    p_outcome_1: seat1.outcome,
  };
}

export function createPartykitSupabaseIdentityVerifier(options: {
  url?: string;
  publicKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): VerifyMatchIdentity | undefined {
  const projectUrl = normalizeSupabaseUrl(options.url);
  const publicKey = options.publicKey?.trim();
  if (!projectUrl || !publicKey || !isPublicSupabaseKey(publicKey)) {
    return undefined;
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 2500;
  const userEndpoint = `${projectUrl}/auth/v1/user`;

  return async (token: string, signal?: AbortSignal): Promise<MatchIdentity> => {
    if (typeof token !== "string" || token.length > 8192) return { status: "invalid" };
    const claims = decodeJwtPayload(token);
    if (!claims) return { status: "invalid" };

    const expSeconds = typeof claims.exp === "number" && Number.isSafeInteger(claims.exp) ? claims.exp : null;
    if (expSeconds !== null && expSeconds * 1000 <= Date.now()) {
      return { status: "invalid" };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const response = await fetchFn(userEndpoint, {
        method: "GET",
        headers: {
          apikey: publicKey,
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: controller.signal,
        redirect: "error",
      });

      if (response.status === 401 || response.status === 403) {
        return { status: "invalid" };
      }
      if (response.status >= 500 || response.status === 429) {
        return { status: "unavailable" };
      }
      if (!response.ok) {
        return { status: "invalid" };
      }

      const user = (await response.json()) as { id?: unknown; is_anonymous?: unknown } | null;
      if (!user || typeof user.id !== "string" || !UUID_RE.test(user.id)) {
        return { status: "invalid" };
      }
      if (user.is_anonymous !== false) {
        return { status: "guest" };
      }

      const expiresAt = expSeconds !== null ? expSeconds * 1000 : Date.now() + 5 * 60_000;
      return {
        status: "verified",
        profileId: user.id.toLowerCase(),
        expiresAt,
      };
    } catch {
      return { status: "unavailable" };
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onExternalAbort);
    }
  };
}

export function createPartykitSupabaseMatchStore(options: {
  url?: string;
  serviceRoleKey?: string;
  storage?: PartykitRoomStorage;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): (MatchResultStore & { drain(): Promise<void> }) | undefined {
  const projectUrl = normalizeSupabaseUrl(options.url);
  const rawServiceRoleKey = options.serviceRoleKey?.trim();
  if (!projectUrl || !rawServiceRoleKey || !isServiceRoleKey(rawServiceRoleKey)) {
    return undefined;
  }
  const serviceRoleKey: string = rawServiceRoleKey;

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const rpcEndpoint = `${projectUrl}${RPC_PATH}`;
  const memory = new Map<string, StoredMatchRecord>();
  const storageKey = (matchId: string) => `match_result:${matchId}`;

  const storage = options.storage;
  const durable = storage?.transaction && storage.list;
  const locks = new Map<string, Promise<unknown>>();
  function serial<T>(id: string, work: () => Promise<T>): Promise<T> {
    const next = (locks.get(id) ?? Promise.resolve()).then(work, work);
    locks.set(id, next);
    return next.finally(() => {
      if (locks.get(id) === next) locks.delete(id);
    });
  }

  async function readRecord(id: string) {
    // A failed read must never be treated as an empty slot.
    return storage ? storage.get<StoredMatchRecord>(storageKey(id)) : memory.get(id);
  }

  async function writeRecord(id: string, record: StoredMatchRecord, previousJob?: string) {
    if (!storage) {
      memory.set(id, record);
      return;
    }
    if (!durable) return storage.put(storageKey(id), record);
    await storage.transaction!(async tx => {
      await tx.put(storageKey(id), record);
      if (previousJob) await tx.delete(previousJob);
      if (record.delivered || record.rejected || !buildTrustedMatchPayload(record.result, record.owners)) return;
      const attempts = record.attempts ?? 0;
      const due = Date.now() + (attempts ? Math.min(300_000, 1000 * 2 ** (attempts - 1)) : 1);
      await tx.put("delivery:" + String(due).padStart(16, "0") + ":" + id, id);
      if ((await tx.getAlarm() ?? Infinity) > due) await tx.setAlarm(due);
    });
  }

  async function drain() {
    if (!storage || !durable) return;
    // Keep batches bounded. A crash before acknowledgement replays the same RPC UUID.
    const jobs = await storage.list!<string>({ prefix: "delivery:", limit: 8 });
    await Promise.all([...jobs].map(([job, id]) => serial(id, async () => {
      if (Number(job.split(":")[1]) > Date.now()) return;
      const record = await readRecord(id);
      if (!record) throw new Error("Missing match for delivery");
      if (!record.delivered && !record.rejected) {
        record.attempts = (record.attempts ?? 0) + 1;
        await deliverTrustedResult(record);
      }
      await writeRecord(id, record, job);
    })));
    const [first] = (await storage.list!({ prefix: "delivery:", limit: 1 })).keys();
    if (first) await storage.transaction!(async tx => {
      const due = Math.max(Date.now() + 1, Number(first.split(":")[1]));
      if ((await tx.getAlarm() ?? Infinity) > due) await tx.setAlarm(due);
    });
  }

  async function deliverTrustedResult(record: StoredMatchRecord): Promise<boolean> {
    if (record.delivered) return true;
    const payload = buildTrustedMatchPayload(record.result, record.owners);
    if (!payload) return false;

    for (let attempt = 0; attempt < (durable ? 1 : 2); attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const target = payload.p_profiles ? projectUrl + "/rest/v1/rpc/record_trusted_agent_result" : rpcEndpoint;
        const response = await fetchFn(target, {
          method: "POST",
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
          redirect: "manual",
        });

        const text = await response.text();
        let data: unknown;
        try {
          data = JSON.parse(text);
        } catch {
          data = undefined;
        }

        if (response.ok && (data === "recorded" || data === "already_recorded")) {
          record.delivered = true;
          if (!durable) await writeRecord(record.result.matchId, record);
          return true;
        }

        const pgCode = typeof (data as { code?: unknown } | undefined)?.code === "string"
          ? (data as { code: string }).code
          : "";
        const retryable =
          response.status >= 500 ||
          response.status === 408 ||
          response.status === 425 ||
          response.status === 429 ||
          (pgCode === "23503" && (data as { message?: string }).message === "trusted_match_profile_missing") ||
          TRANSIENT_PG_CODES.has(pgCode);

        if (!retryable) {
          record.rejected = true;
          console.warn(`[PartyKit Supabase] Match ${record.result.matchId} RPC rejected (HTTP ${response.status}).`);
          return false;
        }
      } catch {
        if (attempt === 1) {
          console.warn(`[PartyKit Supabase] Match ${record.result.matchId} RPC delivery failed after retries.`);
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    return false;
  }

  function extractRecovered(record: StoredMatchRecord, seatNo: number, key: string): RecoveredMatch | null {
    const seat = record.result.seats.find((entry) => entry.seatNo === seatNo);
    if (!seat || !constantTimeEqual(seat.keyHash, sha256Hex(key))) {
      return null;
    }
    const { seats: _seats, startedAt: _startedAt, format: _format, ...base } = record.result;
    const { keyHash: _keyHash, ...publicSeat } = seat;
    const owner = record.owners[String(seatNo)];
    return {
      ...base,
      seat: owner ? { ...publicSeat, profileId: owner } : publicSeat,
    };
  }

  return {
    createMatchId(): string {
      return crypto.randomUUID();
    },

    createCredentials(): { key: string; keyHash: string } {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      const key = encodeBase64Url(bytes);
      return { key, keyHash: sha256Hex(key) };
    },

    drain,
    finalize(result: MatchResult) {
      return serial(result.matchId, async () => {
        const existing = await readRecord(result.matchId);
        if (existing) {
          if (!durable && !existing.delivered) {
            await deliverTrustedResult(existing);
          }
          return;
        }

        const owners: Record<string, string> = {};
        const seats = result.seats.map(({ profileId, ...seat }) => {
          if (profileId && UUID_RE.test(profileId)) {
            owners[String(seat.seatNo)] = profileId.toLowerCase();
          }
          return seat;
        });

        const record: StoredMatchRecord = {
          result: { ...result, seats },
          owners,
          delivered: false,
        };

        await writeRecord(result.matchId, record);
        if (!durable) await deliverTrustedResult(record);
      });
    },

    async recover(matchId: string, seatNo: number, key: string): Promise<RecoveredMatch | null> {
      const record = await readRecord(matchId);
      if (!record) return null;
      return extractRecovered(record, seatNo, key);
    },

    async claim(matchId: string, seatNo: number, key: string, profileId: string): Promise<MatchSeatClaim> {
      if (!UUID_RE.test(profileId)) return "not_found";
      return serial<MatchSeatClaim>(matchId, async () => {
        const record = await readRecord(matchId);
        if (!record || !extractRecovered(record, seatNo, key)) {
          return "not_found";
        }
        const normalizedProfile = profileId.toLowerCase();
        const seatKey = String(seatNo);
        const existingOwner = record.owners[seatKey];
        if (existingOwner) {
          return existingOwner === normalizedProfile ? "already_bound" : "conflict";
        }

        record.owners[seatKey] = normalizedProfile;
        await writeRecord(matchId, record);
        if (!durable) await deliverTrustedResult(record);
        return "bound";
      });
    },
  };
}

export function createPartykitSupabaseAdapters(
  env?: Record<string, unknown> | null,
  storage?: PartykitRoomStorage
): { resultStore?: MatchResultStore & { drain(): Promise<void> }; verifyIdentity?: VerifyMatchIdentity } {
  const config = resolvePartykitSupabaseEnv(env);
  if (!config.url) return {};

  const verifyIdentity = createPartykitSupabaseIdentityVerifier({
    url: config.url,
    publicKey: config.publicKey,
  });

  const resultStore = createPartykitSupabaseMatchStore({
    url: config.url,
    serviceRoleKey: config.serviceRoleKey,
    storage,
  });

  return { resultStore, verifyIdentity };
}
