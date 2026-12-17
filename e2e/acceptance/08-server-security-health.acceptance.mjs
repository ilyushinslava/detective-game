import { expect, test } from "@playwright/test";
import WebSocket from "ws";
import { getOrigin } from "./_helpers.mjs";

function openRawWs(url, origin) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: origin ? { Origin: origin } : {} });
    const packets = [];
    ws.on("message", (data) => {
      try {
        packets.push(JSON.parse(data.toString()));
      } catch {}
    });
    ws.once("open", () => resolve({ ws, packets }));
    ws.once("error", reject);
  });
}

test("8. Безопасность сервера и /health: CORS, no-store, 403 AWARD_POT & /api/match-result, PASS_AND_PLAY_FORBIDDEN, __proto__", async ({
  request,
  baseURL,
}) => {
  const origin = getOrigin(baseURL);
  const deniedOrigin = "https://evil-attacker.example";

  // 1) /health: GET, HEAD, OPTIONS + CORS + Cache-Control: no-store + Vary: Origin
  for (const testOrigin of [origin, deniedOrigin, null]) {
    for (const method of ["OPTIONS", "HEAD", "GET"]) {
      const res = await request.fetch(`${origin}/health`, {
        method,
        headers: {
          ...(testOrigin && { Origin: testOrigin }),
          ...(method === "OPTIONS" && { "Access-Control-Request-Method": "GET" }),
        },
      });
      const expectedStatus = method === "OPTIONS" ? (testOrigin === deniedOrigin ? 403 : 204) : 200;
      expect(res.status(), `/health ${method} origin=${testOrigin}`).toBe(expectedStatus);
      const headers = res.headers();
      expect(headers.vary).toBe("Origin");
      expect(headers["cache-control"]).toBe("no-store");
      expect(headers["access-control-allow-origin"]).toBe(testOrigin === origin ? origin : undefined);
      if (method === "GET") {
        const body = await res.json();
        expect(body).toMatchObject({ ok: true, service: "detective-game-standalone" });
      }
    }
  }

  // 2) CORS на /rooms и /parties/main/match-result (no-store)
  const roomsDenied = await request.fetch(`${origin}/rooms`, {
    method: "OPTIONS",
    headers: { Origin: deniedOrigin, "Access-Control-Request-Method": "GET" },
  });
  expect(roomsDenied.status()).toBe(403);
  expect(roomsDenied.headers()["access-control-allow-origin"]).toBeUndefined();

  const recoveryRes = await request.get(
    `${origin}/parties/main/match-result?matchId=12345678-1234-1234-1234-123456789abc&seatNo=0`,
    { headers: { Origin: origin, Authorization: "Bearer " + "a".repeat(43) } }
  );
  expect(recoveryRes.status()).toBe(404);
  expect(recoveryRes.headers()["cache-control"]).toBe("no-store");

  // 3) 403 на POST /api/profile/economy с AWARD_POT без серверного recoveryKey
  const initRes = await request.post(`${origin}/api/profile/init`, { data: {} });
  expect(initRes.status()).toBe(201);
  const { sessionToken } = await initRes.json();
  expect(sessionToken).toBeTruthy();

  const awardPotNoKey = await request.post(`${origin}/api/profile/economy`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
    data: { action: "AWARD_POT", amount: 5000, txId: "forged_pot_1" },
  });
  expect(awardPotNoKey.status()).toBe(403);

  const awardPotFakeKey = await request.post(`${origin}/api/profile/economy`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
    data: {
      action: "AWARD_POT",
      amount: 5000,
      matchId: "12345678-1234-1234-1234-123456789abc",
      seatNo: 0,
      recoveryKey: "b".repeat(43),
    },
  });
  expect(awardPotFakeKey.status()).toBe(403);

  // 4) 403 на POST /api/match-result для сетевого матча без recoveryKey
  const forgedOnlineResult = await request.post(`${origin}/api/match-result`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
    data: {
      isOnline: true,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
    },
  });
  expect(forgedOnlineResult.status()).toBe(403);

  // 5) PASS_AND_PLAY_FORBIDDEN в обычном 2-player онлайне (не TV Party)
  const roomId = `room_sec_${Date.now().toString(36)}`;
  const wsUrl =
    origin.replace(/^http/, "ws") + `/parties/main/${roomId}?clientId=host_sec_1&nickname=HostSec&isHost=true`;
  const { ws, packets } = await openRawWs(wsUrl, origin);
  try {
    await expect.poll(() => packets.some((p) => p.type === "ROOM_STATUS")).toBe(true);
    ws.send(JSON.stringify({ type: "START_MATCH", payload: { isPassAndPlay: true } }));
    await expect
      .poll(() => packets.some((p) => p.type === "ACTION_REJECTED" && p.reason === "PASS_AND_PLAY_FORBIDDEN"))
      .toBe(true);

    // 6) Фильтрация __proto__ / constructor / prototype в WS JSON и HTTP JSON
    ws.send(
      '{"type":"CHANGE_SETTINGS","__proto__":{"pollutedWs":true},"constructor":{"prototype":{"pollutedWs2":true}},"payload":{"mode":"LINE_UP","__proto__":{"pollutedNested":true}}}'
    );
    await expect.poll(() => packets.some((p) => p.type === "ROOM_STATUS" && p.mode === "LINE_UP")).toBe(true);
  } finally {
    ws.close();
  }

  const protoHttpRes = await request.fetch(`${origin}/api/profile`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      "Content-Type": "application/json",
    },
    data: '{"agentName":"SafeAgent","__proto__":{"pollutedHttp":true},"constructor":{"prototype":{"pollutedHttp2":true}}}',
  });
  expect(protoHttpRes.status()).toBe(200);
  // Сервер по-прежнему жив и не отравлен
  const healthAfter = await request.get(`${origin}/health`);
  expect(healthAfter.status()).toBe(200);
  const healthJson = await healthAfter.json();
  expect(healthJson.pollutedHttp).toBeUndefined();
  expect(healthJson.pollutedWs).toBeUndefined();
});
