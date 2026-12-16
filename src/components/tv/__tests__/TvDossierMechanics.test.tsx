// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { soundManager } from '../../../utils/audio';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { TvLobbyView } from '../TvLobbyView';
import { TvBoardView } from '../TvBoardView';
import { TvVictoryScreen } from '../TvVictoryScreen';
import type { Character, GameState } from '../../../types/game';

const createBoard = (deadCount = 0): Character[][] => {
  const rows: Character[][] = [];
  let idx = 1;
  for (let r = 0; r < 5; r++) {
    const row: Character[] = [];
    for (let c = 0; c < 5; c++) {
      row.push({
        id: `c${idx}`,
        name: `Персонаж ${idx}`,
        isAlive: idx > deadCount,
        isExonerated: false,
      });
      idx += 1;
    }
    rows.push(row);
  }
  return rows;
};

const createState = (overrides: Partial<GameState> = {}): GameState => ({
  mode: 'MANIAC_VS_OPERATIVE',
  opponent: 'ONLINE',
  playerRole: 'DETECTIVE',
  boardSize: 5,
  board: createBoard(0),
  currentTurn: 'KILLER',
  killerSecretId: 'c2',
  detectiveSecretId: 'c3',
  detectiveHand: [],
  evidenceDeck: [],
  victimList: ['c1'],
  killCount: 0,
  winner: null,
  log: [],
  lastShift: null,
  lastInterrogation: null,
  ...overrides,
});

describe('TV Neo-Noir Stage 2 & Dossier Mechanics', () => {
  it('даёт тик только при высоком накале в последние 10 секунд и останавливается на паузе', () => {
    vi.useFakeTimers();
    const tick = vi.spyOn(soundManager, 'playTensionTick').mockImplementation(() => {});
    const deadline = Date.now() + 11000;
    const high = createState({ board: createBoard(7) });
    const { rerender, unmount } = render(<TvBoardView gameState={high} turnDeadline={deadline} />);
    try {
      expect(tick).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1000));
      expect(tick).toHaveBeenCalledWith(10);
      rerender(<TvBoardView gameState={high} turnDeadline={null} />);
      act(() => vi.advanceTimersByTime(1000));
      rerender(<TvBoardView gameState={createState()} turnDeadline={deadline} />);
      act(() => vi.advanceTimersByTime(1000));
      expect(tick).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
      tick.mockRestore();
      vi.useRealTimers();
    }
  });

  it('рендерит реальные баннеры режимов в TvLobbyView и позывные игроков без truncate', () => {
    const { container } = render(
      <TvLobbyView
        roomCode="NOIR1"
        morseCode="..-.-.."
        players={{
          p1: { nickname: 'Инспектор Константин Громов', isHost: true },
        }}
        readyClients={new Set(['p1'])}
      />
    );

    const imgs = Array.from(container.querySelectorAll('img')).map((el) => el.getAttribute('src') || '');
    expect(imgs.some((src) => src.includes('/assets/modes/maniac-banner.webp'))).toBe(true);
    expect(imgs.some((src) => src.includes('/assets/modes/thief-banner.webp'))).toBe(true);
    expect(imgs.some((src) => src.includes('/assets/modes/secret-service-banner.webp'))).toBe(true);

    const nickEl = screen.getByText('Инспектор Константин Громов');
    expect(nickEl.className).not.toContain('truncate');
  });

  it('показывает сургучный штамп ЖЕРТВА / ВЫБЫЛ, вскрывает конверт улики и переключает Накал в городе', () => {
    const initialState = createState({ board: createBoard(1), killCount: 0, log: [] });
    const { rerender } = render(<TvBoardView gameState={initialState} />);

    // 1. Штамп ЖЕРТВА в режиме маньяка
    const stamp = screen.getByTestId('tv-eliminated-stamp');
    expect(stamp.textContent).toBe('ЖЕРТВА');
    expect(stamp.className).not.toContain('truncate');

    // 2. Конверт «Улика раунда»: закрыт на раунде 1, открывается по клику и при смене раунда
    const envelope = screen.getByTestId('tv-evidence-envelope');
    expect(envelope.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText('Вскрыть')).toBeTruthy();
    expect(screen.queryByTestId('tv-evidence-text')).toBeNull();

    fireEvent.click(envelope);
    expect(envelope.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Свернуть')).toBeTruthy();
    expect(screen.getByTestId('tv-evidence-text').textContent).toBeTruthy();

    // Закроем вручную и проверим автооткрытие на раунде 2
    fireEvent.click(envelope);
    expect(envelope.getAttribute('aria-expanded')).toBe('false');

    const round2State = createState({
      mode: 'THIEF_HUNT',
      board: createBoard(1),
      log: ['Ход 1', 'Ход 2'],
    });
    rerender(<TvBoardView gameState={round2State} />);
    expect(screen.getByTestId('tv-evidence-envelope').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('tv-eliminated-stamp').textContent).toBe('ВЫБЫЛ');

    // 3. Шкала «Накал в городе»: ручное циклическое переключение 4 уровней
    const tensionBtn = screen.getByTestId('tv-city-tension');
    const tensionLabel = screen.getByTestId('tv-city-tension-label');
    const initialLabel = tensionLabel.textContent;
    expect(['ШТАТНЫЙ РЕЖИМ', 'ТРЕВОГА', 'ПАРАНОЙЯ', 'ПАНИКА']).toContain(initialLabel);

    const seenLabels = new Set<string>([initialLabel || '']);
    for (let i = 0; i < 4; i++) {
      fireEvent.click(tensionBtn);
      seenLabels.add(screen.getByTestId('tv-city-tension-label').textContent || '');
    }
    expect(seenLabels.has('ШТАТНЫЙ РЕЖИМ')).toBe(true);
    expect(seenLabels.has('ТРЕВОГА')).toBe(true);
    expect(seenLabels.has('ПАРАНОЙЯ')).toBe(true);
    expect(seenLabels.has('ПАНИКА')).toBe(true);
  });

  it('отображает экран победы ТВ без truncate на именах, ролях и позывных', () => {
    render(
      <TvVictoryScreen
        winner="DETECTIVE"
        mode="MANIAC_VS_OPERATIVE"
        killer={{ id: 'c1', name: 'Александр Вениаминович Воронов', isAlive: false, isExonerated: false }}
        detective={{ id: 'c2', name: 'Екатерина Станиславовна Морозова', isAlive: true, isExonerated: true }}
        killerNickname="ДлинныйПозывнойПреступника"
        detectiveNickname="ДлинныйПозывнойДетектива"
        onRestart={vi.fn()}
        onExitToLobby={vi.fn()}
      />
    );

    expect(screen.getByText('Александр Вениаминович Воронов').className).not.toContain('truncate');
    expect(screen.getByText('ДлинныйПозывнойПреступника').className).not.toContain('truncate');
    expect(screen.getByText('Екатерина Станиславовна Морозова').className).not.toContain('truncate');
    expect(screen.getByText(/ДлинныйПозывнойДетектива/).className).not.toContain('truncate');
  });
});
