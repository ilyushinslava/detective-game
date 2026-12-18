import { devices, expect, test } from "@playwright/test";
import {
  assertNoStuckLoaders,
  attachRedFlagGuards,
  installSocketHook,
  routeLocalOnly,
  sendOverRoomSocket,
} from "./_helpers.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });

const LONG_NICKNAMES = [
  "ДетективМаксимилиан", // 19 символов
  "АгентАлександрова99", // 19 символов
  "ИнспекторВоронов17",  // 18 символов
  "КонспираторСоколов",  // 18 символов
];

async function createDevice(context, name, errors, nickname) {
  await routeLocalOnly(context);
  await installSocketHook(context);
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
  await expect(tv.page.getByText("ИГРОКИ В СЕТИ (" + players.length + ")")).toBeVisible();

  // Проверяем длинные позывные (16-20 символов) на ТВ: line-clamp-2 + overflow-wrap, без truncate и горизонтального переполнения
  const tvNameIssues = await tv.page.evaluate((expectedNames) => {
    const issues = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      issues.push(`horizontal-overflow:${document.documentElement.scrollWidth}>${window.innerWidth}`);
    }
    for (const nick of expectedNames) {
      const el = [...document.querySelectorAll("div, span")].find(
        (node) => node.children.length === 0 && node.textContent?.trim() === nick
      );
      if (!el) {
        issues.push(`missing:${nick}`);
        continue;
      }
      const cls = el.className || "";
      if (cls.includes("truncate")) issues.push(`truncate:${nick}`);
      if (!cls.includes("line-clamp-2")) issues.push(`no-line-clamp-2:${nick}`);
    }
    return issues;
  }, players.map((p) => p.nickname));
  expect(tvNameIssues, "Длинные позывные на ТВ").toEqual([]);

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
    await expect(page.getByRole("button", { name: /меню паузы/i })).toBeVisible();
  } else {
    expect(after.resumed).toBe(true);
    await expect(page.getByTestId("controller-locator")).toBeVisible();
  }
}

async function targetCard(page, card, action) {
  await page.getByTestId("controller-locator").getByRole("button", { name: card.name, exact: true }).tap();
  await button(page, action).tap();
  await button(page, "Подтвердить").tap();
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
  await sendOverRoomSocket(tv.page, { type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } });
  await expect.poll(() => tv.lobby?.mode).toBe("LINE_UP");
  await startMatch(tv, players, "LINE_UP");

  const first = players.find((p) => p.connection.role === tv.connection.state.currentTurn);
  const second = players.find((p) => p !== first);
  const secret = (p) => p.connection.state.killerSecretId || p.connection.state.detectiveSecretId;
  const cards = tv.connection.state.board.flat();

  // Все 25 карточек 5x5 >= 44x44 и кликабельны по центру (регрессия «Наталья Петрова» / АЛИБИ)
  const portraits = first.page.getByTestId("controller-locator").getByRole("button");
  await expect(portraits).toHaveCount(25);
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
  await button(page, row ? "Горизонталь" : "Вертикаль").tap();
  await page.getByText((row ? "РЯД #" : "СТОЛБЕЦ #") + (index + 1), { exact: true }).tap();
  await button(page, row ? "ВПРАВО" : "ВНИЗ").tap();
}

async function runSpies(tv, players) {
  await startMatch(tv, players, "SECRET_SERVICE");
  const agents = players.map((p) => p.connection.state.spies.findIndex((s) => s.secretId));
  expect(agents).toEqual([0, 1, 2, 3]);
  expect(tv.connection.state.spyTargetTrophies).toBe(3);

  for (let turn = 0; turn < 32; turn++) {
    const { board, activeSpyIndex, spies } = tv.connection.state;
    expect(spies.every((s) => !s.secretId)).toBe(true);
    const position = (index) => {
      const own = players[index].connection.state.spies;
      expect(own.filter((s) => s.secretId)).toHaveLength(1);
      const r = board.findIndex((row) => row.some((c) => c.id === own[index].secretId));
      const c = board[r].findIndex((card) => card.id === own[index].secretId);
      return { r, c, card: board[r][c] };
    };
    const agent = position(3);
    const victim = position(0);
    const dr = Math.abs(agent.r - victim.r);
    const dc = Math.abs(agent.c - victim.c);
    const page = players[activeSpyIndex].page;
    if (dr <= 1 && dc <= 1) {
      if (activeSpyIndex === 3) {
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
      await expect.poll(() => client.connection.state.activeSpyIndex).toBe((activeSpyIndex + 1) % 4);
    }
    if (turn === 0) {
      await reloadClient(players[1]);
      await reloadClient(tv);
    }
    if (tv.connection.state.winner) break;
  }
  expect(tv.connection.state.spies.map((s) => s.trophies)).toEqual([0, 0, 0, 3]);
  await checkResult(tv, players, players[3]);
  await expect(tv.page.getByRole("heading", { name: /ПОБЕДА/ })).toContainText(tv.connection.state.spies[3].name);
  for (const [index, player] of players.entries()) {
    expect(player.connection.state.mySpyIndex).toBe(index);
    await expect(player.page.getByText(tv.connection.state.spies[index].name, { exact: true })).toBeVisible();
  }
}

test("6. ТВ и четыре телефона: 25 карточек 5x5 в LINE_UP, длинные позывные 16-20 символов и SECRET_SERVICE с F5", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const errors = [];
  const contexts = [];
  try {
    for (let i = 0; i < 5; i++) {
      contexts.push(
        await browser.newContext({
          ...(i ? devices["Pixel 5"] : {}),
          viewport: i ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
          baseURL,
          reducedMotion: "reduce",
        })
      );
    }
    const [tv, ...phones] = await Promise.all(
      contexts.map((context, i) =>
        createDevice(context, i ? "Телефон " + i : "ТВ", errors, i ? LONG_NICKNAMES[i - 1] : null)
      )
    );

    await tv.page.goto("./?clientType=TV_DISPLAY&lanHost=127.0.0.1");
    await expect(tv.page).toHaveURL(/room=\d{5}/);
    await expect(tv.page.getByRole("img", { name: /^[.-]{7}$/ })).toBeVisible();
    const room = new URL(tv.page.url()).searchParams.get("room");

    const joinPhone = async (phone) => {
      await phone.page.goto("./?clientType=CONTROLLER&room=" + room);
      await expect(button(phone.page, "ПОДТВЕРДИТЬ ГОТОВНОСТЬ")).toBeVisible();
    };

    await test.step("Очная ставка (2 телефона, 25 карточек 5x5)", async () => {
      for (const phone of phones.slice(0, 2)) await joinPhone(phone);
      await runDuel(tv, phones.slice(0, 2));
      await button(tv.page, "В ТВ-ЛОББИ").click();
      await expect.poll(() => tv.lobby?.status).toBe("WAITING");
    });

    await test.step("Секретная служба (4 телефона с длинными позывными + F5)", async () => {
      await tv.page.getByRole("button", { name: /ШПИОНЫ/ }).click();
      await expect.poll(() => tv.lobby?.mode).toBe("SECRET_SERVICE");
      for (const phone of phones.slice(2)) await joinPhone(phone);
      await runSpies(tv, phones);
    });

    await assertNoStuckLoaders(tv.page, "tv-final");
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
