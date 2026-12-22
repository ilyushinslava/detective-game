import { test } from "@playwright/test";
import { runFullMatch } from "./full-match.mjs";

async function sendAction(page, action) {
  // У ТВ нет отдельной кнопки дуэли. Используем ту же команду, что и карточки режимов.
  await page.evaluate(async (packet) => {
    const url = performance.getEntriesByType("resource").find(r =>
      new URL(r.name).pathname.endsWith("/src/utils/partyPeer.ts")).name;
    const { partyService } = await import(url);
    partyService.sendAction(packet);
  }, action);
}

for (const playerCount of [3, 4]) {
  test(`ТВ и ${playerCount} телефона — LINE_UP вдвоём и SECRET_SERVICE с F5`, async ({ browser, baseURL }) => {
    await runFullMatch({ browser, baseURL }, { playerCount, serviceWorkers: "block", sendAction });
  });
}
