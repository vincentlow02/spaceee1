import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGenerationId, createGenerationTrace } from './generationTrace.js';
import {
  createGenerationJobsRepository,
  persistentGenerationJobsEnabled,
} from './generationJobsRepository.js';

function createMemorySupabase({ownerId = 'owner-a',backing = {jobs:new Map(),events:new Map()}} = {}) {
  const {jobs,events}=backing;
  function from(table) {
    const query = {table,filters:[],operation:null,payload:null};
    query.insert = value => {query.operation='insert';query.payload=value;return query;};
    query.upsert = (value,options) => {query.operation='upsert';query.payload=value;query.options=options;return query;};
    query.update = value => {query.operation='update';query.payload=value;return query;};
    query.select = () => {query.selection=true;return query;};
    query.eq = (key,value) => {query.filters.push([key,value]);return query;};
    query.is = (key,value) => {query.nullFilters ||= [];query.nullFilters.push([key,value]);return query;};
    query.maybeSingle = async () => {
      const source = table === 'generation_jobs' ? jobs : events;
      const idColumn=table === 'generation_jobs' ? 'generation_id' : 'event_id';
      const [key,value] = query.filters.find(([column]) => column === idColumn) || [];
      if (query.operation==='update') {
        const row=source.get(value);
        const expected=query.filters.find(([column])=>column==='status')?.[1];
        const nullFiltersMatch=(query.nullFilters || []).every(([column,expectedValue])=>row?.[column]===expectedValue);
        if (row?.owner_id===ownerId && (!expected || row.status===expected) && nullFiltersMatch) {
          source.set(value,{...row,...query.payload});
          return {data:{generation_id:value},error:null};
        }
        return {data:null,error:null};
      }
      const row = source.get(value);
      return {data:row?.owner_id === ownerId ? {...row} : null,error:null};
    };
    query.then = (resolve,reject) => Promise.resolve().then(() => {
      const source = table === 'generation_jobs' ? jobs : events;
      if (query.operation === 'insert') {
        const row = query.payload;
        if (row.owner_id !== ownerId) return {error:{code:'42501'}};
        if (source.has(row.generation_id)) return {error:{code:'23505'}};
        source.set(row.generation_id,{history_version_id:null,...row});
      } else if (query.operation === 'upsert') {
        for (const row of query.payload) {
          if (row.owner_id !== ownerId) return {error:{code:'42501'}};
          if (!source.has(row.event_id)) source.set(row.event_id,{...row});
        }
      } else if (query.operation === 'update') {
        const id = query.filters.find(([key]) => key === 'generation_id')?.[1];
        const expected = query.filters.find(([key]) => key === 'status')?.[1];
        const row = source.get(id);
        const nullFiltersMatch=(query.nullFilters || []).every(([column,expectedValue])=>row?.[column]===expectedValue);
        if (row?.owner_id === ownerId && row.status === expected && nullFiltersMatch) {
          source.set(id,{...row,...query.payload});
          return {data:{generation_id:id},error:null};
        }
        return {data:null,error:null};
      }
      return {data:null,error:null};
    }).then(resolve,reject);
    return query;
  }
  async function rpc(name,params) {
    assert.equal(name,'reserve_exhibition_generation');
    const id=params.p_generation_id;
    if (jobs.has(id)) return {data:jobs.get(id).owner_id===params.p_owner_id?'duplicate':'occupied',error:null};
    if ([...jobs.values()].some(job=>['running','image_generated','needs_review'].includes(job.status))) return {data:'occupied',error:null};
    jobs.set(id,{generation_id:id,owner_id:params.p_owner_id,planner_mode:params.p_planner_mode,status:'running',history_version_id:null});
    return {data:'reserved',error:null};
  }
  return {from,rpc,jobs,events};
}

test('different IDs compete for the exhibition slot until a confirmed terminal state',async()=>{
  const db=createMemorySupabase();
  const repository=createGenerationJobsRepository(db,'owner-a');
  const first=createGenerationId(),second=createGenerationId();
  const [a,b]=await Promise.all([first,second].map(generationId=>repository.reserve({generationId,ownerId:'owner-a',plannerMode:'direct'})));
  assert.equal(a.reserved,true);
  assert.deepEqual(b,{reserved:false,occupied:true});
  db.jobs.get(first).status='needs_review';
  assert.equal((await repository.reserve({generationId:second,ownerId:'owner-a',plannerMode:'direct'})).occupied,true);
  db.jobs.get(first).status='failed';
  assert.equal((await repository.reserve({generationId:second,ownerId:'owner-a',plannerMode:'direct'})).reserved,true);
});

test('persistence feature flag is opt-in and requires an exact server value', () => {
  assert.equal(persistentGenerationJobsEnabled({}),false);
  assert.equal(persistentGenerationJobsEnabled({SPACEEE_PERSISTENT_GENERATION_JOBS:'true'}),false);
  assert.equal(persistentGenerationJobsEnabled({SPACEEE_PERSISTENT_GENERATION_JOBS:'1'}),true);
});

test('generation reservation is owner-scoped and concurrent duplicate requests are idempotent', async () => {
  const ownerId='owner-a';
  const generationId=createGenerationId();
  const repository=createGenerationJobsRepository(createMemorySupabase({ownerId}),ownerId);
  const results=await Promise.all([
    repository.reserve({generationId,ownerId,plannerMode:'direct'}),
    repository.reserve({generationId,ownerId,plannerMode:'direct'}),
  ]);
  assert.equal(results.filter(result=>result.reserved).length,1);
  assert.equal(results.filter(result=>!result.reserved).length,1);
});

test('status lookup is bound to the verified owner and never returns another owner job',async()=>{
  const backing={jobs:new Map(),events:new Map()};
  const generationId=createGenerationId();
  backing.jobs.set(generationId,{generation_id:generationId,owner_id:'owner-a',status:'running'});
  const a=createGenerationJobsRepository(createMemorySupabase({ownerId:'owner-a',backing}),'owner-a');
  const b=createGenerationJobsRepository(createMemorySupabase({ownerId:'owner-b',backing}),'owner-b');
  assert.equal((await a.getForOwner(generationId,'owner-a')).status,'running');
  assert.equal(await b.getForOwner(generationId,'owner-b'),null);
  await assert.rejects(a.getForOwner(generationId,'owner-b'),/OWNER_MISMATCH/);
});

test('events retain the P2 contract, drop unsafe metadata and deduplicate by event ID', async () => {
  const ownerId='owner-a';
  const generationId=createGenerationId();
  const db=createMemorySupabase({ownerId});
  const repository=createGenerationJobsRepository(db,ownerId);
  await repository.reserve({generationId,ownerId,plannerMode:'direct'});
  const traceEvents=[];
  const trace=createGenerationTrace({generationId,scope:'backend',sink:event=>traceEvents.push(event)});
  trace.record('image','image.generate','completed',{metadata:{
    image_count:1,private_url:'https://private.invalid/image',authorization:'secret',
  }});
  await repository.appendEvents({generationId,ownerId,events:traceEvents});
  await repository.appendEvents({generationId,ownerId,events:traceEvents});
  assert.equal(db.events.size,1);
  const stored=[...db.events.values()][0];
  assert.equal(stored.generation_id,generationId);
  assert.deepEqual(stored.safe_metadata,{image_count:1});
  assert.equal('private_url' in stored.safe_metadata,false);
  assert.equal('authorization' in stored.safe_metadata,false);
});

test('realistic trace batch retains direct generation metadata and old events',async()=>{
  const db=createMemorySupabase(), generationId=createGenerationId();
  const repository=createGenerationJobsRepository(db,'owner-a');
  await repository.reserve({generationId,ownerId:'owner-a',plannerMode:'direct'});
  const events=[];
  const trace=createGenerationTrace({generationId,scope:'backend',sink:event=>events.push(event)});
  trace.record('prompt','prompt.compile','completed',{metadata:{prompt_version:'v3',material_prompt_version:'v1'}});
  trace.record('image','image.base_selected','completed',{metadata:{base_image_path:'/images/space-bases/studio.png',base_image_sha256:'a'.repeat(64),space_type:'studio'}});
  trace.record('image','image.provider','completed',{metadata:{model:'qwen-image-2.1-turbo',reasoning_tokens:4,image_count:1}});
  trace.record('response','response.sent','completed',{metadata:{response_status:200}});
  await repository.appendEvents({generationId,ownerId:'owner-a',events});
  assert.equal(db.events.size,4);
  assert.equal([...db.events.values()][0].safe_metadata.material_prompt_version,'v1');
  assert.equal([...db.events.values()][2].safe_metadata.reasoning_tokens,4);
  const sql=readFileSync(new URL('../../supabase/migrations/202611180001_generation_trace_metadata.sql',import.meta.url),'utf8');
  for(const field of ['prompt_version','material_prompt_version','reasoning_tokens','base_image_path','base_image_sha256','space_type','response_status']) assert.ok(sql.includes(`'${field}'`),field);
  assert.match(sql,/create or replace function public\.generation_metadata_is_safe/i);
  assert.doesNotMatch(sql,/drop constraint/i);
});

test('storage retry events keep the generation ID and use only the supplied attempt ID', async () => {
  const ownerId='owner-a';
  const generationId=createGenerationId();
  const attemptId=createGenerationId();
  const db=createMemorySupabase({ownerId});
  const repository=createGenerationJobsRepository(db,ownerId);
  await repository.reserve({generationId,ownerId,plannerMode:'direct'});
  const events=[];
  createGenerationTrace({generationId,scope:'frontend',attemptId,sink:event=>events.push(event)})
    .record('persistence_retry','persistence_retry.run','completed',{metadata:{attempt_kind:'storage_only'}});
  await repository.appendEvents({generationId,ownerId,events});
  const stored=[...db.events.values()][0];
  assert.equal(stored.generation_id,generationId);
  assert.equal(stored.attempt_id,attemptId);
  assert.equal(stored.safe_metadata.attempt_kind,'storage_only');
});

test('History version linkage is idempotent and separate from generation and attempt IDs', async () => {
  const ownerId='owner-a';
  const generationId=createGenerationId();
  const historyVersionId=createGenerationId();
  const db=createMemorySupabase({ownerId});
  const repository=createGenerationJobsRepository(db,ownerId);
  await repository.reserve({generationId,ownerId,plannerMode:'direct'});
  await assert.rejects(repository.markSaved({generationId,ownerId,historyVersionId}),/UNRESOLVED_GENERATION_CANNOT_BE_SAVED/);
  assert.equal(db.jobs.get(generationId).status,'running');
  assert.deepEqual(await repository.markSaved({generationId,ownerId,historyVersionId,providerCompleted:true}),{saved:true});
  assert.deepEqual(await repository.linkHistoryVersion({generationId,ownerId,historyVersionId}),{linked:true});
  await assert.rejects(
    repository.linkHistoryVersion({generationId,ownerId,historyVersionId:createGenerationId()}),
    /HISTORY_VERSION_ALREADY_LINKED/,
  );
  assert.equal(db.jobs.get(generationId).status,'saved');
});

test('job status transitions distinguish generated image, failed cloud save, and saved history', async () => {
  const ownerId='owner-a';
  const generationId=createGenerationId();
  const repository=createGenerationJobsRepository(createMemorySupabase({ownerId}),ownerId);
  await repository.reserve({generationId,ownerId,plannerMode:'direct'});
  await repository.transition({generationId,ownerId,status:'image_generated'});
  await repository.transition({generationId,ownerId,status:'save_failed',errorCode:'STORAGE_UPLOAD_FAILED'});
  await repository.transition({generationId,ownerId,status:'saved'});
  await assert.rejects(
    repository.transition({generationId,ownerId,status:'failed',errorCode:'GENERATION_FAILED'}),
    /INVALID_GENERATION_JOB_TRANSITION/,
  );
});

test('uncertain provider outcomes are terminal and cannot be changed into saved results',async()=>{
  const ownerId='owner-a';
  const generationId=createGenerationId();
  const db=createMemorySupabase({ownerId});
  const repository=createGenerationJobsRepository(db,ownerId);
  await repository.reserve({generationId,ownerId,plannerMode:'direct'});
  await repository.transition({generationId,ownerId,status:'needs_review',errorCode:'IMAGE_RESULT_UNKNOWN'});
  assert.equal(db.jobs.get(generationId).completed_at!==undefined,true);
  await assert.rejects(
    repository.markSaved({generationId,ownerId,historyVersionId:createGenerationId()}),
    /UNRESOLVED_GENERATION_CANNOT_BE_SAVED/,
  );
  await assert.rejects(
    repository.transition({generationId,ownerId,status:'running'}),
    /INVALID_GENERATION_JOB_TRANSITION/,
  );
});

test('owner checks prevent cross-owner reads and writes in repository operations', async () => {
  const generationId=createGenerationId();
  const backing={jobs:new Map(),events:new Map()};
  const ownerA=createGenerationJobsRepository(createMemorySupabase({ownerId:'owner-a',backing}),'owner-a');
  const ownerB=createGenerationJobsRepository(createMemorySupabase({ownerId:'owner-b',backing}),'owner-b');
  await ownerA.reserve({generationId,ownerId:'owner-a',plannerMode:'direct'});
  const other=await ownerB.reserve({generationId,ownerId:'owner-b',plannerMode:'direct'});
  assert.equal(other.reserved,false);
  assert.deepEqual(await ownerB.transition({generationId,ownerId:'owner-b',status:'failed',errorCode:'DENIED'}),{updated:false});
});

test('authenticated SQL permissions are read-only and service role owns writes', () => {
  const migration=readFileSync(new URL('../../supabase/migrations/202610260001_generation_jobs.sql',import.meta.url),'utf8');
  assert.match(migration,/alter table public\.generation_jobs enable row level security/i);
  assert.match(migration,/alter table public\.generation_events enable row level security/i);
  assert.match(migration,/owner_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration,/create policy generation_jobs_owner_select on public\.generation_jobs\s+for select to authenticated/i);
  assert.match(migration,/create policy generation_events_owner_select on public\.generation_events\s+for select to authenticated/i);
  assert.doesNotMatch(migration,/create policy generation_(?:jobs|events)_owner_(?:insert|update|delete)/i);
  assert.match(migration,/revoke all on public\.generation_jobs, public\.generation_events from public, anon, authenticated/i);
  assert.match(migration,/grant select on public\.generation_jobs, public\.generation_events to authenticated/i);
  assert.match(migration,/grant select, insert, update, delete on public\.generation_jobs to service_role/i);
  assert.match(migration,/grant select, insert, update, delete on public\.generation_events to service_role/i);
  assert.match(migration,/revoke all on function public\.generation_metadata_is_safe\(jsonb\) from public, anon, authenticated/i);
  assert.match(migration,/generation_id, owner_id/i);
  assert.match(migration,/history_version_id uuid unique references public\.space_generations/i);
  assert.match(migration,/generation_metadata_is_safe/i);
});

test('repository binds every write to its authenticated owner and verifies event parent ownership', async () => {
  const ownerId='owner-a';
  const generationId=createGenerationId();
  const db=createMemorySupabase({ownerId});
  const repository=createGenerationJobsRepository(db,ownerId);
  await assert.rejects(
    repository.reserve({generationId,ownerId:'owner-b',plannerMode:'direct'}),
    /GENERATION_JOB_OWNER_MISMATCH/,
  );
  assert.throws(
    () => createGenerationJobsRepository(db),
    /GENERATION_JOB_OWNER_REQUIRED/,
  );
  await repository.reserve({generationId,ownerId,plannerMode:'direct'});
  const unownedGenerationId=createGenerationId();
  await assert.rejects(
    repository.appendEvents({generationId:unownedGenerationId,ownerId,events:[{
      generation_id:unownedGenerationId,event_id:createGenerationId(),attempt_id:null,
      timestamp:new Date().toISOString(),scope:'backend',stage:'generation',
      event_type:'generation.started',status:'started',duration_ms:null,error_code:null,metadata:{},
    }]}),
    /GENERATION_JOB_NOT_OWNED/,
  );
});

test('frontend trace API rejects backend events before invoking the repository', () => {
  const route=readFileSync(new URL('../../app/api/generation-jobs/events/route.js',import.meta.url),'utf8');
  assert.match(route,/parsed\.data\.scope !== 'frontend'/);
  assert.match(route,/createVerifiedGenerationJobsRepository\(user\.id\)/);
});
