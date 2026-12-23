// @vitest-environment jsdom
import { Capacitor } from '@capacitor/core';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, act } from '@testing-library/react';
import { isThreatLogEntry } from '../TvBoardSidebar';
import { TvBoardView } from '../TvBoardView';
import { MobileControllerView } from '../../controller/MobileControllerView';
import { createInitialState } from '../../../utils/gameLogic';
import { TV_SUSPENSE_CLIMAX_MS } from '../../../utils/tvDramaturgy';
import type { GameState } from '../../../types/game';

it("distinguishes cleanup and neutral text from failed investigations", () => {
  expect(isThreatLogEntry("Зачистка поля: ликвидированные (2)")).toBe(false);
  expect(isThreatLogEntry("Cleanup: eliminated characters")).toBe(false);
  expect(isThreatLogEntry("Mission " + "x".repeat(4096))).toBe(false);
  expect(isThreatLogEntry("False lead: A")).toBe(true);
  expect(isThreatLogEntry("Investigation error: B")).toBe(true);
});

function createArrestedWinState(base: GameState): GameState {
  const killerId = base.killerSecretId;
  const killerCard = base.board.flat().find((c) => c.id === killerId);
  return {
    ...base,
    board: base.board.map((row) =>
      row.map((c) => (c.id === killerId ? { ...c, isArrested: true } : c))
    ),
    winner: 'DETECTIVE',
    log: [
      ...base.log,
      `Точное задержание! ${killerCard?.name || 'Подозреваемый'} оказался преступником. Победа Закона!`,
    ],
  };
}

describe('TV Dramaturgy (Suspense Climax) & Shift Preview Arrows', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it('показывает паузу саспенса (1.35 с) при задержании: затемняет 24 карточки, подсвечивает подозреваемого, бьёт штамп и затем открывает итог', () => {
    vi.useFakeTimers();
    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'DETECTIVE');
    const { container, rerender } = render(<TvBoardView gameState={initial} />);

    const winState = createArrestedWinState(initial);
    act(() => {
      rerender(<TvBoardView gameState={winState} />);
    });

    // В момент кульминации финальный экран ещё скрыт, видны прожектор и штамп
    expect(screen.queryByText(/ИТОГИ ПАРТИИ/i)).toBeNull();
    expect(screen.getByTestId('tv-suspense-climax')).toBeDefined();
    expect(screen.getByTestId('tv-spotlight-beam')).toBeDefined();
    expect(screen.getByTestId('tv-climax-stamp').textContent).toBe('АРЕСТОВАН');

    const spotlightCells = container.querySelectorAll('[data-tv-suspense-spotlight="true"]');
    const dimmedCells = container.querySelectorAll('[data-tv-suspense-dimmed="true"]');
    expect(spotlightCells.length).toBe(1);
    expect(dimmedCells.length).toBe(24);
    expect(spotlightCells[0].getAttribute('data-tv-cell-id')).toBe(initial.killerSecretId);

    // До истечения 1.35 с победный экран не появляется
    act(() => {
      vi.advanceTimersByTime(TV_SUSPENSE_CLIMAX_MS - 100);
    });
    expect(screen.queryByText(/ИТОГИ ПАРТИИ/i)).toBeNull();

    // По истечении паузы саспенса открывается экран итога
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByText(/ИТОГИ ПАРТИИ/i)).toBeDefined();
  });

  it('корректно сбрасывает таймер саспенса при размонтировании и при нажатии «Заново» (реванш)', () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'DETECTIVE');
    const { rerender, unmount } = render(<TvBoardView gameState={initial} />);

    // Запускаем кульминацию
    act(() => {
      rerender(<TvBoardView gameState={createArrestedWinState(initial)} />);
    });
    expect(screen.getByTestId('tv-suspense-climax')).toBeDefined();

    // Имитируем «Заново» (реванш сбросил winner в null до окончания паузы)
    const freshMatch = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'DETECTIVE');
    act(() => {
      rerender(<TvBoardView gameState={freshMatch} />);
    });
    expect(screen.queryByTestId('tv-suspense-climax')).toBeNull();
    expect(screen.queryByText(/ИТОГИ ПАРТИИ/i)).toBeNull();

    // Запускаем кульминацию повторно и размонтируем до истечения таймера
    act(() => {
      rerender(<TvBoardView gameState={createArrestedWinState(freshMatch)} />);
    });
    expect(screen.getByTestId('tv-suspense-climax')).toBeDefined();
    unmount();

    act(() => {
      vi.advanceTimersByTime(TV_SUSPENSE_CLIMAX_MS + 500);
    });
    const unmountedWarnings = errorSpy.mock.calls.filter((call) =>
      String(call[0]).includes('unmounted component')
    );
    expect(unmountedWarnings).toHaveLength(0);
  });

  it('на мобильном контроллере вызывает navigator.vibrate и выдерживает паузу саспенса перед экраном итога', () => {
    vi.useFakeTimers();
    vi.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(false);
    const vibrateMock = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      configurable: true,
      writable: true,
    });

    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'DETECTIVE');
    const onDispatchAction = vi.fn();
    const { rerender, unmount } = render(
      <MobileControllerView
        gameState={initial}
        playerRole="DETECTIVE"
        onDispatchAction={onDispatchAction}
      />
    );

    act(() => {
      rerender(
        <MobileControllerView
          gameState={createArrestedWinState(initial)}
          playerRole="DETECTIVE"
          onDispatchAction={onDispatchAction}
        />
      );
    });

    expect(vibrateMock).toHaveBeenCalledTimes(1);
    expect(vibrateMock).toHaveBeenCalledWith(100);
    expect(screen.getByTestId('controller-suspense-climax')).toBeDefined();
    expect(screen.queryByText(/ВАША ПОБЕДА/i)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(TV_SUSPENSE_CLIMAX_MS + 50);
    });

    expect(screen.getByText(/ВАША ПОБЕДА/i)).toBeDefined();
    unmount();
  });

  it('подсвечивает стрелки направления сдвига по краям выбранного ряда и столбца с учётом Anti-Undo и без утечки роли', () => {
    const state = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'KILLER');
    state.lastShift = null;

    // 1. Выбран ряд #2 без явного направления — видны обе стрелки (влево и вправо) и подсвечен номер ряда 2
    const { rerender } = render(
      <TvBoardView gameState={state} selectedLine={{ type: 'ROW', index: 1 }} />
    );
    expect(screen.getByTestId('tv-board-row-indices').children).toHaveLength(5);
    expect(screen.getByTestId('tv-board-col-indices').children).toHaveLength(5);
    expect(screen.getByTestId('tv-board-row-indices').children[1].getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('tv-shift-preview-arrows')).toBeDefined();
    expect(screen.getByTestId('tv-shift-preview-arrow-left')).toBeDefined();
    expect(screen.getByTestId('tv-shift-preview-arrow-right')).toBeDefined();
    expect(screen.queryByTestId('tv-shift-preview-arrow-up')).toBeNull();
    expect(screen.queryByTestId('tv-shift-preview-arrow-down')).toBeNull();

    // 2. Выбран столбец #3 — видны стрелки вверх и вниз
    rerender(<TvBoardView gameState={state} selectedLine={{ type: 'COL', index: 2 }} />);
    expect(screen.getByTestId('tv-shift-preview-arrow-up')).toBeDefined();
    expect(screen.getByTestId('tv-shift-preview-arrow-down')).toBeDefined();
    expect(screen.queryByTestId('tv-shift-preview-arrow-left')).toBeNull();
    expect(screen.queryByTestId('tv-shift-preview-arrow-right')).toBeNull();

    // 3. Anti-Undo: если ряд #2 только что сдвигали вправо (FORWARD), стрелка влево (BACKWARD) скрыта
    const stateWithLastShift: GameState = {
      ...state,
      lastShift: { type: 'ROW', index: 1, direction: 'FORWARD' },
    };
    rerender(<TvBoardView gameState={stateWithLastShift} selectedLine={{ type: 'ROW', index: 1 }} />);
    expect(screen.queryByTestId('tv-shift-preview-arrow-left')).toBeNull();
    expect(screen.getByTestId('tv-shift-preview-arrow-right')).toBeDefined();

    // 4. Явное направление FORWARD показывает только правую стрелку
    rerender(
      <TvBoardView
        gameState={state}
        selectedLine={{ type: 'ROW', index: 1, direction: 'FORWARD' }}
      />
    );
    expect(screen.queryByTestId('tv-shift-preview-arrow-left')).toBeNull();
    expect(screen.getByTestId('tv-shift-preview-arrow-right')).toBeDefined();
  });
});
