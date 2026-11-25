import test from 'node:test';
import assert from 'node:assert/strict';
import {createGenerationId,readFrontendTrace} from './generationTrace.js';
import {recordGenerationMilestone} from './generationMilestones.js';

test('repeated image mounts deduplicate and a reload never uses another page clock', t=>{
  const local=new Map();
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:key=>local.get(key),
    setItem:(key,value)=>local.set(key,value),
  }});
  t.after(()=>{
    if (descriptor) Object.defineProperty(globalThis,'sessionStorage',descriptor);
    else delete globalThis.sessionStorage;
  });
  const sent=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'/api/generation-jobs/events');
    sent.push(JSON.parse(options.body).events);
    return Response.json({stored:1});
  });

  const generationId=createGenerationId();
  recordGenerationMilestone(generationId,'image_visible',performance.now()-100);
  recordGenerationMilestone(generationId,'image_visible',performance.now()-200);
  recordGenerationMilestone(generationId,'download_enabled',null);
  assert.equal(sent.length,2);
  assert.equal(sent[1][0].event_id,sent[0][0].event_id);
  const [visible,download]=readFrontendTrace(generationId);
  assert.ok(visible.duration_ms>=100);
  assert.equal(download.duration_ms,null);
});
