import { expect, test } from "@playwright/test";

const backend = "http://127.0.0.1:17399";
const allowedOrigin = "http://127.0.0.1:17317";
const deniedOrigin = "https://denied.example";
const recoveryQuery = "?matchId=12345678-1234-1234-1234-123456789abc&seatNo=0";
const recoveryKey = "a".repeat(43);
const routes = [
  { path: "/rooms", status: 200, body: [] },
  { path: "/parties/lobby/default?action=resolve&pin=missing", status: 404, error: "ROOM_NOT_FOUND" },
  { path: "/party/main/resolve?pin=missing", status: 404, error: "ROOM_NOT_FOUND" },
  { path: "/party/main?action=verify_morse&roomCode=missing&morse=...", status: 400, error: "INVALID_MORSE_CODE" },
  { path: "/parties/main/match-result" + recoveryQuery, status: 404, recovery: true,
    headers: { Authorization: "Bearer " + recoveryKey } },
  { path: "/parties/main/match-result/claim" + recoveryQuery, method: "POST", status: 401, recovery: true,
    headers: { "X-Match-Recovery-Key": recoveryKey }, body: { status: "invalid" } },
];

for (const route of routes) {
  test(`Standalone HTTP сохраняет CORS и ответ обработчика для ${route.path.split("?")[0]} (${route.error ?? route.status})`, async ({ request }) => {
    const url = backend + route.path;
    for (const [origin, status] of [[allowedOrigin, 204], [deniedOrigin, 403], [null, 204]]) {
      const preflight = await request.fetch(url, {
        method: "OPTIONS",
        headers: {
          ...(origin && { Origin: origin }),
          "Access-Control-Request-Method": route.method ?? "GET",
          "Access-Control-Request-Headers": "authorization,x-match-recovery-key",
        },
      });
      expect(preflight.status()).toBe(status);
      expect(preflight.headers()["access-control-allow-origin"]).toBe(origin === allowedOrigin ? origin : undefined);
      if (origin === allowedOrigin) {
        expect(preflight.headers().vary).toBe("Origin");
        expect(preflight.headers()["access-control-allow-methods"]).toContain(route.method ?? "GET");
        expect(preflight.headers()["access-control-allow-headers"]).toContain("Authorization");
        expect(preflight.headers()["access-control-allow-headers"]).toContain("X-Match-Recovery-Key");
        expect(preflight.headers()["access-control-max-age"]).toBe("600");
      }

      const response = await request.fetch(url, {
        method: route.method ?? "GET",
        headers: { ...route.headers, ...(origin && { Origin: origin }) },
      });
      expect(response.status()).toBe(route.status);
      expect(response.headers()["access-control-allow-origin"]).toBe(origin === allowedOrigin ? origin : undefined);
      expect(response.headers()["content-type"]).toContain("application/json");
      if (origin === allowedOrigin) expect(response.headers().vary).toBe("Origin");
      if (route.recovery) expect(response.headers()["cache-control"]).toBe("no-store");
      if (route.error) expect(await response.json()).toMatchObject({ error: route.error });
      if (route.body) expect(await response.json()).toEqual(route.body);
    }
  });
}

test("/health сохраняет CORS для GET, HEAD и OPTIONS", async ({ request }) => {
  for (const origin of [allowedOrigin, deniedOrigin, null]) {
    for (const method of ["OPTIONS", "HEAD", "GET"]) {
      const response = await request.fetch(backend + "/health", {
        method,
        headers: {
          ...(origin && { Origin: origin }),
          ...(method === "OPTIONS" && { "Access-Control-Request-Method": "HEAD" }),
        },
      });
      const preflightStatus = origin === deniedOrigin ? 403 : 204;
      expect(response.status()).toBe(method === "OPTIONS" ? preflightStatus : 200);
      const headers = response.headers();
      expect(headers.vary).toBe("Origin");
      expect(headers["cache-control"]).toBe("no-store");
      expect(headers["access-control-allow-origin"]).toBe(origin === allowedOrigin ? origin : undefined);
      if (origin === allowedOrigin) expect(headers["access-control-allow-methods"]).toBe("GET, HEAD, OPTIONS");
      if (method === "GET") {
        expect(await response.json()).toMatchObject({ ok: true, service: "detective-game-standalone" });
      } else {
        expect(await response.text()).toBe("");
      }
    }
  }
});

test("OPTIONS неизвестного HTTP-маршрута сохраняет 404", async ({ request }) => {
  for (const origin of [allowedOrigin, deniedOrigin, null]) {
    const response = await request.fetch(backend + "/unknown", {
      method: "OPTIONS",
      headers: origin ? { Origin: origin, "Access-Control-Request-Method": "GET" } : {},
    });
    expect(response.status()).toBe(404);
    expect(response.headers()["access-control-allow-origin"]).toBeUndefined();
    expect(await response.json()).toEqual({ error: "Not Found" });
  }
});
