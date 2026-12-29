// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import App from "../../App";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, renderHook } from "@testing-library/react";
import { useTvPartySession } from "../../hooks/useTvPartySession";
import GameRoomServer, { DISCONNECT_GRACE_PERIOD_MS } from "../../server/index";
import { partyService } from "../partyPeer";
import { publicRoomsRegistry, roomToMorseRegistry, morseToRoomRegistry } from "../../server/lobby";

describe("Защита от эффекта «комнаты-призрака» (Ghost Room Protection Suite)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    publicRoomsRegistry.clear();
    roomToMorseRegistry.clear();
    morseToRoomRegistry.clear();
  });

  describe("1. Сервер: Очистка и аннулирование комнаты при отключении ТВ-хоста", () => {
    it("удаляет пустое ТВ-лобби по истечении окна возврата", () => {
      vi.useFakeTimers();
      const server = new GameRoomServer();
      server.room = { id: "99881" };

      // Подключаем ТВ-хост
      const tvConn = { id: "tv_conn_1", send: vi.fn(), close: vi.fn() };
      server.onConnect(tvConn, {
        request: new Request("http://localhost/party/99881?isHost=true&clientType=TV_DISPLAY&nickname=TV_HOST"),
      });

      expect(Object.keys(server.state.tvDisplays).length).toBe(1);
      expect(publicRoomsRegistry.has("99881")).toBe(true);
      expect(roomToMorseRegistry.has("99881")).toBe(true);

      // ТВ-хост закрывает соединение (onClose)
      server.onClose(tvConn);

      expect(Object.keys(server.state.tvDisplays).length).toBe(0);
      vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS);
      vi.useRealTimers();
      expect(server.state.status).toBe("EMPTY");
      // Проверяем: комната полностью вычищена из реестра, а не осталась висеть призраком!
      expect(publicRoomsRegistry.has("99881")).toBe(false);
      expect(roomToMorseRegistry.has("99881")).toBe(false);
    });

    it("оставляет комнату активной при временном отключении ТВ и наличии игрока", () => {
      const server = new GameRoomServer();
      server.room = { id: "99882" };

      // Подключаем ТВ
      const tvConn = { id: "tv_conn_2", send: vi.fn(), close: vi.fn() };
      server.onConnect(tvConn, {
        request: new Request("http://localhost/party/99882?isHost=true&clientType=TV_DISPLAY&nickname=TV_HOST"),
      });

      // Подключаем игрока
      const p1Conn = { id: "p1_conn", send: vi.fn(), close: vi.fn() };
      server.onConnect(p1Conn, {
        request: new Request("http://localhost/party/99882?clientId=p1&nickname=Player1&isHost=false"),
      });

      expect(Object.keys(server.state.players).length).toBe(1);

      // ТВ закрывает сокет
      server.onClose(tvConn);

      expect(Object.keys(server.state.tvDisplays).length).toBe(0);
      expect(Object.keys(server.state.players).length).toBe(1);
      // Комната не пустая, поэтому пока не вычищена
      expect(publicRoomsRegistry.has("99882")).toBe(true);
      server.close();
    });
  });

  describe("2. Клиент: PartyService защита от подключения к пустой комнате", () => {
    it("отклоняет попытку подключения с пустым roomCode и не инициирует сокет", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      partyService.connect("", "Host", true, "MANIAC_VS_OPERATIVE");
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("empty roomCode"));
      warnSpy.mockRestore();
    });

    it("отклоняет попытку подключения с пробельным roomCode", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      partyService.connect("   ", "Host", true, "MANIAC_VS_OPERATIVE");
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("empty roomCode"));
      warnSpy.mockRestore();
    });
  });

  describe("3. Изоляция сессий на Web", () => {
    it("при запуске TV_DISPLAY без комнаты заменяет сохранённый PIN в адресе и сессии", () => {
      sessionStorage.setItem("tv_party_room", "11111");
      const replace = vi.fn();
      const location = new URL("http://localhost/?clientType=TV_DISPLAY");
      vi.stubGlobal("window", { location: { href: location.href, search: location.search, replace }, sessionStorage, localStorage });
      const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
      try {
        renderToStaticMarkup(createElement(App));
        expect(sessionStorage.getItem("tv_party_room")).toBe("55000");
        expect(replace).toHaveBeenCalledOnce();
        expect(new URL(replace.mock.calls[0][0]).searchParams.get("room")).toBe("55000");
      } finally {
        random.mockRestore();
        vi.unstubAllGlobals();
      }
    });

    it("игнорирует старое ТВ-лобби без параметров URL и очищает сессию при выходе", () => {
      localStorage.setItem("tv_session_room_code", "77777");
      localStorage.setItem("tv_session_party_state", "TV_LOBBY");
      const setIsLobbyOpen = vi.fn();
      const connect = vi.spyOn(partyService, "connect").mockImplementation(() => {});
      const { result, unmount } = renderHook(() => useTvPartySession({
        isAndroidTv: false, clientTypeParam: undefined, roomParam: null, targetRoomParam: null,
        profileNickname: "Host", gameWinner: null, setGameState: vi.fn(), setIsIntroPhase: vi.fn(),
        setIsLobbyOpen, clearLatestUnlockedAchievement: vi.fn(), onCleanupMultiplayerRef: { current: vi.fn() },
      }));
      try {
        expect(result.current.tvPartyState).toBe("NONE");
        expect(result.current.tvRoomCode).toBe("");
        act(() => {
          result.current.setTvRoomCode("88888");
          result.current.setTvPartyState("TV_LOBBY");
        });
        expect(result.current.tvPartyState).toBe("TV_LOBBY");
        expect(localStorage.getItem("tv_session_room_code")).toBe("88888");
        sessionStorage.setItem("tv_party_room", "88888");
        act(() => result.current.handleEmergencyDisconnectCancel());
        expect(result.current.tvPartyState).toBe("NONE");
        expect(result.current.tvRoomCode).toBe("");
        expect(setIsLobbyOpen).toHaveBeenCalledWith(true);
        expect(localStorage.getItem("tv_session_room_code")).toBeNull();
        expect(localStorage.getItem("tv_session_party_state")).toBeNull();
        expect(sessionStorage.getItem("tv_party_room")).toBeNull();
      } finally {
        unmount();
        connect.mockRestore();
      }
    });
  });
});
