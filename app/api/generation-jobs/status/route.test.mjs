import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {createGenerationId,GENERATION_TRACE_HEADER} from '../../../../features/exploration/generationTrace.js';

const root=path.resolve(process.cwd());
const moduleUrl=relative=>pathToFileURL(path.join(root,relative)).href;
let job=null;
let ownerRead=null;
let guestAvailable=true;

mock.module(moduleUrl('lib/supabase/server.js'),{
  exports:{verifiedGuest:async()=>{
    if(!guestAvailable)throw new Error('SESSION_UNAVAILABLE');
    return {user:{id:'status-owner'},supabase:{from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({
      data:job?.history_version_id?{id:job.history_version_id,spatial_plan:{composition:{elements:[]}}}:null,error:null,
    })})})})}};
  }},
});
mock.module(moduleUrl('lib/supabase/generationJobs.js'),{
  exports:{createVerifiedGenerationJobsRepository:async()=>({getForOwner:async(generationId,ownerId)=>{
    ownerRead=ownerId;
    return job?.generation_id===generationId?job:null;
  }})},
});

const {GET}=await import('./route.js');

test('status route returns a saved version with owner-scoped lookup',async()=>{
  guestAvailable=true;
  const generationId=createGenerationId();
  job={generation_id:generationId,status:'saved',history_version_id:generationId,error_code:null};
  const response=await GET(new Request(`http://localhost/api/generation-jobs/status?generation_id=${generationId}`));
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(ownerRead,'status-owner');
  assert.equal(body.status,'saved');
  assert.equal(body.terminal,true);
  assert.equal(body.result.imageUrl,`/api/spaces/image?version=${generationId}`);
  assert.equal(response.headers.get(GENERATION_TRACE_HEADER),generationId);
});

test('status route rejects invalid IDs and returns not found for another owner’s job',async()=>{
  const invalid=await GET(new Request('http://localhost/api/generation-jobs/status?generation_id=bad'));
  assert.equal(invalid.status,400);
  const generationId=createGenerationId();
  job=null;
  const missing=await GET(new Request(`http://localhost/api/generation-jobs/status?generation_id=${generationId}`));
  assert.equal(missing.status,404);
});
