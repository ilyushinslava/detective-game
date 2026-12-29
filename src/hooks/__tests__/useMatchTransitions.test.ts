// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useMatchTransitions } from "../useMatchTransitions";
import { createInitialState } from "../../utils/gameLogic";
import { gameReducer } from "../../utils/gameReducer";
import { partyService } from "../../utils/partyPeer";
import type { GameState } from "../../types/game";
import type { GameAction } from "../../types/multiplayer";

vi.mock("../../utils/gameReducer", () => ({
  gameReducer: vi.fn((state: GameState) => state),
}));

vi.mock("../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
    stopAmbient: vi.fn(),
    stopJingles: vi.fn(),
    stopTvAmbient: vi.fn(),
  },
}));

describe("useMatchTransitions", () => {
  const createState = (overrides: Partial<GameState> = {}): GameState => ({
    ...createInitialState("MANIAC_VS_OPERATIVE", "AI", "KILLER"),
    ...overrides,
  });

  const createParams = (overrides: Partial<Parameters<typeof useMatchTransitions>[0]> = {}) => {
    const state = overrides.gameState ?? createState();
    const setGameState = vi.fn((updater: React.SetStateAction<GameState>) => {
      if (typeof updater === "function") {
        updater(state);
      }
    });
    return {
      gameState: state,
      setGameState,
      gameStateRef: { current: state },
      tvPartyState: "NONE" as const,
      setTvPartyState: vi.fn(),
      clientTypeParam: undefined,
      isAndroidTv: false,
      profileNickname: "Агент",
      matchResultRecordedRef: { current: true },
      setMatchRatingInfo: vi.fn(),
      setActiveMode: vi.fn(),
      setSelectedId: vi.fn(),
      setSelectedInspectorChoiceId: vi.fn(),
      setIsRevealConfirmed: vi.fn(),
      setIsInspectorPassConfirmed: vi.fn(),
      setShowKillerRole: vi.fn(),
      setShowDetectiveRole: vi.fn(),
      setShowSpyP1Role: vi.fn(),
      setShowSpyP2Role: vi.fn(),
      setIsPauseOpen: vi.fn(),
      setHasStartedEver: vi.fn(),
      setIsIntroPhase: vi.fn(),
      setIsLobbyOpen: vi.fn(),
      setSecondsElapsed: vi.fn(),
      setTvRoomCode: vi.fn(),
      setTvMorseCode: vi.fn(),
      setTvPlayers: vi.fn(),
      setOpponentDisconnectedNotice: vi.fn(),
      exitToMenuMultiplayer: vi.fn(),
      ...overrides,
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    partyService.role = null;
    partyService.isHost = false;
    partyService.lastSyncedState = null;
    partyService.lastSyncedStatus = null;
    vi.spyOn(partyService, "sendAction").mockImplementation(() => {});
    vi.spyOn(partyService, "disconnect").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("маршрутизирует локальный dispatchAction в gameReducer с простановкой expectedTurn", () => {
    const state = createState({ turnCount: 4, opponent: "AI" });
    const params = createParams({ gameState: state, gameStateRef: { current: state } });
    const { result } = renderHook(() => useMatchTransitions(params));

    const action: GameAction = { type: "SKIP_TURN", senderId: "local", timestamp: 100 };
    act(() => {
      result.current.dispatchAction(action);
    });

    expect(partyService.sendAction).not.toHaveBeenCalled();
    expect(params.setGameState).toHaveBeenCalled();
    expect(gameReducer).toHaveBeenCalledWith(state, { ...action, expectedTurn: 4 });
  });

  it("сохраняет явно переданный expectedTurn при локальном dispatchAction", () => {
    const state = createState({ turnCount: 4, opponent: "PVP" });
    const params = createParams({ gameState: state, gameStateRef: { current: state } });
    const { result } = renderHook(() => useMatchTransitions(params));

    const action: GameAction = { type: "SKIP_TURN", senderId: "local", timestamp: 100, expectedTurn: 2 };
    act(() => {
      result.current.dispatchAction(action);
    });

    expect(gameReducer).toHaveBeenCalledWith(state, { ...action, expectedTurn: 2 });
  });

  it("отправляет действие через partyService.sendAction в ONLINE, CONTROLLER или clientType=CONTROLLER", () => {
    const onlineState = createState({ opponent: "ONLINE" });
    const onlineParams = createParams({ gameState: onlineState, gameStateRef: { current: onlineState } });
    const onlineHook = renderHook(() => useMatchTransitions(onlineParams));

    const action: GameAction = { type: "SKIP_TURN", senderId: "local", timestamp: 100 };
    act(() => {
      onlineHook.result.current.dispatchAction(action);
    });
    expect(partyService.sendAction).toHaveBeenCalledWith(action);
    expect(gameReducer).not.toHaveBeenCalled();

    vi.clearAllMocks();
    const ctrlParams = createParams({ tvPartyState: "CONTROLLER" });
    const ctrlHook = renderHook(() => useMatchTransitions(ctrlParams));
    act(() => {
      ctrlHook.result.current.dispatchAction(action);
    });
    expect(partyService.sendAction).toHaveBeenCalledWith(action);
  });

  it("блокирует локальные игровые действия на TV_LOBBY и TV_BOARD (кроме START_MATCH и remote)", () => {
    const tvParams = createParams({ tvPartyState: "TV_BOARD" });
    const { result } = renderHook(() => useMatchTransitions(tvParams));

    act(() => {
      result.current.dispatchAction({ type: "SKIP_TURN", senderId: "local", timestamp: 100 });
    });
    expect(partyService.sendAction).not.toHaveBeenCalled();
    expect(gameReducer).not.toHaveBeenCalled();

    act(() => {
      result.current.dispatchAction({ type: "SKIP_TURN", senderId: "remote", timestamp: 100 });
    });
    expect(gameReducer).toHaveBeenCalledTimes(1);
  });

  it("handleStartNewGame сбрасывает UI-состояние и инициализирует новый матч", () => {
    const params = createParams();
    const { result } = renderHook(() => useMatchTransitions(params));

    act(() => {
      result.current.handleStartNewGame("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE", 3, 3, 0, 250);
    });

    expect(params.matchResultRecordedRef.current).toBe(false);
    expect(params.setMatchRatingInfo).toHaveBeenCalledWith(null);
    expect(params.setActiveMode).toHaveBeenCalledWith("MANIAC_VS_OPERATIVE");
    expect(params.setGameState).toHaveBeenCalled();
    expect(params.setIsPauseOpen).toHaveBeenCalledWith(false);
    expect(params.setHasStartedEver).toHaveBeenCalledWith(true);
    expect(params.setIsIntroPhase).toHaveBeenCalledWith(true);
    expect(params.setIsLobbyOpen).toHaveBeenCalledWith(false);
    expect(params.setSecondsElapsed).toHaveBeenCalledWith(0);
  });

  it("handleExitToMenu отключает сеть, открывает лобби и вызывает exitToMenuMultiplayer", () => {
    const state = createState({ winner: "DETECTIVE" });
    const params = createParams({ gameState: state, gameStateRef: { current: state } });
    const { result } = renderHook(() => useMatchTransitions(params));

    act(() => {
      result.current.handleExitToMenu();
    });

    expect(partyService.disconnect).toHaveBeenCalled();
    expect(params.setIsPauseOpen).toHaveBeenCalledWith(false);
    expect(params.setOpponentDisconnectedNotice).toHaveBeenCalledWith(false);
    expect(params.setTvPartyState).toHaveBeenCalledWith("NONE");
    expect(params.setIsLobbyOpen).toHaveBeenCalledWith(true);
    expect(params.setHasStartedEver).toHaveBeenCalledWith(false);
    expect(params.exitToMenuMultiplayer).toHaveBeenCalled();
  });

  it("handleExitToMenu на Android TV возвращает в TV_LOBBY", () => {
    const params = createParams({ isAndroidTv: true });
    const { result } = renderHook(() => useMatchTransitions(params));

    act(() => {
      result.current.handleExitToMenu();
    });

    expect(params.setTvPartyState).toHaveBeenCalledWith("TV_LOBBY");
    expect(params.setIsLobbyOpen).toHaveBeenCalledWith(false);
    expect(params.exitToMenuMultiplayer).not.toHaveBeenCalled();
  });

  it("handleExitToMenu и handleExitTvParty при clientType=TV_DISPLAY не переводят в обычное меню", () => {
    const params = createParams({ clientTypeParam: "TV_DISPLAY", tvPartyState: "TV_LOBBY" });
    const { result } = renderHook(() => useMatchTransitions(params));

    act(() => {
      result.current.handleExitToMenu();
    });
    expect(params.setTvPartyState).toHaveBeenCalledWith("TV_LOBBY");
    expect(params.setIsLobbyOpen).toHaveBeenCalledWith(false);
    expect(params.exitToMenuMultiplayer).not.toHaveBeenCalled();

    act(() => {
      result.current.handleExitTvParty();
    });
    expect(params.setTvPartyState).toHaveBeenCalledWith("TV_HOME");
    expect(params.setIsLobbyOpen).toHaveBeenCalledWith(false);
    expect(params.setIsLobbyOpen).not.toHaveBeenCalledWith(true);
  });
});
