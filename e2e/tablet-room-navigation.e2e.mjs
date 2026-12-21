import { expect, test } from "@playwright/test";
import { expectNoDocumentScroll } from "./fixtures/viewport.mjs";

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
      await expectNoDocumentScroll(page);
      await tables.tap();
      const openRooms = page.getByRole("button", { name: /Открытые/ });
      const privateRooms = page.getByRole("button", { name: /Приватные/ });
      await expect(openRooms).toBeInViewport({ ratio: 1 });
      await expect(privateRooms).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: /Создать партию/ })).toBeInViewport({ ratio: 1 });
      await expectNoDocumentScroll(page);
      await privateRooms.tap();
      await expect(page.getByText("Нет приватных столов", { exact: true })).toBeVisible();
      await openRooms.tap();
      await expect(page.getByText("Нет активных столов", { exact: true })).toBeVisible();

      const friends = page.getByRole("button", { name: "Друзья", exact: true });
      const demo = page.getByTitle("Переключить тестовые столы");
      for (const enabled of [false, true]) {
        await expect(demo).toHaveText(enabled ? "Демо: 12" : "Демо");
        await expect(demo).toBeInViewport({ ratio: 1 });
        const demoBox = await demo.boundingBox();
        const friendsBox = await friends.boundingBox();
        const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width
          && a.y < b.y + b.height && b.y < a.y + a.height;
        for (const other of [friendsBox, await openRooms.boundingBox(), await privateRooms.boundingBox()]) {
          expect(overlaps(demoBox, other)).toBe(false);
        }
        await expectNoDocumentScroll(page);
        await demo.tap();
      }
    });
  });
}

for (const viewport of [{ width: 768, height: 1024 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`Фокус и Escape в форме создания комнаты, ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    await page.goto("./", { waitUntil: "domcontentloaded" });
    await page.getByText(viewport.width < 1024 ? "Коснитесь, чтобы войти" : "Нажмите в любом месте", { exact: true }).click();
    const tables = viewport.width < 1024
      ? page.getByRole("navigation").getByRole("button", { name: "Сеть" })
      : page.getByRole("button", { name: "Открыть сетевые столы" });
    await tables.click();
    const opener = page.getByRole("button", { name: /Создать партию/ });
    await opener.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Протокол: Новая операция" });
    const close = dialog.getByRole("button", { name: "Закрыть" });
    const confirm = dialog.getByRole("button", { name: "Создать", exact: true });
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    for (const control of [dialog.getByRole("combobox"), dialog.getByRole("checkbox"), dialog.getByRole("button", { name: "Отмена" }), confirm]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
      await expect(control).toBeInViewport({ ratio: 1 });
    }

    await page.getByRole("button", { name: /Создать партию/, includeHidden: true }).evaluate((button) => button.focus());
    await expect(confirm).toBeFocused();
    const backgroundKey = await page.evaluateHandle(() => {
      const received = { value: false };
      window.addEventListener("keydown", () => { received.value = true; }, { once: true });
      return received;
    });
    await page.keyboard.press("Backquote");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(await backgroundKey.jsonValue()).toEqual({ value: false });
    await expectNoDocumentScroll(page);
    const friends = page.getByRole("button", { name: "Друзья", exact: true });
    await friends.press("Enter");
    await expect(friends).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Столы", exact: true }).press("Space");
    await opener.focus();
    await expect(opener).toBeFocused();
    await page.keyboard.press("Space");
    await expect(close).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.press("Enter");
    await confirm.press("Enter");
    await expect(page.getByText(/открытый стол.*вход без пароля/i)).toBeVisible();
    await expectNoDocumentScroll(page);
  });
}
