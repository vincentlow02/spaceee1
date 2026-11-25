// Standalone integration test. Uses a disposable container or a named loopback cluster.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

const container = 'spaceee-reliability-pg';
const database = `spaceee_test_${randomUUID().replaceAll('-','')}`;
const ownerA = randomUUID(), ownerB = randomUUID();

function docker(args, sql) {
  return new Promise((resolve, reject) => {
    const process = execFile('docker', args, {timeout:20_000}, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr.trim() || error.message));
      else resolve(stdout.trim());
    });
    process.stdin.on('error', () => {});
    process.stdin.end(sql);
  });
}

const standalone=process.env.SPACEEE_TEST_PG_CLIENT;
async function localQuery(db,sql) {
  const port=Number(process.env.SPACEEE_TEST_PG_PORT);
  assert.ok(Number.isInteger(port) && port>=1024 && port<=65535 && port!==5432,'Use a dedicated loopback test port.');
  const {default:pg}=await import(pathToFileURL(standalone).href);
  const client=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:db,statement_timeout:10000});
  await client.connect();
  try {
    assert.equal((await client.query('show cluster_name')).rows[0].cluster_name,'spaceee-hardening-test');
    const result=await client.query(sql);
    const cell=value=>typeof value==='boolean' ? value?'t':'f' : value ?? '';
    return (Array.isArray(result) ? result : [result]).flatMap(result=>result.rows.map(row=>Object.values(row).map(cell).join('|'))).join('\n');
  } finally {await client.end();}
}
const psql=sql=>standalone
  ? localQuery(database,sql)
  : docker(['exec','-i',container,'psql','-XqtA','-v','ON_ERROR_STOP=1','-U','postgres','-d',database],sql);
const reserve = (id,owner=ownerA) => `select public.reserve_exhibition_generation('${id}','${owner}','direct');`;
const asService = sql => `set role service_role; ${sql}`;

async function compete(first, second, expected) {
  // Wait until the leader owns the actual advisory lock before starting the contender.
  const leader = psql(asService(`begin; ${first} select pg_sleep(1.2); commit;`));
  try {
    let acquired = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      if (await psql("select count(*) from pg_locks where locktype='advisory' and granted;") !== '0') {
        acquired = true;
        break;
      }
      await delay(25);
    }
    assert.equal(acquired,true);
    const [left,right] = await Promise.all([leader,psql(asService(second))]);
    assert.equal(left.trim(),'reserved');
    assert.equal(right,expected);
  } finally {
    await leader;
  }
}

if (standalone) await localQuery('postgres',`create database ${database}`);
else {
  assert.equal(await docker(['inspect','-f','{{.Config.Image}} {{.HostConfig.AutoRemove}} {{json .NetworkSettings.Ports}}',container]),
    'postgres:16-alpine true {"5432/tcp":null}');
  await docker(['exec',container,'createdb','-U','postgres',database]);
}
try {
  await psql(`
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
    grant select on public.space_generations to authenticated;
    create policy fixture_owner_select on public.space_generations for select to authenticated using (true);
    insert into auth.users values ('${ownerA}'),('${ownerB}');
  `);
  for (const file of [
    '202610260001_generation_jobs.sql',
    '202610260002_generation_queue.sql',
    '202611050001_generation_lifecycle_controls.sql',
    '202611110001_direct_generation_planner_mode.sql',
    '202611170001_exhibition_generation_reservation.sql',
    '202611170002_abandon_exhibition_generation.sql',
    '202611200001_exhibition_remote_session.sql',
    '202611210001_exhibition_preview_first.sql',
    '202611220001_exhibition_safe_abandonment.sql',
  ]) {
    await psql(await readFile(new URL(`../supabase/migrations/${file}`,import.meta.url),'utf8'));
  }

  // Exercise the real budget function using authenticated identities and a zero
  // quota: the operator-configured user remains exempt, another user does not.
  await psql(`insert into public.space_generation_budget_exemptions(user_id,reason) values ('${ownerA}','local admin test');
    update public.space_generation_budget_policy set global_daily_limit=0, per_user_daily_limit=0;`);
  const claim=owner=>`set role authenticated; set request.jwt.claim.sub='${owner}'; select public.claim_space_generation();`;
  for (let i=0;i<12;i++) assert.equal(await psql(claim(ownerA)),'t');
  assert.equal(await psql(claim(ownerB)),'f');
  await assert.rejects(psql(`set role authenticated; select public.claim_space_generation_budget('${ownerA}');`),/permission denied/);
  assert.equal(await psql('select count(*) from public.space_generation_budget_usage;'),'0');
  console.log('PASS authenticated exempt account bypasses quota repeatedly; other identities remain limited');

  const first=randomUUID(), second=randomUUID();
  await compete(reserve(first),reserve(second,ownerB),'occupied');
  assert.equal(await psql('select count(*) from public.generation_jobs;'),'1');
  console.log('PASS concurrent different IDs and different owners: one reservation');

  assert.equal(await psql(asService(reserve(second,ownerB))),'occupied');
  await psql(`update public.generation_jobs set status='needs_review',error_code='QWEN_TIMEOUT' where generation_id='${first}';`);
  assert.equal(await psql(asService(reserve(second,ownerB))),'occupied');
  const release = `select public.release_reviewed_exhibition_generation(generation_id,updated_at,'Local test: provider and server have terminated') from public.generation_jobs where generation_id='${first}';`;
  const denied = `select public.release_reviewed_exhibition_generation('${first}',now(),'Local test: provider and server have terminated');`;
  for (const role of ['anon','authenticated','service_role']) {
    await assert.rejects(psql(`set role ${role}; ${denied}`),/permission denied for function/);
  }
  assert.equal(await psql(release),'t');
  assert.equal(await psql(release),'f');
  assert.equal(await psql(`select exhibition_release->>'released_by' from public.generation_jobs where generation_id='${first}';`),'postgres');
  assert.equal(await psql(asService(reserve(first))),'duplicate');
  console.log('PASS active and unknown block; database operator release preserves audit and deduplication');

  assert.equal(await psql(asService(`begin; ${reserve(second,ownerB)} rollback;`)),'reserved');
  assert.equal(await psql(`select count(*) from public.generation_jobs where generation_id='${second}';`),'0');
  await assert.rejects(psql(asService(reserve(second,randomUUID()))),/foreign key constraint/);
  await compete(reserve(second,ownerB),reserve(second,ownerB),'duplicate');
  console.log('PASS rollback and failed inserts leave no reservation; concurrent same-ID retry is idempotent');

  await psql(`update public.generation_jobs set status='failed',error_code='TEST_TERMINAL' where generation_id='${second}';`);
  assert.equal(await psql(asService(reserve(randomUUID()))),'reserved');
  console.log('PASS confirmed terminal history permits a new generation');
  const current=await psql("select generation_id from public.generation_jobs where status='running' and exhibition_release is null;");
  const abandon=id=>`select public.abandon_exhibition_generation('${id}','${ownerA}');`;
  const begin=(id,owner=ownerA)=>`select public.begin_exhibition_provider_request('${id}','${owner}');`;
  for (const role of ['anon','authenticated']) await assert.rejects(psql(`set role ${role}; ${begin(current)}`),/permission denied for function/);
  assert.equal(await psql(asService(begin(current,ownerB))),'f');
  assert.equal(await psql(asService(begin(current))),'t');
  assert.equal(await psql(asService(begin(current))),'f');
  const next=randomUUID();
  const leaving=psql(asService(`begin; ${abandon(current)} select pg_sleep(0.6); commit;`));
  await delay(100);
  assert.equal(await psql(asService(reserve(next,ownerB))),'occupied');
  assert.equal((await leaving).trim(),'abandoned');
  assert.equal(await psql(asService(abandon(current))),'abandoned');
  assert.equal(await psql(asService(reserve(next,ownerB))),'occupied');
  assert.equal(await psql(asService(reserve(current))),'duplicate');
  await assert.rejects(psql(asService(`select public.abandon_exhibition_generation('${current}','${ownerB}');`)),/Generation owner mismatch/);
  await assert.rejects(psql(`insert into public.space_generations(id) values ('${current}');`),/Generation was abandoned/);
  await assert.rejects(psql(`insert into storage.objects(bucket_id,name) values ('space-images','${ownerA}/${randomUUID()}/${current}');`),/Generation was abandoned/);
  const session=randomUUID();
  await psql(`insert into public.exhibition_remote_session(owner_id,session_id,pairing_hash,pairing_expires_at)
    values('${ownerA}','${session}','${'a'.repeat(64)}',now()+interval '5 minutes');`);
  const preview=id=>`select count(*) from public.publish_exhibition_preview('${session}','${ownerA}','${id}',
    'https://dashscope-test.oss-cn-shanghai.aliyuncs.com/fixture.png','studio',array['jute','cork','wool-felt-01']);`;
  await assert.rejects(psql(asService(preview(current))),/Generation cannot publish a preview/);
  await psql(`update public.generation_jobs set status='failed',error_code='TEST_TERMINAL' where generation_id='${current}';`);
  assert.equal(await psql(asService(reserve(next,ownerB))),'reserved');
  console.log('PASS concurrent abandonment preserves the active provider hold, rejects late writes and releases on a confirmed terminal outcome');

  const early=randomUUID();
  assert.equal(await psql(asService(abandon(early))),'abandoned');
  assert.equal(await psql(asService(reserve(early))),'duplicate');
  assert.equal(await psql(asService(begin(early))),'f');
  assert.equal(await psql(asService(reserve(randomUUID()))),'occupied');
  await assert.rejects(psql(`insert into public.space_generations(id) values ('${early}');`),/Generation was abandoned/);
  console.log('PASS tombstone blocks delayed reservation and persistence for an ID abandoned before arrival');

  assert.equal(await psql(asService(`select public.abandon_exhibition_generation('${next}','${ownerB}');`)),'abandoned');
  assert.equal(await psql(asService(begin(next,ownerB))),'f');
  assert.equal(await psql(asService(reserve(randomUUID()))),'occupied');
  await psql(`update public.generation_jobs set status='failed',error_code='GENERATION_DISPATCH_DENIED' where generation_id='${next}';`);
  const racing=randomUUID();
  assert.equal(await psql(asService(reserve(racing))),'reserved');
  // Finish an in-flight history transaction before the abandonment can return.
  const writer=psql(`begin; insert into public.space_generations(id) values ('${racing}'); select pg_sleep(1); commit;`);
  await delay(150);
  const result=await psql(asService(abandon(racing)));
  await writer;
  assert.equal(result,'abandoned');
  assert.equal(await psql(`select public.is_generation_abandoned('${racing}');`),'t');
  assert.equal(await psql(`set role authenticated; select count(*) from public.space_generations where id='${racing}';`),'0');
  await assert.rejects(psql(`update public.space_generations set id=id where id='${racing}';`),/Generation was abandoned/);
  assert.equal(await psql(asService(reserve(randomUUID(),ownerB))),'occupied');
  await psql(`update public.generation_jobs set status='failed',error_code='TEST_TERMINAL' where generation_id='${racing}';`);
  const published=randomUUID();
  assert.equal(await psql(asService(reserve(published))),'reserved');
  assert.equal(await psql(asService(begin(published))),'t');
  assert.equal(await psql(asService(preview(published))),'1');
  assert.equal(await psql(asService(abandon(published))),'abandoned');
  assert.equal(await psql(`select exhibition_release->>'reason' from public.generation_jobs where generation_id='${published}';`),'preview_ready');
  assert.equal(await psql(asService(reserve(randomUUID(),ownerB))),'reserved');
  console.log('PASS late writes are fenced, a confirmed preview releases capacity, and later dismissal preserves its release evidence');
} finally {
  if (standalone) await localQuery('postgres',`drop database ${database}`);
  else await docker(['exec',container,'dropdb','-U','postgres',database]);
}
