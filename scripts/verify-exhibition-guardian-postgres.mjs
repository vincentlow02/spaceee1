// This verifier only connects to a named, disposable loopback PostgreSQL cluster.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const port=Number(process.env.SPACEEE_TEST_PG_PORT);
const entry=process.env.SPACEEE_TEST_PG_CLIENT;
assert.ok(entry && Number.isInteger(port) && port>=1024 && port!==5432 && port<=65535);
const {default:pg}=await import(pathToFileURL(entry).href);
const database=`spaceee_guardian_${randomUUID().replaceAll('-','')}`;
const owner=randomUUID();
const controller='a'.repeat(64), replacement='b'.repeat(64);
const connect=async(db=database)=>{
  const client=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:db,statement_timeout:10000});
  await client.connect();
  assert.equal((await client.query('show cluster_name')).rows[0].cluster_name,'spaceee-p1-test');
  return client;
};
const initial=await connect('postgres');
try {await initial.query(`create database ${database}`);}
finally {await initial.end();}
const admin=await connect();
const first=await connect();
const second=await connect();
const sql=(client,text,...values)=>client.query(text,values);
const value=async(client,text,...values)=>(await sql(client,text,...values)).rows[0]?.value;
const statement=(name,count)=>`select public.${name}(${Array.from({length:count},(_,i)=>'$'+(i+1)).join(',')}) as value`;
const rpc=(client,name,...args)=>value(client,statement(name,args.length),...args);
const runtimeVersion=()=>value(admin,'select updated_at::text as value from public.exhibition_runtime where id');
const resume=async(client,version)=>rpc(client,'resume_guarded_exhibition_runtime',owner,version??await runtimeVersion());
const updateBudget=(client,version,daily,total,approval='fixture_budget_approval')=>
  rpc(client,'update_guarded_exhibition_budget',owner,version,daily,total,approval);
const migration=async name=>admin.query(await readFile(new URL(`../supabase/migrations/${name}.sql`,import.meta.url),'utf8'));
const selection={stage:'selection',spaceType:null,materialIds:[],generationStatus:'idle',generationId:null};
const ids=['jute','cork','wool-felt-01'];
const materials={stage:'materials',spaceType:'studio',materialIds:ids,generationStatus:'idle',generationId:null};
const model='qwen-image-2.1-turbo';

try {
  await admin.query(`
    do $$ begin
      if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
      if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
      if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
    end $$;
    create schema auth;
    create schema storage;
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select current_user::text$$;
    create table auth.users(id uuid primary key);
    create table public.spaces(id uuid primary key,owner_id uuid);
    create table public.space_generations(id uuid primary key,space_id uuid references public.spaces);
    alter table public.space_generations enable row level security;
    insert into auth.users values ('${owner}');
  `);
  for (const name of ['202610260001_generation_jobs','202610260002_generation_queue',
    '202611050001_generation_lifecycle_controls','202611110001_direct_generation_planner_mode',
    '202611170001_exhibition_generation_reservation','202611170002_abandon_exhibition_generation',
    '202611200001_exhibition_remote_session','202611210001_exhibition_preview_first',
    '202611220001_exhibition_safe_abandonment','202611250001_exhibition_experience',
    '202611250002_exhibition_controller','202611250003_exhibition_guardian',
    '202611250004_exhibition_api_admission','202611250005_exhibition_runtime',
    '202611250006_exhibition_dashboard_events','202611250007_exhibition_runtime_recovery',
    '202611250009_exhibition_budget_operator','202612090001_exhibition_unconfirmed_settle',
    '202612090002_exhibition_manual_runtime_admission']) await migration(name);
  await first.query('set role service_role');
  await second.query('set role service_role');

  const preexisting=randomUUID();
  assert.equal(await rpc(first,'reserve_exhibition_generation',preexisting,owner,'direct'),'reserved');
  await assert.rejects(rpc(admin,'provision_exhibition_guardian',owner,new Date(Date.now()-60_000),
    new Date(Date.now()+3600_000),2,3,1),/Resolve outstanding/);
  assert.equal(await rpc(first,'begin_exhibition_provider_request',preexisting,owner),true);
  await sql(admin,"update public.generation_jobs set status='failed',error_code='FIXTURE_FAILURE' where generation_id=$1",preexisting);
  await sql(admin,"insert into public.space_generation_budget_exemptions(user_id,reason) values($1,'test exemption')",owner);
  await rpc(admin,'provision_exhibition_guardian',owner,new Date(Date.now()-60_000),new Date(Date.now()+3600_000),2,3,1);
  await assert.rejects(rpc(first,'reserve_exhibition_generation',randomUUID(),owner,'direct'),/must use the Guardian/);
  const pair=await rpc(first,'issue_guarded_exhibition_pairing',owner,'c'.repeat(64));
  assert.equal(await rpc(first,'claim_guarded_exhibition_pairing','c'.repeat(64),'d'.repeat(64)),pair.sessionId);
  assert.equal(await rpc(first,'claim_guarded_exhibition_pairing','c'.repeat(64),'e'.repeat(64)),null);
  await assert.rejects(sql(first,"update public.exhibition_remote_session set state='{}'"),/must use the Guardian/);
  await assert.rejects(sql(first,'update public.exhibition_remote_session set display_hash=null'),/must use the Guardian/);
  console.log('PASS old runtime is compatible before activation, fenced after activation, and pairing remains single-use');

  let revision=pair.revision;
  let experience=null;
  const apply=async(state,end=false)=>{
    const result=await rpc(first,'apply_controlled_exhibition_state',owner,controller,pair.sessionId,revision,
      experience,state,end);
    if (result.status==='ok') {revision=result.revision;experience=result.experienceId;}
    return result;
  };
  assert.equal((await apply(materials)).status,'unauthorized');
  assert.equal(await rpc(first,'manage_exhibition_device',owner,'authorize_controller',controller),true);
  assert.equal((await apply(materials)).status,'stopped');
  assert.equal(await rpc(first,'set_exhibition_runtime_mode',owner,'running'),false);
  assert.equal(await resume(first),true);
  const browse=await apply({...selection,featuredSpace:'studio'});
  assert.ok(browse.experienceId);
  assert.equal((await apply(selection,true)).experienceId,null);
  assert.equal(await value(admin,'select status as value from public.exhibition_experiences where experience_id=$1',browse.experienceId),'exited');
  assert.equal((await apply(materials)).status,'ok');
  const firstExperience=experience;
  const generation=randomUUID();
  const generationState={...materials,stage:'generation',generationStatus:'generating',generationId:generation};
  assert.equal((await apply({...generationState,spaceType:'bedroom'})).status,'invalid');
  assert.equal((await apply({...generationState,stage:'result',generationStatus:'preview_ready'})).status,'invalid');
  assert.equal((await rpc(first,'apply_controlled_exhibition_state',owner,controller,pair.sessionId,revision,
    browse.experienceId,selection,true)).status,'conflict');
  assert.equal((await apply(generationState)).status,'ok');
  console.log('PASS browse-only history, legal transitions, snapshot match, and old experience rejection');

  const args=(id=generation,exp=experience,hash=controller,materialIds=ids)=>
    [owner,hash,pair.sessionId,exp,id,'studio',JSON.stringify(materialIds)];
  const reserve=(client,...argsList)=>rpc(client,'reserve_guarded_exhibition_generation',...argsList);
  const admit=(client,...argsList)=>rpc(client,'admit_guarded_exhibition_attempt',...argsList,model,randomUUID());
  assert.equal(await reserve(first,...args(generation,experience,replacement)),'unauthorized');
  assert.equal(await reserve(first,...args(generation,experience,controller,[...ids].reverse())),'stale');
  const competingGeneration=randomUUID();
  const distinctReservations=await Promise.all([reserve(first,...args()),reserve(second,...args(competingGeneration))]);
  assert.deepEqual(distinctReservations,['reserved','stale']);
  assert.equal(await value(admin,'select count(*)::int as value from public.generation_jobs where generation_id=$1',competingGeneration),0);
  const duplicates=await Promise.all([reserve(first,...args()),reserve(second,...args())]);
  assert.deepEqual(duplicates,['duplicate','duplicate']);
  assert.equal(await rpc(first,'begin_exhibition_provider_request',generation,owner),false);
  await assert.rejects(rpc(first,'dismiss_exhibition_generation',generation,owner),/must use the Guardian/);
  assert.equal(await rpc(first,'set_exhibition_runtime_mode',owner,'paused'),true);
  assert.equal((await admit(second,...args())).status,'paused');
  assert.equal(await resume(first),true);
  // Manual runtime: an expired provision window must not block running-mode admit.
  await sql(admin,"update public.exhibition_runtime set starts_at=now()-interval '2 days', ends_at=now()-interval '1 day'");

  // Prove the attempt insertion and dispatch marker are one transaction.
  await admin.query(`alter table public.exhibition_api_attempts add constraint fixture_reject_write check (false)`);
  await assert.rejects(admit(first,...args()),/fixture_reject_write/);
  assert.equal(await value(admin,'select provider_started_at as value from public.generation_jobs where generation_id=$1',generation),null);
  await admin.query('alter table public.exhibition_api_attempts drop constraint fixture_reject_write');
  const admissions=await Promise.all([admit(first,...args()),admit(second,...args())]);
  assert.deepEqual(admissions.map(x=>x.status).sort(),['admitted','duplicate']);
  const firstAttempt=admissions.find(x=>x.attemptId).attemptId;
  assert.equal(await rpc(first,'finish_guarded_exhibition_attempt',firstAttempt,generation,'completed','fixture',
    {image_count:1,reported_image_count:1,arbitrary:'discard'},true,null),true);
  const preview=(id,exp)=>first.query(
    'select * from public.publish_guarded_exhibition_preview($1,$2,$3,$4,$5,$6,$7)',
    [pair.sessionId,owner,id,'https://fixture.invalid/generated','studio',ids,exp]);
  await preview(generation,experience);
  assert.equal((await apply({...generationState,stage:'result',generationStatus:'preview_ready'})).status,'ok');
  await apply(selection,true);
  assert.equal(await value(admin,'select status as value from public.exhibition_experiences where experience_id=$1',firstExperience),'completed');
  await assert.rejects(preview(generation,firstExperience),/cannot publish/);
  assert.equal(await value(admin,'select usage as value from public.exhibition_api_attempts where attempt_id=$1',firstAttempt).then(x=>x.arbitrary),undefined);
  console.log('PASS concurrent admission, single durable attempt, critical-write rollback, preview release and late publication fence');

  async function enter() {
    const id=randomUUID();
    assert.equal((await apply(materials)).status,'ok');
    assert.equal((await apply({...generationState,generationId:id})).status,'ok');
    assert.equal(await reserve(first,...args(id)),'reserved');
    return id;
  }
  console.log('PASS expired provision window does not gate running-mode admit');

  const timedOut=await enter();
  const timeoutAttempt=await admit(first,...args(timedOut));
  assert.equal(timeoutAttempt.status,'admitted');
  assert.equal(await rpc(first,'finish_guarded_exhibition_attempt',timeoutAttempt.attemptId,timedOut,'unknown',null,{},false,'QWEN_TIMEOUT'),true);
  assert.equal(await rpc(first,'finish_guarded_exhibition_attempt',timeoutAttempt.attemptId,timedOut,'unknown',null,{},false,'QWEN_TIMEOUT'),true);
  await sql(first,"update public.generation_jobs set status='needs_review',error_code='QWEN_TIMEOUT' where generation_id=$1",timedOut);
  assert.equal(await value(admin,"select exhibition_release->>'reason' as value from public.generation_jobs where generation_id=$1",timedOut),'provider_unconfirmed');
  assert.equal(await value(admin,'select cost_status as value from public.exhibition_api_attempts where generation_id=$1',timedOut),'unknown');
  assert.equal(await value(admin,'select reserved_cost_micros::int as value from public.exhibition_api_attempts where generation_id=$1',timedOut),1);
  await apply(selection,true);
  assert.equal((await apply(materials)).status,'ok');
  const held=randomUUID();
  assert.equal((await apply({...generationState,generationId:held})).status,'ok');
  // Settled unknown frees occupancy for a different generation_id; same id stays non-repayable.
  assert.equal(await reserve(first,...args(held)),'reserved');
  assert.equal(await reserve(first,...args(timedOut)),'duplicate');
  // Leave held dispatched to prove in-flight attempts still occupy the exhibition.
  const heldAttempt=await admit(first,...args(held));
  assert.equal(heldAttempt.status,'admitted');
  const contender=randomUUID();
  assert.equal((await apply({...generationState,generationId:contender})).status,'ok');
  assert.equal(await reserve(first,...args(contender)),'occupied');
  // Admit-time dual gate: prove admit rejects independently of reserve by
  // installing a reserved-shaped probe job while held stays dispatched.
  const admitProbe=randomUUID();
  assert.equal((await apply({...generationState,generationId:admitProbe})).status,'ok');
  assert.equal(await reserve(first,...args(admitProbe)),'occupied');
  await sql(admin,"select set_config('spaceee.guardian_reserve','on',true)");
  await sql(admin,
    'insert into public.generation_jobs(generation_id,owner_id,planner_mode,status,experience_id) values($1,$2,$3,$4,$5)',
    admitProbe,owner,'direct','running',experience);
  assert.equal((await admit(first,...args(admitProbe))).status,'occupied');
  await sql(admin,
    `update public.generation_jobs
       set abandoned_at=clock_timestamp(),
           exhibition_release=jsonb_build_object('reason','dismissed_before_reservation','released_at',clock_timestamp())
     where generation_id=$1`,
    admitProbe);
  await apply(selection,true);
  const inspected=await value(admin,'select updated_at::text as value from public.generation_jobs where generation_id=$1',held);
  assert.equal(await rpc(admin,'release_reviewed_exhibition_generation',held,inspected,'Fixture upstream and server confirmed ended'),false);
  await rpc(first,'set_exhibition_runtime_mode',owner,'paused');
  assert.equal(await rpc(admin,'review_guarded_exhibition_dispatch',owner,held,heldAttempt.attemptId,inspected,'fixture_ended_001'),true);
  assert.equal(await resume(first),true);
  assert.equal((await apply(materials)).status,'ok');
  assert.equal((await apply({...generationState,generationId:contender})).status,'ok');
  assert.equal(await reserve(first,...args(contender)),'reserved');
  const budgetRace=await Promise.all([admit(first,...args(contender)),admit(second,...args(contender))]);
  assert.deepEqual(budgetRace.map(x=>x.status),['budget','budget']);
  const runningVersion=await runtimeVersion();
  assert.equal(await updateBudget(admin,runningVersion,3,2),'pause_required');
  assert.equal(await updateBudget(admin,runningVersion,-1,2),'invalid');
  assert.equal(await updateBudget(admin,runningVersion,3,2,'short'),'invalid');
  await assert.rejects(updateBudget(first,runningVersion,3,2),/permission denied/);
  assert.equal(await rpc(first,'set_exhibition_runtime_mode',owner,'paused'),true);
  const pausedVersion=await runtimeVersion();
  assert.equal(await updateBudget(admin,pausedVersion,2,3),'unchanged');
  await admin.query("alter table public.exhibition_dashboard_events add constraint fixture_reject_budget_audit check (event_type<>'budget_limits_changed') not valid");
  await assert.rejects(updateBudget(admin,pausedVersion,3,2),/fixture_reject_budget_audit/);
  assert.equal(await runtimeVersion(),pausedVersion);
  assert.equal(await value(admin,'select exhibition_limit_micros::int as value from public.exhibition_runtime where id'),3);
  await admin.query('alter table public.exhibition_dashboard_events drop constraint fixture_reject_budget_audit');

  await admin.query('begin');
  assert.equal(await updateBudget(admin,pausedVersion,3,2),'updated');
  const staleResume=resume(second,pausedVersion);
  await admin.query('commit');
  assert.equal(await staleResume,false);
  assert.equal(await updateBudget(admin,pausedVersion,3,3),'stale');
  const budgetAudits=(await admin.query("select payload from public.exhibition_dashboard_events where event_type='budget_limits_changed'")).rows;
  assert.equal(budgetAudits.length,1);
  assert.deepEqual(budgetAudits[0].payload,{dailyLimitMicros:3,exhibitionLimitMicros:2,
    previousDailyLimitMicros:2,previousExhibitionLimitMicros:3,reference:'fixture_budget_approval',operator:'postgres'});
  assert.equal(await value(admin,'select reserved_cost_micros::int as value from public.exhibition_api_attempts where generation_id=$1',timedOut),1);
  assert.equal(await value(admin,'select cost_status as value from public.exhibition_api_attempts where generation_id=$1',timedOut),'unknown');
  assert.equal(await resume(first),true);
  assert.equal((await admit(first,...args(contender))).status,'budget');
  assert.equal(await rpc(first,'set_exhibition_runtime_mode',owner,'paused'),true);
  assert.equal(await updateBudget(admin,await runtimeVersion(),3,3),'updated');
  assert.equal(await resume(first),true);
  console.log('PASS operator budgets: pause required, stale update/resume rejected, audit atomic, unknown charge reserved');

  const oldRuntimeVersion=await runtimeVersion();
  await first.query('begin');
  assert.equal(await rpc(first,'set_exhibition_runtime_mode',owner,'stopped'),true);
  const stoppedAdmit=admit(second,...args(contender));
  await first.query('commit');
  assert.equal((await stoppedAdmit).status,'paused');
  assert.equal(await resume(second,oldRuntimeVersion),false);
  assert.equal(await rpc(second,'set_exhibition_runtime_mode',owner,'paused'),true);
  assert.equal(await value(admin,'select mode as value from public.exhibition_runtime where id'),'stopped');
  assert.equal(await value(admin,'select status as value from public.generation_jobs where generation_id=$1',contender),'failed');
  assert.equal(await value(admin,'select count(*)::int as value from public.exhibition_api_attempts'),2);
  // late-reject path: elevate caps so a completed attempt can be occupancy-released without publish.
  await rpc(first,'set_exhibition_runtime_mode',owner,'paused');
  assert.equal(await updateBudget(admin,await runtimeVersion(),20,20),'updated');
  assert.equal(await resume(first),true);
  const lateId=await enter();
  const lateAttempt=await admit(first,...args(lateId));
  assert.equal(lateAttempt.status,'admitted');
  assert.equal(await rpc(first,'finish_guarded_exhibition_attempt',lateAttempt.attemptId,lateId,'completed',
    'fixture-late',{image_count:1,reported_image_count:1},true,null),true);
  assert.equal(await rpc(first,'release_guarded_exhibition_occupancy',lateId,'provider_late_rejected'),true);
  assert.equal(await value(admin,"select exhibition_release->>'reason' as value from public.generation_jobs where generation_id=$1",lateId),'provider_late_rejected');
  await assert.rejects(preview(lateId,experience),/cannot publish/);
  console.log('PASS provider_late_rejected frees occupancy without publishing');
  const afterStop=(await admin.query('select revision,experience_id from public.exhibition_remote_session')).rows[0];
  revision=Number(afterStop.revision);experience=afterStop.experience_id;
  assert.equal(await resume(first),true);
  await apply(materials);
  const expiredExperience=experience;
  await sql(admin,"update public.exhibition_experiences set expires_at=now()-interval '1 second' where experience_id=$1",experience);
  assert.equal(await rpc(first,'expire_controlled_exhibition_state',owner,replacement,pair.sessionId),false);
  assert.equal(await rpc(first,'expire_controlled_exhibition_state',owner,controller,pair.sessionId),true);
  assert.equal(await value(admin,'select status as value from public.exhibition_experiences where experience_id=$1',expiredExperience),'expired');
  revision=Number(await value(admin,'select revision as value from public.exhibition_remote_session'));
  experience=null;
  const dispatched=await enter();
  const dispatchedExperience=experience;
  const runningAttempt=await admit(first,...args(dispatched));
  assert.equal(runningAttempt.status,'admitted');
  await rpc(second,'set_exhibition_runtime_mode',owner,'stopped');
  assert.equal(await rpc(first,'finish_guarded_exhibition_attempt',runningAttempt.attemptId,dispatched,
    'completed','fixture-after-stop',{image_count:1,reported_image_count:1},true,null),true);
  await assert.rejects(preview(dispatched,dispatchedExperience),/cannot publish/);
  assert.equal(await value(admin,'select cost_status as value from public.exhibition_api_attempts where generation_id=$1',dispatched),'estimated');
  await rpc(first,'manage_exhibition_device',owner,'authorize_controller',replacement);
  assert.equal(await rpc(first,'exhibition_controller_authorized',owner,controller),false);
  assert.equal(await rpc(first,'exhibition_controller_authorized',owner,replacement),true);
  await admin.query("update public.exhibition_runtime set controller_expires_at=now()-interval '1 second'");
  assert.equal(await rpc(first,'exhibition_controller_authorized',owner,replacement),false);
  await rpc(first,'manage_exhibition_device',owner,'revoke_display',null);
  assert.equal(await value(admin,'select display_hash as value from public.exhibition_remote_session'),null);
  await first.query('set role authenticated');
  await assert.rejects(first.query('select * from public.exhibition_api_attempts'),/permission denied/);
  await assert.rejects(resume(first),/permission denied/);
  await assert.rejects(updateBudget(first,await runtimeVersion(),3,3),/permission denied/);
  await first.query('set role anon');
  await assert.rejects(updateBudget(first,await runtimeVersion(),3,3),/permission denied/);
  console.log('PASS unknown outcome remains charged against both caps, exemption fenced, and stale resume cannot override stop');
  console.log(`Verified isolated PostgreSQL ${database}; database retained in local fixture cluster for inspection.`);
} finally {
  await Promise.all([admin.end(),first.end(),second.end()]);
}
