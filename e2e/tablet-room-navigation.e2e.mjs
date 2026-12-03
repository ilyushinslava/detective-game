import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
  const size = `${viewport.width}x${viewport.height}`;
  test.describe(size, () => {
    test.use({ viewport, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });

    test("Из главного меню доступны открытые и приватные столы", async ({ page }) => {
      await page.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
      await page.goto("./");
      const splashText = viewport.width < 1024 ? "Коснитесь, чтобы войти" : "Нажмите в любом месте";
      const splash = page.getByText(splashText, { exact: true });
      await splash.tap();
      await expect(splash).toHaveCount(0);

      const tables = viewport.width < 1024
        ? page.getByRole("navigation").getByRole("button", { name: "Сеть" })
        : page.getByRole("button", { name: "Открыть сетевые столы" });
      await expect(tables).toBeInViewport({ ratio: 1 });
      await tables.tap();
      const openRooms = page.getByRole("button", { name: /Открытые игры/ });
      const privateRooms = page.getByRole("button", { name: /Приватные игры/ });
      await expect(openRooms).toBeInViewport({ ratio: 1 });
      await expect(privateRooms).toBeInViewport({ ratio: 1 });
      await privateRooms.tap();
      await expect(page.getByText("Приватных комнат не найдено")).toBeVisible();
      await openRooms.tap();
      await expect(page.getByText("Открытых комнат не найдено")).toBeVisible();
    });
  });
}
