// UI fixtures only. This does not validate Supabase RLS, real Auth or Qwen.
import { createRequire } from 'node:module';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import nextEnv from '@next/env';
import { MATERIALS } from '../lib/materials/materials.js';
nextEnv.loadEnvConfig(process.cwd());
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SPACEEE_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.SPACEEE_BROWSER_PATH?{executablePath:process.env.SPACEEE_BROWSER_PATH}:{})});
const base='http://localhost:3100';
const output='artifacts/cloud-history';
await mkdir(output,{recursive:true});
const results=[];
const image=await readFile('public/images/space-base.png');
const materials=Object.values(MATERIALS).filter(m=>m.dataStatus!=='technical-test').slice(0,3).map((m,i)=>({materialId:m.id,name:m.name,position:i+1,priority:i+1,confidence:null}));
const spaceId='11111111-1111-4111-8111-111111111111';
const versionId='22222222-2222-4222-8222-222222222222';
const ownerId='33333333-3333-4333-8333-333333333333';
const snapshot={sessionId:'fixture',createdAt:new Date().toISOString(),materials,status:'captured'};
const failures=[];

async function screenshot(page,name) {
  await page.screenshot({path:`${output}/${name}.png`,fullPage:true});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
  results.push({name,horizontalOverflow:overflow});
  assert.equal(overflow,false,`${name}: horizontal overflow`);
}

try {
  // Unmocked frontend: actual configured auth fails safely without preventing material browsing.
  const real=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await real.newPage();
  page.on('pageerror',e=>failures.push(e.message));
  await page.goto(base,{waitUntil:'networkidle'});
  await screenshot(page,'actual-home-desktop');
  await page.getByRole('button',{name:'Explore Spaces',exact:true}).click();
  await page.getByText('Explore Spaces is temporarily unavailable.').waitFor();
  await screenshot(page,'actual-explore-error');
  await real.close();

  for(const width of [375,390,430,1440]) {
    const context=await browser.newContext({viewport:{width,height:width===1440?900:844}});
    const ref=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0];
    const session={access_token:'fixture-token',refresh_token:'fixture-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ownerId,aud:'authenticated',role:'authenticated',is_anonymous:true}};
    await context.addCookies([{name:`sb-${ref}-auth-token`,value:'base64-'+Buffer.from(JSON.stringify(session)).toString('base64url'),url:base}]);
    await context.route('**/*.supabase.co/**',route=>route.abort());
    let title='Soft living room';
    let published=false;
    let deleted=false;
    await context.route('**/api/spaces**',async route=>{
      const url=new URL(route.request().url());
      if(url.pathname.endsWith('/image'))return route.fulfill({status:200,contentType:'image/png',body:image});
      const method=route.request().method();
      if(method==='PATCH') {
        const body=route.request().postDataJSON();
        if('publish'in body)published=body.publish;
        else title=body.title;
        return route.fulfill({json:{saved:true}});
      }
      if(method==='DELETE'){deleted=true;return route.fulfill({json:{deleted:true}});}
      const space={id:spaceId,owner_id:ownerId,title,description:'A calm living room.',created_at:new Date().toISOString(),updated_at:new Date().toISOString(),selected_materials:materials,space_generations:[{id:versionId,generation_index:1}],shared_spaces:published?[{generation_id:versionId}]:[]};
      if(url.searchParams.get('scope')==='public')return route.fulfill({json:{spaces:published?[{space_id:spaceId,generation_id:versionId,title,description:space.description,selected_materials:materials,published_at:space.created_at}]:[]}});
      if(url.searchParams.has('id'))return route.fulfill({json:{space,generations:[{id:versionId,space_id:spaceId,generation_index:1,snapshot,refinement_instruction:'',created_at:space.created_at}]}});
      return route.fulfill({json:{spaces:deleted?[]:[space]}});
    });
    const page=await context.newPage();
    page.on('pageerror',e=>failures.push(e.message));
    await page.goto(base,{waitUntil:'networkidle'});
    async function navigate(name) {
      if(width<701)await page.getByRole('button',{name:'Open sidebar',exact:true}).click();
      await page.getByRole('button',{name,exact:true}).filter({visible:true}).click();
    }
    await screenshot(page,`fixture-home-${width}`);
    await navigate('View all');
    await page.getByRole('heading',{name:'Soft living room'}).waitFor();
    await screenshot(page,`fixture-history-${width}`);
    const main=page.getByRole('main');
    await main.getByRole('button',{name:'Options for Soft living room'}).click();
    await page.getByRole('menuitem',{name:'Rename',exact:true}).click();
    await page.getByLabel('Space title').fill('Quiet corner');
    await screenshot(page,`fixture-rename-${width}`);
    await page.getByRole('button',{name:'Save name'}).click();
    await page.getByRole('heading',{name:'Quiet corner'}).waitFor();
    await main.getByRole('button',{name:'Options for Quiet corner'}).click();
    await page.getByRole('menuitem',{name:'Share to Explore'}).click();
    await page.getByText('Space shared to Explore.').waitFor();
    await navigate('Explore Spaces');
    await page.getByRole('heading',{name:'Quiet corner'}).click();
    await page.getByRole('dialog').waitFor();
    await screenshot(page,`fixture-public-detail-${width}`);
    await page.getByRole('button',{name:'Use these materials'}).click();
    await page.getByRole('button',{name:'Generate My Space'}).waitFor();
    const count=await page.getByRole('button',{name:/Position \d:/}).count();
    assert.equal(count,3);
    page.on('dialog',dialog=>dialog.accept());
    await navigate('View all');
    await page.getByRole('heading',{name:'Quiet corner'}).click();
    await page.getByText('Full view',{exact:true}).first().waitFor();
    await screenshot(page,`fixture-restored-${width}`);
    await navigate('View all');
    await main.getByRole('button',{name:'Options for Quiet corner'}).click();
    await page.getByRole('menuitem',{name:'Unpublish',exact:true}).click();
    await page.getByText('Space unpublished.').waitFor();
    assert.equal(published,false);
    await main.getByRole('button',{name:'Options for Quiet corner'}).click();
    await page.getByRole('menuitem',{name:'Delete',exact:true}).click();
    await screenshot(page,`fixture-delete-${width}`);
    await page.getByRole('button',{name:'Delete space',exact:true}).click();
    await page.getByText('Create your first space to start your collection.').waitFor();
    await screenshot(page,`fixture-empty-${width}`);
    assert.equal(deleted,true);
    await context.close();
  }
  assert.deepEqual(failures,[]);
} finally {
  await writeFile(`${output}/results.json`,JSON.stringify({type:'UI fixtures; not backend integration',results,pageErrors:failures},null,2));
  await browser.close();
}
console.log(`Verified ${results.length} screenshots, no horizontal overflow or uncaught page errors.`);
