import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1920, height: 1080 }, serviceWorkers: "block" });

test("ТВ 1920×1080 и смартфон 390×844: стрелки предпросмотра сдвига по краям линии и чистая геометрия", async ({ page: tv, browser, baseURL }, testInfo) => {
  const room = `tv-drama-${randomUUID().slice(0, 8)}`;
  const controller = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    baseURL,
    serviceWorkers: "block",
  });
  const localOnly = (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort();
  await Promise.all([tv.route("**/*", localOnly), controller.route("**/*", localOnly)]);

  try {
    const phone = await controller.newPage();
    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    await phone.goto(`./?clientType=CONTROLLER&room=${room}`);

    await tv.getByRole("button", { name: "PASS & PLAY" }).click();
    await tv.getByRole("button", { name: /4 ЦЕЛИ/ }).click();
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();

    await expect(tv.getByRole("button", { name: /МЕНЮ ПАУЗЫ/ })).toBeVisible();
    await expect(phone.getByRole("button", { name: "Маневр", exact: true })).toBeVisible();

    // 1. Выбор ряда #1 на смартфоне -> на ТВ подсвечена линия и видны левая/правая стрелки по краям
    await phone.getByRole("button", { name: "Маневр", exact: true }).click();
    await phone.getByRole("button", { name: /РЯД #1/ }).click();

    await expect(tv.getByText("ВЫБРАННАЯ ЛИНИЯ", { exact: true })).toBeVisible();
    await expect(tv.getByTestId("tv-shift-preview-arrows")).toBeVisible();
    await expect(tv.getByTestId("tv-shift-preview-arrow-left")).toBeVisible();
    await expect(tv.getByTestId("tv-shift-preview-arrow-right")).toBeVisible();
    await expect(tv.getByTestId("tv-shift-preview-arrow-up")).toHaveCount(0);
    await expect(tv.getByTestId("tv-shift-preview-arrow-down")).toHaveCount(0);

    await tv.screenshot({ path: testInfo.outputPath("tv-shift-preview-row-1920x1080.png") });
    await phone.screenshot({ path: testInfo.outputPath("phone-shift-wizard-390x844.png") });

    // Проверка отсутствия прокрутки на ТВ (1920×1080) и горизонтального переполнения на смартфоне (390×844)
    const tvScroll = await tv.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
      sh: document.documentElement.scrollHeight,
      ih: window.innerHeight,
    }));
    expect(tvScroll.sw).toBeLessThanOrEqual(tvScroll.iw);
    expect(tvScroll.sh).toBeLessThanOrEqual(tvScroll.ih);

    const phoneScroll = await phone.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
    }));
    expect(phoneScroll.sw).toBeLessThanOrEqual(phoneScroll.iw);

    // 2. Переключаемся на вертикаль (столбец #2) -> на ТВ видны верхняя и нижняя стрелки
    await phone.getByRole("button", { name: /К выбору линии/i }).click();
    await phone.getByRole("button", { name: /Вертикаль/i }).click();
    await phone.getByRole("button", { name: /СТОЛБЕЦ #2/ }).click();

    await expect(tv.getByTestId("tv-shift-preview-arrow-up")).toBeVisible();
    await expect(tv.getByTestId("tv-shift-preview-arrow-down")).toBeVisible();
    await expect(tv.getByTestId("tv-shift-preview-arrow-left")).toHaveCount(0);
    await expect(tv.getByTestId("tv-shift-preview-arrow-right")).toHaveCount(0);

    await tv.screenshot({ path: testInfo.outputPath("tv-shift-preview-col-1920x1080.png") });

    // 3. Выполняем сдвиг вниз -> стрелки предпросмотра снимаются
    await phone.getByRole("button", { name: /ВНИЗ/i }).click();
    await expect(tv.getByTestId("tv-shift-preview-arrows")).toHaveCount(0);
  } finally {
    await controller.close();
  }
});
