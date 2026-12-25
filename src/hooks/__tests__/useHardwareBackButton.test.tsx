// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, act, screen } from "@testing-library/react";
import { App as CapApp } from "@capacitor/app";
import { useHardwareBackButton } from "../useHardwareBackButton";
import { registerOpenModal, unregisterOpenModal } from "../../components/ui/Modal";
import { TvBoardView } from "../../components/tv/TvBoardView";
import { createInitialState } from "../../utils/gameLogic";

vi.mock("@capacitor/app", () => ({
  App: {
    addListener: vi.fn(),
    exitApp: vi.fn(),
  },
}));

describe("useHardwareBackButton", () => {
  let backHandler: (() => void) | null = null;
  let removeMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    backHandler = null;
    removeMock = vi.fn();
    vi.mocked(CapApp.addListener).mockImplementation(async (eventName: string, listener: any) => {
      if (eventName === "backButton") {
        backHandler = listener;
      }
      return { remove: removeMock } as any;
    });
    vi.mocked(CapApp.exitApp).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("Приоритет 1: закрывает верхнюю модалку из Modal-стека раньше матча, подэкранов и выхода", async () => {
    const modalId = Symbol("test-modal");
    const onModalClose = vi.fn(() => unregisterOpenModal(modalId));
    registerOpenModal(modalId, onModalClose);

    const closeOverlay = vi.fn(() => true);
    const handleActiveMatchBack = vi.fn(() => true);
    const handleSubscreenBack = vi.fn(() => true);
    const onExitHint = vi.fn();

    const { unmount } = renderHook(() =>
      useHardwareBackButton({
        closeOverlay,
        handleActiveMatchBack,
        handleSubscreenBack,
        onExitHint,
        exitHintMessage: "Нажмите Назад ещё раз для выхода",
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(backHandler).toBeTruthy();
    act(() => {
      backHandler!();
    });

    expect(onModalClose).toHaveBeenCalledTimes(1);
    expect(closeOverlay).not.toHaveBeenCalled();
    expect(handleActiveMatchBack).not.toHaveBeenCalled();
    expect(handleSubscreenBack).not.toHaveBeenCalled();
    expect(onExitHint).not.toHaveBeenCalled();
    expect(CapApp.exitApp).not.toHaveBeenCalled();

    unmount();
    expect(removeMock).toHaveBeenCalledTimes(1);
  });

  it("Приоритет 1: закрывает оверлей/шторку и нативный <dialog open> до перехода к матчу", async () => {
    const closeOverlay = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
    const handleActiveMatchBack = vi.fn(() => true);
    const onExitHint = vi.fn();

    const { unmount } = renderHook(() =>
      useHardwareBackButton({
        closeOverlay,
        handleActiveMatchBack,
        onExitHint,
        exitHintMessage: "Нажмите Назад ещё раз для выхода",
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    // 1) Срабатывает closeOverlay
    act(() => {
      backHandler!();
    });
    expect(closeOverlay).toHaveBeenCalledTimes(1);
    expect(handleActiveMatchBack).not.toHaveBeenCalled();

    // 2) Открыт нативный <dialog open> (например AcademyDialog)
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    const onCancel = vi.fn((e: Event) => e.preventDefault());
    dialog.addEventListener("cancel", onCancel);
    document.body.appendChild(dialog);

    act(() => {
      backHandler!();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(handleActiveMatchBack).not.toHaveBeenCalled();

    document.body.removeChild(dialog);
    unmount();
  });

  it("Приоритет 2: во время активного матча вызывает handleActiveMatchBack, а не шаг назад или выход", async () => {
    const handleActiveMatchBack = vi.fn(() => true);
    const handleSubscreenBack = vi.fn(() => true);
    const onExitHint = vi.fn();

    renderHook(() =>
      useHardwareBackButton({
        closeOverlay: () => false,
        handleActiveMatchBack,
        handleSubscreenBack,
        onExitHint,
        exitHintMessage: "Нажмите Назад ещё раз для выхода",
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      backHandler!();
    });

    expect(handleActiveMatchBack).toHaveBeenCalledTimes(1);
    expect(handleSubscreenBack).not.toHaveBeenCalled();
    expect(onExitHint).not.toHaveBeenCalled();
    expect(CapApp.exitApp).not.toHaveBeenCalled();
  });

  it("Приоритет 2 (TvBoardView): одно нажатие Back открывает ТВ-паузу без двойного срабатывания, второе закрывает", async () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    const onExit = vi.fn();
    const onRestart = vi.fn();

    const { unmount } = render(
      <TvBoardView gameState={state} onExit={onExit} onRestart={onRestart} />
    );

    const { unmount: unmountHook } = renderHook(() =>
      useHardwareBackButton({
        handleActiveMatchBack: () => {
          window.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              code: "Escape",
              keyCode: 27,
              bubbles: true,
              cancelable: true,
            })
          );
          return true;
        },
        onExitHint: vi.fn(),
        exitHintMessage: "Нажмите Назад ещё раз для выхода",
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    // Подписка на Capacitor backButton должна быть строго одна (без локальной подписки в useTvBoardControls)
    expect(CapApp.addListener).toHaveBeenCalledTimes(1);

    // 1-е нажатие Back: открывает ТВ-паузу (фокус на кнопке ПРОДОЛЖИТЬ)
    act(() => {
      backHandler!();
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ПРОДОЛЖИТЬ" }));

    // 2-е нажатие Back: закрывает ТВ-паузу
    act(() => {
      backHandler!();
    });
    expect(screen.queryByRole("button", { name: "ПРОДОЛЖИТЬ" })).toBeNull();
    expect(CapApp.exitApp).not.toHaveBeenCalled();

    unmountHook();
    unmount();
  });

  it("Приоритет 3: на вложенных экранах (TvLobbyView / ControllerLobbyView / вкладки / профиль) делает шаг назад", async () => {
    const handleSubscreenBack = vi.fn(() => true);
    const onExitHint = vi.fn();

    renderHook(() =>
      useHardwareBackButton({
        closeOverlay: () => false,
        handleActiveMatchBack: () => false,
        handleSubscreenBack,
        onExitHint,
        exitHintMessage: "Нажмите Назад ещё раз для выхода",
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      backHandler!();
    });

    expect(handleSubscreenBack).toHaveBeenCalledTimes(1);
    expect(onExitHint).not.toHaveBeenCalled();
    expect(CapApp.exitApp).not.toHaveBeenCalled();
  });

  it("Приоритет 4: на главном экране требует двойного нажатия Back в пределах 2 с для CapApp.exitApp()", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00Z"));

    const onExitHint = vi.fn();
    const hint = "Нажмите Назад ещё раз для выхода";

    renderHook(() =>
      useHardwareBackButton({
        closeOverlay: () => false,
        handleActiveMatchBack: () => false,
        handleSubscreenBack: () => false,
        onExitHint,
        exitHintMessage: hint,
        doubleBackWindowMs: 2000,
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    // Первое нажатие: подсказка, приложение не закрывается
    act(() => {
      backHandler!();
    });
    expect(onExitHint).toHaveBeenCalledTimes(1);
    expect(onExitHint).toHaveBeenCalledWith(hint);
    expect(CapApp.exitApp).not.toHaveBeenCalled();

    // Прошло > 2 с: окно истекло, снова подсказка, без выхода
    vi.advanceTimersByTime(2500);
    act(() => {
      backHandler!();
    });
    expect(onExitHint).toHaveBeenCalledTimes(2);
    expect(CapApp.exitApp).not.toHaveBeenCalled();

    // Второе нажатие через 800 мс (в пределах 2 с): выход из приложения
    vi.advanceTimersByTime(800);
    act(() => {
      backHandler!();
    });
    expect(CapApp.exitApp).toHaveBeenCalledTimes(1);
  });
});
