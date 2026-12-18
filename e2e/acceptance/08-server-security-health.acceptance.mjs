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

  // 4b) Реальный завершённый матч -> /api/match-result (200) -> повторная выплата банка AWARD_POT отклоняется (403)
  const potRoomId = `room_pot_${Date.now().toString(36)}`;
  const wsBase = origin.replace(/^http/, "ws");
  const potHost = await openRawWs(
    `${wsBase}/parties/main/${potRoomId}?clientId=host_pot_1&nickname=HostPot&isHost=true`,
    origin
  );
  const potGuest = await openRawWs(
    `${wsBase}/parties/main/${potRoomId}?clientId=guest_pot_2&nickname=GuestPot`,
    origin
  );
  try {
    await expect.poll(() => potHost.packets.some((p) => p.type === "ROOM_STATUS")).toBe(true);
    await expect
      .poll(() => Object.keys(potHost.packets.findLast((p) => p.type === "ROOM_STATUS")?.players || {}).length)
      .toBe(2);

    await expect.poll(() => potHost.packets.some((p) => p.type === "MATCH_IDENTITY_REQUEST")).toBe(true);
    const idReq = potHost.packets.findLast((p) => p.type === "MATCH_IDENTITY_REQUEST");
    potHost.ws.send(JSON.stringify({ type: "MATCH_IDENTITY", round: idReq.round, token: sessionToken }));
    await expect
      .poll(() => potHost.packets.some((p) => p.type === "MATCH_IDENTITY_STATUS" && p.status === "verified"))
      .toBe(true);

    potHost.ws.send(JSON.stringify({ type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } }));
    await expect
      .poll(() => potHost.packets.some((p) => p.type === "ROOM_STATUS" && p.mode === "LINE_UP"))
      .toBe(true);

    potHost.ws.send(JSON.stringify({ type: "START_MATCH" }));
    await expect.poll(() => potHost.packets.some(p =>
      p.type === "ACTION_REJECTED" && p.reason === "INVALID_PHASE")).toBe(true);
    potHost.ws.send(JSON.stringify({ type: "PLAYER_READY" }));
    potGuest.ws.send(JSON.stringify({ type: "PLAYER_READY" }));
    await expect
      .poll(() => potHost.packets.some((p) => p.type === "ROOM_STATUS" && p.status === "PLAYING"))
      .toBe(true);
    await expect
      .poll(() => potGuest.packets.some((p) => p.type === "ROOM_STATUS" && p.status === "PLAYING"))
      .toBe(true);

    const hostSnap = potHost.packets.findLast((p) => p.type === "STATE_SNAPSHOT" || p.type === "STATE_UPDATE");
    const guestSnap = potGuest.packets.findLast((p) => p.type === "STATE_SNAPSHOT" || p.type === "STATE_UPDATE");
    const activeClient = hostSnap.role === hostSnap.state.currentTurn ? potHost : potGuest;
    const otherSnap = activeClient === potHost ? guestSnap : hostSnap;
    const targetSecretId = otherSnap.state.killerSecretId || otherSnap.state.detectiveSecretId;
    expect(targetSecretId).toBeTruthy();

    activeClient.ws.send(JSON.stringify({ type: "DUEL_ACCUSE", payload: { targetId: targetSecretId } }));
    await expect
      .poll(() => potHost.packets.some((p) => p.type === "MATCH_RECOVERY" && p.matchId && p.key))
      .toBe(true);

    const hostRecovery = potHost.packets.find((p) => p.type === "MATCH_RECOVERY");
    const claimMatchResultRes = await request.post(`${origin}/api/match-result`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        "X-Match-Recovery-Key": hostRecovery.key,
      },
      data: {
        matchId: hostRecovery.matchId,
        seatNo: hostRecovery.seatNo,
      },
    });
    expect(claimMatchResultRes.status()).toBe(200);
    const claimJson = await claimMatchResultRes.json();
    expect(claimJson.ok).toBe(true);

    const doubleAwardRes = await request.post(`${origin}/api/profile/economy`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        "X-Match-Recovery-Key": hostRecovery.key,
      },
      data: {
        action: "AWARD_POT",
        amount: 500,
        matchId: hostRecovery.matchId,
        seatNo: hostRecovery.seatNo,
      },
    });
    expect(doubleAwardRes.status()).toBe(403);
  } finally {
    potHost.ws.close();
    potGuest.ws.close();
  }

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
