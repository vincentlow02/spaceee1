import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';

test('controller and display remain synchronized across reload and a mocked generation',async({browser,baseURL})=>{
  test.setTimeout(140000);
  const owner='11111111-1111-4111-8111-111111111111';
  const sessionId='22222222-2222-4222-8222-222222222222';
  const code='a'.repeat(43);
  let state={stage:'selection',spaceType:null,materialIds:[],generationStatus:'idle',generationId:null};
  let revision=0,paired=false,generations=0,unavailable=false,imageRequests=0,qrRequests=0,panRequests=[],adminUnlocked=false;
  const historyRecord=(id,title)=>({id,owner_id:owner,title,created_at:'2026-11-21',updated_at:'2026-11-21',
    space_generations:[{id,generation_index:1,snapshot:{spaceType:'tea-room'}}]});
  let history=[historyRecord('33333333-3333-4333-8333-333333333333','First saved room')];
  let libraryRequests=0;
  const savedImages=new Map();
  let privateEnabled=false,controlSocket,displaySocket;
  let receiverAnnounced=false;
  const peerId='44444444-4444-4444-8444-444444444444';
  const privatePositions=[];
  const controller=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  const screen=await browser.newContext({viewport:{width:1280,height:720},reducedMotion:'no-preference'});
  controller.setDefaultTimeout(12_000);
  screen.setDefaultTimeout(12_000);
  await controller.routeWebSocket(/\/api\/exhibition\/socket\?role=control/,socket=>{
    controlSocket=socket;
    if (privateEnabled) socket.send(JSON.stringify({type:'ready'}));
    socket.onMessage(raw=>{
      const position=JSON.parse(raw);
      if (position.type==='scan_request') return;
      privatePositions.push(position);
      displaySocket.send(JSON.stringify({type:'pan',position}));
    });
  });
  await screen.routeWebSocket(/\/api\/exhibition\/socket\?role=display/,socket=>{
    displaySocket=socket;
    if (privateEnabled) socket.send(JSON.stringify({type:'ready'}));
    socket.onMessage(raw=>{
      if (JSON.parse(raw).type!=='receiver') return;
      receiverAnnounced=true;
      controlSocket?.send(JSON.stringify({type:'receiver',peerId,available:true}));
    });
  });
  let broadcast=()=>{};
  await screen.routeWebSocket(/\/realtime\/v1\/websocket/,socket=>{
    socket.onMessage(raw=>{
      const [joinRef,ref,topic,event]=JSON.parse(raw);
      if(event==='heartbeat' || event==='phx_join') socket.send(JSON.stringify([joinRef,ref,topic,'phx_reply',{status:'ok',response:{}}]));
      if(event==='phx_join') broadcast=(name,payload)=>socket.send(JSON.stringify([joinRef,null,topic,'broadcast',{event:name,payload}]));
    });
  });
  const jwtPart=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const token=`${jwtPart({alg:'HS256',typ:'JWT'})}.${jwtPart({sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.fixture`;
  const auth={access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,
    expires_in:3600,token_type:'bearer',user:{id:owner,aud:'authenticated',role:'authenticated',is_anonymous:false}};
  await controller.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copiedForTest=value;}}}));
  await controller.addCookies([{name:process.env.SPACEEE_TEST_AUTH_COOKIE || 'sb-127-auth-token',value:`base64-${Buffer.from(JSON.stringify(auth)).toString('base64url')}`,url:baseURL}]);
  const fixture=new URL('../../public/images/space-base.png',import.meta.url).pathname.slice(1);
  const route=async handler=>{
    const url=new URL(handler.request().url()), method=handler.request().method();
    if (url.origin!==baseURL) return handler.abort();
    if (url.pathname==='/api/exhibition/session') {
      if(method==='GET')return handler.fulfill({json:{session:{sessionId,state,revision,paired}}});
      if(method==='POST') {if(!adminUnlocked)return handler.fulfill({status:401,json:{}});paired=false;revision++;return handler.fulfill({json:{sessionId,state,revision,pairingCode:code}});}
      if(method==='PUT') {
        const body=handler.request().postDataJSON();
        if(body.revision!==revision)return handler.fulfill({status:409,json:{error:'conflict'}});
        state=body.state;revision++;broadcast('changed',{revision});return handler.fulfill({json:{state,revision}});
      }
    }
    if(url.pathname==='/api/exhibition/admin') {
      if(method==='GET')return handler.fulfill({status:adminUnlocked?200:401,json:{expiresAt:new Date(Date.now()+900000).toISOString()}});
      if(method==='POST'){if(handler.request().postDataJSON().password!=='fixture-password')return handler.fulfill({status:401,json:{}});adminUnlocked=true;return handler.fulfill({json:{expiresAt:new Date(Date.now()+900000).toISOString()}});}
      if(method==='DELETE'){adminUnlocked=false;return handler.fulfill({json:{ok:true}});}
    }
    if(url.pathname==='/api/exhibition/pair') {
      if(handler.request().postDataJSON().code!==code)return handler.fulfill({status:403,json:{}});
      paired=true;return handler.fulfill({json:{paired:true}});
    }
    if(url.pathname==='/api/exhibition/display')return !paired?handler.fulfill({status:401,json:{}}):unavailable?handler.fulfill({status:503,json:{}}):handler.fulfill({json:{state,revision,topic:'spaceee-display-test'}});
    if(url.pathname==='/api/exhibition/pan') {
      const pan=handler.request().postDataJSON();
      panRequests.push(pan);
      if (state.stage==='result' && state.exploring && pan.stage==='result') broadcast('pan',pan);
      return handler.fulfill({json:{ok:true}});
    }
    if(url.pathname==='/api/spaces' && !url.searchParams.has('id')){
      libraryRequests++;
      return handler.fulfill({json:{spaces:history}});
    }
    if(url.pathname==='/api/spaces/image') {
      const id=url.searchParams.get('version');
      savedImages.set(id,(savedImages.get(id) || 0)+1);
      return handler.fulfill({path:fixture,contentType:'image/png'});
    }
    if(url.pathname==='/api/exhibition/image') {
      imageRequests++;
      return imageRequests===1?handler.fulfill({status:503,json:{}}):handler.fulfill({path:fixture,contentType:'image/png'});
    }
    if(url.pathname==='/api/generate-space') {
      generations++;
      const id=handler.request().headers()['x-spaceee-generation-id'];
      history=[historyRecord(id,'Newly saved room'),...history];
      expect(handler.request().headers()['x-spaceee-exhibition-control']).toBe('1');
      const result={type:'response',generationId:id,status:200,result:{serverPersisted:true,imageUrl:`/api/spaces/image?version=${id}`},persistentJobsEnabled:true};
      return handler.fulfill({status:200,headers:{'Content-Type':'application/x-ndjson','X-Spaceee-Generation-Id':id},body:JSON.stringify(result)+'\n'});
    }
    if(url.pathname==='/api/exhibition/mobile-download' && method==='POST') {
      qrRequests++;
      expect(handler.request().postDataJSON()).toEqual({generationId:state.generationId,saved:true});
      return qrRequests===1?handler.fulfill({status:503,json:{}}):handler.fulfill({json:{url:`${baseURL}/souvenir?token=fixture`}});
    }
    if(url.pathname.startsWith('/api/'))return handler.fulfill({json:{}});
    return handler.continue();
  };
  await controller.route('**/*',route);
  await screen.route('**/*',route);
  try {
    const tablet=await controller.newPage(),display=await screen.newPage();
    await display.goto('/display');
    await display.getByLabel('ペアリングコード').fill(code);
    await display.getByRole('button',{name:'接続',exact:true}).click();
    await expect(display.getByLabel('空間のギャラリー')).toBeVisible();
    await expect(display.getByLabel('空間のギャラリー').getByRole('img')).toHaveCount(6);
    await tablet.goto('/control');
    await tablet.getByRole('button',{name:'茶室を選択'}).tap();
    await expect(display.getByLabel('空間のギャラリー').getByRole('heading',{name:'茶室'})).toBeVisible();
    await tablet.getByRole('button',{name:'茶室に入る'}).last().tap();
    await expect(display.locator('[data-expanded="true"][aria-hidden="true"]')).toBeAttached();
    await expect(display.getByLabel('選択した素材')).toBeVisible({timeout:10000});
    await expect(display.getByText('iPadで上下左右にドラッグして空間を見渡す')).toBeVisible();
    const wideViewer=await tablet.getByRole('region',{name:'Tea Room pan viewer'}).boundingBox();
    expect(wideViewer.x).toBeCloseTo(0,0);
    expect(wideViewer.width).toBeCloseTo(1180,0);
    await tablet.setViewportSize({width:768,height:1024});
    await expect(tablet.getByText('横向きでご利用ください')).toBeVisible();
    await tablet.setViewportSize({width:1024,height:768});
    await expect(tablet.getByText('横向きでご利用ください')).toBeHidden();
    const viewer=tablet.getByRole('region',{name:'Tea Room pan viewer'});
    const box=await viewer.boundingBox();
    expect(box.x).toBeCloseTo(0,0);
    expect(box.width).toBeCloseTo(1024,0);
    const navigation=await tablet.getByRole('complementary',{name:'Spaceeee sidebar'}).boundingBox();
    expect(navigation.x).toBeLessThan(box.x+box.width);
    expect(libraryRequests).toBe(0);
    const library=tablet.getByRole('button',{name:'Spaces Library',exact:true});
    for(let visit=0;visit<3;visit++){
      await library.tap();
      const first=tablet.getByRole('button',{name:'First saved room'});
      await expect(first).toBeVisible();
      await expect.poll(()=>first.locator('img').evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true);
      if (visit===0) {
        await tablet.getByRole('button',{name:'Tea Room',exact:true}).tap();
        await expect(first).toBeVisible();
      }
      expect(libraryRequests).toBe(1);
      expect(savedImages.get('33333333-3333-4333-8333-333333333333')).toBe(1);
      await tablet.getByRole('button',{name:'New Space',exact:true}).tap();
      await expect(viewer).toBeVisible();
    }
    await tablet.mouse.move(box.x+box.width*.6,box.y+box.height*.45);
    await tablet.mouse.down();
    await tablet.mouse.move(box.x+box.width*.45,box.y+box.height*.35,{steps:5});
    await tablet.mouse.up();
    await expect.poll(()=>panRequests.length).toBeGreaterThan(0);
    expect(panRequests.at(-1).stage).toBe('materials');
    expect(Math.abs(panRequests.at(-1).y)).toBeGreaterThan(0);
    const dragHint=tablet.getByText('上下左右にドラッグして空間を見渡す').locator('..');
    await expect(dragHint).toHaveAttribute('aria-hidden','true');
    await expect(dragHint).toHaveAttribute('aria-hidden','false',{timeout:8000});
    await tablet.mouse.move(box.x+box.width*.6,box.y+box.height*.45);
    await tablet.mouse.down();
    await expect(dragHint).toHaveAttribute('aria-hidden','true');
    await tablet.mouse.up();
    await expect(dragHint).toHaveAttribute('aria-hidden','false',{timeout:8000});
    await tablet.getByRole('button',{name:/Add material at position 1/i}).tap();
    const withLibrary=await viewer.boundingBox();
    expect(withLibrary.x).toBeCloseTo(0,0);
    expect(withLibrary.width).toBeCloseTo(1024,0);
    const corkPhoto=tablet.getByRole('img',{name:'Cork',exact:true});
    await expect(corkPhoto).toBeVisible();
    await expect.poll(()=>corkPhoto.evaluate(photo=>{
      const {width,height}=photo.getBoundingClientRect();
      return {source:new URL(photo.currentSrc || photo.src).pathname,widthIsSufficient:width>=190,
        isSquare:Math.abs(width-height)<1,hasRetinaResolution:photo.naturalWidth>=width*window.devicePixelRatio};
    })).toEqual({source:'/materials/cork-01.jpg',widthIsSufficient:true,isSquare:true,hasRetinaResolution:true});
    await expect(corkPhoto).toHaveCSS('object-fit','cover');
    await tablet.screenshot({path:test.info().outputPath('ipad-material-library.png')});
    await expect(tablet.getByRole('img',{name:'Jute',exact:true})).toHaveAttribute('src','/materials/generation-reference-library/jute-user-texture.png');
    await expect.poll(()=>tablet.getByRole('img',{name:'Jute',exact:true}).evaluate(image=>
      new DOMMatrixReadOnly(getComputedStyle(image).transform).isIdentity)).toBe(true);
    await tablet.getByRole('button',{name:'View Jute details'}).tap();
    const juteDetails=tablet.getByRole('dialog').getByRole('img',{name:'Jute',exact:true});
    await expect(juteDetails).toHaveCSS('object-fit','contain');
    await expect(juteDetails).toHaveAttribute('src','/materials/generation-reference-library/jute-user-texture.png');
    await tablet.getByRole('dialog').getByRole('button',{name:'Close Material Library'}).tap();
    await expect(juteDetails).toHaveCount(0);
    const dock=await tablet.getByRole('form',{name:'Material and space composer'}).boundingBox();
    expect(dock.y+dock.height).toBeLessThanOrEqual(768);
    expect(await tablet.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    for(const name of ['黄麻','天然コルク','羊毛フェルト']) await tablet.getByRole('button',{name,exact:true}).tap();
    await expect.poll(()=>state.materialIds.length).toBe(3);
    await tablet.reload();
    await expect(tablet.getByRole('button',{name:/Generate My Space/i})).toBeEnabled({timeout:15000});
    expect(state.materialIds).toHaveLength(3);
    tablet.once('dialog',dialog=>dialog.accept());
    await library.tap();
    const firstBeforeSave=tablet.getByRole('button',{name:'First saved room'});
    await expect(firstBeforeSave.locator('img')).toBeVisible();
    const oldImageRequests=savedImages.get('33333333-3333-4333-8333-333333333333');
    const materialsButton=tablet.getByRole('button',{name:'Materials Library',exact:true});
    await materialsButton.tap();
    await materialsButton.tap();
    await tablet.getByRole('button',{name:/Open account menu/}).click();
    await tablet.getByRole('menuitem',{name:'Settings'}).click();
    await tablet.getByRole('button',{name:'接続管理'}).click();
    await expect(tablet.getByRole('button',{name:'パスワードをコピー'})).toBeDisabled();
    await tablet.getByLabel('管理者パスワード').fill('wrong');
    await tablet.getByRole('button',{name:'パスワードをコピー'}).click();
    expect(await tablet.evaluate(()=>window.__copiedForTest)).toBe('wrong');
    await tablet.getByRole('button',{name:'ロックを解除'}).click();
    await expect(tablet.getByText('パスワードを確認してください。')).toBeVisible();
    await tablet.getByLabel('管理者パスワード').fill('fixture-password');
    await tablet.getByRole('button',{name:'ロックを解除'}).click();
    await tablet.getByRole('button',{name:'コードを再発行して再接続'}).click();
    await tablet.getByRole('button',{name:'接続コードをコピー'}).click();
    expect(await tablet.evaluate(()=>window.__copiedForTest)).toBe(code);
    await expect(display.getByLabel('ペアリングコード')).toBeVisible({timeout:10000});
    await display.getByLabel('ペアリングコード').fill(code);
    await display.getByRole('button',{name:'接続',exact:true}).click();
    await tablet.getByRole('button',{name:'ロックして終了'}).click();
    expect(adminUnlocked).toBe(false);
    await expect(display.getByLabel('選択した素材')).toBeVisible({timeout:10000});
    expect(state.materialIds).toHaveLength(3);
    unavailable=true;
    await expect(display.getByText('接続を確認しています…')).toBeVisible({timeout:10000});
    await expect(display.getByLabel('選択した素材')).toBeVisible();
    await expect(display.getByLabel('ペアリングコード')).toHaveCount(0);
    unavailable=false;
    await expect(display.getByText('接続を確認しています…')).toHaveCount(0,{timeout:10000});
    await display.reload();
    await expect(display.getByLabel('選択した素材')).toBeVisible({timeout:10000});
    await expect(tablet.getByRole('button',{name:/Generate My Space/i})).toBeEnabled();
    await tablet.getByRole('button',{name:/Generate My Space/i}).click();
    await expect(tablet.getByLabel('生成された空間')).toBeVisible({timeout:30000});
    await expect(tablet.getByRole('complementary',{name:'Spaceeee sidebar'})).toHaveCount(0);
    await expect.poll(()=>state.stage,{timeout:10000}).toBe('result');
    await expect.poll(()=>generations).toBe(1);
    await expect.poll(()=>imageRequests,{timeout:15000}).toBeGreaterThanOrEqual(2);
    await expect(display.getByText('画像を読み込んでいます…')).toHaveCount(0,{timeout:10000});
    await expect(display.getByText('03 — Tea Room')).toBeVisible();
    const resultMaterials=display.getByRole('region',{name:'生成結果の素材'});
    await expect(resultMaterials.getByRole('img')).toHaveCount(3);
    await expect.poll(()=>resultMaterials.evaluate(panel=>{
      const bounds=panel.getBoundingClientRect();
      const samples=[...panel.querySelectorAll('img')].map(img=>img.getBoundingClientRect());
      return samples.length===3 && samples.every((sample,index)=>
        sample.width>0 && sample.left>=bounds.left && sample.right<=bounds.right &&
        sample.top>=bounds.top && sample.bottom<=bounds.bottom &&
        (index===0 || sample.left>=samples[index-1].right)
      );
    })).toBe(true);
    for(const name of ['黄麻','天然コルク','羊毛フェルト']) await expect(resultMaterials.getByText(name,{exact:true})).toBeVisible();
    const displayPhoto=display.getByRole('img',{name:'生成された空間'});
    await expect(displayPhoto).toBeVisible();
    await expect(displayPhoto).toHaveCSS('object-fit','contain');
    const displayPhotoBounds=await displayPhoto.boundingBox();
    const sourceAspect=await displayPhoto.evaluate(photo=>photo.naturalWidth/photo.naturalHeight);
    expect(displayPhotoBounds.width/displayPhotoBounds.height).toBeCloseTo(sourceAspect,2);
    const materialsBounds=await resultMaterials.boundingBox();
    expect(materialsBounds.y).toBeGreaterThanOrEqual(displayPhotoBounds.y+displayPhotoBounds.height);
    const explore=tablet.getByRole('button',{name:'空間を探索する'});
    await expect(explore.locator('svg')).toBeVisible();
    await expect(explore.getByText('2Dビューを上下左右にドラッグ')).toBeVisible();
    await explore.click();
    const resultViewer=tablet.getByRole('region',{name:'Tea Room pan viewer'});
    await expect(resultViewer).toBeVisible();
    await expect.poll(()=>tablet.evaluate(()=>document.documentElement.classList.contains('spaceee-explore-active'))).toBe(true);
    const coversViewport=()=>resultViewer.evaluate(stage=>{
      const frame=stage.getBoundingClientRect();
      const image=stage.firstElementChild;
      const photo=image.getBoundingClientRect();
      return Math.abs(frame.left)<1 && Math.abs(frame.top)<1 &&
        Math.abs(frame.width-window.innerWidth)<1 && Math.abs(frame.height-window.innerHeight)<1 &&
        getComputedStyle(image).backgroundSize==='cover' &&
        photo.left<=frame.left+.75 && photo.top<=frame.top+.75 && photo.right>=frame.right-.75 && photo.bottom>=frame.bottom-.75;
    });
    await expect.poll(coversViewport).toBe(true);
    const displayViewer=display.getByRole('region',{name:'Tea Room pan viewer'});
    const displayHint=displayViewer.getByText('iPadで上下左右にドラッグして空間を見渡す').locator('..');
    await expect(displayHint).toHaveAttribute('aria-hidden','false');
    await expect(displayPhoto).toHaveCount(0);
    const resultBounds=await resultViewer.boundingBox();
    await expect.poll(()=>Boolean(controlSocket && displaySocket)).toBe(true);
    privateEnabled=true;
    controlSocket.send(JSON.stringify({type:'ready'}));
    displaySocket.send(JSON.stringify({type:'ready'}));
    await expect.poll(()=>receiverAnnounced).toBe(true);
    const previousPanRequests=panRequests.length;
    await tablet.mouse.move(resultBounds.width*.65,resultBounds.height*.5);
    await tablet.mouse.down();
    await tablet.mouse.move(resultBounds.width*.52,resultBounds.height*.35,{steps:4});
    await expect(displayHint).toHaveAttribute('aria-hidden','true');
    await expect(displayHint).toHaveCSS('opacity','0');
    await tablet.mouse.up();
    await expect.poll(()=>displayViewer.evaluate(viewer=>{
      const matrix=new DOMMatrixReadOnly(getComputedStyle(viewer.firstElementChild).transform);
      return Math.abs(matrix.m41)>1 && Math.abs(matrix.m42)>1;
    })).toBe(true);
    expect(privatePositions.at(-1).generationId).toBe(state.generationId);
    expect(panRequests).toHaveLength(previousPanRequests);
    const connectedPositions=privatePositions.length;
    privateEnabled=false;
    controlSocket.send(JSON.stringify({type:'receiver',peerId,available:false}));
    displaySocket.close();
    await tablet.mouse.move(resultBounds.width*.6,resultBounds.height*.5);
    await tablet.mouse.down();
    await tablet.mouse.move(resultBounds.width*.72,resultBounds.height*.63,{steps:4});
    await tablet.mouse.up();
    await expect.poll(()=>panRequests.length).toBeGreaterThan(previousPanRequests);
    expect(privatePositions).toHaveLength(connectedPositions);
    await expect.poll(coversViewport).toBe(true);
    await expect(displayHint).toHaveAttribute('aria-hidden','false',{timeout:8000});
    await tablet.getByRole('button',{name:'結果に戻る'}).click();
    await expect.poll(()=>tablet.evaluate(()=>document.documentElement.classList.contains('spaceee-explore-active'))).toBe(false);
    await expect(displayPhoto).toBeVisible();
    await expect(tablet.getByRole('button',{name:'画像をダウンロード'})).toHaveCount(0);
    await tablet.getByRole('button',{name:'スマートフォンに保存'}).click();
    const qrDialog=tablet.getByRole('dialog',{name:'スマートフォンに保存'});
    await expect(qrDialog).toBeVisible();
    await expect(qrDialog.getByRole('alert')).toHaveText('QRコードを準備できませんでした。');
    await qrDialog.getByRole('button',{name:'もう一度試す'}).click();
    await expect(qrDialog.getByRole('img',{name:'画像保存用QRコード'})).toBeVisible();
    expect(qrRequests).toBe(2);
    expect(generations).toBe(1);
    await qrDialog.getByRole('button',{name:'QRコードを閉じる'}).click();
    await explore.click();
    await expect(displayViewer).toBeVisible();
    await expect(tablet.getByRole('button',{name:'空間選択に戻る'})).toHaveCount(0);
    await tablet.getByRole('button',{name:'結果に戻る'}).click();
    await expect(displayPhoto).toBeVisible();
    await expect(tablet.getByRole('button',{name:'スマートフォンに保存'})).toBeEnabled();
    await tablet.getByRole('button',{name:'もう一度つくる'}).click();
    await expect.poll(()=>state.stage).toBe('selection');
    expect(state.materialIds).toEqual([]);
    expect(state.generationId).toBeNull();
    const carousel=tablet.getByRole('region',{name:'空間を選択'});
    await expect(carousel).toBeVisible();
    await expect(display.getByLabel('空間のギャラリー')).toBeVisible();
    await display.reload();
    await expect(display.getByLabel('空間のギャラリー')).toBeVisible({timeout:15000});
    const lastLibraryRequests=libraryRequests;
    await tablet.getByRole('button',{name:'茶室を選択'}).tap();
    await tablet.getByRole('button',{name:'茶室に入る'}).last().tap();
    await library.tap();
    await expect(tablet.getByRole('button',{name:'Newly saved room'})).toBeVisible();
    expect(libraryRequests).toBe(lastLibraryRequests+1);
    expect(savedImages.get('33333333-3333-4333-8333-333333333333')).toBe(oldImageRequests);
    await tablet.getByRole('button',{name:'New Space',exact:true}).tap();
    await tablet.getByRole('button',{name:/Change selected space/}).tap();
    await expect(carousel).toBeVisible();
    await expect.poll(()=>state.stage).toBe('selection');
    await tablet.reload();
    await expect(carousel).toBeVisible({timeout:15000});
    expect(state.materialIds).toEqual([]);
    expect(generations).toBe(1);
  } finally {await controller.close();await screen.close();}
});

test('a refreshed controller keeps the shared error fence and never starts a new paid request',async({browser,baseURL})=>{
  // Session already in generationStatus=error (visible-timeout fence). A later saved
  // status must not republish the result image; visitor can only return home.
  const owner='11111111-1111-4111-8111-111111111111';
  const id='22222222-2222-4222-8222-222222222222';
  let state={stage:'generation',spaceType:'studio',materialIds:['jute','cork','wool-felt-01'],generationStatus:'error',generationId:id};
  const fixture=fileURLToPath(new URL('../../public/images/space-base.png',import.meta.url));
  let revision=1,requests=0;
  const context=await browser.newContext({viewport:{width:1180,height:820}});
  const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const auth={access_token:`${part({alg:'HS256'})}.${part({sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.fixture`,
    refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',
    user:{id:owner,aud:'authenticated',role:'authenticated',is_anonymous:false}};
  await context.addCookies([{name:process.env.SPACEEE_TEST_AUTH_COOKIE || 'sb-127-auth-token',value:`base64-${Buffer.from(JSON.stringify(auth)).toString('base64url')}`,url:baseURL}]);
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url()),method=route.request().method();
    if(url.origin!==baseURL)return route.abort();
    if(url.pathname==='/api/exhibition/session') {
      if(method==='GET')return route.fulfill({json:{session:{sessionId:id,state,revision,paired:true}}});
      if(method==='PUT'){const body=route.request().postDataJSON();state=body.state;revision++;return route.fulfill({json:{state,revision}});}
    }
    if(url.pathname==='/api/generation-jobs/status')return route.fulfill({json:{generationId:id,status:'saved',result:{serverPersisted:true,imageUrl:`/api/spaces/image?version=${id}`}}});
    if(url.pathname==='/api/spaces/image')return route.fulfill({path:fixture,contentType:'image/png'});
    if(url.pathname==='/api/generate-space'){requests++;return route.abort();}
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{}});
    return route.continue();
  });
  try {
    const page=await context.newPage();
    await page.goto('/control');
    await expect(page.getByRole('heading',{name:'生成結果を確認しています'})).toBeVisible();
    await expect(page.getByRole('button',{name:'最初に戻る'})).toBeVisible();
    await expect(page.getByRole('img',{name:'生成された空間'})).toHaveCount(0);
    expect(state.stage).toBe('generation');
    expect(state.generationStatus).toBe('error');
    expect(requests).toBe(0);
  } finally {await context.close();}
});

test('pairing shows progress and distinguishes invalid codes from connection failures',async({browser,baseURL})=>{
  const context=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,isMobile:true});
  let requests=0,releaseFirst;
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==baseURL)return route.abort();
    if(url.pathname==='/api/exhibition/display')return route.fulfill({status:401,json:{}});
    if(url.pathname==='/api/exhibition/pair') {
      requests++;
      if(requests===1)await new Promise(resolve=>{releaseFirst=resolve;});
      return route.fulfill({status:requests===1?403:503,json:{}});
    }
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{}});
    return route.continue();
  });
  try {
    const page=await context.newPage();
    await page.goto('/display');
    await page.getByLabel('ペアリングコード').fill('invalid');
    await page.getByRole('button',{name:'接続',exact:true}).tap();
    await expect(page.getByRole('button',{name:'接続中…'})).toBeDisabled();
    await expect(page.getByText('接続しています…')).toBeVisible();
    await expect.poll(()=>typeof releaseFirst).toBe('function');
    releaseFirst();
    await expect(page.getByText('コードを確認してください。')).toBeVisible();
    await page.getByRole('button',{name:'接続',exact:true}).tap();
    await expect(page.getByText('接続できませんでした。もう一度お試しください。')).toBeVisible();
    expect(requests).toBe(2);
  } finally {releaseFirst?.();await context.close();}
});

test('paired display cycles the six selection cards without taking control of the session',async({browser,baseURL})=>{
  const context=await browser.newContext({viewport:{width:1280,height:832},reducedMotion:'no-preference'});
  let writes=0;
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==baseURL)return route.abort();
    if(url.pathname==='/api/exhibition/display')return route.fulfill({json:{state:{stage:'selection',spaceType:null,materialIds:[],generationStatus:'idle',generationId:null},revision:0,topic:''}});
    if(url.pathname.startsWith('/api/')){if(route.request().method()!=='GET')writes++;return route.fulfill({json:{}});}
    return route.continue();
  });
  try {
    const page=await context.newPage();
    await page.goto('/display');
    const gallery=page.getByLabel('空間のギャラリー');
    await expect(gallery.getByRole('img')).toHaveCount(6);
    await expect(gallery.locator('h2')).toHaveText('リビング');
    await expect(gallery.locator('h2')).toHaveText('パーソナルラウンジ',{timeout:8000});
    expect(writes).toBe(0);
  } finally {await context.close();}
});
