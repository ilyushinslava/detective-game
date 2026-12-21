import { once } from "node:events";
import { spawn } from "node:child_process";
import { expect, test } from "@playwright/test";

const childScript = `
  const { server, rooms } = await import("./server-standalone.mjs");
  server.listen(0, "127.0.0.1", () => process.send(server.address().port));
  process.on("message", (roomId) => {
    const game = rooms.get(roomId).server;
    const broadcast = game.broadcastRaw.bind(game);
    game.broadcastRaw = (message) => {
      if (JSON.parse(message).type === "OPPONENT_LEFT" && game.state.status === "FINISHED") {
        process.exit(0);
      }
      broadcast(message);
    };
    process.send("armed");
  });
`;

test("оба места восстанавливают технический итог после таймера и перезапуска", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const workers = [];
  const start = async () => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", childScript], {
      stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: { ...process.env, NODE_ENV: "test", MATCH_RESULTS_DB_PATH: testInfo.outputPath("results.sqlite") },
    });
    workers.push(child);
    const port = await Promise.race([
      once(child, "message").then(([port]) => port),
      once(child, "exit").then(([code]) => { throw new Error(`Standalone exited with ${code}`); }),
    ]);
    return { child, origin: `http://127.0.0.1:${port}` };
  };
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  try {
    const running = await start();
    const pages = await Promise.all(contexts.map((context) => context.newPage()));
    for (const [index, page] of pages.entries()) {
      await page.goto(`${running.origin}/rooms`);
      await page.evaluate(async (index) => {
        window.packets = [];
        window.gameSocket = new WebSocket(
          `ws://${location.host}/party/restart-recovery?clientId=player-${index}&isHost=${index === 0}&nickname=Agent${index}`,
        );
        const timer = setInterval(() => {
          if (window.gameSocket.readyState === WebSocket.OPEN) window.gameSocket.send('{"type":"PING"}');
        }, 15_000);
        window.gameSocket.addEventListener("close", () => clearInterval(timer));
        window.gameSocket.addEventListener("message", (event) => window.packets.push(JSON.parse(event.data)));
      }, index);
      await expect.poll(() => page.evaluate(() => window.packets.some((packet) => packet.type === "AUTH_TOKEN"))).toBe(true);
    }
    for (const page of pages) {
      await page.evaluate(() => window.gameSocket.send(JSON.stringify({ type: "PLAYER_READY" })));
    }
    const credentials = [];
    for (const page of pages) {
      await expect.poll(() => page.evaluate(() => window.packets.some((packet) => packet.type === "MATCH_RECOVERY"))).toBe(true);
      credentials.push(await page.evaluate(() => window.packets.find((packet) => packet.type === "MATCH_RECOVERY")));
    }
    expect(credentials.map((packet) => packet.matchId)).toEqual([credentials[0].matchId, credentials[0].matchId]);
    const armed = once(running.child, "message");
    running.child.send("restart-recovery");
    expect(await armed).toEqual(["armed"]);
    const exited = once(running.child, "exit");
    await pages[1].evaluate(() => window.gameSocket.close(4000, "test disconnect"));
    expect(await exited).toEqual([0, null]);
    for (const page of pages) {
      expect(await page.evaluate(() => window.packets.some((packet) => packet.type === "MATCH_OVER"))).toBe(false);
    }

    const restarted = await start();
    const recover = async (index, seat, key = seat.key) => contexts[index].request.get(
      `${restarted.origin}/parties/main/match-result?matchId=${seat.matchId}&seatNo=${seat.seatNo}`,
      { headers: { Authorization: `Bearer ${key}` } },
    );
    for (const [index, seat] of credentials.entries()) {
      const response = await recover(index, seat);
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({
        matchId: seat.matchId,
        reason: "OPPONENT_ABANDONED",
        seat: { seatNo: seat.seatNo, outcome: index === 0 ? "win" : "loss" },
      });
    }
    expect((await recover(0, credentials[1], credentials[0].key)).status()).toBe(404);
  } finally {
    for (const child of workers) if (child.exitCode === null) child.kill();
    await Promise.all(contexts.map((context) => context.close()));
  }
});
