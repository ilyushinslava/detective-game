import { getServerByName, routePartykitRequest, Server, type Connection, type ConnectionContext } from "partyserver";
import GameRoomServer, { EMPTY_ROOM_MS } from "./index";
import { createPartykitSupabaseAdapters } from "./partykitSupabase";
import LobbyServer, { listNetworkRooms } from "./lobby";
import MatchmakerServer from "./matchmaker";
import { buildCorsHeaders, buildPreflightResponse, isOriginAllowed, resolveAllowedOrigins } from "./cors";

type Env = {
  Main: DurableObjectNamespace<Main>;
  Lobby: DurableObjectNamespace<Lobby>;
  Matchmaker: DurableObjectNamespace<Matchmaker>;
  ALLOWED_ORIGINS?: string;
};

const HUB = "main";
const ORIGINAL_PATH = "x-game-path";

function originalRequest(request: Request) {
  const url = new URL(request.url);
  url.pathname = request.headers.get(ORIGINAL_PATH)!;
  return new Request(url, request);
}

type Table = {
  game: GameRoomServer;
  sockets: Map<string, Connection>;
  cleanup?: ReturnType<typeof setTimeout>;
};

// Реестры Морзе и приватных приглашений синхронные. Все столы живут
// в одном объекте, но рассылки ядра видят только сокеты своего стола.
export class Main extends Server<Env> {
  private tables = new Map<string, Table>();
  private seats = new Map<string, string>();
  private lobby = new LobbyServer({ env: this.env });
  // API and tables share the same per-match lock and durable outbox.
  private adapters = createPartykitSupabaseAdapters(this.env, this.ctx.storage);
  private api = new GameRoomServer({ id: HUB, env: this.env }, this.adapters.resultStore, this.adapters.verifyIdentity);

  async checkStorage() {
    this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_schema LIMIT 1").toArray();
  }

  async onAlarm() {
    await this.adapters.resultStore?.drain();
  }

  static onBeforeConnect(request: Request, env: Env) {
    const origin = request.headers.get("Origin");
    if (origin && origin !== new URL(request.url).origin && !isOriginAllowed(origin, resolveAllowedOrigins(env))) {
      return new Response("Forbidden Origin", { status: 403 });
    }
  }

  onRequest(request: Request) {
    return this.api.onRequest(originalRequest(request));
  }

  lobbyRequest(request: Request) {
    return this.lobby.onRequest(request);
  }

  lobbyRooms() {
    return listNetworkRooms();
  }

  onConnect(conn: Connection, ctx: ConnectionContext) {
    const request = originalRequest(ctx.request);
    const id = decodeURIComponent(new URL(request.url).pathname.split("/").pop()!);
    let table = this.tables.get(id);
    if (!table) {
      const sockets = new Map<string, Connection>();
      const game = new GameRoomServer({
        id, watchHeartbeat: true, env: this.env, storage: this.ctx.storage, getConnections: () => sockets.values(),
      }, this.adapters.resultStore, this.adapters.verifyIdentity);
      table = { game, sockets };
      this.tables.set(id, table);
    }
    clearTimeout(table.cleanup);
    table.cleanup = undefined;
    table.sockets.set(conn.id, conn);
    this.seats.set(conn.id, id);
    // Проверка authToken требует состояния стола и выполняется в общем ядре.
    table.game.onConnect(conn, { request });
  }

  onMessage(sender: Connection, message: string | ArrayBuffer) {
    const id = this.seats.get(sender.id);
    if (id && typeof message === "string") this.tables.get(id)?.game.onMessage(message, sender);
  }

  onClose(conn: Connection) {
    const id = this.seats.get(conn.id);
    if (!id) return;
    this.seats.delete(conn.id);
    const table = this.tables.get(id);
    if (!table) return;
    table.sockets.delete(conn.id);
    table.game.onClose(conn);
    if (!table.sockets.size) {
      const cleanup = () => {
        if (table.sockets.size || this.tables.get(id) !== table) return;
        if (table.game.hasPendingResult) {
          table.cleanup = setTimeout(cleanup, EMPTY_ROOM_MS);
          return;
        }
        table.game.dispose();
        this.tables.delete(id);
      };
      table.cleanup = setTimeout(cleanup, EMPTY_ROOM_MS);
    }
  }
}

export class Lobby extends Server<Env> {
  async onRequest(request: Request) {
    const main = await getServerByName(this.env.Main, HUB);
    return main.lobbyRequest(originalRequest(request));
  }

  async onConnect(conn: Connection) {
    const main = await getServerByName(this.env.Main, HUB);
    const rooms = await main.lobbyRooms();
    conn.send(JSON.stringify({ type: "LOBBY_ROOMS_UPDATE", payload: { rooms } }));
  }
}

export class Matchmaker extends Server<Env> {
  private queue = new MatchmakerServer({ env: this.env, id: this.name });
  onRequest(request: Request) { return this.queue.onRequest(request); }
  onConnect(conn: Connection) { this.queue.onConnect(conn); }
  onClose(conn: Connection) { this.queue.onClose(conn); }
  onMessage(sender: Connection, message: string | ArrayBuffer) {
    if (typeof message === "string") this.queue.onMessage(message, sender);
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/health" && request.method === "OPTIONS") {
      return buildPreflightResponse(request, resolveAllowedOrigins(env))!;
    }
    if (path === "/health" && (request.method === "GET" || request.method === "HEAD")) {
      let ok = false;
      try {
        const main = await getServerByName(env.Main, HUB);
        await main.checkStorage();
        ok = true;
      } catch {
        // Не раскрываем детали ошибки хранилища публичному клиенту.
      }
      return new Response(request.method === "HEAD" ? null : JSON.stringify({ ok }), {
        status: ok ? 200 : 503,
        headers: {
          ...buildCorsHeaders(request.headers.get("Origin"), resolveAllowedOrigins(env)),
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }
    const match = path.match(/^\/(?:party|parties\/(main|lobby|matchmaker))\/([^/]+)(\/.*)?$/);
    if (!match) return new Response("Not found", { status: 404 });
    const party = match[1] || "main";
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      if (match[3] || /%2f|%5c/i.test(match[2])) return new Response("Invalid room", { status: 400 });
      try { decodeURIComponent(match[2]); } catch { return new Response("Invalid room", { status: 400 }); }
    }
    url.pathname = `/parties/${party}/${party === "main" ? HUB : match[2]}`;
    // Идентификатор транспорта должен быть уникален даже между столами.
    url.searchParams.delete("_pk");
    const routed = new Request(url, request);
    routed.headers.set(ORIGINAL_PATH, path);
    return await routePartykitRequest(routed, env, {
      onBeforeConnect: (req) => Main.onBeforeConnect(req, env),
    }) ?? new Response("Not found", { status: 404 });
  },
};
