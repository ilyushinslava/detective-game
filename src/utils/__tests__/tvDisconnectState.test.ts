import { describe, expect, it } from "vitest";
import {
  addDisconnectedPlayer,
  getPrimaryDisconnectedPlayer,
  removeReconnectedPlayer,
  syncDisconnectedPlayersFromRoomStatus,
} from "../tvDisconnectState";

describe("tvDisconnectState", () => {
  it("удерживает оверлей при отключении двух игроков до возвращения обоих", () => {
    let state = addDisconnectedPlayer({}, { clientId: "p1", nickname: "Агент 1", graceTimeoutSec: 60 });
    state = addDisconnectedPlayer(state, { clientId: "p2", nickname: "Агент 2", graceTimeoutSec: 55 });

    expect(getPrimaryDisconnectedPlayer(state)?.clientId).toBe("p1");

    state = removeReconnectedPlayer(state, { clientId: "p1" });
    expect(getPrimaryDisconnectedPlayer(state)).toEqual({
      clientId: "p2",
      nickname: "Агент 2",
      graceTimeoutSec: 55,
    });

    state = removeReconnectedPlayer(state, { clientId: "p2" });
    expect(getPrimaryDisconnectedPlayer(state)).toBeNull();
  });

  it("корректно синхронизируется с ROOM_STATUS при реконнекте с новым clientId", () => {
    let state = addDisconnectedPlayer({}, { clientId: "p1_old", nickname: "Агент 1", graceTimeoutSec: 45 });
    state = addDisconnectedPlayer(state, { clientId: "p2_old", nickname: "Агент 2", graceTimeoutSec: 50 });

    // Игрок 1 вернулся с новым clientId, игрок 2 всё ещё офлайн
    state = removeReconnectedPlayer(state, { clientId: "p1_new" });
    state = syncDisconnectedPlayersFromRoomStatus(state, {
      p1_new: { nickname: "Агент 1", isDisconnected: false },
      p2_old: { nickname: "Агент 2", isDisconnected: true },
    });

    expect(getPrimaryDisconnectedPlayer(state)).toEqual({
      clientId: "p2_old",
      nickname: "Агент 2",
      graceTimeoutSec: 50,
    });

    // Игрок 2 тоже вернулся с новым clientId
    state = syncDisconnectedPlayersFromRoomStatus(state, {
      p1_new: { nickname: "Агент 1", isDisconnected: false },
      p2_new: { nickname: "Агент 2", isDisconnected: false },
    });

    expect(getPrimaryDisconnectedPlayer(state)).toBeNull();
  });
});
