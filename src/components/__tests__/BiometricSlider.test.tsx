// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { BiometricSlider } from '../BiometricSlider';

vi.mock('../../utils/haptics', () => ({ triggerHaptic: vi.fn() }));
afterEach(cleanup);

it.each(['Enter', ' ', 'click'])('запускает поиск один раз по %s', (key) => {
  const onTrigger = vi.fn();
  const { getByRole } = render(<BiometricSlider onTrigger={onTrigger} />);
  const button = getByRole('button', { name: /Быстрая игра/ });
  expect(button.tabIndex).toBe(0);
  if (key === 'click') fireEvent.click(button);
  else expect(fireEvent.keyDown(button, { key })).toBe(false);
  fireEvent.click(button);
  expect(onTrigger).toHaveBeenCalledOnce();
});

it('при заблокированном поиске позволяет только отмену', () => {
  const onTrigger = vi.fn();
  const onCancel = vi.fn();
  const { getByRole, getByTestId } = render(<BiometricSlider disabled onCancel={onCancel} onTrigger={onTrigger} />);
  fireEvent.click(getByTestId('quick-play-slider'));
  fireEvent.click(getByRole('button', { name: 'Отменить поиск' }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onTrigger).not.toHaveBeenCalled();
});
