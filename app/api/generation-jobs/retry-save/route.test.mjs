import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createProgressiveSaveTicket} from '../../../../features/exploration/progressiveSaveTicket.js';

const url=p=>pathToFileURL(path.resolve(p)).href;
const owner='11111111-1111-4111-8111-111111111111';
const id='22222222-2222-4222-8222-222222222222';
const secret='offline-fixture-secret-at-least-32-characters';
process.env.SUPABASE_SERVICE_ROLE_KEY=secret;
let currentOwner=owner, status='save_failed', abandoned=false, saveCalls=0, markCalls=0, failSave=false;
mock.module(url('lib/supabase/server.js'),{exports:{verifiedGuest:async()=>({user:{id:currentOwner},supabase:{}})}});
mock.module(url('lib/supabase/generationJobs.js'),{exports:{createVerifiedGenerationJobsRepository:async()=>({
  getForOwner:async()=>({status,abandoned_at:abandoned?'yes':null,history_version_id:status==='saved'?id:null}),
  markSaved:async()=>{markCalls++;status='saved';return {saved:true};},
})}});
mock.module(url('features/exploration/imagePersistence.js'),{exports:{persistGeneratedImage:async()=>{
  saveCalls++;if(failSave)throw new Error('storage unavailable');
  return {saved:true,historyVersionId:id,imageUrl:`/api/spaces/image?version=${id}`};
}}});
const {POST}=await import('./route.js');
const data={ownerId:owner,generationId:id,payload:{imageUrl:'https://dashscope-result-shanghai.oss-cn-shanghai.aliyuncs.com/image.png'}};
const ticket=createProgressiveSaveTicket(data,secret);
const request=value=>new Request('http://localhost/api/generation-jobs/retry-save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:value})});

test('retry only persists the original result and is idempotent after success',async()=>{
  let response=await POST(request(ticket));
  assert.equal(response.status,200);
  assert.equal((await response.json()).serverPersisted,true);
  assert.equal(saveCalls,1); assert.equal(markCalls,1);
  response=await POST(request(ticket));
  assert.equal(response.status,200); assert.equal(saveCalls,1);
});

test('a failed storage retry never marks the job complete',async()=>{
  currentOwner=owner;status='save_failed';abandoned=false;failSave=true;
  const before=markCalls;
  try {
    assert.equal((await POST(request(ticket))).status,503);
    assert.equal(status,'save_failed');
    assert.equal(markCalls,before);
  } finally {failSave=false;}
});

test('a disconnected image-generated job can recover the same image without generating again',async()=>{
  currentOwner=owner;status='image_generated';abandoned=false;
  const before=saveCalls;
  assert.equal((await POST(request(ticket))).status,200);
  assert.equal(status,'saved');
  assert.equal(saveCalls,before+1);
});

test('rejects another account, active saves, abandoned jobs and tampered tickets',async()=>{
  const before=saveCalls;
  status='save_failed'; currentOwner='33333333-3333-4333-8333-333333333333';
  assert.equal((await POST(request(ticket))).status,503);
  currentOwner=owner; status='running';
  assert.equal((await POST(request(ticket))).status,409);
  status='save_failed'; abandoned=true;
  assert.equal((await POST(request(ticket))).status,409);
  abandoned=false;
  assert.equal((await POST(request(ticket.slice(0,-4)+'AAAA'))).status,503);
  assert.equal(saveCalls,before);
});
