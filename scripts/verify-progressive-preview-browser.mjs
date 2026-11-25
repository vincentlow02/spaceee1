// Local-only visual regression: all provider and Supabase requests are intercepted.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';

const origin='http://127.0.0.1:3419';
const fixture=fileURLToPath(new URL('../public/images/space-base.png',import.meta.url));
const owner='11111111-1111-4111-8111-111111111111';
const browser=await chromium.launch({headless:true,channel:process.env.SPACEEE_BROWSER_CHANNEL});
const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:1280,height:832}});
await context.addCookies([{name:'spaceeee-locale',value:'en',url:origin}]);
const page=await context.newPage();
let qwenRequests=0;
try {
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if (url.hostname==='dashscope-result-shanghai.oss-cn-shanghai.aliyuncs.com') return route.fulfill({path:fixture,contentType:'image/png'});
    if (url.pathname==='/auth/v1/signup') {
      const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
      const token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.signature`;
      return route.fulfill({json:{access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'fixture',user:{id:owner,aud:'authenticated',role:'authenticated',is_anonymous:true}}});
    }
    if (url.origin!==origin) return route.abort();
    if (url.pathname==='/api/generate-space') {qwenRequests++;return route.abort();}
    if (url.pathname.startsWith('/api/spaces')) return route.fulfill({json:{spaces:[]}});
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{}});
    return route.continue();
  });
  await page.addInitScript(()=>{
    const original=window.fetch.bind(window), encoder=new TextEncoder();
    window.fetch=(input,options)=>{
      if (input==='/api/generation-jobs/retry-save') {
        window.fixtureRetryCount=(window.fixtureRetryCount || 0)+1;
        return Promise.resolve(Response.json({serverPersisted:true,imageUrl:'/api/spaces/image?version=fixture'}));
      }
      if (typeof input!=='string' || input!=='/api/generate-space') return original(input,options);
      const id=options.headers['X-Spaceee-Generation-Id'];
      const stream=new ReadableStream({start(controller){
        const send=event=>controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));
        send({type:'generation_started',generationId:id});
        send({type:'preview_ready',generationId:id,imageUrl:'https://dashscope-result-shanghai.oss-cn-shanghai.aliyuncs.com/fixture.png',ticket:'fixture'});
        window.finishFixtureSaving=()=>{send({type:'response',generationId:id,status:200,result:{serverPersisted:true,imageUrl:`/api/spaces/image?version=${id}`},persistentJobsEnabled:true});controller.close();};
        window.failFixtureSaving=()=>{send({type:'response',generationId:id,status:503,result:{status:'save_failed'},persistentJobsEnabled:true});controller.close();};
        window.disconnectFixtureSaving=()=>controller.error(new Error('fixture disconnected'));
      }});
      return Promise.resolve(new Response(stream,{headers:{'Content-Type':'application/x-ndjson','X-Spaceee-Generation-Id':id}}));
    };
  });
  await page.goto(origin);
  await page.getByRole('button',{name:'リビングに入る'}).last().click();
  for (const [index,name] of ['Jute','Cork','Wool Felt'].entries()) {
    await page.getByRole('button',{name:`Add material at position ${index+1}`}).click();
    await page.getByLabel(`Select or drag ${name} to a material slot`,{exact:true}).click();
  }
  await page.getByRole('button',{name:'Generate My Space'}).click();
  await page.getByRole('img',{name:'生成された空間'}).waitFor({state:'visible',timeout:15000});
  assert.equal(await page.getByText('Saving your creation…').isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Download on phone'}).isDisabled(),true);
  assert.equal(await page.getByRole('button',{name:'画像をダウンロード'}).isDisabled(),true);
  const initialImage=await page.getByRole('img',{name:'生成された空間'}).getAttribute('src');
  await page.evaluate(()=>window.finishFixtureSaving());
  await page.getByRole('button',{name:'Download on phone'}).waitFor({state:'visible'});
  await page.waitForFunction(()=>!document.querySelector('button[aria-label="Download on phone"]')?.disabled);
  assert.equal(await page.getByRole('img',{name:'生成された空間'}).getAttribute('src'),initialImage);
  const completed=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('spaceee-generation-traces-v1'))
    .filter(event=>event.event_type.startsWith('experience.')));
  for (const name of ['preview_received','image_visible','saved_result_received','download_enabled']) {
    const matches=completed.filter(event=>event.event_type===`experience.${name}`);
    assert.equal(matches.length,1);
    assert.ok(Number.isFinite(matches[0].duration_ms));
  }
  await page.getByRole('button',{name:'最初に戻る'}).click();
  await page.getByRole('button',{name:'リビングに入る'}).last().click();
  for (const [index,name] of ['Jute','Cork','Wool Felt'].entries()) {
    await page.getByRole('button',{name:`Add material at position ${index+1}`}).click();
    await page.getByLabel(`Select or drag ${name} to a material slot`,{exact:true}).click();
  }
  await page.getByRole('button',{name:'Generate My Space'}).click();
  await page.getByRole('img',{name:'生成された空間'}).waitFor({state:'visible',timeout:15000});
  await page.evaluate(()=>window.disconnectFixtureSaving());
  await page.getByRole('button',{name:'Retry saving'}).waitFor({state:'visible'});
  assert.equal(await page.getByRole('img',{name:'生成された空間'}).isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Download on phone'}).isDisabled(),true);
  await page.reload();
  await page.getByRole('button',{name:'Retry saving'}).waitFor({state:'visible',timeout:15000});
  assert.equal(await page.getByRole('img',{name:'生成された空間'}).isVisible(),true);
  await page.getByRole('button',{name:'Retry saving'}).click();
  await page.waitForFunction(()=>!document.querySelector('button[aria-label="Download on phone"]')?.disabled);
  assert.equal(await page.evaluate(()=>window.fixtureRetryCount),1);
  const resumed=await page.evaluate(()=>{
    const events=JSON.parse(sessionStorage.getItem('spaceee-generation-traces-v1'));
    const restored=events.find(event=>event.event_type==='experience.preview_restored');
    return events.filter(event=>event.generation_id===restored?.generation_id && event.event_type.startsWith('experience.'));
  });
  assert.equal(resumed.filter(event=>event.event_type==='experience.image_visible').length,1);
  assert.equal(resumed.find(event=>event.event_type==='experience.download_enabled')?.duration_ms,null);
  await page.getByRole('button',{name:'最初に戻る'}).click();
  await page.getByRole('button',{name:'リビングに入る'}).last().click();
  for (const [index,name] of ['Jute','Cork','Wool Felt'].entries()) {
    await page.getByRole('button',{name:`Add material at position ${index+1}`}).click();
    await page.getByLabel(`Select or drag ${name} to a material slot`,{exact:true}).click();
  }
  await page.getByRole('button',{name:'Generate My Space'}).click();
  await page.getByRole('img',{name:'生成された空間'}).waitFor({state:'visible',timeout:15000});
  await page.evaluate(()=>window.failFixtureSaving());
  await page.getByRole('button',{name:'Retry saving'}).waitFor({state:'visible'});
  assert.equal(await page.getByRole('img',{name:'生成された空間'}).isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Download on phone'}).isDisabled(),true);
  await page.getByRole('button',{name:'Retry saving'}).click();
  await page.waitForFunction(()=>!document.querySelector('button[aria-label="Download on phone"]')?.disabled);
  assert.equal(await page.evaluate(()=>window.fixtureRetryCount),2);
  assert.equal(qwenRequests,0);
  console.log('PASS preview, gating, save failure, disconnect, refresh, and retry without Qwen');
} finally {await browser.close();}
