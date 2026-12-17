import { expect, test } from "@playwright/test";
import { assertNoStuckLoaders, attachRedFlagGuards, enterLobby, routeLocalOnly } from "./_helpers.mjs";

test.use({ reducedMotion: "reduce" });

test("3. Линейность Академии: все 16 шагов до конца, один индикатор прогресса и z-index (z-50 < z-toast)", async ({
  page,
}) => {
  const errors = [];
  await routeLocalOnly(page);
  attachRedFlagGuards(page, errors, "academy");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, "lobby");

  const open = page.getByTestId("open-tutorial-btn").filter({ visible: true });
  await expect(open).toBeVisible();
  await open.click();

  const academy = page.getByRole("dialog", { name: "Академия детективов" });
  await expect(academy).toBeVisible();

  // Проверка z-index: TutorialScreen/TutorialMenuView на z-50 (не z-curtain, ниже z-toast = 80)
  const zIndexInfo = await academy.evaluate((el) => {
    const fixedLayer = el.classList.contains("z-50")
      ? el
      : el.querySelector(".fixed.inset-0") || el.closest(".fixed.inset-0") || el;
    const dialogZ = parseInt(getComputedStyle(fixedLayer).zIndex, 10);
    const toastVar = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--z-toast").trim(), 10) || 80;
    return { dialogZ, toastVar };
  });
  expect(zIndexInfo.dialogZ).toBe(50);
  expect(zIndexInfo.dialogZ).toBeLessThan(zIndexInfo.toastVar);

  const button = (name) => academy.getByRole("button", { name });
  const card = (name) => academy.getByAltText(name, { exact: true });
  const hand = (id) => academy.getByTestId("tutorial-hand-card-" + id);

  const lessons = {
    BASICS: [
      [academy.getByTestId("col-down-4")],
      [academy.getByTestId("row-right-0")],
      [card("Елена Соколова"), button(/Задержание/i)],
    ],
    DEDUCTION: [
      [hand("c13"), button(/Проверка алиби/i)],
      [hand("c8"), button(/Проверка алиби/i)],
      [card("София Романова"), button(/Задержание/i)],
    ],
    MANIAC: [
      [academy.getByTestId("col-down-2")],
      [card("Елена Соколова"), button(/Ликвидация/i)],
      [button(/Зачистка/i)],
      [button(/Конспирация/i)],
    ],
    SPECIAL_MODES: [
      [card("Анна Мороз"), button(/Кража/i)],
      [hand("c7"), button(/Конспирация/i)],
      [hand("c16"), button(/Вызов патруля/i)],
      [card("София Романова"), button(/Задержание/i)],
      [card("Алиса Смирнова"), button(/Опрос свидетелей/i)],
      [card("Марк Воронов"), button(/Разоблачение/i)],
    ],
  };

  let totalSteps = 0;
  for (const [id, steps] of Object.entries(lessons)) {
    await academy.getByTestId("tutorial-module-card-" + id).click();

    // Проверка z-index активного урока тоже z-50
    const activeZ = await academy.evaluate((el) => {
      const fixedLayer = el.classList.contains("z-50")
        ? el
        : el.querySelector(".fixed.inset-0") || el.closest(".fixed.inset-0") || el;
      return parseInt(getComputedStyle(fixedLayer).zIndex, 10);
    });
    expect(activeZ).toBe(50);

    for (const [index, actions] of steps.entries()) {
      totalSteps += 1;
      const label = `Шаг ${index + 1}/${steps.length}`;
      await expect(academy.getByText(label)).toBeVisible();
      // Строго один индикатор прогресса "Шаг X/Y"
      await expect(academy.getByText(/^Шаг \d+\/\d+$/)).toHaveCount(1);
      for (const action of actions) {
        await action.click();
      }
    }
    await button(/Завершить урок/i).click();
    await expect(academy.getByTestId("tutorial-module-status-" + id)).toHaveText("ПРОЙДЕНО");
  }

  expect(totalSteps).toBe(16);

  const finish = academy.getByTestId("tutorial-main-action-btn");
  await expect(finish).toContainText("Завершить курс");
  await finish.click();
  await expect(academy).toHaveCount(0);
  await assertNoStuckLoaders(page, "academy-finished");
  expect(errors).toEqual([]);
});
