import { expect, test } from "@playwright/test";
import { assertNoStuckLoaders, attachRedFlagGuards, enterLobby, getOrigin, routeLocalOnly } from "./_helpers.mjs";

test.use({ reducedMotion: "reduce" });

test("2. Авторизация, профиль, F5-персистентность, logout (401), recoverAccount, IDOR (401) и rate-limit (429)", async ({
  page,
  request,
  baseURL,
}) => {
  const errors = [];
  const origin = getOrigin(baseURL);
  await routeLocalOnly(page);
  attachRedFlagGuards(page, errors, "auth-profile");

  const uniqueSuffix = Date.now().toString(36).slice(-5);
  const login = `agent_${uniqueSuffix}`;
  const password = "NoirPassword123!";
  const newPassword = "RecoveredPassword456!";
  const customNickname = `Детектив_${uniqueSuffix}`;

  // 1) UI-регистрация через Профиль -> Создать профиль
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, "lobby");

  // Открываем профиль
  const profileBtn = page.getByRole("button", { name: /Профиль/i }).first();
  await expect(profileBtn).toBeVisible();
  await profileBtn.click();
  await assertNoStuckLoaders(page, "profile-initial");

  // Открываем AuthModal и создаём аккаунт
  const loginLink = page.getByRole("button", { name: /СОЗДАТЬ ПРОФИЛЬ \/ ВОЙТИ|Войти в аккаунт/i });
  await expect(loginLink).toBeVisible();
  await loginLink.click();

  await page.getByRole("button", { name: "Создать профиль", exact: true }).click();
  const loginInput = page.locator('input[placeholder="agent_77"]');
  const passwordInput = page.locator('input[placeholder="••••••••"]').first();
  await loginInput.fill(login);
  await passwordInput.fill(password);
  await page.getByRole("checkbox").check();

  const [registerRes] = await Promise.all([
    page.waitForResponse((res) => res.url().includes("/api/profile/register") && res.request().method() === "POST"),
    page.getByRole("button", { name: /Создать аккаунт|Зарегистрироваться|Сохранить/i }).last().click(),
  ]);
  expect(registerRes.status()).toBe(200);
  const regJson = await registerRes.json();
  expect(regJson.ok).toBe(true);
  expect(regJson.sessionToken).toBeTruthy();
  expect(regJson.recoveryKey).toBeTruthy();
  expect(regJson.profile?.id).toBeTruthy();

  const { sessionToken, recoveryKey } = regJson;
  const playerId = regJson.profile.id;

  const continueBtn = page.getByRole("dialog").getByRole("button", { name: "В ГЛАВНОЕ МЕНЮ", exact: true });
  await expect(continueBtn).toBeVisible({ timeout: 3000 });
  await continueBtn.click();

  // 2) Попытка сменить имя не меняет позывной, в том числе после F5
  const patchRes = await request.patch(`${origin}/api/profile`, {
    headers: { Authorization: `Bearer ${sessionToken}`, "Content-Type": "application/json" },
    data: { agentName: customNickname },
  });
  expect(patchRes.status()).toBe(200);
  expect((await patchRes.json()).profile.agentName).toBe(login);

  await page.reload({ waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, "after-f5");
  const profileName = page.getByRole("button", { name: login }).getByText(login, { exact: true });
  await expect(profileName).toBeVisible({ timeout: 10_000 });

  // 3) Закрытие IDOR: запрос GET /api/profile без токена (только playerId) -> 401
  const idorRes = await request.get(`${origin}/api/profile?playerId=${encodeURIComponent(playerId)}`);
  expect(idorRes.status()).toBe(401);

  // Также проверяем, что GET /api/profile с валидным токеном -> 200
  const validProfileRes = await request.get(`${origin}/api/profile`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  expect(validProfileRes.status()).toBe(200);
  const validProfileJson = await validProfileRes.json();
  expect(validProfileJson.profile?.agentName).toBe(login);

  // 4) POST /api/profile/logout -> 200, затем старый токен -> 401
  const logoutRes = await request.post(`${origin}/api/profile/logout`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  expect(logoutRes.status()).toBe(200);

  const afterLogoutRes = await request.get(`${origin}/api/profile`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  expect(afterLogoutRes.status()).toBe(401);

  // 5) recoverAccount по recoveryKey -> 200 + новый рабочий токен
  expect(recoveryKey).toMatch(/^INQR-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  expect(recoveryKey).toHaveLength(24);

  const recoverRes = await request.post(`${origin}/api/profile/recover`, {
    data: { identifier: login, recoveryKey, newPassword },
  });
  expect(recoverRes.status()).toBe(200);
  const recoverJson = await recoverRes.json();
  expect(recoverJson.ok).toBe(true);
  expect(recoverJson.sessionToken).toBeTruthy();
  expect(recoverJson.sessionToken).not.toBe(sessionToken);
  const activeRecoveryKey = recoverJson.recoveryKey || recoveryKey;

  const afterRecoverProfile = await request.get(`${origin}/api/profile`, {
    headers: { Authorization: `Bearer ${recoverJson.sessionToken}` },
  });
  expect(afterRecoverProfile.status()).toBe(200);

  // 5b) Реальный UI-ввод 24-символьного recoveryKey (INQR-XXXX-XXXX-XXXX-XXXX) через AuthModal
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, "before-ui-recover");

  await page.getByRole("button", { name: /Профиль/i }).first().click();
  await page.getByRole("button", { name: /СОЗДАТЬ ПРОФИЛЬ \/ ВОЙТИ|Войти в аккаунт/i }).click();
  await page.getByRole("button", { name: "Вход", exact: true }).click();
  await page.getByRole("button", { name: /Восстановить по резервному ключу/i }).click();

  const recoveryKeyInput = page.locator("#auth-recovery-key");
  await expect(recoveryKeyInput).toBeVisible();
  await page.locator("#auth-login").fill(login);
  await recoveryKeyInput.fill(activeRecoveryKey);
  await expect(recoveryKeyInput).toHaveValue(activeRecoveryKey);
  await page.locator("#auth-password").fill(newPassword);

  const [uiRecoverRes] = await Promise.all([
    page.waitForResponse((res) => res.url().includes("/api/profile/recover") && res.request().method() === "POST"),
    page.getByRole("button", { name: "ВОССТАНОВИТЬ ДОСТУП", exact: true }).click(),
  ]);
  expect(uiRecoverRes.status()).toBe(200);
  const uiRecoverJson = await uiRecoverRes.json();
  expect(uiRecoverJson.ok).toBe(true);
  expect(uiRecoverJson.sessionToken).toBeTruthy();
  if (uiRecoverJson.recoveryKey) await continueBtn.click();
  await expect(profileName).toBeVisible({ timeout: 10_000 });

  const signIn = await request.post(`${origin}/api/profile/login`, {
    data: { login: login.toUpperCase(), password: newPassword },
  });
  expect(signIn.status()).toBe(200);
  expect((await signIn.json()).profile).toMatchObject({ id: playerId, agentName: login, nickname: login });

  // 6) Rate-limit на POST /api/profile/login -> 429 после 10 попыток за минуту
  let got429 = false;
  for (let i = 0; i < 12; i++) {
    const res = await request.post(`${origin}/api/profile/login`, {
      data: { login, password: "wrong_password_" + i },
    });
    if (res.status() === 429) {
      got429 = true;
      break;
    }
  }
  expect(got429, "POST /api/profile/login должен вернуть 429 при превышении лимита").toBe(true);

  expect(errors).toEqual([]);
});
