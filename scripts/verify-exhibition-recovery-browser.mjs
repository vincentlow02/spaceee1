// Run against a local production build started on port 3419.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const origin='http://127.0.0.1:3419';
const recordKey='spaceee-pending-generations-v1';
const id='33333333-3333-4333-8333-333333333333';
const resultPath=`/api/spaces/image?version=${id}`;
const imageFixture=fileURLToPath(new URL('../public/images/space-base.png',import.meta.url));
const browser=await chromium.launch({headless:true,channel:process.env.SPACEEE_BROWSER_CHANNEL});

async function verify(outcome, check) {
  const page=await browser.newPage({reducedMotion:'reduce'});
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  try {
    const requests={status:0,generate:0,qr:0};
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      switch (url.pathname) {
        case '/api/generate-space':
          requests.generate+=1;
          return route.abort();
        case '/api/generation-jobs/abandon':
          assert.equal(route.request().method(),'POST');
          assert.equal(route.request().postDataJSON().generationId,id);
          return route.fulfill({json:{abandoned:true}});
        case '/api/generation-jobs/status':
          requests.status+=1;
          assert.equal(url.searchParams.get('generation_id'),id);
          assert.equal(route.request().method(),'GET');
          if (outcome==='unknown') return route.fulfill({status:404,json:{generationId:id,errorCode:'GENERATION_NOT_FOUND'}});
          return route.fulfill({json:{generationId:id,status:'saved',result:{imageUrl:resultPath,serverPersisted:true}}});
        case '/api/spaces/image':
          return route.fulfill({path:imageFixture,contentType:'image/png'});
        case '/api/spaces/mobile-download':
          requests.qr+=1;
          assert.equal(route.request().postDataJSON().generationId,id);
          return route.fulfill({json:{url:'https://download.example.test/fixture'}});
        default:
          if (url.pathname.startsWith('/api/')) return route.fulfill({json:{spaces:[]}});
          return route.continue();
      }
    });
    await page.addInitScript(({id,recordKey,outcome})=>{
      if (sessionStorage.getItem('spaceee-test-initialized')) return;
      sessionStorage.setItem('spaceee-test-initialized','yes');
      sessionStorage.setItem('spaceee-selected-space-type','living-room');
      localStorage.setItem(recordKey,JSON.stringify([{
        generationId:id,ownerId:id,spaceId:id,version:1,mode:'inline',createdAt:Date.now(),
        ...(outcome==='failed'?{failure:'failed'}:{}),
        snapshot:{spaceType:'living-room',materials:['natural-rubber-01','bamboo-slat-01','wool-felt-01'].map((materialId,i)=>({
          position:i+1,priority:i+1,materialId,
        }))},
      }]));
    },{id,recordKey,outcome});
    await page.goto(origin);
    await check(page,requests);
    assert.equal(requests.generate,0);
    console.log(`PASS browser recovery: ${outcome}`);
  } catch (error) {
    console.error(`Browser recovery failed for ${outcome}`,pageErrors,await page.locator('body').innerText({timeout:2000}));
    throw error;
  } finally {
    await page.close();
  }
}

const readPending=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),recordKey);
const home=page=>page.getByRole('heading',{name:'Spaceee',exact:true}).waitFor({state:'visible',timeout:10000});

try {
  await verify('failed',async page=>{
    await page.getByRole('button',{name:'Try again',exact:false}).click({timeout:10000});
    await home(page);
    assert.deepEqual(await readPending(page),[]);
  });
  await verify('unknown',async(page,requests)=>{
    await page.waitForResponse(res=>res.url().includes('/api/generation-jobs/status?'),{timeout:20000});
    await page.getByRole('button',{name:'Return to Home',exact:true}).click();
    await page.reload();
    await home(page);
    assert.equal(requests.status,1);
    assert.deepEqual(await readPending(page),[]);
  });
  await verify('saved',async(page,requests)=>{
    await page.getByRole('button',{name:'Download on phone'}).click({timeout:20000});
    await page.getByRole('dialog',{name:'Download on phone'}).getByText(/Scan to download/).waitFor({state:'visible'});
    assert.equal(requests.status,1);
    assert.equal(requests.qr,1);
    assert.deepEqual(await readPending(page),[]);
  });
} finally {
  await browser.close();
}
