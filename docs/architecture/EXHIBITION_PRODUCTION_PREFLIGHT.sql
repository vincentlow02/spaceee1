-- SPACEEE Phase 05A — SELECT-only production preflight (Owner)
--
-- Where to run:
--   1) Open https://supabase.com/dashboard
--   2) Select project ref tjtiwumzsjeozqbzyzef (verify the ref in the URL)
--   3) Left nav → SQL → SQL Editor → New query
--   4) Paste THIS ENTIRE FILE and click Run
--
-- Rules:
--   SELECT-only. Do not INSERT/UPDATE/DELETE/CREATE/ALTER/DROP.
--   Do not paste service_role keys, DB passwords, JWTs, or connection strings into chat.
--
-- Paste back for review:
--   - postgres_version
--   - migration version/name list
--   - which of admit/finish/has_unresolved/release_* functions exist
--   - admit + has_unresolved + finish definition text (ok to paste; no secrets)
--   - runtime mode + daily/exhibition/attempt micros
--   - attempt status counts + unresolved_occupied + billable_micros
--
-- Project ref expected: tjtiwumzsjeozqbzyzef


-- 1) PostgreSQL version
select version() as postgres_version;

-- 2) Migration history (Supabase)
select version, name, inserted_at
from supabase_migrations.schema_migrations
order by version;

-- 3) Critical function definitions
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'admit_guarded_exhibition_attempt',
    'admit_guarded_exhibition_attempt_p1',
    'exhibition_has_unresolved_dispatch',
    'exhibition_occupancy_released',
    'finish_guarded_exhibition_attempt',
    'release_guarded_exhibition_occupancy',
    'reserve_guarded_exhibition_generation',
    'reserve_guarded_exhibition_generation_p1',
    'publish_guarded_exhibition_preview',
    'review_guarded_exhibition_dispatch',
    'update_guarded_exhibition_budget',
    'provision_exhibition_guardian',
    'set_exhibition_runtime_mode',
    'resume_guarded_exhibition_runtime'
  )
order by p.proname, args;

-- 4) Execute privileges for service_role / authenticated / anon
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       r.rolname,
       has_function_privilege(r.oid, p.oid, 'execute') as can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join (select oid, rolname from pg_roles where rolname in ('service_role','authenticated','anon','postgres')) r
where n.nspname = 'public'
  and p.proname in (
    'admit_guarded_exhibition_attempt',
    'finish_guarded_exhibition_attempt',
    'release_guarded_exhibition_occupancy',
    'reserve_guarded_exhibition_generation',
    'publish_guarded_exhibition_preview',
    'review_guarded_exhibition_dispatch',
    'update_guarded_exhibition_budget',
    'exhibition_has_unresolved_dispatch'
  )
order by p.proname, r.rolname;

-- 5) update_guarded_exhibition_budget signature reminder
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_function_result(p.oid) as result_type
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'update_guarded_exhibition_budget';

-- 6) Current runtime configuration (no secrets)
select id, owner_id, mode, starts_at, ends_at,
       daily_limit_micros, exhibition_limit_micros, attempt_cost_micros,
       updated_at, controller_expires_at
from public.exhibition_runtime;

-- 7) Unresolved / in-flight attempt counts
select status, count(*)::int as attempts
from public.exhibition_api_attempts
group by status
order by status;

select count(*)::int as unresolved_occupied
from public.exhibition_api_attempts a
join public.generation_jobs j on j.generation_id = a.generation_id
where a.status in ('dispatched','unknown')
  and coalesce(j.exhibition_release->>'reason','') not in (
    'provider_terminal_reviewed','provider_unconfirmed','provider_late_rejected'
  );

-- 8) Ledger consumption under current gate formula
select
  coalesce(sum(greatest(reserved_cost_micros, coalesce(confirmed_cost_micros,0)))
    filter (where status <> 'not_dispatched'), 0)::bigint as billable_micros,
  count(*) filter (where status <> 'not_dispatched')::int as billable_attempts
from public.exhibition_api_attempts;

-- 9) Advisory lock constant used by Guardian (documentation check only)
select 736328119201::bigint as exhibition_advisory_lock_key;

-- 10) Relevant check constraints on runtime / attempts
select c.conname, pg_get_constraintdef(c.oid) as definition
from pg_constraint c
join pg_class t on t.oid = c.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname in ('exhibition_runtime','exhibition_api_attempts','generation_jobs')
order by t.relname, c.conname;
