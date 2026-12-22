import type { GameModeType } from "../../types/game";
import { isLocalOrLanHostname } from "../../config/gateway";
import { forgetRoomGateway } from "../../config/gatewaySession";
import { rememberMatchSeat } from "../matchRecovery";
import { normalizeMorse } from "../morse";
import { safeSessionStorage } from "../storage";
import { PartyGateway } from "./gateway";

interface RoomSession {
  roomCode: string;
  clientId: string;
  authToken: string;
  hostToken?: string;
  mode: GameModeType;
  isPrivate: boolean;
}

export function readRoomSession(): RoomSession | null {
  const session = safeSessionStorage.getJSON<RoomSession | null>("mp_session", null);
  const validId = (value: unknown) => typeof value === "string" && /^[\w-]{1,128}$/.test(value);
  if (session && validId(session.roomCode) && validId(session.clientId) &&
      validId(session.authToken) && (session.hostToken === undefined || validId(session.hostToken)) &&
      typeof session.isPrivate === "boolean" &&
      ["MANIAC_VS_OPERATIVE", "THIEF_HUNT", "SECRET_SERVICE", "LINE_UP"].includes(session.mode)) {
    return session;
  }
  return null;
}

export abstract class PartySession extends PartyGateway {
  roomCode: string = "";
  morseCode: string | null = null;
  isPrivate: boolean = false;
  authToken: string | null = null;
  private hostToken: string | null = null;
  private matchIdentityToken: string | null = null;
  private matchIdentityRound: number | null = null;
  isHost: boolean = true;
  socket: WebSocket | null = null;
  protected nick: string = "Агент";
  protected mode: string = "MANIAC_VS_OPERATIVE";
  protected clientType?: string | null;
  public bet?: number;
  private recoveryGuest = false;
  activeMatchSeat: { matchId: string; seatNo: number; endpoint: string; recoveryKey: string } | null = null;

  abstract ensureConnection(): void;
  protected abstract handleNetworkOffline(): void;
  protected abstract handleNetworkOnline(): void;

  private visibilityChangeHandler: (() => void) | null = null;
  private onlineHandler: (() => void) | null = null;
  private offlineHandler: (() => void) | null = null;
  private pageshowHandler: ((event: Event) => void) | null = null;

  constructor() {
    super();
    this.setupVisibilityListener();
  }

  protected setupVisibilityListener(): void {
    if (typeof document !== "undefined" && !this.visibilityChangeHandler) {
      this.visibilityChangeHandler = () => {
        if (document.visibilityState === "hidden") {
          this.notifyBackground(true);
        } else if (document.visibilityState === "visible") {
          this.notifyBackground(false);
          this.ensureConnection();
        }
      };
      document.addEventListener("visibilitychange", this.visibilityChangeHandler);
    }
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      if (!this.onlineHandler) {
        this.onlineHandler = () => {
          this.handleNetworkOnline();
        };
        window.addEventListener("online", this.onlineHandler);
      }
      if (!this.offlineHandler) {
        this.offlineHandler = () => {
          this.handleNetworkOffline();
        };
        window.addEventListener("offline", this.offlineHandler);
      }
      if (!this.pageshowHandler) {
        this.pageshowHandler = () => {
          if (typeof document === "undefined" || document.visibilityState === "visible") {
            this.ensureConnection();
          }
        };
        window.addEventListener("pageshow", this.pageshowHandler);
      }
    }
  }

  protected teardownVisibilityListener(): void {
    if (typeof document !== "undefined" && typeof document.removeEventListener === "function" && this.visibilityChangeHandler) {
      document.removeEventListener("visibilitychange", this.visibilityChangeHandler);
      this.visibilityChangeHandler = null;
    }
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      if (this.onlineHandler) {
        window.removeEventListener("online", this.onlineHandler);
        this.onlineHandler = null;
      }
      if (this.offlineHandler) {
        window.removeEventListener("offline", this.offlineHandler);
        this.offlineHandler = null;
      }
      if (this.pageshowHandler) {
        window.removeEventListener("pageshow", this.pageshowHandler);
        this.pageshowHandler = null;
      }
    }
  }

  notifyBackground(isBackground: boolean): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(
          JSON.stringify({
            type: "CLIENT_BACKGROUNDED",
            senderClientId: this.myClientId,
            payload: { isBackground },
          })
        );
      } catch (_) {}
    }
  }

  private saveRoomSession(): void {
    if (this.clientType || !this.authToken || !this.roomCode) return;
    safeSessionStorage.setJSON("mp_session", {
      roomCode: this.roomCode, clientId: this.myClientId, mode: this.mode,
      isPrivate: this.isPrivate, authToken: this.authToken,
      ...(this.hostToken ? { hostToken: this.hostToken } : {}),
    });
  }

  protected clearRoomSession(): void {
    this.activeMatchSeat = null;
    forgetRoomGateway();
    if (!this.clientType) safeSessionStorage.removeItem("mp_session");
    if (this.roomCode) safeSessionStorage.removeItem(`crime_city_auth_${this.roomCode}`);
    this.authToken = null;
    this.hostToken = null;
  }

  protected readCredentials(roomCode: string, clientId?: string, clientType?: string) {
    const savedClientType = clientType || this.clientType;
    const saved = !savedClientType && clientId ? readRoomSession() : null;
    const restore = saved && saved.roomCode === roomCode && saved.clientId === clientId ? saved : null;
    const sameSlot = this.roomCode === roomCode && this.myClientId === clientId;
    const previousAuthToken = (sameSlot && this.authToken) || restore?.authToken ||
      (savedClientType ? safeSessionStorage.getItem(`crime_city_auth_${roomCode}`) : null);
    const previousHostToken = (sameSlot && this.hostToken) || restore?.hostToken || null;
    return { sameSlot, savedClientType, restore, previousAuthToken, previousHostToken };
  }

  protected startSession(
    credentials: ReturnType<PartySession["readCredentials"]>,
    roomCode: string,
    nickname: string,
    isHost: boolean,
    mode: string,
    clientId?: string,
    isPrivate?: boolean,
    morseCode?: string,
    bet?: number
  ): void {
    const { savedClientType, restore, previousAuthToken, previousHostToken } = credentials;
    this.activeMatchSeat = null;
    this.roomCode = roomCode;
    this.isHost = isHost;
    this.nick = nickname || "Агент";
    this.mode = mode || "MANIAC_VS_OPERATIVE";
    this.isPrivate = isPrivate ?? restore?.isPrivate ?? false;
    if (bet !== undefined) {
      this.bet = bet;
    }
    if (morseCode !== undefined) {
      this.morseCode = morseCode ? normalizeMorse(morseCode) : null;
    }
    if (savedClientType) this.clientType = savedClientType;
    this.myClientId = clientId || `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.authToken = previousAuthToken;
    this.hostToken = previousHostToken;
    if (this.authToken && savedClientType) {
      safeSessionStorage.setItem(`crime_city_auth_${roomCode}`, this.authToken);
    }
  }

  protected roomUrl(wsProtocol: string, host: string, roomCode: string): string {
    const wsUrl = new URL(`${wsProtocol}//${host}`);
    wsUrl.pathname = `/parties/main/${encodeURIComponent(roomCode)}`;
    const params = new URLSearchParams({
      clientId: this.myClientId,
      stateFormat: "single",
      nickname: this.nick,
      isHost: String(this.isHost),
      mode: this.mode,
      randomRoles: "true",
    });
    if (this.clientType) params.set("clientType", this.clientType);
    if (this.isPrivate) params.set("isPrivate", "true");
    if (this.morseCode) params.set("morse", this.morseCode);
    if (this.bet) params.set("bet", String(this.bet));
    if (this.authToken) {
      params.set("authToken", this.authToken);
      if (!this.clientType) params.set("restoreOnly", "true");
    }
    if (this.hostToken) params.set("hostToken", this.hostToken);
    wsUrl.search = params.toString();
    return wsUrl.toString();
  }

  protected updateRoomSession(data: any): void {
    if (data.status === "FINISHED" || data.state?.winner || data.type === "MATCH_OVER" ||
        data.type === "MATCH_ANNULLED" || data.type === "OPPONENT_LEFT") {
      // Сокет остаётся доступен для реванша, но F5 больше не возвращает на итоги.
      safeSessionStorage.removeItem("mp_session");
    } else if (data.type === "ROOM_STATUS" &&
        (data.status === "WAITING" || data.status === "READY_TO_START" || data.status === "PLAYING")) {
      if (data.mode) this.mode = data.mode;
      this.saveRoomSession();
    }
  }

  protected resetMatchIdentity(): void {
    this.matchIdentityRound = null;
  }

  setMatchIdentityToken(token: string | null, guest = !token): void {
    this.recoveryGuest = guest;
    if (this.matchIdentityToken === token) return;
    this.matchIdentityToken = token;
    this.sendMatchIdentity();
  }

  private sendMatchIdentity(): void {
    const socket = this.socket;
    if (this.matchIdentityRound === null || !socket || socket.readyState !== WebSocket.OPEN) return;
    const url = new URL(socket.url);
    const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const isPrivateLan = isLocalOrLanHostname(url.hostname);
    const isLocalStandaloneToken =
      this.matchIdentityToken === null || this.matchIdentityToken.startsWith("local_tok_");
    if (url.protocol !== "wss:" && !isLoopback && !(isPrivateLan && isLocalStandaloneToken)) return;
    try {
      socket.send(JSON.stringify({
        type: "MATCH_IDENTITY",
        round: this.matchIdentityRound,
        token: this.matchIdentityToken,
      }));
    } catch {
      // The next connection will receive a new identity request.
    }
  }

  protected handleCredentials(ws: WebSocket, data: any): boolean {
    if (data.type === "AUTH_TOKEN" && data.authToken) {
      this.authToken = data.authToken;
      if (!this.clientType) {
        if (data.hostToken) this.hostToken = data.hostToken;
        this.saveRoomSession();
      } else if (this.roomCode) {
        safeSessionStorage.setItem(`crime_city_auth_${this.roomCode}`, data.authToken);
      }
      return true;
    }

    if (data.type === "MATCH_IDENTITY_REQUEST" && Number.isSafeInteger(data.round) && data.round >= 0) {
      if (this.socket === ws) {
        this.matchIdentityRound = data.round;
        this.sendMatchIdentity();
      }
      return true;
    }

    if (data.type === "MATCH_RECOVERY") {
      if (this.socket === ws && typeof data.matchId === "string" &&
          /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.matchId) &&
          Number.isInteger(data.seatNo) && data.seatNo >= 0 && data.seatNo <= 99 &&
          typeof data.key === "string" && /^[A-Za-z0-9_-]{43}$/.test(data.key)) {
        const endpoint = new URL(ws.url);
        endpoint.protocol = endpoint.protocol === "wss:" ? "https:" : "http:";
        this.activeMatchSeat = {
          matchId: data.matchId, seatNo: data.seatNo, endpoint: endpoint.origin, recoveryKey: data.key,
        };
        void rememberMatchSeat({
          endpoint: endpoint.origin,
          matchId: data.matchId,
          seatNo: data.seatNo,
          key: data.key,
          guest: typeof data.guest === "boolean" ? data.guest : this.recoveryGuest,
        }).catch(() => {});
      }
      return true;
    }
    return false;
  }
}
