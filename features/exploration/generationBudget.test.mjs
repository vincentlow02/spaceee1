import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('budget migration applies configurable atomic limits and operator-only exemptions to both adapters',()=>{
  const migration=readFileSync(new URL('../../supabase/migrations/202611050001_generation_lifecycle_controls.sql',import.meta.url),'utf8');
  assert.match(migration,/values \(true,100,10\)/i);
  assert.match(migration,/space_generation_budget_exemptions/i);
  assert.match(migration,/grant select, insert, update, delete on public\.space_generation_budget_exemptions to service_role/i);
  assert.match(migration,/timezone\('UTC',pg_catalog\.now\(\)\)::date/i);
  assert.match(migration,/pg_advisory_xact_lock/i);
  assert.match(migration,/global_daily_limit is not null and global_count >= budget_policy\.global_daily_limit/i);
  assert.match(migration,/per_user_daily_limit is not null and user_count >= budget_policy\.per_user_daily_limit/i);
  assert.match(migration,/claim_space_generation_budget\(auth\.uid\(\)\)/i);
  assert.match(migration,/claim_space_generation_budget\(p_owner_id\)/i);
  assert.match(migration,/quota_denied/i);
  assert.match(migration,/status in \('running','image_generated','save_failed','saved','failed','needs_review'\)/i);
  assert.match(migration,/old\.status = 'running' and new\.status in \('image_generated','failed','needs_review'\)/i);
});
