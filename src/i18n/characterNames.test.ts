import { expect, it } from "vitest";
import { ALL_CHARACTERS } from "../constants/characters";
import { DUEL_CHARACTERS } from "../constants/duelCharacters";
import { createInitialState } from "../utils/gameLogic/setup";
import { displayGameState, getCharacterName } from "./characterNames";
import { localizeEvent } from "./events";
import { en } from "./en";
import { ru } from "./ru";

it("covers c1–c50 and every duel card with Latin full names", () => {
  expect(ALL_CHARACTERS.map(c => c.id)).toEqual(Array.from({ length: 50 }, (_, i) => "c" + (i + 1)));
  for (const char of [...ALL_CHARACTERS, ...DUEL_CHARACTERS]) {
    expect(getCharacterName(char, "en")).toMatch(/^[A-Za-z]+ [A-Za-z]+$/);
    expect(getCharacterName(char, "ru")).toBe(char.name);
  }
  expect(getCharacterName({ id: "c7", name: "" }, "en")).toBe("Sofia Romanova");
  expect(getCharacterName({ id: "unknown", name: "Guest" }, "en")).toBe("Guest");
});

it("localizes display data without changing canonical cards or events", () => {
  const state = createInitialState("LINE_UP", "AI");
  const event = "Ликвидация: персонаж Руслан Громов устранен.";
  state.log = [event];
  state.lastInterrogation = { interrogator: "DETECTIVE", targetName: "София Романова", isNear: true };
  const original = structuredClone(state);
  const view = displayGameState(state, "en");
  expect(view.board.flat().find(c => c.id === "c1")?.name).toBe("Ruslan Gromov");
  expect(view.lastInterrogation?.targetName).toBe("Sofia Romanova");
  expect(localizeEvent(event, en.gameplay)).toContain("Ruslan Gromov");
  expect(localizeEvent(event, ru.gameplay)).toBe(event);
  expect(displayGameState(state, "ru")).toBe(state);
  expect(state).toEqual(original);
});
