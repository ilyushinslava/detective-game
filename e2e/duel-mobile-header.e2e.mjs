import { devices, expect, test } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  defaultBrowserType: "chromium",
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
  serviceWorkers: "block",
});

const sizes = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

for (const viewport of sizes) {
  const size = `${viewport.width}x${viewport.height}`;
  test.describe(size, () => {
    test.use({ viewport, screen: viewport });

    test("Шапка дуэли видна после раскрытия ролей и свайпов", async ({ page }) => {
      await page.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
      await page.goto("./");
      await page.getByText("Коснитесь, чтобы войти").click();
      const closeInstall = page.getByRole("button", { name: "Закрыть", exact: true });
      if (await closeInstall.isVisible()) await closeInstall.click();
      await page.getByRole("button", { name: "Игра на одном экране" }).click();
      await page.getByRole("button", { name: /очная ставка/i }).click();
      await page.getByRole("button", { name: /начать игру/i }).click();
      await page.getByRole("button", { name: "Посмотреть тайную роль" }).click();
      await page.getByRole("button", { name: "Скрыть и передать сопернику" }).click();
      await page.getByRole("button", { name: "Посмотреть тайную роль" }).click();

      const start = page.getByRole("button", { name: "Начать партию" });
      const shell = page.locator("#root > div:first-child");
      // Chrome can programmatically scroll an overflow-hidden shell while roles are shown.
      await shell.evaluate((element) => element.scrollTo(0, element.scrollHeight));
      await start.click();
      const menu = page.getByRole("button", { name: "Меню", exact: true });
      await menu.waitFor();
      const header = page.locator("header").filter({ has: menu });
      const matchTimer = header.getByText(/^\d{2}:\d{2}$/);
      const turnTimer = header.getByText(/^\d+s$/);
      const cells = page.locator("[data-board-cell]");
      const dock = page.locator("footer").filter({ has: page.getByRole("button", { name: "Задать вопрос" }) });

      async function checkLayout() {
        await expect(header).toBeInViewport({ ratio: 1 });
        await expect(menu).toBeInViewport({ ratio: 1 });
        await expect(matchTimer).toBeInViewport({ ratio: 1 });
        await expect(turnTimer).toBeInViewport({ ratio: 1 });
        await expect(cells).toHaveCount(25);
        const [headerRect, dockRect] = await Promise.all([header.boundingBox(), dock.boundingBox()]);
        const board = await cells.evaluateAll((nodes) => {
          const bounds = nodes.map((node) => node.getBoundingClientRect());
          return {
            top: Math.min(...bounds.map((r) => r.top)),
            bottom: Math.max(...bounds.map((r) => r.bottom)),
            left: Math.min(...bounds.map((r) => r.left)),
            right: Math.max(...bounds.map((r) => r.right)),
            columns: new Set(bounds.map((r) => r.left)).size,
            rows: new Set(bounds.map((r) => r.top)).size,
          };
        });
        expect(board.top).toBeGreaterThanOrEqual(headerRect.y + headerRect.height);
        expect(board.bottom).toBeLessThanOrEqual(dockRect.y);
        expect(board.left).toBeGreaterThanOrEqual(0);
        expect(board.right).toBeLessThanOrEqual(viewport.width);
        expect(board.columns).toBe(5);
        expect(board.rows).toBe(5);
        expect(await shell.evaluate((element) => ({
          width: element.scrollWidth,
          top: element.scrollTop,
          documentWidth: document.documentElement.scrollWidth,
        }))).toEqual({ width: viewport.width, top: 0, documentWidth: viewport.width });
      }

      await checkLayout();
      const cdp = await page.context().newCDPSession(page);
      for (const [from, to] of [[0.68, 0.42], [0.35, 0.61]]) {
        const x = viewport.width / 2;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: viewport.height * from }] });
        for (let step = 1; step <= 8; step++) {
          const y = viewport.height * (from + (to - from) * step / 8);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await checkLayout();
      }
      if (process.env.DUEL_HEADER_CAPTURE) {
        await cells.locator("img").evaluateAll((images) =>
          Promise.allSettled(images.map((image) => image.decode())));
        await page.screenshot({ path: `screenshots/duel-header/${process.env.DUEL_HEADER_CAPTURE}-${size}.png` });
      }
      await menu.click();
      await expect(page.getByRole("button", { name: "Продолжить" })).toBeVisible();
    });
  });
}
