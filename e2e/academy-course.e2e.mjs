import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block", reducedMotion: "reduce" });

test("Академия — четыре дела и 16 шагов до завершения курса", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.goto("./");
  await page.getByText("Нажмите в любом месте").click();
  const open = page.getByTestId("open-tutorial-btn").filter({ visible: true });
  await open.click();
  const academy = page.getByRole("dialog", { name: "Академия детективов" });
  const button = name => academy.getByRole("button", { name });
  const card = name => academy.getByAltText(name, { exact: true });
  const hand = id => academy.getByTestId("tutorial-hand-card-" + id);
  const lessons = {
    BASICS: [
      [academy.getByTestId("col-down-4")],
      [academy.getByTestId("row-right-0")],
      [card("Елена Соколова"), button(/Проверить контакт/i)],
    ],
    DEDUCTION: [
      [hand("c13"), button(/Разыграть улику/i)],
      [hand("c8"), button(/Проверить улику/i)],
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
      [hand("c7"), button(/Сменить маску/i)],
      [hand("c16"), button(/Вызов патруля/i)],
      [card("София Романова"), button(/Задержание/i)],
      [card("Алиса Смирнова"), button(/Опрос свидетелей/i)],
      [card("Марк Воронов"), button(/Разоблачение/i)],
    ],
  };
  for (const [id, steps] of Object.entries(lessons)) {
    await academy.getByTestId("tutorial-module-card-" + id).click();
    for (const [index, actions] of steps.entries()) {
      const label = `Шаг ${index + 1} из ${steps.length}`;
      await test.step(id + " " + label, async () => {
        await expect(academy.getByText(label)).toBeVisible();
        for (const action of actions) await action.click();
      });
    }
    await button(/Завершить урок/i).click();
    await expect(academy.getByTestId("tutorial-module-status-" + id)).toHaveText("ПРОЙДЕНО");
  }
  const finish = academy.getByTestId("tutorial-main-action-btn");
  await expect(finish).toContainText("Завершить курс");
  await finish.click();
  await expect(academy).toHaveCount(0);
  await expect(open).toBeVisible();
  expect(errors).toEqual([]);
});
