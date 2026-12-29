import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const OUT_DIR = path.resolve("test-results", "secret-service-9p");
fs.mkdirSync(OUT_DIR, { recursive: true });

const TV_VIEWPORT = { width: 1280, height: 720 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };

function attachErrorCollector(page, label, pageErrors, consoleErrors, http404s) {
  page.on("pageerror", (err) => {
    pageErrors.push(`[${label} pageerror] ${err.message}\n${err.stack || ""}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(`[${label} console.error] ${msg.text()}`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      http404s.push(`[${label} HTTP ${res.status()}] ${res.url()}`);
    }
  });
}

async function createLocalContext(browser, baseURL, viewport) {
  const context = await browser.newContext({
    baseURL,
    viewport,
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.hostname === "127.0.0.1" || url.hostname === "localhost"
      ? route.continue()
      : route.abort();
  });
  return context;
}

async function inspectTvLobby(tv, expectedPlayers) {
  return tv.evaluate((expected) => {
    const doc = document.documentElement;
    const root = document.querySelector(".tv-cinema-lobby");
    const slotsContainer = document.querySelector(".tv-slots");
    const slotEls = slotsContainer ? Array.from(slotsContainer.children) : [];
    const readyPlayerEls = Array.from(document.querySelectorAll("[data-player-ready]"));
    const startBtn = document.querySelector("[data-tv-start-btn]");

    const clippedSlots = [];
    const containerRect = slotsContainer?.getBoundingClientRect();
    for (let i = 0; i < slotEls.length; i++) {
      const r = slotEls[i].getBoundingClientRect();
      if (
        r.width <= 0 ||
        r.height <= 0 ||
        r.left < -0.5 ||
        r.top < -0.5 ||
        r.right > window.innerWidth + 0.5 ||
        r.bottom > window.innerHeight + 0.5 ||
        (containerRect && (r.bottom > containerRect.bottom + 1 || r.right > containerRect.right + 1))
      ) {
        clippedSlots.push({
          index: i,
          rect: { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height },
        });
      }
    }

    const startRect = startBtn?.getBoundingClientRect() ?? null;
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      docScroll: {
        scrollW: doc.scrollWidth,
        clientW: doc.clientWidth,
        scrollH: doc.scrollHeight,
        clientH: doc.clientHeight,
      },
      rootScroll: root
        ? {
            scrollW: root.scrollWidth,
            clientW: root.clientWidth,
            scrollH: root.scrollHeight,
            clientH: root.clientHeight,
          }
        : null,
      slotsScroll: slotsContainer
        ? {
            scrollW: slotsContainer.scrollWidth,
            clientW: slotsContainer.clientWidth,
            scrollH: slotsContainer.scrollHeight,
            clientH: slotsContainer.clientHeight,
            compactGrid: slotsContainer.getAttribute("data-compact-grid"),
          }
        : null,
      totalSlots: slotEls.length,
      readyPlayers: readyPlayerEls.length,
      expectedPlayers: expected,
      clippedSlots,
      startBtnInView: startRect
        ? startRect.top >= 0 &&
          startRect.left >= 0 &&
          startRect.bottom <= window.innerHeight + 0.5 &&
          startRect.right <= window.innerWidth + 0.5
        : false,
      startBtnBottom: startRect?.bottom ?? null,
    };
  }, expectedPlayers);
}

async function inspectTvBoard(tv, expectedBoardSize, expectedPlayers) {
  return tv.evaluate(
    ({ boardSize, playerCount }) => {
      const doc = document.documentElement;
      const header = document.querySelector('[data-testid="tv-board-header"]');
      const colIndices = document.querySelector('[data-testid="tv-board-col-indices"]');
      const rowIndices = document.querySelector('[data-testid="tv-board-row-indices"]');
      const standings = document.querySelector('[data-testid="tv-spy-standings"]');

      // Header single-line check
      let headerInfo = null;
      if (header) {
        const hRect = header.getBoundingClientRect();
        const leftGroup = header.firstElementChild;
        const leftItems = leftGroup ? Array.from(leftGroup.children) : [];
        const wrappedTexts = [];
        for (const el of header.querySelectorAll("span")) {
          const text = el.textContent?.trim();
          if (!text) continue;
          const style = getComputedStyle(el);
          if (style.display === "none") continue;
          const range = document.createRange();
          range.selectNodeContents(el);
          const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
          const distinctLines = new Set(rects.map((r) => Math.round(r.top))).size;
          if (distinctLines > 1) {
            wrappedTexts.push({ text, lines: distinctLines });
          }
        }
        headerInfo = {
          height: Math.round(hRect.height * 10) / 10,
          top: Math.round(hRect.top * 10) / 10,
          bottom: Math.round(hRect.bottom * 10) / 10,
          scrollW: header.scrollWidth,
          clientW: header.clientWidth,
          scrollH: header.scrollHeight,
          clientH: header.clientHeight,
          wrappedTexts,
          leftItemsCount: leftItems.length,
        };
      }

      // Grid cells check
      const gridWrapper = colIndices?.parentElement?.querySelector(".col-start-2.row-start-2");
      const cellsGrid = gridWrapper?.querySelector(".grid");
      const cells = cellsGrid ? Array.from(cellsGrid.children) : [];
      const clippedCells = [];
      let minCellW = Infinity;
      let minCellH = Infinity;
      const gridRect = cellsGrid?.getBoundingClientRect();
      for (let i = 0; i < cells.length; i++) {
        const r = cells[i].getBoundingClientRect();
        minCellW = Math.min(minCellW, r.width);
        minCellH = Math.min(minCellH, r.height);
        if (
          r.width <= 0 ||
          r.height <= 0 ||
          r.left < -0.5 ||
          r.top < -0.5 ||
          r.right > window.innerWidth + 0.5 ||
          r.bottom > window.innerHeight + 0.5 ||
          (gridRect && (r.right > gridRect.right + 1 || r.bottom > gridRect.bottom + 1))
        ) {
          clippedCells.push({
            index: i,
            rect: { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height },
          });
        }
      }

      // Standings (trophy table) check
      const spyRows = Array.from(document.querySelectorAll('[data-testid^="tv-spy-row-"]'));
      const standingsParent = standings?.parentElement;
      const standingsFolder = standings?.closest(".neo-dossier-folder");
      const folderRect = standingsFolder?.getBoundingClientRect();
      const clippedSpyRows = [];
      for (let i = 0; i < spyRows.length; i++) {
        const r = spyRows[i].getBoundingClientRect();
        if (
          r.width <= 0 ||
          r.height <= 0 ||
          r.left < -0.5 ||
          r.top < -0.5 ||
          r.right > window.innerWidth + 0.5 ||
          r.bottom > window.innerHeight + 0.5 ||
          (folderRect && (r.bottom > folderRect.bottom + 1 || r.right > folderRect.right + 1))
        ) {
          clippedSpyRows.push({
            index: i,
            text: spyRows[i].textContent?.trim(),
            rect: { l: r.left, t: r.top, r: r.right, b: r.bottom },
          });
        }
      }

      return {
        viewport: { w: window.innerWidth, h: window.innerHeight },
        docScroll: {
          scrollW: doc.scrollWidth,
          clientW: doc.clientWidth,
          scrollH: doc.scrollHeight,
          clientH: doc.clientHeight,
        },
        headerInfo,
        colIndicesCount: colIndices ? colIndices.children.length : 0,
        rowIndicesCount: rowIndices ? rowIndices.children.length : 0,
        cellsCount: cells.length,
        expectedCells: boardSize * boardSize,
        minCellSize: {
          w: Number.isFinite(minCellW) ? Math.round(minCellW * 10) / 10 : 0,
          h: Number.isFinite(minCellH) ? Math.round(minCellH * 10) / 10 : 0,
        },
        clippedCells,
        standingsInfo: standings
          ? {
              columns: standings.getAttribute("data-columns"),
              rowCount: spyRows.length,
              expectedPlayers: playerCount,
              scrollH: standings.scrollHeight,
              clientH: standings.clientHeight,
              scrollW: standings.scrollWidth,
              clientW: standings.clientWidth,
              parentScrollH: standingsParent?.scrollHeight ?? 0,
              parentClientH: standingsParent?.clientHeight ?? 0,
              clippedSpyRows,
            }
          : null,
      };
    },
    { boardSize: expectedBoardSize, playerCount: expectedPlayers }
  );
}

async function inspectControllerShiftCols(phone, expectedCols) {
  return phone.evaluate((cols) => {
    const doc = document.documentElement;
    const container = document.querySelector('[data-testid="shift-tracks-container"]');
    const tracks = Array.from(document.querySelectorAll('[data-testid^="shift-track-"]'));
    const containerRect = container?.getBoundingClientRect();
    const clippedTracks = [];
    let minW = Infinity;
    for (let i = 0; i < tracks.length; i++) {
      const r = tracks[i].getBoundingClientRect();
      minW = Math.min(minW, r.width);
      if (
        r.width <= 0 ||
        r.height <= 0 ||
        r.left < -0.5 ||
        r.top < -0.5 ||
        r.right > window.innerWidth + 0.5 ||
        r.bottom > window.innerHeight + 0.5 ||
        (containerRect && (r.right > containerRect.right + 1 || r.bottom > containerRect.bottom + 1))
      ) {
        clippedTracks.push({
          index: i,
          rect: { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height },
        });
      }
    }
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      docScroll: {
        scrollW: doc.scrollWidth,
        clientW: doc.clientWidth,
        scrollH: doc.scrollHeight,
        clientH: doc.clientHeight,
      },
      containerScroll: container
        ? {
            scrollW: container.scrollWidth,
            clientW: container.clientWidth,
            scrollH: container.scrollHeight,
            clientH: container.clientHeight,
          }
        : null,
      tracksCount: tracks.length,
      expectedCols: cols,
      minTrackWidth: Number.isFinite(minW) ? Math.round(minW * 10) / 10 : 0,
      clippedTracks,
    };
  }, expectedCols);
}

async function runSecretServiceScenario({ browser, baseURL, playerCount, boardSize, captureLobby, boardScreenshotName, captureControllerShift }) {
  const room = `ss${playerCount}p-${randomUUID().slice(0, 6)}`;
  const pageErrors = [];
  const consoleErrors = [];
  const http404s = [];
  const contexts = [];
  const phones = [];

  try {
    const tvContext = await createLocalContext(browser, baseURL, TV_VIEWPORT);
    contexts.push(tvContext);
    const tv = await tvContext.newPage();
    attachErrorCollector(tv, `TV-${playerCount}p`, pageErrors, consoleErrors, http404s);

    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`);
    await expect(tv.getByTestId("tv-lobby-room-code")).toBeVisible({ timeout: 20_000 });

    // Select SECRET_SERVICE mode («Директива „Ноль“»)
    const secretServiceBtn = tv.getByRole("button", { name: /Директива|Шпионы|Secret Service/i });
    await expect(secretServiceBtn).toBeVisible();
    await secretServiceBtn.click();
    await expect(secretServiceBtn).toHaveAttribute("aria-pressed", "true");

    // Connect all players on 390x844 mobile controllers
    for (let i = 0; i < playerCount; i++) {
      const ctx = await createLocalContext(browser, baseURL, MOBILE_VIEWPORT);
      contexts.push(ctx);
      const phone = await ctx.newPage();
      attachErrorCollector(phone, `Phone-${playerCount}p-${i + 1}`, pageErrors, consoleErrors, http404s);
      phones.push(phone);
    }

    await Promise.all(
      phones.map(async (phone) => {
        await phone.goto(`./?clientType=CONTROLLER&room=${room}`);
        const readyBtn = phone.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
        await expect(readyBtn).toBeVisible({ timeout: 20_000 });
        await readyBtn.click();
      })
    );

    // Wait for all players to be ready and start button enabled
    await expect(tv.getByTestId("tv-lobby-ready-counter")).toContainText(`${playerCount}/${playerCount}`, {
      timeout: 20_000,
    });
    const startBtn = tv.locator('[data-tv-start-btn="true"]');
    await expect(startBtn).toBeEnabled({ timeout: 15_000 });

    // 1. Verify TvLobbyView geometry
    const lobbyReport = await inspectTvLobby(tv, playerCount);
    console.log(`[LOBBY ${playerCount}p]`, JSON.stringify(lobbyReport));

    if (captureLobby) {
      await tv.screenshot({
        path: path.join(OUT_DIR, "tv-lobby-9p.png"),
        animations: "disabled",
      });
    }

    expect(lobbyReport.readyPlayers).toBe(playerCount);
    expect(lobbyReport.docScroll.scrollH).toBeLessThanOrEqual(TV_VIEWPORT.height);
    expect(lobbyReport.docScroll.scrollW).toBeLessThanOrEqual(TV_VIEWPORT.width);
    expect(lobbyReport.rootScroll.scrollH).toBeLessThanOrEqual(lobbyReport.rootScroll.clientH);
    expect(lobbyReport.slotsScroll.scrollH).toBeLessThanOrEqual(lobbyReport.slotsScroll.clientH);
    expect(lobbyReport.clippedSlots).toEqual([]);
    expect(lobbyReport.startBtnInView).toBe(true);

    // 2. Start match & verify TvBoardView geometry
    await startBtn.click();
    await expect(tv.getByTestId("tv-board-header")).toBeVisible({ timeout: 20_000 });
    await expect(tv.getByTestId("tv-spy-standings")).toBeVisible({ timeout: 20_000 });
    await expect(tv.locator('[data-testid^="tv-spy-row-"]')).toHaveCount(playerCount, { timeout: 15_000 });

    // Let layout settle briefly
    await tv.waitForTimeout(300);

    const boardReport = await inspectTvBoard(tv, boardSize, playerCount);
    console.log(`[BOARD ${playerCount}p ${boardSize}x${boardSize}]`, JSON.stringify(boardReport));

    await tv.screenshot({
      path: path.join(OUT_DIR, boardScreenshotName),
      animations: "disabled",
    });

    expect(boardReport.docScroll.scrollH).toBeLessThanOrEqual(TV_VIEWPORT.height);
    expect(boardReport.docScroll.scrollW).toBeLessThanOrEqual(TV_VIEWPORT.width);
    expect(boardReport.headerInfo.wrappedTexts).toEqual([]);
    expect(boardReport.headerInfo.scrollW).toBeLessThanOrEqual(boardReport.headerInfo.clientW);
    expect(boardReport.headerInfo.height).toBeLessThanOrEqual(64);
    expect(boardReport.colIndicesCount).toBe(boardSize);
    expect(boardReport.rowIndicesCount).toBe(boardSize);
    expect(boardReport.cellsCount).toBe(boardSize * boardSize);
    expect(boardReport.clippedCells).toEqual([]);
    expect(boardReport.standingsInfo.rowCount).toBe(playerCount);
    expect(boardReport.standingsInfo.clippedSpyRows).toEqual([]);
    expect(boardReport.standingsInfo.scrollH).toBeLessThanOrEqual(boardReport.standingsInfo.clientH);
    expect(boardReport.standingsInfo.parentScrollH).toBeLessThanOrEqual(boardReport.standingsInfo.parentClientH);

    // 3. Verify mobile controller shift panel (7 columns on 390x844)
    if (captureControllerShift) {
      let activePhone = null;
      await expect
        .poll(
          async () => {
            for (const phone of phones) {
              const btn = phone.getByRole("button", { name: "Маневр", exact: true });
              if (await btn.isVisible().catch(() => false)) {
                activePhone = phone;
                return true;
              }
            }
            return false;
          },
          { timeout: 15_000 }
        )
        .toBe(true);

      await activePhone.getByRole("button", { name: "Маневр", exact: true }).click();
      const colAxisBtn = activePhone.getByTestId("shift-axis-col");
      await expect(colAxisBtn).toBeVisible({ timeout: 10_000 });
      await colAxisBtn.click();
      await expect(activePhone.locator('[data-testid^="shift-track-"]')).toHaveCount(boardSize);
      await activePhone.waitForTimeout(200);

      const shiftReport = await inspectControllerShiftCols(activePhone, boardSize);
      console.log(`[CONTROLLER SHIFT ${boardSize} cols]`, JSON.stringify(shiftReport));

      await activePhone.screenshot({
        path: path.join(OUT_DIR, "controller-shift-7cols.png"),
        animations: "disabled",
      });

      expect(shiftReport.tracksCount).toBe(boardSize);
      expect(shiftReport.docScroll.scrollH).toBeLessThanOrEqual(MOBILE_VIEWPORT.height);
      expect(shiftReport.docScroll.scrollW).toBeLessThanOrEqual(MOBILE_VIEWPORT.width);
      expect(shiftReport.containerScroll.scrollW).toBeLessThanOrEqual(shiftReport.containerScroll.clientW);
      expect(shiftReport.clippedTracks).toEqual([]);
    }

    if (http404s.length > 0) {
      console.log(`[HTTP >=400 ${playerCount}p]`, JSON.stringify(http404s));
    }
    if (consoleErrors.length > 0) {
      console.log(`[CONSOLE ERRORS ${playerCount}p]`, JSON.stringify(consoleErrors));
    }
    expect(pageErrors).toEqual([]);
    const unexpected404s = http404s.filter((entry) => !entry.endsWith("/health"));
    expect(unexpected404s).toEqual([]);
  } catch (err) {
    if (pageErrors.length > 0 || consoleErrors.length > 0 || http404s.length > 0) {
      console.error(
        `[BROWSER ERRORS ${playerCount}p]\n` +
          [...pageErrors, ...consoleErrors, ...http404s].join("\n")
      );
    }
    throw err;
  } finally {
    await Promise.all(contexts.map((c) => c.close().catch(() => {})));
  }
}

test("SECRET_SERVICE 6 игроков (поле 6×6) — TV 1280×720 и контроллеры 390×844", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  await runSecretServiceScenario({
    browser,
    baseURL,
    playerCount: 6,
    boardSize: 6,
    captureLobby: false,
    boardScreenshotName: "tv-board-6x6.png",
    captureControllerShift: false,
  });
});

test("SECRET_SERVICE 9 игроков (поле 7×7) — TV 1280×720 и контроллеры 390×844", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  await runSecretServiceScenario({
    browser,
    baseURL,
    playerCount: 9,
    boardSize: 7,
    captureLobby: true,
    boardScreenshotName: "tv-board-7x7.png",
    captureControllerShift: true,
  });
});
