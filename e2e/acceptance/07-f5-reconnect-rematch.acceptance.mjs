import { expect, test } from "@playwright/test";
import {
  assertNoStuckLoaders,
  attachRedFlagGuards,
  enterLobby,
  installSocketHook,
  routeLocalOnly,
  sendOverRoomSocket,
} from "./_helpers.mjs";

const roomFromUrl = (url) => new URL(url).pathname.match(/^\/parties\/main\/(room_[^/]+)$/)?.[1];

async function openOnlinePlayer(browser, baseURL, mobile, label, errors) {
  const context = await browser.newContext({
    baseURL,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: mobile,
    reducedMotion: "reduce",
  });
  await routeLocalOnly(context);
  await installSocketHook(context);
  const page = await context.newPage();
  attachRedFlagGuards(page, errors, label);

  const player = { context, page, packets: [], room: null, socketCount: 0 };
  page.on("websocket", (socket) => {
    const room = roomFromUrl(socket.url());
    if (!room) return;
    player.room = room;
    const connection = ++player.socketCount;
    player.packets = [];
    socket.on("framereceived", ({ payload }) => {
      if (connection !== player.socketCount || typeof payload !== "string") return;
      try {
        player.packets.push(JSON.parse(payload));
      } catch {}
    });
  });

  await page.goto("./", { waitUntil: "domcontentloaded" });
  await enterLobby(page);
  await assertNoStuckLoaders(page, label);
  return player;
}

const latestSnapshot = (player) =>
  player.packets.findLast((p) => p.type === "STATE_SNAPSHOT" || p.type === "STATE_UPDATE");
const latestStatus = (player) =>
  player.packets.findLast(
    (p) => ["ROOM_STATUS", "STATE_SNAPSHOT", "STATE_UPDATE"].includes(p.type) && typeof p.status === "string"
  )?.status;

test("7. F5-реконнект в ключевых фазах (READY_TO_START, PLAYING) через sessionStorage + защита от самоподтверждения реванша", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const errors = [];
  const players = [];
  try {
    const host = await openOnlinePlayer(browser, baseURL, false, "host", errors);
    players.push(host);
    const guest = await openOnlinePlayer(browser, baseURL, true, "guest", errors);
    players.push(guest);

    // 1) Создаём открытый стол LINE_UP (быстрое завершение партии для проверки реванша)
    await host.page.getByRole("button", { name: "Открыть сетевые столы" }).click();
    await host.page.getByRole("button", { name: /Создать партию/ }).click();
    await host.page.getByRole("combobox").selectOption("LINE_UP");
    await host.page.getByRole("button", { name: "Создать", exact: true }).click();
    await expect.poll(() => host.room).toBeTruthy();

    // Гость подключается к столу
    await guest.page.getByRole("navigation").getByRole("button", { name: "Сеть" }).click();
    await guest.page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect.poll(() => guest.room).toBe(host.room);

    // Проверяем инвариант: сессия хранится строго в sessionStorage (mp_session), НЕ в localStorage
    await expect
      .poll(() =>
        guest.page.evaluate(() => ({
          sessionHasMp: Boolean(sessionStorage.getItem("mp_session")),
          localHasMp: Boolean(localStorage.getItem("mp_session")),
        }))
      )
      .toEqual({ sessionHasMp: true, localHasMp: false });

    // 2) Фаза READY_TO_START: F5 у гостя -> автореконнект в ту же комнату
    const socketsBeforeWaitingF5 = guest.socketCount;
    await guest.page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(() => guest.socketCount).toBeGreaterThan(socketsBeforeWaitingF5);
    await expect.poll(() => guest.room).toBe(host.room);
    await expect.poll(() => latestStatus(guest)).toBe("READY_TO_START");

    // 3) Старт матча (обе стороны нажимают «ГОТОВ» в RoleRevealModal -> PLAYING)
    await expect(guest.page.getByRole("button", { name: /^ГОТОВ$/i })).toBeEnabled({ timeout: 10_000 });
    await guest.page.getByRole("button", { name: /^ГОТОВ$/i }).click();
    await expect(host.page.getByRole("button", { name: /^ГОТОВ$/i })).toBeEnabled({ timeout: 10_000 });
    await host.page.getByRole("button", { name: /^ГОТОВ$/i }).click();

    // После PLAYER_READY сервер рассылает ROOM_STATUS, новый снимок придёт при F5.
    await expect.poll(() => latestStatus(host), { timeout: 10_000 }).toBe("PLAYING");
    await expect.poll(() => latestStatus(guest), { timeout: 10_000 }).toBe("PLAYING");

    // 4) Фаза PLAYING: F5 у хоста -> восстановление роли, доски и хода
    const beforePlay = latestSnapshot(host);
    const socketsBeforePlayF5 = host.socketCount;
    await host.page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(() => host.socketCount).toBeGreaterThan(socketsBeforePlayF5);
    await expect.poll(() => latestSnapshot(host)?.status).toBe("PLAYING");
    const afterPlay = latestSnapshot(host);
    expect(afterPlay.role).toBe(beforePlay.role);
    expect(afterPlay.state.mode).toBe("LINE_UP");
    expect(afterPlay.state.currentTurn).toBe(beforePlay.state.currentTurn);

    // 5) Завершаем матч (активный игрок угадывает секретную карту соперника через DUEL_ACCUSE)
    const activePlayer = [host, guest].find((p) => latestSnapshot(p).role === latestSnapshot(p).state.currentTurn);
    const otherPlayer = activePlayer === host ? guest : host;
    const otherSnap = latestSnapshot(otherPlayer);
    const targetSecretId = otherSnap.state.killerSecretId || otherSnap.state.detectiveSecretId;
    expect(targetSecretId).toBeTruthy();

    await sendOverRoomSocket(activePlayer.page, {
      type: "DUEL_ACCUSE",
      payload: { targetId: targetSecretId },
    });

    await expect.poll(() => latestStatus(host)).toBe("FINISHED");
    await expect.poll(() => latestStatus(guest)).toBe("FINISHED");

    // 6) Защита от самоподтверждения реванша:
    // Хост отправляет REQUEST_RESTART, затем сам же пытается подтвердить CONFIRM_RESTART -> ACTION_REJECTED (NOT_AUTHORIZED_RESTART)
    await sendOverRoomSocket(host.page, { type: "REQUEST_RESTART", payload: { rematchMode: "SWAP" } });
    await expect.poll(() => guest.packets.some((p) => p.type === "REQUEST_RESTART")).toBe(true);

    const beforeConfirm = host.packets.length;
    await sendOverRoomSocket(host.page, { type: "CONFIRM_RESTART" });
    await expect
      .poll(() =>
        host.packets
          .slice(beforeConfirm)
          .some((p) => p.type === "ACTION_REJECTED" && p.reason === "NOT_AUTHORIZED_RESTART")
      )
      .toBe(true);
    // Статус остаётся FINISHED после попытки самоподтверждения
    expect(latestStatus(host)).toBe("FINISHED");

    // Гость подтверждает реванш -> комната переходит в READY_TO_START
    await sendOverRoomSocket(guest.page, { type: "CONFIRM_RESTART" });
    await expect.poll(() => latestStatus(host)).toBe("READY_TO_START");
    await expect.poll(() => latestStatus(guest)).toBe("READY_TO_START");

    await assertNoStuckLoaders(host.page, "host-final");
    await assertNoStuckLoaders(guest.page, "guest-final");
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(players.map((p) => p.context.close()));
  }
});

test("7b. TV_CONFIRM_RESTART из состояния паузы сбрасывает pausedByTv и продолжает матч", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const errors = [];
  const contexts = [];
  const clients = [];

  const openTvDevice = async (url, mobile, label) => {
    const context = await browser.newContext({
      baseURL,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
      hasTouch: mobile,
      reducedMotion: "reduce",
    });
    contexts.push(context);
    await routeLocalOnly(context);
    await installSocketHook(context);
    const page = await context.newPage();
    attachRedFlagGuards(page, errors, label);

    const client = { context, page, packets: [], room: null };
    page.on("websocket", (socket) => {
      const urlPath = new URL(socket.url()).pathname;
      if (!urlPath.startsWith("/parties/main/")) return;
      client.room = urlPath.split("/").at(-1);
      socket.on("framereceived", ({ payload }) => {
        if (typeof payload !== "string") return;
        try {
          client.packets.push(JSON.parse(payload));
        } catch {}
      });
    });

    await page.goto(url, { waitUntil: "domcontentloaded" });
    clients.push(client);
    return client;
  };

  try {
    const tv = await openTvDevice("./?clientType=TV_DISPLAY&lanHost=127.0.0.1", false, "tv-pause");
    await expect(tv.page).toHaveURL(/room=\d{5}/);
    const roomCode = new URL(tv.page.url()).searchParams.get("room");

    const p1 = await openTvDevice(`./?clientType=CONTROLLER&room=${roomCode}`, true, "p1-pause");
    const p2 = await openTvDevice(`./?clientType=CONTROLLER&room=${roomCode}`, true, "p2-pause");

    await expect(p1.page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ", exact: true })).toBeVisible();
    await expect(p2.page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ", exact: true })).toBeVisible();

    await sendOverRoomSocket(tv.page, { type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } });
    await expect.poll(() => latestStatus(tv)).toBe("WAITING");
    await expect
      .poll(() => tv.packets.findLast((p) => p.type === "ROOM_STATUS")?.mode)
      .toBe("LINE_UP");

    await p1.page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ", exact: true }).tap();
    await p2.page.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ", exact: true }).tap();
    await tv.page.getByRole("button", { name: /НАЧАТЬ МАТЧ/ }).click();

    await expect.poll(() => latestStatus(tv)).toBe("PLAYING");
    await expect.poll(() => latestStatus(p1)).toBe("PLAYING");
    await expect.poll(() => latestStatus(p2)).toBe("PLAYING");

    // Ставим матч на паузу с ТВ -> pausedByTv = true
    await sendOverRoomSocket(tv.page, { type: "TV_TOGGLE_PAUSE" });
    await expect
      .poll(() => tv.packets.findLast((p) => p.type === "TV_PAUSE_CHANGED")?.isPaused)
      .toBe(true);
    await expect
      .poll(() => p1.packets.findLast((p) => p.type === "TV_PAUSE_CHANGED")?.isPaused)
      .toBe(true);

    // Пока матч на паузе, игровое действие отклоняется с GAME_PAUSED
    const pausedActive = [p1, p2].find((p) => latestSnapshot(p).role === latestSnapshot(p).state.currentTurn);
    const pausedOther = pausedActive === p1 ? p2 : p1;
    const pausedSecret =
      latestSnapshot(pausedOther).state.killerSecretId || latestSnapshot(pausedOther).state.detectiveSecretId;
    await sendOverRoomSocket(pausedActive.page, { type: "DUEL_ACCUSE", payload: { targetId: pausedSecret } });
    await expect
      .poll(() => pausedActive.packets.some((p) => p.type === "ACTION_REJECTED" && p.reason === "GAME_PAUSED"))
      .toBe(true);

    // Завершаем партию (TV_CONFIRM_RESTART допускается только из FINISHED), затем ставим паузу на ТВ
    await sendOverRoomSocket(tv.page, { type: "TV_TOGGLE_PAUSE" });
    await expect
      .poll(() => tv.packets.findLast((p) => p.type === "TV_PAUSE_CHANGED")?.isPaused)
      .toBe(false);
    await sendOverRoomSocket(pausedActive.page, { type: "DUEL_ACCUSE", payload: { targetId: pausedSecret } });
    await expect.poll(() => latestStatus(tv)).toBe("FINISHED");

    await sendOverRoomSocket(tv.page, { type: "TV_TOGGLE_PAUSE" });
    await expect
      .poll(() => tv.packets.findLast((p) => p.type === "TV_PAUSE_CHANGED")?.isPaused)
      .toBe(true);
    await expect
      .poll(() => p1.packets.findLast((p) => p.type === "TV_PAUSE_CHANGED")?.isPaused)
      .toBe(true);

    // Перезапускаем матч через TV_CONFIRM_RESTART из состояния паузы -> pausedByTv сбрасывается и матч продолжается
    const snapshotCount = (client) =>
      client.packets.filter((p) => p.type === "STATE_SNAPSHOT" || p.type === "STATE_UPDATE").length;
    const p1SnapshotsBeforeRestart = snapshotCount(p1);
    const p2SnapshotsBeforeRestart = snapshotCount(p2);

    await sendOverRoomSocket(tv.page, { type: "TV_CONFIRM_RESTART", payload: { roleAction: "SAME" } });
    await expect
      .poll(() => tv.packets.findLast((p) => p.type === "TV_PAUSE_CHANGED")?.isPaused)
      .toBe(false);
    await expect
      .poll(() => p1.packets.findLast((p) => p.type === "TV_PAUSE_CHANGED")?.isPaused)
      .toBe(false);
    await expect.poll(() => snapshotCount(p1)).toBeGreaterThan(p1SnapshotsBeforeRestart);
    await expect.poll(() => snapshotCount(p2)).toBeGreaterThan(p2SnapshotsBeforeRestart);
    await expect.poll(() => latestStatus(tv)).toBe("PLAYING");

    const activeAfterRestart = [p1, p2].find((p) => latestSnapshot(p).role === latestSnapshot(p).state.currentTurn);
    const otherAfterRestart = activeAfterRestart === p1 ? p2 : p1;
    const secretAfterRestart =
      latestSnapshot(otherAfterRestart).state.killerSecretId ||
      latestSnapshot(otherAfterRestart).state.detectiveSecretId;
    expect(secretAfterRestart).toBeTruthy();

    await sendOverRoomSocket(activeAfterRestart.page, {
      type: "DUEL_ACCUSE",
      payload: { targetId: secretAfterRestart },
    });
    await expect.poll(() => latestStatus(tv)).toBe("FINISHED");

    await assertNoStuckLoaders(tv.page, "tv-pause-final");
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
