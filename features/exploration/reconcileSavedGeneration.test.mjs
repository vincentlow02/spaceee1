import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSavedGeneration} from './reconcileSavedGeneration.js';

test('only owner-visible verified image and history reconcile an incomplete job',async()=>{
  const generationId='33333333-3333-4333-8333-333333333333',ownerId='44444444-4444-4444-8444-444444444444';
  let path=`${ownerId}/space/${generationId}`, calls=0;
  let bytes=new Uint8Array([137,80,78,71,13,10,26,10]);
  const supabase={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:generationId,space_id:'space',storage_path:path},error:null})})})}),
    storage:{from:()=>({download:async()=>({data:new Blob([bytes],{type:'image/png'}),error:null})})}};
  const jobs={markSaved:async()=>{calls++;return {saved:true};}};
  const job={status:'image_generated'};
  assert.equal((await reconcileSavedGeneration({supabase,jobs,job:{status:'running'},generationId,ownerId})).status,'running');
  assert.equal(calls,0);
  assert.equal((await reconcileSavedGeneration({supabase,jobs,job,generationId,ownerId})).status,'saved');
  assert.equal(calls,1);
  bytes=new Uint8Array([1,2]);
  assert.equal((await reconcileSavedGeneration({supabase,jobs,job,generationId,ownerId})).status,'image_generated');
  path=`other/space/${generationId}`;
  assert.equal((await reconcileSavedGeneration({supabase,jobs,job,generationId,ownerId})).status,'image_generated');
  assert.equal(calls,1);
});
