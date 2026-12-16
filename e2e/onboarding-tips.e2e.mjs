import { expect, test } from "@playwright/test";
import { expectNoDocumentScroll } from "./fixtures/viewport.mjs";

const ROLE_HOLD_KEY = "prime_suspect_onboarding_tip_role_hold_v1";
const LINEUP_KEY = "prime_suspect_onboarding_tip_lineup_v1";

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  serviceWorkers: "block",
  reducedMotion: "reduce",
});

async function openMenu(page) {
  await page.route("**/*", (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1"
      ? route.continue()
      : route.abort()
  );
  await page.goto("./");
  const splash = page.getByText("Коснитесь, чтобы войти", { exact: true });
  await splash.tap();
  await expect(splash).toHaveCount(0);
}

async function dismissRoleRevealIfPresent(page) {
  const startBtn = page.getByRole("button", {
    name: /Начать операцию|Начать партию|Начать шпионскую дуэль|ГОТОВ/i,
  });
  if (await startBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
    await startBtn.tap();
    await expect(startBtn).toHaveCount(0);
  }
}

test("Онбординг на смартфоне (390×844): карточка роли и режим LINE_UP показываются 1 раз", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await openMenu(page);

  // 1. Запускаем одиночное дело, где роль скрыта за удержанием
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).tap();
  await page.getByRole("button", { name: /Почерк убийцы/i }).first().tap();
  await page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i }).tap();
  await dismissRoleRevealIfPresent(page);

  // Проверяем подсказку удержания карточки роли
  const roleTip = page.getByTestId("onboarding-tip-role-hold");
  await expect(roleTip).toBeVisible();
  await expect(roleTip).toContainText(
    "Удерживайте карточку, чтобы подсмотреть свою личность"
  );
  await expect(roleTip).toBeInViewport({ ratio: 1 });
  await expectNoDocumentScroll(page);

  const roleClose = page.getByTestId("onboarding-tip-role-hold-close");
  const roleCloseBox = await roleClose.boundingBox();
  expect(roleCloseBox).not.toBeNull();
  expect(roleCloseBox.width).toBeGreaterThanOrEqual(44);
  expect(roleCloseBox.height).toBeGreaterThanOrEqual(44);

  // Проверяем тач-таргеты шапки GameTopHeader (>= 44x44)
  const headerButtons = page.locator("header button");
  const headerCount = await headerButtons.count();
  expect(headerCount).toBeGreaterThan(0);
  for (let i = 0; i < headerCount; i++) {
    const btn = headerButtons.nth(i);
    if (await btn.isVisible()) {
      const box = await btn.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }

  // Закрываем подсказку -> флаг сохраняется в localStorage
  await roleClose.tap();
  await expect(roleTip).toHaveCount(0);
  expect(
    await page.evaluate((key) => window.localStorage.getItem(key), ROLE_HOLD_KEY)
  ).toBe("1");

  // Выходим в меню и открываем одиночное дело повторно -> подсказка больше не показывается
  await page.getByRole("button", { name: /Меню|Пауза/i }).first().tap();
  await page.getByRole("button", { name: /Выйти в меню|В главное меню|Покинуть/i }).tap();
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).tap();
  await page.getByRole("button", { name: /Почерк убийцы/i }).first().tap();
  await page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i }).tap();
  await dismissRoleRevealIfPresent(page);
  await expect(page.getByTestId("onboarding-tip-role-hold")).toHaveCount(0);

  // 2. Переходим в режим LINE_UP («Очная ставка»)
  await page.getByRole("button", { name: /Меню|Пауза/i }).first().tap();
  await page.getByRole("button", { name: /Выйти в меню|В главное меню|Покинуть/i }).tap();
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).tap();
  await page.getByRole("button", { name: /Очная ставка/i }).first().tap();
  await page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i }).tap();
  await dismissRoleRevealIfPresent(page);

  const lineUpTip = page.getByTestId("onboarding-tip-lineup");
  await expect(lineUpTip).toBeVisible();
  await expect(lineUpTip).toContainText(
    "Задавайте вопросы по категориям, чтобы отсекать по половине стола"
  );
  await expect(lineUpTip).toBeInViewport({ ratio: 1 });
  await expectNoDocumentScroll(page);

  const lineUpClose = page.getByTestId("onboarding-tip-lineup-close");
  const lineUpCloseBox = await lineUpClose.boundingBox();
  expect(lineUpCloseBox).not.toBeNull();
  expect(lineUpCloseBox.width).toBeGreaterThanOrEqual(44);
  expect(lineUpCloseBox.height).toBeGreaterThanOrEqual(44);

  await lineUpClose.tap();
  await expect(lineUpTip).toHaveCount(0);
  expect(
    await page.evaluate((key) => window.localStorage.getItem(key), LINEUP_KEY)
  ).toBe("1");

  // Повторное открытие LINE_UP -> подсказка не показывается
  await page.getByRole("button", { name: /Меню/i }).first().tap();
  await page.getByRole("button", { name: /Выйти в меню|В главное меню|Покинуть/i }).tap();
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).tap();
  await page.getByRole("button", { name: /Очная ставка/i }).first().tap();
  await page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i }).tap();
  await dismissRoleRevealIfPresent(page);
  await expect(page.getByTestId("onboarding-tip-lineup")).toHaveCount(0);

  expect(errors).toEqual([]);
});
