import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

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
      const buttons=[...document.querySelectorAll(".mobile-match button")].filter(b=>/^(Перезапустить партию|Правила и роли|Задержание(?:\s*(?:Ход соперника|Выберите цель))?|Досье \(\d+\))$/i.test(label(b))&&b.getBoundingClientRect().width);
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
    const png=await desktop.screenshot({path:`screenshots/online-desktop-geometry/${process.env.ONLINE_SAMPLE ?? "initial"}/match-${width}x${height}.png`,fullPage:true,scale:"css",animations:"disabled"});
    expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([width,height]);
    console.log(JSON.stringify({stats:verdict.stats,buttons:verdict.buttons.map(({parents,...b})=>b)}));
  } finally {await Promise.all([tvContext,mobileContext,desktopContext].map(c=>c.close()));}
});

