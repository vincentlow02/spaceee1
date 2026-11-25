import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {test,expect} from '@playwright/test';

const cycles=Number(process.env.SPACEEE_SOAK_CYCLES || 0);
const minutes=Number(process.env.SPACEEE_SOAK_MINUTES || 0);
const idleMs=Number(process.env.SPACEEE_SOAK_IDLE_MS || 0);
const owner='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
const savedId='33333333-3333-4333-8333-333333333333';
const peerId='44444444-4444-4444-8444-444444444444';
const code='a'.repeat(43);
const rooms=[
  {id:'tea-room',name:'Tea Room',label:'茶室',materials:['黄麻','天然コルク','羊毛フェルト'],file:'tea-room.jpg'},
  {id:'bedroom',name:'Bedroom',label:'寝室',materials:['黄麻','天然コルク','天然ゴムシート'],file:'bedroom.jpg'},
];
const selection=()=>({stage:'selection',spaceType:null,materialIds:[],generationStatus:'idle',generationId:null});

function observeResources() {
  const activeBlobs=new Set(),sockets=new Set(),timers=new Map(),intervals=new Set();
  let longTasks=0,longTaskMs=0,frameIntervals=[],sampling=false;
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=value=>{const url=create(value);activeBlobs.add(url);return url;};
  URL.revokeObjectURL=url=>{activeBlobs.delete(url);return revoke(url);};
  const NativeSocket=WebSocket;
  window.WebSocket=class ObservedSocket extends NativeSocket {
    constructor(...args) {
      super(...args);
      sockets.add(this);
      this.addEventListener('close',()=>sockets.delete(this),{once:true});
    }
  };
  const originalTimeout=window.setTimeout,originalClearTimeout=window.clearTimeout;
  window.setTimeout=(fn,ms,...args)=>{
    if (typeof fn!=='function') return originalTimeout(fn,ms,...args);
    const id=originalTimeout((...values)=>{timers.delete(id);fn(...values);},ms,...args);
    timers.set(id,ms);
    return id;
  };
  window.clearTimeout=id=>{timers.delete(id);originalClearTimeout(id);};
  const originalInterval=window.setInterval,originalClearInterval=window.clearInterval;
  window.setInterval=(fn,ms,...args)=>{const id=originalInterval(fn,ms,...args);intervals.add(id);return id;};
  window.clearInterval=id=>{intervals.delete(id);originalClearInterval(id);};
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    new PerformanceObserver(list=>{
      for (const entry of list.getEntries()) {longTasks++;longTaskMs+=entry.duration;}
    }).observe({type:'longtask'});
  }
  window.startExhibitionFrameSample=()=>{
    if (sampling) return;
    sampling=true;
    let last=null;
    function frame(time) {
      if (!sampling) return;
      if (last!==null && frameIntervals.length<2400) frameIntervals.push(time-last);
      last=time;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };
  window.stopExhibitionFrameSample=()=>{sampling=false;};
  window.exhibitionResourceSample=()=>{
    const sorted=frameIntervals.toSorted((a,b)=>a-b);
    frameIntervals=[];
    return {blobUrls:activeBlobs.size,sockets:sockets.size,intervals:intervals.size,timers:timers.size,
      longTasks,longTaskMs:Math.round(longTaskMs),frames:sorted.length,p95FrameMs:sorted.length ? sorted[Math.ceil(sorted.length*.95)-1] : null};
  };
}

test('bounded stress run covers repeat visits, dual-screen motion, QR retry and original mobile bytes',async({browser,baseURL},info)=>{
  test.skip(!cycles,'Set SPACEEE_SOAK_CYCLES to run the bounded stress exercise.');
  test.setTimeout(Math.max(360_000,cycles*12_000+minutes*60_000));
  const assets=new Map();
  for (const room of rooms) {
    const image=await readFile(new URL(`../../public/space-selection/${room.file}`,import.meta.url));
    assets.set(room.id,{image,hash:createHash('sha256').update(image).digest('hex')});
  }
  const tabletContext=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const screenContext=await browser.newContext({viewport:{width:1280,height:832},reducedMotion:'reduce'});
  const phoneContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp=Math.floor(Date.now()/1000)+24*60*60;
  const auth={access_token:`${part({alg:'HS256'})}.${part({sub:owner,aud:'authenticated',exp})}.fixture`,
    refresh_token:'fixture',expires_at:exp,expires_in:86400,token_type:'bearer',
    user:{id:owner,is_anonymous:false,role:'authenticated',aud:'authenticated'}};
  await tabletContext.addCookies([{name:'sb-127-auth-token',value:`base64-${part(auth)}`,url:baseURL}]);
  await Promise.all([tabletContext,screenContext,phoneContext].map(context=>context.addInitScript(observeResources)));
  await phoneContext.addInitScript(()=>{
    Object.defineProperty(navigator,'canShare',{value:()=>true});
    Object.defineProperty(navigator,'share',{value:async({files})=>{
      const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await files[0].arrayBuffer()));
      window.savedHash=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
      if (!window.shareAlreadyTried) {window.shareAlreadyTried=true;throw new DOMException('Cancelled','AbortError');}
    }});
  });
  let state=selection(),revision=0,paired=false,preview,qrUrl,controlSocket,displaySocket,notify=()=>{};
  let generations=0,qrIssues=0,qrFailures=0,mobileReads=0,historyLists=0,historyImages=0,panMessages=0;
  const injectedQrFailures=new Set(),samples=[],pending=new Set(),errors=[];
  await tabletContext.routeWebSocket(/\/api\/exhibition\/socket\?role=control/,socket=>{
    controlSocket=socket;socket.send('{"type":"ready"}');
    socket.onMessage(raw=>{
      panMessages++;
      displaySocket?.send(JSON.stringify({type:'pan',position:JSON.parse(raw)}));
    });
  });
  await screenContext.routeWebSocket(/\/api\/exhibition\/socket\?role=display/,socket=>{
    displaySocket=socket;socket.send('{"type":"ready"}');
    socket.onMessage(raw=>{
      if(JSON.parse(raw).type==='receiver') controlSocket?.send(JSON.stringify({type:'receiver',peerId,available:true}));
    });
  });
  await screenContext.routeWebSocket(/\/realtime\/v1\/websocket/,socket=>{
    socket.onMessage(raw=>{
      const [joinRef,ref,topic,event]=JSON.parse(raw);
      if (['phx_join','heartbeat'].includes(event)) socket.send(JSON.stringify([joinRef,ref,topic,'phx_reply',{status:'ok',response:{}}]));
      if (event==='phx_join') notify=(event,payload)=>socket.send(JSON.stringify([joinRef,null,topic,'broadcast',{event,payload}]));
    });
  });
  async function route(route) {
    const request=route.request(),url=new URL(request.url()),method=request.method();
    if(url.origin!==new URL(baseURL).origin) return route.abort();
    if(url.pathname==='/api/exhibition/session'){
      if(method==='GET') return route.fulfill({json:{session:{sessionId,state,revision,paired,preview}}});
      const body=request.postDataJSON();
      if(body.revision!==revision)return route.fulfill({status:409,json:{}});
      state=body.state;revision++;notify('changed',{revision});
      return route.fulfill({json:{state,revision}});
    }
    if(url.pathname==='/api/exhibition/pair'){
      expect(request.postDataJSON().code).toBe(code);
      paired=true;return route.fulfill({json:{paired:true}});
    }
    if(url.pathname==='/api/exhibition/display') return route.fulfill(paired
      ? {json:{state,revision,preview,topic:'soak-fixture'}} : {status:401,json:{}});
    if(url.pathname==='/api/exhibition/pan'){
      panMessages++;notify('pan',request.postDataJSON());return route.fulfill({json:{ok:true}});
    }
    if(url.pathname==='/api/spaces'){
      historyLists++;
      return route.fulfill({json:{spaces:[{id:savedId,owner_id:owner,title:'Fixture saved room',
        space_generations:[{id:savedId,generation_index:1,snapshot:{spaceType:'tea-room'}}]}]}});
    }
    if(url.pathname==='/api/spaces/image'){
      historyImages++;
      return route.fulfill({contentType:'image/jpeg',body:assets.get('tea-room').image});
    }
    if(url.pathname==='/api/generate-space'){
      expect(request.headers()['x-spaceee-exhibition-control']).toBe('1');
      generations++;
      const generationId=request.headers()['x-spaceee-generation-id'];
      const {snapshot}=request.postDataJSON(),expiresAt=Date.now()+20*60_000;
      preview={generationId,spaceType:snapshot.spaceType,materialIds:snapshot.materials.map(item=>item.materialId),
        stage:'result',generationStatus:'preview_ready',expiresAt};
      injectedQrFailures.clear();
      return route.fulfill({headers:{'content-type':'application/x-ndjson','x-spaceee-generation-id':generationId},
        body:JSON.stringify({type:'response',generationId,status:200,persistentJobsEnabled:true,result:{
          previewReady:true,imageUrl:`/api/exhibition/preview?generation=${generationId}`,previewExpiresAt:expiresAt,
        }})+'\n'});
    }
    if(['/api/exhibition/preview','/api/exhibition/image'].includes(url.pathname)){
      expect(url.searchParams.get('generation')).toBe(preview.generationId);
      return route.fulfill({contentType:'image/jpeg',body:assets.get(preview.spaceType).image});
    }
    if(url.pathname==='/api/exhibition/mobile-download'){
      if(method==='POST'){
        const {generationId}=request.postDataJSON();
        expect(generationId).toBe(preview.generationId);
        if(generations%10===0 && !injectedQrFailures.has(generationId)){
          qrFailures++;injectedQrFailures.add(generationId);return route.fulfill({status:503,json:{}});
        }
        qrIssues++;qrUrl=`${baseURL}/souvenir?token=${generationId}`;
        return route.fulfill({json:{url:qrUrl,expiresIn:300}});
      }
      expect(url.searchParams.get('token')).toBe(preview.generationId);
      expect(url.searchParams.get('view')).toBe('inline');
      mobileReads++;
      return route.fulfill({headers:{'Content-Type':'image/jpeg','X-Spaceee-Space-Type':preview.spaceType,
        'X-Spaceee-Material-Ids':preview.materialIds.join(',')},body:assets.get(preview.spaceType).image});
    }
    if(url.pathname.startsWith('/api/')) return route.fulfill({json:{}});
    return route.continue();
  }
  for(const context of [tabletContext,screenContext,phoneContext]) await context.route('**/*',route);
  try {
    const [tablet,screen,phone]=await Promise.all([tabletContext,screenContext,phoneContext].map(context=>context.newPage()));
    for(const page of [tablet,screen,phone]){
      page.on('pageerror',error=>errors.push(error.message));
      page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/'))pending.add(request);});
      for(const event of ['requestfinished','requestfailed']) page.on(event,request=>pending.delete(request));
    }
    const cdp=browser.browserType().name()==='chromium' ? await Promise.all([tablet,screen,phone].map(page=>page.context().newCDPSession(page))) : [];
    for(const session of cdp) await session.send('Performance.enable');
    const browserMonitor=cdp.length ? await browser.newBrowserCDPSession() : null;
    async function sample(round){
      const resources=await Promise.all([tablet,screen,phone].map(async(page,index)=>{
        await cdp[index]?.send('HeapProfiler.collectGarbage');
        const metrics=Object.fromEntries((await cdp[index]?.send('Performance.getMetrics'))?.metrics.map(item=>[item.name,item.value]) || []);
        return {...await page.evaluate(()=>window.exhibitionResourceSample()),heapBytes:metrics.JSHeapUsedSize,
          nodes:metrics.Nodes,listeners:metrics.JSEventListeners,taskSeconds:metrics.TaskDuration};
      }));
      const processes=(await browserMonitor?.send('SystemInfo.getProcessInfo'))?.processInfo || [];
      const ids=processes.map(item=>item.id).filter(Number.isSafeInteger);
      let workingSet=null;
      if(process.platform==='win32' && ids.length){
        const command=`(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object -Property WorkingSet64 -Sum).Sum`;
        try {workingSet=Number((await promisify(execFile)('powershell.exe',['-NoProfile','-Command',command])).stdout.trim());} catch {}
      }
      const row={round,elapsedSeconds:Math.round((performance.now()-started)/1000),resources,pendingApi:pending.size,workingSet};
      samples.push(row);console.info('SOAK_SAMPLE',JSON.stringify(row));
    }
    await screen.goto('/display');
    await screen.getByLabel('ペアリングコード').fill(code);
    await screen.getByRole('button',{name:'接続',exact:true}).click();
    await tablet.goto('/control');
    await phone.goto('/souvenir');
    const carousel=screen.getByLabel('空間のギャラリー');
    const started=performance.now();
    let round=0;
    for(;round<cycles || performance.now()-started<minutes*60_000;){
      const room=rooms[round++%rooms.length];
      await tablet.getByRole('button',{name:`${room.label}を選択`}).tap();
      await tablet.getByRole('button',{name:`${room.label}に入る`}).last().tap();
      const viewer=tablet.getByRole('region',{name:`${room.name} pan viewer`});
      const remoteViewer=screen.getByRole('region',{name:`${room.name} pan viewer`});
      await expect(remoteViewer).toBeVisible();
      await tablet.getByRole('button',{name:'Spaces Library',exact:true}).tap();
      await expect(tablet.getByRole('button',{name:'Fixture saved room'}).locator('img')).toBeVisible();
      await tablet.getByRole('button',{name:'New Space',exact:true}).tap();
      const box=await viewer.boundingBox();
      expect(box).toBeTruthy();
      await screen.evaluate(()=>window.startExhibitionFrameSample());
      await tablet.mouse.move(box.width*.65,box.height*.43);
      const before=panMessages;
      await tablet.mouse.down();
      await tablet.mouse.move(box.width*.5,box.height*.3,{steps:4});
      await tablet.mouse.up();
      await expect.poll(()=>panMessages).toBeGreaterThan(before);
      await screen.evaluate(()=>window.stopExhibitionFrameSample());
      await tablet.getByRole('button',{name:'Add material at position 1'}).tap();
      for(const name of room.materials) await tablet.getByRole('button',{name,exact:true}).tap();
      await expect.poll(()=>state.materialIds.length).toBe(3);
      await tablet.getByRole('button',{name:/Generate My Space/i}).tap();
      for(const page of [tablet,screen]) {
        const image=page.getByRole('img',{name:'生成された空間'});
        await expect(image).toBeVisible();
        await expect.poll(()=>image.evaluate(node=>node.naturalWidth)).toBeGreaterThan(0);
      }
      await tablet.getByRole('button',{name:'スマートフォンに保存'}).tap();
      if(round%10===0) await tablet.getByRole('button',{name:'もう一度試す'}).tap();
      await expect(tablet.getByRole('img',{name:'画像保存用QRコード'})).toBeVisible();
      await tablet.getByRole('button',{name:'QRコードを閉じる'}).tap();
      await phone.goto(qrUrl);
      await expect(phone.getByRole('img',{name:`${room.name}の作品画像`})).toBeVisible();
      const save=phone.getByRole('button',{name:'写真に保存する'});
      await save.tap();
      await save.tap();
      await expect.poll(()=>phone.evaluate(()=>window.savedHash)).toBe(assets.get(room.id).hash);
      await tablet.getByRole('button',{name:'もう一度つくる'}).tap();
      await expect(carousel).toBeVisible();
      await expect.poll(()=>state.materialIds).toEqual([]);
      if(idleMs) await new Promise(resolve=>setTimeout(resolve,idleMs));
      if(round===1 || round%20===0 || round===cycles) await sample(round);
    }
    if(samples.at(-1)?.round!==round) await sample(round);
    expect(errors).toEqual([]);
    expect(generations).toBe(round);
    expect(qrIssues).toBe(round);
    expect(mobileReads).toBe(round);
    expect(qrFailures).toBe(Math.floor(round/10));
    expect(historyLists).toBe(1);
    expect(historyImages).toBe(1);
    const report={rounds:round,seconds:Math.round((performance.now()-started)/1000),generations,qrIssues,qrFailures,
      mobileReads,historyLists,historyImages,panMessages,errors,samples};
    console.info('SOAK_RESULT',JSON.stringify(report));
    await info.attach('exhibition-soak.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
  } finally {
    for(const context of [tabletContext,screenContext,phoneContext]) await context.close().catch(()=>{});
  }
});
