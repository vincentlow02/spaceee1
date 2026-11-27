import assert from 'node:assert/strict';
import test,{mock} from 'node:test';

const owner='10000000-0000-4000-8000-000000000001';
const space='20000000-0000-4000-8000-000000000002';
const version='30000000-0000-4000-8000-000000000003';
let authorized=false,available=true,validPath=true,queries=0,downloads=0;
const trustedPath=[owner,space,version].join('/');
const ownerDb={
  from(table) {
    assert.equal(table,'space_generations');
    queries++;
    return {select:()=>({eq:(key,value)=>{
      assert.equal(key,'id');
      assert.equal(value,version);
      return {maybeSingle:async()=>({data:available?{space_id:space,storage_path:validPath?trustedPath:'another-owner/path'}:null})};
    }})};
  },
  storage:{from(bucket) {
    assert.equal(bucket,'space-images');
    return {download:async path=>{
      assert.equal(path,trustedPath);
      downloads++;
      return {data:new Blob(['private bytes'],{type:'image/png'})};
    }};
  }},
};
const lib=new URL('../../../../../lib/',import.meta.url);
mock.module(new URL('supabase/exhibitionSession.js',lib).href,{exports:{ownerSession:async()=>({db:{},ownerDb,ownerId:owner})}});
mock.module(new URL('supabase/exhibitionAdmin.js',lib).href,{exports:{requireAdminSession:async()=>{
  if (!authorized) throw new Error('ADMIN_REQUIRED');
}}});
mock.module(new URL('supabase/exhibitionPreviews.js',lib).href,{exports:{findOwnerExhibitionSession:()=>null,readExhibitionPreview:()=>null}});
mock.module(new URL('exhibitionPreviewResponse.js',lib).href,{exports:{exhibitionPreviewResponse:()=>null}});
const {GET}=await import('./route.js');

test('the dashboard image endpoint requires Admin and uses the Owner RLS client for saved images',async t=>{
  const flag='SPACEEE_ADMIN_DASHBOARD_ENABLED',previous=process.env[flag];
  process.env[flag]='1';
  t.after(()=>{if(previous===undefined)delete process.env[flag];else process.env[flag]=previous;});
  const request=(query='version='+version,site='same-origin')=>GET(new Request(
    'https://candidate.example/api/exhibition/dashboard/image?'+query,{headers:{'Sec-Fetch-Site':site}},
  ));
  assert.equal((await request(undefined,'cross-site')).status,403);
  assert.equal((await request('version='+version+'&generation='+version)).status,400);
  assert.equal((await request()).status,401);
  assert.equal(queries,0);
  authorized=true;
  available=false;
  assert.equal((await request()).status,404);
  available=true;
  validPath=false;
  assert.equal((await request()).status,404);
  assert.equal(downloads,0);
  validPath=true;
  const image=await request();
  assert.equal(image.status,200);
  assert.equal(image.headers.get('cache-control'),'private, no-store');
  assert.equal(await image.text(),'private bytes');
  assert.equal(downloads,1);
});
