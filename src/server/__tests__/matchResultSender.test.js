// @vitest-environment node
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openMatchResultStore } from "../../../server-match-results.mjs";
import { createMatchResultSender, startMatchResultDelivery } from "../../../server-match-delivery.mjs";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const key = `test.${Buffer.from('{"role":"service_role"}').toString("base64url")}.synthetic`;
const profile = (seat) => `10000000-0000-0000-0000-00000000000${seat + 1}`;
let directory, path, store, db, rpc, url, requests, handle, workers, children;

const job = (id) => db.prepare("SELECT * FROM match_sync_jobs WHERE match_id = ?").get(id);
const waitFor = (condition) => vi.waitFor(() => expect(condition()).toBeTruthy(), { timeout: 5000, interval: 10 });
const reply = (res, value = "recorded", status = 200) =>
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));

function enqueue(overrides = {}) {
  const matchId = store.createMatchId();
  store.finalize({
    matchId, format: "standalone_online", mode: "MANIAC_VS_OPERATIVE",
    startedAt: "2026-12-04T10:00:00.000Z", finishedAt: "2026-12-04T10:01:00.000Z",
    durationSeconds: 60, reason: "GAME_COMPLETED", winnerRole: "KILLER",
    seats: ["KILLER", "DETECTIVE"].map((role, seatNo) => ({
      role, seatNo, outcome: seatNo === 0 ? "win" : "loss",
      profileId: profile(seatNo), keyHash: store.createCredentials().keyHash,
    })),
    ...overrides,
  });
  return matchId;
}

function start(queue = store, timeoutMs = 1000) {
  const sender = createMatchResultSender({ url, serviceRoleKey: key, timeoutMs });
  const stop = startMatchResultDelivery(queue, sender, { pollMs: 10 });
  workers.push(stop);
  return stop;
}

async function standalone(serviceRoleKey, storageEnv = { MATCH_RESULTS_DB_PATH: path }) {
  const child = spawn(process.execPath, ["server-standalone.mjs"], {
    env: { ...process.env, NODE_ENV: "development", PORT: "0", STANDALONE_HOST: "127.0.0.1",
      ...storageEnv, STANDALONE_SUPABASE_URL: url,
      STANDALONE_SUPABASE_PUBLIC_KEY: "", STANDALONE_SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  children.push({ child, closed });
  let log = "";
  child.stdout.on("data", (chunk) => { log += chunk; });
  child.stderr.on("data", (chunk) => { log += chunk; });
  await waitFor(() => log.match(/Running on port (\d+)/) || child.exitCode !== null);
  const port = log.match(/Running on port (\d+)/)?.[1];
  expect(port).toBeDefined();
  expect((await fetch(`http://127.0.0.1:${port}/rooms`)).ok).toBe(true);
  return { child, closed, log: () => log, health: `http://127.0.0.1:${port}/health` };
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), "match-local-rpc-"));
  path = join(directory, "results.sqlite");
  store = openMatchResultStore(path);
  db = new DatabaseSync(path);
  requests = [];
  workers = [];
  children = [];
  handle = reply;
  rpc = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() });
    handle(res);
  });
  rpc.listen(0, "127.0.0.1");
  await once(rpc, "listening");
  url = `http://127.0.0.1:${rpc.address().port}`;
});

afterEach(async () => {
  await Promise.all(workers.map((stop) => stop()));
  for (const { child, closed } of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await closed;
  }
  const closed = new Promise((resolve) => rpc.close(resolve));
  rpc.closeAllConnections();
  await closed;
  db.close();
  store.close();
  rmSync(directory, { recursive: true, force: true });
});

it("keeps GitHub Pages CORS on Amvera with a custom allowlist", async () => {
  const origin = "https://ilyushinslava.github.io";
  const { health } = await standalone("", {
    MATCH_DATA_DIR: join(directory, "volume"), MATCH_RESULTS_DB_PATH: "", PROFILE_DB_PATH: "",
    ALLOWED_ORIGINS: "https://other.example", PUBLIC_CLIENT_ORIGIN: origin,
  });
  for (const [path, method] of [["/health", "GET"], ["/api/profile/init", "POST"]]) {
    const url = new URL(path, health);
    const headers = { origin, "Access-Control-Request-Method": method,
      "Access-Control-Request-Headers": "content-type, authorization" };
    const preflight = await fetch(url, { method: "OPTIONS", headers });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(preflight.headers.get("Access-Control-Allow-Methods").split(", ")).toContain(method);
    expect(preflight.headers.get("Access-Control-Allow-Headers").toLowerCase().split(", "))
      .toEqual(expect.arrayContaining(["content-type", "authorization"]));
    const response = await fetch(url, { method, headers: { origin, "Content-Type": "application/json" },
      body: method === "POST" ? JSON.stringify({ playerId: "http_agent_01" }) : undefined });
    expect(response.ok).toBe(true);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    const denied = await fetch(url, { method: "OPTIONS", headers: { ...headers, origin: origin + ".invalid" } });
    expect(denied.status).toBe(403);
    expect(denied.headers.has("Access-Control-Allow-Origin")).toBe(false);
  }
});

it.each([
  ["results.sqlite", "match_results"],
  ["dossier.sqlite", "local_profiles"],
])("reports an unavailable %s on GET and HEAD /health", async (file, table) => {
  const dataDir = join(directory, "volume");
  const { health } = await standalone("", {
    MATCH_DATA_DIR: dataDir, MATCH_RESULTS_DB_PATH: "", PROFILE_DB_PATH: "",
  });
  const ready = await fetch(health);
  expect(ready.status).toBe(200);
  expect(await ready.json()).toMatchObject({ ok: true });
  const storage = new DatabaseSync(join(dataDir, file));
  try {
    storage.exec(`DROP TABLE ${table}`);
  } finally {
    storage.close();
  }
  const unavailable = await fetch(health);
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({ ok: false, status: "unavailable" });
  const head = await fetch(health, { method: "HEAD" });
  expect(head.status).toBe(503);
  expect(await head.text()).toBe("");
});

it.each([3, 4])("delivers all %i agent seats in order", async count => {
  const id = enqueue({ mode: "SECRET_SERVICE", winnerRole: "DETECTIVE",
    seats: Array.from({ length: count }, (_, seatNo) => ({
      seatNo, role: seatNo ? "DETECTIVE" : "KILLER", profileId: profile(seatNo),
      outcome: seatNo === count - 1 ? "win" : "loss", keyHash: store.createCredentials().keyHash,
    })).reverse() });
  start();
  await waitFor(() => job(id).status === "delivered");
  expect(requests[0].path).toBe("/rest/v1/rpc/record_trusted_agent_result");
  const payload = JSON.parse(job(id).payload);
  expect(payload.p_profiles).toEqual(Array.from({ length: count }, (_, i) => profile(i)));
  expect(payload.p_outcomes).toEqual([...Array(count - 1).fill("loss"), "win"]);
});

it("sends the frozen two-seat payload and leaves legacy results and future work local", async () => {
  const id = enqueue();
  const old = enqueue({ format: undefined, startedAt: undefined });
  const future = enqueue();
  db.prepare("UPDATE match_sync_jobs SET next_attempt_at = ? WHERE match_id = ?")
    .run(Date.now() + 60_000, future);
  start();
  await waitFor(() => job(id).status === "delivered");
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    path: "/rest/v1/rpc/record_trusted_match_result", body: job(id).payload,
    headers: { apikey: key, authorization: `Bearer ${key}` },
  });
  expect(JSON.parse(requests[0].body)).toMatchObject({
    p_match_id: id, p_profile_0: profile(0), p_profile_1: profile(1),
    p_outcome_0: "win", p_outcome_1: "loss",
  });
  expect(job(old)).toBeUndefined();
  expect(job(future).attempts).toBe(0);
});

it.each([
  [503, { message: "unavailable" }, "retryable_error", "HTTP_503"],
  [429, {}, "retryable_error", "HTTP_429"],
  [409, { code: "40001" }, "retryable_error", "40001"],
  [400, { code: "22023" }, "permanent_error", "22023"],
  [409, { code: "23505" }, "permanent_error", "23505"],
  [409, { code: "23503", message: "trusted_match_profile_missing" }, "retryable_error", "23503"],
  [409, { code: "23503" }, "permanent_error", "23503"],
  [200, { status: "unknown" }, "permanent_error", "RPC_CONTRACT"],
])("handles RPC HTTP %i with body %j", async (httpStatus, body, status, code) => {
  const id = enqueue();
  const payload = job(id).payload;
  handle = (res) => reply(res, body, httpStatus);
  start();
  await waitFor(() => job(id).status === status);
  const saved = job(id);
  expect(saved).toMatchObject({ payload, last_error_code: code, attempts: 1 });
  expect(db.prepare("SELECT match_id FROM match_results WHERE match_id = ?").get(id)).toBeDefined();
  if (status === "retryable_error") expect(saved.next_attempt_at - saved.last_attempt_at).toBeGreaterThanOrEqual(1000);
  else expect(saved.next_attempt_at).toBeNull();
});

it("retries a timeout while reading the acknowledgement", async () => {
  const id = enqueue();
  handle = (res) => res.writeHead(200).write('"rec');
  start(store, 150);
  await waitFor(() => job(id).status === "retryable_error");
  expect(job(id).last_error_code).toBe("RPC_TIMEOUT");
});

it("caps exponential backoff and recovers after temporary HTTP unavailability", async () => {
  const id = enqueue();
  db.prepare("UPDATE match_sync_jobs SET attempts = 20 WHERE match_id = ?").run(id);
  handle = (res) => reply(res, {}, 503);
  start();
  await waitFor(() => job(id).status === "retryable_error");
  expect(job(id).next_attempt_at - job(id).last_attempt_at).toBeGreaterThanOrEqual(300_000);
  expect(job(id).next_attempt_at - Date.now()).toBeLessThanOrEqual(300_000);
  handle = reply;
  db.prepare("UPDATE match_sync_jobs SET next_attempt_at = ? WHERE match_id = ?").run(Date.now(), id);
  await waitFor(() => job(id).status === "delivered");
  expect(requests.map(({ body }) => body)).toEqual([job(id).payload, job(id).payload]);
});

it("reclaims an expired lease and rejects the previous token", async () => {
  const id = enqueue();
  const prior = store.acquireDelivery();
  start();
  await sleep(30);
  expect(requests).toHaveLength(0);
  db.prepare("UPDATE match_sync_jobs SET lease_expires_at = ? WHERE match_id = ?").run(Date.now(), id);
  let respond;
  handle = (res) => { respond = () => reply(res, "already_recorded"); };
  await waitFor(() => respond);
  expect(store.completeDelivery(id, prior.leaseToken, { status: "delivered" })).toBe(false);
  respond();
  await waitFor(() => job(id).status === "delivered");
  expect(job(id).attempts).toBe(2);
});

it("uses separate leases for two workers and drains active work when stopping", async () => {
  const ids = [enqueue(), enqueue()];
  const otherStore = openMatchResultStore(path);
  const responses = [];
  handle = (res) => responses.push(res);
  const stop = start();
  const stopOther = start(otherStore);
  try {
    await waitFor(() => responses.length === 2);
    expect(new Set(requests.map(({ body }) => JSON.parse(body).p_match_id))).toEqual(new Set(ids));
    const next = enqueue();
    const stopped = Promise.all([stop(), stopOther()]);
    responses.forEach((res) => reply(res));
    await stopped;
    expect(ids.map((id) => job(id).status)).toEqual(["delivered", "delivered"]);
    expect(job(next).status).toBe("pending");
    expect(requests).toHaveLength(2);
  } finally {
    await Promise.all([stop(), stopOther()]);
    otherStore.close();
  }
});

it("resumes Standalone delivery after a lost response and accepts already_recorded", async () => {
  const id = enqueue();
  const disabled = await standalone("");
  expect(disabled.log()).toContain("Cloud match delivery is disabled");
  expect(job(id).status).toBe("pending");
  disabled.child.kill();
  await disabled.closed;

  const recorded = new Set();
  handle = (res) => {
    const body = requests.at(-1).body;
    if (recorded.has(body)) reply(res, "already_recorded");
    else {
      recorded.add(body);
      res.destroy();
    }
  };
  const first = await standalone(key);
  await waitFor(() => job(id).status === "retryable_error");
  expect(job(id).last_error_code).toBe("RPC_NETWORK");
  first.child.kill();
  await first.closed;
  const restarted = await standalone(key);
  await waitFor(() => job(id).status === "delivered");
  expect(requests.map(({ body }) => body)).toEqual([job(id).payload, job(id).payload]);
  expect(job(id).attempts).toBe(2);
  expect([disabled, first, restarted].map(({ log }) => log()).join("")).not.toContain(key);
}, 20_000);

it("requires a project URL and refuses anon credentials or plaintext remote URLs", () => {
  expect(createMatchResultSender({ url })).toBeUndefined();
  expect(() => createMatchResultSender({ serviceRoleKey: key })).toThrow();
  expect(() => createMatchResultSender({ url: "http://example.test", serviceRoleKey: key })).toThrow();
  const anon = `test.${Buffer.from('{"role":"anon"}').toString("base64url")}.synthetic`;
  expect(() => createMatchResultSender({ url, serviceRoleKey: anon })).toThrow();
});
