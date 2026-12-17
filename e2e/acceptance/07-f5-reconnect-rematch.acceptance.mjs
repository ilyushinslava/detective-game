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
    player.socketCount += 1;
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string") return;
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

test("7. F5-реконнект в ключевых фазах (WAITING, PLAYING) через sessionStorage + защита от самоподтверждения реванша", async ({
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
    await guest.page.getByRole("button", { name: "Войти ➔", exact: true }).click();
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

    // 2) Фаза WAITING: F5 у гостя -> автореконнект в ту же комнату
    const socketsBeforeWaitingF5 = guest.socketCount;
    await guest.page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(() => guest.socketCount).toBeGreaterThan(socketsBeforeWaitingF5);
    await expect.poll(() => guest.room).toBe(host.room);

    // 3) Старт матча (обе стороны нажимают «ГОТОВ» в RoleRevealModal -> PLAYING)
    await expect(guest.page.getByRole("button", { name: /^ГОТОВ$/i })).toBeEnabled({ timeout: 10_000 });
    await guest.page.getByRole("button", { name: /^ГОТОВ$/i }).click();
    await expect(host.page.getByRole("button", { name: /^ГОТОВ$/i })).toBeEnabled({ timeout: 10_000 });
    await host.page.getByRole("button", { name: /^ГОТОВ$/i }).click();

    await expect.poll(() => latestStatus(host), { timeout: 10_000 }).toBe("PLAYING");
    await expect.poll(() => latestStatus(guest), { timeout: 10_000 }).toBe("PLAYING");

    // 4) Фаза PLAYING: F5 у хоста -> восстановление роли, доски и хода
    const beforePlay = latestSnapshot(host);
    const socketsBeforePlayF5 = host.socketCount;
    await host.page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(() => host.socketCount).toBeGreaterThan(socketsBeforePlayF5);
    await expect.poll(() => latestStatus(host)).toBe("PLAYING");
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

    const rejectedBefore = host.packets.filter((p) => p.type === "ACTION_REJECTED").length;
    await sendOverRoomSocket(host.page, { type: "CONFIRM_RESTART" });
    await expect
      .poll(() =>
        host.packets
          .slice(rejectedBefore)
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
