import { expect, test } from "@playwright/test";
import { assertNoStuckLoaders, attachRedFlagGuards, enterLobby, routeLocalOnly } from "./_helpers.mjs";

test.use({ reducedMotion: "reduce" });

test("1. Холодный старт, PWA, #07080B фон, 100dvh, >= 44x44 px, input >= 16px, без горизонтального скролла", async ({
  browser,
  request,
  baseURL,
}) => {
  // 1) HTML inline background #07080B (без белой вспышки PWA)
  const htmlRes = await request.get(baseURL);
  expect(htmlRes.status()).toBe(200);
  const html = await htmlRes.text();
  expect(html).toContain("#07080B");
  expect(html).toContain("color-scheme:dark");

  // 2) PWA manifest & Service Worker (.woff2 без .woff)
  const manifestRes = await request.get(new URL("manifest.webmanifest", baseURL).toString());
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.theme_color).toBe("#07080B");
  expect(manifest.background_color).toBe("#07080B");
  expect(manifest.display).toBe("standalone");

  const swRes = await request.get(new URL("sw.js", baseURL).toString());
  expect(swRes.status()).toBe(200);
  const swText = await swRes.text();
  expect(swText).toContain(".woff2");
  expect(swText).not.toMatch(/\.woff["'`]/);
  // /downloads/* должен обходить navigateFallback (не отдавать index.html через SW)
  expect(swText).toContain("downloads");

  // 3) Проверка 3 мобильных вьюпортов (390x844, 375x667, альбомный 844x390)
  const viewports = [
    { name: "390x844", width: 390, height: 844 },
    { name: "375x667", width: 375, height: 667 },
    { name: "844x390", width: 844, height: 390 },
  ];

  for (const vp of viewports) {
    const errors = [];
    const context = await browser.newContext({
      baseURL,
      viewport: { width: vp.width, height: vp.height },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    try {
      await routeLocalOnly(context);
      const page = await context.newPage();
      attachRedFlagGuards(page, errors, vp.name);

      await page.goto("./", { waitUntil: "domcontentloaded" });

      // Фон #07080B сразу на холодном старте
      const bgColors = await page.evaluate(() => ({
        html: getComputedStyle(document.documentElement).backgroundColor,
        body: getComputedStyle(document.body).backgroundColor,
      }));
      expect(bgColors.html).toBe("rgb(7, 8, 11)");
      expect(bgColors.body).toBe("rgb(7, 8, 11)");

      await enterLobby(page);
      await assertNoStuckLoaders(page, vp.name);

      // Нет горизонтального скролла и корневая высота соответствует 100dvh / viewport
      const layout = await page.evaluate(() => {
        const doc = document.documentElement;
        const root = document.getElementById("root");
        const first = root?.firstElementChild;
        const rootRect = first ? first.getBoundingClientRect() : null;
        return {
          scrollWidth: doc.scrollWidth,
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          rootHeight: rootRect ? Math.round(rootRect.height) : 0,
        };
      });
      expect(layout.scrollWidth, `${vp.name}: горизонтальный скролл`).toBeLessThanOrEqual(layout.innerWidth + 1);
      expect(layout.rootHeight, `${vp.name}: высота экрана 100dvh`).toBeLessThanOrEqual(layout.innerHeight + 2);

      // Все видимые интерактивные кнопки >= 44x44 px
      const smallButtons = await page.evaluate(() => {
        const bad = [];
        for (const btn of document.querySelectorAll("button")) {
          if (!btn.getClientRects().length) continue;
          const style = getComputedStyle(btn);
          if (style.visibility === "hidden" || style.opacity === "0") continue;
          const rect = btn.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (rect.width < 43.5 || rect.height < 43.5) {
            bad.push({
              label: btn.getAttribute("aria-label") || btn.textContent?.trim().slice(0, 30) || btn.dataset.testid || "button",
              w: Math.round(rect.width),
              h: Math.round(rect.height),
            });
          }
        }
        return bad;
      });
      expect(smallButtons, `${vp.name}: кнопки < 44x44`).toEqual([]);

      // Проверка input >= 16px (защита от автозума iOS) — открываем профиль/вход на 390x844
      if (vp.name === "390x844") {
        const profileNav = page.getByRole("navigation").getByRole("button", { name: /Профиль/i });
        await expect(profileNav).toBeVisible();
        await profileNav.click();
        const loginBtn = page.getByRole("button", { name: /СОЗДАТЬ ПРОФИЛЬ \/ ВОЙТИ|Войти в аккаунт/i });
        await expect(loginBtn).toBeVisible();
        await loginBtn.click();
        await expect(page.locator("input:visible").first()).toBeVisible();
        const inputSizes = await page.evaluate(() =>
          [...document.querySelectorAll("input, textarea")]
            .filter((el) => el.getClientRects().length > 0 && el.type !== "checkbox" && el.type !== "radio")
            .map((el) => ({
              placeholder: el.getAttribute("placeholder") || el.type,
              fontSize: parseFloat(getComputedStyle(el).fontSize),
            }))
        );
        expect(inputSizes.length).toBeGreaterThan(0);
        for (const inp of inputSizes) {
          expect(inp.fontSize, `input ${inp.placeholder} < 16px`).toBeGreaterThanOrEqual(16);
        }
      }

      expect(errors, `${vp.name}: console/page errors`).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test("PWA — ход в локальной дуэли после перезагрузки без сети", async ({ page, context }) => {
  await routeLocalOnly(context);
  await page.goto("./");
  await enterLobby(page);
  await page.evaluate(async () => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  await context.setOffline(true);
  const response = await page.reload();
  expect(response.fromServiceWorker()).toBe(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);

  await enterLobby(page);
  const button = (name) => page.getByRole("button", { name });
  await button(/ОДИНОЧНАЯ ИГРА/i).click();
  await button(/Очная ставка/i).first().click();
  await button(/НАЧАТЬ ИГРУ/i).click();
  await button(/Начать операцию/i).click();
  await button(/Задать вопрос/i).click();
  const catalog = page.getByRole("dialog").filter({ hasText: "Каталог вопросов" });
  await catalog.getByText("Это женщина?", { exact: true }).click();
  await catalog.getByRole("button", { name: /Задать|Подтвердить/i }).click();
  await expect(catalog).toHaveCount(0);
  await button(/^Досье$/).click();
  await expect(page.getByRole("dialog").getByText(/Кандидаты:/)).toHaveText(/Кандидаты: (12|13) из 25/);
});
