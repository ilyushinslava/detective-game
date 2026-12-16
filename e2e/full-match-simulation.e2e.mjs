import { devices, expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });

async function device(context, name, errors) {
  await context.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1"
    ? route.continue() : route.abort());
  // Антивирус может вставить этот скрипт в локальный HTML. Не обращаемся к внешнему хосту.
  await context.route(/^https?:\/\/gc\.kis\.v2\.scr\.kaspersky-labs\.com\/[^/]+\/main\.js(?:\?.*)?$/,
    route => route.fulfill({ contentType: "application/javascript", body: "" }));
  const page = await context.newPage();
  const client = { page, name };
  page.on("pageerror", error => errors.push(name + ": " + error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(name + ": " + message.text() + " " + message.location().url.split("?")[0]);
  });
  page.on("websocket", socket => {
    const url = new URL(socket.url());
    if (!url.pathname.startsWith("/parties/main/")) return;
    const connection = { id: url.searchParams.get("clientId"), room: url.pathname.split("/").at(-1) };
    client.connection = connection;
    socket.on("framereceived", ({ payload }) => {
      if (client.connection !== connection || typeof payload !== "string") return;
      const packet = JSON.parse(payload);
      if (packet.type === "ROOM_STATUS") client.lobby = packet;
      if (packet.type === "SESSION_RESTORED") connection.resumed = packet.turnTimerPaused === false && packet.turnRemainingMs > 0;
      if (packet.type === "STATE_SNAPSHOT" || packet.type === "STATE_UPDATE") {
        connection.status = packet.status;
        connection.role = packet.role;
        connection.state = packet.state;
      }
      if (["ERROR", "ACTION_REJECTED", "SYNC_ERROR"].includes(packet.type)) {
        errors.push(name + ": " + packet.type + " " + (packet.reason ?? packet.message));
      }
    });
  });
  return client;
}

async function start(tv, players, mode) {
  await expect.poll(() => Object.keys(tv.lobby.players).sort()).toEqual(players.map(p => p.connection.id).sort());
  await expect(tv.page.getByText("ИГРОКИ В СЕТИ (" + players.length + ")")).toBeVisible();
  for (const { page } of players) await button(page, "ПОДТВЕРДИТЬ ГОТОВНОСТЬ").tap();
  await tv.page.getByRole("button", { name: /НАЧАТЬ МАТЧ/ }).click();
  for (const client of [tv, ...players]) {
    await expect.poll(() => client.connection).toMatchObject({ status: "PLAYING", state: { mode } });
  }
  expect(new Set(players.map(p => p.connection.id)).size).toBe(players.length);
}

async function reload(client) {
  const before = client.connection;
  const { page } = client;
  expect(await page.evaluate(room => !!sessionStorage.getItem("crime_city_auth_" + room), before.room)).toBe(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect.poll(() => client.connection !== before && client.connection?.status).toBe("PLAYING");
  const after = client.connection;
  expect(after.id).toBe(before.id);
  expect(after.room).toBe(before.room);
  expect(after.role).toBe(before.role);
  for (const key of ["mode", "board", "currentTurn", "activeSpyIndex", "spies", "duelAccusations",
    "killerSecretId", "detectiveSecretId", "log"]) {
    expect(after.state[key], client.name + " после F5, " + key).toEqual(before.state[key]);
  }
  if (before.role === "SPECTATOR") {
    await expect(page.getByRole("button", { name: /меню паузы/i })).toBeVisible();
  } else {
    expect(after.resumed).toBe(true);
    await expect(page.getByTestId("controller-locator")).toBeVisible();
  }
}

async function target(page, card, action) {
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
      await expect.soft(client.page.getByText(client === winner ? "ВАША ПОБЕДА" : "ВАШЕ ПОРАЖЕНИЕ",
        { exact: true }), client.name).toBeVisible();
    }
  }
}

async function duel(tv, players) {
  // У ТВ нет отдельной кнопки дуэли. Используем ту же команду, что и карточки режимов.
  await tv.page.evaluate(async () => {
    const url = performance.getEntriesByType("resource").find(r =>
      new URL(r.name).pathname.endsWith("/src/utils/partyPeer.ts")).name;
    const { partyService } = await import(url);
    partyService.sendAction({ type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } });
  });
  await expect.poll(() => tv.lobby.mode).toBe("LINE_UP");
  await start(tv, players, "LINE_UP");
  const first = players.find(p => p.connection.role === tv.connection.state.currentTurn);
  const second = players.find(p => p !== first);
  const secret = p => p.connection.state.killerSecretId || p.connection.state.detectiveSecretId;
  const cards = tv.connection.state.board.flat();
  const portraits = first.page.getByTestId("controller-locator").getByRole("button");
  await expect(portraits).toHaveCount(cards.length);
  await expect.poll(() => portraits.evaluateAll(nodes => nodes.filter(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return width < 44 || height < 44 ||
      !node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  }).map(node => node.ariaLabel))).toEqual([]);
  const miss = cards.find(c => !players.some(p => secret(p) === c.id));
  await first.page.getByTestId("controller-locator").getByRole("button", { name: miss.name, exact: true }).tap();
  const stamp = first.page.getByTestId("selected-target-stamp-btn");
  const mark = first.page.getByTestId("dossier-stamp-" + miss.id);
  await stamp.tap();
  await expect(mark).toBeVisible();
  await stamp.tap();
  await expect(mark).toHaveCount(0);
  await target(first.page, miss, "Обвинение");
  for (const client of [tv, ...players]) {
    await expect.poll(() => client.connection.state.duelAccusations).toMatchObject([{ isHit: false }]);
  }
  await reload(second);
  await reload(tv);
  await target(second.page, cards.find(c => c.id === secret(first)), "Обвинение");
  await checkResult(tv, players, second);
  expect(tv.connection.state.winReason).toBe("ACCUSATION");
  expect(tv.connection.state.winner).toBe(second.connection.role);
}

async function shift(page, row, index) {
  await button(page, "Маневр").tap();
  await button(page, row ? "Горизонталь" : "Вертикаль").tap();
  await page.getByText((row ? "РЯД #" : "СТОЛБЕЦ #") + (index + 1), { exact: true }).tap();
  await button(page, row ? "ВПРАВО" : "ВНИЗ").tap();
}

async function spies(tv, players) {
  await start(tv, players, "SECRET_SERVICE");
  const agents = players.map(p => p.connection.state.spies.findIndex(s => s.secretId));
  expect(agents).toEqual([0, 1, 2, 3]);
  expect(tv.connection.state.spyTargetTrophies).toBe(2);

  // Тест видит личные экраны. Подводим цель к четвёртому агенту обычными
  // циклическими сдвигами. Пока ждём его хода, двигаем посторонний ряд.
  for (let turn = 0; turn < 32; turn++) {
    const { board, activeSpyIndex, spies } = tv.connection.state;
    expect(spies.every(s => !s.secretId)).toBe(true);
    const position = index => {
      const own = players[index].connection.state.spies;
      expect(own.filter(s => s.secretId)).toHaveLength(1);
      const r = board.findIndex(row => row.some(c => c.id === own[index].secretId));
      const c = board[r].findIndex(card => card.id === own[index].secretId);
      return { r, c, card: board[r][c] };
    };
    const agent = position(3);
    const victim = position(0);
    const dr = Math.abs(agent.r - victim.r);
    const dc = Math.abs(agent.c - victim.c);
    const page = players[activeSpyIndex].page;
    if (dr <= 1 && dc <= 1) {
      if (activeSpyIndex === 3) {
        await target(page, victim.card, "Разоблачение");
      } else {
        await shift(page, true, board.findIndex((_, i) => i !== agent.r && i !== victim.r));
      }
    } else if (dr === 0 || (dc > 0 && dr > 1)) {
      await shift(page, false, victim.c);
    } else {
      await shift(page, true, victim.r);
    }
    for (const client of [tv, ...players]) {
      await expect.poll(() => client.connection.state.activeSpyIndex).toBe((activeSpyIndex + 1) % 4);
    }
    if (turn === 0) {
      await reload(players[1]);
      await reload(tv);
    }
    if (tv.connection.state.winner) break;
  }
  expect(tv.connection.state.spies.map(s => s.trophies)).toEqual([0, 0, 0, 2]);
  await checkResult(tv, players, players[3]);
  await expect(tv.page.getByRole("heading", { name: /ПОБЕДА/ })).toContainText(tv.connection.state.spies[3].name);
  for (const [index, player] of players.entries()) {
    expect(player.connection.state.mySpyIndex).toBe(index);
    await expect(player.page.getByText(tv.connection.state.spies[index].name, { exact: true })).toBeVisible();
  }
}

test("ТВ и четыре телефона: LINE_UP вдвоём, затем SECRET_SERVICE вчетвером с F5", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const errors = [];
  const contexts = [];
  try {
    for (let i = 0; i < 5; i++) {
      contexts.push(await browser.newContext({
        ...(i ? devices["Pixel 5"] : {}),
        viewport: i ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
        baseURL, serviceWorkers: "block", reducedMotion: "reduce",
      }));
    }
    const [tv, ...phones] = await Promise.all(contexts.map((context, i) =>
      device(context, i ? "Телефон " + i : "ТВ", errors)));
    await tv.page.goto("./?clientType=TV_DISPLAY&lanHost=127.0.0.1");
    await expect(tv.page).toHaveURL(/room=\d{5}/);
    await expect(tv.page.getByRole("img", { name: /^[.-]{7}$/ })).toBeVisible();
    const room = new URL(tv.page.url()).searchParams.get("room");
    const join = async phone => {
      await phone.page.goto("./?clientType=CONTROLLER&room=" + room);
      await expect(button(phone.page, "ПОДТВЕРДИТЬ ГОТОВНОСТЬ")).toBeVisible();
    };
    await test.step("Очная ставка", async () => {
      for (const phone of phones.slice(0, 2)) await join(phone);
      await duel(tv, phones.slice(0, 2));
      await button(tv.page, "В ТВ-ЛОББИ").click();
      await expect.poll(() => tv.lobby.status).toBe("WAITING");
    });
    await test.step("Секретная служба", async () => {
      await tv.page.getByRole("button", { name: /ШПИОНЫ/ }).click();
      await expect.poll(() => tv.lobby.mode).toBe("SECRET_SERVICE");
      for (const phone of phones.slice(2)) await join(phone);
      await spies(tv, phones);
    });
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    expect.soft(errors).toEqual([]);
  }
});
