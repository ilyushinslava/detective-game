import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

const waitingForConnection = "ОЖИДАНИЕ ПОДКЛЮЧЕНИЯ ИГРОКОВ";
const waitingForReadiness = "ОЖИДАНИЕ ГОТОВНОСТИ ИГРОКОВ";
const waitingForServer = "ОЖИДАНИЕ РАЗРЕШЕНИЯ СЕРВЕРА";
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
    let holdServerPermission = true;
    let tvSocket;
    try {
      await tv.routeWebSocket((url) => url.pathname === `/party/${room}` || /^\/party\/\d{5}$/.test(url.pathname), (socket) => {
        tvSocket = socket;
        const server = socket.connectToServer();
        server.onMessage((message) => {
          const packet = JSON.parse(message.toString());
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
      const count = (n) => expect(tv.getByText(`ИГРОКИ В СЕТИ (${n})`, { exact: true })).toBeVisible();
      const frame = async (name, label, enabled = false) => {
        await expect(start).toContainText(label);
        if (enabled) await expect(start).toBeEnabled();
        else await expect(start).toBeDisabled();

        const modes = tv.getByRole("button", { name: /4 ЦЕЛИ|8 КРАЖ|ШПИОНЫ/ });
        await expect(modes).toHaveCount(3);
        const badgeY = await modes.evaluateAll((buttons) => buttons.map((button) => {
          const [title, badge, description] = button.children;
          if (title.getBoundingClientRect().bottom > badge.getBoundingClientRect().top ||
              badge.getBoundingClientRect().bottom > description.getBoundingClientRect().top ||
              description.getBoundingClientRect().right > button.getBoundingClientRect().right ||
              description.scrollWidth > description.clientWidth) return -1;
          return badge.getBoundingClientRect().top;
        }));
        expect(badgeY).toEqual([badgeY[0], badgeY[0], badgeY[0]]);
        expect(badgeY[0]).toBeGreaterThan(0);

        const qr = tv.locator("svg[width='270'][height='270']");
        await expect(qr).toBeVisible();
        expect(await qr.boundingBox()).toMatchObject({ width: 270, height: 270 });
        const morse = tv.getByRole("img", { name: /^[.-]{7}$/ });
        await expect(morse.locator(":scope > div")).toHaveCount(7);
        expect(await tv.evaluate(() => {
          const start = document.querySelector("[data-tv-start-btn]");
          const screen = start.closest(".w-screen");
          const panels = [...screen.querySelectorAll(".neo-card")].map((panel) => panel.getBoundingClientRect());
          return screen.scrollHeight <= innerHeight && screen.scrollWidth <= innerWidth &&
            panels.every((panel) => panel.left >= 0 && panel.right <= innerWidth &&
              panel.top >= 0 && panel.bottom <= innerHeight) &&
            panels[0].right < panels[1].left && panels[1].bottom <= panels[2].top &&
            panels[2].bottom <= start.getBoundingClientRect().top;
        })).toBe(true);

        if (enabled) {
          await expect(start.locator("kbd")).toHaveText("ENTER");
          await expect(start.locator("kbd")).toHaveCSS("font-family", /JetBrains Mono/);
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
      const passAndPlay = tv.getByRole("button", { name: "PASS & PLAY" });
      await expect(twoPhones).toBeFocused();
      await expect(twoPhones).toHaveCSS("outline-style", "solid");
      await count(0);
      await frame("01-empty", waitingForConnection);

      await host.goto(`./?clientType=CONTROLLER&room=${room}`);
      const hostReady = host.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
      await expect(hostReady).toBeVisible();
      await count(1);
      await frame("02-one-player", waitingForConnection);

      await guest.goto(`./?clientType=CONTROLLER&room=${room}`);
      const guestReady = guest.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
      await expect(guestReady).toBeVisible();
      await count(2);
      await host.getByRole("button", { name: "Я — ПРЕСТУПНИК" }).click();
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

      await contexts[2].close();
      await count(1);
      await frame("07-disconnected", waitingForConnection);
      await tv.keyboard.press("ArrowRight");
      await expect(passAndPlay).toBeFocused();
      await expect(passAndPlay).toHaveAttribute("aria-pressed", "false");
      await tv.keyboard.press("Enter");
      await expect(passAndPlay).toHaveAttribute("aria-pressed", "true");
      await frame("06-pass-and-play", "НАЧАТЬ МАТЧ", true);

      const hostId = Object.keys(readyPacket.players).find((id) => readyPacket.players[id].isHost);
      tvSocket.send(JSON.stringify({
        ...readyPacket,
        status: "WAITING",
        players: { [hostId]: { ...readyPacket.players[hostId], nickname: longName } },
        readyClients: [hostId],
      }));
      const thiefMode = tv.getByRole("button", { name: /ОЦЕПЛЕНИЕ/ });
      await tv.keyboard.press("ArrowDown");
      await expect(tv.getByRole("button", { name: /4 ЦЕЛИ|8 КРАЖ|ШПИОНЫ/ }).and(tv.locator(":focus"))).toHaveCount(1);
      await tv.keyboard.press("ArrowLeft");
      await expect(thiefMode).toBeFocused();
      await expect(thiefMode).toHaveAttribute("aria-pressed", "false");
      await tv.keyboard.press("Enter");
      await expect(thiefMode).toHaveAttribute("aria-pressed", "true");
      await expect(tv.getByTitle(longName)).toBeVisible();
      await expect(tv.getByText("HOST", { exact: true })).toBeVisible();
      await expect(tv.getByText("Готов", { exact: true })).toBeVisible();
      await frame("08-long-name", "НАЧАТЬ МАТЧ", true);
      await tv.keyboard.press("ArrowDown");
      await expect(start).toBeFocused();
      await tv.keyboard.press("Enter");
      await expect(tv.getByRole("button", { name: /МЕНЮ ПАУЗЫ/ })).toBeVisible({ timeout: 15_000 });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
}
