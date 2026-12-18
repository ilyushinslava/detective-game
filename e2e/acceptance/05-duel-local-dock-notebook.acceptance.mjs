import { expect, test } from "@playwright/test";
import { DUEL_CHARACTERS } from "../../src/constants/duelCharacters.ts";
import { assertNoStuckLoaders, attachRedFlagGuards, enterLobby, routeLocalOnly } from "./_helpers.mjs";

test.use({ reducedMotion: "reduce" });

test("5. Дуэль и локальный док: disabledReason, каталог вопросов, хроника событий и фильтры блокнота", async ({
  page,
}) => {
  const errors = [];
  await routeLocalOnly(page);
  attachRedFlagGuards(page, errors, "duel-local-dock");

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, "lobby");

  // --- Часть А: Дуэль (LINE_UP) — каталог вопросов и хроника ---
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).click();
  await page.getByRole("button", { name: /Очная ставка/i }).first().click();
  await page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i }).click();
  await page.getByRole("button", { name: /Начать операцию/i }).click();

  // Открываем каталог вопросов в Дуэли
  const askBtn = page.getByRole("button", { name: /Задать вопрос/i });
  await expect(askBtn).toBeVisible({ timeout: 10_000 });
  await askBtn.click();

  const catalogHeading = page.getByText("Каталог вопросов", { exact: true });
  await expect(catalogHeading).toBeVisible();

  // Выбираем первый доступный вопрос в каталоге и подтверждаем отправку
  const catalogDialog = page.getByRole("dialog").last();
  const firstQuestion = catalogDialog.getByText("Это женщина?", { exact: true });
  await expect(firstQuestion).toBeVisible();
  await firstQuestion.click();
  await catalogDialog.getByRole("button", { name: /Задать|Подтвердить/i }).click();
  await expect(catalogDialog).toHaveCount(0);

  // Досье фильтрует кандидатов по истории ответов на вопросы игрока.
  await page.getByRole("button", { name: "Досье", exact: true }).click();
  const dossier = page.getByRole("dialog");
  await expect(dossier.getByText(/Кандидаты:/)).toHaveText(/Кандидаты: (12|13) из 25/);
  const names = await dossier.getByRole("img").evaluateAll((images) => images.map((img) => img.alt).sort());
  const byGender = (gender) => DUEL_CHARACTERS.filter((c) => c.attributes.gender === gender).map((c) => c.name).sort();
  expect([byGender("FEMALE"), byGender("MALE")]).toContainEqual(names);
  await dossier.getByRole("button", { name: "Закрыть" }).click();
  await expect(dossier).toHaveCount(0);
  await assertNoStuckLoaders(page, "duel-after-question");

  // Выходим обратно в главное меню (кнопка «Меню» открывает PauseModal -> «Выйти в главное меню»)
  const menuBtn = page.getByRole("button", { name: /Пауза и меню|Меню/i }).first();
  await menuBtn.click();
  const exitToMenu = page.getByRole("button", { name: /Выйти в меню|Выйти в главное меню|В главное меню|Покинуть/i }).first();
  await expect(exitToMenu).toBeVisible({ timeout: 5_000 });
  await exitToMenu.click();

  // --- Часть Б: Локальный матч (MANIAC_VS_OPERATIVE) — disabledReason дока, блокнот и фильтры ---
  const soloBtn = page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i });
  await expect(soloBtn).toBeVisible({ timeout: 10_000 });
  await soloBtn.click();
  await page.getByRole("button", { name: /Почерк убийцы/i }).first().click();
  await page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i }).click();
  await page.getByRole("button", { name: /Начать операцию/i }).click();

  // Ждём монтирования игрового поля и проверяем причины блокировки кнопок (disabledReason) в GameActionDock и хронику (Протокол)
  const notebookBtn = page.getByRole("button", { name: "Блокнот" });
  await expect(notebookBtn).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Протокол \(\d+\)/)).toBeVisible();

  const targetAction = page.getByRole("button", { name: /Задержание|Ликвидация/i });
  await expect(targetAction).toBeVisible();
  await expect(targetAction).toBeDisabled();
  await expect(targetAction).toHaveAttribute("title", "Выберите цель");
  await expect(targetAction).toContainText("Выберите цель");

  // Открываем Блокнот (DetectiveNotebookModal) и тестируем фильтры
  await notebookBtn.click();

  const notebookDialog = page.getByRole("dialog").last();
  await expect(notebookDialog).toBeVisible();

  // Фильтр «Подозрение» на пустом блокноте -> пустое состояние ArchiveState
  const suspectFilter = notebookDialog.getByRole("button", { name: /^Подозрения/i }).first();
  const clearedFilter = notebookDialog.getByRole("button", { name: /^Невиновные/i }).first();
  const allFilter = notebookDialog.getByRole("button", { name: /^Все/i }).first();

  await suspectFilter.click();
  await expect(notebookDialog.getByText("Нет подозреваемых", { exact: true })).toBeVisible();

  // Возвращаемся во «Все», ставим 1 отметку (SUSPECT) и проверяем фильтр
  await allFilter.click();
  const firstCharBtn = notebookDialog.locator("button").filter({ hasText: /[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+/ }).first();
  await expect(firstCharBtn).toBeVisible();
  await expect(suspectFilter).toHaveText("Подозрения (0)");
  await expect(clearedFilter).toHaveText("Невиновные (0)");
  await firstCharBtn.click();
  await expect(clearedFilter).toHaveText("Невиновные (1)");
  await expect(suspectFilter).toHaveText("Подозрения (0)");
  await firstCharBtn.click();
  await expect(clearedFilter).toHaveText("Невиновные (0)");
  await expect(suspectFilter).toHaveText("Подозрения (1)");
  await suspectFilter.click();
  await expect(firstCharBtn).toBeVisible();

  // Закрываем блокнот по Escape (PauseModal при этом не должен открываться)
  await page.keyboard.press("Escape");
  await expect(notebookDialog).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await assertNoStuckLoaders(page, "local-match-final");

  expect(errors).toEqual([]);
});
