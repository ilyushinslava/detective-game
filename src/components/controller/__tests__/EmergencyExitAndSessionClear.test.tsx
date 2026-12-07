// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import App from "../../../App";
import { partyService } from "../../../utils/partyPeer";
import { ControllerConnectView } from "../ControllerConnectView";

// App подключает ControllerLobbyView/ControllerConnectView через React.lazy().
// Первый рендер App в CONTROLLER-режиме в этом файле запускает холодный
// динамический импорт чанка лобби: на пустом кэше импорт + повторный рендер
// Suspense занимает 0.3–0.9 c и под параллельной нагрузкой полного прогона
// может превысить дефолтный 1 c таймаут findBy*. Даём запас по времени,
// не ослабляя сами проверки (ассерты остаются прежними).
const SLOW_RENDER = { timeout: 3000 } as const;

// jsdom реализует WebSocket, поэтому partyService.connect() в тестах пытается
// открыть реальное соединение с ws://localhost:1999. Если на машине запущен
// PartyKit-dev сервер, приложение может получить настоящие ROOM_STATUS/ERROR
// и выкинуть контроллер из лобби раньше проверки. Подменяем сокет на
// детерминированную заглушку: сетевые события не приходят, а проверки очистки
// сессии и вызова disconnect() остаются прежними.
class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = FakeWebSocket.CONNECTING;
  onopen: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: unknown) => void) | null = null;
  constructor(public readonly url: string) {}
  send(): void {
    // no-op: сеть в тестах не используется
  }
  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
  }
}

describe("Emergency Exit & Dead Room Protection (TASK-NET-003)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    partyService.disconnect();
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("ControllerConnectView renders noticeMessage banner with close button", () => {
    const onClearSpy = vi.fn();
    render(
      <ControllerConnectView
        onConnect={vi.fn()}
        onBackToMenu={vi.fn()}
        noticeMessage="ТВ-хост отключился"
        onClearNotice={onClearSpy}
      />
    );

    expect(screen.getByText("ТВ-хост отключился")).toBeDefined();
    const closeBtn = screen.getByRole("button", { name: "Закрыть" });
    expect(closeBtn).toBeDefined();

    fireEvent.click(closeBtn);
    expect(onClearSpy).toHaveBeenCalledTimes(1);
  });

  it("clears localStorage, sessionStorage and disconnects partyService when clicking 'ПОКИНУТЬ ЛОББИ'", async () => {
    // Setup stale session
    localStorage.setItem("tv_session_party_state", "CONTROLLER");
    localStorage.setItem("tv_session_room_code", "77777");
    localStorage.setItem("tv_controller_client_id", "c_test_123");
    sessionStorage.setItem("tv_controller_client_id", "c_test_123");
    sessionStorage.setItem("tv_controller_role", "KILLER");
    sessionStorage.setItem("tv_controller_room", "77777");
    sessionStorage.setItem("crime_city_auth_77777", "token_xyz");

    const disconnectSpy = vi.spyOn(partyService, "disconnect");

    render(<App />);

    // Since room is waiting and not playing, lobby screen must be rendered
    const lobbyTitle = await screen.findByText("ВЫ В ЛОББИ", {}, SLOW_RENDER);
    expect(lobbyTitle).toBeDefined();
    expect(screen.getByText(/КОМНАТА #77777/i)).toBeDefined();

    const exitBtn = screen.getByRole("button", { name: /ПОКИНУТЬ ЛОББИ/i });
    expect(exitBtn).toBeDefined();

    fireEvent.click(exitBtn);

    // Verify localStorage teardown
    expect(localStorage.getItem("tv_session_party_state")).toBeNull();
    expect(localStorage.getItem("tv_session_room_code")).toBeNull();
    expect(localStorage.getItem("tv_controller_client_id")).toBeNull();

    // Verify sessionStorage teardown
    expect(sessionStorage.getItem("tv_controller_client_id")).toBeNull();
    expect(sessionStorage.getItem("tv_controller_role")).toBeNull();
    expect(sessionStorage.getItem("tv_controller_room")).toBeNull();
    expect(sessionStorage.getItem("crime_city_auth_77777")).toBeNull();

    // Verify partyService disconnect called
    expect(disconnectSpy).toHaveBeenCalled();

    // Should return to connect screen (Camera / Morse)
    expect(await screen.findByText(/ПОДКЛЮЧЕНИЕ К ТВ|ШИФРОВАННЫЙ КАНАЛ/i, {}, SLOW_RENDER)).toBeDefined();
  });

  it("automatically kicks controller back to connect screen with notice when TV host disconnects in lobby", async () => {
    // Connect to room in lobby state
    localStorage.setItem("tv_session_party_state", "CONTROLLER");
    localStorage.setItem("tv_session_room_code", "88888");

    render(<App />);

    expect(await screen.findByText("ВЫ В ЛОББИ", {}, SLOW_RENDER)).toBeDefined();

    // Simulate server broadcasting TV_DISCONNECTED event
    act(() => {
      partyService.onAction?.({ type: "TV_DISCONNECTED" });
    });

    // Should automatically clear session and show notice banner on connect screen
    expect(await screen.findByText("ТВ-хост отключился", {}, SLOW_RENDER)).toBeDefined();
    expect(localStorage.getItem("tv_session_party_state")).toBeNull();
    expect(localStorage.getItem("tv_session_room_code")).toBeNull();
  });

  it("automatically kicks controller back to connect screen when ROOM_STATUS indicates hasTvDisplay: false", async () => {
    localStorage.setItem("tv_session_party_state", "CONTROLLER");
    localStorage.setItem("tv_session_room_code", "99999");

    render(<App />);

    expect(await screen.findByText("ВЫ В ЛОББИ", {}, SLOW_RENDER)).toBeDefined();

    // Simulate server status update where TV is missing
    act(() => {
      partyService.onRoomStatus?.({
        type: "ROOM_STATUS",
        status: "WAITING",
        roomCode: "99999",
        hasTvDisplay: false,
        players: {},
      });
    });

    expect(await screen.findByText("ТВ-хост отключился", {}, SLOW_RENDER)).toBeDefined();
    expect(localStorage.getItem("tv_session_party_state")).toBeNull();
  });

  it("возвращает телефон к подключению, когда сервер недоступен после всех попыток", async () => {
    localStorage.setItem("tv_session_party_state", "CONTROLLER");
    localStorage.setItem("tv_session_room_code", "77778");
    render(<App />);
    expect(await screen.findByText("ВЫ В ЛОББИ", {}, SLOW_RENDER)).toBeDefined();

    act(() => {
      partyService.onConnectionStateChange?.({
        isConnected: false, isReconnecting: false, attempt: 3, maxAttempts: 3,
      });
    });

    expect(await screen.findByText(/Сервер недоступен. Проверьте связь/, {}, SLOW_RENDER)).toBeDefined();
    expect(localStorage.getItem("tv_session_room_code")).toBeNull();
  });

  it.each([
    ["ROOM_NOT_FOUND", "Комната не найдена. Проверьте код приглашения на ТВ."],
    ["ROOM_FULL", "Комната заполнена. Повторите вход, когда освободится место."],
    ["ROOM_IN_PROGRESS", "Матч уже начался. Дождитесь возврата в лобби."],
    ["TV_LOBBY_CLOSED", "ТВ-хост отключился. Подключитесь по новому приглашению."],
  ])("clears the session and explains %s", async (code, notice) => {
    localStorage.setItem("tv_session_party_state", "CONTROLLER");
    localStorage.setItem("tv_session_room_code", "00000");

    render(<App />);

    expect(await screen.findByText("ВЫ В ЛОББИ", {}, SLOW_RENDER)).toBeDefined();

    act(() => {
      partyService.onAction?.({
        type: "ERROR",
        message: code,
      });
    });

    expect(await screen.findByText(notice, {}, SLOW_RENDER)).toBeDefined();
    expect(localStorage.getItem("tv_session_party_state")).toBeNull();
  });
});
