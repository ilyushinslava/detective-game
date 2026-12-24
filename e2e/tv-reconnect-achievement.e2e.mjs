import { randomInt } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 }, serviceWorkers: "block" });

test("Достижение из результата не перекрывает восстановление связи в реванше", async ({ page: tv, browser, baseURL }, testInfo) => {
  const room = String(randomInt(10000, 99999));
  const controller = await browser.newContext({ ...devices["iPhone SE"], baseURL, serviceWorkers: "block" });
  const localOnly = (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort();
  await Promise.all([tv.route("**/*", localOnly), controller.route("**/*", localOnly)]);
  try {
    let update;
    let tvSocket;
    await tv.routeWebSocket((url) => url.pathname === `/parties/main/${room}`, (socket) => {
      tvSocket = socket;
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        try {
          const packet = JSON.parse(message.toString());
          if (packet.type === "TV_CONFIRM_RESTART" && update) {
            socket.send(JSON.stringify({ ...update, status: "PLAYING" }));
            return;
          }
        } catch {}
        server.send(message);
      });
      server.onMessage((message) => {
        const packet = JSON.parse(message.toString());
        if (packet.type === "STATE_UPDATE" && packet.status === "PLAYING") update = packet;
        socket.send(message);
      });
    });
    const phone = await controller.newPage();
    const phoneUrl = `./?clientType=CONTROLLER&room=${room}`;
    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    await phone.goto(phoneUrl);
    await tv.getByRole("button", { name: "ОДИН ТЕЛЕФОН" }).click();
    await tv.getByRole("button", { name: /ОЦЕПЛЕНИЕ/ }).click();
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();
    await expect.poll(() => update?.status).toBe("PLAYING");
    // Завершаем партию на общем экране TV_DISPLAY: он не начисляет личные достижения
    // и не показывает тост поверх реванша и баннера восстановления связи.
    const state = { ...update.state, winner: "KILLER" };
    tvSocket.send(JSON.stringify({ ...update, status: "FINISHED", state, gameState: state }));
    const toast = tv.getByText("Ночной налёт", { exact: true });
    await expect(tv.getByRole("button", { name: /РЕВАНШ/ })).toBeVisible();
    await expect(toast).toBeHidden();
    await tv.getByRole("button", { name: /РЕВАНШ/ }).click();
    await expect(tv.getByRole("button", { name: /ПАУЗА/ })).toBeVisible();
    await expect(toast).toBeHidden();

    const banner = tv.getByTestId("tv-player-disconnected-banner");
    for (let attempt = 0; attempt < 2; attempt++) {
      await phone.goto("about:blank");
      await expect(banner.getByRole("heading")).toBeInViewport({ ratio: 1 });
      await expect(toast).toBeHidden();
      if (attempt === 0) await tv.screenshot({ path: testInfo.outputPath("tv-reconnect-1280x720.png") });
      await phone.goto(phoneUrl);
      await expect(banner).toHaveCount(0);
      await expect(toast).toBeHidden();
    }
  } finally {
    await controller.close();
  }
});
