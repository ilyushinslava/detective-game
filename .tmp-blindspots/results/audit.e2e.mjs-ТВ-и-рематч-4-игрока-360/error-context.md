# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: audit.e2e.mjs >> ТВ и рематч 4 игрока 360
- Location: .tmp-blindspots\audit.e2e.mjs:117:3

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 4

- Array []
+ Array [
+   "Обрезан текст НАПРАВЛЕНИЕ: ВВЕРХ",
+   "Обрезан текст НАПРАВЛЕНИЕ: ВПРАВО",
+ ]
```

# Test source

```ts
  86  |   const packets=[];
  87  |   page.on("websocket",ws=>{
  88  |     if(new URL(ws.url()).pathname!=="/party/"+room) return;
  89  |     ws.on("framereceived",({payload})=>{if(typeof payload==="string") packets.push(JSON.parse(payload));});
  90  |   });
  91  |   return {context,page,packets,goto:()=>page.goto("http://127.0.0.1:17317/?clientType="+type+"&room="+room)};
  92  | }
  93  | const latest=(client,type="STATE_UPDATE")=>client.packets.findLast((p)=>p.type===type);
  94  | const state=(client)=>latest(client)?.state;
  95  | async function send(client,action) {
  96  |   await client.page.evaluate(async action=> {
  97  |     const moduleUrl=performance.getEntriesByType("resource").find(({name})=>new URL(name).pathname.endsWith("/src/utils/partyPeer.ts")).name;
  98  |     const {partyService}=await import(moduleUrl);
  99  |     partyService.sendAction(action);
  100 |   },action);
  101 | }
  102 | function adjacent(board,a,b){
  103 |   const coords=id=>board.flatMap((r,y)=>r.map((c,x)=>({id:c.id,x,y}))).find(c=>c.id===id);
  104 |   const p=coords(a),q=coords(b);
  105 |   return p && q && a!==b && Math.max(Math.abs(p.x-q.x),Math.abs(p.y-q.y))<=1;
  106 | }
  107 | function shift(board,{shiftType,index,direction}){
  108 |   const copy=board.map(row=>[...row]), size=board.length;
  109 |   const delta=direction==="FORWARD"?1:size-1;
  110 |   for(let n=0;n<size;n++){
  111 |     if(shiftType==="ROW") copy[index][(n+delta)%size]=board[index][n];
  112 |     else copy[(n+delta)%size][index]=board[n][index];
  113 |   }
  114 |   return copy;
  115 | }
  116 | for(const [width,count] of [[360,3],[360,4],[1280,3],[1280,4]]){
  117 |   test("ТВ и рематч "+count+" игрока "+width,async({browser},info)=>{
  118 |     const room="blind-"+randomUUID().slice(0,8);
  119 |     const tv=await observe(browser,width,"TV_DISPLAY",room);
  120 |     const clients=[tv];
  121 |     try{
  122 |       await tv.goto();
  123 |       const start=tv.page.locator("[data-tv-start-btn]");
  124 |       await expect(start).toBeVisible();
  125 |       const currentCount=(n)=>tv.page.getByText("ИГРОКИ В СЕТИ ("+n+")",{exact:true});
  126 |       await tv.page.getByRole("button",{name:/ШПИОНЫ/}).click();
  127 |       await expect.poll(()=>latest(tv,"ROOM_STATUS")?.mode).toBe("SECRET_SERVICE");
  128 |       const phones=[];
  129 |       for(let i=0;i<count;i++){
  130 |         const player=await observe(browser,360,"CONTROLLER",room);
  131 |         phones.push(player); clients.push(player);
  132 |         await player.goto();
  133 |         await expect(player.page.getByRole("button",{name:"ПОДТВЕРДИТЬ ГОТОВНОСТЬ"})).toBeVisible();
  134 |       }
  135 |       await expect(currentCount(count)).toBeVisible();
  136 |       for(const player of phones) await player.page.getByRole("button",{name:"ПОДТВЕРДИТЬ ГОТОВНОСТЬ"}).click();
  137 |       await expect(start).toBeEnabled();
  138 |       const problems=await frame(tv.page,info,"lobby");
  139 |       const startRect=await start.boundingBox();
  140 |       expect(startRect.y+startRect.height).toBeLessThanOrEqual(801);
  141 |       await start.click();
  142 |       await expect.poll(()=>state(tv)?.spies?.length).toBe(count);
  143 |       await expect.poll(()=>phones.every((phone,i)=>state(phone)?.spies?.[i]?.secretId)).toBe(true);
  144 |       await expect(tv.page.getByRole("button",{name:/МЕНЮ ПАУЗЫ/})).toBeVisible();
  145 |       problems.push(...await frame(tv.page,info,"match"));
  146 |       const shifts=["ROW","COL"].flatMap(shiftType=>Array.from({length:5},(_,index)=>
  147 |         ["FORWARD","BACKWARD"].map(direction=>({shiftType,index,direction}))).flat());
  148 |       let captureMeasured = false;
  149 |       for(let n=0;n<40 && !state(tv).winner;n++){
  150 |         const current=state(tv), actor=current.activeSpyIndex;
  151 |         const player=phones[actor];
  152 |         const ids=phones.map((phone,i)=>state(phone).spies[i].secretId);
  153 |         const foe=ids.find((id,i)=>i!==actor && adjacent(current.board,ids[actor],id));
  154 |         const nextActor=(actor+1)%count;
  155 |         const candidates=shifts.filter((s)=>current.lastShift?.type!==s.shiftType||current.lastShift?.index!==s.index||current.lastShift?.direction===s.direction);
  156 |         const setup=candidates.filter((s)=>ids.some((id,i)=>i!==nextActor && adjacent(shift(current.board,s),ids[nextActor],id)));
  157 |         const moves=setup.length ? setup : candidates;
  158 |         const payload=moves[n % moves.length];
  159 |         await send(player,foe?{type:"CAPTURE_SPY",payload:{targetId:foe}}:{type:"SHIFT_BOARD",payload});
  160 |         await expect.poll(()=>state(tv).winner || state(tv).activeSpyIndex !== actor).toBeTruthy();
  161 |         await expect.poll(()=>phones.every((phone)=>state(phone)?.activeSpyIndex===state(tv)?.activeSpyIndex)).toBe(true);
  162 |         if (foe && !state(tv).winner && !captureMeasured) {
  163 |           captureMeasured = true;
  164 |           problems.push(...await frame(tv.page,info,"capture"));
  165 |         }
  166 |       }
  167 |       expect(state(tv).winner).toBeTruthy();
  168 |       const restart=tv.page.getByRole("button",{name:/СЫГРАТЬ ЕЩЁ/});
  169 |       await expect(restart).toBeVisible();
  170 |       problems.push(...await frame(tv.page,info,"victory"));
  171 |       const previousMatch=latest(tv,"ROOM_STATUS")?.matchId;
  172 |       await restart.click();
  173 |       await expect(restart).toBeHidden();
  174 |       await expect.poll(()=>state(tv)?.winner).toBeNull();
  175 |       const reset=state(tv);
  176 |       expect(reset.spies).toHaveLength(count);
  177 |       expect(reset.spies.map(s=>s.trophies)).toEqual(Array(count).fill(0));
  178 |       expect(reset.activeSpyIndex).toBe(0);
  179 |       expect(reset.spyTargetTrophies).toBe(2);
  180 |       expect(reset.log[0]).toContain(count + " игрока");
  181 |       expect(reset.board.flat().every(c=>c.isAlive)).toBe(true);
  182 |       expect(reset.lastShift).toBeNull();
  183 |       if(previousMatch) expect(latest(tv,"ROOM_STATUS")?.matchId).not.toBe(previousMatch);
  184 |       await expect.poll(()=>phones.every((phone,i)=>state(phone)?.spies?.length===count && state(phone)?.spies?.[i]?.secretId && !state(phone)?.winner)).toBe(true);
  185 |       problems.push(...await frame(tv.page,info,"rematch"));
> 186 |       expect(problems).toEqual([]);
      |                        ^ Error: expect(received).toEqual(expected) // deep equality
  187 |     }finally{
  188 |       await Promise.all(clients.map(c=>c.context.close()));
  189 |     }
  190 |   });
  191 | }
  192 | 
  193 | 
```