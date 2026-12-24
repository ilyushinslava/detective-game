import { spawn } from "node:child_process";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { expect, test } from "@playwright/test";

test("Standalone keeps verified and claimed seats through reconnect and process restart", async ({ browser }, testInfo) => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const key = { ...publicKey.export({ format: "jwk" }), kid: "local", alg: "ES256", use: "sig" };
  const auth = createServer((req, res) => {
    if (req.url !== "/auth/v1/.well-known/jwks.json") return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ keys: [key] }));
  });
  await new Promise((resolve) => auth.listen(0, "127.0.0.1", resolve));
  const authOrigin = `http://127.0.0.1:${auth.address().port}`;
  const profileA = randomUUID();
  const profileB = randomUUID();
  const token = (sub) => {
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const data = `${encode({ alg: "ES256", kid: key.kid })}.${encode({
      iss: `${authOrigin}/auth/v1`, aud: "authenticated", role: "authenticated",
      is_anonymous: false, sub, exp: Math.floor(Date.now() / 1000) + 600,
    })}`;
    return `${data}.${sign("sha256", Buffer.from(data), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  const workers = [];
  const contexts = [];
  const start = async () => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", `
      const { server } = await import("./server-standalone.mjs");
      server.listen(0, "127.0.0.1", () => process.send(server.address().port));
    `], {
      stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: { ...process.env, NODE_ENV: "test", MATCH_RESULTS_DB_PATH: testInfo.outputPath("identity.sqlite"),
        STANDALONE_SUPABASE_URL: authOrigin, STANDALONE_SUPABASE_PUBLIC_KEY: "sb_publishable_isolated_test",
        STANDALONE_SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.test" },
    });
    workers.push(child);
    const [port] = await Promise.race([
      once(child, "message"),
      once(child, "exit").then(([code]) => { throw new Error(`Standalone exited with ${code}`); }),
    ]);
    return { child, origin: `http://127.0.0.1:${port}` };
  };
  const connect = (page, id, host, reconnect = "") => page.evaluate(({ id, host, reconnect }) => {
    window.packets = [];
    window.socket = new WebSocket(`ws://${location.host}/party/identity?${new URLSearchParams({
      clientId: id, isHost: String(host), nickname: id, authToken: reconnect,
    })}`);
    window.socket.addEventListener("message", (event) => window.packets.push(JSON.parse(event.data)));
  }, { id, host, reconnect });
  const packet = async (page, type) => {
    await expect.poll(() => page.evaluate((type) => window.packets.some((message) => message.type === type), type)).toBe(true);
    return page.evaluate((type) => window.packets.findLast((message) => message.type === type), type);
  };
  const send = (page, message) => page.evaluate((message) => window.socket.send(JSON.stringify(message)), message);

  try {
    const running = await start();
    contexts.push(await browser.newContext(), await browser.newContext());
    const [host, guest] = await Promise.all(contexts.map((context) => context.newPage()));
    await Promise.all([host.goto(`${running.origin}/rooms`), guest.goto(`${running.origin}/rooms`)]);
    await connect(host, "Host", true);
    const { round } = await packet(host, "MATCH_IDENTITY_REQUEST");
    const { authToken } = await packet(host, "AUTH_TOKEN");
    await connect(guest, "Guest", false);
    await packet(guest, "AUTH_TOKEN");
    await send(host, { type: "MATCH_IDENTITY", round, token: token(profileA), profileId: profileB });
    expect(await packet(host, "MATCH_IDENTITY_STATUS")).toMatchObject({ status: "verified", round });
    await send(host, { type: "PLAYER_READY" });
    await send(guest, { type: "PLAYER_READY" });
    const hostSeat = await packet(host, "MATCH_RECOVERY");
    const guestSeat = await packet(guest, "MATCH_RECOVERY");

    await connect(host, "Reconnected", true, authToken);
    expect(await packet(host, "MATCH_RECOVERY")).toEqual(hostSeat);
    await send(host, { type: "MATCH_IDENTITY", round, token: token(profileB) });
    await send(guest, { type: "PLAYER_LEFT_EXPLICIT" });
    await packet(host, "OPPONENT_LEFT");
    const closed = once(running.child, "exit");
    running.child.kill();
    await closed;

    const restarted = await start();
    const path = (seat) => `/parties/main/match-result?matchId=${seat.matchId}&seatNo=${seat.seatNo}`;
    const recover = (seat) => contexts[0].request.get(restarted.origin + path(seat), {
      headers: { Authorization: `Bearer ${seat.key}` },
    });
    const claim = (seat, profile) => contexts[0].request.post(restarted.origin + path(seat).replace("match-result?", "match-result/claim?"), {
      headers: { Authorization: `Bearer ${token(profile)}`, "X-Match-Recovery-Key": seat.key },
    });
    expect(await (await recover(hostSeat)).json()).toMatchObject({ seat: { profileId: profileA } });
    expect((await (await recover(guestSeat)).json()).seat.profileId).toBeUndefined();
    expect((await claim(hostSeat, profileB)).status()).toBe(409);
    const claims = await Promise.all([claim(guestSeat, profileA), claim(guestSeat, profileB)]);
    expect(claims.map((response) => response.status()).sort()).toEqual([200, 409]);
    const winner = claims[0].status() === 200 ? profileA : profileB;
    expect(await (await claim(guestSeat, winner)).json()).toEqual({ status: "already_bound" });
    expect(await (await recover(guestSeat)).json()).toMatchObject({ seat: { profileId: winner } });
  } finally {
    for (const child of workers) if (child.exitCode === null && child.signalCode === null) child.kill();
    await Promise.all(contexts.map((context) => context.close()));
    await new Promise((resolve) => auth.close(resolve));
  }
});
