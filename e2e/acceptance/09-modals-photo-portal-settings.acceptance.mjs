import { expect, test } from "@playwright/test";
import { assertNoStuckLoaders, attachRedFlagGuards, enterLobby, routeLocalOnly } from "./_helpers.mjs";

test.use({ reducedMotion: "reduce" });

test("9. Модалки, портал фото персонажа (100dvh, без зазора сверху), тумблеры настроек, отступы аватаров и Escape", async ({
  page,
}) => {
  const errors = [];
  await routeLocalOnly(page);
  attachRedFlagGuards(page, errors, "modals-portal-settings");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, "lobby");

  // 1) Тумблеры настроек (SettingsModal) + закрытие по Escape
  const settingsBtn = page.getByRole("button", { name: /Настройки/i }).first();
  await expect(settingsBtn).toBeVisible();
  await settingsBtn.click();

  const switches = page.getByRole("switch");
  await expect(switches.first()).toBeVisible();
  const switchCount = await switches.count();
  expect(switchCount).toBeGreaterThanOrEqual(2);

  for (let i = 0; i < switchCount; i++) {
    const sw = switches.nth(i);
    const box = await sw.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    const before = await sw.getAttribute("aria-checked");
    await sw.click();
    const after = await sw.getAttribute("aria-checked");
    expect(after).not.toBe(before);
    // Возвращаем обратно
    await sw.click();
    expect(await sw.getAttribute("aria-checked")).toBe(before);
  }

  await page.keyboard.press("Escape");
  await expect(page.getByRole("switch")).toHaveCount(0);

  // 2) Отступы аватаров в AvatarPickerModal + закрытие по Escape
  await page.getByRole("navigation").getByRole("button", { name: /Профиль/i }).click();
  await assertNoStuckLoaders(page, "profile");

  const avatarTrigger = page.getByRole("button", { name: /аватар|Сменить аватар|Изменить фото/i }).first();
  await expect(avatarTrigger).toBeVisible();
  await avatarTrigger.click();

  const avatarHeading = page.getByText(/ВЫБЕРИТЕ АВАТАР/i);
  await expect(avatarHeading).toBeVisible();

  // Проверяем, что аватары не слипаются и не перекрываются (отступы gap >= 8px)
  const avatarSpacing = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button[aria-label^="Выбрать аватар #"]')];
    if (btns.length < 2) return { count: btns.length, minGap: 0, overlaps: 1 };
    const r0 = btns[0].getBoundingClientRect();
    const r1 = btns[1].getBoundingClientRect();
    const horizontalGap = r1.left - r0.right;
    let overlaps = 0;
    for (let i = 0; i < Math.min(btns.length, 8); i++) {
      for (let j = i + 1; j < Math.min(btns.length, 8); j++) {
        const a = btns[i].getBoundingClientRect();
        const b = btns[j].getBoundingClientRect();
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 1 && overlapY > 1) overlaps++;
      }
    }
    return { count: btns.length, minGap: Math.round(horizontalGap), overlaps };
  });
  expect(avatarSpacing.count).toBeGreaterThanOrEqual(8);
  expect(avatarSpacing.overlaps).toBe(0);
  expect(avatarSpacing.minGap).toBeGreaterThanOrEqual(8);

  await page.keyboard.press("Escape");
  await expect(avatarHeading).toHaveCount(0);

  // 3) Портал фото персонажа (FullscreenCharacterPreview / FullscreenCardModal): 100dvh, прямой потомок document.body, без зазора сверху после закрытия
  await page.getByRole("navigation").getByRole("button", { name: /Меню/i }).click();
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).click();
  await page.getByRole("button", { name: /Почерк убийцы/i }).first().click();
  await page.getByRole("button", { name: /НАЧАТЬ ИГРУ/i }).click();

  // Открываем портал фото персонажа прямо из RoleRevealModal (клик по карточке-портрету с «Открыть портрет»)
  await expect(page.getByText("Открыть портрет", { exact: true })).toBeVisible({ timeout: 5_000 });
  const portraitImg = page.locator("img.object-cover.grayscale").first();
  await expect(portraitImg).toBeVisible();
  await portraitImg.click();

  const photoDialog = page.locator("body > [role='dialog'][aria-modal='true']").last();
  await expect(photoDialog).toBeVisible({ timeout: 5_000 });

  const portalBox = await photoDialog.boundingBox();
  expect(Math.round(portalBox.y)).toBe(0);
  expect(Math.round(portalBox.height)).toBe(844);

  // Закрываем по Escape и проверяем отсутствие зазора сверху (top === 0, scrollY === 0)
  await page.keyboard.press("Escape");
  await expect(photoDialog).toHaveCount(0);

  const afterClose = await page.evaluate(() => ({
    scrollY: window.scrollY,
    docScrollTop: document.documentElement.scrollTop,
    rootTop: Math.round(document.getElementById("root").firstElementChild.getBoundingClientRect().top),
  }));
  expect(afterClose.scrollY).toBe(0);
  expect(afterClose.docScrollTop).toBe(0);
  expect(afterClose.rootTop).toBe(0);

  await assertNoStuckLoaders(page, "modals-final");
  expect(errors).toEqual([]);
});
