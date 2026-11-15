# Phase 2 Implementation Report

**Date:** 2026-11-05
**Phase:** 2 — AI Generation Architecture & Reliability
**Outcome:** Local implementation and regression validation pass. Production/database readiness is not established; do not enable the new lifecycle in a deployment until its migration is validated and applied there.

## Executive summary

Phase 2 makes Inline and Queue share a reliable generation identity and outcome contract without pretending they have identical execution mechanics. Inline now reserves a durable generation job before quota, planning, or provider work. Queue continues to use its atomic enqueue/lease path. Both consume one database-enforced budget policy and expose an explicit terminal `needs_review` outcome for uncertain paid-provider results.

Same-ID duplicate Inline submissions do not call the provider again. Timeout, disconnect, request failure, malformed provider response, and missing-image outcomes are not automatically retried. Refresh recovery checks the existing ID only. A successful Inline image without a recoverable server result stops polling as `saved_without_result` instead of polling indefinitely.

Both execution adapters remain. Hosting limits, deployed migrations and flags, worker operation, and provider cancellation/billing behavior are still unknown. No production migration, live provider call, production mutation, secret change, or deployment action was performed.

## Worktree isolation and safety

- Continued on `phase1-contract-regression`; the existing dirty worktree and pre-existing unrelated changes were preserved.
- A pre-Phase-2 rollback snapshot was created outside the repository. It includes the pre-edit tracked/staged changes and a copy of the pre-existing untracked files. No reset, stash, broad deletion, commit, or worktree cleanup was performed.
- Tests use deterministic fake providers. The existing test runner blocks non-loopback `fetch`; no paid AI calls were made.
- No production database or secrets were accessed. `psql` and `pg_ctl` were unavailable locally; the SQL migration therefore has **not** been executed or integration-tested against PostgreSQL.
- Next’s build reported loading `.env.local`; no values were read or printed.

## Architecture and lifecycle changes

```mermaid
flowchart TD
  UI["Camera / Materials / Generation UI"] --> ID["One generation_id per explicit action"]
  ID --> PENDING["Owner-bound pending record in browser storage"]
  PENDING --> ROUTE["POST /api/generate-space"]
  ROUTE --> MODE{"Execution adapter"}

  MODE -->|"Queue off"| INLINE["Reserve generation_jobs row"]
  INLINE --> BUDGET["Atomic shared daily budget claim"]
  BUDGET --> PIPE["Shared generation pipeline"]

  MODE -->|"Queue on"| ENQUEUE["Atomic queue + job reservation"]
  ENQUEUE --> BUDGET
  ENQUEUE --> WORKER["Leased Queue worker"]
  WORKER --> PIPE

  PIPE --> PLAN["Deterministic material validation / planning"]
  PLAN --> PROMPT["Deterministic prompt compilation"]
  PROMPT --> IMAGE["Qwen image request"]
  IMAGE --> OUTCOME{"Known result?"}
  OUTCOME -->|"Yes"| SAVE["Server persistence or existing browser save flow"]
  SAVE --> HISTORY["History/version records"]
  OUTCOME -->|"Uncertain"| REVIEW["Terminal needs_review; no automatic retry"]

  INLINE --> STATUS["Owner-scoped status route"]
  WORKER --> STATUS
  STATUS --> RECOVERY["Refresh recovery checks same ID only"]
  HISTORY --> RECOVERY
```

### Implemented behavior

| Area | Change and evidence |
|---|---|
| Inline identity/idempotency | [generate-space route](../app/api/generate-space/route.js) now requires lifecycle reservation. [legacy executor](../features/exploration/legacyGenerationExecution.js) reserves a generation job before quota/planning/provider work. A same-owner duplicate returns the existing status with `202`; it does not make another paid request. Owner mismatch cannot retrieve the existing job. |
| Queue identity | Queue remains a separate adapter using its transactional enqueue RPC, job reservation, lease and encrypted result. Same-ID submission reuses the existing queue status and does not enqueue a second paid execution. |
| Unknown provider outcomes | Inline timeout, request failure, malformed response, and missing image are durably classified as `needs_review`. The error code is retained to satisfy the status constraint. [generation jobs repository](../features/exploration/generationJobsRepository.js) treats it as terminal and disallows saving unresolved work. Queue keeps its existing `needs_review` behavior. |
| Cancellation and retry | A client abort only stops the client’s wait/status check; it does not assert that the server/provider stopped. A slow fake-provider test demonstrates provider execution continues after disconnect. A repeated POST with the same ID is idempotent; status recovery never submits a new generation. A fresh explicit user action receives a new ID. |
| Refresh recovery | [generation recovery](../features/exploration/generationRecovery.js) stops at `image_generated` without a recoverable image and returns `saved_without_result`. It does not poll forever or resubmit. Existing browser-only History save remains available when the original result is still in the client. Recovery-storage write failures remain visible to the user. |
| Status | [status route](../app/api/generation-jobs/status/route.js) provides owner-scoped Inline status even when optional event persistence is off, and falls back to an Inline job when Queue mode is selected but no queue row exists. A server-persisted History result remains recoverable through the existing History/image endpoint. |
| Cost control | [new lifecycle migration](../supabase/migrations/202611050001_generation_lifecycle_controls.sql) adds configurable defaults of 100 generations globally and 10 per owner per UTC day. `NULL` disables a limit. A transaction advisory lock serializes cap check-and-increment across Inline and Queue; rejected work does not reach planning/provider execution. Owner exemptions are managed through a service-role-only table with a required reason. |
| Test isolation | Expanded the production-route offline harness with a fake durable job store. It no longer contradicts production’s required Inline reservation. Added Inline/Queue quota-denial, duplicate, timeout and `needs_review` assertions. |

`SPACEEE_PERSISTENT_GENERATION_JOBS` now controls optional Inline event-row persistence; it does **not** disable durable job reservation. Queue trace/event persistence remains part of its normal durable path. This is recorded in the [configuration matrix](./GENERATION_CONFIGURATION_MATRIX.md) and [generation ADR](./decisions/ADR-GENERATION-EXECUTION.md).

## Adapter decision

**Retain Inline and Queue.** This phase consolidated identity, budget enforcement, terminal uncertainty, and client recovery behavior; it did not merge their storage records or invent a new execution abstraction.

Inline remains request-scoped and constrained by route/host duration. Queue has durable encrypted payload/results, leases, fencing, and a separately operated worker. Removing either requires verified deployment facts and fault/recovery evidence. Those facts are not available, so adapter deletion or automatic failover would be unsafe and speculative.

The existing separation between execution state (`generation_job_queue`), generation/save state (`generation_jobs`), event traces, and History versions remains justified. They have different retention, ownership, and recovery responsibilities; one client display projection is not a reason to merge the underlying records.

## Debt addressed and remaining

### Addressed or materially reduced

- Inline same-ID duplicate requests no longer repeat image-provider work.
- Provider uncertainty is explicit and terminal rather than presented as a routine retry.
- Browser abort is no longer conflated with provider cancellation.
- Inline status is durably observable independent of optional event tracing.
- Refresh recovery terminates when the image cannot be recovered.
- Inline and Queue share atomic daily-budget policy and quota-denial behavior.
- `SPACEEE_PERSISTENT_GENERATION_JOBS` semantics are documented more precisely.

### Remaining risks / not established

1. **Migration prerequisite:** The new SQL has source-level assertions only. It is not applied or tested on a local/staging PostgreSQL instance. Inline now intentionally fails closed if the durable reservation schema is absent; deploying this application before applying the migration can make Inline unavailable.
2. **No Inline result persistence by default:** If the browser loses the response after provider success and server image persistence was not enabled, the server can report `image_generated` but cannot reconstruct the image URL. Recovery correctly stops as `saved_without_result`; it will not purchase another image automatically.
3. **Provider semantics unknown:** A timeout or disconnect may occur after the provider completed or billed the request. The application cannot prove provider cancellation, billing, or idempotency without provider-side guarantees.
4. **Budget lock tradeoff:** One advisory transaction lock makes concurrent global/per-user accounting simple and consistent but serializes budget claims. Throughput impact is unmeasured; test against the expected exhibition load before relying on it operationally.
5. **Exemption authority:** An exempt owner bypasses both per-owner and global caps. Keep exemptions narrow, reasoned, and service-role-managed; the global cap does not protect against traffic from exempt owners.
6. **Fresh usage baseline:** The new usage table starts independently of historical counters; prior usage is not imported. This avoids applying an obsolete counter against the new policy but means requests before migration are not included in the new day’s totals.
7. **Ops and devices:** Deployed flag values, applied migration state, route-duration support, worker readiness, Storage/RLS policies, browser storage/camera behavior, exhibition network conditions, and provider billing remain unknown.

## Regression coverage and validation

Deterministic tests cover:

- Inline and Queue route validation/authentication, accepted requests, quota denial and no-provider-work assertions.
- Same-ID Inline duplicate action and Queue duplicate/enqueue contracts.
- Inline unknown timeout outcome and no retry; Queue unknown-outcome/lease recovery behavior.
- A slow provider request surviving client disconnect without starting duplicate server work.
- Status-only refresh recovery, owner checks, terminal failures, `needs_review`, unavailable status, and missing-result termination.
- Migration source contract assertions for default limits, UTC window, advisory locking, both adapter call sites, service-role exemptions, quota denial, and `needs_review` constraints.
- A no-paid-network test guard and fake-provider route execution.

The migration assertions are static source checks, not a substitute for PostgreSQL constraint, role, concurrency, or transaction testing. Browser/device tests and actual provider cancellation/billing behavior are not covered.

| Command | Result |
|---|---|
| Focused generation/route/recovery/queue suites | **PASS — 66 tests, 0 failures.** |
| `npm test` | **PASS — 447 tests, 0 failures.** Node reports the existing experimental module-mocking warning. |
| `npm run lint` | **PASS — exit 0.** |
| `npm run build` | **PASS — Next.js 16.4.3 production compilation, TypeScript validation, static generation and route compilation.** |
| `git diff --check` | **PASS — exit 0.** Git emitted existing line-ending conversion warnings. |
| PostgreSQL migration validation | **NOT RUN — no local `psql`/`pg_ctl`; no remote or production database operations permitted.** |

## Recommended next sequence and Phase 3 entry criteria

1. **Validate the migration in an isolated non-production PostgreSQL/Supabase environment.** Confirm it applies cleanly after the existing schema migrations; test authenticated versus service-role function access, row-level restrictions, UTC day rollover, null/zero caps, exemptions, and concurrent Inline/Queue claims at the 10-owner and 100-global boundaries.
2. **Verify deployment facts without exposing secret values:** migration IDs, flag names/values where authorized, route-duration limit, worker owner/health/restart procedure, Storage/RLS policy state, and provider timeout/billing/cancellation contract.
3. **Run staging fault scenarios:** duplicate IDs under concurrency, quota denial before provider invocation, provider timeout/disconnect, refresh after success/unknown outcome, Queue lease expiry, and server/browser History recovery.
4. **Use that evidence to decide whether Inline remains an exhibition mode or whether Queue is preferred.** Do not remove either adapter or configure automatic failover solely from repository defaults.

**Phase 3 readiness:** The local Phase 2 implementation is complete and its automated checks pass. Phase 3 may begin with isolated, non-production work, but deployment/enablement is **not ready** until criteria 1–3 pass. Do not apply the migration to production or remove an adapter as part of this report.
