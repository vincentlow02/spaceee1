import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const owner='11111111-1111-4111-8111-111111111111';
const id='22222222-2222-4222-8222-222222222222';
const session='33333333-3333-4333-8333-333333333333';
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
let authorized=false;
let preview={generation_id:id,owner_id:owner,session_id:session,space_type:'studio',
  material_ids:['jute','cork','wool-felt-01'],provider_url:'https://dashscope-test.oss-cn-shanghai.aliyuncs.com/result.png',
  expires_at:new Date(Date.now()+60_000).toISOString()};
const db={from(table){
  const filters={};
  const query={select:()=>query,eq:(key,value)=>{filters[key]=value;return query;},gt:()=>query,
    maybeSingle:async()=>({data:table==='exhibition_remote_session' ? {session_id:session,owner_id:owner} :
      Object.entries(filters).every(([key,value])=>preview[key]===value) ? preview : null,error:null})};
  return query;
}};
mock.module(pathToFileURL(path.resolve('lib/supabase/exhibitionSession.js')).href,{exports:{
  ownerSession:async()=>{
    if (!authorized) throw new Error('OWNER_REQUIRED');
    return {ownerId:owner,db};
  },
}});
const {GET}=await import('./route.js');

test('only the owner can read preview bytes for the current session and expiry applies',async()=>{
  const upstream=mock.method(globalThis,'fetch',async()=>new Response(png,{headers:{'Content-Type':'image/png'}}));
  const request=new Request(`http://localhost/api/exhibition/preview?generation=${id}`,{
    headers:{Cookie:'spaceee_exhibition_display=fixture-display-only'},
  });
  try {
    assert.equal((await GET(request)).status,401);
    assert.equal(upstream.mock.callCount(),0);
    authorized=true;
    const result=await GET(request);
    assert.equal(result.status,200);
    assert.deepEqual(new Uint8Array(await result.arrayBuffer()),png);
    preview={...preview,expires_at:new Date(Date.now()-1_000).toISOString()};
    assert.equal((await GET(request)).status,410);
    assert.equal(upstream.mock.callCount(),1);
  } finally {upstream.mock.restore();}
});

test('a lost provider asset or malformed image is handled without exposing upstream details',async()=>{
  authorized=true;
  preview={...preview,expires_at:new Date(Date.now()+60_000).toISOString()};
  const request=new Request(`http://localhost/api/exhibition/preview?generation=${id}`);
  let providerStatus=403;
  const upstream=mock.method(globalThis,'fetch',async()=>new Response('Not an image',{
    status:providerStatus,headers:{'Content-Type':'image/png','Location':'https://untrusted.example'},
  }));
  try {
    assert.equal((await GET(request)).status,410);
    providerStatus=200;
    const invalid=await GET(request);
    assert.equal(invalid.status,502);
    assert.equal(invalid.headers.get('Location'),null);
    assert.equal(await invalid.text(),'');
    assert.equal(upstream.mock.calls[0].arguments[1].redirect,'error');
  } finally {upstream.mock.restore();}
});
