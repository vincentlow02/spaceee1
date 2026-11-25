import {performance} from 'node:perf_hooks';
import {test,expect} from '@playwright/test';

test.use({actionTimeout:8000});

const owner='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
const relayMs=Number(process.env.SPACEEE_PAN_RELAY_MS || 120);
const privateRelay=process.env.SPACEEE_PAN_MOCK_WS==='1';
const epoch=()=>performance.timeOrigin+performance.now();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const round=value=>Math.round(value*10)/10;
function summary(values) {
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  const pct=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
  return sorted.length ? {count:sorted.length,p50:round(pct(.5)),p95:round(pct(.95))} : null;
}

function instrumentBrowser({display}) {
  const now=()=>performance.timeOrigin+performance.now();
  const audit=window.__panBenchmark={input:[],dispatch:[],receive:[],app:[],frames:[],longTasks:[]};
  window.__spaceeePanAudit=event=>{
    const stamped={...event,at:performance.timeOrigin+event.at};
    audit.app.push(stamped);
    if (display && event.phase==='received') audit.receive.push(stamped);
    if (!display && event.phase==='socket_sent') audit.dispatch.push(stamped);
  };
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    new PerformanceObserver(list=>audit.longTasks.push(...list.getEntries().map(entry=>entry.duration))).observe({type:'longtask'});
  }
  const fetchOriginal=window.fetch;
  window.fetch=function(url,options) {
    if (url==='/api/exhibition/pan') audit.dispatch.push({...JSON.parse(options.body),at:now()});
    return fetchOriginal.apply(this,arguments);
  };
  for (const type of ['pointermove','pointerup','wheel']) window.addEventListener(type,event=>{
    if (type==='pointerup' || event.target.closest?.('[aria-label="Tea Room pan viewer"]') && (event.buttons || type!=='pointermove')) {
      audit.input.push({type,at:now()});
    }
  },true);
  function frame() {
    const stage=document.querySelector('[aria-label="Tea Room pan viewer"]');
    if (stage) {
      const layer=stage.firstElementChild;
      const matrix=new DOMMatrixReadOnly(getComputedStyle(layer).transform);
      audit.frames.push({at:now(),x:matrix.m41,y:matrix.m42,scale:matrix.a});
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

test('benchmarks actual controller and display code with a repeatable offline relay',async({browser,baseURL},info)=>{
  test.setTimeout(100_000);
  const state={stage:'materials',spaceType:'tea-room',materialIds:[],generationStatus:'idle',generationId:null};
  const fallbackTopic='spaceee-display-guardian-v2-'+'8'.repeat(64);
  let current=state,revision=1,joined=false,inFlight=0,concurrency=0,writes=0,cameraWrites=0,outage=false;
  let joinedPrivateTopic=false;
  const transfers=[];
  const controller=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true,isMobile:true});
  const screen=await browser.newContext({viewport:{width:1280,height:720}});
  await controller.addInitScript(instrumentBrowser,{display:false});
  await screen.addInitScript(instrumentBrowser,{display:true});
  const jwt=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp=Math.floor(Date.now()/1000)+3600;
  const access_token=`${jwt({alg:'HS256',typ:'JWT'})}.${jwt({sub:owner,aud:'authenticated',role:'authenticated',exp})}.fixture`;
  const auth={access_token,refresh_token:'fixture',expires_at:exp,expires_in:3600,token_type:'bearer',user:{id:owner,is_anonymous:false}};
  await controller.addCookies([{name:'sb-127-auth-token',value:`base64-${Buffer.from(JSON.stringify(auth)).toString('base64url')}`,url:baseURL}]);
  let broadcast=()=>{};
  let controllerSocket,displaySocket,displayAnnounced=false;
  const peerId='77777777-7777-4777-8777-777777777777';
  function announceReceiver(available) {
    if (controllerSocket) controllerSocket.send(JSON.stringify({type:'receiver',peerId,available}));
  }
  if (privateRelay) {
    await controller.routeWebSocket(/\/api\/exhibition\/socket\?role=control/,socket=>{
      controllerSocket=socket;
      socket.send(JSON.stringify({type:'ready'}));
      if (displayAnnounced && !outage) announceReceiver(true);
      socket.onMessage(async raw=>{
        const position=JSON.parse(raw);
        if (position.type==='scan_request') return;
        const target=displaySocket;
        const transfer={...position,at:epoch(),bytes:Buffer.byteLength(raw),transport:'private-websocket'};
        transfers.push(transfer);
        await wait(relayMs);
        if (outage || !target || target!==displaySocket) return;
        transfer.broadcastAt=epoch();
        target.send(JSON.stringify({type:'pan',position}));
      });
      socket.onClose(()=>{if (controllerSocket===socket) controllerSocket=null;});
    });
    await screen.routeWebSocket(/\/api\/exhibition\/socket\?role=display/,socket=>{
      displaySocket=socket;
      socket.send(JSON.stringify({type:'ready'}));
      socket.onMessage(raw=>{
        if (JSON.parse(raw).type!=='receiver' || outage) return;
        displayAnnounced=true;
        announceReceiver(true);
      });
      socket.onClose(()=>{
        if (displaySocket!==socket) return;
        displaySocket=null;
        displayAnnounced=false;
        announceReceiver(false);
      });
    });
  }
  await screen.routeWebSocket(/\/realtime\/v1\/websocket/,socket=>{
    socket.onMessage(raw=>{
      const [joinRef,ref,topic,event,payload]=JSON.parse(raw);
      if (['phx_join','heartbeat'].includes(event)) socket.send(JSON.stringify([joinRef,ref,topic,'phx_reply',{status:'ok',response:{}}]));
      if (event==='phx_join') {
        joined=true;
        joinedPrivateTopic=topic===`realtime:${fallbackTopic}`&&payload?.config?.private===true;
        broadcast=(name,payload)=>socket.send(JSON.stringify([joinRef,null,topic,'broadcast',{event:name,payload}]));
      }
    });
  });
  async function route(handler) {
    const request=handler.request(),url=new URL(request.url());
    if (url.origin!==baseURL) return handler.abort();
    if (url.pathname==='/api/exhibition/display') return handler.fulfill({json:{state:current,revision,topic:fallbackTopic}});
    if (url.pathname==='/api/exhibition/session') {
      if (request.method()==='GET') return handler.fulfill({json:{session:{sessionId,state:current,revision,paired:true}}});
      const submitted=request.postDataJSON();
      await wait(65);
      if (outage) return handler.fulfill({status:503,json:{}});
      if (submitted.revision!==revision) return handler.fulfill({status:409,json:{}});
      if (submitted.state.camera?.sequence && submitted.state.camera.sequence!==current.camera?.sequence) cameraWrites++;
      current=submitted.state;revision++;writes++;
      broadcast('changed',{revision});
      return handler.fulfill({json:{state:current,revision}});
    }
    if (url.pathname==='/api/exhibition/pan') {
      const body=request.postDataJSON();
      const transfer={...body,at:epoch(),bytes:Buffer.byteLength(request.postData()),transport:'http'};
      transfers.push(transfer);
      if (outage) return handler.fulfill({status:503,json:{}});
      concurrency=Math.max(concurrency,++inFlight);
      try {
        await wait(relayMs);
        transfer.broadcastAt=epoch();
        broadcast('pan',body);
        await wait(15);
        return await handler.fulfill({json:{ok:true}});
      } finally {inFlight--;}
    }
    if (url.pathname.startsWith('/api/')) return handler.fulfill({json:{}});
    return handler.continue();
  }
  await controller.route('**/*',route);
  await screen.route('**/*',route);
  const ipad=await controller.newPage(),desktop=await screen.newPage();
  try {
    await Promise.all([ipad.goto('/control'),desktop.goto('/display')]);
    const viewer=ipad.getByRole('region',{name:'Tea Room pan viewer'});
    await expect(viewer).toBeVisible({timeout:30_000});
    await expect(desktop.getByRole('region',{name:'Tea Room pan viewer'})).toBeVisible();
    await expect.poll(()=>joined).toBe(true);
    expect(joinedPrivateTopic).toBe(true);
    const receiverReady=()=>ipad.evaluate(()=>window.__panBenchmark.app.filter(event=>event.phase==='receiver_ready').length);
    if (privateRelay) await expect.poll(receiverReady).toBeGreaterThan(0);
    await wait(400);
    const scoped=Boolean(current.panScope);
    const cdp=info.project.use.browserName==='chromium' ? await screen.newCDPSession(desktop) : null;
    await cdp?.send('Performance.enable');
    const resourceSample=async()=>Object.fromEntries((await cdp?.send('Performance.getMetrics'))?.metrics.map(({name,value})=>[name,value]) || []);
    const before=await resourceSample();
    const gestures=[];
    const scenarios=[
      {name:'slow',points:26,interval:25,sign:1},
      {name:'rapid',points:5,interval:3,sign:-1},
      {name:'reverse',points:24,interval:11,sign:1,reverse:true},
      {name:'long',points:78,interval:11,sign:-1},
      {name:'rapid-repeat',points:5,interval:3,sign:1},
      {name:'outage',points:16,interval:12,sign:-1,outage:true},
      {name:'reconnected',points:18,interval:13,sign:1},
    ];
    for (const scene of scenarios) {
      const {name,points,interval,sign,reverse}=scene;
      outage=scene.outage;
      const previousReceiverAnnouncements=privateRelay && outage ? await receiverReady() : 0;
      if (privateRelay && outage) announceReceiver(false);
      await ipad.mouse.move(710,385);
      await ipad.mouse.down();
      const start=epoch();
      for(let i=1;i<=points;i++) {
        const fraction=i/points;
        const offset=(reverse ? Math.sin(fraction*Math.PI*1.5) : fraction)*sign;
        await ipad.mouse.move(710+43*offset,385+31*offset);
        await wait(interval);
      }
      const releaseRequested=epoch();
      await ipad.mouse.up();
      const release=epoch();
      gestures.push({name,start,release,releaseRequested});
      await wait(scene.outage ? 800 : 460);
      if (scene.outage) {
        outage=false;
        await ipad.evaluate(()=>window.dispatchEvent(new Event('online')));
        if (scoped) {
          const last=transfers.at(-1);
          await expect.poll(()=>current.camera?.sequence).toBe(last.sequence);
          await expect.poll(()=>desktop.evaluate(()=>window.__panBenchmark.app.filter(entry=>entry.phase==='applied').at(-1)?.sequence)).toBe(last.sequence);
        }
        if(privateRelay) {
          announceReceiver(true);
          await expect.poll(receiverReady).toBeGreaterThan(previousReceiverAnnouncements);
        }
      }
    }
    const end=epoch();
    const [local,remote]=await Promise.all([ipad.evaluate(()=>window.__panBenchmark),desktop.evaluate(()=>window.__panBenchmark)]);
    const after=await resourceSample();
    const measured=gestures.map(({name,start,release,releaseRequested})=>{
      const input=local.input.find(event=>event.at>=start && event.type==='pointermove');
      const sent=local.dispatch.find(event=>event.at>=start);
      const server=transfers.find(event=>event.sequence===sent?.sequence);
      const received=remote.receive.find(event=>event.sequence===sent?.sequence);
      const applied=remote.app.find(event=>event.phase==='applied' && event.sequence===sent?.sequence);
      const onset=(frames,after)=>{
        const index=frames.findIndex(frame=>frame.at>=after);
        if (index<1) return;
        const before=frames[index-1];
        return frames.slice(index).find(frame=>Math.hypot(frame.x-before.x,frame.y-before.y)>=1)?.at;
      };
      const nextStart=gestures[gestures.findIndex(item=>item.start===start)+1]?.start ?? end;
      const firstPaint=onset(remote.frames,received?.at);
      const range=remote.frames.filter(frame=>frame.at>=start && frame.at<=release);
      const frameIntervals=range.slice(1).map((frame,index)=>frame.at-range[index].at);
      const span=local.dispatch.filter(event=>event.at>=start && event.at<nextStart);
      const released=local.input.find(event=>event.at>=start && event.type==='pointerup');
      return {name,transport:server?.transport,firstLocalMs:round(onset(local.frames,input?.at)-input?.at),inputToDispatchMs:round(sent?.at-input?.at),
        dispatchToRelayMs:round(server?.at-sent?.at),relayMs:round(server?.broadcastAt-server?.at),
        relayToDisplayMs:round(received?.at-server?.broadcastAt),displayToFrameMs:round(firstPaint-received?.at),
        receiveToApplyMs:round(applied?.at-received?.at),
        inputToFrameMs:round(firstPaint-input?.at),messages:span.length,activeMs:round(release-start),
        afterReleaseMs:round(span.at(-1)?.at-(released?.at ?? releaseRequested)),displayFrameMs:summary(frameIntervals)};
    });
    const frames=remote.frames.filter(frame=>frame.at>=gestures[0].start);
    const ordered=remote.receive.map(event=>event.sequence);
    const report={label:process.env.SPACEEE_PAN_BENCHMARK_LABEL || 'snapshot',browser:info.project.use.browserName,
      transport:privateRelay?'mock-private-websocket':'mock-http',
      calibratedMethod:'same host performance.timeOrigin + performance.now; rAF observes a transform ≥1px, not physical pixels',
      relayDelayMs:relayMs,relayResponseTailMs:15,snapshotWriteDelayMs:65,measurements:measured,
      inputToFrameMs:summary(measured.map(item=>item.inputToFrameMs)),displayToFrameMs:summary(measured.map(item=>item.displayToFrameMs)),
      totalMessages:transfers.length,avgBytes:round(transfers.reduce((sum,event)=>sum+event.bytes,0)/transfers.length),
      maxInFlight:concurrency,writes,cameraWrites,unreceived:local.dispatch.length-remote.receive.length,
      outOfOrder:ordered.filter((sequence,index)=>index>0 && sequence<ordered[index-1]).length,
      displayFrameMs:summary(frames.slice(1).map((frame,index)=>frame.at-frames[index].at)),
      longTasks:remote.longTasks.length,
      renderMainThreadMs:cdp ? round((after.TaskDuration-before.TaskDuration)*1000) : null,
      displayJsHeapMiB:cdp ? round(after.JSHeapUsedSize/1024/1024) : null};
    if (scoped) {
      expect(concurrency).toBeLessThanOrEqual(4);
      expect(cameraWrites).toBe(scenarios.length);
      const outsideReleaseWindow=measured.filter(item=>item.name!=='outage' && !(item.afterReleaseMs>=0 && item.afterReleaseMs<80));
      expect(outsideReleaseWindow).toEqual([]);
    }
    if(privateRelay) {
      expect(measured.find(item=>item.name==='outage').transport).toBe('http');
      expect(measured.filter(item=>item.name!=='outage').every(item=>item.transport==='private-websocket')).toBe(true);
    }
    const cameraScale=page=>page.getByRole('region',{name:'Tea Room pan viewer'}).evaluate(stage=>new DOMMatrixReadOnly(getComputedStyle(stage.firstElementChild).transform).a);
    await ipad.mouse.move(710,385);
    const wheelStart=epoch();
    if (info.project.use.browserName==='webkit') {
      // Mobile WebKit emulation cannot synthesize a hardware mouse wheel.
      await viewer.dispatchEvent('wheel',{deltaY:-150,clientX:710,clientY:385,bubbles:true,cancelable:true});
      report.zoomInput='synthetic WheelEvent';
    } else {
      await ipad.mouse.wheel(0,-150);
    }
    await expect.poll(()=>cameraScale(ipad)).toBeGreaterThan(1.1);
    if (scoped) {
      await expect.poll(()=>cameraScale(desktop)).toBeGreaterThan(1.1);
      report.wheelToObservedMs=round(epoch()-wheelStart);
      await expect.poll(()=>current.camera?.zoom).toBeGreaterThan(1.1);
      await Promise.all([ipad.reload(),desktop.reload()]);
      await expect.poll(()=>cameraScale(desktop)).toBeGreaterThan(1.1);
      await expect.poll(()=>cameraScale(ipad)).toBeGreaterThan(1.1);
    }

    await ipad.getByRole('button',{name:/Add material at position 1/i}).tap();
    report.materialToObservedMs=[];
    for (const [button,photo] of [['黄麻','Jute'],['天然コルク','Cork'],['羊毛フェルト','Wool Felt']]) {
      const started=epoch();
      await ipad.getByRole('button',{name:button,exact:true}).tap();
      await expect(desktop.getByRole('img',{name:photo,exact:true})).toBeVisible();
      report.materialToObservedMs.push(round(epoch()-started));
    }
    await ipad.getByRole('button',{name:'Close Material Library'}).tap();
    const removeAt=epoch();
    await ipad.getByRole('button',{name:'Remove Library material from Slot 1'}).click();
    await expect(desktop.getByRole('img',{name:'Jute',exact:true})).toHaveCount(0);
    report.materialRemovalToObservedMs=round(epoch()-removeAt);
    const previousScope=current.panScope;
    await ipad.getByRole('button',{name:'Change selected space, current Tea Room'}).click();
    await expect(desktop.getByLabel('空間のギャラリー')).toBeVisible();
    await ipad.getByRole('button',{name:'寝室を選択'}).tap();
    const roomStarted=epoch();
    await ipad.getByRole('button',{name:'寝室に入る'}).last().tap();
    await expect(desktop.getByRole('region',{name:'Bedroom pan viewer'})).toBeVisible();
    report.roomToObservedMs=round(epoch()-roomStarted);
    await ipad.getByRole('button',{name:'Change selected space, current Bedroom'}).click();
    await ipad.getByRole('button',{name:'茶室を選択'}).tap();
    await ipad.getByRole('button',{name:'茶室に入る'}).last().tap();
    await expect(desktop.getByRole('region',{name:'Tea Room pan viewer'})).toBeVisible();
    if (scoped) {
      expect(current.panScope).not.toBe(previousScope);
      broadcast('pan',{stage:'materials',spaceType:'tea-room',generationId:null,panScope:previousScope,sequence:Date.now()+10000,x:1,y:1,zoom:1.2});
      await wait(220);
      expect(await cameraScale(desktop)).toBe(1);
      const count=cameraWrites;
      for (const offset of [16,-16,24,-24,32,-32]) {
        await ipad.mouse.move(710,385);
        await ipad.mouse.down();
        await ipad.mouse.move(710+offset,385);
        await ipad.mouse.up();
      }
      await expect.poll(()=>current.camera?.sequence===Math.max(...transfers
        .filter(packet=>packet.panScope===current.panScope).map(packet=>packet.sequence))).toBe(true);
      expect(cameraWrites-count).toBe(1);
      const final=current.camera;
      await expect.poll(()=>desktop.evaluate(()=>window.__panBenchmark.app.filter(entry=>entry.phase==='applied').at(-1)?.sequence)).toBe(final.sequence);
      broadcast('pan',{stage:'materials',spaceType:'tea-room',generationId:null,panScope:current.panScope,sequence:final.sequence-1,x:-1,y:-1,zoom:1.2});
      await wait(150);
      expect(await cameraScale(desktop)).toBe(1);
      if (cdp) {
        const touch=await controller.newCDPSession(ipad);
        const translateX=()=>desktop.getByRole('region',{name:'Tea Room pan viewer'}).evaluate(stage=>new DOMMatrixReadOnly(getComputedStyle(stage.firstElementChild).transform).m41);
        const beforeTouch=await translateX();
        const touchAt=point=>[{x:point,y:385,id:1}];
        await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touchAt(710)});
        await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touchAt(744)});
        await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await expect.poll(async()=>Math.abs(await translateX()-beforeTouch)).toBeGreaterThan(10);
        report.synthesizedTouchPan='passed';

        const receiver=desktop.getByRole('region',{name:'Tea Room pan viewer'});
        const cameraX=()=>receiver.evaluate(stage=>new DOMMatrixReadOnly(getComputedStyle(stage.firstElementChild).transform).m41);
        await expect.poll(()=>current.camera?.sequence===Math.max(...transfers
          .filter(packet=>packet.panScope===current.panScope).map(packet=>packet.sequence))).toBe(true);
        const currentX=await cameraX();
        const destination=currentX>0 ? -1 : 1;
        const bounds=(await receiver.boundingBox()).width*.06;
        const targetX=destination*bounds;
        const started=epoch();
        broadcast('pan',{stage:'materials',spaceType:'tea-room',generationId:null,panScope:current.panScope,
          sequence:Date.now()+10000,x:destination,y:0,zoom:1});
        await expect.poll(async()=>Math.abs(await cameraX()-targetX)).toBeLessThan(.1);
        const animation=await desktop.evaluate(at=>window.__panBenchmark.frames.filter(sample=>sample.at>=at),started);
        const intermediate=animation.filter(({x})=>x>Math.min(currentX,targetX)+3 && x<Math.max(currentX,targetX)-3);
        expect(intermediate.length).toBeGreaterThan(0);
        report.displayPanIntermediateFrames=intermediate.length;
      }
    }
    await info.attach('pan-benchmark.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
    console.info('PAN_BENCHMARK',JSON.stringify(report));
    expect(transfers.length).toBeGreaterThan(10);
    expect(remote.receive.length).toBeGreaterThan(5);
  } finally {
    await Promise.all([controller.close(),screen.close()]);
  }
});
