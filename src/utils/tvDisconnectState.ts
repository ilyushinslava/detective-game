import { TURN_GRACE_PERIOD_SECONDS } from "../constants/gameRules";
export interface TvDisconnectedPlayer {
  nickname?: string;
  clientId?: string;
  graceTimeoutSec: number;
}

export type TvDisconnectedPlayersMap = Record<string, TvDisconnectedPlayer>;

const UNKNOWN_KEY = "__unknown__";

function resolvePlayerKey(info?: { clientId?: string; nickname?: string }): string {
  return info?.clientId || info?.nickname || UNKNOWN_KEY;
}

/** Добавляет или обновляет отключённого игрока в словаре активных обрывов ТВ. */
export function addDisconnectedPlayer(
  prev: TvDisconnectedPlayersMap,
  info: TvDisconnectedPlayer
): TvDisconnectedPlayersMap {
  const key = resolvePlayerKey(info);
  return {
    ...prev,
    [key]: {
      nickname: info.nickname,
      clientId: info.clientId,
      graceTimeoutSec: info.graceTimeoutSec || TURN_GRACE_PERIOD_SECONDS,
    },
  };
}

/** Удаляет вернувшегося игрока из словаря отключённых, не затрагивая остальных. */
export function removeReconnectedPlayer(
  prev: TvDisconnectedPlayersMap,
  info?: { clientId?: string; nickname?: string }
): TvDisconnectedPlayersMap {
  const keys = Object.keys(prev);
  if (keys.length === 0) return prev;

  if (!info?.clientId && !info?.nickname) {
    return keys.length <= 1 ? {} : prev;
  }

  const next = { ...prev };
  let removed = false;

  if (info.clientId && info.clientId in next) {
    delete next[info.clientId];
    removed = true;
  } else if (info.nickname) {
    for (const [key, entry] of Object.entries(next)) {
      if (entry.nickname === info.nickname) {
        delete next[key];
        removed = true;
        break;
      }
    }
  }

  return removed ? next : prev;
}

/** Синхронизирует словарь отключённых игроков с актуальным ROOM_STATUS.players. */
export function syncDisconnectedPlayersFromRoomStatus(
  prev: TvDisconnectedPlayersMap,
  players?: Record<string, { nickname?: string; isDisconnected?: boolean }> | null
): TvDisconnectedPlayersMap {
  if (!players || typeof players !== "object") return prev;
  const entries = Object.entries(players);
  if (entries.length === 0) return prev;

  const next: TvDisconnectedPlayersMap = {};
  for (const [clientId, player] of entries) {
    if (!player?.isDisconnected) continue;
    const existing = prev[clientId];
    next[clientId] = {
      clientId,
      nickname: player.nickname ?? existing?.nickname,
      graceTimeoutSec: existing?.graceTimeoutSec ?? TURN_GRACE_PERIOD_SECONDS,
    };
  }

  return next;
}

/** Возвращает первого отключённого игрока для отображения в оверлее ТВ. */
export function getPrimaryDisconnectedPlayer(
  players: TvDisconnectedPlayersMap
): TvDisconnectedPlayer | null {
  const values = Object.values(players);
  return values.length > 0 ? values[0] : null;
}
