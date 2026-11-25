import assert from 'node:assert/strict';
import test,{mock} from 'node:test';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
let authorized=false;
const calls=[];
const file=name=>pathToFileURL(path.resolve(name)).href;
const db={rpc:async(name,args)=>{calls.push({name,args});return {error:null};}};
mock.module(file('lib/supabase/exhibitionSession.js'),{exports:{
  ownerSession:async()=>{throw new Error('OWNER_REQUIRED');},
  displaySession:async()=>{
    if(!authorized)throw new Error('PAIRING_REQUIRED');
    return {db,session:{session_id:'session',owner_id:'owner'}};
  },
}});
mock.module(file('lib/supabase/exhibitionGuardian.js'),{exports:{
  guardianDeploymentEnabled:()=>true,
  requireControllerDevice:async()=>{throw new Error('CONTROLLER_REQUIRED');},
}});
const {POST}=await import('./route.js');
const request=(body,origin='http://localhost')=>new Request('http://localhost/api/exhibition/dashboard-heartbeat',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body),
});
test('health route gates disabled deployments, validates role and uses only its authenticated session',async t=>{
  t.after(()=>delete process.env.SPACEEE_EXHIBITION_HEALTH_TRACKING);
  delete process.env.SPACEEE_EXHIBITION_HEALTH_TRACKING;
  assert.equal((await POST(request({role:'display'}))).status,404);
  process.env.SPACEEE_EXHIBITION_HEALTH_TRACKING='1';
  assert.equal((await POST(request({role:'display'},'https://different.example'))).status,403);
  assert.equal((await POST(request({role:'display'}))).status,401);
  authorized=true;
  assert.equal((await POST(request({role:'controller'}))).status,401);
  assert.equal((await POST(request({role:'scanner',camera:'healthy',model:'untrusted'}))).status,400);
  assert.equal(calls.length,0);
  assert.equal((await POST(request({role:'display',socket:'offline',owner:'untrusted',session:'untrusted'}))).status,204);
  assert.deepEqual(calls,[{name:'record_exhibition_heartbeat',args:{
    p_owner:'owner',p_session:'session',p_signals:{display:'healthy',sync:'degraded'},
  }}]);
});
