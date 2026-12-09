import test from 'node:test';
import assert from 'node:assert/strict';
import {generateQwenImageCore} from './qwenImageCore.js';
import {createGenerationTrace} from '../features/exploration/generationTrace.js';

const prepared={
  baseImageMetadata:{path:'/images/space-bases/studio.png',spaceType:'studio'},
  request:{model:'qwen-image-2.1-turbo',parameters:{size:'1536*1024',n:1}},
};

function isolate(t, reply) {
  const original=process.env.QWEN_API_KEY;
  process.env.QWEN_API_KEY='offline-test-key';
  t.after(()=>{
    if (original===undefined) delete process.env.QWEN_API_KEY;
    else process.env.QWEN_API_KEY=original;
  });
  const fetch=t.mock.method(globalThis,'fetch',(url,init)=>{
    assert.equal(new URL(url).hostname,'dashscope-intl.aliyuncs.com');
    assert.deepEqual(JSON.parse(init.body),prepared.request);
    return reply();
  });
  const events=[];
  const trace=createGenerationTrace({scope:'backend',sink:event=>events.push(event)});
  return {trace,events,fetch};
}

test('one provider attempt records returned images, reported usage and actual configured region',async t=>{
  const temporaryUrl='https://fixture.invalid/image?signature=private';
  const {trace,events,fetch}=isolate(t,()=>Response.json({
    request_id:'fixture-provider-request',usage:{image_count:1,input_tokens:23},
    output:{choices:[{message:{content:[{image:temporaryUrl}]}}]},
  }));
  const result=await generateQwenImageCore('',trace,'studio',null,prepared);
  assert.equal(result.imageUrl,temporaryUrl);
  assert.equal(fetch.mock.callCount(),1);
  const [start,finish]=events.filter(event=>event.event_type==='image.provider');
  assert.ok(start.attempt_id);
  assert.equal(start.attempt_id,finish.attempt_id);
  assert.equal(finish.duration_ms>=0,true);
  assert.equal(finish.metadata.reported_image_count,1);
  assert.equal(finish.metadata.image_count,1);
  assert.equal(finish.metadata.input_tokens,23);
  assert.equal(finish.metadata.output_tokens,undefined);
  assert.equal(finish.metadata.provider_region,'ap-southeast-1');
  assert.equal(finish.metadata.provider_request_id,'fixture-provider-request');
  assert.doesNotMatch(JSON.stringify(events),/signature|offline-test-key/);
});

test('provider timeout completes the same failed attempt with unknown usage and no extra call',async t=>{
  const {trace,events,fetch}=isolate(t,()=>{throw new DOMException('offline timeout','TimeoutError');});
  await assert.rejects(generateQwenImageCore('',trace,'studio',null,prepared),{code:'QWEN_TIMEOUT'});
  assert.equal(fetch.mock.callCount(),1);
  const [start,finish]=events.filter(event=>event.event_type==='image.provider');
  assert.equal(start.attempt_id,finish.attempt_id);
  assert.equal(finish.status,'failed');
  assert.equal(finish.error_code,'QWEN_TIMEOUT');
  assert.equal(finish.metadata.usage_status,'unknown');
  assert.equal(finish.metadata.reported_image_count,undefined);
});

test('optional preparedRequest.timeoutMs is passed to AbortSignal without a second fetch',async t=>{
  const {fetch}=isolate(t,()=>{throw new DOMException('fixture','TimeoutError');});
  await assert.rejects(generateQwenImageCore('',null,'studio',null,{...prepared,timeoutMs:90_000}),{code:'QWEN_TIMEOUT'});
  assert.equal(fetch.mock.callCount(),1);
  const init=fetch.mock.calls[0].arguments[1];
  assert.equal(init.signal instanceof AbortSignal,true);
});

test('the real adapter does not fetch before guarded authorization and correlates a timeout with the admitted attempt',async t=>{
  const {trace,events,fetch}=isolate(t,()=>{throw new DOMException('fixture','TimeoutError');});
  const attemptId='11111111-1111-4111-8111-111111111111';
  await assert.rejects(generateQwenImageCore('',trace,'studio',null,{...prepared,beforeProvider:async()=>{
    throw Object.assign(new Error('Budget denied'),{code:'QUOTA_LIMIT_REACHED'});
  }}),{code:'QUOTA_LIMIT_REACHED'});
  assert.equal(fetch.mock.callCount(),0);
  await assert.rejects(generateQwenImageCore('',trace,'studio',null,{...prepared,beforeProvider:async()=>attemptId}),
    error=>error.code==='QWEN_TIMEOUT' && error.providerOutcome.status==='unknown' && !error.providerOutcome.hasResponse);
  assert.equal(fetch.mock.callCount(),1);
  assert.ok(events.filter(event=>event.event_type==='image.provider').every(event=>event.attempt_id===attemptId));
});
