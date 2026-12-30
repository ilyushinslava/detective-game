import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

const neutralText = "Действие отклонено";
const invalidLineText = "Выбранная линия вне игрового поля.";
const otherTurnText = "Сейчас ход соперника. Дождитесь своей очереди.";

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

async function expectDesktopMatchGeometry(page) {
  const originalViewport = page.viewportSize();
  try {
    for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width, height });
      for (const name of [
        /^Перезапустить партию$/i,
        /^Правила и роли$/i,
        /^Задержание(?:\s*(?:Ход соперника|Выберите цель))?$/i,
        /^Досье \(\d+\)$/i,
      ]) {
        await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
      }
      const match = page.locator(".mobile-match");
      const matchWidth = Math.min(width, width >= 1536 ? 1800 : 1600);
      expect(await match.evaluate((element) => ({
        center: element.getBoundingClientRect().left + element.clientWidth / 2,
        width: element.clientWidth,
        contentWidth: element.scrollWidth,
        documentWidth: document.documentElement.scrollWidth,
      }))).toEqual({ center: width / 2, width: matchWidth, contentWidth: matchWidth, documentWidth: width });
    }
  } finally {
    await page.setViewportSize(originalViewport);
  }
}

async function expectMobileBoardGeometry(page) {
  const viewport = page.viewportSize();
  try {
    for (const [width, height] of [[320, 568], [375, 667], [390, 650], [430, 932]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => {
        const errors = [];
        const badge = document.querySelector("[data-turn-status]");
        const header = badge?.closest("header");
        if (!badge || !header) return ["Нет плашки хода в шапке"];
        const intersection = (a, b) =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const badgeBounds = badge.getBoundingClientRect();
        const occupied = [header.querySelector('[data-testid="game-timer"]').getBoundingClientRect()];
        for (const button of header.querySelectorAll("button")) {
          const bounds = button.getBoundingClientRect();
          if (!bounds.width) continue;
          if (bounds.left < 0 || bounds.right > innerWidth || occupied.some((rect) => intersection(rect, bounds))) {
            errors.push(`Нет места для кнопки «${button.title}»`);
          }
          occupied.push(bounds);
          if (bounds.width < 36 || bounds.height < 36) errors.push("Кнопка шапки меньше 36×36");
          if (intersection(badgeBounds, bounds)) {
            errors.push(`Плашку перекрывает кнопка ${button.title || button.textContent}`);
          }
        }
        if (Math.abs((badgeBounds.left + badgeBounds.right) / 2 - innerWidth / 2) > 1) errors.push("Плашка смещена относительно центра");
        if (badgeBounds.left < 0 || badgeBounds.right > innerWidth) errors.push("Плашка выходит за экран");

        const cell = (row, column) => document.querySelector(`[data-board-cell="${row},${column}"]`);
        const center = (bounds, axis) => axis === "x"
          ? bounds.left + bounds.width / 2 : bounds.top + bounds.height / 2;
        for (let i = 0; i < 5; i += 1) {
          const checks = [
            ["col-up", cell(0, i), "x"],
            ["col-down", cell(0, i), "x"],
            ["row-left", cell(i, 0), "y"],
            ["row-right", cell(i, 0), "y"],
          ];
          for (const [direction, card, axis] of checks) {
            const id = `${direction}-${i}`;
            const arrow = document.querySelector(`[data-testid="${id}"]`);
            if (!card || !arrow || Math.abs(
              center(card.getBoundingClientRect(), axis) - center(arrow.getBoundingClientRect(), axis),
            ) > 1.5) errors.push(`Стрелка ${id} смещена относительно поля`);
          }
        }

        const board = [...document.querySelectorAll("[data-board-cell]")];
        if (board.length !== 25 || board.some((card) => {
          const bounds = card.getBoundingClientRect();
          return bounds.top < 0 || bounds.left < 0 || bounds.bottom > innerHeight || bounds.right > innerWidth;
        })) errors.push("Поле выходит за экран");
        if (document.documentElement.scrollHeight > innerHeight ||
            document.documentElement.scrollWidth > innerWidth) errors.push("Страница требует прокрутки");
        return errors;
      }), { message: `Мобильное поле ${width}×${height}` }).toEqual([]);
    }
  } finally {
    await page.setViewportSize(viewport);
  }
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

    await expectDesktopMatchGeometry(desktop);
    await expectMobileBoardGeometry(desktop);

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

    const controllerBoard = mobile.getByTestId("controller-locator");
    const actionList = mobile.getByTestId("controller-actions-scroll");
    const beforeReject = await controllerBoard.boundingBox();
    expect(beforeReject).not.toBeNull();
    expect(Math.abs(beforeReject.width - beforeReject.height)).toBeLessThan(1);

    await sendAction(mobile, invalidShift);
    await expect(actionList.getByTestId("controller-reject-reason")).toHaveText(invalidLineText);
    const afterReject = await controllerBoard.boundingBox();
    expect(afterReject).not.toBeNull();
    for (const key of ["x", "y", "width", "height"]) {
      expect(Math.abs(afterReject[key] - beforeReject[key])).toBeLessThan(1);
    }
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

    for (const [packets, ownRoles] of [[tvPackets, 0], [mobilePackets, 1], [desktopPackets, 1]]) {
      const { players } = packets.findLast(({ type }) => type === "ROOM_STATUS");
      const cards = Object.values(players);
      expect(cards).toHaveLength(2);
      expect(cards.filter((card) => Object.hasOwn(card, "role"))).toHaveLength(ownRoles);
      for (const card of cards) {
        expect(card).not.toHaveProperty("connectionId");
        expect(card).not.toHaveProperty("sessionEpoch");
      }
    }

    await sendAction(mobile, { type: "ACCUSE" });
    await expect(actionList.getByTestId("controller-reject-reason")).toHaveText("Это действие недоступно для вашей роли.");
    await expect(tvBanner).toHaveText(neutralText);
    expect(rejections(mobilePackets).at(-1)).toEqual({
      type: "ACTION_REJECTED", reason: "INVALID_ACTION_FOR_ROLE",
    });
    expect(rejections(tvPackets).at(-1)).toEqual({ type: "ACTION_REJECTED" });

    const stateOf = (packets) => packets.findLast(({ type }) => type === "STATE_UPDATE")?.state;
    const screens = [tvPackets, mobilePackets, desktopPackets];
    const tvTrail = tv.getByTestId("shift-trail-cell");
    const desktopTrail = desktop.getByTestId("shift-trail-cell");
    const phoneTrail = mobile.getByTestId("shift-trail-cell");

    const checkShift = async (page, shiftType, index, direction) => {
      await sendAction(page, { type: "SHIFT_BOARD", payload: { shiftType, index, direction } });
      await expect.poll(() => screens.map((packets) => {
        const state = stateOf(packets);
        return state?.showLastShiftTrail ? state.lastShift : null;
      })).toEqual(screens.map(() => ({ type: shiftType, index, direction })));
      await expect(tvTrail).toHaveCount(5);
      await expect(desktopTrail).toHaveCount(5);
      await expect(tvTrail.first()).toHaveAttribute("data-shift-direction", direction);
    };

    await checkShift(mobile, "ROW", 0, "FORWARD");
    await expectMobileBoardGeometry(desktop);
    const phoneColumn = stateOf(mobilePackets).board
      .flat().findIndex(({ id }) => id === stateOf(mobilePackets).killerSecretId) % 5;
    expect(phoneColumn).toBeGreaterThanOrEqual(0);
    await checkShift(desktop, "COL", phoneColumn, "FORWARD");
    await expect(phoneTrail.first()).toHaveAttribute("data-shift-axis", "COL");
    await expect(phoneTrail.first()).toHaveAttribute("data-shift-index", String(phoneColumn));

    // На ТВ в режиме lite след статичен, на ПК волна продолжается после перемещения карт.
    await expect(tvTrail.first()).toBeVisible();
    await expect(tvTrail.first()).toHaveCSS("animation-name", "none");
    await expect.poll(() => desktopTrail.first().evaluate(
      (element) => element.getAnimations().find((animation) => animation.animationName === "shift-trail-wave")?.currentTime ?? 0
    )).toBeGreaterThan(700);
    await sendAction(mobile, invalidShift);
    await expect(mobile.getByTestId("controller-reject-reason")).toHaveText(invalidLineText);
    await expect(tvTrail).toHaveCount(5);
    await expect(phoneTrail.first()).toBeAttached();

    await tv.reload({ waitUntil: "domcontentloaded" });
    await expect(tvTrail).toHaveCount(5);
    await expect(tvTrail.first()).toHaveAttribute("data-shift-index", String(phoneColumn));

    await mobile.reload({ waitUntil: "domcontentloaded" });
    await expect(phoneTrail.first()).toHaveAttribute("data-shift-index", String(phoneColumn));

    await checkShift(mobile, "ROW", 1, "BACKWARD");
    await checkShift(desktop, "COL", phoneColumn, "BACKWARD");
    await sendAction(mobile, {
      type: stateOf(mobilePackets).mode === "MANIAC_VS_OPERATIVE" ? "ESCAPE_MANIAC" : "DISGUISE",
    });
    await expect.poll(() => screens.map((packets) => stateOf(packets)?.currentTurn))
      .toEqual(screens.map(() => "DETECTIVE"));
    await expect.poll(() => screens.map((packets) => stateOf(packets)?.showLastShiftTrail))
      .toEqual([false, false, false]);
    await expect(tvTrail).toHaveCount(0);
    await expect(desktopTrail).toHaveCount(0);

    await checkShift(desktop, "ROW", 2, "FORWARD");
    await sendAction(tv, { type: "TV_EXIT_TO_LOBBY" });
    await expect.poll(() => tvPackets.findLast(({ type }) => type === "ROOM_STATUS")?.status).toBe("WAITING");
    await sendAction(mobile, { type: "PLAYER_READY" });
    await sendAction(desktop, { type: "PLAYER_READY" });
    await sendAction(tv, { type: "START_MATCH" });
    await expect.poll(() => screens.map((packets) => stateOf(packets)?.lastShift))
      .toEqual([null, null, null]);
    await expect(tvTrail).toHaveCount(0);
    await expect(desktopTrail).toHaveCount(0);

    const mobileId = mobilePackets.findLast(({ type }) => type === "AUTH_TOKEN").clientId;
    const { nickname } = tvPackets.findLast(({ type }) => type === "ROOM_STATUS").players[mobileId];
    const ownRole = mobilePackets.findLast(({ type }) => type === "STATE_UPDATE").role;
    const reconnectCounts = screens.map((packets) =>
      packets.filter(({ type }) => type === "PLAYER_RECONNECTED").length
    );
    await mobile.evaluate(async () => {
      const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
      partyService.socket.onclose = null;
      partyService.socket.close();
    });

    const pauseBanner = tv.getByTestId("tv-player-disconnected-banner");
    const disconnected = { type: "PLAYER_DISCONNECTED", clientId: mobileId, nickname, graceTimeoutSec: 60 };
    for (const packets of [tvPackets, desktopPackets]) {
      await expect.poll(() => packets.findLast(({ type }) => type === "PLAYER_DISCONNECTED")).toEqual(disconnected);
    }
    await expect(pauseBanner.getByText(nickname, { exact: true })).toBeVisible();
    await expect(pauseBanner.getByText(/^(Преступник|Детектив)$/i)).toHaveCount(0);
    await expect(pauseBanner.getByText(/^00:5[0-9]$/)).toBeVisible();

    const restoreCount = mobilePackets.filter(({ type }) => type === "SESSION_RESTORED").length;
    await mobile.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(() => screens.map((packets, index) =>
      packets.filter(({ type }) => type === "PLAYER_RECONNECTED").slice(reconnectCounts[index])
    )).toEqual(screens.map(() => [{ type: "PLAYER_RECONNECTED", clientId: mobileId }]));
    await expect.poll(() => mobilePackets.filter(({ type }) => type === "SESSION_RESTORED").slice(restoreCount))
      .toEqual([expect.objectContaining({ clientId: mobileId, role: ownRole, authToken: expect.any(String) })]);
    await expect(pauseBanner).toBeHidden();
  } finally {
    await Promise.all([tvContext, mobileContext, desktopContext].map((context) => context.close()));
  }
});
