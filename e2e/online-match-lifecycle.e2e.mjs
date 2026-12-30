import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { expectCompactLayout, expectInSafeArea, expectNoDocumentScroll, expectNoOverflow, mobileViewports, setMobileSafeArea } from "./fixtures/viewport.mjs";
import { mockLocalProfileInit, routeLocalOnly } from "./acceptance/_helpers.mjs";

const localOnly = (route) =>
  new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort();
const roomUrl = (url) => new URL(url).pathname.match(/^\/parties\/main\/(room_[^/]+)$/)?.[1];
const latestState = (player) => player.packets.findLast(({ type }) => type === "STATE_UPDATE");
const recovery = (player) => player.packets.findLast(({ type }) => type === "MATCH_RECOVERY");

async function expectTouchTarget(locator) {
  const box = await locator.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  return box;
}

const storedHistory = (player) => player.page.evaluate(async () => {
  // Standalone подтверждает локальный профиль даже у анонимного игрока.
  const profileId = JSON.parse(localStorage.getItem("crime_city_auth_user"))?.id;
  if (!profileId) return null;
  const { listRecoveredSeatsForLocalSync } = await import("/detective-game/src/utils/matchRecovery.ts");
  const matches = await listRecoveredSeatsForLocalSync(profileId);
  return matches.map(({ matchId, seatNo, result }) => ({ matchId, seatNo, outcome: result.seat.outcome }))
    .sort((a, b) => a.matchId.localeCompare(b.matchId));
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

async function openPlayer(browser, baseURL, mobile, tvRoom, { useRealProfile = false } = {}) {
  const context = await browser.newContext({
    baseURL, viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce",
  });
  await routeLocalOnly(context);
  if (useRealProfile) {
    let cachedInit = null;
    await context.route("**/api/profile/init", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      if (cachedInit) return route.fulfill(cachedInit);
      const response = await route.fetch();
      const body = await response.body();
      if (response.status() === 200) {
        cachedInit = { status: response.status(), headers: response.headers(), body };
      }
      return route.fulfill({ status: response.status(), headers: response.headers(), body });
    });
  } else {
    await mockLocalProfileInit(context);
  }
  const page = await context.newPage();
  const player = { context, page, packets: [], sent: [], room: null, roomSockets: [] };
  page.on("websocket", (socket) => {
    const room = tvRoom ? (new URL(socket.url()).pathname === `/parties/main/${tvRoom}` && tvRoom) : roomUrl(socket.url());
    if (!room) return;
    player.room = room;
    player.roomSockets.push(socket);
    socket.on("framesent", ({ payload }) => {
      if (typeof payload === "string") player.sent.push(JSON.parse(payload));
    });
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string") player.packets.push(JSON.parse(payload));
    });
  });
  await page.goto(tvRoom ? `./?clientType=CONTROLLER&room=${tvRoom}` : "./");
  if (!tvRoom) {
    await page.getByText(mobile ? "Коснитесь, чтобы войти" : "Нажмите в любом месте", { exact: true }).click();
  }
  return player;
}

async function openTables(player, mobile) {
  const button = mobile ? player.page.getByRole("navigation").getByRole("button", { name: "Сеть" })
    : player.page.getByRole("button", { name: /^Сетевые столы/i });
  await button.click();
}

async function createAndJoin(host, guest, mode = "MANIAC_VS_OPERATIVE") {
  await openTables(host, false);
  await host.page.getByRole("button", { name: /Создать партию/ }).click();
  await host.page.getByRole("combobox").selectOption(mode);
  await host.page.getByRole("button", { name: "Создать", exact: true }).click();
  await expect(host.page.getByText(/открытый стол.*вход без пароля/i)).toBeVisible();
  await openTables(guest, true);
  await guest.page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect.poll(() => guest.room).toBe(host.room);
}

async function submitMorse(page, code) {
  const key = page.getByRole("button", { name: "Ключ телеграфа" });
  const confirm = page.getByRole("button", { name: /^Подтвердить$/i });
  await expect(confirm).toBeVisible();
  for (const symbol of code) {
    await key.click({ delay: symbol === "-" ? 350 : 0 });
  }
  const [response] = await Promise.all([
    page.waitForResponse((response) =>
      new URL(response.url()).searchParams.get("action") === "verify_morse"),
    confirm.click(),
  ]);
  expect(new URL(response.url()).searchParams.get("morse")).toBe(code);
  return response;
}

test("Два игрока подтверждают роли по одному разу и видят общее поле PLAYING", async ({ browser, baseURL }, testInfo) => {
  const players = await Promise.all([openPlayer(browser, baseURL, false), openPlayer(browser, baseURL, true)]);
  const [host, guest] = players;
  try {
    await createAndJoin(host, guest, "THIEF_HUNT");
    for (const player of players) {
      await player.page.getByTestId("ready-button").click();
    }
    for (const player of players) {
      await expect(player.page.locator(".mobile-match")).toBeVisible();
      await expect.poll(() => latestState(player)?.status).toBe("PLAYING");
      expect(player.sent.filter(p => p.type === "PLAYER_READY")).toHaveLength(1);
    }
    const ids = player => latestState(player).state.board.flat().map(card => card.id);
    expect(ids(host)).toEqual(ids(guest));
    const thief = players.find(p => latestState(p).role === "KILLER");
    await thief.page.getByRole("button", { name: /конспирация/i }).click();
    const masks = thief.page.locator('[data-testid^="thief-mask-card-"]');
    const preview = thief.page.getByTestId("hand-preview-bar");
    const confirm = preview.getByRole("button", { name: /^Сменить маску:/i });
    const selectMask = async (mask) => {
      const id = (await mask.getAttribute("data-testid")).slice("thief-mask-card-".length);
      await mask.click();
      await expect(masks).toHaveCount(0);
      await expect(preview).toHaveAttribute("data-card-id", id);
      await expect(preview).toBeInViewport({ ratio: 1 });
      await expect(confirm).toBeInViewport({ ratio: 1 });
      expect(thief.sent.some(p => p.type === "FAST_DISGUISE")).toBe(false);
      return id;
    };
    const firstId = await selectMask(masks.first());
    await preview.getByTestId("hand-preview-back").click();
    await expect(preview).toHaveCount(0);
    await thief.page.setViewportSize({ width: 375, height: 667 });
    const id = await selectMask(masks.last());
    expect(id).not.toBe(firstId);
    await thief.page.screenshot({ path: testInfo.outputPath("mask-preview.png") });
    await confirm.click();
    await expect.poll(() => thief.sent.filter(p => p.type === "FAST_DISGUISE").map(p => p.payload.targetId)).toEqual([id]);
  } finally {
    await Promise.all(players.map(player => player.context.close()));
  }
});

test("Приватный стол отклоняет неверный Морзе и запускает общий матч после верного", async ({ browser, baseURL }, testInfo) => {
  const players = [];
  try {
    const host = await openPlayer(browser, baseURL, false);
    players.push(host);
    const guest = await openPlayer(browser, baseURL, true);
    players.push(guest);

    await openTables(host, false);
    await host.page.getByRole("button", { name: /Создать партию/ }).click();
    await host.page.getByRole("combobox").selectOption("MANIAC_VS_OPERATIVE");
    await host.page.getByRole("checkbox", { name: "Приватный стол (по коду)" }).check();
    await host.page.getByRole("button", { name: "Создать", exact: true }).click();
    const visibleCode = host.page.getByText(/^[•—]( [•—]){6}$/);
    await expect(visibleCode).toBeVisible();
    const code = (await visibleCode.innerText()).replaceAll(" ", "").replaceAll("•", ".").replaceAll("—", "-");
    expect(host.room).toBeTruthy();

    await openTables(guest, true);
    await guest.page.getByRole("button", { name: /^Приватные(?:\s|$)/ }).click();
    await guest.page.getByRole("button", { name: "Ввести код" }).click();

    await guest.page.setViewportSize(mobileViewports[1]);
    const wrongCode = (code[0] === "." ? "-" : ".") + code.slice(1);
    const rejected = await submitMorse(guest.page, wrongCode);
    const verification = new URL(rejected.url());
    expect(verification.searchParams.has("roomCode")).toBe(false);
    const privateJoinId = verification.searchParams.get("privateJoinId");
    expect(privateJoinId).toBeTruthy();
    expect(privateJoinId).not.toBe(host.room);
    expect(rejected.status()).toBe(400);
    expect(await rejected.json()).toEqual({ ok: false, error: "INVALID_MORSE_CODE" });
    const lobbyUrl = new URL("/rooms", verification);
    const lobby = await guest.context.request.get(lobbyUrl.href);
    expect(lobby.ok()).toBe(true);
    const listedRoom = (await lobby.json()).find((room) => room.privateJoinId === privateJoinId);
    expect(listedRoom).toMatchObject({ isPrivate: true, playersCount: 1 });
    expect(listedRoom).not.toHaveProperty("roomCode");
    expect(listedRoom).not.toHaveProperty("morseCode");
    const alert = guest.page.getByRole("alert").filter({ hasText: /Неверный код комнаты/ });
    await expect(alert).toBeVisible();
    await expect(alert).toHaveCSS("transform", "none");
    await guest.page.screenshot({ path: testInfo.outputPath("private-morse-error.png"), animations: "disabled" });
    await setMobileSafeArea(guest.page);
    for (const viewport of mobileViewports) {
      await guest.page.setViewportSize(viewport);
      const box = await alert.boundingBox();
      const nickname = await guest.page.getByPlaceholder("Агент").boundingBox();
      expect(box.y).toBeGreaterThan(30);
      expect(box.y + box.height).toBeLessThan(nickname.y);
      expect(await alert.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expectTouchTarget(alert.getByRole("button", { name: "Закрыть" }));
      await expectInSafeArea(guest.page.getByRole("button", { name: "Ключ телеграфа" }));
      await expectInSafeArea(guest.page.getByRole("button", { name: /^Подтвердить$/i }));
      await expectNoDocumentScroll(guest.page);
    }
    await guest.page.setViewportSize(mobileViewports[1]);
    await guest.page.screenshot({ path: testInfo.outputPath("private-morse-error-safe-area.png"), animations: "disabled" });
    await alert.getByRole("button", { name: "Закрыть" }).tap();
    await expect(alert).toBeHidden();
    expect(guest.roomSockets).toHaveLength(0);
    const hostId = host.packets.find(({ type }) => type === "AUTH_TOKEN").clientId;
    expect(Object.keys(host.packets.findLast(({ type }) => type === "ROOM_STATUS").players)).toEqual([hostId]);

    await guest.page.getByRole("button", { name: "Сброс", exact: true }).click();
    await expect(guest.page.getByRole("button", { name: /^Подтвердить$/i })).toBeDisabled();
    const accepted = await submitMorse(guest.page, code);
    expect(accepted.status()).toBe(200);
    expect(await accepted.json()).toEqual({ ok: true, roomCode: host.room });
    await expect.poll(() => guest.room).toBe(host.room);

    const role = guest.page.getByRole("dialog", { name: "Раскрытие роли" }).getByRole("button", { name: /^Открыть портрет:/ });
    const readyButton = guest.page.getByRole("button", { name: "ГОТОВ", exact: true });
    for (const viewport of mobileViewports) {
      await guest.page.setViewportSize(viewport);
      await expect(role).toBeInViewport();
      await expectInSafeArea(readyButton);
      await expectNoDocumentScroll(guest.page);
    }
    await guest.page.setViewportSize(mobileViewports[1]);
    await Promise.all(players.map((player) =>
      player.page.getByRole("button", { name: "ГОТОВ", exact: true }).click()));
    await Promise.all(players.map((player) => expect(player.page.locator(".mobile-match")).toBeVisible()));
    await expect.poll(() => players.map((player) => player.packets.findLast(({ type }) => type === "ROOM_STATUS")?.status))
      .toEqual(["PLAYING", "PLAYING"]);
    await Promise.all(players.map((player) => expect(player.page.getByTestId("ready-button")).toBeHidden()));
    await expect.poll(() => players.map((player) => latestState(player)?.state.currentTurn))
      .toEqual(["KILLER", "KILLER"]);
    for (const viewport of mobileViewports) {
      await guest.page.setViewportSize(viewport);
      await expectInSafeArea(guest.page.getByRole("button", { name: /^(?:(?:УДЕРЖИВАЙТЕ • )?РОЛЬ|БЛОК)$/ }));
      await expectInSafeArea(guest.page.getByTitle("Пауза и меню"));
      await expectInSafeArea(guest.page.locator("[data-board-cell]").first());
      await expectInSafeArea(guest.page.locator("[data-board-cell]").last());
      for (const action of await guest.page.locator(".match-actions").getByRole("button").all()) {
        await expectInSafeArea(action);
      }
      await expectNoDocumentScroll(guest.page);
    }
    const active = players.find((player) => latestState(player).role === "KILLER");
    await send(active, { type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" } });
    await expect.poll(() => players.map((player) => [latestState(player)?.status, latestState(player)?.state.currentTurn]))
      .toEqual([["PLAYING", "DETECTIVE"], ["PLAYING", "DETECTIVE"]]);

    const clientIds = players.map((player) => {
      expect(player.roomSockets).toHaveLength(1);
      const registrations = player.packets.filter(({ type }) => type === "AUTH_TOKEN");
      expect(registrations).toHaveLength(1);
      return registrations[0].clientId;
    });
    expect(new Set(clientIds).size).toBe(2);
    for (const player of players) {
      const status = player.packets.findLast(({ type }) => type === "ROOM_STATUS");
      expect(Object.keys(status.players).sort()).toEqual([...clientIds].sort());
    }

    const [hostState, guestState] = players.map(latestState);
    expect(hostState.role).not.toBe(guestState.role);
    expect(hostState.state.board).toEqual(guestState.state.board);
    expect(hostState.state.currentTurn).toBe(guestState.state.currentTurn);
    expect(recovery(host).matchId).toBe(recovery(guest).matchId);

    await send(host, { type: "PLAYER_LEFT_EXPLICIT" });
    await expect.poll(() => guest.packets.some(({ type }) => type === "OPPONENT_LEFT")).toBe(true);
    await send(guest, { type: "PLAYER_LEFT_EXPLICIT" });
    await expect.poll(async () => {
      const url = new URL(accepted.url());
      url.search = new URLSearchParams({ action: "resolve", morse: code }).toString();
      const result = await guest.context.request.get(url.href);
      return result.status();
    }).toBe(404);
    const verificationAfterExit = await guest.context.request.get(accepted.url());
    expect(verificationAfterExit.status()).toBe(400);
  } finally {
    await Promise.all(players.map((player) => player.context.close()));
  }
});

async function ready(players) {
  for (const player of players) {
    await expect.poll(() => latestState(player)?.status).toBe("READY_TO_START");
    await send(player, { type: "PLAYER_READY" });
  }
  await expect.poll(() => players.every((player) =>
    player.packets.findLast(({ type }) => type === "ROOM_STATUS")?.status === "PLAYING"
  )).toBe(true);
}

async function recover(player, credentials, key = credentials.key) {
  const endpoint = new URL("/parties/main/match-result", player.roomSockets[0].url());
  endpoint.protocol = endpoint.protocol === "wss:" ? "https:" : "http:";
  endpoint.search = new URLSearchParams({ matchId: credentials.matchId, seatNo: credentials.seatNo });
  return player.page.evaluate(async ({ url, key }) => {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
    return { status: response.status, result: response.ok ? await response.json() : null };
  }, { url: endpoint.href, key });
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
      // Передаём ход разрешённым манёвром, сохраняя обе личности на месте.
      const index = board.findIndex((row) => row.every(({ id }) => id !== targetId && id !== detectiveId));
      const direction = lastShift?.type === "ROW" && lastShift.index === index ? lastShift.direction : "FORWARD";
      await send(killer, { type: "SHIFT_BOARD", payload: { shiftType: "ROW", index, direction } });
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

test("Список столов показывает сетевой сбой и восстанавливается после повторной загрузки", async ({ browser, baseURL }, testInfo) => {
  const guest = await openPlayer(browser, baseURL, true);
  let host;
  try {
    let responseMode = "http";
    const requests = [];
    await guest.page.route((url) => url.searchParams.get("action") === "list", async (route) => {
      requests.push(responseMode);
      if (responseMode === "http") {
        await route.fulfill({
          status: 503,
          headers: { "Access-Control-Allow-Origin": new URL(baseURL).origin },
        });
      } else if (responseMode === "offline") {
        await route.abort("connectionrefused");
      } else if (responseMode === "cors") {
        await route.fulfill({
          json: [],
          headers: { "Access-Control-Allow-Origin": "https://denied.example" },
        });
      } else {
        await route.fallback();
      }
    });

    await setMobileSafeArea(guest.page);
    for (const viewport of mobileViewports) {
      await guest.page.setViewportSize(viewport);
      for (const control of [
        guest.page.getByTitle("Настройки", { exact: true }).filter({ visible: true }),
        guest.page.getByTitle("Войти", { exact: true }).filter({ visible: true }),
        guest.page.getByTitle("Профиль игрока", { exact: true }).filter({ visible: true }),
        guest.page.getByRole("navigation").getByRole("button", { name: "Сеть" }),
      ]) await expectInSafeArea(control);
      const menu = guest.page.getByRole("main");
      for (const control of await menu.getByRole("button").all()) {
        await expectInSafeArea(control);
      }
      await expectInSafeArea(menu.getByTestId("quick-play-slider"));
      await expectNoOverflow(menu);
      await expectNoDocumentScroll(guest.page);
    }
    await guest.page.setViewportSize(mobileViewports[1]);
    await expectTouchTarget(guest.page.getByTitle("Настройки", { exact: true }).filter({ visible: true }));
    await expectTouchTarget(guest.page.getByTitle("Войти", { exact: true }).filter({ visible: true }));
    await expect(guest.page.getByRole("navigation").getByRole("button", { name: "Сеть" })).toBeInViewport({ ratio: 1 });
    await guest.page.screenshot({ path: testInfo.outputPath("menu-touch-targets.png"), animations: "disabled" });
    await openTables(guest, true);
    const error = guest.page.getByRole("alert").filter({ hasText: "Не удалось загрузить список столов" });
    const empty = guest.page.getByText("Нет активных столов", { exact: true });
    const retry = guest.page.getByRole("button", { name: "Повторить загрузку" });
    await expect(error).toBeVisible();
    await expect(empty).toBeHidden();
    await guest.page.screenshot({ path: testInfo.outputPath("tables-http-error.png"), animations: "disabled" });
    for (const viewport of mobileViewports) {
      await guest.page.setViewportSize(viewport);
      await expectTouchTarget(guest.page.getByRole("button", { name: /^Приватные(?:\s|$)/ }));
      await expectTouchTarget(guest.page.getByRole("button", { name: /Режим:.*Все/i }));
      await expectInSafeArea(retry);
      await expectInSafeArea(guest.page.getByRole("button", { name: /Создать партию/ }));
      await expectNoDocumentScroll(guest.page);
      if (viewport.width === 320) {
        await guest.page.screenshot({ path: testInfo.outputPath("tables-http-error-320.png"), animations: "disabled" });
      }
    }
    await guest.page.setViewportSize(mobileViewports[1]);

    for (const mode of ["offline", "cors"]) {
      responseMode = mode;
      await retry.click();
      await expect.poll(() => requests.filter((requestMode) => requestMode === mode).length).toBe(1);
      await expect(error).toBeVisible();
      await expect(empty).toBeHidden();
    }

    responseMode = "live";
    await retry.click();
    await expect(empty).toBeVisible();
    await expect(error).toBeHidden();

    host = await openPlayer(browser, baseURL, false);
    await openTables(host, false);
    await host.page.getByRole("button", { name: /Создать партию/ }).click();
    await host.page.getByRole("button", { name: "Создать", exact: true }).click();
    await expect(guest.page.getByRole("button", { name: "Войти", exact: true })).toBeVisible();
    await expect(empty).toBeHidden();
    await host.page.getByRole("button", { name: "Отмена" }).click();
    await expect(empty).toBeVisible();
  } finally {
    await Promise.all([guest.context.close(), host?.context.close()]);
  }
});

function trackHistory(players) {
  const history = players.map(() => []);
  const read = () => Promise.all(players.map(storedHistory));
  async function record(winner) {
    expect(recovery(players[0]).matchId).toBe(recovery(players[1]).matchId);
    expect(recovery(players[0]).seatNo).not.toBe(recovery(players[1]).seatNo);
    players.forEach((player, index) => {
      const { matchId, seatNo } = recovery(player);
      expect(history[index].map(match => match.matchId)).not.toContain(matchId);
      history[index].push({ matchId, seatNo, outcome: player === winner ? "win" : "loss" });
      history[index].sort((a, b) => a.matchId.localeCompare(b.matchId));
    });
    await expect.poll(read).toEqual(history);
  }
  async function check() {
    // После F5 загрузка документа может завершиться раньше восстановления локального профиля.
    await expect.poll(read).toEqual(history);
  }
  return { record, check };
}

test("История обоих мест сохраняется после трёх сетевых реваншей и F5", async ({ browser, baseURL }) => {
  const players = await Promise.all([
    openPlayer(browser, baseURL, false, undefined, { useRealProfile: true }),
    openPlayer(browser, baseURL, true, undefined, { useRealProfile: true }),
  ]);
  const [host, guest] = players;
  const history = trackHistory(players);
  try {
    await createAndJoin(host, guest);
    await ready(players);
    await history.record(await finishByArrest(players));
    for (const rematchMode of ["SWAP", "RANDOM", "SAME"]) {
      await send(guest, { type: "REQUEST_RESTART", payload: { rematchMode } });
      await expect.poll(() => host.packets.findLast(packet => packet.type === "REQUEST_RESTART")?.payload?.rematchMode)
        .toBe(rematchMode);
      await send(host, { type: "CONFIRM_RESTART" });
      await ready(players);
      await history.record(await finishByArrest(players));
    }
    await Promise.all(players.map(({ page }) => page.reload()));
    await history.check();
  } finally {
    await Promise.all(players.map(player => player.context.close()));
  }
});

test("Обычный сетевой матч: итоги без прокрутки, три реванша и выход обоих игроков", async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(100_000);
  const players = await Promise.all([
    openPlayer(browser, baseURL, false, undefined, { useRealProfile: true }),
    openPlayer(browser, baseURL, true, undefined, { useRealProfile: true }),
  ]);
  const [host, guest] = players;
  const history = trackHistory(players);
  try {
    await createAndJoin(host, guest);
    await ready(players);
    const credentials = players.map(recovery);
    expect(credentials[0].matchId).toBe(credentials[1].matchId);
    expect(credentials[0].seatNo).not.toBe(credentials[1].seatNo);
    const detective = await finishByArrest(players);
    const criminal = players.find((player) => player !== detective);
    const recovered = await Promise.all(players.map((player, i) => recover(player, credentials[i])));
    expect(recovered.map(({ status }) => status)).toEqual([200, 200]);
    expect(recovered.map(({ result }) => result.seat.outcome)).toEqual(
      players.map((player) => player === detective ? "win" : "loss"),
    );
    expect((await recover(host, credentials[1], credentials[0].key)).status).toBe(404);
    await expect(detective.page.getByText("ВАША ПОБЕДА", { exact: true })).toBeVisible();
    await expect(criminal.page.getByText("ВАШЕ ПОРАЖЕНИЕ", { exact: true })).toBeVisible();
    const desktopPanel = host.page.locator(".game-over-screen");
    await expect(desktopPanel).toBeInViewport({ ratio: 1 });
    await expectNoOverflow(desktopPanel);
    await expectNoDocumentScroll(host.page);
    await history.record(detective);
    expect(players.map((player) => player.packets.filter((packet) =>
      packet.type === "STATE_UPDATE" && packet.status === "FINISHED").length)).toEqual([1, 1]);

    const rematches = [
      ["SWAP", /РЕВАНШ.*СМЕНА РОЛЕЙ/],
      ["RANDOM", /РЕВАНШ.*СЛУЧАЙНЫЕ РОЛИ/],
      ["SAME", /РЕВАНШ.*ТЕ ЖЕ РОЛИ/],
    ];
    await Promise.all(players.map(({ page }) => setMobileSafeArea(page)));
    for (const viewport of mobileViewports) {
      for (const { page } of players) {
        await page.setViewportSize(viewport);
        const panel = page.locator(".game-over-screen");
        await expect(panel).toHaveCSS("transform", "none");
        await expectInSafeArea(panel);
        await expectNoDocumentScroll(page);
        await expectNoOverflow(panel);
        await expectNoOverflow(panel.locator(".modal-content-scrollable"));
        const cards = panel.locator(".game-over-participant");
        await expect(cards).toHaveCount(2);
        for (const block of [
          panel.getByRole("heading"),
          panel.getByText(/ВАША ПОБЕДА|ВАШЕ ПОРАЖЕНИЕ/, { exact: true }),
          panel.getByText(/Время:/i),
          cards.nth(0),
          cards.nth(1),
        ]) await expectInSafeArea(block);
        for (const name of [...rematches.map(([, label]) => label), "В главное меню"]) {
          const button = panel.getByRole("button", { name });
          await expectInSafeArea(button);
          await expectTouchTarget(button);
          expect(await button.evaluate((element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          })).toBe(true);
        }
        if (viewport.width <= 375) {
          const outcome = page === detective.page ? "win" : "loss";
          await page.screenshot({ path: testInfo.outputPath(`standard-result-${outcome}-${viewport.width}.png`), animations: "disabled" });
        }
      }
    }
    await host.page.setViewportSize(mobileViewports[0]);
    await guest.page.setViewportSize(mobileViewports[1]);
    for (const [mode, label] of rematches) {
      const previousMatchId = recovery(host).matchId;
      const previousRoles = players.map((player) => latestState(player).role);
      const button = guest.page.getByRole("button", { name: label });
      await expectInSafeArea(button);
      await button.tap();
      await expect.poll(() => host.packets.findLast(({ type }) => type === "REQUEST_RESTART")?.payload?.rematchMode)
        .toBe(mode);
      await host.page.getByRole("button", { name: "Принять", exact: true }).tap();
      await ready(players);
      expect(recovery(host).matchId).not.toBe(previousMatchId);
      expect(recovery(host).matchId).toBe(recovery(guest).matchId);
      const roles = players.map((player) => latestState(player).role);
      if (mode === "SWAP") expect(roles).toEqual([...previousRoles].reverse());
      if (mode === "SAME") expect(roles).toEqual(previousRoles);
      for (const player of players) {
        const { state } = latestState(player);
        expect(state.winner).toBeFalsy();
        expect(state.lastShift).toBeFalsy();
        expect(state.restartRequestedBy).toBeFalsy();
        expect(state.board.flat().every((cell) => cell.isAlive && !cell.isArrested)).toBe(true);
      }
      await history.record(await finishByArrest(players));
    }
    const hostExit = host.page.getByRole("button", { name: "В главное меню", exact: true });
    await expectInSafeArea(hostExit);
    await hostExit.tap();
    await expect(host.page.getByRole("button", { name: /Создать партию/ })).toBeVisible();
    await expect.poll(() => guest.packets.some(({ type }) => type === "OPPONENT_LEFT")).toBe(true);
    await expect(guest.page.getByRole("heading", { name: "Соперник покинул игру" })).toHaveCount(0);
    await expect(guest.page.getByText(/ВАША ПОБЕДА|ВАШЕ ПОРАЖЕНИЕ/, { exact: true })).toBeVisible();
    await history.check();
    const guestExit = guest.page.getByRole("button", { name: "В главное меню", exact: true });
    await expectInSafeArea(guestExit);
    await guestExit.tap();
    await expect(guest.page.getByRole("button", { name: /Создать партию/ })).toBeVisible();
  } finally {
    await Promise.all(players.map((player) => player.context.close()));
  }
});

for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  test(`TV Party возвращает фокус на поле после реванша, ${viewport.width}x${viewport.height}`, async ({ browser, baseURL }) => {
    const room = `tv-rematch-focus-${randomUUID().slice(0, 8)}`;
    const tvContext = await browser.newContext({ baseURL, serviceWorkers: "block", viewport, reducedMotion: "reduce" });
    const phones = [];
    try {
      await tvContext.route("**/*", localOnly);
      const tv = await tvContext.newPage();
      await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`, { waitUntil: "domcontentloaded" });
      await tv.getByRole("button", { name: /4 ЦЕЛИ/ }).click();
      for (let i = 0; i < 2; i++) phones.push(await openPlayer(browser, baseURL, true, room));
      for (const phone of phones) await phone.page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" }).tap();
      await tv.bringToFront();
      await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();
      await expect.poll(() => phones.map((phone) => latestState(phone)?.status)).toEqual(["PLAYING", "PLAYING"]);
      const pause = tv.getByRole("button", { name: /ПАУЗА/ });
      await expect(pause).toBeFocused();
      const previousMatchId = recovery(phones[0]).matchId;

      await finishByArrest(phones);
      const rematch = tv.getByRole("button", { name: /СЫГРАТЬ ЕЩЁ/ });
      const lobby = tv.getByRole("button", { name: "В ТВ-ЛОББИ" });
      await expect(rematch).toBeFocused();
      await expect(rematch).toBeInViewport({ ratio: 1 });
      await expect(lobby).toBeInViewport({ ratio: 1 });
      await expectNoDocumentScroll(tv);
      await tv.keyboard.press("ArrowRight");
      await expect(lobby).toBeFocused();
      await tv.keyboard.press("ArrowLeft");
      await expect(rematch).toBeFocused();
      await tv.keyboard.press("Enter");
      await expect.poll(() => {
        const [first, second] = phones.map((phone) => recovery(phone)?.matchId);
        return Boolean(first && first !== previousMatchId && first === second);
      }).toBe(true);
      await expect(pause).toBeFocused();
      await tv.keyboard.press("ArrowDown");
      await expect(tv.getByTestId("tv-evidence-envelope")).toBeFocused();
      await tv.keyboard.press("ArrowUp");
      await expect(pause).toBeFocused();
      await expectNoDocumentScroll(tv);

      await tv.keyboard.press("Enter");
      const resume = tv.getByRole("button", { name: "ПРОДОЛЖИТЬ", exact: true });
      await expect(resume).toBeFocused();
      await tv.keyboard.press("ArrowLeft");
      await expect(tv.getByTestId("tv-restart-btn")).toBeFocused();
      await tv.keyboard.press("ArrowUp");
      await expect(resume).toBeFocused();
      await tv.keyboard.press("Enter");
      await expect(pause).toBeFocused();
      await tv.keyboard.press("Escape");
      await expect(resume).toBeFocused();
      await tv.keyboard.press("Backspace");
      await expect(pause).toBeFocused();
      await expectNoDocumentScroll(tv);
    } finally {
      await Promise.all([tvContext.close(), ...phones.map((phone) => phone.context.close())]);
    }
  });
}

test("TV Party сохраняет Safe Area при смене хода и размера экрана", async ({ browser, baseURL }) => {
  const room = `tv-safe-area-${randomUUID().slice(0, 8)}`;
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, serviceWorkers: "block" });
  const phones = [];
  const sizes = mobileViewports.slice(0, 2);
  try {
    await tvContext.route("**/*", localOnly);
    const tv = await tvContext.newPage();
    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    await tv.getByRole("button", { name: /4 ЦЕЛИ/ }).click();
    for (let i = 0; i < 2; i++) phones.push(await openPlayer(browser, baseURL, true, room));
    for (const { page } of phones) {
      await page.setViewportSize(sizes[0]);
      await setMobileSafeArea(page);
      await page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" }).tap();
    }
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();
    await expect.poll(() => phones.map((phone) => latestState(phone)?.status)).toEqual(["PLAYING", "PLAYING"]);

    for (let step = 0; step < 4; step++) {
      const currentTurn = latestState(phones[0]).state.currentTurn;
      const active = phones.find((phone) => latestState(phone).role === currentTurn);
      const waiting = phones.find((phone) => phone !== active);
      for (const size of [sizes[step % 2], sizes[(step + 1) % 2]]) {
        for (const { page } of phones) {
          await page.setViewportSize(size);
          await setMobileSafeArea(page);
          await expectInSafeArea(page.getByRole("button", { name: "Выход", exact: true }));
          await expectNoDocumentScroll(page);
        }
        await expect(active.page.getByTestId("controller-waiting")).toHaveCount(0);
        await expectInSafeArea(active.page.getByRole("button", { name: "Маневр", exact: true }));
        await expect(waiting.page.getByRole("button", { name: "Маневр", exact: true })).toHaveCount(0);
        await expectInSafeArea(waiting.page.getByText(/Следите за происходящим на телевизоре/));
        await expectNoOverflow(waiting.page.getByTestId("controller-waiting"));
      }

      if (step < 3) {
        const nextRole = latestState(waiting).role;
        await send(active, { type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: step, direction: "FORWARD" } });
        await expect.poll(() => phones.map((phone) => latestState(phone)?.state.currentTurn))
          .toEqual([nextRole, nextRole]);
      }
    }
  } finally {
    await Promise.all([tvContext.close(), ...phones.map((phone) => phone.context.close())]);
  }
});

test("Очная ставка: вопрос, часы и шторка Pass & Play", async ({ browser, baseURL }) => {
  const player = await openPlayer(browser, baseURL, false);
  try {
    const { page } = player;
    await page.getByRole("button", { name: /игра на одном экране/i }).click();
    await page.getByRole("button", { name: /очная ставка/i }).click();
    await page.getByRole("button", { name: /начать игру/i }).click();
    const reveal = page.getByRole("button", { name: /посмотреть тайную роль/i });
    await reveal.click();
    await page.getByRole("button", { name: /скрыть и передать сопернику/i }).click();
    await reveal.click();
    await page.getByRole("button", { name: /начать партию/i }).click();

    const curtain = page.getByRole("dialog", { name: "Смена игрока" });
    const ask = page.getByRole("button", { name: "Задать вопрос" });
    const clock = page.locator("header").getByText(/^\d+s$/);
    // В Pass & Play первый ход тоже начинается с передачи устройства.
    await expect(curtain).toBeVisible();
    await expect(ask).toHaveCount(0);
    await expect(page.getByTestId("my-character-highlight")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(curtain).toHaveCount(0);
    await expect(page.getByText("Ход: Следователь")).toBeVisible();
    await expect(clock).toHaveText(/^(2\d)s$/);

    await ask.click();
    await page.getByText("Это женщина?", { exact: true }).click();
    await page.getByRole("button", { name: "Подтвердить вопрос" }).click();
    await expect(curtain).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(curtain).toHaveCount(0);
    await expect(page.getByText("Ход: Подозреваемый")).toBeVisible();
    await expect(clock).toHaveText(/^(29|30)s$/);
    await expect(ask).toBeEnabled();
    await page.getByRole("button", { name: "Меню", exact: true }).click();
    const resume = page.getByRole("button", { name: "Продолжить", exact: true });
    await expect(resume).toBeVisible();
    await resume.click();
    await expect(resume).toBeHidden();
  } finally {
    await player.context.close();
  }
});

test("Очная ставка: пауза ТВ и обвинение с пульта по полю 5×5", async ({ browser, baseURL }) => {
  const room = `tv-lineup-${randomUUID().slice(0, 8)}`;
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, serviceWorkers: "block" });
  let phone;
  try {
    await tvContext.route("**/*", localOnly);
    const tv = await tvContext.newPage();
    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    phone = await openPlayer(browser, baseURL, true, room);
    await tv.getByRole("button", { name: "ОДИН ТЕЛЕФОН" }).click();
    const start = tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" });
    await expect(start).toBeEnabled();
    // В ТВ-лобби скрытый режим задаём штатным действием комнаты.
    await send({ page: tv }, { type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } });
    await expect.poll(() => phone.packets.findLast(({ type }) => type === "ROOM_STATUS")?.mode).toBe("LINE_UP");
    await start.click();
    await expect.poll(() => latestState(phone)?.state.mode).toBe("LINE_UP");
    expect(latestState(phone).state.duelClock).toMatchObject({ paused: false, remainingMs: expect.any(Number) });

    const pauseState = () => phone.packets.findLast(({ type }) => type === "TV_PAUSE_CHANGED")?.isPaused;
    const timerMs = (event) => phone.packets.findLast(({ type }) => type === event)?.remainingMs;
    await expect(tv.getByRole("button", { name: /пауза/i })).toBeVisible();
    const tvResume = tv.getByRole("button", { name: "ПРОДОЛЖИТЬ", exact: true });
    // Пауза и продолжение — разные команды даже в пределах окна дедупликации 250 мс.
    await send({ page: tv }, { type: "TV_TOGGLE_PAUSE", actionId: randomUUID() });
    await expect.poll(pauseState).toBe(true);
    await expect(tvResume).toBeVisible();
    const pausedMs = timerMs("TURN_TIMER_PAUSED");
    expect(pausedMs).toBeGreaterThan(0);
    await send({ page: tv }, { type: "TV_TOGGLE_PAUSE", actionId: randomUUID() });
    await expect.poll(pauseState).toBe(false);
    expect(timerMs("TURN_TIMER_RESUMED")).toBe(pausedMs);
    await expect(tvResume).toBeHidden();

    const board = latestState(phone).state.board.flat();
    const cells = phone.page.getByTestId("controller-locator").locator("[role='button']");
    const accuse = phone.page.getByRole("button", { name: /^Обвинение(\s|$)/i });
    await expect(cells).toHaveCount(25);
    await compact(phone.page);
    await expectCompactLayout(phone.page, phone.page.locator(".controller-match"));
    await expect(accuse).toBeDisabled();
    for (const [index, card] of board.entries()) {
      await expect(cells.nth(index)).toHaveAccessibleName(card.name);
      await cells.nth(index).click();
      await expect(accuse).toBeEnabled();
    }
    const target = board.at(-1);
    await accuse.click();
    await expect.poll(() => phone.sent.findLast(({ type }) => type === "DUEL_ACCUSE")?.payload)
      .toEqual({ targetId: target.id });
    await expect.poll(() => latestState(phone)?.state.duelAccusations?.at(-1)?.targetName).toBe(target.name);
  } finally {
    await tvContext.close();
    await phone?.context.close();
  }
});

for (const viewport of [mobileViewports[0], { width: 1280, height: 720 }]) {
  test(`Ошибка общего входа по Морзе помещается на ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (viewport.width === 320) await setMobileSafeArea(page);
    await page.route("**/*", localOnly);
    await page.goto("./?clientType=CONTROLLER");
    await page.getByRole("button", { name: "МОРЗЕ", exact: true }).click();
    const key = page.getByRole("button", { name: "Ключ телеграфа" });
    const connect = page.getByRole("button", { name: "ПОДКЛЮЧИТЬСЯ", exact: true });
    for (let i = 0; i < 7; i++) await key.click({ delay: 80 });
    await connect.click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText(/комната .* не найдена/i);
    for (const element of [alert, key, connect]) {
      if (viewport.width === 320) await expectInSafeArea(element);
      else await expect(element).toBeInViewport({ ratio: 1 });
    }
    await expectNoOverflow(alert.locator(".."));
    await expectNoDocumentScroll(page);
  });
}

test("Итоги TV Party на телефонах помещаются на четырёх размерах", async ({ browser, baseURL }, testInfo) => {
  const room = `tv-mobile-results-${randomUUID().slice(0, 8)}`;
  const tvContext = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1280, height: 720 } });
  const phones = [];
  try {
    await tvContext.route("**/*", localOnly);
    const tv = await tvContext.newPage();
    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    await expect(tv.getByRole("img", { name: /^[.-]{7}$/ })).toBeVisible();
    await tv.getByRole("button", { name: /4 ЦЕЛИ/ }).click();
    for (let i = 0; i < 2; i++) phones.push(await openPlayer(browser, baseURL, true, room));
    for (const phone of phones) {
      await phone.page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" }).tap();
    }
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();
    await expect.poll(() => phones.map((phone) => latestState(phone)?.status)).toEqual(["PLAYING", "PLAYING"]);
    const activePhone = phones.find((phone) => latestState(phone).role === latestState(phone).state.currentTurn);
    for (const phone of phones) {
      const { page } = phone;
      await setMobileSafeArea(page);
      for (const viewport of mobileViewports) {
        await page.setViewportSize(viewport);
        await expectInSafeArea(page.getByRole("button", { name: "Выход", exact: true }));
        if (phone === activePhone) {
          await expectInSafeArea(page.getByTestId("controller-locator"));
          await expectInSafeArea(page.getByRole("button", { name: "Маневр", exact: true }));
        } else {
          await expectInSafeArea(page.getByText(/Следите за происходящим на телевизоре/));
        }
        await expectNoDocumentScroll(page);
      }
    }
    const winner = await finishByArrest(phones);
    for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
      await tv.setViewportSize(viewport);
      await expectNoDocumentScroll(tv);
      await expect(tv.getByRole("heading", { name: /ПОБЕДА/ })).toBeInViewport({ ratio: 1 });
      for (const name of [/СЫГРАТЬ ЕЩЁ/, "В ТВ-ЛОББИ"]) {
        await expect(tv.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
      }
    }

    for (const phone of phones) {
      const { page } = phone;
      const outcome = page.getByText(phone === winner ? "ВАША ПОБЕДА" : "ВАШЕ ПОРАЖЕНИЕ", { exact: true });
      const exit = page.getByRole("button", { name: "В МЕНЮ", exact: true });
      const waiting = page.getByText(/Ожидание решения хоста по реваншу/);
      await page.setViewportSize(mobileViewports[1]);
      await expect(outcome).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`tv-phone-result-${phone === winner ? "win" : "loss"}.png`), animations: "disabled" });
      for (const viewport of mobileViewports) {
        await page.setViewportSize(viewport);
        await expectTouchTarget(exit);
        for (const element of [exit, outcome, waiting]) await expectInSafeArea(element);
        await expectNoDocumentScroll(page);
      }
    }
  } finally {
    await Promise.all([tvContext.close(), ...phones.map((phone) => phone.context.close())]);
  }
});

test("F5 возвращает хоста в лобби и обоих игроков в активный матч", async ({ browser, baseURL }) => {
  const players = await Promise.all([openPlayer(browser, baseURL, false), openPlayer(browser, baseURL, true)]);
  const [host, guest] = players;
  async function reload(player, status) {
    const previous = player.packets.findLast(packet => packet.type === "AUTH_TOKEN");
    const room = player.room;
    const role = latestState(player)?.role;
    const offset = player.packets.length;
    await player.page.reload();
    const packet = type => player.packets.slice(offset).find(item => item.type === type);
    await expect.poll(() => packet("SESSION_RESTORED")?.status).toBe(status);
    expect(player.room).toBe(room);
    const query = new URL(player.roomSockets.at(-1).url()).searchParams;
    expect(query.get("authToken") === previous.authToken).toBe(true);
    const next = packet("AUTH_TOKEN");
    expect(next.clientId).toBe(previous.clientId);
    expect(next.authToken !== previous.authToken).toBe(true);
    await expect.poll(() => packet("ROOM_STATUS")?.players[next.clientId]?.isHost).toBe(player === host);
    const saved = await player.page.evaluate(() => JSON.parse(sessionStorage.getItem("mp_session")));
    expect(saved.authToken === next.authToken).toBe(true);
    expect(query.get("hostToken") === (previous.hostToken ?? null)).toBe(true);
    expect(saved.hostToken === next.hostToken).toBe(true);
    if (player === host) expect(next.hostToken !== previous.hostToken).toBe(true);
    expect(Boolean(saved.hostToken)).toBe(player === host);
    if (status === "PLAYING") {
      await expect(player.page.getByTitle("Пауза и меню")).toBeVisible();
      expect(packet("SESSION_RESTORED").role).toBe(role);
    }
  }
  try {
    await openTables(host, false);
    await host.page.getByRole("button", { name: /Создать партию/ }).click();
    await host.page.getByRole("button", { name: "Создать", exact: true }).click();
    await expect.poll(() => host.packets.some(p => p.type === "ROOM_STATUS")).toBe(true);
    await reload(host, "WAITING");
    await expect(host.page.getByRole("button", { name: "Отмена" })).toBeVisible();
    await openTables(guest, true);
    await guest.page.getByRole("button", { name: "Войти", exact: true }).click();
    await ready(players);
    for (const player of players) {
      const { matchId, seatNo } = recovery(player);
      await reload(player, "PLAYING");
      expect(recovery(player).matchId).toBe(matchId);
      expect(recovery(player).seatNo).toBe(seatNo);
    }
  } finally {
    await Promise.all(players.map(player => player.context.close()));
  }
});

test("F5 после выхода из лобби открывает главное меню", async ({ browser, baseURL }) => {
  const host = await openPlayer(browser, baseURL, false);
  try {
    await openTables(host, false);
    await host.page.getByRole("button", { name: /Создать партию/ }).click();
    await host.page.getByRole("button", { name: "Создать", exact: true }).click();
    const saved = () => host.page.evaluate(() => Boolean(sessionStorage.getItem("mp_session")));
    await expect.poll(saved).toBe(true);
    await host.page.getByRole("button", { name: "Отмена" }).click();
    expect(await saved()).toBe(false);
    await host.page.reload();
    await host.page.getByText("Нажмите в любом месте", { exact: true }).click();
    await expect(host.page.getByRole("button", { name: /^Сетевые столы/i })).toBeVisible();
    expect(host.roomSockets).toHaveLength(1);
  } finally {
    await host.context.close();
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

async function compact(page) {
  await page.setViewportSize({ width: 375, height: 667 });
  await setMobileSafeArea(page);
}

for (const screen of ["Меню", "Режимы", "Восстановление"]) {
  test("375×667 — " + screen, async ({ page }) => {
    await page.route("**/*", localOnly);
    await compact(page);
    await page.goto("./");
    await page.getByText("Коснитесь, чтобы войти").click();
    const solo = page.getByRole("button", { name: /Одиночная игра/i });
    await expect(solo).toBeVisible();
    if (screen === "Режимы") {
      await solo.click();
      await expect(page.getByText("Выбор игры")).toBeVisible();
    }
    if (screen === "Восстановление") {
      await page.getByTitle("Войти", { exact: true }).click();
      await page.getByText("Восстановить по резервному ключу").click();
      await expect(page.getByText(/НОВЫЙ ПАРОЛЬ/)).toBeVisible();
      return expectCompactLayout(page, page.getByRole("dialog"));
    }
    await expectCompactLayout(page);
  });
}

test("375×667 — дуэль", async ({ browser, baseURL }) => {
  const host = await openPlayer(browser, baseURL, false);
  const guest = await openPlayer(browser, baseURL, true);
  try {
    await compact(guest.page);
    await createAndJoin(host, guest, "LINE_UP");
    await ready([host, guest]);
    await expect(guest.page.getByRole("button", { name: /Задать вопрос/i })).toBeVisible();
    await expectCompactLayout(guest.page);
  } finally {
    await Promise.all([host.context.close(), guest.context.close()]);
  }
});
