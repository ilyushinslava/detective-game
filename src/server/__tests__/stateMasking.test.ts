import { describe, it, expect } from "vitest";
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
