import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import sharp from 'sharp';

const sessionId='22222222-2222-4222-8222-222222222222';
const owner='11111111-1111-4111-8111-111111111111';
const materials=['jute','cork','wool-felt-01'];
const names=['黄麻','天然コルク','羊毛フェルト'];
const photos=['livingroom-furnished-neutral.png','bedroom-furnished-v1.png'].map(name=>
  fileURLToPath(new URL(`../../public/images/space-bases/${name}`,import.meta.url)));

function measureFirstReveal() {
  const decode=HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode=async function() {
    await decode.call(this);
    if (!this.src.startsWith('blob:')) return;
    if (window.fixtureHoldDecode) {
      await new Promise(resolve=>{window.finishFixtureDecode=resolve;});
    }
    if (window.fixtureRevealStarted) return;
    window.fixtureRevealStarted=true;
    const decodedAt=performance.now();
    let frames=0;
    function observe() {
      frames++;
      const cover=document.querySelector('[aria-label="空間の生成状況"],[aria-label="生成状況"]');
      const coverStyle=cover && getComputedStyle(cover);
      const reveal=cover?.querySelector('[data-generation-reveal]');
      const result=document.querySelector('img[alt="生成された空間"]');
      for (const image of [reveal,result]) {
        let opacity=image===reveal || coverStyle?.visibility!=='visible' ? 1 : 1-Number(coverStyle.opacity);
        for(let node=image;node;node=node.parentElement) {
          const style=getComputedStyle(node);
          opacity*=style.visibility==='visible' ? Number(style.opacity) : 0;
        }
        if (image?.naturalWidth && image.getClientRects().length && opacity>=0.1) {
          window.fixtureRevealTiming={decodeToVisibleMs:Math.round(performance.now()-decodedAt),frames,revealLayer:image===reveal};
          return;
        }
      }
      requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
  };
}

for (const {reducedMotion,guardian} of [
  {reducedMotion:'no-preference',guardian:false},
  {reducedMotion:'reduce',guardian:false},
  {reducedMotion:'reduce',guardian:true},
])
test(`both screens reveal the same preview and return to space selection on Create Again (${reducedMotion}${guardian?', guardian':''})`,async({browser,baseURL},info)=>{
  test.setTimeout(120_000);
  // Use a fixture at the candidate output size without contacting the provider.
  const reducedPhoto=await sharp(photos[1]).resize(1248,832).png().toBuffer();
  const ipad=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true,isMobile:true,reducedMotion});
  const screen=await browser.newContext({viewport:{width:1280,height:832},reducedMotion});
  const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const expires=Math.floor(Date.now()/1000)+3600;
  const auth={access_token:`${part({alg:'HS256'})}.${part({sub:owner,aud:'authenticated',role:'authenticated',exp:expires})}.fixture`,
    refresh_token:'fixture',expires_at:expires,expires_in:3600,token_type:'bearer',
    user:{id:owner,aud:'authenticated',role:'authenticated',is_anonymous:false}};
  await ipad.addCookies([{name:process.env.SPACEEE_TEST_AUTH_COOKIE || 'sb-127-auth-token',
    value:`base64-${part(auth)}`,url:baseURL}]);
  let state={stage:'materials',spaceType:'tea-room',materialIds:materials,generationId:null,generationStatus:'idle'};
  let revision=0,connected=true,preview,pending,holdSecondImage=false;
  let experienceId=guardian?crypto.randomUUID():null;
  const billedExperiences=[];
  const requests=[],permanent=[],transfers=[],statistics=[],qrRequests=[];
  async function mock(route) {
    const request=route.request(), url=new URL(request.url());
    if (url.origin!==baseURL) return route.abort();
    if (url.pathname==='/api/exhibition/session') {
      if(request.method()==='GET') return route.fulfill({json:{guardian,session:{sessionId,state,revision,paired:true,experienceId,
        preview:state.generationId===preview?.generationId ? preview : null}}});
      const body=request.postDataJSON();
      if(body.revision!==revision) return route.fulfill({status:409,json:{}});
      expect(body.state.endExperience).toBeUndefined();
      if (guardian) {
        expect(body.experienceId).toBe(experienceId);
        if (body.endExperience || (body.state.stage==='selection' && state.stage!=='selection')) experienceId=null;
        else if (!experienceId && ['selection','materials'].includes(body.state.stage)) experienceId=crypto.randomUUID();
      }
      state=body.state;revision++;
      return route.fulfill({json:{state,revision,experienceId}});
    }
    // Keep returning the last preview to simulate a stale response from the display API.
    if (url.pathname==='/api/exhibition/display') return route.fulfill(connected
      ? {json:{state,revision,topic:'',preview}} : {status:503,json:{}});
    if (url.pathname==='/api/exhibition/mobile-download' && request.method()==='POST') {
      const {generationId}=request.postDataJSON();
      expect(generationId).toBe(preview.generationId);
      qrRequests.push(generationId);
      return route.fulfill({json:{url:'https://spaceee.example/temporary-download',expiresIn:300}});
    }
    if (url.pathname==='/api/generate-space') {
      const id=request.headers()['x-spaceee-generation-id'];
      requests.push(id);
      expect(request.headers()['x-spaceee-exhibition-control']).toBe('1');
      if (guardian) {
        expect(request.postDataJSON().experienceId).toBe(experienceId);
        expect(state.generationId).toBe(id);
        expect(state.stage).toBe('generation');
        expect(state.materialIds).toEqual(request.postDataJSON().snapshot.materials.map(entry=>entry.materialId));
        expect(billedExperiences).not.toContain(experienceId);
        billedExperiences.push(experienceId);
      }
      await new Promise(resolve=>{pending=resolve;});
      const expiresAt=Date.now()+20*60_000;
      preview={stage:'result',spaceType:state.spaceType,materialIds:[...state.materialIds],generationId:id,
        generationStatus:'preview_ready',expiresAt};
      return route.fulfill({headers:{'content-type':'application/x-ndjson','x-spaceee-generation-id':id},body:JSON.stringify({
        type:'response',generationId:id,status:200,persistentJobsEnabled:true,result:{
          previewReady:true,imageUrl:`/api/exhibition/preview?generation=${id}`,previewExpiresAt:expiresAt},
      })+'\n'});
    }
    if (['/api/exhibition/preview','/api/exhibition/image'].includes(url.pathname)) {
      const id=url.searchParams.get('generation'),index=requests.indexOf(id);
      transfers.push({id,endpoint:url.pathname});
      if (index===1 && holdSecondImage && url.pathname==='/api/exhibition/image') {
        return route.fulfill({status:503,json:{}});
      }
      if(index<0) return route.fulfill({status:404,json:{}});
      return route.fulfill({
        ...(index===1 ? {body:reducedPhoto} : {path:photos[index]}),contentType:'image/png',
      });
    }
    if(['/api/spaces/image','/api/spaces/mobile-download','/api/download-space','/api/generation-jobs/retry-save'].includes(url.pathname)
      || (url.pathname==='/api/spaces' && request.method()!=='GET')) permanent.push(url.pathname);
    if(url.pathname.startsWith('/api/')) return route.fulfill({json:{}});
    return route.continue();
  }
  await ipad.route('**/*',mock);
  await screen.route('**/*',mock);
  await Promise.all([ipad.addInitScript(measureFirstReveal),screen.addInitScript(measureFirstReveal)]);
  try {
    const tablet=await ipad.newPage(),display=await screen.newPage();
    await tablet.clock.install();
    await Promise.all([tablet.goto('/control?latencyAudit=1'),display.goto('/display?latencyAudit=1')]);
    const generate=tablet.getByRole('button',{name:/Generate My Space/i});
    const tabletPhoto=tablet.getByRole('img',{name:'生成された空間'});
    const displayPhoto=display.getByRole('img',{name:'生成された空間'});
    const loaded=async photo=>{
      await expect(photo).toBeVisible({timeout:30000});
      await expect.poll(()=>photo.evaluate(image=>{
        let visible=true;
        for(let node=image;node;node=node.parentElement) visible &&= Number(getComputedStyle(node).opacity)>=0.1;
        return visible && image.naturalWidth>0;
      }),{timeout:10000}).toBe(true);
      return photo.evaluate(image=>({width:image.naturalWidth,height:image.naturalHeight,src:image.currentSrc}));
    };
    const again=tablet.getByRole('button',{name:'もう一度つくる'});
    const download=tablet.getByRole('button',{name:'画像をダウンロード'});
    const qrButton=tablet.getByRole('button',{name:'スマートフォンに保存'});
    const openQr=async()=>{
      await expect(download).toHaveCount(0);
      await expect(qrButton).toHaveCount(1);
      await qrButton.tap();
      const dialog=tablet.getByRole('dialog',{name:'スマートフォンに保存'});
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('img',{name:'画像保存用QRコード'})).toBeVisible();
      await expect(dialog.getByText('リンクは最大5分間有効です。')).toBeVisible();
      await dialog.getByRole('button',{name:'QRコードを閉じる'}).tap();
      await expect(dialog).toHaveCount(0);
    };
    await expect(generate).toBeEnabled({timeout:20000});
    const start=performance.now();
    await generate.tap();
    await expect.poll(()=>pending,{timeout:15000}).toBeTruthy();
    await expect.poll(()=>state.stage).toBe('generation');
    await expect(display.getByRole('region',{name:'生成状況'}).getByRole('status')).toHaveText('空間をつくっています…');
    const released=performance.now();
    pending();pending=null;
    const [firstIpad,firstScreen]=await Promise.all([tabletPhoto,displayPhoto].map(async(photo,index)=>{
      const image=await loaded(photo);
      const timing=await photo.page().waitForFunction(()=>window.fixtureRevealTiming);
      const observed=performance.now();
      statistics[index]={clickToVisibleMs:Math.round(observed-start),fixtureReleaseToVisibleMs:Math.round(observed-released),
        ...await timing.jsonValue()};
      expect(await photo.evaluate(image=>{
        for(let node=image;node;node=node.parentElement) if(getComputedStyle(node).filter!=='none') return false;
        return true;
      })).toBe(true);
      expect(image.width).toBeGreaterThan(0);
      return image;
    }));
    const metrics={ipad:statistics[0],display:statistics[1],transport:'mocked 2-second fallback polling'};
    console.info('Preview-first offline browser timing',JSON.stringify(metrics));
    await info.attach('preview-first-timing.json',{body:Buffer.from(JSON.stringify(metrics)),contentType:'application/json'});
    for (const timing of statistics) {
      expect(timing.revealLayer).toBe(reducedMotion==='no-preference');
      if (reducedMotion==='reduce') expect(timing.frames).toBeLessThanOrEqual(8);
    }
    expect(firstIpad.width).toBe(firstScreen.width);
    expect(firstIpad.height).toBe(firstScreen.height);
    expect(transfers.filter(item=>item.id===requests[0])).toHaveLength(2);
    await expect(tablet.getByRole('complementary',{name:'Spaceeee sidebar'})).toHaveCount(0);
    await expect(display.getByRole('button',{name:/download|save|ダウンロード|保存/iu})).toHaveCount(0);
    const resultMaterials=display.getByRole('region',{name:'生成結果の素材'});
    await expect(resultMaterials.getByRole('img')).toHaveCount(3);
    await expect(tablet.getByLabel('選択した素材',{exact:true}).getByRole('img')).toHaveCount(3);
    for (const name of names) await expect(resultMaterials.getByText(name,{exact:true})).toBeVisible();
    await openQr();
    expect(requests).toHaveLength(1);
    expect(transfers).toHaveLength(2);
    await expect.poll(()=>state.stage).toBe('result');
    await tablet.reload();
    await expect(again).toBeEnabled({timeout:15000});
    await openQr();
    await tablet.getByRole('button',{name:'空間を探索する'}).tap();
    await expect(display.getByRole('region',{name:'Tea Room pan viewer'})).toBeVisible();
    await expect(displayPhoto).toHaveCount(0);
    await tablet.reload();
    await expect(tablet.getByRole('region',{name:'Tea Room pan viewer'})).toBeVisible();
    await tablet.getByRole('button',{name:'結果に戻る'}).tap();
    await expect(displayPhoto).toBeVisible();
    await again.tap();
    await expect.poll(()=>state.stage).toBe('selection');
    expect(state.materialIds).toEqual([]);
    const carousel=tablet.getByRole('region',{name:'空間を選択'});
    const displayCarousel=display.getByRole('region',{name:'空間のギャラリー'});
    await expect(carousel).toBeVisible();
    await expect(displayCarousel).toBeVisible();
    const room=display.getByRole('region',{name:'Tea Room pan viewer'});
    const displayMaterials=display.getByLabel('選択した素材',{exact:true});
    await expect(displayPhoto).toHaveCount(0);
    expect(requests).toHaveLength(1);
    connected=false;
    await expect(display.getByText('接続を確認しています…')).toBeVisible({timeout:10000});
    await expect(displayCarousel).toBeVisible();
    connected=true;
    await expect(display.getByText('接続を確認しています…')).toHaveCount(0,{timeout:10000});
    const enterTea=async()=>{
      await tablet.getByRole('button',{name:'茶室を選択'}).tap();
      await tablet.getByRole('button',{name:'茶室に入る'}).last().tap();
      await expect(room).toBeVisible();
      await expect(displayMaterials).toBeVisible();
    };
    if (guardian) await tablet.evaluate(({owner,generationId,materials})=>{
      localStorage.setItem('spaceee-pending-generations-v1',JSON.stringify([{
        generationId,ownerId:owner,spaceId:generationId,version:1,mode:'inline',createdAt:Date.now(),
        snapshot:{spaceType:'tea-room',materials:materials.map((materialId,index)=>({
          materialId,position:index+1,priority:index+1,
        }))},
      }]));
    },{owner,generationId:requests[0],materials});
    await enterTea();
    await tablet.getByRole('button',{name:/Add material at position 1/i}).tap();
    for(const name of names) await tablet.getByRole('button',{name,exact:true}).tap();
    await expect(generate).toBeEnabled();
    holdSecondImage=true;
    await tablet.evaluate(()=>{window.fixtureHoldDecode=true;});
    await generate.tap();
    await expect.poll(()=>pending).toBeTruthy();
    const tabletBackdrop=tablet.getByRole('region',{name:'空間の生成状況'});
    const displayBackdrop=display.getByRole('region',{name:'生成状況'});
    for (const backdrop of [tabletBackdrop,displayBackdrop]) {
      await expect(backdrop.getByRole('status')).toHaveText('空間をつくっています…');
      const original=backdrop.locator('img');
      await expect(original).toHaveAttribute('src','/images/space-bases/tea-room.png');
      await expect(original).toHaveCSS('filter','blur(2.5px)');
      await expect(original).toHaveCSS('animation-duration',reducedMotion==='reduce' ? '0s' : '0.4s');
    }
    await expect(displayPhoto).toHaveCount(0);
    pending();pending=null;
    await tablet.waitForFunction(()=>Boolean(window.finishFixtureDecode));
    await expect(tabletBackdrop).toBeVisible();
    await expect(tabletPhoto).toHaveCount(0);
    await tablet.evaluate(()=>{window.fixtureHoldDecode=false;window.finishFixtureDecode();});
    const secondIpad=await loaded(tabletPhoto);
    expect([secondIpad.width,secondIpad.height]).toEqual([1248,832]);
    await expect.poll(()=>transfers.filter(item=>item.id===requests[1] && item.endpoint==='/api/exhibition/image').length).toBe(1);
    await expect(displayPhoto).toHaveCount(0);
    holdSecondImage=false;
    expect((await loaded(displayPhoto)).src).not.toBe(firstScreen.src);
    for (const backdrop of [tablet.locator('[aria-label="空間の生成状況"]'),display.locator('[aria-label="生成状況"]')]) {
      await expect(backdrop.locator('[data-generation-reveal]')).toHaveCSS('animation-duration',reducedMotion==='reduce' ? '0s' : '1.5s');
      await expect(backdrop).toHaveCSS('transition-duration',reducedMotion==='reduce' ? '0s' : '0.25s, 0.25s');
      await expect(backdrop).toBeHidden();
    }
    await display.reload();
    const recovered=await loaded(displayPhoto);
    await expect(display.locator('[data-generation-reveal]')).toHaveCount(0);
    expect(recovered.width).toBe(secondIpad.width);
    expect(recovered.height).toBe(secondIpad.height);
    const frame=await displayPhoto.boundingBox();
    expect(frame.width/frame.height).toBeCloseTo(1248/832,2);
    await openQr();
    expect(qrRequests).toEqual([requests[0],requests[0],requests[1]]);
    expect(requests).toHaveLength(2);
    expect(permanent).toEqual([]);

    await tablet.clock.fastForward(121_000);
    await expect(again).toBeEnabled();
    expect(state.stage).toBe('result');
    await expect(displayPhoto).toBeVisible();
    await again.tap();
    await expect(carousel).toBeVisible();
    await expect(displayCarousel).toBeVisible();
    await enterTea();
    const tabletRoom=tablet.getByRole('region',{name:'Tea Room pan viewer'});
    await expect(tabletRoom).toBeVisible();
    await expect(room).toBeVisible();
    await tablet.clock.fastForward(95_000);
    const bounds=await tabletRoom.boundingBox();
    await tablet.mouse.move(bounds.x+bounds.width*.65,bounds.y+bounds.height*.3);
    await tablet.mouse.down();
    await tablet.mouse.move(bounds.x+bounds.width*.8,bounds.y+bounds.height*.45);
    await tablet.clock.fastForward(35_000);
    await expect(tabletRoom).toBeVisible();
    await tablet.mouse.up();
    await tablet.clock.fastForward(95_000);
    await expect(tabletRoom).toBeVisible();
    await tablet.clock.fastForward(26_000);
    await expect(tablet.getByRole('region',{name:'空間を選択'})).toBeVisible();
    await expect(display.getByRole('region',{name:'空間のギャラリー'})).toBeVisible();
    expect(state).toEqual({stage:'selection',spaceType:null,materialIds:[],generationId:null,generationStatus:'idle',featuredSpace:'living-room'});
    expect(requests).toHaveLength(2);
  } finally {
    pending?.();
    await Promise.all([ipad.close(),screen.close()]);
  }
});
