// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { TvHomeView } from "../TvHomeView";
import { ALL_CHARACTERS } from "../../../constants/characters";
import { GAME_MODES, GAME_MODES_META } from "../../../constants/gameMeta";
import { ru } from "../../../i18n/ru";
import { TvLobbyView } from "../TvLobbyView";
import { TvPauseModal } from "../TvPauseModal";

vi.mock("qrcode.react", () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="join-qr" data-url={value} />,
}));

describe("TvLobbyView Component (TASK-NET-002)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("показывает портреты без имён и создаёт комнату с главной", () => {
    const onCreateRoom = vi.fn();
    const { container } = render(<TvHomeView onCreateRoom={onCreateRoom} />);
    expect(container.querySelectorAll("img")).toHaveLength(5);
    for (const { name } of ALL_CHARACTERS) expect(container.textContent).not.toContain(name);
    fireEvent.click(screen.getByRole("button", { name: ru.gameplay.createRoom }));
    expect(onCreateRoom).toHaveBeenCalledTimes(1);
  });

  it("исключает отключившихся и запускает выбранный режим с одним телефоном", () => {
    const onStartGame = vi.fn();
    const onSelectMode = vi.fn();
    render(<TvLobbyView roomCode="NOIR1" onStartGame={onStartGame} onSelectMode={onSelectMode}
      connectedPlayers={{ a: { nickname: "Север" }, b: { nickname: "Тень", isDisconnected: true } }}
      readyClients={new Set(["b"])} />);
    expect(screen.queryByText("Тень")).toBeNull();
    expect(screen.getByTestId("tv-lobby-ready-counter").textContent).toContain("0/1");
    const mode = GAME_MODES.THIEF_HUNT;
    fireEvent.click(screen.getByText(GAME_MODES_META[mode].title.ru));
    expect(onSelectMode).toHaveBeenCalledWith(mode);
    fireEvent.click(screen.getByText(ru.gameplay.passAndPlay));
    fireEvent.keyDown(screen.getByText(ru.gameplay.startMatchCaps), { key: "Enter" });
    expect(onStartGame).toHaveBeenCalledWith(mode, true);
    expect(onStartGame).toHaveBeenCalledTimes(1);
  });

  it("показывает Морзе только после получения семи символов от сервера", () => {
    const { rerender } = render(<TvLobbyView roomCode="tv-waiting" />);
    expect(screen.getByRole("status").textContent).toContain("Получаем код комнаты…");
    expect(screen.queryByRole("img", { name: /^[.-]{7}$/ })).toBeNull();

    rerender(<TvLobbyView roomCode="tv-waiting" morseCode="--..--." />);
    expect(screen.getByRole("img", { name: "--..--." }).children).toHaveLength(7);
  });

  it("renders QR code containing ?room=${cleanRoomCode}&clientType=CONTROLLER", () => {
    const { container } = render(
      <TvLobbyView
        roomCode="tv-test-999"
        morseCode=".-.-.-."
        players={{ p1: { nickname: "Host Player", isHost: true } }}
        onStartGame={vi.fn()}
        onExit={vi.fn()}
      />
    );

    // Verify SVG QRCode element exists
    const qrSvg = container.querySelector("svg");
    expect(qrSvg).toBeDefined();

    // Verify QR joinUrl strictly matches ?room=tv-test-999&clientType=CONTROLLER
    expect(screen.getByText(/\?room=tv-test-999&clientType=CONTROLLER/i)).toBeDefined();

    // Verify room code and tactical Morse callsign are rendered
    expect(screen.getAllByText(/tv-test-999/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/КОД МОРЗЕ|ШИФР/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("HOST")).toBeNull();
  });

  it("displays connected players and mode options", () => {
    render(
      <TvLobbyView
        roomCode="room-tv-abc"
        morseCode="--..--."
        players={{
          p1: { nickname: "Агент 1", isHost: true },
          p2: { nickname: "Агент 2", isHost: false },
        }}
        onStartGame={vi.fn()}
        onExit={vi.fn()}
      />
    );

    expect(screen.getByText("Агент 1")).toBeDefined();
    expect(screen.getByText("Агент 2")).toBeDefined();
    expect(screen.getByText(/4 ЦЕЛИ/i)).toBeDefined();
  });

  it("сохраняет адрес локальной сети в QR-коде повторного входа", () => {
    const originalUrl = window.location.href;
    const oldHost = localStorage.getItem("dev_tv_lan_host");
    const roomCode = "TEST+ROOM";
    const expectedUrl = "http://192.168.1.50:5173/detective-game/?room=TEST%2BROOM&clientType=CONTROLLER";
    try {
      window.history.replaceState(null, "", "/detective-game/?lanHost=192.168.1.50%3A5173");
      const { unmount } = render(<TvLobbyView roomCode={roomCode} />);
      expect(screen.getByTestId("join-qr").getAttribute("data-url")).toBe(expectedUrl);
      unmount();

      window.history.replaceState(null, "", "/detective-game/?clientType=TV_DISPLAY");
      render(
        <TvPauseModal
          isOpen
          roomCode={roomCode}
          onExit={vi.fn()}
          onRestart={vi.fn()}
          onResume={vi.fn()}
          disconnectedPlayer={{ playerId: "guest", name: "Игрок" }}
        />
      );
      expect(screen.getByTestId("join-qr").getAttribute("data-url")).toBe(expectedUrl);
    } finally {
      window.history.replaceState(null, "", originalUrl);
      if (oldHost === null) localStorage.removeItem("dev_tv_lan_host");
      else localStorage.setItem("dev_tv_lan_host", oldHost);
    }
  });

  it("получает LAN-адрес сервера для QR при открытии через localhost", async () => {
    const originalUrl = window.location.href;
    const oldHost = localStorage.getItem("dev_tv_lan_host");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ lanHosts: ["192.168.1.40:1999"] }),
    } as Response);
    try {
      localStorage.removeItem("dev_tv_lan_host");
      window.history.replaceState(null, "", "/");
      render(<TvLobbyView roomCode="room" />);
      await waitFor(() => expect(screen.getByTestId("join-qr").getAttribute("data-url"))
        .toBe("http://192.168.1.40:1999/?room=room&clientType=CONTROLLER"));
    } finally {
      fetchMock.mockRestore();
      window.history.replaceState(null, "", originalUrl);
      if (oldHost === null) localStorage.removeItem("dev_tv_lan_host");
      else localStorage.setItem("dev_tv_lan_host", oldHost);
    }
  });

  it("enforces start button to be enabled strictly when roomStatus is READY_TO_START and both players are ready", () => {
    const { unmount } = render(
      <TvLobbyView
        roomCode="room-tv-abc"
        morseCode="--..--."
        players={{
          p1: { nickname: "Агент 1", isHost: true },
          p2: { nickname: "Агент 2", isHost: false },
        }}
        readyClients={new Set()}
        roomStatus="WAITING"
        onStartGame={vi.fn()}
      />
    );

    const startBtnDisabled = screen.getByRole("button", { name: /ОЖИДАНИЕ ГОТОВНОСТИ ИГРОКОВ/i });
    expect(startBtnDisabled).toBeDefined();
    expect(startBtnDisabled.hasAttribute("disabled")).toBe(true);

    unmount();

    render(
      <TvLobbyView
        roomCode="room-tv-abc"
        morseCode="--..--."
        players={{
          p1: { nickname: "Агент 1", isHost: true },
          p2: { nickname: "Агент 2", isHost: false },
        }}
        readyClients={new Set(["p1", "p2"])}
        roomStatus="READY_TO_START"
        onStartGame={vi.fn()}
      />
    );

    const startBtnEnabled = screen.getByRole("button", { name: /НАЧАТЬ МАТЧ/i });
    expect(startBtnEnabled).toBeDefined();
    expect(startBtnEnabled.hasAttribute("disabled")).toBe(false);
  });

  it("рендерит реальные баннеры режимов в TvLobbyView и позывные игроков без truncate", () => {
    const { container } = render(
      <TvLobbyView
        roomCode="NOIR1"
        morseCode="..-.-.."
        players={{
          p1: { nickname: "Инспектор Константин Громов", isHost: true },
        }}
        readyClients={new Set(["p1"])}
      />
    );

    const imgs = Array.from(container.querySelectorAll("img")).map((el) => el.getAttribute("src") || "");
    expect(imgs.some((src) => src.includes("/assets/modes/maniac-banner.webp"))).toBe(true);
    expect(imgs.some((src) => src.includes("/assets/modes/thief-banner.webp"))).toBe(true);
    expect(imgs.some((src) => src.includes("/assets/modes/secret-service-banner.webp"))).toBe(true);

    const nickEl = screen.getByText("Инспектор Константин Громов");
    expect(nickEl.className).not.toContain("truncate");
  });

  it.each([
    { count: 6, readyCount: 4 },
    { count: 9, readyCount: 9 },
  ])(
    "отображает $count игроков в компактной сетке SECRET_SERVICE, счётчик готовности $readyCount/$count и старт матча",
    ({ count, readyCount }) => {
      const onStartGame = vi.fn();
      const players: Record<string, { nickname: string; isHost?: boolean }> = {};
      const ready = new Set<string>();
      for (let i = 1; i <= count; i++) {
        const id = `p${i}`;
        players[id] = { nickname: `Агент ${i}`, isHost: i === 1 };
        if (i <= readyCount) ready.add(id);
      }

      const { container } = render(
        <TvLobbyView
          roomCode="NOIR9"
          morseCode="..-.-.."
          players={players}
          readyClients={ready}
          selectedMode={GAME_MODES.SECRET_SERVICE}
          roomStatus={readyCount === count ? "READY_TO_START" : "WAITING"}
          onStartGame={onStartGame}
        />
      );

      for (let i = 1; i <= count; i++) {
        expect(screen.getByText(`Агент ${i}`)).toBeDefined();
      }
      expect(screen.getByTestId("tv-lobby-ready-counter").textContent).toContain(`${readyCount}/${count}`);
      expect(container.querySelector('.tv-slots[data-compact-grid="true"]')).not.toBeNull();

      const startBtn = container.querySelector('[data-tv-start-btn="true"]') as HTMLButtonElement;
      expect(startBtn).not.toBeNull();

      if (readyCount === count) {
        expect(startBtn.disabled).toBe(false);
        fireEvent.click(startBtn);
        expect(onStartGame).toHaveBeenCalledWith(GAME_MODES.SECRET_SERVICE, false);
      } else {
        expect(startBtn.disabled).toBe(true);
      }
    }
  );
});
