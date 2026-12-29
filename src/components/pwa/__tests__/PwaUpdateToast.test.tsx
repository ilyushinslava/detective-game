/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { PwaUpdateToast } from "../PwaUpdateToast";
import { shouldAutoUpdatePwa } from "../../app/AppGlobalOverlays";
import { partyService } from "../../../utils/partyPeer";

// Мокаем virtual:pwa-register/react для дефолтного хука
let mockNeedRefreshState = false;
let capturedOnRegistered: ((r: ServiceWorkerRegistration | undefined) => void) | undefined;
const mockSetNeedRefresh = vi.fn((val) => {
  mockNeedRefreshState = val;
});
const mockUpdateServiceWorker = vi.fn().mockResolvedValue(undefined);

vi.mock("@capacitor/app", () => ({
  App: {
    addListener: vi.fn(),
  },
}));

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: (options?: { onRegistered?: (r: ServiceWorkerRegistration | undefined) => void }) => {
    capturedOnRegistered = options?.onRegistered;
    return {
      needRefresh: [mockNeedRefreshState, mockSetNeedRefresh],
      updateServiceWorker: mockUpdateServiceWorker,
    };
  },
}));

describe("PwaUpdateToast Component (Поток 2 — PWA-обновления)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNeedRefreshState = false;
    capturedOnRegistered = undefined;
    partyService.roomCode = "";
  });

  afterEach(() => {
    partyService.roomCode = "";
    cleanup();
  });

  it("не рендерит тост, если обновление отсутствует (needRefresh = false)", () => {
    const { container } = render(<PwaUpdateToast needRefreshOverride={false} />);
    expect(container.firstChild).toBeNull();
  });

  it("рендерит Neo-Noir уведомление при наличии обновления", () => {
    render(<PwaUpdateToast needRefreshOverride={true} />);

    expect(screen.getByRole("alert")).toBeDefined();
    expect(screen.getByText("ОБНОВЛЕНИЕ СИСТЕМЫ")).toBeDefined();
    expect(screen.getByText(/Доступна новая версия приложения/i)).toBeDefined();

    const updateBtn = screen.getByRole("button", { name: "Обновить" });
    const laterBtn = screen.getByRole("button", { name: "Позже" });
    const closeBtn = screen.getByLabelText("Отложить обновление");

    expect(updateBtn).toBeDefined();
    expect(laterBtn).toBeDefined();
    expect(closeBtn).toBeDefined();

    // Проверяем сенсорные цели Touch Targets ≥ 44px
    expect(updateBtn.className).toMatch(/min-h-\[44px\]/);
    expect(laterBtn.className).toMatch(/min-h-\[44px\]/);
    expect(closeBtn.className).toMatch(/w-11 h-11/);
  });

  it("вызывает updateServiceWorker(true) при нажатии кнопки 'Обновить'", async () => {
    const updateWorkerMock = vi.fn().mockResolvedValue(undefined);
    render(
      <PwaUpdateToast
        needRefreshOverride={true}
        updateServiceWorkerOverride={updateWorkerMock}
      />
    );

    const updateBtn = screen.getByRole("button", { name: "Обновить" });
    fireEvent.click(updateBtn);

    expect(updateWorkerMock).toHaveBeenCalledTimes(1);
    expect(updateWorkerMock).toHaveBeenCalledWith(true);
  });

  it("скрывает тост при клике на 'Позже' и вызывает onCloseOverride", () => {
    const closeMock = vi.fn();
    render(
      <PwaUpdateToast
        needRefreshOverride={true}
        onCloseOverride={closeMock}
      />
    );

    const laterBtn = screen.getByRole("button", { name: "Позже" });
    fireEvent.click(laterBtn);

    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it("скрывает тост при клике на крестик закрытия", () => {
    const closeMock = vi.fn();
    render(
      <PwaUpdateToast
        needRefreshOverride={true}
        onCloseOverride={closeMock}
      />
    );

    const closeBtn = screen.getByLabelText("Отложить обновление");
    fireEvent.click(closeBtn);

    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it("не содержит системных цветных эмодзи в разметке", () => {
    const { container } = render(<PwaUpdateToast needRefreshOverride={true} />);
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
    expect(emojiRegex.test(container.textContent || "")).toBe(false);
  });

  it("автоматически вызывает updateServiceWorker(true) вне активного матча (autoUpdateWhenIdle = true)", () => {
    const updateWorkerMock = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <PwaUpdateToast
        needRefreshOverride={true}
        autoUpdateWhenIdle={true}
        updateServiceWorkerOverride={updateWorkerMock}
      />
    );

    expect(updateWorkerMock).toHaveBeenCalledTimes(1);
    expect(updateWorkerMock).toHaveBeenCalledWith(true);
    expect(container.firstChild).toBeNull();
  });

  it("PWA-04: не вызывает автообновление при активном partyService.roomCode даже если autoUpdateWhenIdle = true", () => {
    partyService.roomCode = "ROOM77";
    const updateWorkerMock = vi.fn().mockResolvedValue(undefined);
    render(
      <PwaUpdateToast
        needRefreshOverride={true}
        autoUpdateWhenIdle={true}
        updateServiceWorkerOverride={updateWorkerMock}
      />
    );

    expect(updateWorkerMock).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeDefined();
  });

  it("PWA-05: не отправляет SKIP_WAITING в beforeunload, чтобы не ломать lazy-чанки соседних вкладок", () => {
    const postMessage = vi.fn();
    render(<PwaUpdateToast needRefreshOverride={false} />);

    capturedOnRegistered?.({
      update: vi.fn().mockResolvedValue(undefined),
      waiting: { postMessage },
    } as unknown as ServiceWorkerRegistration);

    window.dispatchEvent(new Event("beforeunload"));
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("PWA-04: shouldAutoUpdatePwa выключает автообновление при открытой модалке, комнате, обучении или активном ТВ-режиме", () => {
    const idle = {
      isLobbyOpen: true,
      tvPartyState: "NONE" as const,
      hasStartedEver: false,
      hasOpenModal: false,
      activeRoomCode: "",
    };
    expect(shouldAutoUpdatePwa(idle)).toBe(true);
    expect(shouldAutoUpdatePwa({ ...idle, hasOpenModal: true })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...idle, activeRoomCode: "12345" })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...idle, tvPartyState: "CONTROLLER" })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...idle, tvPartyState: "TV_LOBBY" })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...idle, tvPartyState: "TV_BOARD" })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...idle, hasStartedEver: true })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...idle, isLobbyOpen: false })).toBe(false);

    // На стартовом экране Android TV (TV_HOME) тихое автообновление SW разрешено в простое
    const tvHomeIdle = {
      isLobbyOpen: false,
      tvPartyState: "TV_HOME" as const,
      hasStartedEver: false,
      hasOpenModal: false,
      activeRoomCode: "",
    };
    expect(shouldAutoUpdatePwa(tvHomeIdle)).toBe(true);
    expect(shouldAutoUpdatePwa({ ...tvHomeIdle, hasOpenModal: true })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...tvHomeIdle, activeRoomCode: "54321" })).toBe(false);
    expect(shouldAutoUpdatePwa({ ...tvHomeIdle, hasStartedEver: true })).toBe(false);
  });

  it("в нативном Capacitor проверяет обновление SW при возврате приложения в активное состояние (appStateChange)", async () => {
    let appStateHandler: ((state: { isActive: boolean }) => void) | null = null;
    const removeMock = vi.fn();
    const isNativeSpy = vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    const addListenerSpy = vi
      .mocked(CapApp.addListener)
      .mockImplementation(async (eventName: string, listener: any) => {
        if (eventName === "appStateChange") {
          appStateHandler = listener;
        }
        return { remove: removeMock } as any;
      });

    const updateSpy = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(<PwaUpdateToast needRefreshOverride={false} />);

    capturedOnRegistered?.({
      update: updateSpy,
    } as unknown as ServiceWorkerRegistration);
    updateSpy.mockClear();

    await waitFor(() => expect(appStateHandler).not.toBeNull());
    expect(addListenerSpy).toHaveBeenCalledWith("appStateChange", expect.any(Function));

    appStateHandler!({ isActive: false });
    expect(updateSpy).not.toHaveBeenCalled();

    appStateHandler!({ isActive: true });
    expect(updateSpy).toHaveBeenCalledTimes(1);

    unmount();
    expect(removeMock).toHaveBeenCalledTimes(1);

    addListenerSpy.mockReset();
    isNativeSpy.mockRestore();
  });
});
