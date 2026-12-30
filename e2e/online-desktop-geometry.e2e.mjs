import { expect, test } from "@playwright/test";
import { withTvMatch } from "./fixtures/tvMatch.mjs";

for(const [width,height] of [[1280,720],[1920,1080],[2560,1440]]) test(`Поиск матча ${width}×${height}`, async ({ browser, baseURL }) => {
  await withTvMatch(browser, baseURL, {
    viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce",
  }, async ({ desktop }) => {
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
  });
});
