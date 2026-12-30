import { expect, test } from "@playwright/test";
import { runFullMatch } from "../full-match.mjs";
import { installSocketHook, sendOverRoomSocket } from "./_helpers.mjs";

const LONG_NICKNAMES = [
  "ДетективМаксимилиан", // 19 символов
  "АгентАлександрова99", // 19 символов
  "ИнспекторВоронов17",  // 18 символов
  "КонспираторСоколов",  // 18 символов
];

async function checkLobby(page, players) {
  const slots = page.locator(".tv-slots");
  for (const { nickname } of players) {
    const name = slots.getByText(nickname, { exact: true });
    await expect(name).toBeVisible();
    await expect(name).toBeInViewport({ ratio: 1 });
    // У шрифта выносные элементы могут выходить за line-height. Проверяем строки в пределах слота.
    const overflow = await name.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const box = el.getBoundingClientRect();
      const row = el.parentElement.getBoundingClientRect();
      return [...range.getClientRects()].filter(line =>
        line.left < box.left - 1 || line.right > box.right + 1 ||
        line.top < row.top - 1 || line.bottom > row.bottom + 1
      ).map(line => ({ line, box, row }));
    });
    expect(overflow, nickname).toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

for (const playerCount of [3, 4]) {
  test(`ТВ и ${playerCount} телефона — LINE_UP вдвоём и SECRET_SERVICE с F5`, async ({ browser, baseURL }) => {
    await runFullMatch({ browser, baseURL }, {
      playerCount,
      nicknames: LONG_NICKNAMES,
      prepareTV: installSocketHook,
      sendAction: sendOverRoomSocket,
      checkLobby,
      expectedBoardSize: 5,
    });
  });
}
