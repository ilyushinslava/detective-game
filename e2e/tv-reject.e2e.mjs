import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

const neutralText = "Действие отклонено";
const invalidLineText = "Выбранная линия вне игрового поля.";
const otherTurnText = "Сейчас ход соперника. Дождитесь своей очереди.";

function observeRoom(page, room) {
  const packets = [];
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).pathname !== `/party/${room}`) return;
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string") packets.push(JSON.parse(payload));
    });
  });
  return packets;
}

async function sendAction(page, action) {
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

test("Общий ТВ и личные клиенты получают разные данные об игровом отказе", async ({ browser, baseURL }) => {
  const room = `e2e-${randomUUID().slice(0, 8)}`;
  const contextOptions = { baseURL, serviceWorkers: "block" };
  const tvContext = await browser.newContext({
    ...contextOptions,
    viewport: { width: 1280, height: 720 },
  });
  const mobileContext = await browser.newContext({ ...devices["iPhone SE"], ...contextOptions });
  const desktopContext = await browser.newContext({
    ...contextOptions,
    viewport: { width: 1280, height: 800 },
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
    await desktop.getByRole("button", { name: "ОТКРЫТЬ СЕТЕВЫЕ СТОЛЫ" }).click();
    await desktop.getByRole("button", { name: "Войти ➔", exact: true }).click();
    await expect.poll(() => desktopPackets.some((packet) => packet.type === "AUTH_TOKEN")).toBe(true);

    await mobile.getByRole("button", { name: "Я — ПРЕСТУПНИК" }).click();
    await readyButton.click();
    await sendAction(desktop, { type: "PLAYER_READY" });
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();

    await expect.poll(() => [tvPackets, mobilePackets, desktopPackets].every(
      (packets) => packets.some((packet) => packet.type === "STATE_UPDATE" && packet.status === "PLAYING")
    )).toBe(true);
    await Promise.all([
      expect(tv.getByText("АКТИВНЫЙ ИГРОК", { exact: true })).toBeVisible(),
      expect(mobile.getByRole("button", { name: "Маневр", exact: true })).toBeVisible(),
      expect(desktop.getByTitle("Пауза и меню")).toBeVisible(),
    ]);

    await tv.evaluate(async () => {
      const { soundManager } = await import("/detective-game/src/utils/audio.ts");
      const play = soundManager.play.bind(soundManager);
      window.tvDenyCalls = 0;
      soundManager.play = (sound, ...args) => {
        if (sound === "deny") window.tvDenyCalls += 1;
        return play(sound, ...args);
      };
    });

    const tvBanner = tv.getByTestId("tv-reject-banner");
    const invalidShift = {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 99, direction: "FORWARD" },
    };
    const rejections = (packets) => packets.filter(
      ({ type }) => type === "ACTION_REJECTED" || type === "SYNC_ERROR"
    );

    await sendAction(mobile, invalidShift);
    await expect(mobile.getByTestId("controller-reject-reason")).toHaveText(invalidLineText);
    await expect(tvBanner).toBeVisible();
    await expect(tvBanner).toHaveText(neutralText);
    expect(await tv.evaluate(() => window.tvDenyCalls)).toBe(1);
    expect(rejections(tvPackets)).toEqual([{ type: "ACTION_REJECTED" }]);
    expect(rejections(desktopPackets)).toEqual([]);
    await expect(tvBanner).toBeHidden({ timeout: 8_000 });

    await sendAction(desktop, invalidShift);
    await expect(desktop.getByRole("status").filter({ hasText: otherTurnText })).toBeVisible();
    await expect(tvBanner).toBeVisible();
    await expect(tvBanner).toHaveText(neutralText);
    expect(await tv.evaluate(() => window.tvDenyCalls)).toBe(2);
    expect(rejections(tvPackets)).toEqual([
      { type: "ACTION_REJECTED" },
      { type: "ACTION_REJECTED" },
    ]);
    expect(rejections(mobilePackets)).toEqual([
      { type: "SYNC_ERROR", reason: "INDEX_OUT_OF_BOUNDS", actionType: "SHIFT_BOARD" },
      { type: "ACTION_REJECTED", reason: "INDEX_OUT_OF_BOUNDS" },
    ]);
    expect(rejections(desktopPackets)).toEqual([
      { type: "SYNC_ERROR", reason: "NOT_YOUR_TURN", actionType: "SHIFT_BOARD" },
      { type: "ACTION_REJECTED", reason: "NOT_YOUR_TURN" },
    ]);

    await sendAction(mobile, {
      ...invalidShift,
      payload: { ...invalidShift.payload, index: 0 },
    });
    // Оба отказа сохранили ход. Допустимый ход применён и разослан всем трём экранам.
    await expect.poll(() => [tvPackets, mobilePackets, desktopPackets].every(
      (packets) => packets.some(({ type, state }) => type === "STATE_UPDATE" && state?.lastShift?.index === 0)
    )).toBe(true);
  } finally {
    await Promise.all([tvContext, mobileContext, desktopContext].map((context) => context.close()));
  }
});
