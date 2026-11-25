import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const owner='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
const generationId='33333333-3333-4333-8333-333333333333';
const spaceId='44444444-4444-4444-8444-444444444444';
const storagePath=`${owner}/${spaceId}/${generationId}`;
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
const jpeg=Uint8Array.from([255,216,255,224,0,16,74,70,73,70,0,1]);
let authorized=true;
let currentSessionId=sessionId;
let expiry=Date.now()+60000;
const preview={generation_id:generationId,owner_id:owner,session_id:sessionId,space_type:'studio',
  material_ids:['jute','cork','wool-felt-01'],provider_url:'https://dashscope-test.oss-cn-shanghai.aliyuncs.com/result.png'};
const stored={id:generationId,space_id:spaceId,spaces:{owner_id:owner},storage_path:storagePath,
  snapshot:{spaceType:'bedroom',materials:[{materialId:'cork',position:2},{materialId:'jute',position:1},{materialId:'wool-felt-01',position:3}]} };
let savedRow=stored;
const downloads=[];
const db={
  from(table) {
    const filters={};
    const query={select:()=>query,eq:(key,value)=>{filters[key]=value;return query;},gt:()=>query,async maybeSingle(){
      let data;
      if (table==='exhibition_remote_session' && filters.owner_id===owner) data={owner_id:owner,session_id:currentSessionId};
      if (table==='exhibition_previews' && filters.owner_id===owner && filters.generation_id===generationId && filters.session_id===sessionId) data={...preview,expires_at:new Date(expiry).toISOString()};
      if (table==='space_generations' && filters.id===generationId && filters['spaces.owner_id']===owner) data=savedRow;
      return {data,error:null};
    }};
    return query;
  },
  storage:{from(bucket){return {async download(path){downloads.push([bucket,path]);return {data:new Blob([jpeg],{type:'image/jpeg'})};}};}},
};
const moduleUrl=relative=>pathToFileURL(path.resolve(relative)).href;
mock.module(moduleUrl('lib/supabase/exhibitionSession.js'),{exports:{ownerSession:async()=>{
  if(!authorized) throw new Error('OWNER_REQUIRED');
  return {ownerId:owner,db};
}}});
mock.module(moduleUrl('lib/supabase/generationJobs.js'),{exports:{createSupabaseServiceClient:()=>db}});
const {POST,GET}=await import('./route.js');
function issue(body,origin='https://spaceee.example') {
  return POST(new Request('https://spaceee.example/api/exhibition/mobile-download',{
    method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({generationId,...body}),
  }));
}
function imageRequest(souvenir,{inline=true}={}) {
  const url=new URL('/api/exhibition/mobile-download',souvenir);
  url.searchParams.set('token',new URL(souvenir).searchParams.get('token'));
  if (inline) url.searchParams.set('view','inline');
  return new Request(url);
}
function setFixtureSecret(t) {
  const old=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY='fixture-secret-only-for-testing-123456789';
  t.after(()=>{if (old===undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=old;});
}

test('only the owner can issue a temporary souvenir; a visitor can view the original with metadata',async(t)=>{
  setFixtureSecret(t);
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>new Response(png,{headers:{'Content-Type':'image/png'}}));
  try {
    authorized=false;
    assert.notEqual((await issue()).status,200);
    assert.equal(fetchMock.mock.callCount(),0);
    authorized=true;
    assert.equal((await issue({},'https://elsewhere.example')).status,403);
    const created=await issue();
    assert.equal(created.status,200);
    const {url}=await created.json();
    assert.equal(new URL(url).pathname,'/souvenir');
    const image=await GET(imageRequest(url));
    assert.equal(image.status,200);
    assert.equal(image.headers.get('Content-Disposition'),'inline; filename="spaceee-space.png"');
    assert.equal(image.headers.get('Cache-Control'),'private, no-store');
    assert.equal(image.headers.get('X-Spaceee-Space-Type'),'studio');
    assert.equal(image.headers.get('X-Spaceee-Material-Ids'),'jute,cork,wool-felt-01');
    assert.deepEqual(new Uint8Array(await image.arrayBuffer()),png);
    const previousGuardian=process.env.SPACEEE_EXHIBITION_GUARDIAN;
    t.after(()=>{
      if (previousGuardian===undefined) delete process.env.SPACEEE_EXHIBITION_GUARDIAN;
      else process.env.SPACEEE_EXHIBITION_GUARDIAN=previousGuardian;
    });
    process.env.SPACEEE_EXHIBITION_GUARDIAN='1';
    // A previously issued URL is still for the exact signed work, even when
    // the guarded controller is on another visitor's screen.
    const oldLink=await GET(imageRequest(url,{inline:false}));
    assert.match(oldLink.headers.get('Content-Disposition'),/^attachment/);
    await oldLink.arrayBuffer();
    assert.equal((await GET(imageRequest(url+'x'))).status,410);
    expiry=Date.now()-1000;
    assert.equal((await GET(imageRequest(url))).status,410);
    assert.equal(fetchMock.mock.callCount(),2);
  } finally {
    authorized=true;
    expiry=Date.now()+60000;
  }
});

test('a saved souvenir preserves private JPEG bytes and rejects foreign rows, paths and sessions',async(t)=>{
  setFixtureSecret(t);
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>{throw new Error('Saved result must use Storage');});
  try {
    savedRow={...stored,spaces:{owner_id:spaceId}};
    assert.equal((await issue({saved:true})).status,410);
    savedRow={...stored,storage_path:'foreign/image'};
    assert.equal((await issue({saved:true})).status,410);
    assert.equal(downloads.length,0);
    savedRow=stored;
    const created=await issue({saved:true});
    assert.equal(created.status,200);
    const {url,expiresIn}=await created.json();
    assert.equal(new URL(url).pathname,'/souvenir');
    assert.ok(expiresIn>0 && expiresIn<=300);
    const request=imageRequest(url);
    const image=await GET(request);
    assert.equal(image.status,200);
    assert.equal(image.headers.get('Content-Type'),'image/jpeg');
    assert.equal(image.headers.get('Content-Disposition'),'inline; filename="spaceee-space.jpg"');
    assert.equal(image.headers.get('X-Spaceee-Space-Type'),'bedroom');
    assert.equal(image.headers.get('X-Spaceee-Material-Ids'),'jute,cork,wool-felt-01');
    assert.deepEqual(new Uint8Array(await image.arrayBuffer()),jpeg);
    savedRow=null;
    assert.equal((await GET(request)).status,410);
    savedRow=stored;
    currentSessionId=spaceId;
    assert.equal((await GET(request)).status,410);
    assert.deepEqual(downloads,[['space-images',storagePath]]);
    assert.equal(fetchMock.mock.callCount(),0);
  } finally {
    savedRow=stored;
    currentSessionId=sessionId;
  }
});

test('a proxied QR uses the verified HTTPS origin and preserves the saved result authorization',async(t)=>{
  setFixtureSecret(t);
  const previous=process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN;
  t.after(()=>{
    if (previous===undefined) delete process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN;
    else process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN=previous;
  });
  process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN='https://spaceee.example';
  const makeRequest=(origin,host)=>new Request('http://127.0.0.1:3000/api/exhibition/mobile-download',{
    method:'POST',headers:{origin,host,'Content-Type':'application/json'},body:JSON.stringify({generationId,saved:true}),
  });
  assert.equal((await POST(makeRequest('https://other.example','spaceee.example'))).status,403);
  assert.equal((await POST(makeRequest('https://spaceee.example','other.example'))).status,403);
  const created=await POST(makeRequest('https://spaceee.example','spaceee.example'));
  assert.equal(created.status,200);
  const {url}=await created.json();
  assert.equal(new URL(url).origin,'https://spaceee.example');
  assert.equal(new URL(url).pathname,'/souvenir');
  const image=await GET(imageRequest(url));
  assert.equal(image.status,200);
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()),jpeg);
});
