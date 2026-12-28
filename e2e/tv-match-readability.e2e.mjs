import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 }, serviceWorkers: "block", reducedMotion: "reduce" });

test("Пояснения действий ТВ помещаются в панель, пауза доступна с клавиатуры", async ({ page: tv, browser, baseURL }, testInfo) => {
  const room = `tv-readable-${randomUUID().slice(0, 8)}`;
  const controller = await browser.newContext({ ...devices["iPhone SE"], baseURL, serviceWorkers: "block" });
  const localOnly = (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort();
  await Promise.all([tv.route("**/*", localOnly), controller.route("**/*", localOnly)]);
  try {
    const phone = await controller.newPage();
    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    await phone.goto(`./?clientType=CONTROLLER&room=${room}`);
    await tv.getByRole("button", { name: "ОДИН ТЕЛЕФОН" }).click();
    await tv.getByRole("button", { name: /4 ЦЕЛИ/ }).click();
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();
    const pause = tv.getByRole("button", { name: /ПАУЗА/ });
    const descriptions = tv.locator("[data-tv-action-description]");
    await expect(descriptions).toHaveCount(4);
    await expect(pause).toBeFocused();
    await expect(pause).toHaveCSS("border-top-color", "rgb(255, 255, 255)");

    const expectLayout = async () => {
      await expect.poll(() => descriptions.evaluateAll((elements) => {
        const row = (description) => description.parentElement.parentElement.parentElement;
        const list = row(elements[0]).parentElement;
        const panel = list.closest(".neo-dossier-folder");
        const evidence = document.querySelector("[data-testid='tv-evidence-envelope']");
        const listRect = list.getBoundingClientRect();
        const errors = [];
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight ||
            list.scrollWidth > list.clientWidth || list.scrollHeight > list.clientHeight) {
          errors.push(`Прокрутка: экран ${innerWidth}×${innerHeight}, документ ${document.documentElement.scrollWidth}×${document.documentElement.scrollHeight}, список ${list.clientWidth}×${list.clientHeight}/${list.scrollWidth}×${list.scrollHeight} px`);
        }
        if (panel.getBoundingClientRect().bottom > evidence.getBoundingClientRect().top) {
          errors.push("Панель действий пересекает конверт улики");
        }
        let previousRow;
        for (const element of elements) {
          const description = element.getBoundingClientRect();
          const rowRect = row(element).getBoundingClientRect();
          const title = element.previousElementSibling.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(element);
          if (title.bottom > description.top || (previousRow && previousRow.bottom > rowRect.top) ||
              rowRect.top < listRect.top || rowRect.bottom > listRect.bottom || rowRect.right > innerWidth ||
              Array.from(range.getClientRects()).some((line) => line.left < description.left ||
                line.right > description.right + 1 || line.top < rowRect.top || line.bottom > rowRect.bottom)) {
            errors.push(element.textContent);
          }
          previousRow = rowRect;
        }
        return errors;
      })).toEqual([]);
    };
    // На 2xl пояснения используют text-lg (1.125rem), базовый кегль ТВ растёт с разрешением.
    for (const [width, height, fontSize] of [[1280, 720, 16], [1920, 1080, 18 * 1.125], [3840, 2160, 26 * 1.125]]) {
      await tv.setViewportSize({ width, height });
      await expect(descriptions.first()).toHaveCSS("font-size", `${fontSize}px`);
      await expectLayout();
      if (width < 3840) await tv.screenshot({ path: testInfo.outputPath(`tv-match-${width}x${height}.png`) });
    }
    await tv.setViewportSize({ width: 1280, height: 720 });
    await tv.keyboard.press("Escape");
    const resume = tv.getByRole("button", { name: "ПРОДОЛЖИТЬ", exact: true });
    await expect(resume).toBeVisible();
    await tv.keyboard.press("Escape");
    await expect(resume).toHaveCount(0);
    await expect(descriptions.first()).toBeVisible();
    await phone.getByRole("button", { name: "Маневр", exact: true }).click();
    const rowTrack0 = phone.getByTestId("shift-track-0");
    await expect(rowTrack0).toBeVisible();
    const rowBox = await rowTrack0.boundingBox();
    expect(rowBox).not.toBeNull();
    await phone.mouse.move(rowBox.x + rowBox.width / 2, rowBox.y + rowBox.height / 2);
    await phone.mouse.down();
    await expect(tv.getByText("ВЫБРАННАЯ ЛИНИЯ", { exact: true })).toBeVisible();
    await tv.screenshot({ path: testInfo.outputPath("tv-match-selected-line-1280x720.png") });
    await expectLayout();
    await phone.mouse.up();
  } finally {
    await controller.close();
  }
});
