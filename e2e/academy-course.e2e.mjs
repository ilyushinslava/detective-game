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
  const checkGeometry = async () => {
    const issues = await academy.evaluate(root => {
      const bad = [];
      // В низкой альбомной ориентации край поля 18px, ряд с подсветкой может занять 20px (иконка 16px и две рамки по 2px).
      const compact = matchMedia("(orientation: landscape) and (max-height: 450px)").matches;
      const edge = innerWidth > innerHeight ? 24 : innerWidth >= 640 ? 22 : innerWidth < 360 ? 17 : 20;
      const fitsEdge = size => compact ? size >= 18 && size <= 20 : size === edge;
      for (const el of root.querySelectorAll("button, .match-board, .tutorial-board")) {
        if (!el.getClientRects().length) continue;
        const rect = el.getBoundingClientRect();
        const row = el.matches(".match-board-row-controls > button");
        const column = el.matches(".match-board-column-controls > button");
        if (row || column) {
          const index = el.dataset.testid.split("-").at(-1);
          const coords = row ? `${index},0` : `0,${index}`;
          const cell = root.querySelector(`[data-board-cell="${coords}"]`);
          if (!cell || (row ? el.offsetHeight !== cell.offsetHeight : el.offsetWidth !== cell.offsetWidth)) {
            bad.push([el.dataset.testid, "Размер стрелки не совпадает с ячейкой", coords]);
          }
        }
        if ((row ? !fitsEdge(el.offsetWidth) : el.offsetWidth < 44) ||
            (column ? !fitsEdge(el.offsetHeight) : el.offsetHeight < 44) ||
            rect.top < -1 || rect.bottom > innerHeight + 1 ||
            rect.left < -1 || rect.right > innerWidth + 1) {
          bad.push([el.dataset.testid || el.className.slice(0, 25), el.offsetWidth, el.offsetHeight, rect.top]);
        }
      }
      const board = root.querySelector(".match-board");
      if (board && board.offsetWidth < Math.min(300, innerWidth, innerHeight)) bad.push(["board", board.offsetWidth]);
      if (root.firstElementChild.scrollHeight > innerHeight + 1) bad.push("scroll");
      return bad;
    });
    expect(issues).toEqual([]);
  };
  const sizes = [[320, 568], [800, 360], [768, 1024], [1366, 768], [360, 640]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await checkGeometry();
  }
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
      [hand("c16"), button(/Смена патруля/i)],
      [card("София Романова"), button(/Задержание/i)],
      [card("Алиса Смирнова"), button(/Опрос свидетелей/i)],
      [card("Марк Воронов"), button(/Разоблачение/i)],
    ],
  };
  for (const [id, steps] of Object.entries(lessons)) {
    await academy.getByTestId("tutorial-module-card-" + id).click();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await checkGeometry();
    }
    for (const [index, actions] of steps.entries()) {
      const label = `Шаг ${index + 1}/${steps.length}`;
      await test.step(id + " " + label, async () => {
        await expect(academy.getByText(label)).toBeVisible();
        for (const action of actions) {
          await checkGeometry();
          await action.click();
        }
      });
    }
    await checkGeometry();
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
