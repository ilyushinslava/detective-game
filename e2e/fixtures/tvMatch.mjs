import { randomUUID } from "node:crypto";
import { devices, expect } from "@playwright/test";

function observeRoom(page, room) {
  const packets = [];
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).pathname !== `/parties/main/${room}`) return;
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string") packets.push(JSON.parse(payload));
    });
  });
  return packets;
}

async function connectToRoom(page, room) {
  await page.evaluate(async (roomCode) => {
    const NativeWebSocket = window.WebSocket;
    window.WebSocket = function (url, protocols) {
      const fixedUrl = typeof url === "string"
        ? url.replace("randomRoles=true", "randomRoles=false")
        : url;
      return protocols ? new NativeWebSocket(fixedUrl, protocols) : new NativeWebSocket(fixedUrl);
    };
    window.WebSocket.prototype = NativeWebSocket.prototype;
    Object.assign(window.WebSocket, NativeWebSocket);
    try {
      const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
      partyService.connect(roomCode, "Desktop", false, "MANIAC_VS_OPERATIVE");
    } finally {
      window.WebSocket = NativeWebSocket;
    }
  }, room);
}

export async function sendAction(page, action) {
  // Посылаем запрос через действующий клиент приложения. UI не предлагает
  // недопустимых действий, поэтому отказ сервера инициируем напрямую.
  await page.evaluate(async (packet) => {
    const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
    if (partyService.socket?.readyState !== WebSocket.OPEN) {
      throw new Error("Игровое WebSocket-соединение не открыто");
    }
    partyService.sendAction(packet);
  }, action);
}

async function openLocalPage(context) {
  await context.route("**/*", (route) => {
    return new URL(route.request().url()).hostname === "127.0.0.1"
      ? route.continue()
      : route.abort();
  });
  return context.newPage();
}

export async function withTvMatch(browser, baseURL, desktopOptions, run) {
  const room = `e2e-${randomUUID().slice(0, 8)}`;
  const contextOptions = { baseURL, serviceWorkers: "block" };
  const tvContext = await browser.newContext({
    ...contextOptions,
    viewport: { width: 1280, height: 720 },
  });
  const mobileContext = await browser.newContext({ ...devices["iPhone SE"], ...contextOptions });
  const desktopContext = await browser.newContext({
    ...contextOptions,
    ...desktopOptions,
  });

  try {
    const [tv, mobile, desktop] = await Promise.all(
      [tvContext, mobileContext, desktopContext].map(openLocalPage)
    );
    const tvPackets = observeRoom(tv, room);
    const mobilePackets = observeRoom(mobile, room);
    const desktopPackets = observeRoom(desktop, room);

    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => tvPackets.some((packet) => packet.type === "ROOM_STATUS")).toBe(true);

    await mobile.goto(`./?clientType=CONTROLLER&room=${room}`, { waitUntil: "domcontentloaded" });
    const readyButton = mobile.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
    await expect(readyButton).toBeVisible();

    await desktop.goto("./", { waitUntil: "domcontentloaded" });
    await desktop.getByText("Нажмите в любом месте").click();
    await desktop.getByRole("button", { name: /^Сетевые столы/i }).click();
    await desktop.getByRole("button", { name: "+ Создать партию" }).click();
    await desktop.getByRole("button", { name: "Создать", exact: true }).click();
    await expect(desktop.getByText("Ждём соперника...")).toBeVisible();
    await connectToRoom(desktop, room);
    await expect.poll(() => desktopPackets.some((packet) => packet.type === "AUTH_TOKEN")).toBe(true);

    await readyButton.click();
    await sendAction(desktop, { type: "PLAYER_READY" });
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();

    await expect.poll(() => [tvPackets, mobilePackets, desktopPackets].every(
      (packets) => packets.some((packet) => packet.type === "STATE_UPDATE" && packet.status === "PLAYING")
    )).toBe(true);
    await Promise.all([
      expect(tv.getByText(/^ХОД: \S+/)).toBeVisible(),
      expect(mobile.getByRole("button", { name: "Маневр", exact: true })).toBeVisible(),
      expect(desktop.getByTitle("Пауза и меню")).toBeVisible(),
    ]);

    await run({ tv, mobile, desktop, tvPackets, mobilePackets, desktopPackets });
  } finally {
    await Promise.all([tvContext, mobileContext, desktopContext].map((context) => context.close()));
  }
}
