// Runs in a disposable, in-memory PostgreSQL instance. No URLs or remote credentials are read.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {displayBroadcastTopic} from '../features/exhibition/displayBroadcast.js';
import {normalizeDashboard} from '../features/exhibition/dashboardRecords.js';

assert.ok(process.env.SPACEEE_PGLITE_ENTRY,'Provide the local PGlite module path');
const {PGlite}=await import(pathToFileURL(process.env.SPACEEE_PGLITE_ENTRY).href);
const db=await PGlite.create();
const [owner,session,generation,experience,visitor,space,savedVersion]=Array.from({length:7},()=>randomUUID());
const query=async(sql,...args)=>(await db.query(sql,args)).rows;
const {runtimeMigrations}=JSON.parse(await readFile(new URL('../supabase/exhibition-release-manifest.json',import.meta.url),'utf8'));
const selection={stage:'selection',spaceType:null,materialIds:[],generationStatus:'idle',generationId:null};
const materials={stage:'materials',spaceType:'studio',materialIds:['jute','cork'],generationStatus:'idle',generationId:null,
  materialSlots:[{materialId:'jute',source:'camera'},{materialId:null,source:'camera'},{materialId:'cork',source:'library'}]};

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create schema realtime;
    create table realtime.messages(topic text not null,extension text not null);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$select current_setting('realtime.topic',true)$$;
    grant usage on schema realtime to anon,authenticated,service_role;
    grant select,insert on realtime.messages to anon,authenticated,service_role;
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as $$
      select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
    create function storage.allow_only_operation(text) returns boolean language sql stable as $$
      select current_setting('request.storage.operation',true)=$1 $$;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select current_user::text$$;
    create table auth.users(id uuid primary key);
    grant usage on schema auth,storage to anon,authenticated,service_role;
    grant select on storage.objects to anon,authenticated;
  `);
  for (const name of runtimeMigrations) await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
  await query('insert into auth.users values ($1),($2)',owner,visitor);
  await query("insert into public.spaces(id,owner_id,title,selected_materials) values ($1,$2,'Fixture','[\"jute\",\"cork\",\"wool-felt-01\"]')",space,owner);
  const imagePath=[owner,space,savedVersion].join('/');
  await query("insert into public.space_generations(id,space_id,generation_index,storage_path,snapshot) values ($1,$2,1,$3,'{}')",savedVersion,space,imagePath);
  await query("insert into storage.objects(bucket_id,name) values ('space-images',$1)",imagePath);
  assert.equal((await query("select public from storage.buckets where id='space-images'"))[0].public,false);
  await db.exec("select set_config('request.storage.operation','object.get_authenticated',false); set role anon");
  assert.equal((await query('select name from storage.objects')).length,0);
  await db.exec('reset role; set role authenticated');
  await query("select set_config('request.jwt.claim.sub',$1,false)",visitor);
  assert.equal((await query('select name from storage.objects')).length,0);
  assert.equal((await query('select id from public.space_generations')).length,0);
  await query("select set_config('request.jwt.claim.sub',$1,false)",owner);
  assert.equal((await query('select name from storage.objects'))[0].name,imagePath);
  assert.equal((await query('select id from public.space_generations'))[0].id,savedVersion);
  await db.exec('reset role');
  await query("insert into public.exhibition_remote_session(owner_id,session_id,pairing_hash,pairing_expires_at,state) values($1,$2,repeat('a',64),now(),$3::jsonb)",owner,session,selection);
  await query("insert into public.exhibition_runtime(owner_id,mode,starts_at,ends_at,daily_limit_micros,exhibition_limit_micros,attempt_cost_micros) values($1,'running',now()-interval '1 day',now()+interval '1 day',500,1000,100)",owner);
  await db.exec("select set_config('spaceee.guardian_state','on',false)");
  const displayHash='8'.repeat(64);
  const displayTopic=displayBroadcastTopic(displayHash,true);
  const expiredTopic=displayBroadcastTopic('9'.repeat(64),true);
  await query("update public.exhibition_remote_session set display_hash=$1,display_expires_at=now()+interval '1 hour'",displayHash);
  await db.exec('set role service_role');
  await query("insert into realtime.messages values ($1,'broadcast'),($1,'presence'),($2,'broadcast')",displayTopic,expiredTopic);
  await db.exec('reset role; set role anon');
  await query("select set_config('realtime.topic',$1,false)",displayTopic);
  assert.deepEqual(await query('select topic,extension from realtime.messages'),[{topic:displayTopic,extension:'broadcast'}]);
  await db.exec(`reset role;
    create policy fixture_other_feature_reads on realtime.messages for select to anon,authenticated using (true);
    create policy fixture_other_feature_writes on realtime.messages for insert to anon,authenticated with check (true)`);
  for (const role of ['anon','authenticated']) {
    await db.exec('set role '+role);
    await query("select set_config('realtime.topic',$1,false)",expiredTopic);
    assert.deepEqual(await query('select * from realtime.messages'),[]);
    await query("select set_config('realtime.topic',$1,false)",displayTopic);
    assert.deepEqual(await query('select topic,extension from realtime.messages'),[{topic:displayTopic,extension:'broadcast'}]);
    await assert.rejects(()=>query("insert into realtime.messages values ($1,'broadcast')",displayTopic),{code:'42501'});
    await query("insert into realtime.messages values ('other-feature','broadcast')");
    await db.exec('reset role');
    await query("delete from realtime.messages where topic='other-feature'");
  }
  await query("update public.exhibition_remote_session set display_expires_at=now()-interval '1 second'");
  await db.exec('set role anon');
  assert.deepEqual(await query('select * from realtime.messages'),[]);
  await db.exec('reset role');
  await query('update public.exhibition_remote_session set display_hash=null,display_expires_at=null');
  console.log('Private display Broadcast RLS passed: active pairing read, browser send denied, expiry and unrelated topic preserved.');
  await query("insert into public.exhibition_experiences(owner_id,experience_id,session_id,stage,space_type,material_ids,expires_at) values ($1,$2,$3,'materials','studio','[]',now()+interval '15 minutes')",owner,experience,session);
  await query("update public.exhibition_remote_session set experience_id=$1,state=$2::jsonb",experience,materials);
  await query("update public.exhibition_remote_session set state=$1::jsonb, revision=revision+1",materials);
  await query("update public.exhibition_experiences set stage='generation',generation_id=$1 where experience_id=$2",generation,experience);
  await query("update public.exhibition_experiences set stage='result' where experience_id=$1",experience);
  assert.equal((await query("select public.set_exhibition_runtime_mode($1,'stopped') as ok",owner))[0].ok,true);
  assert.notEqual((await query('select status from public.exhibition_experiences'))[0].status,'active');
  await query("select public.record_exhibition_souvenir_event($1,$2,$3,'souvenir_opened')",owner,randomUUID(),generation);
  await query("select public.record_exhibition_souvenir_event($1,$2,$3,'souvenir_opened')",owner,session,generation);
  await query("select public.record_exhibition_souvenir_event($1,$2,$3,'souvenir_opened')",owner,session,generation);
  await query("select public.record_exhibition_souvenir_event($1,$2,$3,'souvenir_save_triggered')",owner,session,generation);
  const events=await query('select event_type,payload from public.exhibition_dashboard_events order by id');
  for (const type of ['experience_started','space_selected','materials_changed','stage_changed','generation_requested',
    'result_available','experience_ended','runtime_mode_changed','souvenir_opened','souvenir_save_triggered',
    'display_paired','display_authorization_removed']) {
    assert.equal(events.filter(event=>event.event_type===type).length,1,type);
  }
  assert.deepEqual(events.find(event=>event.event_type==='materials_changed').payload.slotChanges,[
    {position:1,from:null,to:'jute'},{position:3,from:null,to:'cork'},
  ]);
  await db.exec('set role authenticated');
  await assert.rejects(()=>query('select event_type from public.exhibition_dashboard_events'),/permission denied/);
  await assert.rejects(()=>query("select public.record_exhibition_souvenir_event($1,$2,$3,'souvenir_opened')",owner,session,generation),/permission denied/);
  await assert.rejects(()=>query("select public.record_exhibition_heartbeat($1,$2,$3::jsonb)",owner,session,{display:'healthy'}),/permission denied/);
  await db.exec('reset role; set role service_role');
  assert.equal((await query('select count(*)::int as count from public.exhibition_dashboard_events'))[0].count,12);
  await assert.rejects(()=>query("delete from public.exhibition_dashboard_events"),/permission denied/);
  await query("select public.record_exhibition_heartbeat($1,$2,$3::jsonb)",owner,randomUUID(),{display:'healthy'});
  assert.equal((await query('select component from public.exhibition_dashboard_heartbeats')).length,0);
  await query("select public.record_exhibition_heartbeat($1,$2,$3::jsonb)",owner,session,{display:'healthy',sync:'degraded'});
  await query("select public.record_exhibition_heartbeat($1,$2,$3::jsonb)",owner,session,{display:'disconnected'});
  assert.equal((await query("select status from public.exhibition_dashboard_heartbeats where component='display'"))[0].status,'healthy');
  await db.exec("reset role; update public.exhibition_dashboard_heartbeats set seen_at=now()-interval '1 minute' where component='sync'; set role service_role");
  await query("select public.record_exhibition_heartbeat($1,$2,$3::jsonb)",owner,session,{sync:'healthy'});
  assert.equal((await query("select payload from public.exhibition_dashboard_events where event_type='component_health_changed'"))[0].payload.previousStatus,'degraded');
  console.log('PostgreSQL passed: transition events, exact slot positions, stop audit, QR dedupe, scoped/throttled health reporting, and role grants.');

  const invoke=async(name,...values)=>{
    const argumentsSql=values.map((_,index)=>'$'+(index+1)).join(',');
    return (await query('select public.'+name+'('+argumentsSql+') as result',...values))[0].result;
  };
  const controller='b'.repeat(64);
  const selected=['jute','cork','wool-felt-01'];
  const selectedState={...materials,materialSlots:undefined,materialIds:selected};
  const setMode=async mode=>mode==='running'
    ?invoke('resume_guarded_exhibition_runtime',owner,(await query('select updated_at::text as version from public.exhibition_runtime where id'))[0].version)
    :invoke('set_exhibition_runtime_mode',owner,mode);
  const args=(entry)=>[owner,controller,session,entry.experienceId,entry.generationId,'studio',selected];
  const reserve=entry=>invoke('reserve_guarded_exhibition_generation',...args(entry));
  const admit=(entry,id)=>invoke('admit_guarded_exhibition_attempt',...args(entry),'qwen-image-2.1-turbo',id);
  const reset=(entry,revision=entry.revision)=>invoke('reset_guarded_exhibition_experience',owner,session,entry.experienceId,revision);
  const complete=(entry,attempt,status)=>invoke('finish_guarded_exhibition_attempt',attempt,entry.generationId,status,
    null,status==='completed'?{image_count:1,reported_image_count:1}:{},status==='completed',
    status==='unknown'?'QWEN_TIMEOUT':null);
  const snapshot=async()=> (await query('select revision,experience_id from public.exhibition_remote_session where id'))[0];
  async function enter() {
    const prior=await snapshot();
    const selectionResult=await invoke('apply_controlled_exhibition_state',owner,controller,session,
      prior.revision,prior.experience_id,selectedState,false);
    assert.equal(selectionResult.status,'ok');
    const generationId=randomUUID();
    const next=await invoke('apply_controlled_exhibition_state',owner,controller,session,
      selectionResult.revision,selectionResult.experienceId,{...selectedState,stage:'generation',generationStatus:'generating',generationId},false);
    assert.equal(next.status,'ok');
    return {generationId,experienceId:next.experienceId,revision:next.revision};
  }

  assert.equal(await invoke('manage_exhibition_device',owner,'authorize_controller',controller),true);
  assert.equal(await setMode('running'),true);
  const acknowledged=await enter();
  assert.equal(await reserve(acknowledged),'reserved');
  const acknowledgedAttempt=randomUUID();
  assert.equal((await admit(acknowledged,acknowledgedAttempt)).status,'admitted');
  assert.equal(await reserve(acknowledged),'duplicate');
  assert.equal((await admit(acknowledged,randomUUID())).status,'duplicate');
  assert.equal(await reset(acknowledged,acknowledged.revision-1),false);
  await db.exec("reset role; alter table public.exhibition_dashboard_events add constraint reject_reset_audit check (event_type<>'experience_reset') not valid; set role service_role");
  await assert.rejects(()=>reset(acknowledged),/reject_reset_audit/);
  assert.equal((await snapshot()).experience_id,acknowledged.experienceId);
  await db.exec('reset role; alter table public.exhibition_dashboard_events drop constraint reject_reset_audit; set role service_role');
  assert.equal(await reset(acknowledged),true);
  assert.equal(await reset(acknowledged),false);
  assert.equal((await query('select mode from public.exhibition_runtime'))[0].mode,'running');
  assert.equal((await query('select status from public.exhibition_api_attempts where attempt_id=$1',acknowledgedAttempt))[0].status,'dispatched');

  const unresolved=await enter();
  assert.equal(await reserve(unresolved),'occupied');
  assert.equal(await complete(acknowledged,acknowledgedAttempt,'completed'),true);
  assert.equal(await reserve(unresolved),'reserved');
  const [reconciled]=await query('select exhibition_release from public.generation_jobs where generation_id=$1',acknowledged.generationId);
  assert.equal(reconciled.exhibition_release.reason,'provider_terminal');
  await assert.rejects(()=>query('select * from public.publish_guarded_exhibition_preview($1,$2,$3,$4,$5,$6,$7)',
    session,owner,acknowledged.generationId,'https://fixture.invalid/result','studio',selected,acknowledged.experienceId),/cannot publish/);

  const unresolvedAttempt=randomUUID();
  assert.equal((await admit(unresolved,unresolvedAttempt)).status,'admitted');
  assert.equal(await complete(unresolved,unresolvedAttempt,'unknown'),true);
  // A local terminal state alone must not imply that upstream work stopped.
  await query("update public.generation_jobs set status='failed',error_code='FIXTURE_FAILURE' where generation_id=$1",unresolved.generationId);
  assert.equal(await reset(unresolved),true);
  const contender=await enter();
  assert.equal(await reserve(contender),'occupied');
  assert.equal((await admit(contender,randomUUID())).status,'occupied');
  await assert.rejects(()=>invoke('reserve_guarded_exhibition_generation_p1',...args(contender)),/permission denied/);
  const timestamp=(await query('select updated_at::text as time from public.generation_jobs where generation_id=$1',unresolved.generationId))[0].time;
  const review=(attempt=unresolvedAttempt,proof='case_20261125_01')=>invoke('review_guarded_exhibition_dispatch',owner,unresolved.generationId,attempt,timestamp,proof);
  await assert.rejects(()=>review(),/permission denied/);
  await assert.rejects(()=>invoke('release_reviewed_exhibition_generation',unresolved.generationId,timestamp,'unverified documentation'),/permission denied/);
  assert.equal(await setMode('paused'),true);
  await db.exec('reset role');
  assert.equal(await review(randomUUID()),false);
  assert.equal(await review(unresolvedAttempt,'a link'),false);
  assert.equal(await review(),true);
  assert.equal(await review(),false);
  assert.equal((await query("select count(*)::int as count from public.exhibition_dashboard_events where event_type='provider_terminal_reviewed'"))[0].count,1);
  const [retained]=await query('select status,cost_status,reserved_cost_micros from public.exhibition_api_attempts where attempt_id=$1',unresolvedAttempt);
  assert.equal(retained.status,'unknown');
  assert.equal(retained.cost_status,'unknown');
  assert.equal(Number(retained.reserved_cost_micros),100);
  await db.exec('set role service_role');
  assert.equal(await setMode('running'),true);
  assert.equal(await reserve(contender),'reserved');
  const completedAttempt=randomUUID();
  assert.equal((await admit(contender,completedAttempt)).status,'admitted');
  assert.equal(await complete(contender,completedAttempt,'completed'),true);
  await invoke('publish_guarded_exhibition_preview',session,owner,contender.generationId,
    'https://fixture.invalid/result','studio',selected,contender.experienceId);
  const result=await invoke('apply_controlled_exhibition_state',owner,controller,session,contender.revision,
    contender.experienceId,{...selectedState,stage:'result',generationStatus:'preview_ready',generationId:contender.generationId},false);
  assert.equal(result.status,'ok');
  for (const event of ['souvenir_opened','souvenir_save_triggered','souvenir_save_triggered']) {
    await invoke('record_exhibition_souvenir_event',owner,session,contender.generationId,event);
  }
  const closed=await invoke('apply_controlled_exhibition_state',owner,controller,session,result.revision,
    contender.experienceId,selection,true);
  assert.equal(closed.status,'ok');
  assert.equal(closed.experienceId,null);
  console.log('P2 recovery passed: stale reset, audit rollback, closed-job reconciliation, fencing of unresolved dispatch, operator-only review and preserved budget exposure.');

  await db.exec('reset role');
  const archive=await db.dumpDataDir('gzip');
  const restored=await PGlite.create({loadDataDir:archive});
  try {
    const amount=await restored.query('select reserved_cost_micros from public.exhibition_api_attempts where attempt_id=$1',[unresolvedAttempt]);
    assert.equal(Number(amount.rows[0].reserved_cost_micros),100);
    assert.equal((await restored.query("select id from public.exhibition_dashboard_events where event_type='provider_terminal_reviewed'")).rows.length,1);
    assert.equal((await restored.query('select id from public.space_generations where id=$1',[savedVersion])).rows.length,1);
    const [experiences,attempts,versions,jobs,events]=await Promise.all([
      'exhibition_experiences','exhibition_api_attempts','space_generations','generation_jobs','exhibition_dashboard_events',
    ].map(async table=>(await restored.query('select * from public.'+table)).rows));
    const dashboard=normalizeDashboard({experiences,attempts,versions,jobs,events,traces:[],now:Date.now()});
    const visit=dashboard.history.find(row=>row.id===contender.experienceId);
    assert.equal(visit.status,'completed');
    assert.equal(visit.spaceId,'studio');
    assert.deepEqual(visit.materials,selected);
    assert.ok(visit.endedAt>=visit.startedAt);
    assert.equal(visit.generationStatus,'image_generated');
    assert.equal(visit.attempt.estimated,0.0001);
    assert.equal(visit.attempt.confirmed,null);
    assert.equal(visit.qr,true);
    assert.equal(visit.saved,true);
    assert.equal(visit.timeline.filter(event=>event.type==='souvenir_save_triggered').length,1);
    assert.equal(visit.sourceImageUrl,null);
    assert.ok(dashboard.history.some(row=>row.sourceImageUrl==='/api/spaces/image?version='+savedVersion));
  } finally {await restored.close();}
  console.log('Restored dashboard history passed: space, ordered materials, duration, preview outcome, cost, QR, save action and separate private artwork.');
} finally {await db.close();}
