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
  // Проверяем длинные позывные (16-20 символов) на ТВ: line-clamp-2 + overflow-wrap, без truncate и горизонтального переполнения
  const tvNameIssues = await page.evaluate((expectedNames) => {
    const issues = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      issues.push(`horizontal-overflow:${document.documentElement.scrollWidth}>${window.innerWidth}`);
    }
    for (const nick of expectedNames) {
      const el = [...document.querySelectorAll("div, span")].find(
        (node) => node.children.length === 0 && node.textContent?.trim() === nick
      );
      if (!el) {
        issues.push(`missing:${nick}`);
        continue;
      }
      const cls = el.className || "";
      if (cls.includes("truncate")) issues.push(`truncate:${nick}`);
      if (!cls.includes("line-clamp-2")) issues.push(`no-line-clamp-2:${nick}`);
    }
    return issues;
  }, players.map((p) => p.nickname));
  expect(tvNameIssues, "Длинные позывные на ТВ").toEqual([]);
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
