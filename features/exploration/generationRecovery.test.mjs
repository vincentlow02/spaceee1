import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenerationId } from './generationTrace.js';
import {
  canRecheckStatus,pendingForOwner,pollExistingGeneration,progressFromBackend,
  readPendingGenerations,removePendingGeneration,savePendingGeneration,
} from './generationRecovery.js';

function memoryStorage() {
  const values=new Map();
  return {getItem:key=>values.get(key) || null,setItem:(key,value)=>values.set(key,value)};
}
function record(ownerId=createGenerationId()) {
  return {generationId:createGenerationId(),ownerId,spaceId:createGenerationId(),version:1,
    snapshot:{materials:[1,2,3].map(position=>({position,priority:position,materialId:`material-${position}`}))},
    initialRequest:'Calm room',userRequest:'Calm room',mode:'queue',createdAt:Date.now()};
}
function statusResponse(generationId,status,progress=null,result=null,errorCode=null) {
  return {ok:true,status:200,json:async()=>({generationId,status,progress,result,errorCode})};
}

test('refresh recovery keeps only small owner-bound IDs/context and deduplicates the same submission',()=>{
  const storage=memoryStorage();
  const first=record();
  const other=record();
  assert.equal(savePendingGeneration({...first,imageUrl:'https://private.invalid/secret',
    snapshot:{...first.snapshot,rawImage:'secret-image'}},storage),true);
  assert.equal(savePendingGeneration({...first,mode:'queue'},storage),true);
  assert.equal(savePendingGeneration(other,storage),true);
  assert.equal(readPendingGenerations(storage).length,2);
  assert.deepEqual(pendingForOwner(first.ownerId,storage).map(item=>item.generationId),[first.generationId]);
  assert.equal(pendingForOwner(other.ownerId,storage)[0].generationId,other.generationId);
  assert.equal(JSON.stringify(readPendingGenerations(storage)).includes('imageUrl'),false);
  assert.equal(JSON.stringify(readPendingGenerations(storage)).includes('secret-image'),false);
  assert.equal(removePendingGeneration(first.generationId,other.ownerId,storage),true);
  assert.equal(pendingForOwner(first.ownerId,storage).length,1);
  removePendingGeneration(first.generationId,first.ownerId,storage);
  assert.equal(pendingForOwner(first.ownerId,storage).length,0);
});

test('material-only records recover after reload without legacy request fields', async ()=>{
  const storage=memoryStorage();
  const {initialRequest,userRequest,...materialOnly}=record();
  assert.ok(initialRequest && userRequest);
  assert.equal(savePendingGeneration(materialOnly,storage),true);
  const [recovered]=pendingForOwner(materialOnly.ownerId,storage);
  assert.equal(recovered.generationId,materialOnly.generationId);
  assert.equal('userRequest' in recovered,false);
  assert.equal('initialRequest' in recovered,false);
  assert.equal(recovered.snapshot.materials.length,3);
  const result=await pollExistingGeneration({
    generationId:recovered.generationId,
    fetchStatus:async id=>statusResponse(id,'saved',null,{imageUrl:'/api/spaces/image?version='+id,serverPersisted:true}),
    sleep:async()=>assert.fail('A saved job should finish immediately'),
  });
  assert.equal(result.kind,'completed');
});

test('blocked browser storage degrades to no reopen recovery without affecting generation',()=>{
  const blocked={getItem(){throw new Error('Blocked');},setItem(){throw new Error('Blocked');}};
  assert.deepEqual(readPendingGenerations(blocked),[]);
  assert.equal(savePendingGeneration(record(),blocked),false);
});

test('missing reference diagnostics survive refresh without storing unrelated IDs',()=>{
  const storage=memoryStorage();
  const pending={...record(),mode:'inline',failure:'failed',errorCode:'MATERIAL_REFERENCE_UNAVAILABLE',
    unavailableMaterialIds:['material-1','unknown']};
  assert.equal(savePendingGeneration(pending,storage),true);
  const recovered=readPendingGenerations(storage)[0];
  assert.equal(recovered.errorCode,'MATERIAL_REFERENCE_UNAVAILABLE');
  assert.deepEqual(recovered.unavailableMaterialIds,['material-1']);
});

test('resumed queue checks existing ID through status only and follows actual backend phases',async()=>{
  const id=createGenerationId();
  const replies=[
    statusResponse(id,'queued','queued'),
    statusResponse(id,'running','planning'),
    statusResponse(id,'running','image'),
    statusResponse(id,'succeeded','completed',{imageUrl:`/api/spaces/image?version=${id}`,serverPersisted:true}),
  ];
  const seen=[];
  let calls=0;
  let time=0;
  const outcome=await pollExistingGeneration({generationId:id,now:()=>time,
    fetchStatus:async requested=>{assert.equal(requested,id);calls++;return replies.shift();},
    sleep:async ms=>{time+=ms;},onStatus:body=>seen.push(progressFromBackend(body.status,body.progress,body.result)),
  });
  assert.equal(outcome.kind,'completed');
  assert.deepEqual(seen,['queued','planning','generating','completed']);
  assert.equal(calls,4);
});

test('backend failure and needs_review are terminal and never trigger another generation request',async()=>{
  for (const [status,kind] of [['failed','failed'],['needs_review','needs_review']]) {
    const id=createGenerationId();
    let calls=0;
    const outcome=await pollExistingGeneration({generationId:id,
      fetchStatus:async()=>{calls++;return statusResponse(id,status,status,'', 'IMAGE_RESULT_UNKNOWN');},
      sleep:async()=>{throw new Error('Should not sleep after terminal status');},
    });
    assert.equal(outcome.kind,kind);
    assert.equal(calls,1);
  }
});

test('save_failed stops provider polling and leaves recovery to Storage/History',async()=>{
  const id=createGenerationId();
  const outcome=await pollExistingGeneration({generationId:id,
    fetchStatus:async()=>statusResponse(id,'save_failed',null,null,'STORAGE_UPLOAD_FAILED'),
    sleep:async()=>{throw new Error('No provider retry');},
  });
  assert.equal(outcome.kind,'save_failed');
  assert.equal(outcome.body.errorCode,'STORAGE_UPLOAD_FAILED');
});

test('refresh recovery waits through image_generated and returns only the saved result',async()=>{
  const id=createGenerationId();
  let statusCalls=0;
  const outcome=await pollExistingGeneration({generationId:id,
    fetchStatus:async()=>++statusCalls===1 ? statusResponse(id,'image_generated')
      : statusResponse(id,'saved',null,{imageUrl:'/api/spaces/image',serverPersisted:true}),
    sleep:async()=>{},
  });
  assert.equal(outcome.kind,'completed');
  assert.equal(statusCalls,2);
});

test('network loss and timeout stop polling without resubmitting or erasing the pending ID',async()=>{
  const id=createGenerationId();
  let time=0;
  let checks=0;
  const outcome=await pollExistingGeneration({generationId:id,now:()=>time,timeoutMs:2500,
    fetchStatus:async()=>{checks++;throw new TypeError('Offline');},
    sleep:async ms=>{time+=ms;},
  });
  assert.equal(outcome.kind,'offline');
  assert.ok(checks>=2);
  const noJob=await pollExistingGeneration({generationId:id,
    fetchStatus:async()=>new Response('Route not found',{status:404}),
    sleep:async()=>assert.fail('No retry'),
  });
  assert.equal(noJob.kind,'unavailable');
});

test('matching not-found responses remain available for a later status check',async()=>{
  const generationId=createGenerationId();
  let calls=0;
  const query=async body=>pollExistingGeneration({
    generationId,
    fetchStatus:async()=>{calls++;return Response.json(body,{status:404});},
    sleep:async()=>assert.fail('A 404 must stop polling'),
  });
  const missing=await query({generationId,errorCode:'GENERATION_NOT_FOUND'});
  assert.equal(missing.kind,'not_found');
  assert.equal(canRecheckStatus(missing.kind),true);
  assert.equal(calls,1);
  const mismatched=await query({generationId:createGenerationId(),errorCode:'GENERATION_NOT_FOUND'});
  assert.equal(mismatched.kind,'unavailable');
  assert.equal(canRecheckStatus(mismatched.kind),true);
  assert.equal(calls,2);
});

test('temporary status unavailability recovers the original ID within the polling budget',async()=>{
  const generationId=createGenerationId();
  let checks=0;
  let time=0;
  const outcome=await pollExistingGeneration({generationId,now:()=>time,timeoutMs:5000,
    fetchStatus:async requestedId=>{
      assert.equal(requestedId,generationId);
      if (++checks<=2) return new Response(null,{status:503});
      return statusResponse(generationId,'saved',null,{imageUrl:'/api/spaces/image',serverPersisted:true});
    },
    sleep:async ms=>{time+=ms;},
  });
  assert.equal(outcome.kind,'completed');
  assert.equal(checks,3);
  assert.equal(time,2500);
});

test('persistent status errors exhaust the polling budget and rate limiting returns its retry delay',async()=>{
  const generationId=createGenerationId();
  let checks=0;
  let time=0;
  const unavailable=await pollExistingGeneration({generationId,now:()=>time,timeoutMs:3000,
    fetchStatus:async()=>{checks++;return new Response(null,{status:503});},
    sleep:async ms=>{time+=ms;},
  });
  assert.deepEqual(unavailable,{kind:'unavailable'});
  assert.equal(checks,3);
  assert.equal(time,3000);
  const rateLimited=await pollExistingGeneration({generationId,
    fetchStatus:async()=>new Response(null,{status:429,headers:{'Retry-After':'12'}}),
    sleep:async()=>assert.fail('The caller schedules rate-limit recovery'),
  });
  assert.deepEqual(rateLimited,{kind:'rate_limited',retryAfterMs:12_000});
});

test('a hanging status request receives a deadline signal before the next status check',async t=>{
  const generationId=createGenerationId();
  const keepAlive=setTimeout(()=>{},1000);
  t.after(()=>clearTimeout(keepAlive));
  let checks=0;
  const outcome=await pollExistingGeneration({generationId,requestTimeoutMs:10,timeoutMs:500,
    fetchStatus:async (requestedId,signal)=>{
      assert.equal(requestedId,generationId);
      if (++checks>1) return statusResponse(generationId,'saved',null,{imageUrl:'/api/spaces/image',serverPersisted:true});
      return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
    },
    sleep:async()=>{},
  });
  assert.equal(outcome.kind,'completed');
  assert.equal(checks,2);
});

test('aborting status checks stops polling but preserves the generation identity for a later check',async()=>{
  const id=createGenerationId();
  const controller=new AbortController();
  let statusCalls=0;
  const outcomePromise=pollExistingGeneration({generationId:id,signal:controller.signal,
    fetchStatus:async()=>{statusCalls++;return statusResponse(id,'running','image');},
    sleep:async(_ms,signal)=>new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});
    }),
  });
  await new Promise(resolve=>setImmediate(resolve));
  controller.abort();
  await assert.rejects(outcomePromise,{name:'AbortError'});
  assert.equal(statusCalls,1);
});

test('owner rejection and mismatched correlation stop result access',async()=>{
  const id=createGenerationId();
  const denied=await pollExistingGeneration({generationId:id,
    fetchStatus:async()=>({status:403,ok:false}),sleep:async()=>{throw new Error('No retry');},
  });
  assert.equal(denied.kind,'forbidden');
  const mismatched=await pollExistingGeneration({generationId:id,
    fetchStatus:async()=>statusResponse(createGenerationId(),'succeeded','completed',{imageUrl:'secret'}),
    sleep:async()=>{throw new Error('No retry');},
  });
  assert.equal(mismatched.kind,'invalid');
});

test('storage-only retry remains independent of the generation status poll',()=>{
  assert.equal(progressFromBackend('image_generated'),'saving');
  assert.equal(progressFromBackend('running'),'working');
  assert.equal(progressFromBackend('save_failed'),'save_failed');
  assert.equal(progressFromBackend('saved'),'completed');
  assert.equal(progressFromBackend('succeeded'),'saving');
  assert.equal(progressFromBackend('needs_review'),'needs_review');
  assert.equal(canRecheckStatus('needs_review'),false);
  assert.equal(canRecheckStatus('failed'),false);
  assert.equal(canRecheckStatus('offline'),true);
  assert.equal(canRecheckStatus('request_timeout'),true);
});
