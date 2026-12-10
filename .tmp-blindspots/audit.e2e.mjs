import {randomUUID} from "node:crypto";
import {expect, test} from "@playwright/test";
const route = (r) => new URL(r.request().url()).hostname === "127.0.0.1" ? r.continue() : r.abort();
const viewport = (width) => ({width, height:800});
async function open(page) { await page.route("**/*",route); }
async function frame(page, info, label, scope = "body") {
  await page.screenshot({path: info.outputPath(label + ".png"), animations:"disabled"});
  const problems = await page.locator(scope).evaluate((root) => {
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight + 1)
      problems.push("Прокрутка документа");
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode, el=node.parentElement, content=node.textContent.trim();
      if(!content || !el || el.closest("script,style,svg,.sr-only,[aria-hidden='true']")) continue;
      const style=getComputedStyle(el), box=el.getBoundingClientRect();
      if (style.visibility==="hidden" || !box.width || !box.height) continue;
      const range=document.createRange(); range.selectNodeContents(node);
      for(const line of range.getClientRects()){
        if(line.bottom<=0 || line.top>=innerHeight) continue;
        if(parseFloat(style.fontSize)<11) problems.push("Кегль "+style.fontSize+" "+content);
        if(line.left < -1 || line.right > innerWidth + 1) problems.push("За краем "+content);
        const button=el.closest("button"), b=button?.getBoundingClientRect();
        if(b && (line.left < b.left-1 || line.right>b.right+1)) problems.push("Текст шире кнопки "+content);
        let ancestor=el;
        while(ancestor!==root && ancestor instanceof HTMLElement){
          const a=ancestor.getBoundingClientRect(), css=getComputedStyle(ancestor);
          if (["hidden","clip"].includes(css.overflowX) && (line.left < a.left-2 || line.right>a.right+2))
            problems.push("Обрезан текст "+content);
          ancestor=ancestor.parentElement;
        }
      }
    }
    return [...new Set(problems)];
  });
  if(problems.length) console.log(label, JSON.stringify(problems.slice(0,35)));
  return problems;
}
for(const width of [360,1280]){
  test("Дуэль "+width, async({page},info)=>{
    await page.setViewportSize(viewport(width)); await open(page);
    await page.goto("/.tmp-blindspots/fixture.html?view=duel");
    const question=page.getByRole("button",{name:"Задать вопрос"});
    await expect(question).toBeVisible();
    const problems = await frame(page,info,"duel");
    await question.click();
    await expect(page.getByText("Каталог вопросов",{exact:true})).toBeVisible();
    problems.push(...await frame(page,info,"questions","[role=dialog]"));
    await page.getByRole("button",{name:"Аксессуары"}).click();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Каталог вопросов",{exact:true})).toBeHidden();
    const cards=page.locator("[data-testid=character-portrait]");
    await cards.nth(1).click();
    await expect(page.getByText("Официальное обвинение")).toBeVisible();
    problems.push(...await frame(page,info,"accuse","[role=dialog]"));
    await page.getByRole("button",{name:/выдвинуть обвинение/i}).click();
    problems.push(...await frame(page,info,"accused"));
    expect(problems).toEqual([]);
  });
  test("Итоги и авторизация "+width, async({page,context},info)=>{
    await page.setViewportSize(viewport(width)); await open(page);
    const problems = [];
    await page.goto("/.tmp-blindspots/fixture.html?view=over");
    await expect(page.getByText(/РЕВАНШ/).first()).toBeVisible();
    problems.push(...await frame(page,info,"game-over","[role=dialog]"));
    await page.goto("/.tmp-blindspots/fixture.html?view=auth");
    await expect(page.getByRole("button",{name:"Восстановить по резервному ключу"})).toBeVisible();
    problems.push(...await frame(page,info,"auth","[role=dialog]"));
    await page.getByRole("button",{name:"Восстановить по резервному ключу"}).click();
    await expect(page.getByRole("button",{name:/Войти по паролю/})).toBeVisible();
    problems.push(...await frame(page,info,"recover","[role=dialog]"));
    await page.goto("/.tmp-blindspots/fixture.html?view=key");
    await expect(page.getByText("NOIR-AAAA-BBBB-CCCC",{exact:true})).toBeVisible();
    problems.push(...await frame(page,info,"key","[role=dialog]"));
    await context.grantPermissions(["clipboard-read","clipboard-write"]);
    await page.getByRole("button",{name:"СКОПИРОВАТЬ КЛЮЧ"}).click();
    await expect(page.getByText("КЛЮЧ СКОПИРОВАН В БУФЕР")).toBeVisible();
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe("NOIR-AAAA-BBBB-CCCC");
    expect(problems).toEqual([]);
  });
}

async function observe(browser,width,type,room) {
  const context=await browser.newContext({viewport:viewport(width),serviceWorkers:"block",reducedMotion:"reduce"});
  const page=await context.newPage(); await open(page);
  const packets=[];
  page.on("websocket",ws=>{
    if(new URL(ws.url()).pathname!=="/party/"+room) return;
    ws.on("framereceived",({payload})=>{if(typeof payload==="string") packets.push(JSON.parse(payload));});
  });
  return {context,page,packets,goto:()=>page.goto("http://127.0.0.1:17317/?clientType="+type+"&room="+room)};
}
const latest=(client,type="STATE_UPDATE")=>client.packets.findLast((p)=>p.type===type);
const state=(client)=>latest(client)?.state;
async function send(client,action) {
  await client.page.evaluate(async action=> {
    const moduleUrl=performance.getEntriesByType("resource").find(({name})=>new URL(name).pathname.endsWith("/src/utils/partyPeer.ts")).name;
    const {partyService}=await import(moduleUrl);
    partyService.sendAction(action);
  },action);
}
function adjacent(board,a,b){
  const coords=id=>board.flatMap((r,y)=>r.map((c,x)=>({id:c.id,x,y}))).find(c=>c.id===id);
  const p=coords(a),q=coords(b);
  return p && q && a!==b && Math.max(Math.abs(p.x-q.x),Math.abs(p.y-q.y))<=1;
}
function shift(board,{shiftType,index,direction}){
  const copy=board.map(row=>[...row]), size=board.length;
  const delta=direction==="FORWARD"?1:size-1;
  for(let n=0;n<size;n++){
    if(shiftType==="ROW") copy[index][(n+delta)%size]=board[index][n];
    else copy[(n+delta)%size][index]=board[n][index];
  }
  return copy;
}
for(const [width,count] of [[360,3],[360,4],[1280,3],[1280,4]]){
  test("ТВ и рематч "+count+" игрока "+width,async({browser},info)=>{
    const room="blind-"+randomUUID().slice(0,8);
    const tv=await observe(browser,width,"TV_DISPLAY",room);
    const clients=[tv];
    try{
      await tv.goto();
      const start=tv.page.locator("[data-tv-start-btn]");
      await expect(start).toBeVisible();
      const currentCount=(n)=>tv.page.getByText("ИГРОКИ В СЕТИ ("+n+")",{exact:true});
      await tv.page.getByRole("button",{name:/ШПИОНЫ/}).click();
      await expect.poll(()=>latest(tv,"ROOM_STATUS")?.mode).toBe("SECRET_SERVICE");
      const phones=[];
      for(let i=0;i<count;i++){
        const player=await observe(browser,360,"CONTROLLER",room);
        phones.push(player); clients.push(player);
        await player.goto();
        await expect(player.page.getByRole("button",{name:"ПОДТВЕРДИТЬ ГОТОВНОСТЬ"})).toBeVisible();
      }
      await expect(currentCount(count)).toBeVisible();
      for(const player of phones) await player.page.getByRole("button",{name:"ПОДТВЕРДИТЬ ГОТОВНОСТЬ"}).click();
      await expect(start).toBeEnabled();
      const problems=await frame(tv.page,info,"lobby");
      const startRect=await start.boundingBox();
      expect(startRect.y+startRect.height).toBeLessThanOrEqual(801);
      await start.click();
      await expect.poll(()=>state(tv)?.spies?.length).toBe(count);
      await expect.poll(()=>phones.every((phone,i)=>state(phone)?.spies?.[i]?.secretId)).toBe(true);
      await expect(tv.page.getByRole("button",{name:/МЕНЮ ПАУЗЫ/})).toBeVisible();
      problems.push(...await frame(tv.page,info,"match"));
      const shifts=["ROW","COL"].flatMap(shiftType=>Array.from({length:5},(_,index)=>
        ["FORWARD","BACKWARD"].map(direction=>({shiftType,index,direction}))).flat());
      let captureMeasured = false;
      for(let n=0;n<40 && !state(tv).winner;n++){
        const current=state(tv), actor=current.activeSpyIndex;
        const player=phones[actor];
        const ids=phones.map((phone,i)=>state(phone).spies[i].secretId);
        const foe=ids.find((id,i)=>i!==actor && adjacent(current.board,ids[actor],id));
        const nextActor=(actor+1)%count;
        const candidates=shifts.filter((s)=>current.lastShift?.type!==s.shiftType||current.lastShift?.index!==s.index||current.lastShift?.direction===s.direction);
        const setup=candidates.filter((s)=>ids.some((id,i)=>i!==nextActor && adjacent(shift(current.board,s),ids[nextActor],id)));
        const moves=setup.length ? setup : candidates;
        const payload=moves[n % moves.length];
        await send(player,foe?{type:"CAPTURE_SPY",payload:{targetId:foe}}:{type:"SHIFT_BOARD",payload});
        await expect.poll(()=>state(tv).winner || state(tv).activeSpyIndex !== actor).toBeTruthy();
        await expect.poll(()=>phones.every((phone)=>state(phone)?.activeSpyIndex===state(tv)?.activeSpyIndex)).toBe(true);
        if (foe && !state(tv).winner && !captureMeasured) {
          captureMeasured = true;
          problems.push(...await frame(tv.page,info,"capture"));
        }
      }
      expect(state(tv).winner).toBeTruthy();
      const restart=tv.page.getByRole("button",{name:/СЫГРАТЬ ЕЩЁ/});
      await expect(restart).toBeVisible();
      problems.push(...await frame(tv.page,info,"victory"));
      const previousMatch=latest(tv,"ROOM_STATUS")?.matchId;
      await restart.click();
      await expect(restart).toBeHidden();
      await expect.poll(()=>state(tv)?.winner).toBeNull();
      const reset=state(tv);
      expect(reset.spies).toHaveLength(count);
      expect(reset.spies.map(s=>s.trophies)).toEqual(Array(count).fill(0));
      expect(reset.activeSpyIndex).toBe(0);
      expect(reset.spyTargetTrophies).toBe(2);
      expect(reset.log[0]).toContain(count + " игрока");
      expect(reset.board.flat().every(c=>c.isAlive)).toBe(true);
      expect(reset.lastShift).toBeNull();
      if(previousMatch) expect(latest(tv,"ROOM_STATUS")?.matchId).not.toBe(previousMatch);
      await expect.poll(()=>phones.every((phone,i)=>state(phone)?.spies?.length===count && state(phone)?.spies?.[i]?.secretId && !state(phone)?.winner)).toBe(true);
      problems.push(...await frame(tv.page,info,"rematch"));
      expect(problems).toEqual([]);
    }finally{
      await Promise.all(clients.map(c=>c.context.close()));
    }
  });
}

