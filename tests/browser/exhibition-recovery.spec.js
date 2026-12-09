import {expect,test} from '@playwright/test';
import {fileURLToPath} from 'node:url';

const owner='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
const generationId='33333333-3333-4333-8333-333333333333';
const fixture=fileURLToPath(new URL('../../public/images/space-base.png',import.meta.url));
const missing={generationId,errorCode:'GENERATION_NOT_FOUND'};

async function controller(page,baseURL,{status,preview=null,onDismiss=()=>{}}) {
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp=Math.floor(Date.now()/1000)+86400;
  const auth={access_token:`${encode({alg:'HS256'})}.${encode({sub:owner,exp,aud:'authenticated'})}.fixture`,
    refresh_token:'fixture',expires_at:exp,expires_in:86400,token_type:'bearer',
    user:{id:owner,is_anonymous:false,role:'authenticated',aud:'authenticated'}};
  await page.context().addCookies([{name:'sb-127-auth-token',value:`base64-${encode(auth)}`,url:baseURL}]);
  let revision=1,paid=0,checks=0;
  let state={stage:preview?'result':'generation',spaceType:'tea-room',materialIds:['jute','cork','wool-felt-01'],
    generationStatus:preview?'preview_ready':'generating',generationId};
  await page.routeWebSocket(/\/api\/exhibition\/socket/,socket=>socket.close());
  await page.route('**/*',route=>{
    const request=route.request();
    const url=new URL(request.url());
    if (url.origin!==new URL(baseURL).origin) return route.abort();
    if (url.pathname==='/api/exhibition/session') {
      if (request.method()==='PUT') {
        state=request.postDataJSON().state;
        return route.fulfill({json:{state,revision:++revision}});
      }
      return route.fulfill({json:{session:{sessionId,state,revision,paired:true,preview}}});
    }
    if (url.pathname==='/api/generation-jobs/status') {
      expect(url.searchParams.get('generation_id')).toBe(generationId);
      return status(route,++checks);
    }
    if (url.pathname==='/api/generation-jobs/abandon') {
      expect(request.postDataJSON()).toEqual({generationId});
      return onDismiss(route) || route.fulfill({json:{abandoned:true}});
    }
    if (url.pathname==='/api/generate-space') {paid++;return route.abort();}
    if (url.pathname==='/api/exhibition/mobile-download') return route.fulfill({json:{url:`${baseURL}/souvenir?token=fixture`,expiresIn:5}});
    if (['/api/spaces/image','/api/exhibition/preview'].includes(url.pathname)) return route.fulfill({path:fixture,contentType:'image/png'});
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{}});
    return route.continue();
  });
  await page.goto('/control');
  return {paid:()=>paid,checks:()=>checks};
}

test('missing local generation state recovers from repeated 404s via status only',async({page,baseURL})=>{
  let saved=false;
  const audit=await controller(page,baseURL,{status:route=>saved
    ? route.fulfill({json:{generationId,status:'saved',result:{imageUrl:`/api/spaces/image?version=${generationId}`,serverPersisted:true}}})
    : route.fulfill({status:404,json:missing})});
  await expect(page.getByRole('button',{name:'最初に戻る'})).toBeVisible();
  await expect(page.getByText('生成記録を確認できません。もう一度確認するか、最初に戻ってください。')).toBeVisible();
  expect(audit.checks()).toBeGreaterThanOrEqual(3);
  saved=true;
  await page.getByRole('button',{name:'もう一度確認する'}).click();
  await expect(page.getByRole('img',{name:'生成された空間'})).toBeVisible();
  expect(audit.paid()).toBe(0);
});

test('a late status reply cannot replace the carousel after leaving an unknown generation',async({page,baseURL})=>{
  let complete;
  let dismissals=0;
  const audit=await controller(page,baseURL,{
    status:route=>new Promise(resolve=>{complete=resolve;}).then(()=>route.fulfill({json:{
      generationId,status:'saved',result:{imageUrl:'/api/spaces/image',serverPersisted:true},
    }})).catch(()=>{}),
    onDismiss:()=>{dismissals++;},
  });
  await expect.poll(audit.checks).toBe(1);
  await page.getByRole('button',{name:'最初に戻る'}).click();
  await expect(page.getByRole('region',{name:'空間を選択'})).toBeVisible();
  complete();
  await expect.poll(()=>dismissals).toBe(1);
  await expect(page.getByRole('img',{name:'生成された空間'})).toHaveCount(0);
  expect(audit.paid()).toBe(0);
});

for(const [status,message] of [
  [401,'ログインの有効期限が切れました。再度ログインしてください。'],
  [403,'この生成結果を確認する権限がありません。'],
  [429,'確認が混み合っています。しばらくしてからお試しください。'],
]) {
  test(`status ${status} remains safely escapable`,async({page,baseURL})=>{
    const audit=await controller(page,baseURL,{status:route=>route.fulfill({status,json:{},headers:{'Retry-After':'15'}})});
    await expect(page.getByText(message)).toBeVisible();
    await page.getByRole('button',{name:'最初に戻る'}).click();
    await expect(page.getByRole('region',{name:'空間を選択'})).toBeVisible();
    expect(audit.paid()).toBe(0);
  });
}

test('expired QR can be reissued until the result itself expires',async({page,baseURL})=>{
  await page.clock.install();
  const preview={generationId,stage:'result',spaceType:'tea-room',materialIds:['jute','cork','wool-felt-01'],
    generationStatus:'preview_ready',expiresAt:Date.now()+60_000};
  const audit=await controller(page,baseURL,{preview,status:route=>route.fulfill({status:404,json:missing})});
  await expect(page.getByRole('img',{name:'生成された空間'})).toBeVisible();
  const qr=page.getByRole('button',{name:'スマートフォンに保存'});
  await qr.click();
  await expect(page.getByRole('img',{name:'画像保存用QRコード'})).toBeVisible();
  await page.clock.fastForward(6_000);
  await expect(page.getByText('QRコードの有効期限が切れました。')).toBeVisible();
  await page.getByRole('button',{name:'もう一度試す'}).click();
  await expect(page.getByRole('img',{name:'画像保存用QRコード'})).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(qr).toHaveCount(0);
  await expect(page.getByText('プレビューの公開期間が終了しました。')).toBeVisible();
  await expect(page.getByRole('button',{name:'空間を探索する'})).toBeDisabled();
  await expect(page.getByRole('img',{name:'生成された空間'})).toBeVisible();
  await page.getByRole('button',{name:'もう一度つくる'}).click();
  await expect(page.getByRole('region',{name:'空間を選択'})).toBeVisible();
  expect(audit.paid()).toBe(0);
});
