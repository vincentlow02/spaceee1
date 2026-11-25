// Applies the migrations only to a disposable in-memory PostgreSQL instance.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

if (!process.argv[2]) throw new Error('Pass the local PGlite module entry path.');
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite();
const owner=randomUUID(),session=randomUUID(),first=randomUUID(),next=randomUUID();
const publish=(id,sessionId=session,url='https://dashscope-test.oss-cn-shanghai.aliyuncs.com/result.png')=>
  db.query('select * from public.publish_exhibition_preview($1,$2,$3,$4,$5,$6)',
    [sessionId,owner,id,url,'studio',['jute','cork','wool-felt-01']]);
const reserve=id=>db.query('select public.reserve_exhibition_generation($1,$2,$3) as result',[id,owner,'direct']);
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql as $$select null::uuid$$;
    create function auth.role() returns text language sql as $$select current_user::text$$;
    create table auth.users(id uuid primary key);
    create table public.spaces(id uuid primary key, owner_id uuid);
    create table public.space_generations(id uuid primary key, space_id uuid references public.spaces);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table public.space_generations enable row level security;
  `);
  for (const migration of [
    '202610260001_generation_jobs.sql','202610260002_generation_queue.sql',
    '202611050001_generation_lifecycle_controls.sql','202611110001_direct_generation_planner_mode.sql',
    '202611170001_exhibition_generation_reservation.sql','202611170002_abandon_exhibition_generation.sql',
    '202611200001_exhibition_remote_session.sql','202611210001_exhibition_preview_first.sql',
  ]) await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`,import.meta.url),'utf8'));
  await db.query('insert into auth.users values ($1)',[owner]);
  await db.query(`insert into public.exhibition_remote_session(owner_id,session_id,pairing_hash,pairing_expires_at)
    values ($1,$2,$3,clock_timestamp()+interval '5 minutes')`,[owner,session,'a'.repeat(64)]);
  await db.exec('set role service_role');
  assert.equal((await reserve(first)).rows[0].result,'reserved');
  assert.equal((await reserve(next)).rows[0].result,'occupied');
  await assert.rejects(publish(first,randomUUID()),/Exhibition session changed/);
  const published=await publish(first);
  assert.equal((await publish(first)).rows[0].preview_expires_at.getTime(),published.rows[0].preview_expires_at.getTime());
  await assert.rejects(publish(first,session,'https://dashscope-test.oss-cn-shanghai.aliyuncs.com/different.png'),/Preview identity mismatch/);
  assert.equal((await reserve(first)).rows[0].result,'duplicate');
  assert.equal((await reserve(next)).rows[0].result,'reserved');
  await db.exec('reset role');
  await db.query("update public.exhibition_previews set expires_at=now()-interval '1 second' where generation_id=$1",[first]);
  await db.exec('set role service_role');
  await publish(next);
  assert.equal((await db.query('select generation_id from public.exhibition_previews')).rows[0].generation_id,next);
  await db.exec('reset role');
  const job=(await db.query('select status,exhibition_release,history_version_id from generation_jobs where generation_id=$1',[first])).rows[0];
  assert.equal(job.status,'image_generated');
  assert.equal(job.exhibition_release.reason,'preview_ready');
  assert.equal(job.history_version_id,null);
  assert.equal(Number((await db.query('select count(*) from public.space_generations')).rows[0].count),0);
  for (const role of ['anon','authenticated']) {
    await db.exec(`reset role; set role ${role}`);
    await assert.rejects(db.query('select provider_url from public.exhibition_previews'),{code:'42501'});
    await assert.rejects(publish(first),{code:'42501'});
  }
  console.log('PASS: atomic preview publication and release, no history, expiry cleanup, session binding and restricted permissions.');
} finally {await db.close();}
