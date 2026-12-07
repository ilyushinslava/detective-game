import { expect, test } from "@playwright/test";

const endpoint = "http://127.0.0.1:17399/parties/matchmaker/default?action=status";

test("браузер читает статус матчмейкера после preflight с заголовком восстановления", async ({ page, request }) => {
  await page.goto("./");
  const origin = new URL(page.url()).origin;
  const preflight = await request.fetch(endpoint, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-match-recovery-key",
    },
  });
  expect(preflight.status()).toBe(204);
  expect(preflight.headers()["access-control-allow-origin"]).toBe(origin);
  expect(preflight.headers()["access-control-allow-headers"]).toContain("X-Match-Recovery-Key");

  const result = await page.evaluate(async (url) => {
    const response = await fetch(url, { headers: { "X-Match-Recovery-Key": "test-key" } });
    return { status: response.status, body: await response.json() };
  }, endpoint);

  expect(result).toEqual({ status: 200, body: { ok: true, queueLength: 0, tickets: [] } });
});

test("Standalone не разрешает читать статус с чужого origin и отвечает клиентам без Origin", async ({ request }) => {
  const origin = "https://denied.example";
  const preflight = await request.fetch(endpoint, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-match-recovery-key",
    },
  });
  expect(preflight.status()).toBe(403);
  expect(preflight.headers()["access-control-allow-origin"]).toBeUndefined();

  for (const headers of [{ Origin: origin }, {}]) {
    const response = await request.get(endpoint, { headers });
    expect(response.status()).toBe(200);
    expect(response.headers()["access-control-allow-origin"]).toBeUndefined();
  }
});
