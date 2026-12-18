import { isLocalOrLanHostname } from "../config/gateway";
import { PartyService } from "./partyPeer/reconnect";

export type { MorseCandidate } from "../types/multiplayer";
export {
  isSafePacketPayload,
  isValidGameState,
  isValidPacketType,
  isValidRoomCode,
  parseAndValidatePacket,
  type ResolveRoomResponse,
} from "./partyPeer/protocol";
export { readRoomSession } from "./partyPeer/sessionStorage";

export function gatewayErrorMessage(): string {
  const { host } = partyService.resolveEndpoints();
  return isLocalOrLanHostname(host.replace(/:\d+$/, ""))
    ? "Проверьте локальный сервер и Wi-Fi."
    : "Облачный шлюз недоступен. Проверьте VPN или играйте в локальной сети.";
}

export const partyService = new PartyService();
