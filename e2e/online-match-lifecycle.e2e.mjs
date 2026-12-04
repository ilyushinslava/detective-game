import { expect, test } from "@playwright/test";

const localOnly = (route) =>
  new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort();
const roomUrl = (url) => new URL(url).pathname.match(/^\/party\/(room_[^/]+)$/)?.[1];
const latestState = (player) => player.packets.findLast(({ type }) => type === "STATE_UPDATE");
const profileMatches = (player) => player.page.evaluate(async () => {
  const { listRecoveredMatches } = await import("/detective-game/src/utils/matchRecovery.ts");
  const matches = await listRecoveredMatches(null);
  return new Set(matches.map(match => match.matchId)).size;
});

async function send(player, action) {
  await player.page.evaluate(async (packet) => {
    const moduleUrl = performance.getEntriesByType("resource").find(resource =>
      new URL(resource.name).pathname.endsWith("/src/utils/partyPeer.ts")
    )?.name ?? "/detective-game/src/utils/partyPeer.ts";
    const { partyService } = await import(moduleUrl);
    if (partyService.socket?.readyState !== WebSocket.OPEN) throw new Error("Сокет матча закрыт");
    partyService.sendAction(packet);
  }, action);
}

async function openPlayer(browser, baseURL, mobile) {
  const context = await browser.newContext({
    baseURL, viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: mobile, serviceWorkers: "block", reducedMotion: "reduce",
  });
  await context.route("**/*", localOnly);
  const page = await context.newPage();
  const player = { context, page, packets: [], sent: [], room: null };
  page.on("websocket", (socket) => {
    const room = roomUrl(socket.url());
    if (!room) return;
    player.room = room;
    socket.on("framesent", ({ payload }) => {
      if (typeof payload === "string") player.sent.push(JSON.parse(payload));
    });
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string") player.packets.push(JSON.parse(payload));
    });
  });
  await page.goto("./");
  await page.getByText(mobile ? "Коснитесь, чтобы войти" : "Нажмите в любом месте", { exact: true }).click();
  return player;
}

async function openTables(player, mobile) {
  const button = mobile ? player.page.getByRole("navigation").getByRole("button", { name: "Сеть" })
    : player.page.getByRole("button", { name: "Открыть сетевые столы" });
  await button.click();
}

async function createAndJoin(host, guest) {
  await openTables(host, false);
  await host.page.getByRole("button", { name: /Создать партию/ }).click();
  await host.page.getByRole("combobox").selectOption("MANIAC_VS_OPERATIVE");
  await host.page.getByRole("button", { name: "Создать", exact: true }).click();
  await expect(host.page.getByText(/открытый стол.*вход без пароля/i)).toBeVisible();
  await openTables(guest, true);
  await guest.page.getByRole("button", { name: "Войти ➔", exact: true }).click();
  await expect.poll(() => guest.room).toBe(host.room);
}

async function ready(players) {
  for (const player of players) {
    await expect.poll(() => latestState(player)?.status).toBe("READY_TO_START");
    await send(player, { type: "PLAYER_READY" });
  }
  await expect.poll(() => players.every((player) =>
    player.packets.findLast(({ type }) => type === "ROOM_STATUS")?.status === "PLAYING"
  )).toBe(true);
}

function adjacent(board, killer, detective) {
  const [a, b] = [killer, detective].map((id) => board.flat().findIndex((cell) => cell.id === id));
  const n = board.length;
  const dy = Math.abs(Math.floor(a / n) - Math.floor(b / n));
  const dx = Math.abs(a % n - b % n);
  return a >= 0 && b >= 0 && a !== b && Math.max(dx, dy) <= 1;
}

async function finishByArrest(players) {
  const killer = players.find((player) => latestState(player).role === "KILLER");
  const detective = players.find((player) => latestState(player).role === "DETECTIVE");
  const targetId = latestState(killer).state.killerSecretId;
  const detectiveId = latestState(detective).state.detectiveSecretId;
  expect(targetId).toBeTruthy();
  expect(detectiveId).toBeTruthy();
  for (let move = 0; move < 8; move++) {
    const before = latestState(detective);
    const { board, currentTurn, lastShift } = before.state;
    const active = currentTurn === "KILLER" ? killer : detective;
    const close = adjacent(board, targetId, detectiveId);
    if (close && active === detective) {
      await send(detective, { type: "ACCUSE", payload: { targetId } });
      await expect.poll(() => players.map((player) => [latestState(player)?.status, latestState(player)?.state.winner]))
        .toEqual([["FINISHED", "DETECTIVE"], ["FINISHED", "DETECTIVE"]]);
      return detective;
    }

    if (close) {
      await send(killer, { type: "END_TURN" });
    } else {
      const shift = await detective.page.evaluate(async ({ board, lastShift, targetId, detectiveId }) => {
        const { shiftBoard, areAdjacent } = await import("/detective-game/src/utils/gameLogic.ts");
        const n = board.length;
        const queue = [{ board, last: lastShift, first: null }];
        const visited = new Set();
        for (const node of queue) {
          const flat = node.board.flat();
          const [a, b] = [targetId, detectiveId].map((id) => flat.findIndex((cell) => cell.id === id));
          for (const [type, lines] of [
            ["ROW", new Set([Math.floor(a / n), Math.floor(b / n)])],
            ["COL", new Set([a % n, b % n])],
          ]) {
            for (const index of lines) {
              for (const direction of ["FORWARD", "BACKWARD"]) {
                if (node.last?.type === type && node.last.index === index && node.last.direction !== direction) continue;
                const step = { type, index, direction };
                const moved = shiftBoard(node.board, type, index, direction);
                const first = node.first ?? step;
                if (areAdjacent(moved, targetId, detectiveId)) return first;
                const positions = moved.flat();
                const key = [positions.findIndex((cell) => cell.id === targetId),
                  positions.findIndex((cell) => cell.id === detectiveId), type, index, direction].join(",");
                if (visited.has(key)) continue;
                visited.add(key);
                queue.push({ board: moved, last: step, first });
              }
            }
          }
        }
        throw new Error("Нет допустимой последовательности сдвигов");
      }, { board, lastShift, targetId, detectiveId });
      await send(active, { type: "SHIFT_BOARD", payload: { shiftType: shift.type, index: shift.index, direction: shift.direction } });
    }
    await expect.poll(() => latestState(detective)?.state.currentTurn).not.toBe(currentTurn);
  }
  throw new Error("Тест не смог сблизить персонажей для задержания");
}

test("Обычный сетевой матч завершается у обоих игроков, реванш начинается с чистого состояния", async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(100_000);
  const players = await Promise.all([openPlayer(browser, baseURL, false), openPlayer(browser, baseURL, true)]);
  const [host, guest] = players;
  try {
    await createAndJoin(host, guest);
    await ready(players);
    const detective = await finishByArrest(players);
    const criminal = players.find((player) => player !== detective);
    await expect(detective.page.getByText("ВАША ПОБЕДА", { exact: true })).toBeVisible();
    await expect(criminal.page.getByText("ВАШЕ ПОРАЖЕНИЕ", { exact: true })).toBeVisible();
    await Promise.all(players.map((player, index) =>
      player.page.screenshot({ path: testInfo.outputPath(index ? "result-mobile.png" : "result-desktop.png") })));
    await expect.poll(() => Promise.all(players.map(profileMatches))).toEqual([1, 1]);
    expect(players.map((player) => player.packets.filter((packet) =>
      packet.type === "STATE_UPDATE" && packet.status === "FINISHED").length)).toEqual([1, 1]);

    await host.page.getByRole("button", { name: /РЕВАНШ.*ТЕ ЖЕ РОЛИ/ }).click();
    await expect.poll(() => guest.packets.some(({ type }) => type === "REQUEST_RESTART")).toBe(true);
    await guest.page.getByRole("button", { name: "Принять", exact: true }).click();
    await expect.poll(() => latestState(guest)?.status === "READY_TO_START"
      ? "READY_TO_START"
      : guest.packets.findLast(({ type }) => type === "ACTION_REJECTED")?.reason).toBe("READY_TO_START");
    await ready(players);
    for (const player of players) {
      const { state } = latestState(player);
      expect(state.winner).toBeFalsy();
      expect(state.lastShift).toBeFalsy();
      expect(state.restartRequestedBy).toBeFalsy();
      expect(state.board.flat().every((cell) => cell.isAlive && !cell.isArrested)).toBe(true);
    }
    await finishByArrest(players);
    await expect.poll(() => Promise.all(players.map(profileMatches))).toEqual([2, 2]);
    await host.page.getByRole("button", { name: "В главное меню", exact: true }).click();
    await expect(host.page.getByRole("button", { name: /Создать партию/ })).toBeVisible();
    await expect.poll(() => guest.packets.some(({ type }) => type === "OPPONENT_LEFT")).toBe(true);
    await expect(guest.page.getByRole("heading", { name: "Соперник покинул игру" })).toHaveCount(0);
    await expect(guest.page.getByText(/ВАША ПОБЕДА|ВАШЕ ПОРАЖЕНИЕ/, { exact: true })).toBeVisible();
    expect(await profileMatches(guest)).toBe(2);
    await guest.page.getByRole("button", { name: "В главное меню", exact: true }).click();
    await expect(guest.page.getByRole("button", { name: /Создать партию/ })).toBeVisible();
  } finally {
    await Promise.all(players.map((player) => player.context.close()));
  }
});

test("После переподключения серверный тайм-аут передаёт ход один раз", async ({ browser, baseURL }) => {
  test.setTimeout(70_000);
  const players = await Promise.all([openPlayer(browser, baseURL, false), openPlayer(browser, baseURL, true)]);
  try {
    const [host, guest] = players;
    await createAndJoin(host, guest);
    await ready(players);
    const active = players.find((player) => latestState(player).role === "KILLER");
    const other = players.find((player) => player !== active);
    const before = latestState(active).state;
    await active.page.evaluate(async () => {
      const moduleUrl = performance.getEntriesByType("resource").find(resource =>
        new URL(resource.name).pathname.endsWith("/src/utils/partyPeer.ts")
      )?.name ?? "/detective-game/src/utils/partyPeer.ts";
      const { partyService } = await import(moduleUrl);
      partyService.socket.close(4000, "local test disconnect");
    });
    await expect.poll(() => other.packets.some(({ type }) => type === "PLAYER_DISCONNECTED")).toBe(true);
    await expect.poll(() => active.packets.some(({ type }) => type === "SESSION_RESTORED")).toBe(true);
    await expect.poll(() => other.packets.some(({ type }) => type === "PLAYER_RECONNECTED")).toBe(true);
    expect(players.map((player) => latestState(player).state.currentTurn)).toEqual(["KILLER", "KILLER"]);
    await expect.poll(() => players.map((player) => latestState(player).state.currentTurn), { timeout: 40_000 })
      .toEqual(["DETECTIVE", "DETECTIVE"]);
    for (const player of players) {
      expect(player.packets.filter(({ type }) => type === "TURN_TIMEOUT")).toHaveLength(1);
      expect(player.sent.filter((packet) => (packet.action ?? packet).type === "TURN_TIMEOUT")).toHaveLength(0);
      expect(latestState(player).state.board).toEqual(before.board);
      expect(latestState(player).status).toBe("PLAYING");
    }
  } finally {
    await Promise.all(players.map((player) => player.context.close()));
  }
});
