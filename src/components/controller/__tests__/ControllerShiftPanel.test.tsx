// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ControllerShiftPanel } from '../ControllerShiftPanel';
import type { LastShift } from '../../../types/game';
import { ALL_CHARACTERS } from '../../../constants/characters';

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

describe('ControllerShiftPanel — Манёвр', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('показывает заголовок «МАНЁВР», переключатель оси РЯД | СТОЛБЕЦ и не содержит слово «Рельсы» или переключатель режимов', () => {
    const { container } = renderPanel();

    expect(screen.getByRole('dialog', { name: 'Манёвр' })).toBeDefined();
    expect(screen.getByText('МАНЁВР')).toBeDefined();
    expect(screen.getByTestId('shift-axis-row')).toBeDefined();
    expect(screen.getByTestId('shift-axis-col')).toBeDefined();

    // Нет слова «Рельсы» и нет переключателя режимов / «Перекрёстка»
    expect(container.textContent).not.toMatch(/рельс/i);
    expect(container.textContent).not.toMatch(/перекр[её]ст/i);
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('выполняет цепочку LINE_PREVIEW -> PREVIEW_SHIFT -> SHIFT_BOARD без сетевого спама', () => {
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5 });
    const track = screen.getByTestId('shift-track-2');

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

  it('отменяет превью без сдвига при возврате к центру и при pointercancel', () => {
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5 });
    const track = screen.getByTestId('shift-track-1');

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

  it('блокирует Anti-Undo, показывает рубиновую пломбу и не отправляет сдвиг', () => {
    const lastShift: LastShift = { type: 'ROW', index: 0, direction: 'FORWARD' };
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5, lastShift });

    expect(screen.getByTestId('shift-anti-undo-0-LEFT')).toBeDefined();

    const track = screen.getByTestId('shift-track-0');
    fireEvent.pointerDown(track, { pointerId: 1, clientX: 120, clientY: 24, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 60, clientY: 24 });

    expect(track.getAttribute('data-blocked')).toBe('true');
    expect(track.getAttribute('data-armed')).toBe('false');
    expect(screen.getByTestId('shift-status-caption').textContent).toMatch(/Обратный ход запрещён/i);

    fireEvent.pointerUp(track, { pointerId: 1, clientX: 60, clientY: 24 });
    expect(props.handleExecuteShift).not.toHaveBeenCalled();
  });

  it('сбрасывает активный свайп и превью при lostpointercapture и window.blur', () => {
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5 });
    const track = screen.getByTestId('shift-track-2');

    // lostpointercapture
    fireEvent.pointerDown(track, { pointerId: 1, clientX: 120, clientY: 24, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 170, clientY: 24 });
    fireEvent.lostPointerCapture(track, { pointerId: 1, clientX: 170, clientY: 24 });
    expect(props.updateLinePreview).toHaveBeenLastCalledWith(null, { silent: true, kind: 'CLEAR' });
    expect(props.handleExecuteShift).not.toHaveBeenCalled();

    // window.blur
    fireEvent.pointerDown(track, { pointerId: 2, clientX: 120, clientY: 24, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 2, clientX: 170, clientY: 24 });
    fireEvent(window, new Event('blur'));
    expect(props.updateLinePreview).toHaveBeenLastCalledWith(null, { silent: true, kind: 'CLEAR' });
    expect(props.handleExecuteShift).not.toHaveBeenCalled();
  });

  it('коммитит быстрый флик в одном кадре через trackDragRef', () => {
    const { props } = renderPanel({ selectedAxis: 'ROW', boardSize: 5 });
    const track = screen.getByTestId('shift-track-3');

    fireEvent.pointerDown(track, { pointerId: 9, clientX: 100, clientY: 20, button: 0 });
    fireEvent.pointerMove(track, { pointerId: 9, clientX: 165, clientY: 20 });
    fireEvent.pointerUp(track, { pointerId: 9, clientX: 165, clientY: 20 });

    expect(props.handleExecuteShift).toHaveBeenCalledTimes(1);
    expect(props.handleExecuteShift).toHaveBeenCalledWith('RIGHT', { type: 'ROW', index: 3 });
  });

  it.each([
    { size: 5 },
    { size: 6 },
    { size: 7 },
  ])('корректно рендерит $size дорожек без портретов и имён персонажей', ({ size }) => {
    const { container } = renderPanel({ boardSize: size });
    expect(container.querySelectorAll('[data-testid^="shift-track-"]')).toHaveLength(size);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    for (const char of ALL_CHARACTERS.slice(0, 10)) {
      expect(container.textContent).not.toContain(char.name);
    }
  });
});
