import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

const moduleUrl=relative=>pathToFileURL(path.resolve(relative)).href;
let authenticated=true;
const calls=[];
mock.module(moduleUrl('lib/supabase/server.js'),{exports:{
  verifiedGuest:async()=>{if(!authenticated)throw new Error('SESSION_UNAVAILABLE');return {user:{id:'owner'}};},
}});
mock.module(moduleUrl('lib/supabase/generationJobs.js'),{exports:{
  createSupabaseServiceClient:()=>{throw new Error('Service client must not run in the legacy fixture');},
  createVerifiedGenerationJobsRepository:async ownerId=>({
    abandon:async input=>{calls.push({ownerId,...input});return true;},
  }),
}});
const {POST}=await import('./route.js');
const id='33333333-3333-4333-8333-333333333333';
const request=body=>new Request('http://localhost/api/generation-jobs/abandon',{
  method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost'},body:JSON.stringify(body),
});

test('abandon uses the verified owner and never accepts an owner from the request',async()=>{
  const response=await POST(request({generationId:id,ownerId:'attacker-supplied'}));
  assert.equal(response.status,200);
  assert.deepEqual(calls,[{ownerId:'owner',generationId:id}]);
});

test('invalid identity and missing session cannot abandon',async()=>{
  calls.length=0;
  assert.equal((await POST(request({generationId:'invalid'}))).status,400);
  authenticated=false;
  assert.equal((await POST(request({generationId:id}))).status,401);
  assert.equal(calls.length,0);
});

test('cross-origin dismissal is rejected before looking up a generation',async()=>{
  const crossOrigin=request({generationId:id});
  crossOrigin.headers.set('origin','https://unrelated.test');
  assert.equal((await POST(crossOrigin)).status,403);
  assert.equal(calls.length,0);
});
