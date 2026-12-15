import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

const neutralText = "Действие отклонено";
const invalidLineText = "Выбранная линия вне игрового поля.";
const otherTurnText = "Сейчас ход соперника. Дождитесь своей очереди.";

function observeRoom(page, room) {
  const packets = [];
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).pathname !== `/parties/main/${room}`) return;
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string") packets.push(JSON.parse(payload));
    });
  });
  return packets;
}

async function connectToRoom(page, room) {
  await page.evaluate(async (roomCode) => {
    const NativeWebSocket = window.WebSocket;
    window.WebSocket = function (url, protocols) {
      const fixedUrl = typeof url === "string"
        ? url.replace("randomRoles=true", "randomRoles=false")
        : url;
      return protocols ? new NativeWebSocket(fixedUrl, protocols) : new NativeWebSocket(fixedUrl);
    };
    window.WebSocket.prototype = NativeWebSocket.prototype;
    Object.assign(window.WebSocket, NativeWebSocket);
    try {
      const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
      partyService.connect(roomCode, "Desktop", false, "MANIAC_VS_OPERATIVE");
    } finally {
      window.WebSocket = NativeWebSocket;
    }
  }, room);
}

async function sendAction(page, action) {
  // Посылаем запрос через действующий клиент приложения. UI не предлагает
  // недопустимых действий, поэтому отказ сервера инициируем напрямую.
  await page.evaluate(async (packet) => {
    const { partyService } = await import("/detective-game/src/utils/partyPeer.ts");
    if (partyService.socket?.readyState !== WebSocket.OPEN) {
      throw new Error("Игровое WebSocket-соединение не открыто");
    }
    partyService.sendAction(packet);
  }, action);
}

async function openLocalPage(context) {
  await context.route("**/*", (route) => {
    return new URL(route.request().url()).hostname === "127.0.0.1"
      ? route.continue()
      : route.abort();
  });
  return context.newPage();
}

async function expectDesktopMatchGeometry(page) {
  const originalViewport = page.viewportSize();
  try {
    for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width, height });
      for (const name of [/^Заново$/i, /^Правила и роли$/i, /^Задержание$/i, /^Досье \(/i]) {
        await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
      }
      const match = page.locator(".mobile-match");
      expect(await match.evaluate((element) => ({
        center: element.getBoundingClientRect().left + element.clientWidth / 2,
        width: element.clientWidth,
        contentWidth: element.scrollWidth,
        documentWidth: document.documentElement.scrollWidth,
      }))).toEqual({ center: width / 2, width: 1280, contentWidth: 1280, documentWidth: width });
    }
  } finally {
    await page.setViewportSize(originalViewport);
  }
}

async function expectMobileBoardGeometry(page) {
  const viewport = page.viewportSize();
  try {
    for (const [width, height] of [[320, 568], [375, 667], [390, 650], [430, 932]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => {
        const errors = [];
        const badge = document.querySelector("[data-turn-status]");
        const header = badge?.closest("header");
        if (!badge || !header) return ["Нет плашки хода в шапке"];
        const intersection = (a, b) =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const badgeBounds = badge.getBoundingClientRect();
        for (const button of header.querySelectorAll("button")) {
          const bounds = button.getBoundingClientRect();
          if (bounds.width && (bounds.width < 44 || bounds.height < 44)) errors.push("Кнопка шапки меньше 44×44");
          if (bounds.width && intersection(badgeBounds, bounds)) {
            errors.push(`Плашку перекрывает кнопка ${button.title || button.textContent}`);
          }
        }
        if (Math.abs((badgeBounds.left + badgeBounds.right) / 2 - innerWidth / 2) > 1) errors.push("Плашка смещена относительно центра");
        if (badgeBounds.left < 0 || badgeBounds.right > innerWidth) errors.push("Плашка выходит за экран");

        const cell = (row, column) => document.querySelector(`[data-board-cell="${row},${column}"]`);
        const center = (bounds, axis) => axis === "x"
          ? bounds.left + bounds.width / 2 : bounds.top + bounds.height / 2;
        for (let i = 0; i < 5; i += 1) {
          const checks = [
            ["col-up", cell(0, i), "x"],
            ["col-down", cell(0, i), "x"],
            ["row-left", cell(i, 0), "y"],
            ["row-right", cell(i, 0), "y"],
          ];
          for (const [direction, card, axis] of checks) {
            const id = `${direction}-${i}`;
            const arrow = document.querySelector(`[data-testid="${id}"]`);
            if (!card || !arrow || Math.abs(
              center(card.getBoundingClientRect(), axis) - center(arrow.getBoundingClientRect(), axis),
            ) > 1.5) errors.push(`Стрелка ${id} смещена относительно поля`);
          }
        }

        const board = [...document.querySelectorAll("[data-board-cell]")];
        if (board.length !== 25 || board.some((card) => {
          const bounds = card.getBoundingClientRect();
          return bounds.top < 0 || bounds.left < 0 || bounds.bottom > innerHeight || bounds.right > innerWidth;
        })) errors.push("Поле выходит за экран");
        if (document.documentElement.scrollHeight > innerHeight ||
            document.documentElement.scrollWidth > innerWidth) errors.push("Страница требует прокрутки");
        return errors;
      }), { message: `Мобильное поле ${width}×${height}` }).toEqual([]);
    }
  } finally {
    await page.setViewportSize(viewport);
  }
}

for(const [width,height] of [[1280,720],[1920,1080],[2560,1440]]) test(`Поиск матча ${width}×${height}`, async ({ browser, baseURL }) => {
  const room = `e2e-${randomUUID().slice(0, 8)}`;
  const contextOptions = { baseURL, serviceWorkers: "block" };
  const tvContext = await browser.newContext({
    ...contextOptions,
    viewport: { width: 1280, height: 720 },
  });
  const mobileContext = await browser.newContext({ ...devices["iPhone SE"], ...contextOptions });
  const desktopContext = await browser.newContext({
    ...contextOptions,
    viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce",
  });

  try {
    const [tv, mobile, desktop] = await Promise.all(
      [tvContext, mobileContext, desktopContext].map(openLocalPage)
    );
    const tvPackets = observeRoom(tv, room);
    const mobilePackets = observeRoom(mobile, room);
    const desktopPackets = observeRoom(desktop, room);

    await tv.goto(`./?clientType=TV_DISPLAY&room=${room}`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => tvPackets.some((packet) => packet.type === "ROOM_STATUS")).toBe(true);

    await mobile.goto(`./?clientType=CONTROLLER&room=${room}`, { waitUntil: "domcontentloaded" });
    const readyButton = mobile.getByRole("button", { name: "ПОДТВЕРДИТЬ ГОТОВНОСТЬ" });
    await expect(readyButton).toBeVisible();

    await desktop.goto("./", { waitUntil: "domcontentloaded" });
    await desktop.getByText("Нажмите в любом месте").click();
    await desktop.getByRole("button", { name: "ОТКРЫТЬ СЕТЕВЫЕ СТОЛЫ" }).click();
    await desktop.getByRole("button", { name: "+ Создать партию" }).click();
    await desktop.getByRole("button", { name: "Создать", exact: true }).click();
    await expect(desktop.getByText("Ожидание подключения агента...")).toBeVisible();
    await connectToRoom(desktop, room);

    await expect.poll(() => desktopPackets.some((packet) => packet.type === "AUTH_TOKEN")).toBe(true);


    await readyButton.click();
    await sendAction(desktop, { type: "PLAYER_READY" });
    await tv.getByRole("button", { name: "НАЧАТЬ МАТЧ" }).click();

    await expect.poll(() => [tvPackets, mobilePackets, desktopPackets].every(
      (packets) => packets.some((packet) => packet.type === "STATE_UPDATE" && packet.status === "PLAYING")
    )).toBe(true);
    await Promise.all([
      expect(tv.getByText(/^ХОД: \S+/)).toBeVisible(),
      expect(mobile.getByRole("button", { name: "Маневр", exact: true })).toBeVisible(),
      expect(desktop.getByTitle("Пауза и меню")).toBeVisible(),
    ]);

    const verdict=await desktop.evaluate(()=>{
      const stats=[innerWidth,innerHeight,devicePixelRatio,visualViewport.width,visualViewport.height,visualViewport.scale,visualViewport.offsetLeft,visualViewport.offsetTop];
      const label = b => b.getAttribute("aria-label") || b.textContent.trim();
      const buttons=[...document.querySelectorAll(".mobile-match button")].filter(b=>/^(Заново|Правила и роли|Задержание|Досье \(\d+\))$/i.test(label(b))&&b.getBoundingClientRect().width);
      return {stats,buttons:buttons.map(b=>{
        const r=b.getBoundingClientRect(), computed=getComputedStyle(b);
        const box=[r.x,r.y,r.width,r.height];
        let full=r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;
        let opacity=+computed.opacity;
        const parents=[];
        for(let p=b.parentElement;p;p=p.parentElement){
          const q=p.getBoundingClientRect(), s=getComputedStyle(p), x=q.left+p.clientLeft,y=q.top+p.clientTop;
          if(s.overflowX!=="visible")full &&= r.left>=x&&r.right<=x+p.clientWidth;
          if(s.overflowY!=="visible")full &&= r.top>=y&&r.bottom<=y+p.clientHeight;
          full &&= s.visibility==="visible"&&s.display!=="none"&&s.clip==="auto"&&s.clipPath==="none"&&s.maskImage==="none";
          opacity*=+s.opacity;
          parents.push([p.tagName,p.id,s.overflowX,s.overflowY,q.x,q.y,p.clientWidth,p.clientHeight]);
        }
        const hits=[[.5,.5],[.12,.25],[.88,.75]].every(([x,y])=>b.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*y)));
        return {name:label(b),box,display:computed.display,visibility:computed.visibility,opacity,full,hits,parents};
      })};
    });
    expect(verdict.stats).toEqual([width,height,1,width,height,1,0,0]);
    expect(verdict.buttons).toHaveLength(4);
    for(const b of verdict.buttons){expect(b.full&&b.hits&&b.opacity>0&&b.visibility==="visible").toBe(true);}
    await desktop.evaluate(()=>document.fonts.ready);
    await desktop.locator("[data-board-cell] img").evaluateAll(imgs=>Promise.allSettled(imgs.map(img=>img.decode())));
    const png=await desktop.screenshot({path:`screenshots/online-independent-7aa6401/${process.env.ONLINE_SAMPLE ?? "initial"}/match-${width}x${height}.png`,fullPage:true,scale:"css",animations:"disabled"});
    expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([width,height]);
    console.log(JSON.stringify({stats:verdict.stats,buttons:verdict.buttons.map(({parents,...b})=>b)}));
  } finally {await Promise.all([tvContext,mobileContext,desktopContext].map(c=>c.close()));}
});

