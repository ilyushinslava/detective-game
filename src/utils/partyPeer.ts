import { ru } from "../i18n/ru";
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

export function gatewayErrorMessage(g = ru.gameplay): string {
  const { host } = partyService.resolveEndpoints();
  return isLocalOrLanHostname(host.replace(/:\d+$/, ""))
    ? g.localGateway
    : g.cloudGateway;
}

export const partyService = new PartyService();
