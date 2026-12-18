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

test("ТВ и четыре телефона: LINE_UP вдвоём, затем SECRET_SERVICE вчетвером с F5", async ({ browser, baseURL }) => {
  await runFullMatch({ browser, baseURL }, { serviceWorkers: "block", sendAction });
});
