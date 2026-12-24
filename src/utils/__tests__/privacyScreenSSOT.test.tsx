// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";
import { gameReducer } from "../gameReducer";
import { createInitialState, getAdjacentCharacters } from "../gameLogic";
import { BlindfoldCurtain } from "../../components/ui/BlindfoldCurtain";

describe("Privacy Screen (Шторка тайны личности) SSOT & BlindfoldCurtain", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe("gameReducer SSOT логика", () => {
    const ready = (state: ReturnType<typeof createInitialState>) =>
      gameReducer(state, { type: "CONFIRM_TURN_READY" });

    function expectCover(state: ReturnType<typeof createInitialState>, open: boolean) {
      expect(state.isPrivacyScreenActive).toBe(open);
      expect(state.isHotseatCoverOpen).toBe(open);
    }

    it.each(["LINE_UP", "THIEF_HUNT", "SECRET_SERVICE", "MANIAC_VS_OPERATIVE"] as const)(
      "%s — раздача, подтверждение, тайм-аут и повторная раздача",
      mode => {
        const initial = createInitialState(mode, "PVP");
        expectCover(initial, true);
        const playing = ready(initial);
        expectCover(playing, false);
        const next = gameReducer(playing, { type: "TURN_TIMEOUT" });
        expectCover(next, mode === "LINE_UP");
        if (mode === "SECRET_SERVICE") expect(next.activeSpyIndex).toBe(1);
        else expect(next.currentTurn).not.toBe(playing.currentTurn);
        const restart = gameReducer(next, { type: "RESTART_GAME", payload: { state: playing } });
        expectCover(restart, true);
        expectCover(playing, false);
      },
    );

    it("смена личности без передачи хода требует подтверждения", () => {
      const state = ready(createInitialState("MANIAC_VS_OPERATIVE", "PVP"));
      const chosenId = state.detectiveHand[0];
      const next = gameReducer({ ...state, inspectorChoices: [chosenId] },
        { type: "SET_INSPECTOR_ROLE", payload: { chosenId } });
      expect(next.currentTurn).toBe(state.currentTurn);
      expect(next.detectiveSecretId).toBe(chosenId);
      expectCover(next, true);
    });

    it("только успешная маскировка открывает шторку, уведомление не открывает её повторно", () => {
      const state = ready(createInitialState("THIEF_HUNT", "PVP"));
      const targetId = state.killerHand![0];
      const action = { type: "FAST_DISGUISE" as const, payload: { targetId } };
      const failed = gameReducer({ ...state, detectiveSecretId: targetId }, action);
      expect(failed.currentTurn).toBe("DETECTIVE");
      expectCover(failed, false);
      const changed = gameReducer(state, action);
      expect(changed.killerSecretId).toBe(targetId);
      expectCover(changed, true);
      expectCover(gameReducer(changed, { type: "CLEAR_DISGUISE_NOTIFICATION" }), true);
      expectCover(gameReducer(ready(changed), { type: "END_TURN" }), false);
    });

    it("LINE_UP — промах, тайм-аут, победа, реванш и следующий ход", () => {
      const state = ready(createInitialState("LINE_UP", "PVP"));
      const miss = gameReducer(state, { type: "DUEL_ACCUSE", payload: { targetId: state.board.flat().find(c => c.id !== state.killerSecretId && c.id !== state.detectiveSecretId)!.id } });
      expect(miss.currentTurn).toBe("KILLER");
      expectCover(miss, true);
      const turn = gameReducer(ready(miss), { type: "DUEL_TIMEOUT_PASS" });
      expect(turn.currentTurn).toBe("DETECTIVE");
      expectCover(turn, true);
      const win = gameReducer(ready(turn), { type: "DUEL_ACCUSE", payload: { targetId: turn.killerSecretId } });
      expect(win.winner).toBe("DETECTIVE");
      expectCover(win, false);
      const replay = gameReducer(win, { type: "RESTART_DUEL", payload: { nextStarter: "KILLER" } });
      expect(replay.winner).toBeNull();
      expect(replay.duelAccusations).toEqual([]);
      expect(replay.currentTurn).toBe("KILLER");
      expectCover(replay, true);
      const next = gameReducer(ready(replay), { type: "END_TURN" });
      expect(next.currentTurn).toBe("DETECTIVE");
      expectCover(next, true);
    });

    it("не открывает шторку при END_TURN в локальном PVP режиме", () => {
      const state = ready(createInitialState("MANIAC_VS_OPERATIVE", "PVP", "KILLER"));
      expect(state.isPrivacyScreenActive).toBeFalsy();

      const next = gameReducer(state, { type: "END_TURN" });
      expectCover(next, false);
      expect(next.currentTurn).toBe("DETECTIVE");
    });

    it("не открывает шторку при сетевой раздаче", () => {
      const state = createInitialState("LINE_UP", "ONLINE");
      expectCover(state, false);
      expectCover(gameReducer(state, { type: "MATCH_STARTED", payload: { state }, senderId: "remote" }), false);
    });

    it("ЖЕСТКО БЛОКИРУЕТ шторку в PVE режиме (против ИИ): isPrivacyScreenActive всегда false", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "AI", "KILLER");
      expect(state.isPrivacyScreenActive).toBeFalsy();

      const next = gameReducer(state, { type: "END_TURN" });
      expect(next.isPrivacyScreenActive).toBe(false);
      expect(next.isHotseatCoverOpen).toBe(false);
      expect(next.currentTurn).toBe("DETECTIVE");
    });

    it("START_GAME раздаёт новое поле без прошлого опроса и уведомления о смене роли", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "KILLER");
      state.interrogationRadar = { targetId: "old", interrogatorIndex: 0 };
      state.disguisedNotification = { roleName: "Маньяк", newSecretId: "old" };
      state.killerSecretId = "old";
      state.killCount = 2;
      const next = gameReducer(state, { type: "START_GAME" });
      expect(next.interrogationRadar).toBeFalsy();
      expect(next.disguisedNotification).toBeFalsy();
      expect(next.killCount).toBe(0);
      expect(next.board.flat().some(card => card.id === next.killerSecretId)).toBe(true);
      expectCover(next, true);
    });

    it("деактивирует шторку при экшене CONFIRM_TURN_READY", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "KILLER");
      const turnedState = gameReducer(state, { type: "START_GAME" });
      expect(turnedState.isPrivacyScreenActive).toBe(true);

      const readyState = gameReducer(turnedState, { type: "CONFIRM_TURN_READY" });
      expect(readyState.isPrivacyScreenActive).toBe(false);
      expect(readyState.isHotseatCoverOpen).toBe(false);
    });

    it("не открывает шторку в PVP (ликвидация соседнего персонажа / KILL_CHARACTER)", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "KILLER");
      const adjacent = getAdjacentCharacters(state.board, state.killerSecretId!);
      expect(adjacent.length).toBeGreaterThan(0);
      const victim = adjacent[0];

      const preparedState = {
        ...state,
        victimList: [victim.id, "dummy_remaining_target"],
      };

      const next = gameReducer(preparedState, {
        type: "KILL_CHARACTER",
        payload: { targetId: victim.id },
      });

      expectCover(next, false);
      expect(next.killCount).toBe(1);
      expect(next.currentTurn).toBe("DETECTIVE");
    });

    it("не открывает шторку при краже вора (ROB_NEIGHBOR) в режиме Оцепление (THIEF_HUNT)", () => {
      const state = createInitialState("THIEF_HUNT", "PVP", "KILLER");
      const adjacent = getAdjacentCharacters(state.board, state.killerSecretId!);
      expect(adjacent.length).toBeGreaterThan(0);
      const target = adjacent[0];

      const next = gameReducer(state, {
        type: "ROB_NEIGHBOR",
        payload: { targetId: target.id },
      });

      expectCover(next, false);
      expect(next.trophiesKiller).toBe(1);
      expect(next.currentTurn).toBe("DETECTIVE");
    });

    it("не открывает шторку при вызове патрульного (SWEAR_IN_OFFICER) в режиме Оцепление (THIEF_HUNT)", () => {
      const baseState = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
      const state = { ...baseState, currentTurn: "DETECTIVE" as const };
      const officerToReplace = state.uniformedOfficers![0];

      const next = gameReducer(state, {
        type: "SWEAR_IN_OFFICER",
        payload: { targetId: officerToReplace },
      });

      expectCover(next, false);
      expect(next.currentTurn).toBe("KILLER");
    });

    it("не открывает шторку при опросе свидетелей / проверке алиби (EXONERATE) в режиме Почерк убийцы", () => {
      const baseState = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
      const state = { ...baseState, currentTurn: "DETECTIVE" as const };
      const cardToExonerate = state.detectiveHand[0];

      const next = gameReducer(state, {
        type: "EXONERATE",
        payload: { targetId: cardToExonerate },
      });

      expectCover(next, false);
      expect(next.currentTurn).toBe("KILLER");
    });

    it("активирует шторку при разоблачении шпиона (CAPTURE_SPY) в Директиве «Ноль»", () => {
      const base = ready(createInitialState("SECRET_SERVICE", "PVP", "KILLER", 3));
      const spies = base.spies!.map((spy, i) => ({ ...spy, secretId: base.board[0][i].id }));
      const state = { ...base, spies, detectiveSecretId: spies[0].secretId, killerSecretId: spies[1].secretId };
      const miss = gameReducer(state, {
        type: "CAPTURE_SPY", payload: { targetId: state.board[1][0].id },
      });
      expect(miss.activeSpyIndex).toBe(1);
      expectCover(miss, false);

      const next = gameReducer(state, {
        type: "CAPTURE_SPY",
        payload: { targetId: state.spies![1].secretId },
      });

      expect(next.spies![1].secretId).not.toBe(state.spies![1].secretId);
      expectCover(next, true);
      expect(next.activeSpyIndex).toBe(1);
    });

    it("не активирует шторку при победе одного из игроков", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
      // Задаем убийцу рядом со следователем, чтобы арест был легитимным
      const adjacent = getAdjacentCharacters(state.board, state.detectiveSecretId!);
      expect(adjacent.length).toBeGreaterThan(0);
      const killerTargetId = adjacent[0].id;

      const preparedState = {
        ...state,
        killerSecretId: killerTargetId,
      };

      const next = gameReducer(preparedState, {
        type: "ACCUSE",
        payload: { targetId: killerTargetId },
      });

      expect(next.winner).toBe("DETECTIVE");
      expect(next.isPrivacyScreenActive).toBe(false);
    });
  });

  describe("UI Компонент BlindfoldCurtain", () => {
    it("демонстрирует стиль Neo-Noir и рендерит кнопку подтверждения", () => {
      const onDismiss = vi.fn();
      render(
        <BlindfoldCurtain
          isOpen={true}
          nextRole="DETECTIVE"
          nextPlayerName="Оперативник"
          onDismiss={onDismiss}
        />
      );

      expect(screen.getByTestId("blindfold-curtain")).toBeDefined();
      expect(screen.getByText(/Передайте экран:/i)).toBeDefined();
      expect(screen.getByText("Оперативник")).toBeDefined();

      const btn = screen.getByRole("button", { name: "Я взял телефон" });
      expect(btn).toBeDefined();
      fireEvent.click(btn);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("поддерживает горячую клавишу Space / Enter для подтверждения готовности", () => {
      const onDismiss = vi.fn();
      render(
        <BlindfoldCurtain
          isOpen={true}
          nextRole="KILLER"
          nextPlayerName="Маньяк"
          onDismiss={onDismiss}
        />
      );

      fireEvent.keyDown(window, { key: "Enter", code: "Enter" });
      expect(onDismiss).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(window, { key: " ", code: "Space" });
      expect(onDismiss).toHaveBeenCalledTimes(2);
    });
  });
});
