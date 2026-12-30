// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useTvPartySession } from "../useTvPartySession";
import { partyService } from "../../utils/partyPeer";
import * as gateways from "../../config/gatewaySession";
import { checkGateways } from "../../config/gatewaySession";

describe("useTvPartySession", () => {
  const createBaseParams = (overrides: Partial<Parameters<typeof useTvPartySession>[0]> = {}) => ({
    isAndroidTv: false,
    clientTypeParam: undefined,
    roomParam: null,
    targetRoomParam: null,
    profileNickname: "Агент",
    gameWinner: null,
    setGameState: vi.fn(),
    setIsIntroPhase: vi.fn(),
    setIsLobbyOpen: vi.fn(),
    clearLatestUnlockedAchievement: vi.fn(),
    onCleanupMultiplayerRef: { current: vi.fn() },
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    vi.spyOn(partyService, "connect").mockImplementation(() => {});
    vi.spyOn(partyService, "disconnect").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("открывает создание комнаты на чистом Android TV", () => {
    const { result } = renderHook(() => useTvPartySession(createBaseParams({ isAndroidTv: true })));
    expect(result.current.tvPartyState).toBe("TV_HOME");
    expect(partyService.connect).not.toHaveBeenCalled();
    act(() => {
      result.current.setTvRoomCode("12345");
      result.current.setTvPartyState("TV_LOBBY");
    });
    expect(partyService.connect).toHaveBeenCalledWith("12345", "TV_HOST", true, "MANIAC_VS_OPERATIVE", "tv_12345", "TV_DISPLAY");
  });

  const openTv = () => renderHook(() =>
    useTvPartySession(createBaseParams({ clientTypeParam: "TV_DISPLAY", roomParam: "12345" }))
  );

  it("открывает ТВ-лобби до ответа /health и сохраняет его при отказе CORS", async () => {
    let fail!: (error: Error) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((_, reject) => { fail = reject; })));
    try {
      const check = checkGateways(["https://primary.example"]);
      const { result } = openTv();
      expect(result.current.tvPartyState).toBe("TV_LOBBY");
      expect(partyService.connect).toHaveBeenCalled();
      fail(new TypeError("Failed to fetch"));
      expect(await check).toBeNull();
      expect(result.current.tvPartyState).toBe("TV_LOBBY");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("ловит ошибку шлюза даже внутри connect без события action", () => {
    vi.mocked(partyService.connect).mockImplementationOnce(() => {
      partyService.emit("error", { type: "ERROR", message: "GATEWAY_UNAVAILABLE" });
    });
    const { result } = openTv();
    expect(result.current.isTvDisconnected).toBe(true);
    expect(result.current.tvConnectionFailure).toContain("Нет связи с сетью");
  });

  it.each([null, "..-"])("ограничивает ожидание без корректного кода (%s)", (morseCode) => {
    vi.useFakeTimers();
    const { result } = openTv();
    act(() => {
      if (morseCode) partyService.emit("roomStatus", { status: "WAITING", morseCode });
      vi.advanceTimersByTime(15_000);
    });
    expect(result.current.tvConnectionFailure).toContain("код Морзе");
    expect(result.current.isTvDisconnected).toBe(true);
  });

  it("принимает код после пробуждения шлюза и отменяет таймер", () => {
    vi.useFakeTimers();
    const { result } = openTv();
    act(() => {
      partyService.emit("gatewayWaking", true);
      vi.advanceTimersByTime(30_000);
      partyService.emit("gatewayWaking", false);
      partyService.emit("roomStatus", { status: "WAITING", morseCode: ".--..-." });
      vi.advanceTimersByTime(70_000);
    });
    expect(result.current.tvMorseCode).toBe(".--..-.");
    expect(result.current.tvConnectionFailure).toBeNull();
  });

  it("восстанавливает tv_session_room_code и tv_session_party_state из localStorage для CONTROLLER", () => {
    localStorage.setItem("tv_session_room_code", "ROOM42");
    localStorage.setItem("tv_session_saved_at", String(Date.now()));
    localStorage.setItem("tv_session_party_state", "CONTROLLER");

    const { result } = renderHook(() => useTvPartySession(createBaseParams()));

    expect(result.current.tvRoomCode).toBe("ROOM42");
    expect(result.current.tvPartyState).toBe("CONTROLLER");
    expect(partyService.connect).toHaveBeenCalledWith(
      "ROOM42",
      "Агент",
      false,
      "MANIAC_VS_OPERATIVE",
      expect.any(String),
      "CONTROLLER"
    );
  });

  it("восстанавливает сессию для TV_DISPLAY / Android TV из localStorage", () => {
    localStorage.setItem("tv_session_room_code", "TV99");
    localStorage.setItem("tv_session_saved_at", String(Date.now()));
    localStorage.setItem("tv_session_party_state", "TV_BOARD");

    const { result } = renderHook(() =>
      useTvPartySession(createBaseParams({ isAndroidTv: true }))
    );

    expect(result.current.tvRoomCode).toBe("TV99");
    expect(result.current.tvPartyState).toBe("TV_LOBBY");
    expect(result.current.isTvPartyActive).toBe(true);
    expect(partyService.connect).toHaveBeenCalledWith(
      "TV99",
      "TV_HOST",
      true,
      "MANIAC_VS_OPERATIVE",
      "tv_TV99",
      "TV_DISPLAY"
    );
  });

  it("инициализируется из URL-параметров clientType, room и targetRoom", () => {
    const controllerHook = renderHook(() =>
      useTvPartySession(
        createBaseParams({
          clientTypeParam: "CONTROLLER",
          targetRoomParam: "TARG1",
        })
      )
    );
    expect(controllerHook.result.current.tvPartyState).toBe("CONTROLLER");
    expect(controllerHook.result.current.tvRoomCode).toBe("TARG1");

    const tvHook = renderHook(() =>
      useTvPartySession(
        createBaseParams({
          clientTypeParam: "TV_DISPLAY",
          roomParam: "TVRM1",
        })
      )
    );
    expect(tvHook.result.current.tvPartyState).toBe("TV_LOBBY");
    expect(tvHook.result.current.tvRoomCode).toBe("TVRM1");
  });

  it("отслеживает состояние отключённого игрока по событиям partyService на TV_BOARD", () => {
    localStorage.setItem("tv_session_room_code", "TV100");
    localStorage.setItem("tv_session_party_state", "TV_LOBBY");

    const { result } = renderHook(() =>
      useTvPartySession(createBaseParams({ clientTypeParam: "TV_DISPLAY", roomParam: "TV100" }))
    );

    act(() => {
      partyService.emit("action", {
        type: "PLAYER_DISCONNECTED",
        nickname: "Ворон",
        clientId: "cli_1",
        graceTimeoutSec: 45,
      });
    });

    expect(result.current.tvDisconnectedPlayer).toMatchObject({
      nickname: "Ворон",
      clientId: "cli_1",
      graceTimeoutSec: 45,
    });

    act(() => {
      partyService.emit("action", {
        type: "PLAYER_RECONNECTED",
        clientId: "cli_1",
      });
    });

    expect(result.current.tvDisconnectedPlayer).toBeNull();
  });

  it("обрабатывает roomStatus и syncState на стороне контроллера и ТВ", () => {
    const setGameState = vi.fn();
    const setIsIntroPhase = vi.fn();

    const { result } = renderHook(() =>
      useTvPartySession(
        createBaseParams({
          clientTypeParam: "CONTROLLER",
          roomParam: "CTRL1",
          setGameState,
          setIsIntroPhase,
        })
      )
    );

    act(() => {
      partyService.emit("roomStatus", {
        status: "PLAYING",
        players: { p1: { nickname: "Крот", isHost: true } },
        readyClients: ["p1"],
        mode: "SHADOW_CASE",
        hasTvDisplay: true,
      });
    });

    expect(result.current.controllerRoomStatus).toBe("PLAYING");
    expect(result.current.tvPlayers).toEqual({ p1: { nickname: "Крот", isHost: true } });
    expect(result.current.tvSelectedMode).toBe("SHADOW_CASE");
    expect(setIsIntroPhase).toHaveBeenCalledWith(true);

    act(() => {
      partyService.emit("syncState", { killerSecretId: "c1" }, "DETECTIVE", "PLAYING");
    });

    expect(result.current.controllerRole).toBe("DETECTIVE");
    expect(setGameState).toHaveBeenCalledWith({ killerSecretId: "c1" });
  });

  it("выходит из лобби контроллера и очищает хранилище при TV_DISCONNECTED", () => {
    const { result } = renderHook(() =>
      useTvPartySession(
        createBaseParams({
          clientTypeParam: "CONTROLLER",
          roomParam: "CTRL2",
        })
      )
    );

    act(() => {
      partyService.emit("action", { type: "TV_DISCONNECTED" });
    });

    expect(result.current.tvRoomCode).toBe("");
    expect(result.current.controllerConnectNotice).toBe("ТВ-хост отключился");
    expect(localStorage.getItem("tv_session_room_code")).toBeNull();
    expect(partyService.disconnect).toHaveBeenCalled();
  });

  it("PWA-01: реактивно сбрасывает isControllerMode и очищает clientTypeParam при выходе из экрана подключения к ТВ", () => {
    window.history.replaceState({}, "", "/?clientType=CONTROLLER");
    const onClearUrlParams = vi.fn();

    const { result } = renderHook(() =>
      useTvPartySession(
        createBaseParams({
          clientTypeParam: "CONTROLLER",
          onClearUrlParams,
        })
      )
    );

    expect(result.current.tvPartyState).toBe("CONTROLLER");
    expect(result.current.isControllerMode).toBe(true);

    act(() => {
      result.current.handleLeaveControllerLobby();
      result.current.setTvPartyState("NONE");
    });

    expect(onClearUrlParams).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("");
    expect(result.current.tvPartyState).toBe("NONE");
    expect(result.current.isControllerMode).toBe(false);
  });

  it("PWA-03: сохраняет креденшалы ТВ при коротком обрыве Wi-Fi и позволяет переподключиться", async () => {
    const retrySpy = vi.spyOn(partyService, "retryConnection").mockImplementation(() => {});
    sessionStorage.setItem("crime_city_auth_12345", "tok_tv_keep");
    const { result } = openTv();

    act(() => {
      partyService.emit("roomStatus", { status: "WAITING", morseCode: ".--..-." });
    });

    partyService.roomCode = "12345";
    vi.mocked(partyService.disconnect).mockClear();

    act(() => {
      partyService.emit("connectionStateChange", {
        isConnected: false,
        isReconnecting: false,
        isOffline: true,
        attempt: 0,
        maxAttempts: 10,
      });
    });

    expect(result.current.isTvDisconnected).toBe(true);
    expect(result.current.isTvOffline).toBe(true);
    expect(partyService.disconnect).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("crime_city_auth_12345")).toBe("tok_tv_keep");

    await act(async () => { await result.current.handleTvReconnect(); });

    expect(retrySpy).toHaveBeenCalledTimes(1);
    expect(result.current.isTvOffline).toBe(false);
    expect(result.current.tvConnectionFailure).toBeNull();
    partyService.roomCode = "";
  });

  it("после ошибки заново проверяет шлюз, открывает сокет и снова ограничивает ожидание кода", async () => {
    vi.useFakeTimers();
    const init = vi.spyOn(gateways, "initializeGateway").mockResolvedValue();
    const { result } = openTv();
    act(() => {
      partyService.emit("tvNetworkFailure", "WS close 1006");
      partyService.emit("error", { message: "GATEWAY_UNAVAILABLE" });
    });
    expect(result.current.tvDiagnostic).toBe("WS close 1006");
    await act(async () => {
      await Promise.all([result.current.handleTvReconnect(), result.current.handleTvReconnect()]);
    });
    expect(init).toHaveBeenCalledTimes(1);
    expect(partyService.connect).toHaveBeenCalledTimes(2);
    expect(result.current.tvRetrying).toBe(true);
    act(() => { vi.advanceTimersByTime(15000); });
    expect(result.current.tvDiagnostic).toBe("Morse timeout");
    expect(result.current.tvRetrying).toBe(false);
  });

  it("не возвращает старую комнату после завершения проверки шлюза", async () => {
    const { result } = openTv();
    sessionStorage.setItem("crime_city_auth_12345", "old");
    sessionStorage.setItem("ws_room_gateway", "old");
    await act(async () => {
      const pending = result.current.handleTvReconnect();
      result.current.handleEmergencyDisconnectCancel();
      await pending;
    });
    expect(result.current.tvPartyState).toBe("TV_HOME");
    expect(result.current.isTvDisconnected).toBe(false);
    expect(partyService.connect).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("crime_city_auth_12345")).toBeNull();
    expect(sessionStorage.getItem("ws_room_gateway")).toBeNull();
    expect(localStorage.getItem("tv_session_room_code")).toBeNull();
  });

  it("фиксирует ТВ-режим (TV_HOME) при аварийном выходе с clientType=TV_DISPLAY и не открывает обычное меню", () => {
    window.history.replaceState({}, "", "/?clientType=TV_DISPLAY&room=12345");
    const setIsLobbyOpen = vi.fn();
    const { result } = renderHook(() =>
      useTvPartySession(
        createBaseParams({
          clientTypeParam: "TV_DISPLAY",
          roomParam: "12345",
          setIsLobbyOpen,
        })
      )
    );

    expect(result.current.tvPartyState).toBe("TV_LOBBY");

    act(() => {
      result.current.handleEmergencyDisconnectCancel();
    });

    expect(result.current.tvPartyState).toBe("TV_HOME");
    expect(setIsLobbyOpen).toHaveBeenCalledWith(false);
    expect(setIsLobbyOpen).not.toHaveBeenCalledWith(true);
    expect(new URLSearchParams(window.location.search).get("clientType")).toBe("TV_DISPLAY");
    expect(new URLSearchParams(window.location.search).get("room")).toBeNull();
  });
});
