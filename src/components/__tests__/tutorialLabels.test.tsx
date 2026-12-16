// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MobileControllerView } from "../controller/MobileControllerView";
import { createTutorialGameState } from "../tutorial/tutorialBoardSetup";
import { TUTORIAL_STEPS_CONFIG } from "../tutorial/tutorialStepsConfig";

afterEach(cleanup);

it.each(["BASICS", "DEDUCTION", "MANIAC", "SPECIAL_MODES"] as const)(
  "Кнопки урока %s совпадают с действиями игрового контроллера",
  (moduleId) => {
    const state = createTutorialGameState(moduleId);
    render(<MobileControllerView gameState={state} playerRole={state.currentTurn} onDispatchAction={vi.fn()} />);
    for (const step of TUTORIAL_STEPS_CONFIG[moduleId]) {
      if (step.buttonLabel && step.activeTurn === state.currentTurn && step.gameMode === state.mode) {
        expect(screen.getByRole("button", { name: step.buttonLabel })).toBeDefined();
      }
    }
  }
);
