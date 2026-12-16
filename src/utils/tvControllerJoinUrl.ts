import { gatewayQuery } from "../config/gatewaySession";
import { safeLocalStorage } from "./storage";

export function getTvControllerJoinUrl(roomCode?: string, overrideLanHost?: string | null): string {
  if (typeof window === "undefined") return "";

  const { hostname, origin, pathname, protocol, search } = window.location;
  let controllerOrigin = origin;

  if (hostname === "localhost" || hostname === "127.0.0.1") {
    const lanHost = new URLSearchParams(search).get("lanHost")?.trim()
      || overrideLanHost?.trim()
      || safeLocalStorage.getItem("dev_tv_lan_host");
    if (lanHost && !/[\\/?#@]/.test(lanHost)) {
      try {
        controllerOrigin = new URL(`${protocol}//${lanHost}`).origin;
      } catch {
        // Некорректный адрес локальной сети не должен ломать экран ТВ.
      }
    }
  }

  return `${controllerOrigin}${pathname}?room=${encodeURIComponent(roomCode || "")}&clientType=CONTROLLER${gatewayQuery()}`;
}
