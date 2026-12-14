import { useState, useEffect, useRef } from "react";
import type { GameModeType, OpponentType, Role } from "../types/game";
import type { UserProfile } from "../types/profile";
import { partyService } from "../utils/partyPeer";
import { triggerHaptic } from "../utils/haptics";
import { soundManager } from "../utils/audio";
import { DEFAULT_BET, TIMINGS } from "../constants/gameRules";
import { MOCK_NETWORK_ROOMS } from "../utils/mockRooms";
import { safeLocalStorage, safeSessionStorage } from "../utils/storage";

export interface PublicRoomInfo {
  roomCode: string;
  mode: string;
  hostName: string;
  status: string;
  playersCount: number;
  maxPlayers: number;
  bet?: number;
}

export type RoomListStatus = "loading" | "ready" | "error";

export interface UseLobbyNetworkOptions {
  profile: UserProfile;
  screen: string;
  onStartGame: (
    mode: GameModeType,
    opponent: OpponentType,
    playerRole?: Role,
    playersCount?: number,
    targetVictims?: number,
    targetScore?: number,
    bet?: number,
    guestNickname?: string
  ) => void;
}

export function useLobbyNetwork({ profile, screen, onStartGame }: UseLobbyNetworkOptions) {
  const [useMockRooms, setUseMockRooms] = useState<boolean>(() => {
    if (import.meta.env.DEV && typeof window !== "undefined") {
      return safeLocalStorage.getItem("crime_city_mock_tables") === "true";
    }
    return false;
  });

  const toggleMockRooms = () => {
    if (!import.meta.env.DEV) return;
    setUseMockRooms((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        safeLocalStorage.setItem("crime_city_mock_tables", String(next));
      }
      return next;
    });
  };

  const [publicRooms, setPublicRooms] = useState<PublicRoomInfo[]>(() => {
    if (import.meta.env.DEV && typeof window !== "undefined" && safeLocalStorage.getItem("crime_city_mock_tables") === "true") {
      return MOCK_NETWORK_ROOMS as any;
    }
    return [];
  });
  const [joinCode, setJoinCode] = useState("");
  const [roomFilter, setRoomFilter] = useState<string>("ALL");
  const [isCreateRoomOpen, setIsCreateRoomOpen] = useState(false);
  const [createRoomMode, setCreateRoomMode] = useState<GameModeType>("MANIAC_VS_OPERATIVE");
  const [createRoomBet] = useState<number>(DEFAULT_BET);
  const [createRoomIsPrivate, setCreateRoomIsPrivate] = useState<boolean>(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isWaitingForOpponent, setIsWaitingForOpponent] = useState(false);
  const [partyRoomCode, setPartyRoomCode] = useState<string>("");
  const [morseCode, setMorseCode] = useState<string | null>(null);
  const [activeRoomMode, setActiveRoomMode] = useState<GameModeType>("MANIAC_VS_OPERATIVE");
  const [activeRoomBet, setActiveRoomBet] = useState<number>(DEFAULT_BET);
  const [matchmakingCancel, setMatchmakingCancel] = useState<(() => void) | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [roomListStatus, setRoomListStatus] = useState<RoomListStatus>("loading");
  const retryRoomsRef = useRef<(() => void) | null>(null);

  const clearNetworkError = () => setNetworkError(null);
  const shouldPollRooms = screen === "TABLES" || screen === "HOME";

  // Поллинг публичных комнат при нахождении на вкладке TABLES или HOME (для ПК-сайдбара)
  useEffect(() => {
    if (!shouldPollRooms) return;
    if (import.meta.env.DEV && useMockRooms) {
      setPublicRooms(MOCK_NETWORK_ROOMS);
      setRoomListStatus("ready");
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    let isSubscribed = true;
    let inFlight = false;

    const loadRooms = async () => {
      if (!isSubscribed || inFlight) return;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      inFlight = true;
      try {
        const rooms = await partyService.fetchPublicRooms();
        if (isSubscribed) {
          setPublicRooms(rooms);
          setRoomListStatus("ready");
        }
      } catch {
        if (isSubscribed) setRoomListStatus("error");
      } finally {
        inFlight = false;
        if (isSubscribed) {
          timer = setTimeout(loadRooms, TIMINGS.LOBBY_POLL_INTERVAL_MS);
        }
      }
    };

    retryRoomsRef.current = () => {
      setRoomListStatus("loading");
      void loadRooms();
    };
    retryRoomsRef.current();

    return () => {
      isSubscribed = false;
      retryRoomsRef.current = null;
      if (timer !== null) clearTimeout(timer);
    };
  }, [shouldPollRooms, useMockRooms]);

  // Слушатель событий ожидания соперника: получение Морзе и автоматический запуск матча
  useEffect(() => {
    if (!isWaitingForOpponent) {
      return;
    }

    if (partyService.morseCode) {
      setMorseCode(partyService.morseCode);
    }

    const unsubError = partyService.subscribe("error", (err: any) => {
      setIsWaitingForOpponent(false);
      setIsCreating(false);
      soundManager.play("error");
      triggerHaptic("error");

      let msg = "Ошибка сетевого соединения.";
      const errorMsg = String(err?.message || err?.error || "");
      if (errorMsg === "ROOM_FULL") {
        msg = "Комната заполнена: нет свободных мест.";
      } else if (errorMsg === "ROOM_NOT_FOUND") {
        msg = "Комната не найдена или закрыта.";
      } else if (errorMsg === "MORSE_POOL_EXHAUSTED") {
        msg = "Все коды комнат заняты. Попробуйте создать стол чуть позже.";
      } else if (errorMsg === "INVALID_PASSCODE" || errorMsg === "INVALID_MORSE_CODE") {
        msg = "Неверный пароль комнаты.";
      }
      setNetworkError(msg);
    });

    const unsubRoomStatus = partyService.subscribe("roomStatus", (data: any) => {
      if (data?.morseCode) {
        setMorseCode(data.morseCode);
      }
      const status = typeof data === "string" ? data : data?.status;
      if (status === "READY_TO_START" || status === "PLAYING") {
        soundManager.play("confirm");
        setIsWaitingForOpponent(false);
        const serverRole =
          partyService.myRole ||
          (data?.players && partyService.myClientId ? data.players[partyService.myClientId]?.role : null);
        const targetRole = serverRole || (partyService.isHost ? "KILLER" : "DETECTIVE");
        partyService.myRole = targetRole;
        onStartGame(activeRoomMode, "ONLINE", targetRole, 2, 3, 0, activeRoomBet);
      }
    });

    const unsubSyncState = partyService.subscribe("syncState", (state: any, role?: Role, status?: string) => {
      if (status === "READY_TO_START" || status === "PLAYING") {
        soundManager.play("confirm");
        setIsWaitingForOpponent(false);
        const targetRole = role || partyService.myRole || (partyService.isHost ? "KILLER" : "DETECTIVE");
        partyService.myRole = targetRole;
        onStartGame(activeRoomMode, "ONLINE", targetRole, 2, 3, 0, activeRoomBet);
      }
    });

    return () => {
      unsubError();
      unsubRoomStatus();
      unsubSyncState();
    };
  }, [isWaitingForOpponent, activeRoomMode, activeRoomBet, onStartGame]);

  // Очистка матчмейкинга при анмаунте
  useEffect(() => {
    return () => {
      if (matchmakingCancel) {
        matchmakingCancel();
      }
    };
  }, [matchmakingCancel]);

  const connectToPartyRoom = (
    code: string,
    mode: GameModeType,
    isHost: boolean,
    _bet: number = DEFAULT_BET,
    isPrivate: boolean = false,
    morseCode?: string
  ) => {
    const cleanCode = String(code).trim();
    partyService.roomCode = cleanCode;
    setPartyRoomCode(cleanCode);
    setActiveRoomMode(mode);
    setActiveRoomBet(_bet);
    setIsCreating(false);
    setIsCreateRoomOpen(false);
    setIsWaitingForOpponent(true);

    safeSessionStorage.setJSON("mp_session", {
      roomCode: cleanCode,
      isHost,
      mode,
      nickname: profile.nickname,
    });

    partyService.connect(cleanCode, profile.nickname || "Агент", isHost, mode, undefined, undefined, isPrivate, morseCode, _bet);
  };

  const handleQuickPlay = async () => {
    triggerHaptic("heavy");
    setIsCreating(true);

    const cancelFn = partyService.startMatchmaking(
      {
        mode: "MANIAC_VS_OPERATIVE",
        nickname: profile.nickname || "Агент",
        rank: profile.rank || "СТАЖЁР",
        bet: DEFAULT_BET,
      },
      (event) => {
        if (event.type === "MATCH_FOUND") {
          setIsCreating(false);
          setMatchmakingCancel(null);
          const { roomCode, mode, isHost, bet, isAiMatch, role } = event.payload;

          if (isAiMatch) {
            onStartGame(
              mode || "MANIAC_VS_OPERATIVE",
              "AI",
              role || "KILLER",
              2,
              3,
              16,
              bet || DEFAULT_BET
            );
          } else {
            connectToPartyRoom(roomCode, mode || "MANIAC_VS_OPERATIVE", isHost, bet || DEFAULT_BET, false);
          }
        } else if (event.type === "ERROR" || event.type === "QUEUE_LEFT") {
          setIsCreating(false);
          setMatchmakingCancel(null);
        }
      }
    );

    setMatchmakingCancel(() => cancelFn);
  };

  const handleConfirmCreateRoom = () => {
    triggerHaptic("medium");
    setIsCreating(true);
    setIsCreateRoomOpen(false);
    const code = `room_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    connectToPartyRoom(code, createRoomMode, true, createRoomBet, createRoomIsPrivate);
  };

  const handleJoinRoom = (code: string, mode?: GameModeType, morseCode?: string) => {
    const cleanCode = String(code).trim();
    if (!cleanCode) return;
    triggerHaptic("light");
    setIsCreating(true);
    connectToPartyRoom(cleanCode, mode || "MANIAC_VS_OPERATIVE", false, 0, false, morseCode);
  };

  const handleCancelWaiting = () => {
    partyService.disconnect();
    setIsWaitingForOpponent(false);
    setIsCreating(false);
    setMorseCode(null);
  };

  const filteredRooms = publicRooms.filter((r) => roomFilter === "ALL" || r.mode === roomFilter);

  return {
    publicRooms,
    filteredRooms,
    joinCode,
    setJoinCode,
    roomFilter,
    setRoomFilter,
    isCreateRoomOpen,
    setIsCreateRoomOpen,
    createRoomMode,
    setCreateRoomMode,
    createRoomBet,
    createRoomIsPrivate,
    setCreateRoomIsPrivate,
    isCreating,
    setIsCreating,
    isWaitingForOpponent,
    setIsWaitingForOpponent,
    partyRoomCode,
    morseCode,
    handleQuickPlay,
    handleConfirmCreateRoom,
    handleJoinRoom,
    handleCancelWaiting,
    networkError,
    clearNetworkError,
    roomListStatus,
    retryRooms: () => retryRoomsRef.current?.(),
    useMockRooms,
    toggleMockRooms,
  };
}
