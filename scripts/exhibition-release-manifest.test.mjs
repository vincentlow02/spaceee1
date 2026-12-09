import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import test from 'node:test';

test('exhibition migration manifest has one ordered runtime migration per version and classifies every SQL file',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../supabase/exhibition-release-manifest.json',import.meta.url),'utf8'));
  const actual=(await readdir(new URL('../supabase/migrations/',import.meta.url))).filter(name=>name.endsWith('.sql')).sort();
  const runtime=manifest.runtimeMigrations;
  assert.deepEqual([...runtime,...Object.keys(manifest.excludedHistoricalMigrations)].sort(),actual);
  assert.ok(runtime.every(name=>/^\d{12}_[a-z0-9_]+\.sql$/.test(name)));
  assert.equal(new Set(runtime.map(name=>name.slice(0,12))).size,runtime.length);
  assert.deepEqual(runtime,runtime.slice().sort());
  assert.ok(Object.values(manifest.excludedHistoricalMigrations).every(reason=>reason.trim().length>0));
});
