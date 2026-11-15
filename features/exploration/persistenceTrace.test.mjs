import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenerationId, createGenerationTrace } from './generationTrace.js';
import { tracePersistenceStep } from './persistenceTrace.js';

test('a failed cloud upload is visible while local persistence can already be complete', async () => {
  const events = [];
  const trace = createGenerationTrace({generationId:createGenerationId(),scope:'frontend',sink:event=>events.push(event)});
  let localCalls = 0;
  await tracePersistenceStep(trace,{stage:'indexeddb',eventType:'indexeddb.save',errorCode:'INDEXEDDB_SAVE_FAILED'},async()=>{localCalls++;});
  await assert.rejects(tracePersistenceStep(trace,{stage:'storage_upload',eventType:'storage_upload.put',errorCode:'STORAGE_UPLOAD_FAILED'},async()=>{throw new Error('mock storage failure');}),/mock storage failure/);
  assert.equal(localCalls,1);
  assert.ok(events.some(event=>event.stage==='indexeddb' && event.status==='completed'));
  assert.ok(events.some(event=>event.stage==='storage_upload' && event.status==='failed' && event.error_code==='STORAGE_UPLOAD_FAILED'));
  assert.equal(events.some(event=>event.stage==='supabase_finalize' && event.status==='completed'),false);
});

test('storage-only retry keeps generation ID and adds a new attempt ID without image regeneration', async () => {
  const generationId = createGenerationId();
  const attemptId = createGenerationId();
  const events = [];
  const trace = createGenerationTrace({generationId,scope:'frontend',sink:event=>events.push(event),attemptId});
  let storageCalls = 0;
  await tracePersistenceStep(trace,{stage:'persistence_retry',eventType:'persistence_retry.run',errorCode:'PERSISTENCE_RETRY_FAILED',attemptId,metadata:{attempt_kind:'storage_only'}},async()=>{
    await tracePersistenceStep(trace,{stage:'storage_upload',eventType:'storage_upload.put',errorCode:'STORAGE_UPLOAD_FAILED',attemptId},async()=>{storageCalls++;});
  });
  assert.equal(storageCalls,1);
  assert.ok(events.every(event=>event.generation_id===generationId && event.attempt_id===attemptId));
  assert.equal(events.some(event=>event.stage==='image'),false);
  assert.ok(events.some(event=>event.stage==='persistence_retry' && event.status==='completed'));
});

test('trace logger failure never changes a successful storage operation', async () => {
  const trace = createGenerationTrace({scope:'frontend',sink:()=>{throw new Error('logging unavailable');}});
  const value = await tracePersistenceStep(trace,{stage:'indexeddb',eventType:'indexeddb.save',errorCode:'INDEXEDDB_SAVE_FAILED'},async()=>42);
  assert.equal(value,42);
});
