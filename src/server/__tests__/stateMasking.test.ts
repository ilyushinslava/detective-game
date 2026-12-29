import { describe, it, expect } from "vitest";
import GameRoomServer from "../index";
import { createInitialState } from "../../utils/gameLogic";
import { maskStateForPlayer, maskStateForTv } from "../stateMasking";
import type { GameState } from "../../types/game";

function createStateWithDisguise(
  targetRole: "DETECTIVE" | "KILLER" | undefined,
  currentTurn: "DETECTIVE" | "KILLER" = "DETECTIVE"
): GameState {
  const base = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "DETECTIVE");
  const newSecretId = base.detectiveHand[0] ?? base.board[0][0].id;
  return {
    ...base,
    currentTurn,
    disguisedNotification: {
      roleName: targetRole === "DETECTIVE" ? "Оперативник" : "Маньяк",
      newSecretId,
      ...(targetRole ? { targetRole } : {}),
    },
  };
}

describe("SECRET_SERVICE: приватность мест в сетевой партии", () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9])("маскирует раздачу, возврат, разоблачение и выход для %i агентов", count => {
    function socket(id: string) {
      const packets: { type: string; state?: GameState; gameState?: GameState }[] = [];
      return { id, packets, send: (raw: string) => packets.push(JSON.parse(raw)), close() {} };
    }
    const connections: ReturnType<typeof socket>[] = [];
    const server = new GameRoomServer({ id: "parties/main/masking", getConnections: () => connections });
    function join(id: string, authToken = "", clientType = "CONTROLLER") {
      const conn = socket(id);
      connections.push(conn);
      const query = new URLSearchParams({ clientId: id, authToken, clientType });
      server.onConnect(conn, { request: new Request("http://localhost/party/masking?" + query) });
      return conn;
    }
    function check(view: GameState | undefined, seat = -1) {
      const spies = server.state.gameState!.spies!;
      expect(view?.spies?.map(spy => spy.secretId)).toEqual(
        spies.map((spy, index) => index === seat ? spy.secretId : null),
      );
      if (seat >= 0) expect(view?.mySpyIndex).toBe(seat);
      expect(view).toMatchObject({ killerSecretId: null, detectiveSecretId: null, evidenceDeck: [] });
    }
    try {
      const tv = join("display", "", "TV_DISPLAY");
      server.onMessage(JSON.stringify({ type: "CHANGE_SETTINGS", payload: { mode: "SECRET_SERVICE" } }), tv);
      const agents = Array.from({ length: count }, (_, i) => join("a" + i));
      connections.push(socket("observer"));
      function checkBroadcast() {
        for (const conn of connections) conn.packets.length = 0;
        server.broadcastState();
        for (const conn of connections) {
          const seat = agents.indexOf(conn);
          const updates = conn.packets.filter(p => p.type === "STATE_UPDATE" || p.type === "SYNC_STATE");
          expect(updates.length).toBeGreaterThan(0);
          for (const update of updates) {
            check(update.state, seat);
            if (update.gameState) check(update.gameState, seat);
          }
        }
        check(maskStateForPlayer(server.state.gameState!, "SPECTATOR"));
      }
      agents.forEach(conn => server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), conn));
      server.onMessage(JSON.stringify({ type: "START_MATCH", payload: { mode: "SECRET_SERVICE" } }), tv);
      expect(server.state.status).toBe("PLAYING");
      checkBroadcast();

      const last = count - 1;
      const previous = agents[last];
      const token = server.state.players[previous.id].authToken!;
      connections.splice(connections.indexOf(previous), 1);
      server.onClose(previous);
      agents[last] = join("back", token);
      for (const type of ["SESSION_RESTORED", "STATE_SNAPSHOT"]) {
        const packet = agents[last].packets.find(p => p.type === type);
        check(packet?.state, last);
        check(packet?.gameState, last);
      }
      checkBroadcast();

      const game = server.state.gameState!;
      const ids = game.board.flat().map(card => card.id);
      game.spies!.forEach((spy, i) => { spy.secretId = ids[i]; });
      game.evidenceDeck = ids.slice(count);
      server.onMessage(JSON.stringify({ type: "CAPTURE_SPY", payload: { targetId: ids[1] } }), agents[0]);
      const caught = server.state.gameState!;
      expect(caught.spies![0].trophies).toBe(1);
      expect(caught.spies![1].secretId).not.toBe(ids[1]);
      checkBroadcast();

      // В дуэли выход завершает матч и открывает роли.
      if (count > 2) {
        const leaving = agents[1];
        server.onMessage(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT" }), leaving);
        connections.splice(connections.indexOf(leaving), 1);
        expect(server.state.gameState!.spies![1]).toMatchObject({ departed: true, secretId: "" });
        checkBroadcast();
      }
    } finally {
      server.close();
    }
  });
});

describe("stateMasking: маскирование disguisedNotification по targetRole", () => {
  it("targetRole=DETECTIVE виден только DETECTIVE и скрыт от KILLER, SPECTATOR и TV", () => {
    const state = createStateWithDisguise("DETECTIVE", "DETECTIVE");

    const forDetective = maskStateForPlayer(state, "DETECTIVE");
    const forKiller = maskStateForPlayer(state, "KILLER");
    const forSpectator = maskStateForPlayer(state, "SPECTATOR");
    const forTv = maskStateForTv(state, false);

    expect(forDetective.disguisedNotification?.newSecretId).toBe(
      state.disguisedNotification?.newSecretId
    );
    expect(forDetective.disguisedNotification?.targetRole).toBe("DETECTIVE");
    expect(forKiller.disguisedNotification).toBeNull();
    expect(forSpectator.disguisedNotification).toBeNull();
    expect(forTv.disguisedNotification).toBeNull();
  });

  it("targetRole=KILLER (и отсутствие targetRole по умолчанию) виден только KILLER и скрыт от DETECTIVE, SPECTATOR и TV", () => {
    for (const role of ["KILLER", undefined] as const) {
      const state = createStateWithDisguise(role, "KILLER");

      const forKiller = maskStateForPlayer(state, "KILLER");
      const forDetective = maskStateForPlayer(state, "DETECTIVE");
      const forSpectator = maskStateForPlayer(state, "SPECTATOR");
      const forTv = maskStateForTv(state, false);

      expect(forKiller.disguisedNotification?.newSecretId).toBe(
        state.disguisedNotification?.newSecretId
      );
      expect(forDetective.disguisedNotification).toBeNull();
      expect(forSpectator.disguisedNotification).toBeNull();
      expect(forTv.disguisedNotification).toBeNull();
    }
  });

  it("в режиме Pass & Play (isPassAndPlay=true) показывает disguisedNotification только на ходе соответствующей targetRole", () => {
    const detOnDetTurn = createStateWithDisguise("DETECTIVE", "DETECTIVE");
    const detOnKillerTurn = createStateWithDisguise("DETECTIVE", "KILLER");
    const killerOnKillerTurn = createStateWithDisguise("KILLER", "KILLER");
    const killerOnDetTurn = createStateWithDisguise("KILLER", "DETECTIVE");

    expect(maskStateForPlayer(detOnDetTurn, "DETECTIVE", false, true).disguisedNotification).not.toBeNull();
    expect(maskStateForPlayer(detOnKillerTurn, "KILLER", false, true).disguisedNotification).toBeNull();
    expect(maskStateForPlayer(killerOnKillerTurn, "KILLER", false, true).disguisedNotification).not.toBeNull();
    expect(maskStateForPlayer(killerOnDetTurn, "DETECTIVE", false, true).disguisedNotification).toBeNull();
  });
});
