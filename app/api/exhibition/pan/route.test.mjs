import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const owner='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
let allowed=true, row, sent=[], broadcastAvailable=true;
let controllerAuthorized=false;
const db={from(){const filters=[];const q={select(){return q;},eq(key,value){filters.push([key,value]);return q;},
  async maybeSingle(){return {data:row && filters.every(([key,value])=>row[key]===value) ? row : null,error:null};}};return q;},
  async rpc(){return {data:controllerAuthorized,error:null};},
  channel(topic,options){return {async httpSend(event,payload){sent.push({topic,event,payload,options});return {success:broadcastAvailable};}};}};
mock.module('next/headers.js',{exports:{cookies:async()=>({get:()=>({value:'a'.repeat(43)})})}});
mock.module(pathToFileURL(path.resolve('lib/supabase/exhibitionSession.js')).href,{
  exports:{ownerSession:async()=>{if(!allowed)throw new Error('OWNER_REQUIRED');return {ownerId:owner,db};}},
});
const {POST}=await import('./route.js');
const body={sessionId,stage:'materials',spaceType:'tea-room',generationId:null,sequence:10,x:.25,y:-.5};
const request=(input=body,origin='http://localhost')=>new Request('http://localhost/api/exhibition/pan',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(input),
});
test('only the owner can send bounded positions to the paired current room',async()=>{
  row={id:true,owner_id:owner,session_id:sessionId,display_hash:'test-hash',display_expires_at:new Date(Date.now()+60000).toISOString(),
    state:{stage:'materials',spaceType:'tea-room',materialIds:[],generationStatus:'idle',generationId:null}};
  sent=[];allowed=false;assert.equal((await POST(request())).status,401);allowed=true;
  assert.equal((await POST(request(body,'https://other.example'))).status,403);
  assert.equal((await POST(request({...body,x:2}))).status,400);
  assert.equal((await POST(request({...body,spaceType:'studio'}))).status,409);
  assert.equal((await POST(request())).status,200);
  assert.deepEqual(sent,[{topic:'spaceee-display-test-hash',event:'pan',payload:{stage:'materials',spaceType:'tea-room',generationId:null,sequence:10,x:.25,y:-.5,zoom:1},options:{config:{private:false}}}]);
  row.display_expires_at=null;assert.equal((await POST(request())).status,409);
  row.display_expires_at=new Date(0).toISOString();assert.equal((await POST(request())).status,409);
});

test('Guardian fallback requires its controller and publishes only on the private pair topic',async t=>{
  const previous=process.env.SPACEEE_EXHIBITION_GUARDIAN;
  t.after(()=>{
    if (previous===undefined) delete process.env.SPACEEE_EXHIBITION_GUARDIAN;
    else process.env.SPACEEE_EXHIBITION_GUARDIAN=previous;
    controllerAuthorized=false;
  });
  process.env.SPACEEE_EXHIBITION_GUARDIAN='1';
  const hash='8'.repeat(64);
  row={id:true,owner_id:owner,session_id:sessionId,display_hash:hash,display_expires_at:new Date(Date.now()+60_000).toISOString(),
    state:{stage:'materials',spaceType:'tea-room',materialIds:[],generationStatus:'idle',generationId:null}};
  const count=sent.length;
  assert.equal((await POST(request())).status,401);
  assert.equal(sent.length,count);
  controllerAuthorized=true;
  assert.equal((await POST(request())).status,200);
  assert.equal(sent.at(-1).topic,'spaceee-display-guardian-v2-'+hash);
  assert.equal(sent.at(-1).options.config.private,true);
});

test('a generated result can be panned only during exploration',async()=>{
  const generationId='33333333-3333-4333-8333-333333333333';
  row.display_expires_at=new Date(Date.now()+60_000).toISOString();
  row.state={stage:'result',spaceType:'tea-room',materialIds:['jute','cork','wool-felt-01'],
    generationStatus:'preview_ready',generationId};
  const pan={...body,stage:'result',generationId};
  assert.equal((await POST(request(pan))).status,409);
  row.state.exploring=true;
  assert.equal((await POST(request(pan))).status,200);
  assert.equal(sent.at(-1).payload.generationId,generationId);
});

test('an earlier view cannot pan a re-entered room, and relay failure is observable',async()=>{
  const panScope='44444444-4444-4444-8444-444444444444';
  row.state={stage:'materials',spaceType:'tea-room',materialIds:[],generationStatus:'idle',generationId:null,panScope};
  const count=sent.length;
  assert.equal((await POST(request(body))).status,409);
  assert.equal((await POST(request({...body,panScope,zoom:1.21}))).status,400);
  assert.equal(sent.length,count);
  broadcastAvailable=false;
  try {
    const response=await POST(request({...body,panScope,zoom:1.12}));
    assert.equal(response.status,503);
    assert.equal(sent.at(-1).payload.panScope,panScope);
    assert.equal(sent.at(-1).payload.zoom,1.12);
  } finally {broadcastAvailable=true;}
});
