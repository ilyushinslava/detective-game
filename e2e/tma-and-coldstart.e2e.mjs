import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const BACKEND_ORIGIN = "http://127.0.0.1:17399";
const TELEGRAM_SDK_PATTERN = "https://telegram.org/js/telegram-web-app.js*";

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  serviceWorkers: "block",
  reducedMotion: "reduce",
});

async function blockExternalRequests(page, { allowTelegramRoute = false } = {}) {
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (allowTelegramRoute && url.startsWith("https://telegram.org/js/telegram-web-app.js")) {
      return route.fallback();
    }
    const hostname = new URL(url).hostname;
    return hostname === "127.0.0.1" || hostname === "localhost"
      ? route.continue()
      : route.abort();
  });
}

async function dismissSplashIfPresent(page) {
  const splash = page.getByText("Коснитесь, чтобы войти", { exact: true });
  await expect(splash).toBeVisible({ timeout: 10_000 });
  await splash.tap();
  await expect(splash).toHaveCount(0);
}

test("1. Telegram Mini App (TMA): ready(), expand() и BackButton для модалки настроек и вложенного экрана", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await blockExternalRequests(page);

  await page.addInitScript(() => {
    const backHandlers = new Set();
    const calls = {
      ready: 0,
      expand: 0,
      headerColors: [],
      backgroundColors: [],
      enableClosingConfirmation: 0,
      disableClosingConfirmation: 0,
      backShow: 0,
      backHide: 0,
      hapticImpacts: [],
      hapticNotifications: [],
      hapticSelections: 0,
    };

    const backButton = {
      isVisible: false,
      show() {
        this.isVisible = true;
        calls.backShow += 1;
      },
      hide() {
        this.isVisible = false;
        calls.backHide += 1;
      },
      onClick(cb) {
        if (typeof cb === "function") backHandlers.add(cb);
      },
      offClick(cb) {
        backHandlers.delete(cb);
      },
    };

    window.__tmaMock = {
      calls,
      getBackVisible: () => backButton.isVisible,
      getBackHandlerCount: () => backHandlers.size,
      triggerBack() {
        for (const handler of [...backHandlers]) {
          handler();
        }
      },
    };

    window.Telegram = {
      WebApp: {
        initData:
          "query_id=AAHdF6IQAAAAAN0XohDhrOrc&user=%7B%22id%22%3A424242%2C%22first_name%22%3A%22Agent%22%7D&auth_date=1700000000&hash=mockhash",
        initDataUnsafe: {
          query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
          user: {
            id: 424242,
            first_name: "Agent",
            username: "tma_detective",
            language_code: "ru",
          },
        },
        version: "7.0",
        platform: "android",
        isExpanded: false,
        ready() {
          calls.ready += 1;
        },
        expand() {
          this.isExpanded = true;
          calls.expand += 1;
        },
        setHeaderColor(color) {
          calls.headerColors.push(color);
        },
        setBackgroundColor(color) {
          calls.backgroundColors.push(color);
        },
        enableClosingConfirmation() {
          calls.enableClosingConfirmation += 1;
        },
        disableClosingConfirmation() {
          calls.disableClosingConfirmation += 1;
        },
        BackButton: backButton,
        HapticFeedback: {
          impactOccurred(style) {
            calls.hapticImpacts.push(style);
          },
          notificationOccurred(type) {
            calls.hapticNotifications.push(type);
          },
          selectionChanged() {
            calls.hapticSelections += 1;
          },
        },
      },
    };
  });

  await page.goto("./");

  // При старте внутри TMA вызываются ready(), expand() и окраска в #07080B
  await expect
    .poll(() =>
      page.evaluate(() => ({
        ready: window.__tmaMock.calls.ready,
        expand: window.__tmaMock.calls.expand,
        headerColors: window.__tmaMock.calls.headerColors,
        backgroundColors: window.__tmaMock.calls.backgroundColors,
      }))
    )
    .toEqual({
      ready: 1,
      expand: 1,
      headerColors: ["#07080B"],
      backgroundColors: ["#07080B"],
    });

  await dismissSplashIfPresent(page);

  // На главном экране BackButton скрыт
  await expect
    .poll(() => page.evaluate(() => window.__tmaMock.getBackVisible()))
    .toBe(false);

  // Открываем модалку «Настройки» -> BackButton показывается
  await page.getByRole("button", { name: "Настройки" }).tap();
  const settingsDialog = page.getByRole("dialog", { name: /Настройки/i });
  await expect(settingsDialog).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(() => ({
        visible: window.__tmaMock.getBackVisible(),
        handlers: window.__tmaMock.getBackHandlerCount(),
      }))
    )
    .toEqual({ visible: true, handlers: 1 });

  // Клик по BackButton закрывает модалку настроек и прячет кнопку
  await page.evaluate(() => window.__tmaMock.triggerBack());
  await expect(settingsDialog).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.__tmaMock.getBackVisible()))
    .toBe(false);

  // Открываем вложенный экран выбора режимов в MainMenu -> BackButton показывается
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).tap();
  await expect(page.getByRole("button", { name: /Почерк убийцы/i }).first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__tmaMock.getBackVisible()))
    .toBe(true);

  // Клик по BackButton возвращает на HOME и скрывает кнопку
  await page.evaluate(() => window.__tmaMock.triggerBack());
  await expect(page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__tmaMock.getBackVisible()))
    .toBe(false);

  expect(errors).toEqual([]);
});

test("2. Инвайт-ссылка ?room=TEST42 не включает режим TV Controller, не глушит звук и очищает query-параметр", async ({
  page,
}) => {
  const errors = [];
  const wsUrls = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("websocket", (ws) => wsUrls.push(ws.url()));

  await blockExternalRequests(page);

  await page.goto("./?room=TEST42");

  // Query-параметр ?room= должен быть очищен из URL после обработки инвайта
  await expect
    .poll(() => {
      const url = new URL(page.url());
      return {
        room: url.searchParams.get("room"),
        clientType: url.searchParams.get("clientType"),
      };
    })
    .toEqual({ room: null, clientType: null });

  // Комната TEST42 обрабатывается штатным сетевым подключением, а НЕ как TV Controller
  await expect
    .poll(() => wsUrls.some((url) => url.includes("/TEST42")))
    .toBe(true);
  expect(wsUrls.some((url) => /clientType=CONTROLLER/i.test(url))).toBe(false);

  // Приложение НЕ должно уходить в ControllerConnectView (режим ТВ-контроллера)
  await expect(page.getByText(/Подключение к ТВ|Сканировать QR|Код комнаты на ТВ/i)).toHaveCount(0);

  // Если открыта модалка ожидания комнаты — закрываем её и возвращаемся в главное меню
  const waitingDialog = page.getByRole("dialog");
  if (await waitingDialog.isVisible().catch(() => false)) {
    await waitingDialog.getByRole("button", { name: /Отмена|Закрыть|Выйти/i }).first().tap();
    await expect(waitingDialog).toHaveCount(0);
  }

  await expect(page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i })).toBeVisible();

  // Открываем настройки и убеждаемся, что SFX и фоновая музыка не заглушены
  await page.getByRole("button", { name: "Настройки" }).tap();
  const settingsDialog = page.getByRole("dialog", { name: /Настройки/i });
  await expect(settingsDialog).toBeVisible();
  await expect(settingsDialog.getByRole("switch", { name: /Звуковые эффекты/i })).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await expect(settingsDialog.getByRole("switch", { name: /Фоновая музыка/i })).toHaveAttribute(
    "aria-checked",
    "true"
  );

  expect(errors).toEqual([]);
});

test("3a. Недоступный telegram.org (ошибка сети) не ломает загрузку и рендер главного меню", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  let telegramSdkRequests = 0;
  await blockExternalRequests(page, { allowTelegramRoute: true });
  await page.route(TELEGRAM_SDK_PATTERN, (route) => {
    telegramSdkRequests += 1;
    return route.abort("failed");
  });

  await page.goto("./");
  await dismissSplashIfPresent(page);

  await expect(page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i })).toBeVisible();
  expect(telegramSdkRequests).toBeGreaterThanOrEqual(1);

  const rootHasContent = await page.evaluate(
    () => (document.getElementById("root")?.innerHTML.trim().length ?? 0) > 0
  );
  expect(rootHasContent).toBe(true);
  expect(errors).toEqual([]);
});

test("3b. Зависший telegram.org (задержка 5 с) не блокирует появление главного меню", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  let releaseTelegramRoute = null;
  await blockExternalRequests(page, { allowTelegramRoute: true });
  await page.route(TELEGRAM_SDK_PATTERN, async (route) => {
    await new Promise((resolve) => {
      releaseTelegramRoute = resolve;
      setTimeout(resolve, 5_000);
    });
    await route.abort("timedout").catch(() => {});
  });

  const startedAt = Date.now();
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await dismissSplashIfPresent(page);
  await expect(page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i })).toBeVisible();
  const elapsedMs = Date.now() - startedAt;

  // Благодаря async на скрипте telegram-web-app.js меню рендерится заметно быстрее 5-секундного таймаута
  expect(elapsedMs).toBeLessThan(4_500);
  expect(errors).toEqual([]);

  if (releaseTelegramRoute) releaseTelegramRoute();
});

test("4. Холодный старт Render: медленный /health (~4.5 с) и медленный /rooms не приводят к пустому экрану", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  const COLD_START_DELAY_MS = 4_500;
  let healthCalls = 0;

  await blockExternalRequests(page);

  await page.route("**/health*", async (route) => {
    healthCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, COLD_START_DELAY_MS));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      },
      body: JSON.stringify({ ok: true, service: "detective-game-standalone" }),
    });
  });

  await page.route(`${BACKEND_ORIGIN}/rooms*`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, COLD_START_DELAY_MS));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: "[]",
    });
  });

  await page.goto("./");
  await dismissSplashIfPresent(page);

  // Запускаем медленный /health (как при холодном старте Render) и проверяем, что UI остаётся отзывчивым
  const healthPromise = page.evaluate(async (backendOrigin) => {
    const start = performance.now();
    const res = await fetch(`${backendOrigin}/health`, { cache: "no-store" });
    const data = await res.json();
    return { status: res.status, ok: data?.ok === true, elapsedMs: Math.round(performance.now() - start) };
  }, BACKEND_ORIGIN);

  // Пока /health и /rooms «прогреваются» (~4.5 с), меню не падает в пустой экран и реагирует на клики
  await expect(page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i })).toBeVisible();
  await page.getByRole("button", { name: "Настройки" }).tap();
  const settingsDialog = page.getByRole("dialog", { name: /Настройки/i });
  await expect(settingsDialog).toBeVisible();
  await settingsDialog.getByRole("button", { name: /Закрыть/i }).first().tap();
  await expect(settingsDialog).toHaveCount(0);

  // Переход во вложенный экран и обратно тоже работает без зависания
  await page.getByRole("button", { name: /ОДИНОЧНАЯ ИГРА/i }).tap();
  await expect(page.getByRole("button", { name: /Почерк убийцы/i }).first()).toBeVisible();

  const healthResult = await healthPromise;
  expect(healthCalls).toBeGreaterThanOrEqual(1);
  expect(healthResult.status).toBe(200);
  expect(healthResult.ok).toBe(true);
  expect(healthResult.elapsedMs).toBeGreaterThanOrEqual(4_000);
  expect(errors).toEqual([]);
});

test("5. PWA Workbox navigateFallbackDenylist исключает /downloads/* из перехвата в index.html", async () => {
  const viteConfigPath = path.resolve(process.cwd(), "vite.config.ts");
  const viteConfigSource = fs.readFileSync(viteConfigPath, "utf8");

  // Проверяем, что в конфигурации VitePWA присутствует правило denylist для /downloads/
  const match = viteConfigSource.match(/navigateFallbackDenylist\s*:\s*\[([\s\S]*?)\]/);
  expect(match, "navigateFallbackDenylist должен быть объявлен в vite.config.ts").not.toBeNull();

  const denylistBlock = match[1];
  expect(denylistBlock).toMatch(/downloads/);

  // Извлекаем регулярку для downloads (учитывая экранированные \/) и проверяем её на целевых путях
  const downloadsRegexMatch = denylistBlock.match(/\/((?:\\\/|[^/\n])+downloads(?:\\\/|[^/\n])+)\//);
  expect(downloadsRegexMatch, "В navigateFallbackDenylist должно быть правило для downloads").not.toBeNull();

  const downloadsRegex = new RegExp(downloadsRegexMatch[1]);
  expect(downloadsRegex.test("/downloads")).toBe(true);
  expect(downloadsRegex.test("/downloads/")).toBe(true);
  expect(downloadsRegex.test("/downloads/under-inquiry.apk")).toBe(true);
  expect(downloadsRegex.test("/detective-game/downloads/under-inquiry.apk")).toBe(true);
  expect(downloadsRegex.test("/detective-game/")).toBe(false);
  expect(downloadsRegex.test("/")).toBe(false);

  // Если собран production-бандл dist/sw.js, дополнительно проверяем наличие denylist в самом SW
  const builtSwPath = path.resolve(process.cwd(), "dist/sw.js");
  if (fs.existsSync(builtSwPath)) {
    const swSource = fs.readFileSync(builtSwPath, "utf8");
    expect(swSource).toContain("downloads");
  }
});
