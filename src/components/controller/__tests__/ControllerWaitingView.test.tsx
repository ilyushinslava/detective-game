// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ControllerWaitingView } from "../ControllerWaitingView";
import { createInitialState } from "../../../utils/gameLogic";

describe("ControllerWaitingView", () => {
  afterEach(cleanup);

  it("фиксирует корневой экран без внешней прокрутки и сжимает центральный блок с длинными именами соседей", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    const longNames = [
      "Константин Александрович Рождественский",
      "Екатерина Владимировна Преображенская",
      "Максимилиан Станиславович Воскресенский",
      "Варвара Иннокентьевна Благовещенская",
    ];
    state.board[0].slice(0, 4).forEach((char, idx) => {
      char.name = longNames[idx];
    });
    state.killerSecretId = state.board[0][1].id;

    render(
      <ControllerWaitingView
        gameState={state}
        isKiller={true}
        isHost={false}
        roleName="Маньяк"
        myCharacter={state.board[0][1]}
        neighbors={state.board[0].slice(0, 4)}
        currentMatchCharacters={state.board.flat()}
        isLocalSfxEnabled={true}
        renderConnectionLossOverlay={() => null}
        renderOpponentReconnectingBanner={() => null}
      />
    );

    const root = screen.getByTestId("controller-waiting");
    expect(root.className).toContain("overflow-hidden");
    expect(root.className).not.toContain("overflow-y-auto");

    const waitingHint = screen.getByText(/Дождитесь своего хода/);
    expect(waitingHint.closest("div")?.className).toContain("shrink-0");

    const neighborsHeading = screen.getByText("ВАШИ СОСЕДИ");
    const neighborsCard = neighborsHeading.closest("div")?.parentElement;
    expect(neighborsCard?.className).toContain("min-h-0");
    expect(neighborsCard?.className).toContain("overflow-hidden");
  });
});
