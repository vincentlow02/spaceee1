import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {INITIAL_EXHIBITION_STATE} from '../../../../features/exhibition/sessionState.js';

const moduleUrl=relative=>pathToFileURL(path.resolve(relative)).href;
const owner='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
let allowed=true, adminAllowed=true, failure=null, row, job=null;
let preview=null;
const db={
  from(table) {
    const filters=[];
    let update,columns;
    const query={
      select(value){columns=value;return query;},
      eq(key,value){filters.push([key,value]);return query;},
      gt(){return query;},
      async insert(value){if(row)return {error:{code:'23505'}};row={...value};return {error:null};},
      update(value){update=value;return query;},
      async maybeSingle(){
        if(table==='generation_jobs') return {data:job,error:null};
        if(table==='exhibition_previews') return {data:preview && filters.every(([key,value])=>preview[key]===value) ? preview : null,error:null};
        if (!row || filters.some(([key,value])=>row[key]!==value)) return {data:null,error:null};
        if(update) Object.assign(row,update);
        return {data:columns ? Object.fromEntries(columns.split(',').map(key=>[key,row[key]])) : {...row},error:null};
      },
    };
    return query;
  },
  channel(){return {httpSend:async()=>{}};},
};
mock.module(moduleUrl('lib/supabase/exhibitionSession.js'),{
  exports:{ownerSession:async()=>{if(failure)throw new Error(failure);if(!allowed)throw new Error('OWNER_REQUIRED');return {ownerId:owner,db};}},
});
mock.module(moduleUrl('lib/supabase/exhibitionAdmin.js'),{exports:{requireAdminSession:async()=>{if(!adminAllowed)throw new Error('ADMIN_REQUIRED');}}});
const {GET,POST,PUT}=await import('./route.js');
const request=(method,body,origin='http://localhost')=>new Request('http://localhost/api/exhibition/session',{
  method,headers:{origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),
});

test('a controller cannot claim a mismatched preview or register a preview as saved',async()=>{
  const previewState={stage:'result',spaceType:'studio',materialIds:['jute','cork','wool-felt-01'],
    generationStatus:'preview_ready',generationId:sessionId};
  row={id:true,owner_id:owner,session_id:sessionId,revision:1,state:INITIAL_EXHIBITION_STATE};
  job=null;
  preview={generation_id:sessionId,owner_id:owner,session_id:sessionId,space_type:'studio',material_ids:previewState.materialIds,
    expires_at:new Date(Date.now()+60_000).toISOString()};
  try {
    assert.equal((await PUT(request('PUT',{sessionId,revision:1,state:{...previewState,spaceType:'bedroom'}}))).status,409);
    assert.equal((await PUT(request('PUT',{sessionId,revision:1,state:{...previewState,generationStatus:'success'}}))).status,409);
    assert.equal((await PUT(request('PUT',{sessionId,revision:1,state:previewState}))).status,200);
    assert.equal(row.state.generationStatus,'preview_ready');
    const restored=await (await GET()).json();
    assert.equal(restored.session.preview.generationId,sessionId);
    assert.equal(restored.session.preview.providerUrl,undefined);
  } finally {preview=null;}
});

test('session creation and owner-scoped state updates enforce revision and origin',async()=>{
  allowed=false;row=null;
  assert.equal((await GET()).status,401);
  assert.equal((await POST(request('POST',null,'https://attacker.example'))).status,403);
  allowed=true;adminAllowed=false;
  assert.equal((await POST(request('POST'))).status,401);
  adminAllowed=true;
  const created=await POST(request('POST'));
  assert.equal(created.status,200);
  const session=await created.json();
  assert.equal(session.pairingCode.length,43);
  assert.notEqual(row.pairing_hash,session.pairingCode);
  const state={...INITIAL_EXHIBITION_STATE,stage:'materials',spaceType:'studio',materialIds:['jute']};
  assert.equal((await PUT(request('PUT',{sessionId:session.sessionId,revision:0,state}))).status,200);
  assert.equal((await PUT(request('PUT',{sessionId:session.sessionId,revision:0,state}))).status,409);
  assert.equal((await PUT(request('PUT',{sessionId:session.sessionId,revision:1,state:{...state,materialIds:['jute','jute']}}))).status,400);
});

test('missing server configuration is not mistaken for an unauthenticated owner',async()=>{
  allowed=true;failure='EXHIBITION_NOT_CONFIGURED';
  assert.equal((await GET()).status,503);
  assert.equal((await POST(request('POST'))).status,503);
  failure='OWNER_REQUIRED';
  assert.equal((await GET()).status,401);
  assert.equal((await POST(request('POST'))).status,401);
  failure=null;
});

test('saved result must be owned and confirmed, and pairing can be renewed during generation',async()=>{
  allowed=true;row={id:true,owner_id:owner,session_id:sessionId,revision:1,
    state:{stage:'generation',spaceType:'studio',materialIds:['jute','cork','wool-felt-01'],
      generationStatus:'generating',generationId:sessionId},display_hash:null};
  const state={...row.state,stage:'result',generationStatus:'success'};
  job=null;
  assert.equal((await PUT(request('PUT',{sessionId,revision:1,state}))).status,409);
  row.display_hash='previous-display';
  const renewed=await POST(request('POST'));
  assert.equal(renewed.status,200);
  const pairing=await renewed.json();
  assert.equal(pairing.sessionId,sessionId);
  assert.equal(pairing.revision,2);
  assert.equal(pairing.state.generationId,sessionId);
  assert.equal(pairing.state.generationStatus,'generating');
  assert.equal(row.display_hash,null);
  assert.equal((await PUT(request('PUT',{sessionId,revision:1,state}))).status,409);
  job={status:'saved',owner_id:owner,history_version_id:sessionId};
  assert.equal((await PUT(request('PUT',{sessionId,revision:2,state}))).status,200);
  assert.equal(row.state.stage,'result');
});
