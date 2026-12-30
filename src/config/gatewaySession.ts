import { GAME_CONFIG } from "./gameConfig";
import { cloudGateways, DEFAULT_GATEWAY, firstLiveGateway, isLocalOrLanHostname, parseGateway } from "./gateway";
import { safeLocalStorage, safeSessionStorage } from "../utils/storage";

const preferenceKey = "ws_gateway";
const roomKey = "ws_room_gateway";
const listeners = new Set<() => void>();
let active = "";
let measurement = 0;
let initialization = 0;
let pings: Record<string, number | null> = {};

export function subscribeGateway(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const activeGateway = () => active;
export const gatewayPings = () => pings;
const notify = () => listeners.forEach(listener => listener());

export function gatewayOptions() {
  const page = window.location;
  const primary = (import.meta.env.VITE_WS_GATEWAY || import.meta.env.VITE_PARTYKIT_HOST || "").trim();
  const sameOrigin = /^(self|same-origin)$/i.test(primary);
  const webView = page.hostname === "localhost" && !page.port && page.protocol !== "http:";
  if ((isLocalOrLanHostname(page.hostname) && !webView) ||
      (sameOrigin && !page.hostname.endsWith(".github.io")) ||
      (primary && !sameOrigin && parseGateway(primary).local)) return [];
  return cloudGateways(sameOrigin ? DEFAULT_GATEWAY : primary, import.meta.env.VITE_WS_GATEWAYS || "");
}

export function selectGateway(origin: string | null) {
  if (!origin || !gatewayOptions().includes(origin)) return false;
  initialization++;
  safeSessionStorage.setItem(preferenceKey, origin);
  active = origin;
  notify();
  return true;
}

export function gatewayQuery() {
  return active ? "&gateway=" + encodeURIComponent(active) : "";
}

export function bindRoomGateway(room: string) {
  if (active) safeSessionStorage.setJSON(roomKey, { room, origin: active });
}

export function forgetRoomGateway() {
  safeSessionStorage.removeItem(roomKey);
}

export async function checkGateways(origins = gatewayOptions()) {
  const id = ++measurement;
  pings = {};
  notify();
  return firstLiveGateway(origins, (origin, ms) => {
    if (id !== measurement) return;
    pings = { ...pings, [origin]: ms };
    notify();
  });
}

export async function initializeGateway() {
  const id = ++initialization;
  const origins = gatewayOptions();
  active = "";
  if (!origins.length) return;
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("gateway")?.replace(/\/$/, "");
  const preference = safeSessionStorage.getItem(preferenceKey);
  const saved = safeSessionStorage.getJSON<{ room: string; origin: string } | null>(roomKey, null);
  const room = params.get("room") || params.get("targetRoom") ||
    safeSessionStorage.getJSON<{ roomCode?: string } | null>("mp_session", null)?.roomCode ||
    safeLocalStorage.getItem("tv_session_room_code");

  const bound = saved && saved.room === room && origins.includes(saved.origin) ? saved.origin : null;
  if (!bound && requested && selectGateway(requested)) return;
  const preferred = bound || (preference && origins.includes(preference) ? preference : null);
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    active = preferred || origins[0];
    notify();
    return;
  }
  const ordered = preferred ? [preferred, ...origins.filter(origin => origin !== preferred)] : origins;
  const selected = await checkGateways(ordered);
  if (id !== initialization) return;
  active = selected || origins[0];
  notify();
}

export function resolveGatewayEndpoints() {
  const fallbackHost = GAME_CONFIG.NETWORK.FALLBACK_GATEWAYS[0];
  const rawHost = activeGateway() || (import.meta.env?.VITE_WS_GATEWAY || import.meta.env?.VITE_PARTYKIT_HOST)?.trim();
  const page = typeof window !== "undefined" ? window.location : undefined;
  const sameOrigin = rawHost && /^(same-origin|self)$/i.test(rawHost);
  const gateway = rawHost && !sameOrigin ? parseGateway(rawHost) : null;
  const fallback = { wsProtocol: "wss:", httpProtocol: "https:", host: fallbackHost };

  if (sameOrigin && page?.hostname.endsWith(".github.io")) return fallback;
  if (page && (sameOrigin || isLocalOrLanHostname(page.hostname))) {
    const dev = ["5173", "4173"].includes(page.port) || !page.host;
    const webView = page.hostname === "localhost" && !page.port && page.protocol !== "http:";
    // Локальная раздача production не требует внешнего шлюза.
    // Явный LAN-бэкенд на другом порту и WebView сохраняют свой адрес.
    if (!gateway || (!gateway.local && !webView && page.host)) {
      const secure = page.protocol === "https:";
      return {
        wsProtocol: secure ? "wss:" : "ws:",
        httpProtocol: secure ? "https:" : "http:",
        host: dev && !sameOrigin ? `${page.hostname}:${GAME_CONFIG.NETWORK.DEFAULT_DEV_PORT}` : page.host,
      };
    }
  }
  if (!gateway) return fallback;
  const { wsProtocol, httpProtocol, host } = gateway;
  return { wsProtocol, httpProtocol, host };
}
