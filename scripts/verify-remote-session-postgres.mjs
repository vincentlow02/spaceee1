// Run against a fresh in-memory PostgreSQL instance, never against the configured project.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

if (!process.argv[2]) throw new Error('Pass the local PGlite module entry path.');
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite();
const owner=randomUUID(),session=randomUUID();
try {
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
  await db.exec(await readFile(new URL('../supabase/migrations/202611200001_exhibition_remote_session.sql',import.meta.url),'utf8'));
  await db.query('insert into auth.users values ($1)',[owner]);
  await db.exec('set role service_role');
  await db.query(`insert into public.exhibition_remote_session(owner_id,session_id,pairing_hash,pairing_expires_at)
    values($1,$2,$3,now()+interval '5 minutes')`,[owner,session,'a'.repeat(64)]);
  const update=revision=>db.query(`update public.exhibition_remote_session set revision=revision+1
    where id=true and session_id=$1 and revision=$2 returning revision`,[session,revision]);
  const [first,second]=await Promise.all([update(0),update(0)]);
  assert.equal(first.rows.length+second.rows.length,1);
  await assert.rejects(db.query(`insert into public.exhibition_remote_session(owner_id,session_id,pairing_hash,pairing_expires_at)
    values($1,$2,$3,now())`,[owner,randomUUID(),'b'.repeat(64)]),{code:'23505'});
  await db.exec('reset role; set role authenticated');
  await assert.rejects(db.query('select * from public.exhibition_remote_session'),{code:'42501'});
  await assert.rejects(db.query('update public.exhibition_remote_session set revision=0'),{code:'42501'});
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from public.exhibition_remote_session'),{code:'42501'});
  console.log('PASS: singleton session, revision conflict and display role restrictions.');
} finally {await db.close();}
