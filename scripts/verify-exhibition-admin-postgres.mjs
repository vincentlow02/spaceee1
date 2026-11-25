import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
if (!process.argv[2]) throw new Error('Pass the isolated PGlite module path.');
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite(),owner=randomUUID();
try {
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
  await db.exec(await readFile(new URL('../supabase/migrations/202611200002_exhibition_admin_security.sql',import.meta.url),'utf8'));
  await db.query('insert into auth.users values ($1)',[owner]);
  await db.exec('set role service_role');
  const results=await Promise.all(Array.from({length:8},()=>db.query('select public.reserve_exhibition_admin_attempt($1) as allowed',[owner])));
  assert.equal(results.filter(result=>result.rows[0].allowed).length,5);
  await db.query("update public.exhibition_admin_security set window_started_at=now()-interval '16 minutes' where owner_id=$1",[owner]);
  assert.equal((await db.query('select public.reserve_exhibition_admin_attempt($1) as allowed',[owner])).rows[0].allowed,true);
  await db.exec('reset role; set role authenticated');
  await assert.rejects(db.query('select * from public.exhibition_admin_security'),{code:'42501'});
  await assert.rejects(db.query('select public.reserve_exhibition_admin_attempt($1)',[owner]),{code:'42501'});
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from public.exhibition_admin_security'),{code:'42501'});
  console.log('PASS: isolated PostgreSQL atomic limit, expiry and role restrictions');
} finally {await db.close();}
