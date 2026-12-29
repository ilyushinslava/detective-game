// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { summarizeCase } from '../../CaseChronicle';
import { TvVictoryScreen } from '../TvVictoryScreen';
import { TvBoardView } from '../TvBoardView';
import { createInitialState } from '../../../utils/gameLogic';
import { getCharacterPortraitPath } from '../../../constants/characterImages';
import type { Character } from '../../../types/game';

const mockKiller: Character = {
  id: 'c1',
  name: 'Виктор Морозов',
  role: 'KILLER',
  isAlive: true,
  isRevealed: false,
};

const mockDetective: Character = {
  id: 'c2',
  name: 'Анна Соколова',
  role: 'DETECTIVE',
  isAlive: true,
  isRevealed: false,
};

describe('TvVictoryScreen Component (Stage 3)', () => {
  it.each([6, 7, 8, 9])('показывает победителя и трофеи остальных при %i агентах', count => {
    const state = createInitialState('SECRET_SERVICE', 'ONLINE', 'KILLER', count);
    const spies = state.spies!;
    state.winner = 'DETECTIVE';
    state.winningSpyIndex = count - 1;
    state.activeSpyIndex = 0;
    spies.forEach((spy, i) => { spy.trophies = i % 3; });
    const winner = spies[count - 1];
    winner.trophies = 3;
    const persona = state.board.flat().find(card => card.id === winner.secretId)!;
    render(<TvBoardView gameState={state} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(winner.name);
    expect(screen.getByRole('img', { name: persona.name }).getAttribute('src'))
      .toBe(getCharacterPortraitPath(winner.secretId));
    const columns = screen.getAllByRole('list');
    expect(columns).toHaveLength(count === 6 ? 1 : 2);
    expect(columns.every(column => column.classList.contains('divide-y'))).toBe(true);
    expect(screen.getAllByRole('listitem').map(row => row.textContent))
      .toEqual(spies.slice(0, -1).map(spy => spy.name + spy.trophies));
  });

  it('считает живых, отбирает четыре события по порядку и раскрывает хронику с пульта', () => {
    const summary = summarizeCase({
      board: [[mockKiller, { ...mockDetective, isAlive: false }]], turnCount: 7,
      log: ['Раунд 1: Первый ход.', 'Ликвидация', 'Опрос', 'Смена ряда', 'Проверка алиби', 'Точное задержание!'],
    });
    expect(summary).toEqual({ turns: 7, survivors: 1,
      events: ['Ликвидация', 'Смена ряда', 'Проверка алиби', 'Точное задержание!'] });
    const restart = vi.fn();
    render(<TvVictoryScreen winner="DETECTIVE" mode="MANIAC_VS_OPERATIVE"
      chronicle={summary} onRestart={restart} onExitToLobby={vi.fn()} />);
    const toggle = screen.getByRole('button', { name: 'Хроника дела' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    // Первый ArrowUp переводит фокус на радиокнопки ролей, второй — на Хронику дела
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(document.activeElement?.getAttribute('role')).toBe('radio');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(document.activeElement?.getAttribute('data-rematch-role')).toBe('RANDOM');
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByText('Выжило 1')).toBeDefined();
    expect(screen.getByText('Ходов 7')).toBeDefined();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(restart).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    expect(screen.queryByText('Выжило 1')).toBeNull();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('отображает 10-foot экран победы детектива с разоблачением тайной личности преступника', () => {
    render(
      <TvVictoryScreen
        winner="DETECTIVE"
        mode="MANIAC_VS_OPERATIVE"
        killer={{ ...mockKiller, isArrested: true }}
        detective={mockDetective}
        killerNickname="ShadowAgent"
        detectiveNickname="InspectorSherlock"
        elapsedTime="03:45"
        turnCount={14}
        eliminatedCount={3}
        onRestart={vi.fn()}
        onExitToLobby={vi.fn()}
      />
    );

    // Заголовок победы оперативника
    expect(screen.getByText(/ПОБЕДА: ОПЕРАТИВНИК/i)).toBeDefined();
    expect(screen.getByText(/ДЕЛО РАСКРЫТО/i)).toBeDefined();

    // Разоблаченное имя преступника и его никнейм
    expect(screen.getByText('Виктор Морозов')).toBeDefined();
    expect(screen.getByText('ShadowAgent')).toBeDefined();

    // Детектив и статистика партии
    expect(screen.getByText('Анна Соколова')).toBeDefined();
    expect(screen.getByText(/InspectorSherlock/i)).toBeDefined();
    expect(screen.getByText('03:45')).toBeDefined();
    expect(screen.getByText('14')).toBeDefined();
    expect(screen.getByText('3')).toBeDefined();

    // Компактная облегающая лента-штамп АРЕСТОВАН (1 строка, строго выше плашки имени)
    const stampBand = screen.getByTestId('tv-victory-stamp-band');
    expect(stampBand.className).toContain('neo-stamp-band--arrested');
    expect(stampBand.textContent?.trim()).toBe('АРЕСТОВАН');
  });

  it('поддерживает навигацию D-Pad пульта ТВ: переключение фокуса и активацию по Enter', () => {
    const onRestart = vi.fn();
    const onExitToLobby = vi.fn();

    render(
      <TvVictoryScreen
        winner="KILLER"
        mode="THIEF_HUNT"
        killer={mockKiller}
        detective={mockDetective}
        onRestart={onRestart}
        onExitToLobby={onExitToLobby}
      />
    );

    expect(screen.getByText(/ПОБЕДА: ГРАБИТЕЛЬ/i)).toBeDefined();

    // Начальный фокус на RESTART -> нажатие Enter вызывает onRestart
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /СЫГРАТЬ ЕЩЁ/ }));
    fireEvent.keyDown(window, { key: 'Enter', keyCode: 13 });
    expect(onRestart).toHaveBeenCalledTimes(1);

    // Нажатие ArrowRight переключает фокус на LOBBY
    fireEvent.keyDown(window, { key: 'ArrowRight', keyCode: 39 });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'В ТВ-ЛОББИ' }));

    // Нажатие Enter вызывает onExitToLobby
    fireEvent.keyDown(window, { key: 'Enter', keyCode: 13 });
    expect(onExitToLobby).toHaveBeenCalledTimes(1);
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
