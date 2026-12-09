import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const settle = read('../../supabase/migrations/202612090001_exhibition_unconfirmed_settle.sql');
const admit = read('../../supabase/migrations/202612090002_exhibition_manual_runtime_admission.sql');
const recovery = read('../../supabase/migrations/202611250007_exhibition_runtime_recovery.sql');

test('migration 001 soft-release reasons free occupancy without clearing unknown cost', () => {
  assert.match(settle, /provider_unconfirmed/);
  assert.match(settle, /provider_late_rejected/);
  assert.match(settle, /exhibition_occupancy_released/);
  assert.match(settle, /create or replace function public\.exhibition_has_unresolved_dispatch/);
  assert.match(settle, /and not public\.exhibition_occupancy_released\(j\.exhibition_release\)/);
  assert.match(settle, /p_status='unknown'/);
  assert.match(settle, /'provider_unconfirmed'/);
  assert.doesNotMatch(settle, /reserved_cost_micros\s*=\s*0/);
  assert.doesNotMatch(settle, /delete from public\.exhibition_api_attempts/i);
});

test('migration 002 keeps dual occupied gates without restoring the fixed time window', () => {
  assert.match(admit, /pg_catalog\.pg_advisory_xact_lock\(736328119201::bigint\)/);
  assert.match(admit, /exhibition_has_unresolved_dispatch\(p_owner\)/);
  assert.match(admit, /status','occupied'/);
  assert.match(admit, /status<>'not_dispatched'/);
  assert.match(admit, /mode<>'running'/);
  assert.match(admit, /status','duplicate'/);
  assert.match(admit, /status','budget'/);
  assert.doesNotMatch(admit, /now_at\s*<\s*settings\.starts_at/);
  assert.doesNotMatch(admit, /now_at\s*>=\s*settings\.ends_at/);
  assert.doesNotMatch(admit, /dispatched_at\s*>=\s*settings\.starts_at/);
  assert.doesNotMatch(admit, /dispatched_at\s*<\s*settings\.ends_at/);

  const occupied = admit.indexOf('exhibition_has_unresolved_dispatch(p_owner)');
  const duplicate = admit.indexOf("status','duplicate'");
  const budget = admit.indexOf("status','budget'");
  const insert = admit.indexOf('insert into public.exhibition_api_attempts');
  assert.ok(occupied > 0 && occupied < duplicate && duplicate < budget && budget < insert);
});

test('recovery-era reserve wrapper still owns the first occupied gate in history', () => {
  assert.match(recovery, /if public\.exhibition_has_unresolved_dispatch\(p_owner\) then return 'occupied'/);
  assert.match(recovery, /return jsonb_build_object\('status','occupied'\)/);
});
