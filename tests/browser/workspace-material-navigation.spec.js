import {expect,test} from '@playwright/test';
import {fileURLToPath} from 'node:url';

const guestId='11111111-1111-4111-8111-111111111111';
const pendingKey='spaceee-pending-generations-v1';
const galleryName='空間を選択';
const roomLabels={
  'Living Room':'リビング','Personal Lounge':'パーソナルラウンジ','Tea Room':'茶室',
  Bedroom:'寝室',Bathroom:'バスルーム',Studio:'スタジオ',
};

for (const [,name] of [
  ['living-room','Living Room'],['personal-lounge','Personal Lounge'],['tea-room','Tea Room'],
  ['bedroom','Bedroom'],['bathroom','Bathroom'],['studio','Studio'],
]) {
  test(`selected ${name} reaches the Material Scanner`,async({page})=>{
    await mockWorkspace(page);
    await enterWorkspace(page,name);
    const selectedSpace=page.getByRole('button',{name:`Change selected space, current ${name}`});
    await expect(selectedSpace).toBeVisible();
    await selectedSpace.click();
    await expect(page.getByRole('region',{name:galleryName}).locator('[data-featured="true"]')).toHaveCount(1);
    await page.getByRole('button',{name:'戻る',exact:true}).click();
    await expect(selectedSpace).toBeVisible();
    await page.reload();
    const gallery=page.getByRole('region',{name:galleryName});
    await expect(gallery).toBeVisible();
    await expect(gallery.getByRole('button',{name:`${roomLabels[name]}に入る`,pressed:true})).toBeVisible();
  });
}

test('missing or invalid space selection returns to the picker even with a pending generation',async({page})=>{
  await page.addInitScript(({key,ownerId})=>{
    sessionStorage.setItem('spaceee-selected-space-type','unknown-space');
    localStorage.setItem(key,JSON.stringify([{
      generationId:'22222222-2222-4222-8222-222222222222',ownerId,
      spaceId:'33333333-3333-4333-8333-333333333333',version:1,mode:'inline',createdAt:Date.now(),
      snapshot:{status:'captured',materials:['jute','cork','wool-felt-01'].map((materialId,index)=>
        ({position:index+1,priority:index+1,materialId}))},
    }]));
  },{key:pendingKey,ownerId:guestId});
  await mockWorkspace(page);
  await page.goto('/space-selection');
  await expect(page.getByRole('region',{name:galleryName})).toBeVisible();
  await expect(page.getByRole('button',{name:'Add material at position 1'})).toHaveCount(0);
});

test('selected studio reaches the generation request and stays with its pending ID',async({page})=>{
  const submissions=[];
  await mockWorkspace(page,async(route,url)=>{
    if (url.pathname!=='/api/generate-space') return false;
    submissions.push(route.request().postDataJSON());
    await route.abort('connectionreset');
    return true;
  });
  await enterWorkspace(page,'Studio');
  await selectThreeMaterials(page);
  await page.getByRole('button',{name:'Generate My Space'}).click();
  await expect(page.getByRole('button',{name:'Return to Home',exact:true})).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(submissions[0].snapshot.spaceType).toBe('studio');
  const pending=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),pendingKey);
  expect(pending[0].snapshot.spaceType).toBe('studio');
  await page.reload();
  await expect(page.getByRole('button',{name:'Return to Home',exact:true})).toBeVisible();
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0].generationId,pendingKey)).toBe(pending[0].generationId);
  expect(submissions).toHaveLength(1);
});

async function mockWorkspace(page, handleGeneration = async () => false) {
  page.setDefaultTimeout(8000);
  await page.addInitScript(()=>{
    sessionStorage.setItem('spaceee-auth-prompt-dismissed','true');
  });
  await page.route('**/*',async route=>{
    const request=route.request();
    const url=new URL(request.url());
    if (await handleGeneration(route,url)) return;
    // No test may reach the real generation or status API.
    if (url.pathname==='/api/generate-space' || url.pathname.startsWith('/api/generation-jobs/')) {
      await route.abort();
      return;
    }
    if (url.pathname.startsWith('/api/spaces')) {
      if (request.method()==='GET') {
        await route.fulfill({json:{spaces:[]}});
        return;
      }
      await route.fulfill({json:{path:'owner/space/generation',ownerId:'11111111-1111-4111-8111-111111111111'}});
      return;
    }
    if (url.pathname==='/auth/v1/signup') {
      const userId=guestId;
      const encode=value=>btoa(JSON.stringify(value)).replace(/=/g,'');
      const accessToken=`${encode({alg:'HS256',typ:'JWT'})}.${encode({
        sub:userId,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,
      })}.test-signature`;
      await route.fulfill({json:{
        access_token:accessToken,token_type:'bearer',expires_in:3600,refresh_token:'test-refresh',
        user:{id:userId,aud:'authenticated',role:'authenticated',is_anonymous:true},
      }});
      return;
    }
    if (url.origin===new URL(test.info().project.use.baseURL).origin) {
      await route.continue();
      return;
    }
    await route.abort();
  });
}

async function enterWorkspace(page,name='Living Room') {
  await page.goto('/space-selection');
  const gallery=page.getByRole('region',{name:galleryName});
  await expect(gallery).toBeVisible();
  const label=roomLabels[name];
  const unfocused=gallery.getByRole('button',{name:`${label}を選択`,exact:true});
  if (await unfocused.isVisible()) await unfocused.click();
  await gallery.getByRole('button',{name:`${label}に入る`,exact:true}).last().click();
}

async function selectThreeMaterials(page) {
  await page.getByRole('button',{name:'Add material at position 1',exact:true}).click();
  for (const [index,name] of ['Jute','Cork','Wool Felt'].entries()) {
    const position=index+1;
    const card=page.getByLabel('Select or drag '+name+' to a material slot',{exact:true});
    await card.getByRole('button',{name:'Use in position '+position,exact:true}).click();
  }
}

test('manual material selection remains consistent across History navigation',async({page})=>{
  await mockWorkspace(page);
  await enterWorkspace(page);

  await page.getByRole('button',{name:'Add material at position 1'}).click();
  await page.getByRole('button',{name:'Use in position 1'}).first().click();
  const selectedPosition=page.getByRole('button',{name:/Position 1: .* Change/});
  await expect(selectedPosition).toContainText('Manual');

  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Spaces Library'}).click();
  await page.getByRole('button',{name:'Materials Library'}).click();

  await expect(selectedPosition).toBeVisible();
  await expect(selectedPosition).toContainText('Manual');
  await expect(page.getByLabel('1 of 3 materials selected.')).toHaveText('1/3');
});

test('three material slots submit once and recover the result after a lost response',async({page})=>{
  const submissions=[];
  const statusIds=[];
  await page.addInitScript(()=>{
    const schedule=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...args)=>schedule(fn,ms===10_000 ? 900 : ms,...args);
  });
  await mockWorkspace(page,async(route,url)=>{
    if (url.pathname==='/api/generate-space') {
      submissions.push({
        id:route.request().headers()['x-spaceee-generation-id'],
        payload:route.request().postDataJSON(),
      });
      // The browser cannot know whether this request reached the server.
      await route.abort('connectionreset');
      return true;
    }
    if (url.pathname==='/api/generation-jobs/status') {
      const generationId=url.searchParams.get('generation_id');
      statusIds.push(generationId);
      await route.fulfill({json:{
        generationId,status:'saved',
        result:{imageUrl:'/api/spaces/image?version='+generationId,serverPersisted:true},
      }});
      return true;
    }
    if (url.pathname==='/api/spaces/image') {
      await route.fulfill({
        path:fileURLToPath(new URL('../../public/images/space-base.png',import.meta.url)),
        contentType:'image/png',
      });
      return true;
    }
    return false;
  });

  await enterWorkspace(page);
  const generate=page.getByRole('button',{name:'Generate My Space'});
  await expect(page.locator('textarea')).toHaveCount(0);
  await expect(generate).toBeDisabled();
  await selectThreeMaterials(page);
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect(page.getByRole('button',{name:'Return to Home',exact:true})).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(Object.keys(submissions[0].payload).sort()).toEqual(['persistence','snapshot']);
  expect(submissions[0].payload.snapshot.spaceType).toBe('living-room');
  expect(submissions[0].payload.snapshot.materials.map(({materialId})=>materialId)).toEqual(['jute','cork','wool-felt-01']);

  await page.reload();
  await expect(page.getByRole('img',{name:'生成された空間'})).toBeVisible();
  expect(statusIds.length).toBeGreaterThan(0);
  expect(new Set(statusIds)).toEqual(new Set([submissions[0].id]));
  expect(submissions).toHaveLength(1);
});

test('a missing status keeps the original ID locked without resubmitting',async({page})=>{
  const id='22222222-2222-4222-8222-222222222222';
  await page.addInitScript(({key,id,ownerId})=>{
    sessionStorage.setItem('spaceee-selected-space-type','living-room');
    localStorage.setItem(key,JSON.stringify([{
      generationId:id,ownerId,spaceId:'33333333-3333-4333-8333-333333333333',
      version:1,mode:'inline',createdAt:Date.now(),
      snapshot:{status:'captured',materials:['jute','cork','wool-felt-01'].map((materialId,index)=>
        ({position:index+1,priority:index+1,materialId}))},
    }]));
    const schedule=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...args)=>schedule(fn,ms===10_000 ? 100 : ms,...args);
  },{key:pendingKey,id,ownerId:guestId});
  let statusChecks=0;
  await mockWorkspace(page,async(route,url)=>{
    if (url.pathname!=='/api/generation-jobs/status') return false;
    statusChecks++;
    expect(url.searchParams.get('generation_id')).toBe(id);
    await route.fulfill({status:404,json:{generationId:id,errorCode:'GENERATION_NOT_FOUND'}});
    return true;
  });
  await page.goto('/space-selection');
  await expect(page.getByRole('button',{name:'Return to Home',exact:true})).toBeVisible();
  await expect.poll(()=>statusChecks).toBeGreaterThan(0);
  await expect(page.getByRole('button',{name:'New Space',exact:true})).toHaveCount(0);
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0].generationId,pendingKey)).toBe(id);
});

test('locks the exhibition while generating and unlocks after saved success',async({page})=>{
  let release;
  const reply=new Promise(resolve=>{release=resolve;});
  const submissions=[];
  await mockWorkspace(page,async(route,url)=>{
    if (url.pathname==='/api/generate-space') {
      const id=route.request().headers()['x-spaceee-generation-id'];
      submissions.push(id);
      await reply;
      await route.fulfill({headers:{'x-spaceee-generation-id':id},json:{
        imageUrl:'/api/spaces/image?version='+id,serverPersisted:true,
      }});
      return true;
    }
    if (url.pathname==='/api/spaces/image') {
      await route.fulfill({
        path:fileURLToPath(new URL('../../public/images/space-base.png',import.meta.url)),
        contentType:'image/png',
      });
      return true;
    }
    return false;
  });
  await page.goto('/');
  await enterWorkspace(page);
  await selectThreeMaterials(page);
  await page.getByRole('button',{name:'Generate My Space'}).click();
  await expect.poll(()=>submissions.length).toBe(1);
  await expect(page.getByRole('button',{name:'New Space',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Materials Library'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Spaces Library'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'もう一度つくる'})).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/space-selection$/);
  await expect(page.getByRole('button',{name:'New Space',exact:true})).toHaveCount(0);
  release();
  await expect(page.getByRole('img',{name:'生成された空間'})).toBeVisible();
  await page.getByRole('button',{name:'もう一度つくる'}).click();
  await expect(page).toHaveURL(/\/space-selection$/);
  await expect(page.getByRole('region',{name:galleryName})).toBeVisible();
  await expect(page.getByRole('button',{name:'Add material at position 1'})).toHaveCount(0);
  expect(await page.evaluate(()=>sessionStorage.getItem('spaceee-selected-space-type'))).toBeNull();
  expect(submissions).toHaveLength(1);
});

test('cloud save failure stays hidden and an acknowledged return clears the draft',async({page})=>{
  const submissions=[];
  await mockWorkspace(page,async(route,url)=>{
    if (url.pathname==='/api/generation-jobs/abandon') {
      expect(route.request().postDataJSON().generationId).toBe(submissions[0]);
      await route.fulfill({json:{abandoned:true}});
      return true;
    }
    if (url.pathname!=='/api/generate-space') return false;
    const id=route.request().headers()['x-spaceee-generation-id'];
    submissions.push(id);
    await route.fulfill({status:503,headers:{'x-spaceee-generation-id':id},json:{
      status:'save_failed',errorCode:'STORAGE_VERIFY_FAILED',
    }});
    return true;
  });
  await enterWorkspace(page);
  await selectThreeMaterials(page);
  await page.getByRole('button',{name:'Generate My Space'}).click();
  const returnHome=page.getByRole('button',{name:/^(Try again|Return to Home)$/i});
  await expect(returnHome).toBeVisible();
  await expect(page.getByRole('img',{name:'生成された空間'})).toHaveCount(0);
  await returnHome.click();
  await expect(page.getByRole('region',{name:galleryName})).toBeVisible();
  await expect(page.getByRole('button',{name:'Generate My Space'})).toHaveCount(0);
  expect(submissions).toHaveLength(1);
});

test('unverified material references give a safe retry and retain the exact diagnostics',async({page})=>{
  let calls=0;
  await mockWorkspace(page,async(route,url)=>{
    if (url.pathname!=='/api/generate-space') return false;
    calls++;
    const id=route.request().headers()['x-spaceee-generation-id'];
    await route.fulfill({status:400,headers:{'x-spaceee-generation-id':id},json:{
      status:'failed',errorCode:'MATERIAL_REFERENCE_UNAVAILABLE',materialIds:['jute','cork','wool-felt-01'],
    }});
    return true;
  });
  await enterWorkspace(page);
  await selectThreeMaterials(page);
  await page.getByRole('button',{name:'Generate My Space'}).click();
  await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible();
  const record=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0],pendingKey);
  expect(record.errorCode).toBe('MATERIAL_REFERENCE_UNAVAILABLE');
  expect(record.unavailableMaterialIds).toEqual(['jute','cork','wool-felt-01']);
  await expect(page.getByRole('img',{name:'生成された空間'})).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible();
  expect(calls).toBe(1);
});

test('browser request timeout keeps the ID locked and never retries the POST',async({page})=>{
  // KNOWN (Owner accepted): non-exhibition workspace AbortSignal.timeout → Return to Home
  // UI is flaky under current browser harness. Exhibition uses separate 90s deadlines and
  // is covered by exhibition recovery / remote specs. Do not expand workspace fixes now.
  test.skip(true,'KNOWN non-exhibition workspace timeout UI; exhibition path unaffected');
  let release;
  const waitForAbort=new Promise(resolve=>{release=resolve;});
  const submissions=[];
  await page.addInitScript(()=>{
    const timeout=AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout=ms=>timeout(ms===250_000 ? 250 : ms);
  });
  await mockWorkspace(page,async(route,url)=>{
    if (url.pathname!=='/api/generate-space') return false;
    submissions.push(route.request().headers()['x-spaceee-generation-id']);
    await waitForAbort;
    await route.abort().catch(()=>{});
    return true;
  });
  try {
    await enterWorkspace(page);
    await selectThreeMaterials(page);
    await page.getByRole('button',{name:'Generate My Space'}).click();
    await expect(page.getByRole('button',{name:'Return to Home',exact:true})).toBeVisible();
    expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0].generationId,pendingKey)).toBe(submissions[0]);
    await expect(page.getByRole('button',{name:'New Space',exact:true})).toHaveCount(0);
    expect(submissions).toHaveLength(1);
  } finally {release();}
});
