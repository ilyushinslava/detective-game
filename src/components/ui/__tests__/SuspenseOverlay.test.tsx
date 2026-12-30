// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, cleanup, fireEvent } from '@testing-library/react';
import { SuspenseOverlay } from '../SuspenseOverlay';
import { useSuspenseClimax } from '../../../hooks/useSuspenseClimax';
import { getCharacterPortraitPath } from '../../../constants/characterImages';
import { createInitialState } from '../../../utils/gameLogic';
import {
  KILL_SUSPENSE_BUILDUP_MS,
  KILL_SUSPENSE_CLIMAX_MS,
  SUSPENSE_BUILDUP_MS,
  TV_SUSPENSE_CLIMAX_MS,
  resolveAccusationSuspenseClimax,
} from '../../../utils/tvDramaturgy';
import type { GameState } from '../../../types/game';

vi.mock('../../../utils/audio', () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock('../../../utils/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

function SuspenseHarness({
  gameState,
  isPaused = false,
}: {
  gameState: GameState;
  isPaused?: boolean;
}) {
  const { suspenseClimax } = useSuspenseClimax({ gameState, isPaused });
  return <SuspenseOverlay climax={suspenseClimax} />;
}

describe('SuspenseOverlay & useSuspenseClimax', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it('показывает фазу нагнетания при аресте, раскрывает штамп и очищается через TV_SUSPENSE_CLIMAX_MS', () => {
    vi.useFakeTimers();
    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
    const { rerender } = render(<SuspenseHarness gameState={initial} />);

    expect(screen.queryByTestId('game-suspense-overlay')).toBeNull();

    const killerId = initial.killerSecretId;
    const winState: GameState = {
      ...initial,
      board: initial.board.map((row) =>
        row.map((c) => (c.id === killerId ? { ...c, isArrested: true } : c))
      ),
      winner: 'DETECTIVE',
    };

    act(() => {
      rerender(<SuspenseHarness gameState={winState} />);
    });

    // Фаза 1: нагнетание (пульсирующий прицел, штамп ещё не ударил)
    const overlay = screen.getByTestId('game-suspense-overlay');
    expect(overlay.getAttribute('data-suspense-phase')).toBe('buildup');
    expect(screen.getByTestId('game-suspense-overlay-reticle')).toBeDefined();
    expect(screen.queryByTestId('game-suspense-overlay-stamp')).toBeNull();

    // Фаза 2: удар штампа после SUSPENSE_BUILDUP_MS
    act(() => {
      vi.advanceTimersByTime(SUSPENSE_BUILDUP_MS + 20);
    });
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-phase')).toBe('reveal');
    expect(screen.getByTestId('game-suspense-overlay-stamp').textContent).toBe('АРЕСТОВАН');

    // Завершение: оверлей исчезает
    act(() => {
      vi.advanceTimersByTime(TV_SUSPENSE_CLIMAX_MS);
    });
    expect(screen.queryByTestId('game-suspense-overlay')).toBeNull();
  });

  it('показывает синий штамп АЛИБИ при ложном обвинении во время матча', () => {
    vi.useFakeTimers();
    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
    const targetCard = initial.board.flat().find((c) => c.id !== initial.killerSecretId)!;
    const { rerender } = render(<SuspenseHarness gameState={initial} />);

    const missState: GameState = {
      ...initial,
      falseAccusations: (initial.falseAccusations ?? 0) + 1,
      board: initial.board.map((row) =>
        row.map((c) => (c.id === targetCard.id ? { ...c, isExonerated: true } : c))
      ),
    };

    act(() => {
      rerender(<SuspenseHarness gameState={missState} />);
    });

    act(() => {
      vi.advanceTimersByTime(SUSPENSE_BUILDUP_MS + 20);
    });

    const stamp = screen.getByTestId('game-suspense-overlay-stamp');
    expect(stamp.textContent).toBe('АЛИБИ');
    expect(stamp.className).toContain('neo-stamp-band--alibi');
  });

  it('показывает короткую кинематографику убийства со штампом УБИТ и outcome=killed', () => {
    vi.useFakeTimers();
    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
    const targetCard = initial.board.flat().find((c) => c.id !== initial.killerSecretId)!;
    const { rerender } = render(<SuspenseHarness gameState={initial} />);

    const killedState: GameState = {
      ...initial,
      killCount: initial.killCount + 1,
      board: initial.board.map((row) =>
        row.map((c) => (c.id === targetCard.id ? { ...c, isAlive: false } : c))
      ),
    };

    act(() => {
      rerender(<SuspenseHarness gameState={killedState} />);
    });

    const overlay = screen.getByTestId('game-suspense-overlay');
    expect(overlay.getAttribute('data-suspense-phase')).toBe('buildup');
    expect(overlay.getAttribute('data-suspense-outcome')).toBe('killed');

    act(() => {
      vi.advanceTimersByTime(KILL_SUSPENSE_BUILDUP_MS + 20);
    });
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-phase')).toBe('reveal');
    const stamp = screen.getByTestId('game-suspense-overlay-stamp');
    expect(stamp.textContent).toBe('УБИТ');
    expect(stamp.className).toContain('neo-stamp-band--dead');

    act(() => {
      vi.advanceTimersByTime(KILL_SUSPENSE_CLIMAX_MS);
    });
    expect(screen.queryByTestId('game-suspense-overlay')).toBeNull();
  });

  it('показывает штамп РАСКРЫТ и outcome=exposed при разоблачении шпиона в SECRET_SERVICE', () => {
    vi.useFakeTimers();
    const initial = createInitialState('SECRET_SERVICE', 'PVP', 'KILLER', 2);
    const targetCard = initial.board[0][0];
    const { rerender } = render(<SuspenseHarness gameState={initial} />);

    const exposedState: GameState = {
      ...initial,
      board: initial.board.map((row) =>
        row.map((c) => (c.id === targetCard.id ? { ...c, unmaskedSpyIndex: 1, isAlive: false } : c))
      ),
    };

    act(() => {
      rerender(<SuspenseHarness gameState={exposedState} />);
    });

    const overlay = screen.getByTestId('game-suspense-overlay');
    expect(overlay.getAttribute('data-suspense-phase')).toBe('buildup');
    expect(overlay.getAttribute('data-suspense-outcome')).toBe('exposed');

    act(() => {
      vi.advanceTimersByTime(SUSPENSE_BUILDUP_MS + 20);
    });

    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-phase')).toBe('reveal');
    const stamp = screen.getByTestId('game-suspense-overlay-stamp');
    expect(stamp.textContent).toBe('РАСКРЫТ');
    expect(stamp.className).toContain('neo-stamp-band--exposed');

    act(() => {
      vi.advanceTimersByTime(TV_SUSPENSE_CLIMAX_MS);
    });
    expect(screen.queryByTestId('game-suspense-overlay')).toBeNull();
  });

  it('мгновенно пропускает саспенс при prefers-reduced-motion: reduce', () => {
    vi.useFakeTimers();
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
    const { rerender } = render(<SuspenseHarness gameState={initial} />);

    const killerId = initial.killerSecretId;
    const winState: GameState = {
      ...initial,
      board: initial.board.map((row) =>
        row.map((c) => (c.id === killerId ? { ...c, isArrested: true } : c))
      ),
      winner: 'DETECTIVE',
    };

    act(() => {
      rerender(<SuspenseHarness gameState={winState} />);
    });

    expect(screen.queryByTestId('game-suspense-overlay')).toBeNull();
  });

  it('безопасно отменяет саспенс при паузе и размонтировании без утечек', () => {
    vi.useFakeTimers();
    const initial = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
    const { rerender, unmount } = render(<SuspenseHarness gameState={initial} />);

    const killerId = initial.killerSecretId;
    const winState: GameState = {
      ...initial,
      board: initial.board.map((row) =>
        row.map((c) => (c.id === killerId ? { ...c, isArrested: true } : c))
      ),
      winner: 'DETECTIVE',
    };

    act(() => {
      rerender(<SuspenseHarness gameState={winState} />);
    });
    expect(screen.getByTestId('game-suspense-overlay')).toBeDefined();

    // Открытие паузы сбрасывает оверлей
    act(() => {
      rerender(<SuspenseHarness gameState={winState} isPaused={true} />);
    });
    expect(screen.queryByTestId('game-suspense-overlay')).toBeNull();

    unmount();
    act(() => {
      vi.advanceTimersByTime(TV_SUSPENSE_CLIMAX_MS + 500);
    });
  });

  it('выставляет корректный data-suspense-outcome в резервных ветках recentAction (ARREST, CAPTURE_SPY, miss)', () => {
    const base = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'DETECTIVE');
    const targetId = base.killerSecretId;
    const winState: GameState = {
      ...base,
      winner: 'DETECTIVE',
      log: [],
    };
    const now = 10_000;

    // 1. Успешный арест через recentAction (tone: 'law', но outcome должен быть 'caught', а не 'alibi')
    const arrestClimax = resolveAccusationSuspenseClimax({
      gameState: winState,
      prevArrestedIds: new Set(),
      prevUnmaskedSpyIds: new Set(),
      prevDuelAccusationsCount: 0,
      recentAction: { type: 'ARREST', targetId, isMiss: false, at: now - 200 },
      now,
    });
    expect(arrestClimax?.outcome).toBe('caught');
    const { rerender } = render(<SuspenseOverlay climax={arrestClimax} reducedMotion />);
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-outcome')).toBe('caught');

    // 2. Разоблачение шпиона через recentAction (CAPTURE_SPY → 'exposed')
    const spyClimax = resolveAccusationSuspenseClimax({
      gameState: { ...winState, mode: 'SECRET_SERVICE' },
      prevArrestedIds: new Set(),
      prevUnmaskedSpyIds: new Set(),
      prevDuelAccusationsCount: 0,
      recentAction: { type: 'CAPTURE_SPY', targetId, isMiss: false, at: now - 200 },
      now,
    });
    expect(spyClimax?.outcome).toBe('exposed');
    rerender(<SuspenseOverlay climax={spyClimax} reducedMotion />);
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-outcome')).toBe('exposed');

    // 3. Ошибочное обвинение через recentAction (isMiss: true → 'alibi')
    const missClimax = resolveAccusationSuspenseClimax({
      gameState: { ...winState, winner: 'KILLER' },
      prevArrestedIds: new Set(),
      prevUnmaskedSpyIds: new Set(),
      prevDuelAccusationsCount: 0,
      recentAction: { type: 'ACCUSE', targetId, isMiss: true, at: now - 200 },
      now,
    });
    expect(missClimax?.outcome).toBe('alibi');
    rerender(<SuspenseOverlay climax={missClimax} reducedMotion />);
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-outcome')).toBe('alibi');
  });

  it('выставляет корректный data-suspense-outcome в резервной ветке журнала (arrest / exposed / miss)', () => {
    const base = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'DETECTIVE');

    // 1. Задержание по записи лога при победе Детектива (tone: 'law', но outcome: 'caught')
    const arrestLogClimax = resolveAccusationSuspenseClimax({
      gameState: {
        ...base,
        winner: 'DETECTIVE',
        log: ['Арест преступника завершён успешно.'],
      },
      prevArrestedIds: new Set(),
      prevUnmaskedSpyIds: new Set(),
      prevDuelAccusationsCount: 0,
    });
    expect(arrestLogClimax?.outcome).toBe('caught');
    const { rerender } = render(<SuspenseOverlay climax={arrestLogClimax} reducedMotion />);
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-outcome')).toBe('caught');

    // 2. Разоблачение шпиона по записи лога в SECRET_SERVICE (outcome: 'exposed')
    const spyBase = createInitialState('SECRET_SERVICE', 'ONLINE', 'DETECTIVE');
    const spyLogClimax = resolveAccusationSuspenseClimax({
      gameState: {
        ...spyBase,
        winner: 'DETECTIVE',
        log: ['Шпион разоблачён оперативной группой.'],
      },
      prevArrestedIds: new Set(),
      prevUnmaskedSpyIds: new Set(),
      prevDuelAccusationsCount: 0,
    });
    expect(spyLogClimax?.outcome).toBe('exposed');
    rerender(<SuspenseOverlay climax={spyLogClimax} reducedMotion />);
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-outcome')).toBe('exposed');

    // 3. Ложное обвинение в логе (outcome: 'alibi')
    const missLogClimax = resolveAccusationSuspenseClimax({
      gameState: {
        ...base,
        winner: 'KILLER',
        log: ['Ложное обвинение! Лимит обвинений исчерпан.'],
      },
      prevArrestedIds: new Set(),
      prevUnmaskedSpyIds: new Set(),
      prevDuelAccusationsCount: 0,
    });
    expect(missLogClimax?.outcome).toBe('alibi');
    rerender(<SuspenseOverlay climax={missLogClimax} reducedMotion />);
    expect(screen.getByTestId('game-suspense-overlay').getAttribute('data-suspense-outcome')).toBe('alibi');
  });

  it('использует штатный хелпер портретов без loading=lazy, не рендерит битый img для синтетических targetId и показывает fallback при ошибке загрузки', () => {
    expect(getCharacterPortraitPath('c1')).toBeTruthy();
    expect(getCharacterPortraitPath('false-accusation')).toBe('');
    expect(getCharacterPortraitPath('spy-miss-5')).toBe('');

    const { container, rerender } = render(
      <SuspenseOverlay
        reducedMotion
        climax={{
          targetId: 'c1',
          targetName: 'Агент Альфа',
          stampText: 'АРЕСТОВАН',
          tone: 'threat',
          outcome: 'caught',
        }}
      />
    );

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(getCharacterPortraitPath('c1'));
    expect(img?.getAttribute('loading')).toBeNull();

    // При ошибке загрузки портрета показывается силуэт-fallback вместо битого img
    fireEvent.error(img!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('game-suspense-overlay-portrait-fallback')).toBeDefined();

    // Для синтетического targetId без реального персонажа битый img не рендерится
    rerender(
      <SuspenseOverlay
        reducedMotion
        climax={{
          targetId: 'spy-miss-5',
          stampText: 'АЛИБИ',
          tone: 'law',
          outcome: 'alibi',
        }}
      />
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByTestId('game-suspense-overlay-portrait-fallback')).toBeNull();
  });
});
