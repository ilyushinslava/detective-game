import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { mockLocalProfileInit, routeLocalOnly } from "./acceptance/_helpers.mjs";

test.use({ viewport: { width: 1280, height: 720 }, serviceWorkers: "block" });

test("Последнее событие и одинаковые итоги на ТВ и пульте", async ({ page: tv, context }, info) => {
  const room = "chronicle-" + randomUUID().slice(0, 8);
  await routeLocalOnly(context);
  await mockLocalProfileInit(context);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 360, height: 640 });
  await tv.goto("./?clientType=TV_DISPLAY&room=" + room);
  await phone.goto("./?clientType=CONTROLLER&room=" + room);
  await tv.getByRole("button", { name: "ОДИН ТЕЛЕФОН" }).click();
  await tv.getByRole("button", { name: /4 ЦЕЛИ/ }).click();
  await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();
  await expect(phone.getByRole("button", { name: "Маневр", exact: true })).toBeVisible({ timeout: 15000 });

  // Детерминированные снимки через тот же канал, что и при синхронизации комнаты.
  const snapshot = (page, finished) => page.evaluate(async ({ finished, tv }) => {
    const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
    const { createInitialState } = await import("/detective-game/src/utils/gameLogic.ts");
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.killerSecretId = state.board[1][1].id;
    state.detectiveSecretId = state.board[2][2].id;
    state.currentTurn = "DETECTIVE";
    state.log = ["Опрос свидетелей", "Проверка алиби", "Смена облика", "Ликвидация: персонаж Роман Ветров устранен."];
    state.turnCount = 8;
    if (finished) state.winner = "DETECTIVE";
    partyService.onSyncState(state, tv ? "SPECTATOR" : "KILLER", finished ? "FINISHED" : "PLAYING");
  }, { finished, tv: page === tv });

  await snapshot(phone, false);
  const notes = phone.getByRole("button", { name: "Блокнот" });
  await expect(notes).toBeInViewport({ ratio: 1 });
  await expect(phone.getByText(/Ликвидация: персонаж/)).toBeVisible();
  await phone.screenshot({ path: info.outputPath("waiting.png") });
  for (const page of [phone, tv]) {
    await snapshot(page, true);
    const toggle = page.getByRole("button", { name: "Хроника дела" });
    await expect(toggle).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => document.fonts.ready);
    if (page === tv) {
      const players = tv.getByText("ИГРОК:", { exact: true });
      await expect(players).toHaveCount(2);
      const toggleBox = await toggle.boundingBox();
      const outcomePlayerBottom = await tv
        .getByTestId("tv-victory-outcome-card")
        .getByText("ИГРОК:", { exact: true })
        .evaluate((el) => el.getBoundingClientRect().bottom);
      expect(outcomePlayerBottom).toBeLessThan(toggleBox.y);
      const overlaps = await players.evaluateAll(
        (els, box) =>
          els.some((el) => {
            const r = el.getBoundingClientRect();
            return r.left < box.x + box.width && r.right > box.x && r.top < box.y + box.height && r.bottom > box.y;
          }),
        toggleBox
      );
      expect(overlaps).toBe(false);
    }
    await toggle.click();
    await expect(page.getByText("Ходов 8")).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/Ликвидация: персонаж/)).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath(page === tv ? "tv.png" : "phone.png") });
    await toggle.click();
    expect(await page.evaluate(() => {
      const buttons = [...document.querySelectorAll("button")].filter(b => b.offsetHeight);
      return buttons.filter(b => {
        const r = b.getBoundingClientRect();
        return r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth;
      }).map(b => b.textContent);
    })).toEqual([]);
  }
});
