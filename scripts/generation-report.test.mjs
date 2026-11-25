import test from 'node:test';
import assert from 'node:assert/strict';
import {createGenerationTrace,createGenerationId} from '../features/exploration/generationTrace.js';
import {buildGenerationReport,parseTraceInput} from './generation-report.mjs';

function traceFixture(scope='backend',generationId=createGenerationId()) {
  const events=[];
  const trace=createGenerationTrace({scope,generationId,sink:event=>events.push(event),timestamp:()=> '2026-11-19T00:00:00Z'});
  return {generationId,events,trace};
}

test('report estimates verified image usage only and distinguishes saved job from provider success',()=>{
  const {generationId,events,trace}=traceFixture();
  const attemptId=createGenerationId();
  const metadata={model:'qwen-image-2.1-turbo',provider:'qwen',provider_region:'ap-southeast-1'};
  trace.record('image','image.provider','started',{attemptId,metadata});
  trace.record('image','image.provider','completed',{attemptId,durationMs:1234,metadata:{
    ...metadata,image_count:1,reported_image_count:1,input_tokens:92,provider_request_id:'provider-1',
  }});
  const front=traceFixture('frontend',generationId);
  front.trace.record('frontend_result','experience.image_visible','completed',{durationMs:1530});
  front.trace.record('frontend_result','latency.display_result_visible','completed',{durationMs:300});
  front.trace.record('image','image.provider','completed',{metadata:{...metadata,reported_image_count:50}});
  const db=JSON.stringify(events.map(({metadata,...evt})=>({...evt,owner_id:'private',safe_metadata:metadata})));
  const parsed=parseTraceInput(db);
  const unsaved=buildGenerationReport([...events,...parsed,...front.events]);
  assert.equal(unsaved.aggregate.totalImageAttempts,1);
  assert.equal(unsaved.aggregate.successfulSavedGenerations,0);
  const saved=buildGenerationReport([...parsed,...front.events],[{generation_id:generationId,status:'saved'}]);
  assert.equal(saved.aggregate.knownEstimatedSpendUsd,0.016);
  assert.equal(saved.aggregate.costPerSuccessfulSavedGenerationUsd,0.016);
  assert.equal(saved.generations[0].timings.firstVisibleMs,1530);
  assert.equal(saved.generations[0].timings.downloadEnabledMs,null);
  assert.equal(saved.generations[0].attempts[0].inputTokens,92);
  assert.equal(saved.generations[0].attempts[0].actualInvoiceAmount,null);
  assert.deepEqual(saved.latencySummary['image.provider'],{samples:1,minMs:1234,maxMs:1234,medianMs:1234});
  assert.deepEqual(saved.latencySummary['latency.display_result_visible'],{samples:1,minMs:300,maxMs:300,medianMs:300});
  assert.doesNotMatch(JSON.stringify(saved),/private/);
});

test('unfinished, unpriced and image-count discrepancies remain unknown',()=>{
  const {events,trace}=traceFixture();
  const metadata={model:'qwen-image-2.1-turbo',provider:'qwen',provider_region:'ap-southeast-1'};
  trace.record('image','image.provider','started',{attemptId:createGenerationId(),metadata});
  trace.record('image','image.provider','failed',{attemptId:createGenerationId(),errorCode:'QWEN_TIMEOUT',metadata});
  trace.record('image','image.provider','completed',{attemptId:createGenerationId(),metadata:{...metadata,image_count:1,reported_image_count:2}});
  trace.record('image','image.provider','completed',{attemptId:createGenerationId(),metadata:{...metadata,reported_image_count:1,provider_region:'unknown'}});
  const result=buildGenerationReport(events);
  assert.equal(result.aggregate.totalImageAttempts,4);
  assert.equal(result.aggregate.unknownCostAttempts,4);
  assert.equal(result.aggregate.knownEstimatedSpendUsd,null);
  assert.equal(result.aggregate.costPerSuccessfulSavedGenerationUsd,null);
});
