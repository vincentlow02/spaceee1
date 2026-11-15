import {expect,test} from '@playwright/test';

test('exhibition dock shows material states without contacting the provider',async({page,baseURL})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1440,height:900});
  await page.addInitScript(()=>sessionStorage.setItem('spaceee-auth-prompt-dismissed','true'));
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/generate-space' || url.pathname.startsWith('/api/generation-jobs/')) return route.abort();
    if(url.pathname.startsWith('/api/spaces')) return route.fulfill({json:route.request().method()==='GET'?{spaces:[]}:{path:'owner/space/generation',ownerId:'11111111-1111-4111-8111-111111111111'}});
    if(url.pathname==='/auth/v1/signup') {
      const id='11111111-1111-4111-8111-111111111111';
      const encode=value=>btoa(JSON.stringify(value)).replace(/=/g,'');
      const token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.signature`;
      return route.fulfill({json:{access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'test',user:{id,aud:'authenticated',role:'authenticated',is_anonymous:true}}});
    }
    return url.origin===new URL(baseURL).origin ? route.continue() : route.abort();
  });
  await page.goto('/space-selection');
  await page.getByRole('button',{name:'Select Living Room',exact:true}).click();
  await page.locator('[data-selected="true"]').getByRole('button',{name:'Enter Space'}).click();
  const generate=page.getByRole('button',{name:'Generate My Space'});
  await expect(generate).toBeDisabled();
  await page.screenshot({path:'artifacts/tactile-dock-v3/empty-1440.png'});
  await page.getByRole('button',{name:'Change selected space, current Living Room'}).click();
  for (const [name,slug] of [['Personal Lounge','personal-lounge'],['Bedroom','bedroom'],['Tea Room','tea-room'],['Bathroom','bathroom'],['Studio','studio']]) {
    await page.getByRole('button',{name:`Select ${name}`,exact:true}).click();
    await page.locator('[data-selected="true"]').getByRole('button',{name:'Enter Space'}).click();
    const selected=page.getByRole('button',{name:`Change selected space, current ${name}`,exact:true});
    await expect(selected).toContainText(name);
    await expect(selected.locator('img')).toHaveAttribute('src',new RegExp(slug));
    await page.screenshot({path:`artifacts/tactile-dock-v3/${slug}-1440.png`});
    await selected.click();
  }
  await page.getByRole('button',{name:'Select Living Room'}).click();
  await page.locator('[data-selected="true"]').getByRole('button',{name:'Enter Space'}).click();
  for(const [i,name] of ['Jute','Cork','Wool Felt'].entries()) {
    await page.getByRole('button',{name:`Add material at position ${i+1}`,exact:true}).click();
    const card=page.getByLabel(`Select or drag ${name} to a material slot`,{exact:true});
    await card.getByRole('button',{name:`Use in position ${i+1}`,exact:true}).click();
    if(i===0) await page.screenshot({path:'artifacts/tactile-dock-v3/one-library-open-1440.png'});
    if(i===1) await page.screenshot({path:'artifacts/tactile-dock-v3/two-1440.png'});
  }
  await expect(generate).toBeEnabled();
  await page.screenshot({path:'artifacts/tactile-dock-v3/three-1440.png'});
  await page.waitForTimeout(400);
  const placedSample=await page.locator('[data-kind="jute"]').elementHandle();
  await page.getByRole('button',{name:'Close Material Library'}).click();
  expect(await placedSample.evaluate(element=>element.isConnected)).toBe(true);
  await page.screenshot({path:'artifacts/tactile-dock-v3/three-library-closed-1440.png'});
  const before=await generate.boundingBox();
  await page.mouse.move(1100,450);
  await page.mouse.wheel(0,-150);
  await page.mouse.down();
  await page.mouse.move(1140,470,{steps:4});
  await page.mouse.up();
  const after=await generate.boundingBox();
  expect(Math.abs(before.x-after.x)).toBeLessThan(1);
  expect(Math.abs(before.y-after.y)).toBeLessThan(1);
  await page.setViewportSize({width:1920,height:1080});
  await page.screenshot({path:'artifacts/tactile-dock-v3/three-1920.png'});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('button',{name:'Position 1: Jute. Change placement.'}).click();
  const oak=page.getByLabel('Select or drag Oak Knotty E190 to a material slot',{exact:true});
  await oak.getByRole('button',{name:'Use in position 1',exact:true}).click();
  await expect(page.getByRole('button',{name:'Position 1: Oak Knotty E190. Change placement.'})).toBeVisible();
  await page.getByRole('button',{name:'Remove Library material from Slot 1'}).click();
  await expect(generate).toBeDisabled();
  await page.getByRole('button',{name:'Add material at position 1'}).click();
  const replacement=page.getByLabel('Select or drag Jute to a material slot',{exact:true});
  await replacement.getByRole('button',{name:'Use in position 1',exact:true}).click();
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect(page.getByText('Staff controls',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'New Space',exact:true})).toBeDisabled();
  await page.screenshot({path:'artifacts/tactile-dock-v3/locked-1920.png'});
});
