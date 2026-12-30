// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TvBoardHeader } from "../TvBoardHeader";
import { TvBoardSidebar } from "../TvBoardSidebar";
import { TvBoardView } from "../TvBoardView";
import { GAME_MODES, GAME_MODES_META } from "../../../constants/gameMeta";
import { ru } from "../../../i18n/ru";
import { createInitialState } from "../../../utils/gameLogic";
import type { SpyPlayer } from "../../../types/game";

function makeSpies(count: number, departedIndex?: number): SpyPlayer[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `spy-${idx + 1}`,
    name: `Агент ${idx + 1}`,
    secretId: `c${idx + 1}`,
    trophies: idx % 3,
    isAI: false,
    ...(departedIndex === idx ? { departed: true } : {}),
  }));
}

describe("TV SECRET_SERVICE (6–9 агентов): TvBoardHeader и 2-колоночный TvBoardSidebar", () => {
  afterEach(cleanup);

  it("TvBoardHeader показывает название режима, цель по трофеям, раунд и счётчик агентов", () => {
    const onOpenPause = vi.fn();
    const spies = makeSpies(9);

    render(
      <TvBoardHeader
        mode={GAME_MODES.SECRET_SERVICE}
        isSecretService={true}
        spies={spies}
        roundNumber={4}
        killerRoleName="Агент"
        detectiveRoleName="Агент"
        killerScore={0}
        killerTarget={3}
        detectiveScore={0}
        detectiveTarget={3}
        onOpenPause={onOpenPause}
      />
    );

    const header = screen.getByTestId("tv-board-header");
    expect(header.textContent).toContain(GAME_MODES_META.SECRET_SERVICE.title.ru);
    expect(screen.getByTestId("tv-header-trophy-goal").textContent?.trim()).toBe("3");
    expect(screen.getByTestId("tv-header-round").textContent?.trim()).toBe("#4");
    expect(header.textContent).toContain(`9 ${ru.gameplay.spies.toLowerCase()}`);

    fireEvent.click(screen.getByRole("button", { name: /ПАУЗА/i }));
    expect(onOpenPause).toHaveBeenCalledTimes(1);
  });

  it("TvBoardSidebar рендерит 6 агентов в 1 колонку и подсвечивает активного", () => {
    const spies = makeSpies(6, 4);

    render(
      <TvBoardSidebar
        activeAIThinking={false}
        activeTurnName={spies[2].name}
        isKillerTurn={false}
        isSecretService={true}
        spies={spies}
        activeSpyIndex={2}
        spyTargetTrophies={3}
        selectedLine={null}
        selectedLineType={null}
        selectedLineIdx={0}
        selectedLineDir={null}
        roleSpecificActions={[]}
        mode={GAME_MODES.SECRET_SERVICE}
        roundNumber={2}
        log={[]}
      />
    );

    const standings = screen.getByTestId("tv-spy-standings");
    expect(standings.getAttribute("data-columns")).toBe("1");
    expect(standings.className).not.toContain("grid-cols-2");

    for (let i = 0; i < 6; i++) {
      const row = screen.getByTestId(`tv-spy-row-${i}`);
      expect(row.textContent).toContain(spies[i].name);
      expect(row.textContent).toContain(`${spies[i].trophies}/3`);
    }

    const activeRow = screen.getByTestId("tv-spy-row-2");
    expect(activeRow.getAttribute("data-active-spy")).toBe("true");
    expect(activeRow.className).toContain("bg-blue-950/35");

    const departedRow = screen.getByTestId("tv-spy-row-4");
    expect(departedRow.getAttribute("data-active-spy")).toBeNull();
    expect(departedRow.className).not.toContain("bg-blue-950/35");
  });

  it.each([7, 8, 9])(
    "TvBoardSidebar переключается на 2 колонки при %i агентах и выделяет активного среди остальных/выбывших",
    (count) => {
      const activeIdx = count - 2;
      const departedIdx = count - 1;
      const spies = makeSpies(count, departedIdx);

      render(
        <TvBoardSidebar
          activeAIThinking={false}
          activeTurnName={spies[activeIdx].name}
          isKillerTurn={false}
          isSecretService={true}
          spies={spies}
          activeSpyIndex={activeIdx}
          spyTargetTrophies={3}
          selectedLine={null}
          selectedLineType={null}
          selectedLineIdx={0}
          selectedLineDir={null}
          roleSpecificActions={[]}
          mode={GAME_MODES.SECRET_SERVICE}
          roundNumber={3}
          log={[]}
        />
      );

      const standings = screen.getByTestId("tv-spy-standings");
      expect(standings.getAttribute("data-columns")).toBe("2");
      expect(standings.className).toContain("grid-cols-2");

      for (let i = 0; i < count; i++) {
        const row = screen.getByTestId(`tv-spy-row-${i}`);
        expect(row.textContent).toContain(spies[i].name);
        expect(row.textContent).toContain(`${spies[i].trophies}/3`);
        if (i === activeIdx) {
          expect(row.getAttribute("data-active-spy")).toBe("true");
          expect(row.className).toContain("bg-blue-950/35");
        } else {
          expect(row.getAttribute("data-active-spy")).toBeNull();
        }
      }
    }
  );

  it("TvBoardView для SECRET_SERVICE на 9 агентах рендерит шапку с 9 агентами и 2-колоночный сайдбар", () => {
    const state = createInitialState(GAME_MODES.SECRET_SERVICE, "ONLINE", "KILLER", 9);
    state.activeSpyIndex = 1;

    render(<TvBoardView gameState={state} />);

    expect(screen.getByTestId("tv-board-header").textContent).toContain(`9 ${ru.gameplay.spies.toLowerCase()}`);
    expect(screen.getByTestId("tv-header-trophy-goal").textContent?.trim()).toBe(String(state.spyTargetTrophies));

    const standings = screen.getByTestId("tv-spy-standings");
    expect(standings.getAttribute("data-columns")).toBe("2");
    expect(screen.getByTestId("tv-spy-row-1").getAttribute("data-active-spy")).toBe("true");
    expect(screen.getByTestId("tv-spy-row-8")).toBeDefined();
  });
});
