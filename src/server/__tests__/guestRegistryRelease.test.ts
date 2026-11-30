// @vitest-environment node
// SEC-NET-07: номера гостей в guestRegistry должны освобождаться
// при преждевременном уничтожении комнаты и при остановке сервера.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import GameRoomServer from "../index";
import { guestRegistry } from "../../utils/guestManager";

function createMockConn(id: string) {
  const sent: any[] = [];
  return {
    id,
    sent,
    send: vi.fn((msg: string) => {
      try {
        sent.push(JSON.parse(msg));
      } catch (_) {
        sent.push(msg);
      }
    }),
    close: vi.fn(),
  };
}

function createMockRoom(id: string) {
  return {
    id,
    getConnections: () => [],
  };
}

describe("SEC-NET-07: освобождение номеров guestRegistry", () => {
  beforeEach(() => {
    guestRegistry.reset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    guestRegistry.reset();
  });

  it("onClose хоста в статусе WAITING освобождает номер гостя", () => {
    const roomId = "parties/main/guest-registry-host-close";
    const server = new GameRoomServer(createMockRoom(roomId));
    const conn = createMockConn("conn_host");

    // Номер занят до подключения — именно его должен освободить onClose.
    guestRegistry.claimNumber(777);

    const req = new Request(
      `http://localhost:1999/party/guest-registry-host-close?clientId=c_host&isHost=true&nickname=${encodeURIComponent(
        "Агент #777"
      )}&mode=MANIAC_VS_OPERATIVE`
    );
    server.onConnect(conn, { request: req });

    expect(server.state.status).toBe("WAITING");
    expect(server.state.players["c_host"]?.nickname).toBe("Агент #777");

    // До закрытия номер ещё занят.
    expect(guestRegistry.claimNumber(777)).not.toBe(777);

    server.onClose(conn);

    // После закрытия номер снова доступен для выдачи.
    expect(guestRegistry.claimNumber(777)).toBe(777);

    server.close();
  });

  it("close() освобождает номера всех оставшихся игроков", () => {
    const roomId = "parties/main/guest-registry-server-close";
    const server = new GameRoomServer(createMockRoom(roomId));
    const conn = createMockConn("conn_player");

    guestRegistry.claimNumber(888);

    const req = new Request(
      `http://localhost:1999/party/guest-registry-server-close?clientId=c_player&isHost=true&nickname=${encodeURIComponent(
        "Агент #888"
      )}&mode=MANIAC_VS_OPERATIVE`
    );
    server.onConnect(conn, { request: req });

    expect(server.state.players["c_player"]?.nickname).toBe("Агент #888");
    // До остановки сервера номер ещё занят.
    expect(guestRegistry.claimNumber(888)).not.toBe(888);

    server.close();

    // После остановки сервера номер освобождён и может быть выдан повторно.
    expect(guestRegistry.claimNumber(888)).toBe(888);
  });
});

// E-1: generateCallsign должен вызываться ЛЕНИВО — номер гостя расходуется
// только когда ник пустой/невалидный, а не на каждом подключении.
describe("E-1: ленивая генерация позывного гостя", () => {
  beforeEach(() => {
    guestRegistry.reset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    guestRegistry.reset();
  });

  it("подключение с валидным ником не занимает номер гостя", () => {
    const roomId = "parties/main/lazy-callsign-valid";
    const server = new GameRoomServer(createMockRoom(roomId));
    const conn = createMockConn("conn_valid");

    const req = new Request(
      `http://localhost:1999/party/lazy-callsign-valid?clientId=c_valid&isHost=true&nickname=${encodeURIComponent(
        "Иван Петров"
      )}&mode=MANIAC_VS_OPERATIVE`
    );
    server.onConnect(conn, { request: req });

    // Имя в UI не изменилось.
    expect(server.state.players["c_valid"]?.nickname).toBe("Иван Петров");
    // Номер не израсходован: реестр пуст, и номер 777 по-прежнему свободен.
    expect(guestRegistry.getOccupiedCount()).toBe(0);
    expect(guestRegistry.claimNumber(777)).toBe(777);

    server.close();
  });

  it("ТВ-подключение с валидным именем не занимает номер гостя", () => {
    const roomId = "parties/main/lazy-callsign-tv";
    const server = new GameRoomServer(createMockRoom(roomId));
    const conn = createMockConn("conn_tv");

    const req = new Request(
      `http://localhost:1999/party/lazy-callsign-tv?clientId=c_tv&clientType=TV_DISPLAY&nickname=${encodeURIComponent(
        "Телевизор"
      )}&mode=MANIAC_VS_OPERATIVE`
    );
    server.onConnect(conn, { request: req });

    expect(server.state.tvDisplays["c_tv"]).toBeDefined();
    expect(guestRegistry.getOccupiedCount()).toBe(0);

    server.close();
  });

  it("подключение с невалидным ником выдаёт и регистрирует позывной ровно один раз", () => {
    const roomId = "parties/main/lazy-callsign-invalid";
    const server = new GameRoomServer(createMockRoom(roomId));
    const conn = createMockConn("conn_invalid");

    const req = new Request(
      `http://localhost:1999/party/lazy-callsign-invalid?clientId=c_invalid&isHost=true&nickname=${encodeURIComponent(
        "cyka"
      )}&mode=MANIAC_VS_OPERATIVE`
    );
    server.onConnect(conn, { request: req });

    const nickname = server.state.players["c_invalid"]?.nickname || "";
    expect(nickname).toMatch(/^Агент #\d{3,4}$/);

    const num = guestRegistry.parseNumberFromCallsign(nickname);
    expect(num).not.toBeNull();
    // Ровно один номер занят автопозывным.
    expect(guestRegistry.getOccupiedCount()).toBe(1);
    // Номер зарегистрирован: повторный claim не отдаёт его.
    expect(guestRegistry.claimNumber(num as number)).not.toBe(num);

    server.close();
  });

  it("при отключении гостя с автопозывным номер освобождается (SEC-NET-07)", () => {
    const roomId = "parties/main/lazy-callsign-release";
    const server = new GameRoomServer(createMockRoom(roomId));
    const conn = createMockConn("conn_rel");

    const req = new Request(
      `http://localhost:1999/party/lazy-callsign-release?clientId=c_rel&isHost=true&nickname=${encodeURIComponent(
        "cyka"
      )}&mode=MANIAC_VS_OPERATIVE`
    );
    server.onConnect(conn, { request: req });

    const nickname = server.state.players["c_rel"]?.nickname || "";
    const num = guestRegistry.parseNumberFromCallsign(nickname);
    expect(num).not.toBeNull();
    // До закрытия номер занят.
    expect(guestRegistry.claimNumber(num as number)).not.toBe(num);

    server.onClose(conn);

    // После отключения номер снова доступен для выдачи.
    expect(guestRegistry.claimNumber(num as number)).toBe(num);

    server.close();
  });
});
