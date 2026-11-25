import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GENERATION_TRACE_HEADER,
  GENERATION_ATTEMPT_HEADER,
  GenerationTraceEventSchema,
  createFrontendTrace,
  createGenerationId,
  createGenerationTrace,
  isGenerationId,
  providerUsageMetadata,
  resolveGenerationId,
  safeTraceMetadata,
} from './generationTrace.js';

test('creates and propagates a UUID correlation ID without treating arbitrary headers as trusted IDs', () => {
  const id = createGenerationId();
  assert.equal(isGenerationId(id), true);
  assert.equal(resolveGenerationId(id), id);
  assert.equal(isGenerationId('not-an-id'), false);
  assert.equal(isGenerationId(resolveGenerationId('not-an-id')), true);
  assert.equal(GENERATION_TRACE_HEADER, 'X-Spaceee-Generation-Id');
  assert.equal(GENERATION_ATTEMPT_HEADER, 'X-Spaceee-Attempt-Id');
});

test('validates the shared frontend/backend event contract and records stage duration', () => {
  const events = [];
  let now = 10;
  const trace = createGenerationTrace({generationId:createGenerationId(),scope:'backend',sink:event=>events.push(event),clock:()=>now});
  const span = trace.span('planning','planning.resolve',{provider:'qwen'});
  now = 42;
  span.complete({metadata:{planner_source:'fallback'}});
  assert.equal(events.length,2);
  assert.ok(events.every(event => GenerationTraceEventSchema.safeParse(event).success));
  assert.equal(events[0].status,'started');
  assert.equal(events[1].status,'completed');
  assert.equal(events[1].duration_ms,32);
  assert.equal(events[1].generation_id,events[0].generation_id);
});

test('frontend and backend events correlate while save retry uses a distinct attempt ID', () => {
  const generationId = createGenerationId();
  const retryId = createGenerationId();
  const events = [];
  const frontend = createFrontendTrace(generationId,{sink:event=>events.push(event)});
  const backend = createGenerationTrace({generationId,scope:'backend',sink:event=>events.push(event)});
  frontend.record('selection','selection.captured','completed',{metadata:{material_count:3}});
  backend.record('response','response.sent','completed',{metadata:{response_status:200}});
  frontend.record('persistence_retry','persistence_retry.run','completed',{attemptId:retryId,metadata:{attempt_kind:'storage_only'}});
  assert.equal(new Set(events.map(event=>event.generation_id)).size,1);
  assert.deepEqual(events.map(event=>event.scope),['frontend','backend','frontend']);
  assert.equal(events[2].attempt_id,retryId);
  assert.equal(events[2].metadata.attempt_kind,'storage_only');
});

test('drops secrets, raw prompts, images, URLs, tokens and arbitrary metadata', () => {
  const secret = 'private-token-and-prompt';
  const metadata = safeTraceMetadata({
    model:'qwen-turbo',material_count:3,provider_request_id:'request-123',
    prompt:secret,authorization:secret,apiKey:secret,imageUrl:'https://private.example/image',
    imageBase64:'data:image/png;base64,secret',userEmail:'private@example.com',
    prompt_hash:'a'.repeat(64),input_tokens:27,
  });
  assert.deepEqual(metadata,{model:'qwen-turbo',material_count:3,provider_request_id:'request-123',prompt_hash:'a'.repeat(64),input_tokens:27});
  const events = [];
  const trace = createGenerationTrace({scope:'backend',sink:event=>events.push(event)});
  trace.record('image','image.provider','failed',{errorCode:'Bearer secret',metadata});
  assert.equal(events[0].error_code,'UNKNOWN');
  assert.equal(JSON.stringify(events).includes(secret),false);
});

test('provider usage is unknown unless actual numeric usage is returned', () => {
  assert.deepEqual(providerUsageMetadata({}),{usage_status:'unknown'});
  assert.deepEqual(providerUsageMetadata({usage:{prompt_tokens:23,completion_tokens:7}}),{input_tokens:23,output_tokens:7,usage_status:'reported'});
  assert.deepEqual(providerUsageMetadata({usage:{input_tokens:'23'}}),{usage_status:'unknown'});
  assert.deepEqual(providerUsageMetadata({usage:{image_count:1}}),{reported_image_count:1,usage_status:'reported'});
  assert.deepEqual(providerUsageMetadata({usage:{output_image_count:2,image_count:1}}),{reported_image_count:2,usage_status:'reported'});
  assert.deepEqual(providerUsageMetadata({usage:{image_count:'2'}}),{usage_status:'unknown'});
  assert.deepEqual(providerUsageMetadata({usage:{
    prompt_tokens:23,completion_tokens:7,completion_tokens_details:{reasoning_tokens:3},
  }}),{input_tokens:23,output_tokens:7,reasoning_tokens:3,usage_status:'reported'});
});

test('direct generation metadata accepts versions and usage while excluding malformed values',()=>{
  const valid={prompt_version:'v3.1',material_prompt_version:'materials-v1',reasoning_tokens:12,
    base_image_path:'/images/space-bases/studio.png',base_image_sha256:'a'.repeat(64),space_type:'studio'};
  assert.deepEqual(safeTraceMetadata({...valid,prompt:'private',imageUrl:'https://secret'}),valid);
  assert.deepEqual(safeTraceMetadata({prompt_version:'bad value',material_prompt_version:'https://x',
    reasoning_tokens:-1,base_image_path:'/private/file',base_image_sha256:'bad',space_type:'Studio'}),{});
});

test('importance observations allow bounded proportions and counts without loosening trace privacy', () => {
  const metrics = {signature_element_count:1,supporting_element_count:1,surface_element_count:1,
    surface_proportion:1/3,importance_metadata_supplied:true};
  assert.deepEqual(safeTraceMetadata({...metrics,description:'private brief',apiKey:'secret'}), metrics);
  for (const surface_proportion of [-1, 1.01, Infinity, NaN, '0.5', null]) {
    assert.deepEqual(safeTraceMetadata({surface_proportion}), {});
  }
  assert.deepEqual(safeTraceMetadata({signature_element_count:0.5,supporting_element_count:-1,
    surface_element_count:'1',importance_metadata_supplied:'true',material_count:1.5}), {});
  for (const surface_proportion of [0, 1]) {
    assert.deepEqual(safeTraceMetadata({surface_proportion,importance_metadata_supplied:false}),
      {surface_proportion,importance_metadata_supplied:false});
  }
});

test('a failing sink or invalid event never interrupts the operation being traced', () => {
  const trace = createGenerationTrace({scope:'backend',sink:()=>{throw new Error('logger unavailable');}});
  assert.ok(trace.record('request','request.validate','completed'));
  assert.equal(trace.record('invalid-stage','request.validate','completed'),null);
});

test('evidence diagnostics retain counts and link status while excluding raw intent, evidence and responses',()=>{
  const metrics={evidence_link_status:'partial',visible_evidence_count:2,linked_evidence_count:1,
    unlinked_evidence_count:1,invalid_evidence_reference_count:1};
  assert.deepEqual(safeTraceMetadata({...metrics,userRequest:'private',activities:['private'],
    visibleEvidence:[{description:'private',elementIndices:[0]}],description:'private',response:'private'}),metrics);
  assert.deepEqual(safeTraceMetadata({visible_evidence_count:-1,linked_evidence_count:0.5,
    unlinked_evidence_count:'1',invalid_evidence_reference_count:Infinity,evidence_link_status:'private text'}),{});
});

test('the documented end-to-end mock trace is valid and spans both execution scopes', () => {
  const events = JSON.parse(readFileSync(new URL('../../docs/examples/generation-trace.mock.json',import.meta.url),'utf8'));
  assert.equal(events.length,50);
  assert.ok(events.every(event => GenerationTraceEventSchema.safeParse(event).success));
  assert.equal(new Set(events.map(event => event.generation_id)).size,1);
  assert.deepEqual(new Set(events.map(event => event.scope)),new Set(['frontend','backend']));
  for (const stage of ['selection','planning_model','planning_fallback','image','frontend_result','indexeddb','storage_upload','supabase_finalize','history_refresh']) {
    assert.ok(events.some(event => event.stage === stage),stage);
  }
});
