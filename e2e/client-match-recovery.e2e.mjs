import { once } from "node:events";
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { spawn } from "node:child_process";
import { expect, test } from "@playwright/test";

const childScript = `
  const { server, rooms } = await import("./server-standalone.mjs");
  server.listen(Number(process.env.RECOVERY_TEST_PORT), "127.0.0.1", () => process.send(server.address().port));
  process.on("message", roomId => {
    const game = rooms.get(roomId).server;
    const winner = Object.values(game.state.players)[0].role;
    game.finishMatch({ ...game.state.gameState, winner, matchPot: 500 }, "GAME_COMPLETED", () => {
      process.exit(0);
    });
  });
`;

test("восстанавливает оба места после выхода Chrome и перезапуска Standalone, включая две вкладки", async ({
  browser,
  browserName,
  playwright,
  channel,
}, testInfo) => {
  test.setTimeout(120_000);
  const workers = [];
  const contexts = [];
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const publicJwk = { ...publicKey.export({ format: "jwk" }), kid: "local", alg: "ES256", use: "sig" };
  const authServer = createServer((request, response) => {
    if (request.url !== "/auth/v1/.well-known/jwks.json") return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ keys: [publicJwk] }));
  });
  await new Promise(resolve => authServer.listen(0, "127.0.0.1", resolve));
  const authOrigin = "http://127.0.0.1:" + authServer.address().port;
  const profileId = randomUUID();
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = encode({ alg: "ES256", kid: publicJwk.kid }) + "." + encode({
    iss: authOrigin + "/auth/v1", aud: "authenticated", role: "authenticated", sub: profileId,
    is_anonymous: false, exp: Math.floor(Date.now() / 1000) + 600,
  });
  const token = payload + "." + sign("sha256", Buffer.from(payload), {
    key: privateKey, dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  const start = async (port = 0) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", childScript], {
      stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: {
        ...process.env,
        NODE_ENV: "test",
        RECOVERY_TEST_PORT: String(port),
        MATCH_RESULTS_DB_PATH: testInfo.outputPath("results.sqlite"),
        STANDALONE_SUPABASE_URL: authOrigin,
        STANDALONE_SUPABASE_PUBLIC_KEY: "sb_publishable_isolated_test",
        STANDALONE_SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.test",
      },
    });
    workers.push(child);
    const [bound] = await Promise.race([
      once(child, "message"),
      once(child, "exit").then(([code]) => { throw Error("Standalone exited with " + code); }),
    ]);
    return { child, port: bound };
  };

  const profilePath = testInfo.outputPath("chrome-profile");
  const openPersistent = async () => {
    const context = await playwright[browserName].launchPersistentContext(profilePath, {
      channel, headless: true, serviceWorkers: "block",
    });
    contexts.push(context);
    await context.route("**/*", route =>
      new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort()
    );
    return context;
  };
  const prepare = async (page, baseURL, index) => {
    await page.goto(new URL("e2e/fixtures/match-recovery.html", baseURL).href);
    await page.evaluate(async (index) => {
      const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
      partyService.setMatchIdentityToken(null);
      partyService.connect("recovery-browser", "Agent" + index, index === 0, "MANIAC_VS_OPERATIVE", undefined, "PLAYER");
    }, index);
    await expect.poll(() => page.evaluate(() =>
      sessionStorage.getItem("crime_city_auth_recovery-browser") !== null
    )).toBe(true);
  };

  const pending = page => page.evaluate(async () => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open("crime_city_match_recovery", 1);
      request.onsuccess = () => resolve(request.result);
      request.onupgradeneeded = () => request.result.createObjectStore("seats");
    });
    try {
      return await new Promise(resolve => {
        const request = db.transaction("seats").objectStore("seats").getAll();
        request.onsuccess = () => resolve(request.result.map(seat => ({
          matchId: seat.matchId,
          seatNo: seat.seatNo,
          recovered: Boolean(seat.result),
        })));
      });
    } finally {
      db.close();
    }
  });

  const recover = page => page.evaluate(async () => {
    const { recoverPendingMatches, listRecoveredMatches } = await import("/detective-game/src/utils/matchRecovery.ts");
    await recoverPendingMatches();
    return listRecoveredMatches(null);
  });

  let frontend;
  try {
    const running = await start();
    // WebSocket и восстановление после перезапуска должны использовать один доверенный шлюз.
    const { createServer: createViteServer } = await import("vite");
    frontend = await createViteServer({
      configFile: "e2e/vite.config.mjs",
      base: "/detective-game/",
      cacheDir: testInfo.outputPath("vite-cache"),
      server: { host: "127.0.0.1", port: 0 },
      define: {
        "import.meta.env.VITE_WS_GATEWAY": JSON.stringify("http://127.0.0.1:" + running.port),
        "import.meta.env.VITE_SUPABASE_URL": '""',
        "import.meta.env.VITE_SUPABASE_ANON_KEY": '""',
      },
    });
    await frontend.listen();
    const baseURL = frontend.resolvedUrls.local[0];
    const hostContext = await openPersistent();
    const guestContext = await browser.newContext();
    contexts.push(guestContext);
    await guestContext.route("**/*", route =>
      new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort()
    );
    const host = hostContext.pages()[0];
    const guest = await guestContext.newPage();
    await prepare(host, baseURL, 0);
    await prepare(guest, baseURL, 1);
    await Promise.all([host, guest].map(page => page.evaluate(async () => {
      const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
      partyService.sendAction({ type: "PLAYER_READY" });
    })));
    await expect.poll(() => pending(host)).toHaveLength(1);
    await expect.poll(() => pending(guest)).toHaveLength(1);
    const [hostSeat] = await pending(host);
    const [guestSeat] = await pending(guest);
    expect(hostSeat).toEqual({ matchId: guestSeat.matchId, seatNo: 0, recovered: false });
    expect(guestSeat).toMatchObject({ seatNo: 1, recovered: false });

    const exited = once(running.child, "exit");
    running.child.send("recovery-browser");
    expect(await exited).toEqual([0, null]);
    await hostContext.close();

    const restarted = await start(running.port);
    expect(restarted.port).toBe(running.port);
    const restored = await openPersistent();
    const first = restored.pages()[0];
    const second = await restored.newPage();
    for (const page of [first, second]) {
      await page.goto(baseURL);
    }
    const [firstResult, secondResult, guestResult] = await Promise.all([recover(first), recover(second), recover(guest)]);
    expect(firstResult).toEqual(secondResult);
    expect(firstResult).toHaveLength(1);
    expect(firstResult[0]).toMatchObject({ matchId: hostSeat.matchId, matchPot: 0, seat: { seatNo: 0, outcome: "win" } });
    expect(guestResult).toHaveLength(1);
    expect(guestResult[0]).toMatchObject({ matchId: guestSeat.matchId, seat: { seatNo: 1, outcome: "loss" } });
    expect(await recover(first)).toEqual(firstResult);
    expect(await recover(second)).toEqual(firstResult);

    const claimed = await first.evaluate(async ({ matchId, profileId, token, otherProfile }) => {
      const { claimGuestMatch, listRecoveredMatches } = await import("/detective-game/src/utils/matchRecovery.ts");
      const before = await listRecoveredMatches(profileId);
      const success = await claimGuestMatch(matchId, 0, token);
      return {
        before,
        success,
        guest: await listRecoveredMatches(null),
        owner: await listRecoveredMatches(profileId),
        other: await listRecoveredMatches(otherProfile),
      };
    }, { matchId: hostSeat.matchId, profileId, token, otherProfile: randomUUID() });
    expect(claimed).toMatchObject({ before: [], success: true, guest: [], other: [] });
    expect(claimed.owner).toHaveLength(1);
    expect(claimed.owner[0]).toMatchObject({ seat: { profileId, seatNo: 0 } });
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()));
    await frontend?.close();
    for (const child of workers) {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
    await new Promise(resolve => authServer.close(resolve));
  }
});

test("поднимает все ожидающие итоги при возвращении сети", async ({ page, baseURL }) => {
  const matchIds = Array.from({ length: 12 }, () => randomUUID());
  let online = false;
  await page.context().route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname !== "/parties/main/match-result") return route.continue();
    if (!online) return route.abort("internetdisconnected");
    return route.fulfill({ json: {
      matchId: url.searchParams.get("matchId"), mode: "MANIAC_VS_OPERATIVE",
      finishedAt: "2026-12-04T10:00:00Z", durationSeconds: 100,
      reason: "GAME_COMPLETED", winnerRole: "KILLER", matchPot: 500,
      seat: { seatNo: 0, role: "KILLER", outcome: "win" },
    } });
  });

  await page.goto(baseURL);
  await page.evaluate(async (matchIds) => {
    const { resolveGatewayEndpoints } = await import("/detective-game/src/config/gatewaySession.ts");
    const { httpProtocol, host } = resolveGatewayEndpoints();
    const endpoint = httpProtocol + "//" + host;
    const { rememberMatchSeat } = await import("/detective-game/src/utils/matchRecovery.ts");
    await Promise.allSettled(matchIds.map(matchId => rememberMatchSeat({
      endpoint, matchId, seatNo: 0, key: "a".repeat(43), guest: true,
    })));
  }, matchIds);

  const list = () => page.evaluate(async () => {
    const { listRecoveredMatches } = await import("/detective-game/src/utils/matchRecovery.ts");
    const results = await listRecoveredMatches(null);
    return results.map(match => match.matchId).sort();
  });
  expect(await list()).toEqual([]);
  online = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(list).toEqual(matchIds.sort());
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  expect(await list()).toEqual(matchIds);
});
