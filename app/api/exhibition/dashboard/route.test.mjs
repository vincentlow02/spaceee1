import assert from 'node:assert/strict';
import test,{mock} from 'node:test';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const local=file=>pathToFileURL(path.resolve(file)).href;
let ownerError='SESSION_UNAVAILABLE',adminError=null,reads=0;
const ownerDb={};
mock.module(local('lib/supabase/exhibitionSession.js'),{exports:{ownerSession:async()=>{
  if(ownerError)throw new Error(ownerError);
  return {db:{},ownerDb,ownerId:'verified-owner'};
}}});
mock.module(local('lib/supabase/exhibitionAdmin.js'),{exports:{requireAdminSession:async()=>{
  if(adminError)throw new Error(adminError);
  return '2099-01-01T00:00:00Z';
}}});
mock.module(local('lib/supabase/exhibitionDashboard.js'),{exports:{readExhibitionDashboard:async(context)=>{
  reads+=1;
  assert.equal(context.ownerId,'verified-owner');
  assert.equal(context.ownerDb,ownerDb);
  return {coverage:{runtime:true,events:false},history:[]};
}}});
mock.module(local('lib/supabase/exhibitionGuardian.js'),{exports:{guardianDeploymentEnabled:()=>true}});
const {GET}=await import('./route.js');
const read=(site='same-origin')=>GET(new Request('https://spaceee.example/api/exhibition/dashboard',{
  headers:{'Sec-Fetch-Site':site},
}));

test('dashboard fails closed if disabled, anonymous, not owner or admin-expired',async t=>{
  t.mock.method(console,'error',()=>{});
  const previous=process.env.NODE_ENV;
  t.after(()=>{if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;delete process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED;delete process.env.SPACEEE_ADMIN_PASSWORD_HASH;});
  process.env.NODE_ENV='production';
  delete process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED;
  assert.equal((await read()).status,404);
  process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED='1';
  assert.equal((await read()).status,401);
  ownerError='OWNER_REQUIRED';
  assert.equal((await read()).status,403);
  ownerError=null;
  delete process.env.SPACEEE_ADMIN_PASSWORD_HASH;
  assert.equal((await (await read()).json()).code,'ADMIN_NOT_CONFIGURED');
  process.env.SPACEEE_ADMIN_PASSWORD_HASH='test-only';
  adminError='ADMIN_REQUIRED';
  assert.equal((await (await read()).json()).code,'ADMIN_REQUIRED');
  adminError=null;
  for (const site of ['cross-site','same-site']) assert.equal((await read(site)).status,403);
  assert.equal(reads,0);
  const response=await read();
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.equal((await response.json()).dashboard.controls,false);
  assert.equal(reads,1);
});
