import { expect, test } from "@playwright/test";

const lessons = [
  /Поле 5×5 и Манёвр/i,
  /Улики и штамп АЛИБИ/i,
  /Почерк убийцы/i,
  /Оцепление и Директива «Ноль»/i,
];

for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  const size = `${viewport.width}x${viewport.height}`;
  test.describe(size, () => {
    test.use({ viewport, serviceWorkers: "block", reducedMotion: "reduce" });

    test("Академия доступна с клавиатуры", async ({ page }, testInfo) => {
      await page.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
      await page.goto("./");
      const splash = page.getByText("Нажмите в любом месте");
      await splash.click();
      await expect(splash).toHaveCount(0);

      const opener = page.getByTestId("open-tutorial-btn").filter({ visible: true });
      const academy = page.getByRole("dialog", { name: "Академия детективов" });
      const close = academy.getByRole("button", { name: "В главное меню", exact: true }).first();
      const footer = academy.getByTestId("tutorial-main-action-btn");
      const cards = lessons.map((name) => academy.getByRole("button", { name }));
      await expect(opener).toBeVisible();
      await opener.press("Enter");
      await expect(close).toBeFocused();
      await expect(academy.locator(":scope > div > div")).toBeInViewport({ ratio: 1 });

      await page.keyboard.press("Shift+Tab");
      await expect(footer).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      for (const card of cards) {
        await page.keyboard.press("Tab");
        await expect(card).toBeFocused();
        await expect(card).toHaveCSS("outline-style", "solid");
        await expect(card).toBeInViewport({ ratio: 1 });
      }
      await page.screenshot({ path: testInfo.outputPath(`academy-focus-${size}.png`) });
      await page.keyboard.press("Escape");
      await expect(opener).toBeFocused();
      await page.keyboard.press("Enter");

      for (const [index, title] of lessons.entries()) {
        for (const key of ["Enter", "Space"]) {
          await expect(close).toBeFocused();
          for (let tab = 0; tab <= index; tab++) await page.keyboard.press("Tab");
          await expect(cards[index]).toBeFocused();
          await page.keyboard.press(key);
          await expect(footer).toHaveCount(0);
          await expect(academy.getByText(title)).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(academy).toHaveCount(0);
          await expect(opener).toBeFocused();
          await page.keyboard.press("Enter");
        }
      }
      await expect(close).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(opener).toBeFocused();
    });
  });
}
