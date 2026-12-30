// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useLobbyNetwork } from "../useLobbyNetwork";
import { partyService } from "../../utils/partyPeer";
import type { UserProfile } from "../../types/profile";
import { spyGoal, TIMINGS } from "../../constants/gameRules";

vi.mock("../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
    startMorseTone: vi.fn(),
    stopMorseTone: vi.fn(),
  },
}));

vi.mock("../../utils/haptics", () => ({
  triggerHaptic: vi.fn(),
}));

const mockProfile: UserProfile = {
  id: "player_1",
  nickname: "Агент 007",
  cash: 1000,
  rank: "СПЕЦАГЕНТ",
  rankPoints: 500,
  stats: {
    maniacWins: 0,
    detectiveWins: 0,
    gamesPlayed: 0,
    losses: 0,
  },
};

describe("useLobbyNetwork Hook", () => {
  it("uses monotone trophy goals", () => {
    expect([2,3,4,5,6,7,8,9].map(spyGoal)).toEqual([3,4,4,4,5,5,5,5]);
  });

  it("keeps unchanged rooms and pauses polling while joining once", async () => {
    vi.useFakeTimers();
    const fetch = vi.spyOn(partyService, "fetchPublicRooms").mockImplementation(async () => [
      { roomCode: "abc", mode: "MANIAC_VS_OPERATIVE", hostName: "A", status: "WAITING", playersCount: 1, maxPlayers: 2 }
    ]);
    const connect = vi.spyOn(partyService, "connect").mockImplementation(() => {});
    try {
      const { result, unmount } = renderHook(() => useLobbyNetwork({ profile: mockProfile, screen: "HOME", onStartGame: vi.fn() }));
      await act(async () => {});
      const rooms = result.current.filteredRooms;
      await act(async () => { await vi.advanceTimersByTimeAsync(TIMINGS.LOBBY_POLL_INTERVAL_MS); });
      expect(result.current.filteredRooms).toBe(rooms);
      act(() => {
        result.current.handleJoinRoom("abc", undefined, "123");
        result.current.handleConfirmCreateRoom();
        void result.current.handleQuickPlay();
      });
      expect(connect).toHaveBeenCalledTimes(1);
      expect(result.current).toMatchObject({ isHost: false, isPrivate: true });
      await act(async () => { await vi.advanceTimersByTimeAsync(TIMINGS.LOBBY_POLL_INTERVAL_MS * 2); });
      expect(fetch).toHaveBeenCalledTimes(2);
      unmount();
    } finally {
      connect.mockRestore();
      fetch.mockRestore();
      vi.useRealTimers();
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    partyService.morseCode = null;
    partyService.roomCode = null;
    partyService.onRoomStatus = null;
    partyService.onSyncState = null;
  });

  afterEach(() => {
    partyService.disconnect();
  });

  it("снимает ожидание и подсказывает VPN и LAN при отказе шлюза", () => {
    const endpoint = vi.spyOn(partyService, "resolveEndpoints").mockReturnValue({
      host: "game.example.ru", wsProtocol: "wss:", httpProtocol: "https:",
    });
    const connect = vi.spyOn(partyService, "connect").mockImplementation(() => {
      partyService.emit("error", { message: "GATEWAY_UNAVAILABLE" });
    });
    try {
      const { result } = renderHook(() =>
        useLobbyNetwork({ profile: mockProfile, screen: "MODES", onStartGame: vi.fn() })
      );
      act(() => result.current.handleConfirmCreateRoom());
      expect(result.current.isWaitingForOpponent).toBe(false);
      expect(result.current.isCreating).toBe(false);
      expect(result.current.networkError).toMatch(/Нет связи с сетью.*VPN.*локальной сети/);
    } finally {
      endpoint.mockRestore();
      connect.mockRestore();
    }
  });

  it("показывает пробуждение без ошибки и снимает статус после ответа", () => {
    const { result } = renderHook(() =>
      useLobbyNetwork({ profile: mockProfile, screen: "MODES", onStartGame: vi.fn() })
    );
    act(() => partyService.emit("gatewayWaking", true));
    expect(result.current.gatewayWaking).toBe(true);
    expect(result.current.networkError).toBeNull();
    act(() => partyService.emit("gatewayWaking", false));
    expect(result.current.gatewayWaking).toBe(false);
  });

  it("первично вызывает fetchPublicRooms и заполняет список комнат", async () => {
    const mockRooms = [
      {
        roomCode: "room_101",
        mode: "MANIAC_VS_OPERATIVE",
        hostName: "Host 1",
        status: "WAITING",
        playersCount: 1,
        maxPlayers: 2,
        isPrivate: false,
      },
    ];
    vi.spyOn(partyService, "fetchPublicRooms").mockResolvedValue(mockRooms);

    const onStartGame = vi.fn();
    const { result } = renderHook(() =>
      useLobbyNetwork({ profile: mockProfile, screen: "HOME", onStartGame })
    );

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(result.current.publicRooms.length).toBe(1);
    expect(result.current.filteredRooms.length).toBe(1);
    expect(result.current.filteredRooms[0].roomCode).toBe("room_101");
  });

  it("сохраняет morseCode при получении ROOM_STATUS от сервера в режиме ожидания", async () => {
    const onStartGame = vi.fn();
    const connectSpy = vi.spyOn(partyService, "connect").mockImplementation(() => {});

    const { result } = renderHook(() =>
      useLobbyNetwork({ profile: mockProfile, screen: "HOME", onStartGame })
    );

    // Хост создает приватную комнату
    act(() => {
      result.current.setCreateRoomIsPrivate(true);
      result.current.handleConfirmCreateRoom();
    });

    expect(result.current.isWaitingForOpponent).toBe(true);
    expect(connectSpy).toHaveBeenCalled();

    // Сервер присылает ROOM_STATUS со сгенерированным 7-значным шифром
    act(() => {
      partyService.onRoomStatus?.({
        type: "ROOM_STATUS",
        status: "WAITING",
        morseCode: "•—•—•——",
      });
    });

    expect(result.current.morseCode).toBe("•—•—•——");
  });

  it("ждёт раздачу после ROOM_STATUS и запускает матч один раз при парных снимках", () => {
    const onStartGame = vi.fn();
    vi.spyOn(partyService, "connect").mockImplementation(() => {});
    partyService.isHost = true;

    const { result } = renderHook(() =>
      useLobbyNetwork({ profile: mockProfile, screen: "HOME", onStartGame })
    );

    act(() => {
      result.current.handleConfirmCreateRoom();
    });

    expect(result.current.isWaitingForOpponent).toBe(true);

    // Второй игрок подключился, сервер отправляет READY_TO_START
    act(() => {
      partyService.onRoomStatus?.({
        type: "ROOM_STATUS",
        status: "READY_TO_START",
        morseCode: "•—•—•——",
      });
      expect(onStartGame).not.toHaveBeenCalled();
      partyService.onSyncState?.({ mode: "MANIAC_VS_OPERATIVE" }, "KILLER", "READY_TO_START");
      partyService.onSyncState?.({ mode: "MANIAC_VS_OPERATIVE" }, "KILLER", "READY_TO_START");
    });
    expect(onStartGame).toHaveBeenCalledTimes(1);

    expect(result.current.isWaitingForOpponent).toBe(false);
    expect(onStartGame).toHaveBeenCalledWith(
      "MANIAC_VS_OPERATIVE",
      "ONLINE",
      "KILLER",
      2,
      3,
      0,
      250
    );
  });

  it("автоматически закрывает лобби ожидания и запускает матч onStartGame при получении READY_TO_START через onSyncState", () => {
    const onStartGame = vi.fn();
    vi.spyOn(partyService, "connect").mockImplementation(() => {});
    partyService.isHost = false;

    const { result } = renderHook(() =>
      useLobbyNetwork({ profile: mockProfile, screen: "HOME", onStartGame })
    );

    act(() => {
      result.current.handleJoinRoom("room_123");
    });

    expect(result.current.isWaitingForOpponent).toBe(true);

    // Сервер шлет синхронизацию стейта со статусом READY_TO_START
    act(() => {
      partyService.onSyncState?.({ mode: "MANIAC_VS_OPERATIVE" }, "DETECTIVE", "READY_TO_START");
    });

    expect(result.current.isWaitingForOpponent).toBe(false);
    expect(onStartGame).toHaveBeenCalledWith(
      "MANIAC_VS_OPERATIVE",
      "ONLINE",
      "DETECTIVE",
      2,
      3,
      0,
      0
    );
  });

  it("handleCancelWaiting разрывает связь, очищает morseCode и сбрасывает статус ожидания", () => {
    const onStartGame = vi.fn();
    const disconnectSpy = vi.spyOn(partyService, "disconnect").mockImplementation(() => {});

    const { result } = renderHook(() =>
      useLobbyNetwork({ profile: mockProfile, screen: "HOME", onStartGame })
    );

    act(() => {
      result.current.handleConfirmCreateRoom();
    });

    act(() => {
      partyService.onRoomStatus?.({
        type: "ROOM_STATUS",
        status: "WAITING",
        morseCode: "•—•—•——",
      });
    });

    expect(result.current.morseCode).toBe("•—•—•——");
    expect(result.current.isWaitingForOpponent).toBe(true);

    // Хост нажимает «Прервать операцию»
    act(() => {
      result.current.handleCancelWaiting();
    });

    expect(disconnectSpy).toHaveBeenCalled();
    expect(result.current.isWaitingForOpponent).toBe(false);
    expect(result.current.morseCode).toBeNull();
  });

  it("ждёт предыдущий ответ при переходе в список столов и прекращает опрос после выхода", async () => {
    vi.useFakeTimers();
    let finishRequest!: (rooms: []) => void;
    const fetchRooms = vi.spyOn(partyService, "fetchPublicRooms").mockImplementation(
      () => new Promise((resolve) => { finishRequest = resolve; })
    );
    const onStartGame = vi.fn();

    try {
      const { rerender, unmount } = renderHook(
        ({ screen }: { screen: "HOME" | "TABLES" }) =>
          useLobbyNetwork({ profile: mockProfile, screen, onStartGame }),
        { initialProps: { screen: "HOME" } }
      );
      const interval = TIMINGS.LOBBY_POLL_INTERVAL_MS;

      rerender({ screen: "TABLES" });
      await act(async () => { await vi.advanceTimersByTimeAsync(interval * 3); });
      expect(fetchRooms).toHaveBeenCalledTimes(1);

      await act(async () => { finishRequest([]); });
      await act(async () => { await vi.advanceTimersByTimeAsync(interval - 1); });
      expect(fetchRooms).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(fetchRooms).toHaveBeenCalledTimes(2);

      unmount();
      await act(async () => {
        finishRequest([]);
        await vi.advanceTimersByTimeAsync(interval * 3);
      });
      expect(fetchRooms).toHaveBeenCalledTimes(2);
    } finally {
      fetchRooms.mockRestore();
      vi.useRealTimers();
    }
  });

  it("различает ошибку списка и пустой ответ, повторяя запрос без параллельной загрузки", async () => {
    vi.useFakeTimers();
    let finishRetry!: (rooms: []) => void;
    const fetchRooms = vi.spyOn(partyService, "fetchPublicRooms")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementationOnce(() => new Promise((resolve) => { finishRetry = resolve; }));
    try {
      const { result } = renderHook(() =>
        useLobbyNetwork({ profile: mockProfile, screen: "TABLES", onStartGame: vi.fn() })
      );
      await act(async () => {});
      expect(result.current.roomListStatus).toBe("error");
      expect(result.current.networkError).toBeNull();

      act(() => {
        result.current.retryRooms();
        result.current.retryRooms();
      });
      expect(result.current.roomListStatus).toBe("loading");
      await act(async () => { await vi.advanceTimersByTimeAsync(TIMINGS.LOBBY_POLL_INTERVAL_MS * 2); });
      expect(fetchRooms).toHaveBeenCalledTimes(2);
      await act(async () => { finishRetry([]); });
      expect(result.current.roomListStatus).toBe("ready");
      expect(result.current.publicRooms).toEqual([]);
    } finally {
      fetchRooms.mockRestore();
      vi.useRealTimers();
    }
  });
});
