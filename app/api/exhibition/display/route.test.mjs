import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {INITIAL_EXHIBITION_STATE} from '../../../../features/exhibition/sessionState.js';

let failure=null;
let state=INITIAL_EXHIBITION_STATE;
let saved=null;
let preview=null;
const db={from(table){
  let requestedId;
  const query={select:()=>query,eq:(column,value)=>{
    if (column==='generation_id') requestedId=value;
    return query;
  },gt:()=>query,order:()=>query,limit:()=>query,
    maybeSingle:async()=>({data:table==='exhibition_previews'
      ? (!requestedId || requestedId===preview?.generation_id ? preview : null) : saved,error:null})};
  return query;
}};
mock.module(pathToFileURL(path.resolve('lib/supabase/exhibitionSession.js')).href,{exports:{
  displaySession:async()=>{
    if(failure)throw new Error(failure);
    return {db,session:{state,owner_id:'11111111-1111-4111-8111-111111111111',revision:1},topic:'fixture'};
  },
}});
const {GET}=await import('./route.js');
test('only invalid pairing returns 401; service failures keep the display reconnectable',async()=>{
  failure='PAIRING_REQUIRED';assert.equal((await GET()).status,401);
  failure='SESSION_UNAVAILABLE';assert.equal((await GET()).status,503);
  failure=null;assert.equal((await GET()).status,200);
});
test('paired display only observes an unexpired preview for the current generation',async()=>{
  const id='44444444-4444-4444-8444-444444444444';
  preview={generation_id:id,space_type:'studio',material_ids:['jute','cork','wool-felt-01'],
    provider_url:'private-url',expires_at:new Date(Date.now()+60_000).toISOString()};
  try {
    state={...INITIAL_EXHIBITION_STATE,stage:'generation',spaceType:'studio',materialIds:preview.material_ids,
      generationStatus:'generating',generationId:id};
    saved=null;
    let body=await (await GET()).json();
    assert.equal(body.preview.generationId,id);
    assert.equal(body.preview.generationStatus,'preview_ready');
    assert.equal(body.preview.providerUrl,undefined);
    assert.deepEqual(body.preview.materialIds,preview.material_ids);
    const activeState=state;
    for (const nextState of [INITIAL_EXHIBITION_STATE,
      {stage:'materials',spaceType:'studio',materialIds:[],generationStatus:'idle',generationId:null},
      {...activeState,generationId:'55555555-5555-4555-8555-555555555555'},
    ]) {
      state=nextState;
      body=await (await GET()).json();
      assert.equal(body.preview,null);
      assert.deepEqual(body.state,nextState);
    }
    state=activeState;
    preview.expires_at=new Date(Date.now()-1_000).toISOString();
    assert.equal((await (await GET()).json()).preview,null);
  } finally {preview=null;state=INITIAL_EXHIBITION_STATE;}
});
test('display recovers a saved job and keeps it visible after two minutes',async()=>{
  const generationId='22222222-2222-4222-8222-222222222222';
  state={stage:'generation',spaceType:'studio',materialIds:['jute','cork','wool-felt-01'],generationStatus:'generating',generationId};
  saved={status:'running'};
  assert.equal((await (await GET()).json()).state.stage,'generation');
  const savedAt=Date.now()-1000;
  saved={status:'saved',history_version_id:generationId,updated_at:new Date(savedAt).toISOString()};
  const recovered=await (await GET()).json();
  assert.equal(recovered.state.stage,'result');
  assert.equal(recovered.state.generationId,generationId);
  assert.equal(recovered.resultExpiresAt,null);
  saved.updated_at=new Date(Date.now()-120_001).toISOString();
  assert.equal((await (await GET()).json()).state.stage,'result');
  assert.equal(state.stage,'generation');
});
