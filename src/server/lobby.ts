import { DEFAULT_BET } from "../constants/gameRules";
// src/server/lobby.ts
import { normalizeMorse } from "../utils/morse";
import type { MorseCandidate } from "../types/multiplayer";
import type { RoomContext } from "./roomBroadcast";
import { buildCorsHeaders, buildPreflightResponse, resolveAllowedOrigins } from "./cors";
import { SlidingWindowRateLimiter, getClientIpFromRequest } from "./rateLimit";

export type { MorseCandidate };

export interface PublicRoomMeta {
  roomCode: string;
  morseCode?: string;
  mode: string;
  hostName: string;
  status: string;
  playersCount: number;
  maxPlayers: number;
  bet?: number;
  isPrivate?: boolean;
  isTvParty?: boolean;
  privateJoinId?: string;
  updatedAt?: number;
}

export const STALE_ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 60_000;
let lastLobbyPruneAt = 0;

// Global shared registries for in-memory and standalone fallback
const g = globalThis as any;
export const publicRoomsRegistry: Map<string, PublicRoomMeta> =
  g.__ps_publicRoomsRegistry || (g.__ps_publicRoomsRegistry = new Map());
export const morseToRoomRegistry: Map<string, string> =
  g.__ps_morseToRoomRegistry || (g.__ps_morseToRoomRegistry = new Map());
export const morseToRoomsRegistry: Map<string, Set<string>> =
  g.__ps_morseToRoomsRegistry || (g.__ps_morseToRoomsRegistry = new Map());
export const roomToMorseRegistry: Map<string, string> =
  g.__ps_roomToMorseRegistry || (g.__ps_roomToMorseRegistry = new Map());

// P0-1: Единые хелперы маскирования приватных комнат.
// Приватные комнаты не должны раскрывать roomCode и morseCode в публичных ответах.
export function maskPrivateRoomMeta(room: PublicRoomMeta): Partial<PublicRoomMeta> {
  if (!room.isPrivate) return room;
  const { roomCode: _roomCode, morseCode: _morseCode, ...rest } = room;
  return rest;
}

/** После выхода игрока объявление могло исчезнуть вместе с началом матча. */
export function restoreWaitingListing(ctx: RoomContext): void {
  if (ctx.isTvParty) return;
  const players = Object.values(ctx.state.players);
  const host = players.find((player) => player.isHost) ?? players[0];
  const roomCode = ctx.getRoomCode();
  const isPrivate = Boolean(ctx.state.isPrivate);
  publicRoomsRegistry.set(roomCode, {
    roomCode,
    morseCode: ctx.getMorseCode(),
    mode: ctx.state.mode,
    hostName: host?.nickname || "Хост",
    status: "WAITING",
    playersCount: players.length,
    maxPlayers: ctx.getMaxPlayersForMode(ctx.state.mode),
    bet: ctx.state.bet ?? DEFAULT_BET,
    isPrivate,
    privateJoinId: isPrivate ? (publicRoomsRegistry.get(roomCode)?.privateJoinId ?? crypto.randomUUID()) : undefined,
    updatedAt: Date.now(),
  });
}

export function refreshHostListing(ctx: RoomContext, connectionId: string): void {
  const listing = publicRoomsRegistry.get(ctx.getRoomCode());
  if (!listing) return;
  const hostActive = ctx.isTvParty
    ? Object.values(ctx.state.tvDisplays).some(tv => tv.connectionId === connectionId)
    : Object.values(ctx.state.players).some(p => p.isHost && !p.isDisconnected && p.connectionId === connectionId);
  if (hostActive) listing.updatedAt = Date.now();
}

function searchable(meta?: PublicRoomMeta): meta is PublicRoomMeta {
  return !!meta && typeof meta.isPrivate === "boolean" &&
    (meta.updatedAt === undefined || Date.now() - meta.updatedAt <= STALE_ROOM_TTL_MS) &&
    (meta.isTvParty === true || meta.status === "WAITING" || meta.status === "READY_TO_START");
}

export function pruneStaleRooms(
  now: number = Date.now(),
  ttlMs: number = STALE_ROOM_TTL_MS
): number {
  let removed = 0;
  for (const [roomCode, meta] of Array.from(publicRoomsRegistry.entries())) {
    if (typeof meta.updatedAt !== "number") {
      meta.updatedAt = now;
      continue;
    }
    if (now - meta.updatedAt > ttlMs) {
      unregisterRoom(roomCode);
      removed++;
    }
  }
  lastLobbyPruneAt = now;
  return removed;
}

function maybePruneStaleRooms(now: number = Date.now()): void {
  if (now - lastLobbyPruneAt >= PRUNE_INTERVAL_MS) {
    pruneStaleRooms(now);
  }
}

export function listNetworkRooms(waitingOnly = false): Partial<PublicRoomMeta>[] {
  maybePruneStaleRooms();
  return Array.from(publicRoomsRegistry.values())
    .filter((room) => searchable(room) && !room.isTvParty && (!waitingOnly || room.status === "WAITING"))
    .map(maskPrivateRoomMeta);
}

export function maskPrivateMorseCandidate(
  candidate: MorseCandidate
): Partial<MorseCandidate> {
  if (!candidate.isPrivate) return candidate;
  const { roomCode: _roomCode, ...rest } = candidate;
  return rest;
}

export function generateUniqueMorseCode(
  existingCodes: Set<string> | Map<string, any> = morseToRoomRegistry
): string | undefined {
  const candidates: string[] = [];
  // Ровно 128 комбинаций из 7 символов (TASK: 7-значный Морзе как единый стандарт)
  for (let i = 0; i < 128; i++) {
    candidates.push(
      i.toString(2).padStart(7, "0").replace(/0/g, ".").replace(/1/g, "-")
    );
  }

  // Перемешивание кандидатов
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  for (const c of candidates) {
    if (!existingCodes.has(c)) {
      return c;
    }
  }

  return undefined;
}

export function resolveRoomsByMorse(morse: string): MorseCandidate[] {
  maybePruneStaleRooms();
  const norm = normalizeMorse(morse);
  if (!norm) return [];

  const candidates: MorseCandidate[] = [];
  const codes = new Set(morseToRoomsRegistry.get(norm));
  const legacyCode = morseToRoomRegistry.get(norm);
  if (legacyCode) codes.add(legacyCode);
  for (const code of codes) {
    const meta = publicRoomsRegistry.get(code);
    if (!searchable(meta) || meta.roomCode !== code || roomToMorseRegistry.get(code) !== norm ||
        (meta.morseCode && meta.morseCode !== norm)) continue;
    const { hostName, mode, status, playersCount, maxPlayers, isPrivate } = meta;
    candidates.push({ roomCode: code, hostName, mode, status, playersCount, maxPlayers, isPrivate });
  }
  return candidates;
}

export function resolveRoomByMorse(morse: string): string | null {
  const candidates = resolveRoomsByMorse(morse);
  return candidates.length > 0 ? candidates[0].roomCode : null;
}

export function resolveRoomByPin(pin: string): string | null {
  maybePruneStaleRooms();
  const clean = String(pin || "").trim();
  if (!clean) return null;
  const meta = publicRoomsRegistry.get(clean);
  return searchable(meta) && meta.roomCode === clean ? clean : null;
}

export function unregisterRoom(roomCode: string): void {
  const morse = roomToMorseRegistry.get(roomCode);
  if (morse) {
    const set = morseToRoomsRegistry.get(morse);
    if (set) {
      set.delete(roomCode);
      if (set.size === 0) {
        morseToRoomsRegistry.delete(morse);
      }
    }
    if (morseToRoomRegistry.get(morse) === roomCode) {
      morseToRoomRegistry.delete(morse);
    }
    roomToMorseRegistry.delete(roomCode);
  }
  publicRoomsRegistry.delete(roomCode);
}

export default class LobbyServer {
  room: any;
  private resolveRateLimiter = new SlidingWindowRateLimiter(10, 10_000);

  constructor(room: any) {
    this.room = room;
  }

  async onRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const action = url.searchParams.get("action");

    // SEC-ENV-02: cross-origin разрешён только доверенным origins (ALLOWED_ORIGINS).
    const allowedOrigins = resolveAllowedOrigins(
      ((this as any).env ?? (this.room as any)?.env ?? null) as Record<string, unknown> | null
    );
    const preflightResponse = buildPreflightResponse(req, allowedOrigins);
    if (preflightResponse) return preflightResponse;

    const corsHeaders = buildCorsHeaders(req.headers.get("origin"), allowedOrigins);

    if (action === "list" || url.pathname.endsWith("/rooms")) {
      const rooms = listNetworkRooms();
      return new Response(JSON.stringify(rooms), {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "resolve") {
      const clientIp = getClientIpFromRequest(req);
      if (!this.resolveRateLimiter.allow(clientIp)) {
        return new Response(
          JSON.stringify({ ok: false, error: "RATE_LIMITED" }),
          { status: 429, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      const morse = url.searchParams.get("morse");
      const pin = url.searchParams.get("pin");

      if (morse) {
        const candidates = resolveRoomsByMorse(morse);
        if (candidates.length === 1) {
          const single = candidates[0];
          const base = {
            ok: true,
            disambiguation: false,
            hostName: single.hostName,
            status: single.status,
            mode: single.mode,
            playersCount: single.playersCount,
            maxPlayers: single.maxPlayers,
          };
          // Приватная комната: подтверждаем резолв, но не раскрываем секретные коды.
          const payload = single.isPrivate
            ? { ...base, isPrivate: true }
            : { ...base, roomCode: single.roomCode, morseCode: morse };
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        } else if (candidates.length > 1) {
          return new Response(
            JSON.stringify({
              ok: true,
              disambiguation: true,
              morseCode: candidates.some((c) => c.isPrivate) ? undefined : morse,
              candidates: candidates.map(maskPrivateMorseCandidate),
            }),
            { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
          );
        } else {
          return new Response(
            JSON.stringify({ ok: false, error: "ROOM_NOT_FOUND" }),
            { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } }
          );
        }
      }

      if (pin) {
        const resolved = resolveRoomByPin(pin);
        if (resolved) {
          const meta = publicRoomsRegistry.get(resolved)!;
          const morseCode = roomToMorseRegistry.get(resolved);
          const base = {
            ok: true,
            disambiguation: false,
            hostName: meta?.hostName || "Хост",
            status: meta?.status || "WAITING",
            mode: meta?.mode || "MANIAC_VS_OPERATIVE",
            playersCount: meta?.playersCount || 0,
            maxPlayers: meta.maxPlayers,
          };
          // Приватная комната: не отражаем обратно roomCode/morseCode.
          const payload = meta?.isPrivate
            ? { ...base, isPrivate: true }
            : { ...base, roomCode: resolved, morseCode: morseCode || null };
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        } else {
          return new Response(
            JSON.stringify({ ok: false, error: "ROOM_NOT_FOUND" }),
            { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } }
          );
        }
      }
    }

    return new Response(
      JSON.stringify({ error: "Invalid action" }),
      { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }

  onConnect(conn: any): void {
    // Broadcast active rooms status to newly connected lobby client
    const rooms = listNetworkRooms();
    try {
      conn.send(JSON.stringify({ type: "LOBBY_ROOMS_UPDATE", payload: { rooms } }));
    } catch (_) {}
  }
}
