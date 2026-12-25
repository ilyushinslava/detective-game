import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";
import { expectInSafeArea, expectNoDocumentScroll, mobileViewports, setMobileSafeArea } from "./fixtures/viewport.mjs";

const waitingForConnection = "ОЖИДАНИЕ ПОДКЛЮЧЕНИЯ ИГРОКОВ";
const waitingForReadiness = "ОЖИДАНИЕ ГОТОВНОСТИ ИГРОКОВ";
const waitingForServer = "ОЖИДАНИЕ ПОДТВЕРЖДЕНИЯ";
const longName = "Оперативник Международного Следственного Управления";

for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  const resolution = `${viewport.width}x${viewport.height}`;
  test(`Восемь состояний TV Party, ${resolution}`, async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(90_000);
    let room = `tv-lobby-${randomUUID().slice(0, 8)}`;
    const localContext = async (options) => {
      const context = await browser.newContext({ baseURL, serviceWorkers: "block", ...options });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
      return context;
    };
    const contexts = await Promise.all([
      localContext({ viewport, reducedMotion: "reduce" }),
      localContext(devices["iPhone SE"]),
      localContext(devices["iPhone SE"]),
    ]);
    const [tv, host, guest] = await Promise.all(contexts.map((context) => context.newPage()));
    let readyPacket;
    let latestRoomStatus;
    let holdServerPermission = true;
    let tvSocket;
    try {
      await tv.routeWebSocket((url) => url.pathname === `/parties/main/${room}` || /^\/parties\/main\/\d{5}$/.test(url.pathname), (socket) => {
        tvSocket = socket;
        const server = socket.connectToServer();
        server.onMessage((message) => {
          const packet = JSON.parse(message.toString());
          if (packet.type === "ROOM_STATUS") latestRoomStatus = packet;
          if (packet.type === "ROOM_STATUS" && packet.status === "READY_TO_START" && holdServerPermission) {
            // Сервер выставляет разрешение одновременно с последней готовностью.
            // Задерживаем его только на ТВ, чтобы проверить промежуточное состояние.
            readyPacket = packet;
            socket.send(JSON.stringify({ ...packet, status: "WAITING" }));
            return;
          }
          socket.send(message);
        });
      });

      const start = tv.locator("[data-tv-start-btn]");
      const count = (n) => expect(tv.getByText(`ИГРОКИ (${n})`, { exact: true })).toBeVisible();
      const frame = async (name, label, enabled = false) => {
        await expect(start).toContainText(label);
        if (enabled) await expect(start).toBeEnabled();
        else await expect(start).toBeDisabled();

        const modes = tv.getByRole("button", { name: /4 ЦЕЛИ|8 КРАЖ|ШПИОНЫ/ });
        await expect(modes).toHaveCount(3);
        const badgeY = await modes.evaluateAll((buttons) => buttons.map((button) => {
          const [title, badge, description] = button.querySelectorAll(":scope > span");
          if (title.getBoundingClientRect().bottom > badge.getBoundingClientRect().top ||
              badge.getBoundingClientRect().bottom > description.getBoundingClientRect().top ||
              description.getBoundingClientRect().right > button.getBoundingClientRect().right ||
              description.scrollWidth > description.clientWidth) return -1;
          return badge.getBoundingClientRect().top;
        }));
        expect(badgeY).toEqual([badgeY[0], badgeY[0], badgeY[0]]);
        expect(badgeY[0]).toBeGreaterThan(0);

        const qr = tv.locator(".neo-dossier-folder svg[width='320'][height='320']");
        await expect(qr).toBeVisible();
        // TvLobbyView ограничивает размер QR по высоте экрана на xl и 2xl.
        const side = viewport.width === 1280 ? Math.min(264, viewport.height * 0.34)
          : Math.min(320, viewport.height * 0.38);
        const box = await qr.boundingBox();
        expect(box.width).toBeCloseTo(side, 1);
        expect(box.height).toBeCloseTo(side, 1);
        const morse = tv.getByRole("img", { name: /^[.-]{7}$/ });
        await expect(morse.locator(":scope > div")).toHaveCount(7);
        expect(await qr.evaluate((code) => {
          const start = document.querySelector("[data-tv-start-btn]");
          const invite = code.closest(".neo-dossier-folder");
          const [modes, players] = invite.nextElementSibling.querySelectorAll(":scope > .neo-panel");
          const screen = invite.parentElement.parentElement;
          const panels = [invite, modes, players].map((panel) => panel.getBoundingClientRect());
          return screen.scrollHeight <= innerHeight && screen.scrollWidth <= innerWidth &&
            panels.every((panel) => panel.left >= 0 && panel.right <= innerWidth &&
              panel.top >= 0 && panel.bottom <= innerHeight) &&
            panels[0].right < panels[1].left && panels[1].bottom <= panels[2].top &&
            panels[2].bottom <= start.getBoundingClientRect().top;
        })).toBe(true);

        if (enabled) {
          await expect(start.locator("kbd")).toHaveText("ENTER");
          const fonts = await start.locator("kbd").evaluate(el => {
            const style = getComputedStyle(el);
            const families = value => value.split(",").map(font => font.trim().replace(/^"|"$/g, ""));
            return {
              actual: families(style.fontFamily),
              expected: families(style.getPropertyValue("--neo-font-tv-key")),
            };
          });
          expect(fonts.expected[0]).toBeTruthy();
          expect(fonts.actual).toEqual(fonts.expected);
          await expect(start).toHaveCSS("font-family", /Oswald/);
          await expect(start).toHaveCSS("background-image", /linear-gradient/);
        }
        await expect(tv.locator("[data-tv-start-btn]").locator("xpath=ancestor::div[contains(@class,'fixed')]").first())
          .toHaveCSS("opacity", "1");
        await tv.screenshot({ path: testInfo.outputPath(`${name}-${resolution}.png`), animations: "disabled" });
      };

      if (viewport.width === 1280) {
        await tv.goto("./");
        await tv.getByText("Нажмите в любом месте").click();
        await tv.getByRole("button", { name: /ТВ РЕЖИМ|TV PARTY/i }).click();
        await tv.getByRole("button", { name: /ЭКРАН ТЕЛЕВИЗОРА/ }).click();
        await expect(tv).toHaveURL(/room=\d{5}/);
        room = new URL(tv.url()).searchParams.get("room");
      } else {
        await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
      }
      await expect(tv.locator('picture img[src*="splash-bg"]')).toHaveCount(0);
      const twoPhones = tv.getByRole("button", { name: "2+ ТЕЛЕФОНА" });
      const passAndPlay = tv.getByRole("button", { name: "ОДИН ТЕЛЕФОН" });
      await expect(twoPhones).toBeFocused();
      await expect(twoPhones).toHaveCSS("outline-style", "solid");
      await count(0);
      await frame("01-empty", waitingForConnection);

      await host.goto(`./?clientType=CONTROLLER&room=${room}`);
      const hostReady = host.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
      await expect(hostReady).toBeVisible();
      await expect(host.getByText("Матч запускается с телевизора")).toBeVisible();
      await expect(host.getByRole("button", { name: "НАЧАТЬ МАТЧ" })).toHaveCount(0);
      await count(1);
      await frame("02-one-player", waitingForConnection);

      await guest.goto(`./?clientType=CONTROLLER&room=${room}`);
      const guestReady = guest.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
      await expect(guestReady).toBeVisible();
      await count(2);
      for (const phone of [host, guest]) {
        await expect(phone.getByText("ИГРОК", { exact: true })).toBeVisible();
        await expect(phone.getByText("ХОСТ КОМНАТЫ")).toHaveCount(0);
        await expect(phone.getByRole("button", { name: "Я — ПРЕСТУПНИК" })).toHaveCount(0);
      }
      await hostReady.click();
      await expect(tv.getByText("Готов", { exact: true })).toBeVisible();
      await expect(tv.getByText("Не готов", { exact: true })).toBeVisible();
      await frame("03-not-all-ready", waitingForReadiness);

      await guestReady.click();
      await expect(tv.getByText("Готов", { exact: true })).toHaveCount(2);
      await frame("04-awaiting-server", waitingForServer);
      holdServerPermission = false;
      tvSocket.send(JSON.stringify(readyPacket));
      await frame("05-ready", "НАЧАТЬ МАТЧ", true);

      await guest.getByRole("button", { name: "ПОКИНУТЬ ЛОББИ" }).click();
      await contexts[2].close();
      await count(1);
      await frame("07-disconnected", waitingForConnection);
      await tv.keyboard.press("ArrowRight");
      await expect(passAndPlay).toBeFocused();
      await expect(passAndPlay).toHaveAttribute("aria-pressed", "false");
      await tv.keyboard.press("Enter");
      await expect(passAndPlay).toHaveAttribute("aria-pressed", "true");
      await frame("06-pass-and-play", "НАЧАТЬ МАТЧ", true);

      const thiefMode = tv.getByRole("button", { name: /ОЦЕПЛЕНИЕ/ });
      await tv.keyboard.press("ArrowDown");
      await expect(tv.getByRole("button", { name: /4 ЦЕЛИ|8 КРАЖ|ШПИОНЫ/ }).and(tv.locator(":focus"))).toHaveCount(1);
      await tv.keyboard.press("ArrowLeft");
      await expect(thiefMode).toBeFocused();
      await expect(thiefMode).toHaveAttribute("aria-pressed", "false");
      await tv.keyboard.press("Enter");
      await expect(thiefMode).toHaveAttribute("aria-pressed", "true");
      await expect.poll(() => latestRoomStatus?.mode).toBe("THIEF_HUNT");
      tvSocket.send(JSON.stringify({
        ...latestRoomStatus,
        readyClients: Object.keys(latestRoomStatus.players).filter((id) => !latestRoomStatus.players[id].isDisconnected),
        players: Object.fromEntries(Object.entries(latestRoomStatus.players).map(([id, player]) => [
          id, player.isDisconnected ? player : { ...player, nickname: longName },
        ])),
      }));
      await expect(tv.getByTitle(longName)).toBeVisible();
      await expect(tv.getByText("HOST", { exact: true })).toHaveCount(0);
      await expect(tv.getByText("Готов", { exact: true })).toBeVisible();
      await frame("08-long-name", "НАЧАТЬ МАТЧ", true);
      await tv.keyboard.press("ArrowDown");
      await expect(start).toBeFocused();
      await tv.keyboard.press("Enter");
      await expect(tv.getByRole("button", { name: /ПАУЗА/ })).toBeVisible({ timeout: 15_000 });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
}

test("TV Party сохраняет приглашение при обрыве и после выхода последнего телефона", async ({ browser, baseURL }, testInfo) => {
  const room = `tv-lobby-${randomUUID().slice(0, 8)}`;
  const options = { baseURL, serviceWorkers: "block" };
  const contexts = await Promise.all([
    browser.newContext({ ...options, viewport: { width: 1280, height: 720 } }),
    browser.newContext({ ...options, ...devices["iPhone SE"] }),
    browser.newContext({ ...options, ...devices["iPhone SE"] }),
  ]);
  try {
    for (const context of contexts) {
      await context.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    }
    const [tv, host, guest] = await Promise.all(contexts.map((context) => context.newPage()));
    const phoneUrl = `./?clientType=CONTROLLER&room=${room}`;
    const count = (n) => expect(tv.getByText(`ИГРОКИ (${n})`, { exact: true })).toBeVisible();
    const leave = (phone) => phone.getByRole("button", { name: "ПОКИНУТЬ ЛОББИ" });
    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    const code = tv.getByRole("img", { name: /^[.-]{7}$/ });
    await expect(code).toBeVisible();
    const morse = await code.getAttribute("aria-label");

    await host.goto(phoneUrl);
    await count(1);
    await guest.goto(phoneUrl);
    await count(2);
    const checkMobile = async (...controls) => {
      for (const viewport of mobileViewports) {
        await guest.setViewportSize(viewport);
        for (const control of controls) {
          await expectInSafeArea(control);
          const box = await control.boundingBox();
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        await expectNoDocumentScroll(guest);
      }
      await guest.setViewportSize({ width: 375, height: 667 });
    };
    await setMobileSafeArea(guest);
    await checkMobile(leave(guest), guest.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" }));
    await host.goto("about:blank");
    await count(1);
    await expect(guest.getByText("Ожидание подключения...")).toBeVisible();
    await guest.screenshot({ path: testInfo.outputPath("tv-phone-waiting.png") });
    await expect(code).toHaveAttribute("aria-label", morse);

    await host.goto(phoneUrl);
    await expect(host.getByText("ИГРОК", { exact: true })).toBeVisible();
    await count(2);
    await leave(guest).click();
    await count(1);
    await leave(host).click();
    await count(0);
    await expect(code).toHaveAttribute("aria-label", morse);

    const morseTab = guest.getByRole("button", { name: "МОРЗЕ", exact: true });
    await checkMobile(morseTab);
    await morseTab.tap();
    await expect(morseTab).toHaveAttribute("aria-pressed", "true");
    const key = guest.getByRole("button", { name: "Ключ телеграфа" });
    const connect = guest.getByRole("button", { name: "ПОДКЛЮЧИТЬСЯ", exact: true });
    await checkMobile(key, connect, guest.getByRole("button", { name: "В МЕНЮ", exact: true }));
    await expect(connect).toBeDisabled();
    for (const symbol of morse) {
      await key.click({ delay: symbol === "-" ? 350 : 0 });
    }
    await expect(connect).toBeEnabled();
    await checkMobile(key, connect, guest.getByRole("button", { name: "Удалить", exact: true }));
    await guest.screenshot({ path: testInfo.outputPath("tv-morse-complete.png") });
    await connect.tap();
    await expect(leave(guest)).toBeVisible();
    await count(1);
    await expect(code).toHaveAttribute("aria-label", morse);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("TV Party принимает команду реванша только от ТВ", async ({ browser, baseURL }) => {
  const room = `tv-rematch-${randomUUID().slice(0, 8)}`;
  const contexts = await Promise.all([
    browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1280, height: 720 } }),
    ...[1, 2].map(() => browser.newContext({ baseURL, serviceWorkers: "block", ...devices["iPhone SE"] })),
  ]);
  try {
    for (const context of contexts) {
      await context.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    }
    const [tv, ...phones] = await Promise.all(contexts.map((context) => context.newPage()));
    const observed = phones.map((phone) => {
      const packets = [];
      phone.on("websocket", (socket) => {
        if (new URL(socket.url()).pathname !== `/parties/main/${room}`) return;
        socket.on("framereceived", ({ payload }) => {
          if (typeof payload === "string") packets.push(JSON.parse(payload));
        });
      });
      return packets;
    });
    const send = (page, packet) => page.evaluate(async (message) => {
      const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
      partyService.socket.send(JSON.stringify(message));
    }, packet);
    const matchIds = (packets) => packets.filter(({ type }) => type === "MATCH_RECOVERY").map(({ matchId }) => matchId);

    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    await expect(tv.getByRole("img", { name: /^[.-]{7}$/ })).toBeVisible();
    for (const phone of phones) await phone.goto(`./?clientType=CONTROLLER&room=${room}`);
    await expect(tv.getByText("ИГРОКИ (2)", { exact: true })).toBeVisible();
    await send(tv, { type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } });
    for (const phone of phones) await phone.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" }).click();
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();
    await expect.poll(() => observed.map((packets) => matchIds(packets).length)).toEqual([1, 1]);
    const [matchId] = matchIds(observed[0]);

    for (const [index, phone] of phones.entries()) {
      await send(phone, { type: "TV_CONFIRM_RESTART", payload: { requestedBy: "HOST", roleAction: "SWAP" } });
      await expect.poll(() => observed[index].findLast(({ type }) => type === "ACTION_REJECTED")?.reason)
        .toBe("NOT_HOST");
    }
    expect(observed.map(matchIds)).toEqual([[matchId], [matchId]]);

    // Завершаем партию LINE_UP (TV_CONFIRM_RESTART допускается только из FINISHED)
    const snapOf = (packets) => packets.findLast(({ type }) => type === "STATE_SNAPSHOT" || type === "STATE_UPDATE");
    const activeIndex = observed.findIndex((packets) => snapOf(packets)?.role === snapOf(packets)?.state?.currentTurn);
    const otherIndex = activeIndex === 0 ? 1 : 0;
    const otherState = snapOf(observed[otherIndex]).state;
    const targetId = otherState.killerSecretId || otherState.detectiveSecretId;
    await send(phones[activeIndex], { type: "DUEL_ACCUSE", payload: { targetId } });
    await expect.poll(() => snapOf(observed[0])?.status).toBe("FINISHED");

    await send(tv, { type: "TV_CONFIRM_RESTART" });
    await expect.poll(() => observed.map((packets) => matchIds(packets).length)).toEqual([2, 2]);
    const [, rematchId] = matchIds(observed[0]);
    expect(rematchId).not.toBe(matchId);
    expect(matchIds(observed[1])).toEqual([matchId, rematchId]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("TV Party автоматически возвращает телефон и ТВ и сообщает об окончательной потере ТВ", async ({ browser, baseURL }) => {
  test.setTimeout(110_000);
  const room = `tv-reconnect-${randomUUID().slice(0, 8)}`;
  const options = { baseURL, serviceWorkers: "block" };
  const contexts = await Promise.all([
    browser.newContext({ ...options, viewport: { width: 1280, height: 720 } }),
    ...[1, 2].map(() => browser.newContext({ ...options, ...devices["iPhone SE"] })),
  ]);
  try {
    for (const context of contexts) {
      await context.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    }
    const [tv, first, second] = await Promise.all(contexts.map((context) => context.newPage()));
    const fault = async (page) => {
      let link;
      let blocked = false;
      await page.routeWebSocket((url) => url.pathname === `/parties/main/${room}`, (client) => {
        if (blocked) {
          client.close({ code: 1013 });
          return;
        }
        link = { client, server: client.connectToServer() };
      });
      return {
        drop() {
          blocked = true;
          link.server.close();
          link.client.close();
        },
        restore() { blocked = false; },
      };
    };
    const tvNetwork = await fault(tv);
    const phoneNetwork = await fault(first);
    const packets = [];
    second.on("websocket", (socket) => {
      if (new URL(socket.url()).pathname !== `/parties/main/${room}`) return;
      socket.on("framereceived", ({ payload }) => {
        if (typeof payload === "string") packets.push(JSON.parse(payload));
      });
    });
    const roomStatus = () => packets.findLast(({ type }) => type === "ROOM_STATUS");
    const ready = (page) => page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
    const count = (n) => expect(tv.getByText(`ИГРОКИ (${n})`, { exact: true })).toBeVisible();

    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    const morse = tv.getByRole("img", { name: /^[.-]{7}$/ });
    await expect(morse).toBeVisible();
    const invitation = await morse.getAttribute("aria-label");
    await first.goto(`./?clientType=CONTROLLER&room=${room}`);
    await count(1);
    await second.goto(`./?clientType=CONTROLLER&room=${room}`);
    await count(2);
    await ready(first).click();
    await ready(second).click();
    await expect.poll(() => roomStatus()?.status).toBe("READY_TO_START");
    const [firstId, secondId] = Object.keys(roomStatus().players);

    phoneNetwork.drop();
    await expect(first.getByText(/ПОТЕРЯ СВЯЗИ С СЕРВЕРОМ/)).toBeVisible();
    await count(1);
    await expect.poll(() => roomStatus()?.players[firstId]?.isDisconnected).toBe(true);
    phoneNetwork.restore();
    await count(2);
    await expect(ready(first)).toBeVisible();
    await expect.poll(() => roomStatus()?.readyClients).toEqual([secondId]);
    expect(Object.keys(roomStatus().players)).toEqual([firstId, secondId]);
    expect(roomStatus().players[firstId].isHost).toBe(false);
    await ready(first).click();
    const start = tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" });
    await expect(start).toBeEnabled();
    await start.focus();

    tvNetwork.drop();
    await expect(tv.getByText(/ПОТЕРЯ СВЯЗИ С СЕРВЕРОМ/)).toBeVisible();
    for (const phone of [first, second]) await expect(phone.getByText("ТВ восстанавливает связь…")).toBeVisible();
    tvNetwork.restore();
    await expect(morse).toHaveAttribute("aria-label", invitation);
    await expect(start).toBeEnabled();
    await expect(start).toBeFocused();
    await expect(first.getByText("Матч запускается с телевизора")).toBeVisible();

    tvNetwork.drop();
    await expect(tv.getByText(/^Нет связи с сетью\. Попробуйте переподключиться/)).toBeVisible({ timeout: 15_000 });
    await expect(tv.getByText(/Попытка \d из/)).toHaveCount(0);
    for (const phone of [first, second]) {
      await expect(phone.getByText(/ТВ-хост отключился. Подключитесь по новому приглашению/))
        .toBeVisible({ timeout: 65_000 });
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
