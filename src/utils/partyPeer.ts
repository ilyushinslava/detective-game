import { ru } from "../i18n/ru";
import { en } from "../i18n/en";
import { getCurrentLanguage } from "../i18n/lang";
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

export function gatewayErrorMessage(g?: typeof ru.gameplay): string {
  const copy = g ?? (getCurrentLanguage() === "en" ? en.gameplay : ru.gameplay);
  const { host } = partyService.resolveEndpoints();
  return isLocalOrLanHostname(host.replace(/:\d+$/, ""))
    ? copy.localGateway
    : copy.cloudGateway;
}

export const partyService = new PartyService();
