# Phase 3 — Persistence, History, and Workspace Consistency

**Date:** 2026-11-05
**Outcome:** Local implementation and regression gates pass. Supabase migration state and production compatibility remain **unverified**; do not treat this report as deployment approval.

## Scope and safety

The Phase 3 work was completed against the existing dirty worktree. No reset, stash, commit, migration execution, production database request, paid provider request, secret change, or production-data mutation was performed. The user-reported manual migration execution could not be independently confirmed. Database validation below is explicitly limited to static source review and read-only SQL supplied for a privileged operator.

`SPACEEE_TECH_DEBT_REMEDIATION_PLAN.md` was not present in the workspace. The available Phase 0–2 reports and execution log were used as the prior decisions/evidence. This missing source plan is a documentation limitation, not evidence that the remediation work was absent.

## Current workflow

```mermaid
flowchart LR
  subgraph Browser["Browser / SpaceeHome"]
    Camera["CameraRecognitionPanel"]
    WorkspaceState["useSpaceWorkspaceMaterials"]
    MaterialState["useMaterialSelection"]
    Composer["MaterialComposer / MaterialLibrary"]
    Generation["useSpaceGeneration"]
    LocalHistory["IndexedDB / spaceHistory"]
    HistoryClient["historyRepository"]
    Camera --> WorkspaceState
    WorkspaceState --> MaterialState
    MaterialState --> Composer
    Composer --> Generation
    Generation --> LocalHistory
    LocalHistory --> HistoryClient
  end

  Generation --> Inline["Inline generation route"]
  Generation --> Queue["Queue route / worker adapter"]
  Inline --> Provider["Planning and image provider"]
  Queue --> Provider
  Inline --> Persistence["imagePersistence"]
  Queue --> Persistence
  Persistence --> Storage["Private Supabase Storage"]
  Persistence --> HistoryAPI["/api/spaces finalize"]
  HistoryClient --> Preflight["/api/spaces preflight"]
  HistoryClient --> Storage
  HistoryClient --> HistoryAPI
  HistoryAPI --> HistoryDB["spaces / space_generations"]
  HistoryClient --> HistoryDB
```

The UI still owns the generation experience and navigation. The workspace hook owns camera/recognition lifecycle plus material-selection state. The browser first saves locally, then performs owner-scoped preflight, immutable Storage upload, byte verification, and History finalization. Server persistence uses the same generation identity and can recover a completed Storage upload without making another image-generation request. Inline and Queue remain execution adapters over the shared client-visible lifecycle; Phase 3 does not remove either adapter.

## Implemented changes

### Image persistence and History recovery

- Server persistence validates an existing History row against generation identity and metadata before reuse. A completed private Storage object can be reused after a crash between upload and History insertion; the provider URL is not required when unavailable. If the provider image can still be downloaded, its bytes are compared with the stored object before recovery. See [imagePersistence.js](../features/exploration/imagePersistence.js#L63) and [cloudContract.js](../features/exploration/cloudContract.js#L37).
- The server History endpoint now inserts a version, handles a concurrent duplicate by re-reading and validating it, and returns `409` for conflicting reuse of the same generation ID. Finalization no longer deletes an image object on validation failure. See [route.js](../app/api/spaces/route.js#L189).
- Browser History saving verifies a duplicate or newly uploaded Storage object byte-for-byte before finalization. Retries reuse the original generation ID and only repeat persistence steps; they do not call the AI provider. See [historyRepository.js](../features/exploration/historyRepository.js#L24) and [historyRepository.test.mjs](../features/exploration/historyRepository.test.mjs#L93).
- Added route and persistence regressions for matching finalize retries, conflicting metadata, crash-after-upload recovery, unavailable temporary URLs, failed finalization, and mismatched duplicate Storage bytes. Invalid or conflicting objects are not deleted as a side effect of History finalization.

**Remaining persistence risk:** when an uploaded object exists but the temporary provider URL has expired, its bytes cannot be compared to the provider result. Recovery relies on the immutable owner/space/generation Storage path and the durable generation reservation. A database-backed content digest would strengthen that association, but it would require a separately reviewed compatibility/migration decision and is not introduced here.

### Camera and material state across navigation

- Extracted camera/recognition lifecycle and material-selection ownership into [useSpaceWorkspaceMaterials.js](../features/workspace/useSpaceWorkspaceMaterials.js#L1). `stopCamera()` clears live observations and camera status while retaining Library overrides.
- [SpaceeHome.jsx](../components/SpaceeHome.jsx#L301) now stops/reset recognition when opening a saved version; gallery navigation stops the camera, and returning from History through Materials retains the manual material selection. Camera restart still increments the camera key and reinitializes the camera.
- Added a browser regression that selects a manual material, navigates through Spaces/History, and returns to Materials while asserting the selected position and source remain intact: [workspace-material-navigation.spec.js](../tests/browser/workspace-material-navigation.spec.js#L3).

This is a focused ownership extraction, not a rewrite of `SpaceeHome`. Generation, planning, result UI, camera recognition algorithms, catalog identities, and saved snapshot formats were left unchanged.

### Test tooling

Added Playwright as a development dependency, a `test:browser` script, and [playwright.config.js](../playwright.config.js). Browser tests stub `/api/spaces` and authentication and block other external requests. The browser test did not contact Supabase or an AI provider.

## Migration verification

| Check | Result | Evidence / limitation |
|---|---|---|
| Local migration source | **Confirmed** | `202611050001_generation_lifecycle_controls.sql` defines the budget policy, exemption and usage tables; budget claim functions; job status constraints/guard; Queue enqueue changes; grants and revokes. |
| Current application contract compatibility | **Source-compatible** | Inline calls `claim_space_generation()`; Queue repository expects `accepted`, `queue_status`, and `quota_claimed`; current lifecycle code recognizes `needs_review`. See [legacyGenerationExecution.js](../features/exploration/legacyGenerationExecution.js#L158), [generationQueueRepository.js](../features/exploration/generationQueueRepository.js#L23), and the migration source. This does not prove that the deployed database has these definitions. |
| User-reported manual execution | **Unverified remotely** | No database connection/tooling or usable credentials were available. No remote query was attempted and the migration was not rerun. |
| Tables, columns, indexes, constraints and trigger | **Unverified remotely** | Use the read-only catalog queries below. |
| RLS, table grants, function ACLs and `SECURITY DEFINER` settings | **Unverified remotely** | Use the read-only catalog queries below. |
| Runtime quota limits, owner exemptions, duplicate-ID behavior and concurrency | **Unverified remotely** | Catalog inspection cannot prove runtime atomicity or configured production values. The budget-claim function mutates counters; do not call it against production for verification. Run the concurrency checks only against an isolated staging database. |
| Production data impact | **None by this agent** | No production operation was performed. |

### Read-only Supabase SQL

Run these statements in the intended project’s SQL editor using a read-only role where possible. Each statement is a `SELECT`; none calls a quota-claim or enqueue function.

**1. Confirm required relations exist**

```sql
with expected(name) as (
  values
    ('space_generation_budget_policy'),
    ('space_generation_budget_exemptions'),
    ('space_generation_budget_usage'),
    ('generation_jobs'),
    ('generation_job_queue'),
    ('spaces'),
    ('space_generations')
)
select name, to_regclass(format('public.%I', name)) as relation
from expected
order by name;
```

**2. Inspect relevant columns**

```sql
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'space_generation_budget_policy',
    'space_generation_budget_exemptions',
    'space_generation_budget_usage',
    'generation_jobs',
    'generation_job_queue',
    'spaces',
    'space_generations'
  )
order by table_name, ordinal_position;
```

**3. Inspect RLS flags and policies**

```sql
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'space_generation_budget_policy',
    'space_generation_budget_exemptions',
    'space_generation_budget_usage',
    'generation_jobs',
    'generation_job_queue'
  )
order by c.relname;
```

```sql
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'space_generation_budget_policy',
    'space_generation_budget_exemptions',
    'space_generation_budget_usage',
    'generation_jobs',
    'generation_job_queue'
  )
order by tablename, policyname;
```

**4. Inspect constraints, indexes and the lifecycle trigger**

```sql
select c.relname as table_name, con.conname, con.contype,
       pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'space_generation_budget_policy',
    'space_generation_budget_exemptions',
    'space_generation_budget_usage',
    'generation_jobs',
    'generation_job_queue'
  )
order by c.relname, con.conname;
```

```sql
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in (
    'space_generation_budget_policy',
    'space_generation_budget_exemptions',
    'space_generation_budget_usage',
    'generation_jobs',
    'generation_job_queue'
  )
order by tablename, indexname;
```

```sql
select c.relname as table_name, t.tgname, pg_get_triggerdef(t.oid) as definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal
  and n.nspname = 'public'
  and c.relname = 'generation_jobs'
order by t.tgname;
```

**5. Inspect policy values, current UTC usage, and table grants**

```sql
select singleton, global_daily_limit, per_user_daily_limit
from public.space_generation_budget_policy
order by singleton;
```

```sql
select bucket, window_start, count
from public.space_generation_budget_usage
where window_start = (timezone('UTC', now()))::date
order by bucket;
```

```sql
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'space_generation_budget_policy',
    'space_generation_budget_exemptions',
    'space_generation_budget_usage'
  )
order by table_name, grantee, privilege_type;
```

**6. Inspect function definitions, security settings and executable grants**

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer, p.proconfig as function_settings,
       pg_get_userbyid(p.proowner) as owner, pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'claim_space_generation_budget',
    'claim_space_generation',
    'enqueue_generation_job',
    'generation_jobs_guard_write'
  )
order by p.proname, arguments;
```

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       case when grant_entry.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(grant_entry.grantee) end as grantee,
       grant_entry.privilege_type, grant_entry.is_grantable
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
left join lateral aclexplode(
  coalesce(p.proacl, acldefault('f', p.proowner))
) grant_entry on true
where n.nspname = 'public'
  and p.proname in (
    'claim_space_generation_budget',
    'claim_space_generation',
    'enqueue_generation_job'
  )
order by p.proname, arguments, grantee, grant_entry.privilege_type;
```

**7. Check migration ledger and duplicate/inconsistent identity rows**

First check whether the Supabase migration ledger exists:

```sql
select to_regclass('supabase_migrations.schema_migrations') as migration_ledger;
```

If present, inspect only the relevant version:

```sql
select version, name
from supabase_migrations.schema_migrations
where version = '202611050001';
```

Read-only consistency checks:

```sql
select generation_id, count(*) as row_count
from public.generation_jobs
group by generation_id
having count(*) > 1;
```

```sql
select generation_id, count(*) as row_count
from public.generation_job_queue
group by generation_id
having count(*) > 1;
```

```sql
select job.generation_id, job.owner_id, space.owner_id as history_owner_id,
       job.history_version_id
from public.generation_jobs job
left join public.space_generations version on version.id = job.history_version_id
left join public.spaces space on space.id = version.space_id
where job.history_version_id is not null
  and (version.id is null or space.id is null
       or space.owner_id is distinct from job.owner_id);
```

The first two duplicate queries should return no rows if the generation identity keys are unique. A clean catalog/ledger result still does **not** establish quota concurrency. In staging, test limits with disposable owner identities and a fresh isolated database: verify `0`, `1`, exact-limit, over-limit, same-ID duplicate, different-owner, UTC-day rollover, and concurrent calls; assert that accepted calls never exceed configured limits. Do not copy this procedure to production, and do not call `claim_space_generation_budget` or `enqueue_generation_job` in production as a “read-only” test.

## Validation evidence

| Command/check | Result |
|---|---|
| Focused persistence, History route, History retry, compatibility and material-selection tests | **PASS**, including the new idempotent-finalize and partial-save recovery cases. |
| `npm test` | **PASS — 452 tests, 0 failures.** The repository’s no-paid-network guard remained enabled. |
| `npm run lint` | **PASS — 0 errors, 0 warnings.** |
| `npm run test:browser -- --reporter=list` | **PASS — 1 browser test.** Started an isolated local Next.js server with dummy Supabase settings and a separate `.next-playwright` output directory; API/auth were stubbed and other external URLs blocked. |
| `SPACEEE_DIST_DIR=.next-phase3-build; npm run build` | **PASS.** Next.js 16.4.3 production compilation, TypeScript validation, route compilation, and static generation completed using an isolated output directory so the existing dev server’s `.next` state was not overwritten. |
| `git diff --check` | **PASS (exit 0).** Git printed existing LF-to-CRLF conversion warnings. |
| Supabase remote catalog / quota / concurrency verification | **NOT RUN — remote access unavailable.** No migration was executed. |

`npm install --save-dev @playwright/test` reported 16 dependency advisories (6 low, 8 moderate, 2 high). They were not auto-fixed or investigated as part of this phase; do a separate dependency triage before deployment.

The browser dev server also emitted a non-failing `next-intl` warning that no default `timeZone` is configured. This was not changed in Phase 3; verify localized date/time rendering separately before relying on it for consistency-sensitive UI.

## Remaining risks and recommended next work

1. **Verify the manually applied migration read-only** using the catalog queries above; record exact project, migration ledger row, functions, grants, RLS, and policy values without printing secrets.
2. **Run quota and duplicate/concurrency tests only in isolated staging.** Production counters and job rows must not be used for test traffic.
3. **Prove the deployed persistence configuration.** Confirm which Inline/Queue adapter and server-side image persistence flags are enabled, then test upload success, finalize failure, process restart, expired provider URL, and History refresh against staging Storage/database.
4. **Add a retention/cleanup design for orphaned Storage objects.** This phase intentionally avoids deleting objects during a failed finalize. Any cleanup must be separately ownership-scoped, age-bounded, and tested against active retries.
5. **Expand browser coverage** for camera permissions/error/restart, refresh recovery, mobile layout, and accessible History retries. This phase adds one focused navigation regression; physical camera/model behavior is not established by it.
6. **Keep `SpaceeHome` as the existing orchestration boundary for now.** Avoid broad component decomposition until the saved-version/dirty-draft navigation matrix is covered by browser tests. Keep camera recognition and material catalog identities unchanged.
7. **Retain Inline and Queue.** Their deployment readiness is still unknown; no evidence supports removing either adapter.

## Phase 4 entry criteria

**Not yet ready for production-facing Phase 4 work.** Local implementation gates pass, but first:

- Confirm the migration is present and compatible using remote read-only catalog inspection.
- Pass quota/duplicate/concurrency tests on isolated staging with recorded effective limits and no over-limit acceptance.
- Record deployed adapter, persistence, worker, and hosting-duration settings as facts (or explicitly mark them unknown).
- Pass staging fault recovery for both client and server persistence, including a finalize outage and refresh/re-entry with the same generation ID.
- Review the 16 dependency advisories and decide whether any affect the test or production dependency graphs.

The Phase 3 code and tests may be used for continued local/staging validation; none of the above is implied by the local build or mock tests.
