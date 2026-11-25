// Accepts the installed module entry point and opens a fresh, memory-only PostgreSQL instance.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGenerationTrace} from '../features/exploration/generationTrace.js';

const modulePath=process.argv[2];
if (!modulePath) throw new Error('Pass the path to a local @electric-sql/pglite entry point.');
const {PGlite}=await import(pathToFileURL(modulePath).href);
const pg=new PGlite();
const owner=randomUUID(), other=randomUUID(), generationId=randomUUID();
try {
  await pg.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table public.spaces(id uuid primary key, owner_id uuid);
    create table public.space_generations(id uuid primary key, space_id uuid references public.spaces);
  `);
  const apply=async file=>pg.exec(await readFile(new URL(`../supabase/migrations/${file}.sql`,import.meta.url),'utf8'));
  await apply('202610260001_generation_jobs');
  await apply('202611110001_direct_generation_planner_mode');
  await pg.query('insert into auth.users values ($1), ($2)',[owner,other]);
  await pg.query("insert into generation_jobs (owner_id,generation_id,planner_mode) values ($1,$2,'direct')",[owner,generationId]);

  async function insert(events,ownerId=owner) {
    return pg.query(`
      insert into generation_events(event_id,generation_id,owner_id,attempt_id,scope,stage,event_type,status,duration_ms,error_code,safe_metadata,timestamp)
      select e.event_id,e.generation_id,$2,e.attempt_id,e.scope,e.stage,e.event_type,e.status,e.duration_ms,e.error_code,e.metadata,e.timestamp
      from jsonb_to_recordset($1::jsonb) e(event_id uuid,generation_id uuid,attempt_id uuid,scope text,stage text,event_type text,status text,
        duration_ms double precision,error_code text,metadata jsonb,timestamp timestamptz)
      on conflict (event_id) do nothing
    `,[JSON.stringify(events),ownerId]);
  }
  const events=[];
  const trace=createGenerationTrace({scope:'backend',generationId,sink:event=>events.push(event)});
  trace.record('image','image.provider','completed',{metadata:{model:'qwen-image-2.1-turbo',image_count:1}});
  await pg.exec('set role service_role');
  await insert(events);
  await pg.exec('reset role');
  await apply('202611180001_generation_trace_metadata');
  await apply('202611180002_generation_usage_metadata');

  trace.record('prompt','prompt.compile','completed',{metadata:{
    prompt_version:'v3',material_prompt_version:'v1',input_hash:'a'.repeat(64),configuration_hash:'b'.repeat(64),
  }});
  trace.record('image','image.base_selected','completed',{metadata:{base_image_path:'/images/space-bases/studio.png',space_type:'studio'}});
  trace.record('image','image.provider','completed',{metadata:{
    provider_region:'ap-southeast-1',reported_image_count:1,input_tokens:5,reasoning_tokens:2,
  }});
  createGenerationTrace({scope:'frontend',generationId,sink:event=>events.push(event)})
    .record('frontend_result','experience.image_visible','completed',{durationMs:1432});
  await pg.exec('set role service_role');
  await insert(events);
  await insert(events);
  assert.equal((await pg.query('select count(*)::integer as n from generation_events')).rows[0].n,5);
  for (const metadata of [{raw_prompt:'secret'},{reported_image_count:1.5},{provider_region:'https://host'},
    {input_hash:'nope'},{material_prompt_version:12},{base_image_path:'/private/secret'},{reasoning_tokens:'2'},[]]) {
    await assert.rejects(insert([{...events[0],event_id:randomUUID(),metadata}]),{code:'23514'});
  }
  await assert.rejects(insert([{...events[0],event_id:randomUUID()}],other),{code:'23503'});

  await pg.exec('reset role; set role authenticated');
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  assert.equal((await pg.query('select count(*)::integer as n from generation_events')).rows[0].n,5);
  await assert.rejects(insert([{...events[0],event_id:randomUUID()}]),{code:'42501'});
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.equal((await pg.query('select count(*)::integer as n from generation_events')).rows[0].n,0);
  await pg.exec('reset role; set role anon');
  await assert.rejects(pg.query('select * from generation_events'),{code:'42501'});
  console.log('PASS: isolated PostgreSQL metadata constraints, mixed batch, historical row, duplicate and owner RLS.');
} finally {
  await pg.close();
}
