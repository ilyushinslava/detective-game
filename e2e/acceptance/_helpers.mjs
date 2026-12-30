import { expect } from "@playwright/test";

export const LOCAL_HOST = "127.0.0.1";

export async function routeLocalOnly(target) {
  await target.route("**/*", (route) => {
    const hostname = new URL(route.request().url()).hostname;
    return hostname === LOCAL_HOST || hostname === "localhost" ? route.continue() : route.abort();
  });
  await target.route(
    /^https?:\/\/gc\.kis\.v2\.scr\.kaspersky-labs\.com\/[^/]+\/main\.js(?:\?.*)?$/,
    (route) => route.fulfill({ contentType: "application/javascript", body: "" })
  );
  await target.route(
    /^https?:\/\/telegram\.org\/js\/telegram-web-app\.js(?:\?.*)?$/,
    (route) => route.fulfill({ contentType: "application/javascript", body: "" })
  );
}

export async function mockLocalProfileInit(target) {
  await target.route("**/api/profile/init", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    let body = {};
    try {
      body = route.request().postDataJSON() || {};
    } catch {
      body = {};
    }
    const playerId = body.playerId || `e2e_${Math.random().toString(36).slice(2, 10)}`;
    const agentName = body.agentName || body.nickname || "Агент";
    const avatarId = body.avatarId || body.avatar || "detective_1";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        storageMode: "local_sqlite",
        isAnonymous: true,
        sessionToken: `e2e_tok_${playerId}`,
        user: {
          id: playerId,
          is_anonymous: true,
          user_metadata: {
            agent_name: agentName,
          },
        },
        profile: {
          id: playerId,
          playerId,
          agentName,
          avatarId,
          coins: 0,
          unlockedSkins: [],
          stats: { wins: 0, losses: 0, matches: 0 },
        },
      }),
    });
  });
}

export async function installSocketHook(contextOrPage) {
  await contextOrPage.addInitScript(() => {
    const NativeWS = window.WebSocket;
    window.__e2eSockets = [];
    window.WebSocket = function WrappedWebSocket(url, protocols) {
      const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
      window.__e2eSockets.push(ws);
      return ws;
    };
    window.WebSocket.prototype = NativeWS.prototype;
    Object.assign(window.WebSocket, NativeWS);
  });
}

export async function sendOverRoomSocket(page, packet) {
  await page.evaluate((payload) => {
    const sockets = (window.__e2eSockets || []).filter(
      (ws) => ws && ws.readyState === WebSocket.OPEN && String(ws.url).includes("/parties/main/")
    );
    const active = sockets.at(-1);
    if (!active) throw new Error("Активный WebSocket комнаты не найден");
    active.send(JSON.stringify(payload));
  }, packet);
}

export function attachRedFlagGuards(page, errors, label = "page") {
  page.on("pageerror", (error) => {
    errors.push(`${label} [pageerror]: ${error.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const loc = msg.location()?.url ? ` (${msg.location().url.split("?")[0]})` : "";
      errors.push(`${label} [console.error]: ${msg.text()}${loc}`);
    }
  });
}

export async function assertNoStuckLoaders(page, label = "page") {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const spinners = [...document.querySelectorAll(".animate-spin, [role='status'][aria-busy='true']")];
          return spinners.filter((el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.opacity !== "0";
          }).length;
        }),
      { timeout: 6_000, message: `${label}: обнаружен зависший индикатор загрузки` }
    )
    .toBe(0);
}

export async function enterLobby(page) {
  const splash = page.getByText(/Нажмите в любом месте|Коснитесь, чтобы войти/).filter({ visible: true }).first();
  await expect(splash).toBeVisible({ timeout: 10_000 });
  await splash.click();
}

export function getOrigin(baseURL) {
  return new URL(baseURL).origin;
}
