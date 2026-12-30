import { devices, expect, test } from "@playwright/test";
import {
  assertNoStuckLoaders,
  attachRedFlagGuards,
  mockLocalProfileInit,
  routeLocalOnly,
} from "./acceptance/_helpers.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });

async function createDevice(context, name, errors, nickname) {
  await routeLocalOnly(context);
  await mockLocalProfileInit(context);
  if (nickname) {
    await context.addInitScript((nick) => {
      localStorage.setItem("crime_city_callsign", nick);
    }, nickname);
  }
  const page = await context.newPage();
  const client = { page, name, nickname };
  attachRedFlagGuards(page, errors, name);
  page.on("websocket", (socket) => {
    const url = new URL(socket.url());
    if (!url.pathname.startsWith("/parties/main/")) return;
    const connection = { id: url.searchParams.get("clientId"), room: url.pathname.split("/").at(-1) };
    client.connection = connection;
    socket.on("framereceived", ({ payload }) => {
      if (client.connection !== connection || typeof payload !== "string") return;
      const packet = JSON.parse(payload);
      if (packet.type === "ROOM_STATUS") client.lobby = packet;
      if (packet.type === "SESSION_RESTORED") {
        connection.resumed = packet.turnTimerPaused === false && packet.turnRemainingMs > 0;
      }
      if (packet.type === "STATE_SNAPSHOT" || packet.type === "STATE_UPDATE") {
        connection.status = packet.status;
        connection.role = packet.role;
        connection.state = packet.state;
      }
      if (["ERROR", "ACTION_REJECTED", "SYNC_ERROR"].includes(packet.type)) {
        errors.push(`${name}: ${packet.type} ${packet.reason ?? packet.message}`);
      }
    });
  });
  return client;
}

async function startMatch(tv, players, mode) {
  await expect.poll(() => Object.keys(tv.lobby?.players || {}).sort()).toEqual(players.map((p) => p.connection.id).sort());
  await expect(tv.page.getByText("ИГРОКИ (" + players.length + ")")).toBeVisible();

  await tv.checkLobby?.(tv.page, players);

  for (const { page } of players) await button(page, "ПОДТВЕРДИТЬ ГОТОВНОСТЬ").tap();
  await tv.page.getByRole("button", { name: /НАЧАТЬ МАТЧ/ }).click();
  for (const client of [tv, ...players]) {
    await expect.poll(() => client.connection).toMatchObject({ status: "PLAYING", state: { mode } });
  }
  expect(new Set(players.map((p) => p.connection.id)).size).toBe(players.length);
}

async function reloadClient(client) {
  const before = client.connection;
  const { page } = client;
  expect(await page.evaluate((room) => !!sessionStorage.getItem("crime_city_auth_" + room), before.room)).toBe(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect.poll(() => client.connection !== before && client.connection?.status).toBe("PLAYING");
  const after = client.connection;
  expect(after.id).toBe(before.id);
  expect(after.room).toBe(before.room);
  expect(after.role).toBe(before.role);
  for (const key of [
    "mode",
    "board",
    "currentTurn",
    "activeSpyIndex",
    "spies",
    "duelAccusations",
    "killerSecretId",
    "detectiveSecretId",
    "log",
  ]) {
    expect(after.state[key], `${client.name} после F5 (${key})`).toEqual(before.state[key]);
  }
  if (before.role === "SPECTATOR") {
    await expect(page.getByRole("button", { name: /пауза/i })).toBeVisible();
  } else {
    expect(after.resumed).toBe(true);
    await expect(page.getByTestId("controller-locator")).toBeVisible();
  }
}

async function targetCard(page, card, action) {
  await page.getByTestId("controller-locator").getByRole("button", { name: card.name, exact: true }).tap();
  await button(page, action).tap();
}

async function checkResult(tv, players, winner) {
  await expect(tv.page.getByRole("heading", { name: /ПОБЕДА/ })).toBeVisible();
  for (const client of [tv, ...players]) {
    await expect.poll(() => client.connection.status).toBe("FINISHED");
    expect(client.connection.state.winner).toBeTruthy();
    expect(client.connection.state.winner).toBe(tv.connection.state.winner);
    if (client !== tv) {
      await expect(
        client.page.getByText(client === winner ? "ВАША ПОБЕДА" : "ВАШЕ ПОРАЖЕНИЕ", { exact: true }),
        client.name
      ).toBeVisible();
    }
  }
}

async function runDuel(tv, players) {
  await tv.sendAction(tv.page, { type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } });
  await expect.poll(() => tv.lobby?.mode).toBe("LINE_UP");
  await startMatch(tv, players, "LINE_UP");

  const first = players.find((p) => p.connection.role === tv.connection.state.currentTurn);
  const second = players.find((p) => p !== first);
  const secret = (p) => p.connection.state.killerSecretId || p.connection.state.detectiveSecretId;
  const board = tv.connection.state.board;
  if (tv.expectedBoardSize) {
    expect(board).toHaveLength(tv.expectedBoardSize);
    for (const row of board) expect(row).toHaveLength(tv.expectedBoardSize);
  }
  const cards = board.flat();

  // Все карточки >= 44x44 и кликабельны по центру (регрессия «Наталья Петрова» / АЛИБИ)
  const portraits = first.page.getByTestId("controller-locator").getByRole("button");
  await expect(portraits).toHaveCount(cards.length);
  await expect
    .poll(() =>
      portraits.evaluateAll((nodes) =>
        nodes
          .filter((node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return (
              width < 44 ||
              height < 44 ||
              !node.contains(document.elementFromPoint(x + width / 2, y + height / 2))
            );
          })
          .map((node) => node.ariaLabel)
      )
    )
    .toEqual([]);

  const miss = cards.find((c) => !players.some((p) => secret(p) === c.id));
  await first.page.getByTestId("controller-locator").getByRole("button", { name: miss.name, exact: true }).tap();
  const stamp = first.page.getByTestId("selected-target-stamp-btn");
  const mark = first.page.getByTestId("dossier-stamp-" + miss.id);
  await stamp.tap();
  await expect(mark).toBeVisible();
  await stamp.tap();
  await expect(mark).toHaveCount(0);

  await targetCard(first.page, miss, "Обвинение");
  for (const client of [tv, ...players]) {
    await expect.poll(() => client.connection.state.duelAccusations).toMatchObject([{ isHit: false }]);
  }
  await reloadClient(second);
  await reloadClient(tv);
  await targetCard(second.page, cards.find((c) => c.id === secret(first)), "Обвинение");
  await checkResult(tv, players, second);
  expect(tv.connection.state.winReason).toBe("ACCUSATION");
  expect(tv.connection.state.winner).toBe(second.connection.role);
}

async function shiftLine(page, row, index) {
  await button(page, "Маневр").tap();
  await page.getByTestId(row ? "shift-axis-row" : "shift-axis-col").tap();
  await page.getByTestId("shift-track-" + index).press(row ? "ArrowRight" : "ArrowDown");
}

async function runSpies(tv, players) {
  await startMatch(tv, players, "SECRET_SERVICE");
  const count = players.length;
  const last = count - 1;
  const goal = count >= 6 ? 5 : count >= 3 ? 4 : 3;
  const agents = players.map((p) => p.connection.state.spies.findIndex((s) => s.secretId));
  expect(agents).toEqual(players.map((_, i) => i));
  expect(tv.connection.state.spyTargetTrophies).toBe(goal);

  for (let turn = 0; turn < 48; turn++) {
    const { board, activeSpyIndex, spies } = tv.connection.state;
    expect(activeSpyIndex).toBe(turn % count);
    expect(spies[last].trophies).toBeLessThan(goal);
    expect(spies.every((s) => !s.secretId)).toBe(true);
    const position = (index) => {
      const own = players[index].connection.state.spies;
      expect(own.filter((s) => s.secretId)).toHaveLength(1);
      const r = board.findIndex((row) => row.some((c) => c.id === own[index].secretId));
      const c = board[r].findIndex((card) => card.id === own[index].secretId);
      return { r, c, card: board[r][c] };
    };
    const agent = position(last);
    const victim = position(0);
    const dr = Math.abs(agent.r - victim.r);
    const dc = Math.abs(agent.c - victim.c);
    const page = players[activeSpyIndex].page;
    if (dr <= 1 && dc <= 1) {
      if (activeSpyIndex === last) {
        await targetCard(page, victim.card, "Разоблачение");
      } else {
        await shiftLine(page, true, board.findIndex((_, i) => i !== agent.r && i !== victim.r));
      }
    } else if (dr === 0 || (dc > 0 && dr > 1)) {
      await shiftLine(page, false, victim.c);
    } else {
      await shiftLine(page, true, victim.r);
    }
    for (const client of [tv, ...players]) {
      await expect.poll(() => client.connection.state.activeSpyIndex).toBe((turn + 1) % count);
    }
    if (turn === 0) {
      await reloadClient(players[1]);
      await reloadClient(tv);
    }
    if (tv.connection.state.winner) break;
  }
  expect(tv.connection.state.spies.map((s) => s.trophies)).toEqual(players.map((_, i) => i === last ? goal : 0));
  await checkResult(tv, players, players[last]);
  await expect(tv.page.getByRole("heading", { name: /ПОБЕДА/ })).toContainText(tv.connection.state.spies[last].name);
  for (const [index, player] of players.entries()) {
    expect(player.connection.state.mySpyIndex).toBe(index);
    await expect(player.page.getByText(tv.connection.state.spies[index].name, { exact: true })).toBeVisible();
  }
}

export async function runFullMatch({ browser, baseURL }, {
  playerCount = 4,
  nicknames = [],
  serviceWorkers = "allow",
  prepareTV,
  sendAction,
  checkLobby,
  expectedBoardSize,
}) {
  test.setTimeout(150_000);
  const errors = [];
  const contexts = [];
  try {
    for (let i = 0; i <= playerCount; i++) {
      contexts.push(
        await browser.newContext({
          ...(i ? devices["Pixel 5"] : {}),
          viewport: i ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
          baseURL,
          serviceWorkers,
          reducedMotion: "reduce",
        })
      );
    }
    await prepareTV?.(contexts[0]);
    const [tv, ...phones] = await Promise.all(
      contexts.map((context, i) =>
        createDevice(context, i ? "Телефон " + i : "ТВ", errors, i ? nicknames[i - 1] : null)
      )
    );

    Object.assign(tv, { sendAction, checkLobby, expectedBoardSize });
    await tv.page.goto("./?clientType=TV_DISPLAY&lanHost=127.0.0.1");
    await expect(tv.page).toHaveURL(/room=\d{5}/);
    await expect(tv.page.getByRole("img", { name: /^[.-]{7}$/ })).toBeVisible();
    const room = new URL(tv.page.url()).searchParams.get("room");

    const joinPhone = async (phone) => {
      await phone.page.goto("./?clientType=CONTROLLER&room=" + room);
      await expect(button(phone.page, "ПОДТВЕРДИТЬ ГОТОВНОСТЬ")).toBeVisible();
    };

    await test.step("Очная ставка (2 телефона)", async () => {
      for (const phone of phones.slice(0, 2)) await joinPhone(phone);
      await runDuel(tv, phones.slice(0, 2));
      await button(tv.page, "В ТВ-ЛОББИ").click();
      await expect.poll(() => tv.lobby?.status).toBe("WAITING");
    });

    await test.step(`Секретная служба (${playerCount} телефона + F5)`, async () => {
      await tv.page.getByRole("button", { name: /ШПИОНЫ/ }).click();
      await expect.poll(() => tv.lobby?.mode).toBe("SECRET_SERVICE");
      for (const phone of phones.slice(2)) await joinPhone(phone);
      await runSpies(tv, phones);
    });

    await assertNoStuckLoaders(tv.page, "tv-final");
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    expect.soft(errors).toEqual([]);
  }
}
