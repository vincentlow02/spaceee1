import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';

const now=Date.parse('2026-11-24T15:15:00Z');
const record={id:'experience-from-backend',source:'experience',status:'completed',stage:'result',spaceId:'studio',
  generationId:'saved-generation',materials:['jute','cork','wool-felt-01'],startedAt:now-180000,endedAt:now-30000,
  timeline:[{id:1,type:'materials_changed',kind:'Material selection updated',stage:'materials',at:now-120000,
    slotChanges:[{position:1,from:null,to:'jute'}],materials:['jute']}],qr:false,saved:false,};
const attempt={id:'attempt-from-backend',source:'ledger',provider:'qwen',model:'qwen-image-2.1-turbo',
  experienceId:record.id,generationId:record.generationId,status:'unknown',startedAt:now-110000,
  estimated:null,confirmed:null,reserved:0.025,costStatus:'unknown'};
const snapshot={real:true,now,history:[{...record,attempt}],live:null,devices:[],
  events:[{id:'system-event',at:now,source:'Guardian',type:'Control',message:'runtime_mode_changed',detail:'running'}],
  attempts:[attempt],mode:'running',session:null,controls:true,
  limits:{daily:1,total:3},runtime:{startsAt:now-3600000,endsAt:now+3600000},
  coverage:{experience:true,events:true,ledger:true,runtime:true}};
const routeURL='**/api/exhibition/dashboard';
const response=(route,dashboard)=>route.fulfill({json:{dashboard,expiresAt:'2099-01-01T00:00:00Z'}});
const go=(page,name)=>page.getByRole('navigation',{name:'Dashboard pages'}).getByRole('link',{name,exact:true}).click();

test.skip(process.env.SPACEEE_E2E_PRODUCTION==='1' && process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED!=='1',
  'The isolated e2e server must enable the production admin routes.');
test.beforeEach(async ({page})=>{await page.route('https://unpkg.com/react-grab@**',route=>route.abort());});

test('normal dashboard reads backend data, refreshes and clears private data when auth expires',async({page})=>{
  let current=snapshot;
  await page.route(routeURL,route=>current?response(route,current):route.fulfill({
    status:401,json:{code:'ADMIN_REQUIRED',error:'Unlock administrator access to view live data.'},
  }));
  await page.goto('/admin-dashboard#experience-history');
  await expect(page.getByText('Mock data',{exact:true})).toHaveCount(0);
  await expect(page.getByText('1 matching records',{exact:false})).toBeVisible();
  current={...snapshot,history:[...snapshot.history,{...record,id:'experience-after-refresh',stage:'materials',status:'exited',attempt:null}]};
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.getByText('2 matching records',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'View experience-from-backend',exact:true}).click();
  await expect(page.getByRole('dialog').getByText('saved-generation',{exact:true}).first()).toBeVisible();
  await page.keyboard.press('Escape');
  current=null;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Administrator access',exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Experience records'})).toHaveCount(0);
});

test('filtered report and real-path CSV agree without pricing an unknown request',async({page})=>{
  await page.route(routeURL,route=>response(route,snapshot));
  await page.goto('/admin-dashboard#analytics');
  await page.getByLabel('Report period').selectOption('2026-11-25');
  await expect(page.getByText('1 interaction events',{exact:false})).toBeVisible();
  for (const [button,file,expected] of [
    ['Experiences','sessions.csv','"experience-from-backend","experience","saved-generation"'],
    ['Interactions','interaction_events.csv','"experience-from-backend","materials_changed"'],
    ['API usage','api_usage.csv','"attempt-from-backend","experience-from-backend","saved-generation"'],
    ['System events','system_events.csv','"Guardian","Control","runtime_mode_changed","running"'],
  ]) {
    const downloading=page.waitForEvent('download');
    await page.getByRole('button',{name:button,exact:true}).click();
    const download=await downloading;
    expect(download.suggestedFilename()).toBe(file);
    const csv=await readFile(await download.path(),'utf8');
    expect(csv).toContain(expected);
    expect(csv.trim().split('\r\n')).toHaveLength(2);
    if(file==='api_usage.csv') expect(csv).toContain('"","","0.025","unknown","ledger"');
  }
  await go(page,'API Usage');
  await expect(page.getByText('1 recorded requests have unknown costs.',{exact:false})).toBeVisible();
  await page.getByRole('link',{name:'View limits',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Budget configuration',exact:true})).toBeVisible();
  await expect(page.getByText('Budget edits and terminal provider review require database operator access.',{exact:false})).toBeVisible();
});

test('limited reports hide partial balances and exports while emergency stop remains available',async({page})=>{
  let current={...snapshot,limitedSources:['attempts','events']};
  await page.route(routeURL,route=>response(route,current));
  await page.route('**/api/exhibition/admin',route=>{
    expect(route.request().postDataJSON()).toEqual({action:'stopped'});
    current={...current,mode:'stopped'};
    return route.fulfill({json:{ok:true}});
  });
  await page.goto('/admin-dashboard#api-usage');
  await expect(page.getByText('Some data sources reached the dashboard read limit',{exact:false})).toBeVisible();
  await expect(page.getByText('Remaining balance unavailable',{exact:false})).toHaveCount(2);
  await expect(page.getByRole('progressbar',{name:'Daily limit reserved budget'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Export CSV'})).toBeDisabled();
  await go(page,'Analytics');
  for (const name of ['Experiences','Interactions','API usage','System events']) {
    await expect(page.getByRole('button',{name,exact:true})).toBeDisabled();
  }
  await go(page,'Settings & Emergency Control');
  await page.getByRole('button',{name:'Emergency stop',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Confirm operation'}).click();
  await expect(page.getByText('Stopped',{exact:true})).toBeVisible();
});

test('real controls require confirmation and show server failure without inventing state',async({page})=>{
  let requests=0;
  await page.route(routeURL,route=>response(route,snapshot));
  await page.route('**/api/exhibition/admin',route=>{
    requests+=1;
    expect(route.request().method()).toBe('PATCH');
    expect(route.request().postDataJSON()).toEqual({action:'stopped'});
    return route.fulfill({status:503,json:{error:'Runtime unavailable.'}});
  });
  await page.goto('/admin-dashboard#settings');
  await page.getByRole('button',{name:'Emergency stop',exact:true}).click();
  expect(requests).toBe(0);
  await page.getByRole('alertdialog').getByRole('button',{name:'Confirm operation'}).click();
  await expect(page.getByRole('alert').filter({hasText:'Runtime unavailable.'})).toBeVisible();
  await expect(page.getByText('Running',{exact:true})).toBeVisible();
  expect(requests).toBe(1);
});

test('the mobile dashboard keeps emergency controls available after a report source fails',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route(routeURL,route=>response(route,{...snapshot,unavailableSources:['versions']}));
  await page.goto('/admin-dashboard#experience-history');
  await expect(page.getByText('Some data sources are temporarily unavailable (saved images)',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Export CSV'})).toBeDisabled();
  await page.evaluate(()=>{window.location.hash='settings';});
  await expect(page.getByRole('button',{name:'Emergency stop',exact:true})).toBeEnabled();
});

test('reset confirmation targets the visitor and revision shown when it opened',async({page})=>{
  const active={...record,status:'active',stage:'materials',endedAt:null};
  const initial={...snapshot,live:active,session:{id:'device-session',experienceId:active.id,revision:7}};
  let current=initial;
  let submitted=null;
  await page.route(routeURL,route=>response(route,current));
  await page.route('**/api/exhibition/admin',route=>{
    submitted=route.request().postDataJSON();
    return route.fulfill({status:409,json:{error:'The experience changed. Refresh before trying again.'}});
  });
  await page.goto('/admin-dashboard#settings');
  await page.getByRole('button',{name:'Reset current experience',exact:true}).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  current={...initial,live:{...active,id:'another-experience'},session:{...initial.session,experienceId:'another-experience',revision:8}};
  await page.getByRole('alertdialog').getByRole('button',{name:'Confirm operation'}).click();
  expect(submitted).toEqual({action:'reset_experience',sessionId:'device-session',experienceId:active.id,revision:7});
  await expect(page.getByRole('alert').filter({hasText:'The experience changed.'})).toBeVisible();
});

test('a stale resume confirmation leaves the new emergency stop in place',async({page})=>{
  const version='2026-11-25T08:10:20.123456+00:00';
  let current={...snapshot,mode:'paused',runtime:{...snapshot.runtime,version}};
  await page.route(routeURL,route=>response(route,current));
  await page.route('**/api/exhibition/admin',route=>{
    expect(route.request().postDataJSON()).toEqual({action:'running',runtimeVersion:version});
    return route.fulfill({status:409,json:{error:'The exhibition state changed. Refresh before trying again.'}});
  });
  await page.goto('/admin-dashboard#settings');
  await page.getByRole('button',{name:'Resume exhibition',exact:true}).click();
  current={...current,mode:'stopped',runtime:{...current.runtime,version:'2026-11-25T08:10:20.654321+00:00'}};
  await page.getByRole('alertdialog').getByRole('button',{name:'Confirm operation'}).click();
  await expect(page.getByRole('alert').filter({hasText:'The exhibition state changed.'})).toBeVisible();
  await expect(page.getByText('Stopped',{exact:true})).toBeVisible();
});
