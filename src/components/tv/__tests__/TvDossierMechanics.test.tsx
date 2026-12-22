// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TvBoardView } from '../TvBoardView';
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
  it('показывает сургучный штамп ЖЕРТВА / ВЫБЫЛ, вскрывает конверт улики и не рендерит «Накал в городе»', () => {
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

    // 3. Шкала «Накал в городе» полностью удалена из ТВ-режима
    expect(screen.queryByTestId('tv-city-tension')).toBeNull();
    expect(screen.queryByText(/НАКАЛ В ГОРОДЕ/i)).toBeNull();
  });
});
