import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('testing account exemption uses the existing server-owned budget policy', () => {
  const seed = read('../../supabase/migrations/202611090001_testing_account_generation_exemption.sql');
  const policy = read('../../supabase/migrations/202611050001_generation_lifecycle_controls.sql');
  assert.match(seed, /values\s*\('64b8330d-42bb-4f41-ab39-29e833394600'::uuid/i);
  assert.match(seed, /on conflict\s*\(user_id\)\s*do nothing/i);
  assert.match(policy, /references auth\.users\(id\)/i);
  assert.match(policy, /revoke all on public\.space_generation_budget_policy,[\s\S]*?public\.space_generation_budget_exemptions[\s\S]*?from public, anon, authenticated/i);
  const exemption = policy.indexOf('from public.space_generation_budget_exemptions exemption');
  const limits = policy.indexOf('if (budget_policy.global_daily_limit');
  const usage = policy.indexOf('insert into public.space_generation_budget_usage(bucket,window_start,count)');
  assert.ok(exemption > 0 && exemption < limits && limits < usage);
  assert.match(policy.slice(exemption, limits), /exemption\.user_id = p_owner_id[\s\S]*?return true/i);
  assert.match(policy, /claim_space_generation_budget\(auth\.uid\(\)\)/i);
  assert.match(policy, /claim_space_generation_budget\(p_owner_id\)/i);
  assert.match(policy, /auth\.role\(\) is distinct from 'service_role'/i);
  assert.match(policy, /values \(true,100,10\)/i);
});
