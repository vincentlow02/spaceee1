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
let previewRow=null;

mock.module(moduleUrl('lib/supabase/server.js'),{
  exports:{verifiedGuest:async()=>{
    if(!guestAvailable)throw new Error('SESSION_UNAVAILABLE');
    return {user:{id:'status-owner',is_anonymous:false},supabase:{from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({
      data:job?.history_version_id?{id:job.history_version_id,spatial_plan:{composition:{elements:[]}}}:null,error:null,
    })})})})}};
  }},
});
mock.module(moduleUrl('lib/supabase/generationJobs.js'),{
  exports:{
    createVerifiedGenerationJobsRepository:async()=>({getForOwner:async(generationId,ownerId)=>{
      ownerRead=ownerId;
      return job?.generation_id===generationId?job:null;
    }}),
    createSupabaseServiceClient:()=>({from(table) {
      const query={select:()=>query,eq:()=>query,gt:()=>query,maybeSingle:async()=>({
        data:table==='exhibition_remote_session' ? {owner_id:'status-owner',session_id:createGenerationId()} : previewRow,
        error:null,
      })};
      return query;
    }}),
  },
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

test('abandoned saved jobs do not return an image to a later visitor',async()=>{
  guestAvailable=true;
  const generationId=createGenerationId();
  job={generation_id:generationId,status:'saved',history_version_id:generationId,abandoned_at:'2026-11-17T00:00:00Z'};
  const response=await GET(new Request(`http://localhost/api/generation-jobs/status?generation_id=${generationId}`));
  const body=await response.json();
  assert.equal(body.status,'abandoned');
  assert.equal(body.result,undefined);
});

test('a disconnected controller recovers the same unpersisted preview, without exposing it to another account',async t=>{
  const previous=process.env.SPACEEE_EXHIBITION_OWNER_ID;
  t.after(()=>{
    if (previous===undefined) delete process.env.SPACEEE_EXHIBITION_OWNER_ID;
    else process.env.SPACEEE_EXHIBITION_OWNER_ID=previous;
    previewRow=null;
  });
  const generationId=createGenerationId();
  job={generation_id:generationId,status:'image_generated',exhibition_release:{reason:'preview_ready'}};
  const url=`http://localhost/api/generation-jobs/status?generation_id=${generationId}`;
  const ownerRequest=()=>new Request(url,{headers:{'X-Spaceee-Exhibition-Control':'1'}});
  process.env.SPACEEE_EXHIBITION_OWNER_ID='another-account';
  assert.equal((await GET(ownerRequest())).status,403);
  assert.equal((await (await GET(new Request(url))).json()).result,undefined);
  process.env.SPACEEE_EXHIBITION_OWNER_ID='status-owner';
  previewRow={generation_id:generationId,space_type:'studio',material_ids:['jute','cork','wool-felt-01'],
    expires_at:new Date(Date.now()+60000).toISOString()};
  const body=await (await GET(ownerRequest())).json();
  assert.equal(body.status,'preview_ready');
  assert.equal(body.terminal,true);
  assert.equal(body.result.imageUrl,`/api/exhibition/preview?generation=${generationId}`);
  assert.equal(body.result.serverPersisted,undefined);
  previewRow=null;
  const expired=await (await GET(ownerRequest())).json();
  assert.equal(expired.errorCode,'PREVIEW_EXPIRED');
  assert.equal(expired.terminal,true);
});
