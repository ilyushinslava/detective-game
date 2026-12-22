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
