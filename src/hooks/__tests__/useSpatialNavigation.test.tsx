// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { useSpatialNavigation } from '../useSpatialNavigation';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('возвращает фокус с body и снаружи на первую кнопку без активации', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
  const click = vi.fn();
  const { getByRole } = render(<><button>Вне</button><main><button onClick={click}>Первая</button></main></>);
  const containerRef = { current: getByRole('main') };
  renderHook(() => useSpatialNavigation({ containerRef }));
  fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(getByRole('button', { name: 'Первая' }));
  getByRole('button', { name: 'Вне' }).focus();
  fireEvent.keyDown(window, { key: 'Enter' });
  expect(document.activeElement).toBe(getByRole('button', { name: 'Первая' }));
  expect(click).not.toHaveBeenCalled();
});

it.each(['input', 'textarea'] as const)('оставляет пробел в %s', (Tag) => {
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
  const click = vi.fn();
  const { getByRole } = render(<Tag onClick={click} />);
  renderHook(() => useSpatialNavigation());
  const field = getByRole('textbox');
  field.focus();
  expect(fireEvent.keyDown(field, { key: ' ' })).toBe(true);
  expect(click).not.toHaveBeenCalled();
});

it('восстанавливает фокус на initialFocusSelector после закрытия сетевого оверлея ТВ и при потере фокуса', async () => {
  vi.useFakeTimers();
  try {
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
    const ui = (overlayOpen: boolean) => (
      <>
        {overlayOpen && <div data-tv-network-active="true" />}
        <main>
          <button type="button">Меню</button>
          <button type="button" data-tv-format-default="true">Два телефона</button>
        </main>
      </>
    );
    const { getByRole, rerender } = render(ui(true));
    const containerRef = { current: getByRole('main') };
    renderHook(() =>
      useSpatialNavigation({ containerRef, initialFocusSelector: '[data-tv-format-default]' })
    );

    vi.advanceTimersByTime(200);
    expect(document.activeElement).not.toBe(getByRole('button', { name: 'Два телефона' }));

    // Сетевой оверлей закрылся -> фокус автоматически переходит на initialFocusSelector
    rerender(ui(false));
    await Promise.resolve();
    expect(document.activeElement).toBe(getByRole('button', { name: 'Два телефона' }));

    // Если фокус потерян на body -> стрелка возвращает его на initialFocusSelector
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getByRole('button', { name: 'Два телефона' }));
  } finally {
    vi.useRealTimers();
  }
});
