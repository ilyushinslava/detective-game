// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useTvPartySession } from "../useTvPartySession";
import { partyService } from "../../utils/partyPeer";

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
    vi.restoreAllMocks();
  });

  it("восстанавливает tv_session_room_code и tv_session_party_state из localStorage для CONTROLLER", () => {
    localStorage.setItem("tv_session_room_code", "ROOM42");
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
});
