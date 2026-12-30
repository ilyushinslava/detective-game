import { useTranslation } from "../i18n/context";
import { localizeRank } from "../utils/matchRewards";
import { activeGateway, subscribeGateway } from "../config/gatewaySession";
import { useMemo, useSyncExternalStore, useState, useEffect, useRef } from "react";
import type { GameModeType, OpponentType, Role } from "../types/game";
import type { UserProfile } from "../types/profile";
import { gatewayErrorMessage, partyService, readRoomSession } from "../utils/partyPeer";
import { triggerHaptic } from "../utils/haptics";
import { soundManager } from "../utils/audio";
import { DEFAULT_BET, DEFAULT_MAX_TURNS, spyGoal, TIMINGS } from "../constants/gameRules";
import { MOCK_NETWORK_ROOMS } from "../utils/mockRooms";
import { safeLocalStorage } from "../utils/storage";

export interface PublicRoomInfo {
  roomCode: string;
  mode: string;
  hostName: string;
  status: string;
  playersCount: number;
  maxPlayers: number;
  bet?: number;
}

function sameRooms(previous: PublicRoomInfo[], next: PublicRoomInfo[]) {
  return previous.length === next.length && previous.every((room, i) => {
    const other = next[i];
    return room.roomCode === other.roomCode && room.mode === other.mode &&
      room.hostName === other.hostName && room.status === other.status &&
      room.playersCount === other.playersCount && room.maxPlayers === other.maxPlayers &&
      room.bet === other.bet;
  });
}

export type RoomListStatus = "loading" | "ready" | "error";

export interface UseLobbyNetworkOptions {
  allowRoomResume?: boolean;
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

export function useLobbyNetwork({ profile, screen, onStartGame, allowRoomResume }: UseLobbyNetworkOptions) {
  const { t, lang } = useTranslation();
  const g = t.gameplay;
  const defaultNickname = t.profile?.defaultCallsign || (lang === "en" ? "Agent" : "Агент");
  const defaultRank = lang === "en" ? "TRAINEE" : "СТАЖЁР";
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
  const [resume] = useState(() => {
    const saved = allowRoomResume && !partyService.roomCode ? readRoomSession() : null;
    if (!saved) return null;
    const { roomCode, clientId, mode, isPrivate } = saved;
    return { roomCode, clientId, mode, isPrivate, isHost: Boolean(saved.hostToken) };
  });
  const resumeStarted = useRef(false);
  const [createRoomIsPrivate, setCreateRoomIsPrivate] = useState(resume?.isPrivate ?? false);
  const [isCreating, setIsCreating] = useState(false);
  const isConnectingRef = useRef(Boolean(resume));
  const [isWaitingForOpponent, setWaiting] = useState(Boolean(resume));
  const [activeRoomIsHost, setActiveRoomIsHost] = useState(resume?.isHost ?? false);
  const [activeRoomIsPrivate, setActiveRoomIsPrivate] = useState(resume?.isPrivate ?? false);
  const setIsWaitingForOpponent = (waiting: boolean) => {
    isConnectingRef.current = waiting;
    setWaiting(waiting);
  };
  const [partyRoomCode, setPartyRoomCode] = useState(resume?.roomCode ?? "");
  const [morseCode, setMorseCode] = useState<string | null>(null);
  const [activeRoomMode, setActiveRoomMode] = useState<GameModeType>(resume?.mode ?? "MANIAC_VS_OPERATIVE");
  const [activeRoomBet, setActiveRoomBet] = useState<number>(DEFAULT_BET);
  const [matchmakingCancel, setMatchmakingCancel] = useState<(() => void) | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [gatewayWaking, setGatewayWaking] = useState(partyService.isGatewayWaking);
  useEffect(() => partyService.subscribe("gatewayWaking", setGatewayWaking), []);
  const [roomListStatus, setRoomListStatus] = useState<RoomListStatus>("loading");
  const retryRoomsRef = useRef<(() => void) | null>(null);

  const clearNetworkError = () => setNetworkError(null);
  const gateway = useSyncExternalStore(subscribeGateway, activeGateway);
  const shouldPollRooms = !isWaitingForOpponent && (screen === "TABLES" || screen === "HOME");

  // Поллинг публичных комнат при нахождении на вкладке TABLES или HOME (для ПК-сайдбара)
  useEffect(() => {
    if (!shouldPollRooms) return;
    setPublicRooms(previous => previous.length ? [] : previous);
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
          setPublicRooms(previous => sameRooms(previous, rooms) ? previous : rooms);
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
  }, [shouldPollRooms, useMockRooms, gateway]);

  // Подписка нужна до connect: конструктор WebSocket может упасть синхронно.
  useEffect(() => {
    return partyService.subscribe("error", (err: any) => {
      setIsWaitingForOpponent(false);
      setIsCreating(false);
      soundManager.play("error");
      triggerHaptic("error");

      let msg = g.networkFailure;
      const errorMsg = String(err?.message || err?.error || "");
      if (errorMsg === "GATEWAY_UNAVAILABLE") {
        msg = gatewayErrorMessage(g);
      } else if (errorMsg === "ROOM_FULL") {
        msg = g.fullLobby;
      } else if (errorMsg === "ROOM_NOT_FOUND") {
        msg = g.missingLobby;
      } else if (errorMsg === "MORSE_POOL_EXHAUSTED") {
        msg = g.noRoomCodes;
      } else if (errorMsg === "INVALID_PASSCODE" || errorMsg === "INVALID_MORSE_CODE") {
        msg = g.badPassword;
      }
      setNetworkError(msg);
    });
  }, []);

  useEffect(() => {
    if (!isWaitingForOpponent) return;
    if (partyService.morseCode) setMorseCode(partyService.morseCode);
    const unsubSuperseded = partyService.subscribe("sessionSuperseded", () => {
      setIsWaitingForOpponent(false);
    });
    const unsubRoomStatus = partyService.subscribe("roomStatus", (data: any) => {
      if (data?.morseCode) {
        setMorseCode(data.morseCode);
      }
      const status = typeof data === "string" ? data : data?.status;
      if (status === "EMPTY" || status === "FINISHED") setIsWaitingForOpponent(false);
    });

    // ROOM_STATUS приходит раньше раздачи. Запускаем только по серверному снимку.
    let started = false;
    const startFromSnapshot = (state: any, role?: Role, status?: string) => {
      if (started || !state || (status !== "READY_TO_START" && status !== "PLAYING")) return;
      started = true;
      soundManager.play("confirm");
      setIsWaitingForOpponent(false);
      const targetRole = role || partyService.myRole || (partyService.isHost ? "KILLER" : "DETECTIVE");
      partyService.myRole = targetRole;
      onStartGame(state.mode || activeRoomMode, "ONLINE", targetRole, 2, 3, 0, state.matchBet ?? activeRoomBet);
    };
    const unsubSyncState = partyService.subscribe("syncState", startFromSnapshot);
    startFromSnapshot(partyService.lastSyncedState, partyService.myRole ?? undefined, partyService.lastSyncedStatus ?? undefined);

    return () => {
      unsubSuperseded();
      unsubRoomStatus();
      unsubSyncState();
    };
  }, [isWaitingForOpponent, activeRoomMode, activeRoomBet, onStartGame]);

  useEffect(() => {
    if (!resume || resumeStarted.current || partyService.roomCode) return;
    resumeStarted.current = true;
    partyService.connect(resume.roomCode, profile.nickname, resume.isHost,
      resume.mode, resume.clientId, undefined, resume.isPrivate);
  }, [resume, profile.nickname]);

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
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setIsCreating(false);
      setIsCreateRoomOpen(false);
      setIsWaitingForOpponent(false);
      soundManager.play("error");
      triggerHaptic("error");
      setNetworkError(g.networkFailure);
      return;
    }

    const cleanCode = String(code).trim();
    setPartyRoomCode(cleanCode);
    setActiveRoomIsHost(isHost);
    setActiveRoomIsPrivate(isPrivate);
    setMorseCode(morseCode ?? null);
    setActiveRoomMode(mode);
    setActiveRoomBet(_bet);
    setIsCreating(false);
    setIsCreateRoomOpen(false);
    clearNetworkError();
    setIsWaitingForOpponent(true);

    partyService.connect(cleanCode, profile.nickname || defaultNickname, isHost, mode, undefined, undefined, isPrivate, morseCode, _bet);
  };

  const beginConnection = () => {
    if (isCreating || matchmakingCancel || isConnectingRef.current) return false;
    isConnectingRef.current = true;
    return true;
  };

  const handleQuickPlay = async () => {
    if (!beginConnection()) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      isConnectingRef.current = false;
      setIsCreating(false);
      soundManager.play("error");
      triggerHaptic("error");
      setNetworkError(g.networkFailure);
      return;
    }
    triggerHaptic("heavy");
    clearNetworkError();
    setIsCreating(true);

    let finished = false;
    const cancelFn = partyService.startMatchmaking(
      {
        mode: "MANIAC_VS_OPERATIVE",
        nickname: profile.nickname || defaultNickname,
        rank: localizeRank(profile.rank, lang) || defaultRank,
        bet: DEFAULT_BET,
      },
      (event) => {
        if (finished) return;
        if (event.type === "MATCH_FOUND" || event.type === "ERROR" || event.type === "QUEUE_LEFT") {
          finished = true;
          isConnectingRef.current = false;
        }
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
              spyGoal(2),
              DEFAULT_MAX_TURNS,
              bet || DEFAULT_BET
            );
          } else {
            connectToPartyRoom(roomCode, mode || "MANIAC_VS_OPERATIVE", isHost, bet || DEFAULT_BET, false);
          }
        } else if (event.type === "ERROR" || event.type === "QUEUE_LEFT") {
          if (event.type === "ERROR") setNetworkError(gatewayErrorMessage(g));
          setIsCreating(false);
          setMatchmakingCancel(null);
        }
      }
    );

    if (!finished) setMatchmakingCancel(() => () => {
      if (finished) return;
      finished = true;
      cancelFn();
    });
  };

  const handleConfirmCreateRoom = () => {
    if (!beginConnection()) return;
    triggerHaptic("medium");
    setIsCreating(true);
    setIsCreateRoomOpen(false);
    const code = `room_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    connectToPartyRoom(code, createRoomMode, true, createRoomBet, createRoomIsPrivate);
  };

  const handleJoinRoom = (code: string, mode?: GameModeType, morseCode?: string) => {
    const cleanCode = String(code).trim();
    if (!cleanCode || !beginConnection()) return;
    triggerHaptic("light");
    setIsCreating(true);
    connectToPartyRoom(cleanCode, mode || "MANIAC_VS_OPERATIVE", false, 0, Boolean(morseCode), morseCode);
  };

  const cancelQuickPlay = () => {
    isConnectingRef.current = false;
    if (matchmakingCancel) {
      matchmakingCancel();
      setMatchmakingCancel(null);
    }
    setIsCreating(false);
  };

  const handleCancelWaiting = () => {
    cancelQuickPlay();
    partyService.disconnect();
    setIsWaitingForOpponent(false);
    setMorseCode(null);
  };

  const filteredRooms = useMemo(
    () => roomFilter === "ALL" ? publicRooms : publicRooms.filter(r => r.mode === roomFilter),
    [publicRooms, roomFilter]
  );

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
    activeRoomIsHost,
    activeRoomIsPrivate,
    isHost: activeRoomIsHost,
    isPrivate: activeRoomIsPrivate,
    partyRoomCode,
    morseCode,
    handleQuickPlay,
    cancelQuickPlay,
    handleConfirmCreateRoom,
    handleJoinRoom,
    handleCancelWaiting,
    networkError,
    gatewayWaking,
    clearNetworkError,
    roomListStatus,
    retryRooms: () => retryRoomsRef.current?.(),
    useMockRooms,
    toggleMockRooms,
  };
}
