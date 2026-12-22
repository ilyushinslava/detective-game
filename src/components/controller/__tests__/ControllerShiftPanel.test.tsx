// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ControllerShiftPanel } from '../ControllerShiftPanel';
import { SHIFT_MODE_STORAGE_KEY } from '../shiftPanelUtils';
import type { LastShift } from '../../../types/game';
import { ALL_CHARACTERS } from '../../../constants/characters';

function mockRect(el: HTMLElement, width = 250, height = 250) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
}

function renderPanel(overrides: Partial<React.ComponentProps<typeof ControllerShiftPanel>> = {}) {
  const props: React.ComponentProps<typeof ControllerShiftPanel> = {
    shiftStep: 'SELECT_LINE',
    selectedAxis: 'ROW',
    selectedIndex: 0,
    boardSize: 5,
    lastShift: null,
    setSelectedAxis: vi.fn(),
    setSelectedIndex: vi.fn(),
    updateLinePreview: vi.fn(),
    handleResetShift: vi.fn(),
    handleExecuteShift: vi.fn(),
    ...overrides,
  };
  const view = render(<ControllerShiftPanel {...props} />);
  return { ...view, props };
}

describe('ControllerShiftPanel — Рельсы и Перекрёсток', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('переключает режимы РЕЛЬСЫ | ПЕРЕКРЁСТОК и сохраняет выбор в localStorage', () => {
    const { unmount } = renderPanel();

    const railsTab = screen.getByTestId('shift-mode-tab-rails');
    const crossTab = screen.getByTestId('shift-mode-tab-crosshair');

    // По умолчанию — РЕЛЬСЫ
    expect(railsTab.getAttribute('aria-selected')).toBe('true');
    expect(crossTab.getAttribute('aria-selected')).toBe('false');
    expect(screen.getByTestId('shift-rails-view')).toBeDefined();

    // Переключаемся на ПЕРЕКРЁСТОК
    fireEvent.click(crossTab);
    expect(crossTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('shift-crosshair-view')).toBeDefined();
    expect(window.localStorage.getItem(SHIFT_MODE_STORAGE_KEY)).toBe('crosshair');

    // При повторном монтировании восстанавливается ПЕРЕКРЁСТОК
    unmount();
    renderPanel();
    expect(screen.getByTestId('shift-mode-tab-crosshair').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('shift-crosshair-view')).toBeDefined();

    // Возвращаем на РЕЛЬСЫ
    fireEvent.click(screen.getByTestId('shift-mode-tab-rails'));
    expect(window.localStorage.getItem(SHIFT_MODE_STORAGE_KEY)).toBe('rails');
  });

  it('не падает при ошибке localStorage (приватный режим Safari)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    renderPanel();
    expect(screen.getByTestId('shift-mode-tab-rails').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByTestId('shift-mode-tab-crosshair'));
    expect(screen.getByTestId('shift-crosshair-view')).toBeDefined();
  });

  it('в режиме «Рельсы» выполняет цепочку LINE_PREVIEW -> PREVIEW_SHIFT -> SHIFT_BOARD без сетевого спама', () => {
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5 });
    const track = screen.getByTestId('shift-rail-track-2');

    // 1. pointerdown -> LINE_PREVIEW
    fireEvent.pointerDown(track, { pointerId: 1, clientX: 120, clientY: 24, button: 0 });
    expect(props.updateLinePreview).toHaveBeenCalledTimes(1);
    expect(props.updateLinePreview).toHaveBeenLastCalledWith(
      { type: 'ROW', index: 2 },
      { silent: true, kind: 'LINE' }
    );

    // 2. pointermove за порог 14px -> PREVIEW_SHIFT (однократно при том же направлении)
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 140, clientY: 24 });
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 155, clientY: 24 });
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 170, clientY: 24 });

    expect(props.updateLinePreview).toHaveBeenCalledTimes(2);
    expect(props.updateLinePreview).toHaveBeenLastCalledWith(
      { type: 'ROW', index: 2, direction: 'FORWARD' },
      { silent: true, kind: 'SHIFT' }
    );
    expect(track.getAttribute('data-armed')).toBe('true');

    // 3. pointerup за порогом 44px -> SHIFT_BOARD однократно
    fireEvent.pointerUp(track, { pointerId: 1, clientX: 170, clientY: 24 });
    expect(props.handleExecuteShift).toHaveBeenCalledTimes(1);
    expect(props.handleExecuteShift).toHaveBeenCalledWith('RIGHT', { type: 'ROW', index: 2 });

    // Повторный жест до ответа сервера заблокирован
    fireEvent.pointerDown(track, { pointerId: 2, clientX: 120, clientY: 24, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 2, clientX: 180, clientY: 24 });
    fireEvent.pointerUp(track, { pointerId: 2, clientX: 180, clientY: 24 });
    expect(props.handleExecuteShift).toHaveBeenCalledTimes(1);
  });

  it('в режиме «Рельсы» отменяет превью без сдвига при возврате к центру и при pointercancel', () => {
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5 });
    const track = screen.getByTestId('shift-rail-track-1');

    // Возврат к центру
    fireEvent.pointerDown(track, { pointerId: 1, clientX: 120, clientY: 24, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 150, clientY: 24 });
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 124, clientY: 24 });
    expect(props.updateLinePreview).toHaveBeenLastCalledWith(null, { silent: true, kind: 'CLEAR' });
    fireEvent.pointerUp(track, { pointerId: 1, clientX: 124, clientY: 24 });
    expect(props.handleExecuteShift).not.toHaveBeenCalled();

    // pointercancel
    fireEvent.pointerDown(track, { pointerId: 2, clientX: 120, clientY: 24, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 2, clientX: 175, clientY: 24 });
    fireEvent.pointerCancel(track, { pointerId: 2, clientX: 175, clientY: 24 });
    expect(props.updateLinePreview).toHaveBeenLastCalledWith(null, { silent: true, kind: 'CLEAR' });
    expect(props.handleExecuteShift).not.toHaveBeenCalled();
  });

  it('в режиме «Рельсы» блокирует Anti-Undo, показывает рубиновую пломбу и не отправляет сдвиг', () => {
    const lastShift: LastShift = { type: 'ROW', index: 0, direction: 'FORWARD' };
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5, lastShift });

    expect(screen.getByTestId('shift-rail-anti-undo-0-LEFT')).toBeDefined();

    const track = screen.getByTestId('shift-rail-track-0');
    fireEvent.pointerDown(track, { pointerId: 1, clientX: 120, clientY: 24, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 60, clientY: 24 });

    expect(track.getAttribute('data-blocked')).toBe('true');
    expect(track.getAttribute('data-armed')).toBe('false');
    expect(screen.getByTestId('shift-status-caption').textContent).toMatch(/Anti-Undo/i);

    fireEvent.pointerUp(track, { pointerId: 1, clientX: 60, clientY: 24 });
    expect(props.handleExecuteShift).not.toHaveBeenCalled();
  });

  it('в режиме «Перекрёсток» автоматически определяет ось по горизонтали и вертикали', () => {
    window.localStorage.setItem(SHIFT_MODE_STORAGE_KEY, 'crosshair');
    const { props, unmount } = renderPanel({ boardSize: 5 });

    // Переключатель оси скрыт в «Перекрёстке»
    expect(screen.queryByTestId('shift-axis-row')).toBeNull();
    expect(screen.queryByTestId('shift-axis-col')).toBeNull();

    const pad = screen.getByTestId('shift-crosshair-pad');
    mockRect(pad, 250, 250);

    // 1. Горизонтальный жест из ячейки (row=1, col=2) -> ROW 1 RIGHT
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 125, clientY: 75, button: 0 });
    expect(props.updateLinePreview).toHaveBeenCalledWith(
      { type: 'ROW', index: 1 },
      { silent: true, kind: 'LINE' }
    );
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 175, clientY: 78 });
    expect(pad.getAttribute('data-locked-axis')).toBe('ROW');
    expect(props.updateLinePreview).toHaveBeenLastCalledWith(
      { type: 'ROW', index: 1, direction: 'FORWARD' },
      { silent: true, kind: 'SHIFT' }
    );
    fireEvent.pointerUp(pad, { pointerId: 1, clientX: 175, clientY: 78 });
    expect(props.handleExecuteShift).toHaveBeenCalledWith('RIGHT', { type: 'ROW', index: 1 });

    // 2. Вертикальный жест из ячейки (row=2, col=3) -> COL 3 UP
    unmount();
    const second = renderPanel({ boardSize: 5 });
    const pad2 = screen.getByTestId('shift-crosshair-pad');
    mockRect(pad2, 250, 250);

    fireEvent.pointerDown(pad2, { pointerId: 2, clientX: 175, clientY: 125, button: 0 });
    fireEvent.pointerMove(pad2, { pointerId: 2, clientX: 178, clientY: 75 });
    expect(pad2.getAttribute('data-locked-axis')).toBe('COL');
    expect(second.props.updateLinePreview).toHaveBeenLastCalledWith(
      { type: 'COL', index: 3, direction: 'BACKWARD' },
      { silent: true, kind: 'SHIFT' }
    );
    fireEvent.pointerUp(pad2, { pointerId: 2, clientX: 178, clientY: 75 });
    expect(second.props.handleExecuteShift).toHaveBeenCalledWith('UP', { type: 'COL', index: 3 });
  });

  it('в режиме «Перекрёсток» отображает рубиновый барьер и блокирует Anti-Undo', () => {
    window.localStorage.setItem(SHIFT_MODE_STORAGE_KEY, 'crosshair');
    const lastShift: LastShift = { type: 'COL', index: 2, direction: 'BACKWARD' };
    const { props } = renderPanel({ boardSize: 5, lastShift });

    const barrier = screen.getByTestId('crosshair-anti-undo-barrier');
    expect(barrier.getAttribute('data-blocked-dir')).toBe('DOWN');

    const pad = screen.getByTestId('shift-crosshair-pad');
    mockRect(pad, 250, 250);

    // Пытаемся потянуть столбец 2 (index=2, clientX=125) вниз (DOWN -> запрещено)
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 125, clientY: 75, button: 0 });
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 125, clientY: 135 });

    expect(pad.getAttribute('data-blocked')).toBe('true');
    expect(pad.getAttribute('data-armed')).toBe('false');
    expect(screen.getByTestId('shift-status-caption').textContent).toMatch(/Anti-Undo/i);

    fireEvent.pointerUp(pad, { pointerId: 1, clientX: 125, clientY: 135 });
    expect(props.handleExecuteShift).not.toHaveBeenCalled();
  });

  it.each([
    { size: 5 },
    { size: 6 },
    { size: 7 },
  ])('корректно рендерит сетку $size×$size без портретов и имён персонажей', ({ size }) => {
    // 1. Режим «Рельсы»
    window.localStorage.setItem(SHIFT_MODE_STORAGE_KEY, 'rails');
    const { container, unmount } = renderPanel({ boardSize: size });
    expect(container.querySelectorAll('[data-testid^="shift-rail-track-"]')).toHaveLength(size);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    for (const char of ALL_CHARACTERS.slice(0, 10)) {
      expect(container.textContent).not.toContain(char.name);
    }
    unmount();

    // 2. Режим «Перекрёсток»
    window.localStorage.setItem(SHIFT_MODE_STORAGE_KEY, 'crosshair');
    const cross = renderPanel({ boardSize: size });
    expect(cross.container.querySelectorAll('[data-testid="crosshair-grid-cell"]')).toHaveLength(size * size);
    expect(screen.getByTestId('crosshair-row-labels').children).toHaveLength(size);
    expect(screen.getByTestId('crosshair-col-labels').children).toHaveLength(size);
    expect(cross.container.querySelectorAll('img')).toHaveLength(0);
    for (const char of ALL_CHARACTERS.slice(0, 10)) {
      expect(cross.container.textContent).not.toContain(char.name);
    }
  });
});
