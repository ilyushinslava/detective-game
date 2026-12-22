import { cloudGateways, DEFAULT_GATEWAY, firstLiveGateway, isLocalOrLanHostname, parseGateway } from "./gateway";
import { safeLocalStorage, safeSessionStorage } from "../utils/storage";

const preferenceKey = "ws_gateway";
const roomKey = "ws_room_gateway";
const listeners = new Set<() => void>();
let active = "";
let measurement = 0;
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

 HEAD
  const bound = saved && saved.room === room && origins.includes(saved.origin) ? saved.origin : null;
  if (!bound && requested && selectGateway(requested)) return;
  const preferred = bound || (preference && origins.includes(preference) ? preference : null);
  const ordered = preferred ? [preferred, ...origins.filter(origin => origin !== preferred)] : origins;
  active = await checkGateways(ordered) || origins[0];
  if (saved && saved.room === room && origins.includes(saved.origin)) {
    active = saved.origin;
    notify();
    return;
  }
  if (requested && selectGateway(requested)) return;
  if (preference && origins.includes(preference)) {
    active = preference;
    notify();
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    active = origins[0];
    notify();
    return;
  }
  active = await checkGateways(origins) || origins[0];
  notify();
round53b/ag-pwa-offline-and-reconnect
}
