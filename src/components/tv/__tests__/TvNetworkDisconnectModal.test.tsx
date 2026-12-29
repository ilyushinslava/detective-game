// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { TvNetworkDisconnectModal } from '../TvNetworkDisconnectModal';

describe('TvNetworkDisconnectModal (Network Resilience)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders nothing when isOpen is false', () => {
    render(<TvNetworkDisconnectModal isOpen={false} />);
    expect(screen.queryByText(/ПОТЕРЯ СВЯЗИ С СЕРВЕРОМ/i)).toBeNull();
  });

  it('renders cinematic overlay when isOpen is true', () => {
    render(<TvNetworkDisconnectModal isOpen={true} attempt={2} maxAttempts={10} />);
    expect(screen.getByText(/ПОТЕРЯ СВЯЗИ С СЕРВЕРОМ\. ПЕРЕПОДКЛЮЧЕНИЕ\.\.\./i)).toBeDefined();
    expect(screen.getByText(/Попытка 2 из 10/i)).toBeDefined();
  });

  it('traps and blocks all D-Pad and keyboard input when active', () => {
    render(<TvNetworkDisconnectModal isOpen={true} />);

    const keyEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    const stopPropagationSpy = vi.spyOn(keyEvent, 'stopPropagation');
    const preventDefaultSpy = vi.spyOn(keyEvent, 'preventDefault');

    window.dispatchEvent(keyEvent);

    expect(stopPropagationSpy).toHaveBeenCalled();
    expect(preventDefaultSpy).toHaveBeenCalled();
  });

  it('moves focus to the exit and restores remote focus after reconnecting', () => {
    const view = (isOpen: boolean) => (
      <>
        <button>Начать матч</button>
        <TvNetworkDisconnectModal isOpen={isOpen} />
      </>
    );
    const { rerender } = render(view(false));
    const start = screen.getByRole('button', { name: 'Начать матч' });
    start.focus();
    rerender(view(true));
    expect(document.activeElement).toBe(screen.getByTestId('connection-loss-cancel-btn'));
    rerender(view(false));
    expect(document.activeElement).toBe(start);
  });

  it('cleanly removes window listeners upon unmount', () => {
    const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<TvNetworkDisconnectModal isOpen={true} />);

    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function), true);
    expect(removeEventListenerSpy).toHaveBeenCalledWith('keyup', expect.any(Function), true);
    expect(removeEventListenerSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
    expect(removeEventListenerSpy).toHaveBeenCalledWith('click', expect.any(Function), true);
  });

  it('renders cancel button and triggers onCancel when clicked or when Escape is pressed', () => {
    const onCancelMock = vi.fn();
    render(<TvNetworkDisconnectModal isOpen={true} onCancel={onCancelMock} />);

    const cancelBtn = screen.getByTestId('connection-loss-cancel-btn');
    expect(cancelBtn).toBeDefined();

    fireEvent.click(cancelBtn);
    expect(onCancelMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancelMock).toHaveBeenCalledTimes(2);
    for (const keyCode of [23, 66]) {
      expect(fireEvent.keyDown(cancelBtn, { keyCode })).toBe(false);
    }
    for (const keyCode of [4, 8]) {
      expect(fireEvent.keyDown(window, { keyCode })).toBe(false);
    }
    expect(onCancelMock).toHaveBeenCalledTimes(6);
  });

  it('PWA-03: renders reconnect button when onReconnect is provided and invokes it on click', () => {
    const onReconnectMock = vi.fn();
    render(<TvNetworkDisconnectModal isOpen={true} isOffline={true} onReconnect={onReconnectMock} />);

    const reconnectBtn = screen.getByTestId('connection-loss-reconnect-btn');
    expect(reconnectBtn).toBeDefined();
    expect(document.activeElement).toBe(reconnectBtn);

    fireEvent.click(reconnectBtn);
    expect(onReconnectMock).toHaveBeenCalledTimes(1);
  });

  it('сохраняет выбор пульта при перерисовке, обрабатывает OK один раз и показывает причину', () => {
    const retry = vi.fn();
    const home = vi.fn();
    const view = (busy = false) => <TvNetworkDisconnectModal isOpen hideExitToMenu
      onReconnect={() => retry()} onReturnToTvHome={home} retrying={busy} diagnostic="WS close 1006" />;
    const { rerender } = render(view());
    expect(screen.getByText('WS close 1006')).toBeDefined();
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft']) {
      fireEvent.keyDown(window, { key });
      rerender(view());
      expect(document.activeElement).toBe(screen.getByTestId('connection-loss-tv-home-btn'));
      fireEvent.keyDown(window, { keyCode: 23 });
      fireEvent.keyDown(window, { key });
    }
    expect(home).toHaveBeenCalledTimes(4);
    for (const key of ['Enter', ' ', 'Space']) fireEvent.keyDown(window, { key });
    fireEvent.keyDown(window, { keyCode: 23, repeat: true });
    rerender(view(true));
    expect(screen.getByText('Подключаемся…')).toBeDefined();
    fireEvent.keyDown(window, { keyCode: 23 });
    expect(retry).toHaveBeenCalledTimes(3);
  });

  it('hides main-menu exit button on TV host (hideExitToMenu=true) and offers reconnect + TV home', () => {
    const onCancel = vi.fn();
    const onReconnect = vi.fn();
    const onReturnToTvHome = vi.fn();

    render(
      <TvNetworkDisconnectModal
        isOpen={true}
        hideExitToMenu={true}
        onCancel={onCancel}
        onReconnect={onReconnect}
        onReturnToTvHome={onReturnToTvHome}
      />
    );

    expect(screen.queryByTestId('connection-loss-cancel-btn')).toBeNull();
    expect(screen.queryByText(/В ГЛАВНОЕ МЕНЮ/i)).toBeNull();

    const reconnectBtn = screen.getByTestId('connection-loss-reconnect-btn');
    const tvHomeBtn = screen.getByTestId('connection-loss-tv-home-btn');
    expect(document.activeElement).toBe(reconnectBtn);

    fireEvent.click(tvHomeBtn);
    expect(onReturnToTvHome).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onReturnToTvHome).toHaveBeenCalledTimes(2);
    expect(onCancel).not.toHaveBeenCalled();
  });
});
