import { expect, test } from "@playwright/test";
import { assertNoStuckLoaders, attachRedFlagGuards, enterLobby, routeLocalOnly } from "./_helpers.mjs";

test.use({ reducedMotion: "reduce" });

test("4. Описание режимов, BiometricSlider (отмена при отсутствии матчей / смене вкладки) и пустые состояния ArchiveState", async ({
  page,
}) => {
  const errors = [];
  await routeLocalOnly(page);
  attachRedFlagGuards(page, errors, "modes-biometric-archive");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, "lobby");

  // 1) Все 4 режима, включая LINE_UP («Очная ставка»), видны и открывают описание
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).click();
  const modeNames = ["Почерк убийцы", "Оцепление", "Директива", "Очная ставка"];
  for (const name of modeNames) {
    const modeCard = page.getByRole("button", { name: new RegExp(name, "i") }).first();
    await expect(modeCard, `Режим ${name} должен быть виден`).toBeVisible();
  }

  // Открываем описание режима «Очная ставка»
  await page.getByRole("button", { name: /Очная ставка/i }).first().click();
  await expect(page.getByRole("button", { name: /Полные правила/i })).toBeVisible();
  await expect(page.getByText(/ОЧНАЯ СТАВКА/i).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i })).toBeVisible();
  await expect(page.getByRole("button", { name: "Назад", exact: true }).last()).toBeVisible();
  // Возвращаемся в главное меню к BiometricSlider (Назад -> список режимов -> Назад -> главное меню)
  await page.getByRole("button", { name: "Назад", exact: true }).last().click();
  await expect(page.getByRole("button", { name: /Полные правила/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Выбор игры" })).toBeVisible();
  await page.getByRole("button", { name: "Назад", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Выбор игры" })).toHaveCount(0);

  // 2) BiometricSlider: свайп вправо запускает поиск, затем отмена или автосброс при отсутствии матчей / смене вкладки
  const slider = page.getByTestId("quick-play-slider").filter({ visible: true }).first();
  await expect(slider).toBeVisible();
  const box = await slider.boundingBox();
  expect(box).toBeTruthy();

  // Перетаскиваем бегунок слева направо
  await page.mouse.move(box.x + 24, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 16, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();

  // После активации слайдер переходит в состояние поиска с кнопкой отмены
  const searchingText = slider.getByText(/ПОИСК СТОЛА/i);
  await expect(searchingText).toBeVisible({ timeout: 5_000 });
  const cancelBtn = slider.getByRole("button", { name: /Отменить поиск/i });
  await expect(cancelBtn).toBeVisible();

  // Переключаемся на вкладку «Сеть» и возвращаемся в «Меню» — поиск должен автоматически отмениться
  await page.getByRole("navigation").getByRole("button", { name: /Сеть/i }).click();
  await page.getByRole("navigation").getByRole("button", { name: /Меню/i }).click();
  await expect(slider.getByText(/Быстрая игра/i)).toBeVisible({ timeout: 5_000 });

  // 3) Пустое состояние ArchiveState на вкладке «Сеть» (нет активных столов)
  await page.getByRole("navigation").getByRole("button", { name: /Сеть/i }).click();
  await assertNoStuckLoaders(page, "online-tables-empty");
  await expect(page.getByText("Нет активных столов", { exact: true })).toBeVisible({ timeout: 10_000 });

  // Пустое состояние в «Профиле» (история матчей пуста у нового игрока)
  await page.getByRole("navigation").getByRole("button", { name: /Профиль/i }).click();
  await assertNoStuckLoaders(page, "profile-empty");
  const recentMatchesBtn = page.getByRole("button", { name: /ПОСЛЕДНИЕ МАТЧИ/i });
  if (await recentMatchesBtn.isVisible().catch(() => false)) {
    await recentMatchesBtn.click();
  }
  await expect(
    page.getByText(/История игр пуста/i).first()
  ).toBeVisible({ timeout: 10_000 });

  expect(errors).toEqual([]);
});
