# Phase 1 Implementation Report

**Date:** 2026-11-05
**Phase:** 1 — Contract & Regression Foundation
**Outcome:** PASS; Phase 2-ready for local, fake-provider implementation. No Phase 2 work was started.

## Summary

Phase 1 added bounded request parsing, consolidated snapshot validation at the generation boundary, one client-facing status projection, current/legacy compatibility fixtures, deterministic API-route tests, and an external-fetch guard. It records an evidence-based decision to keep Inline and Queue as explicit execution adapters until deployment facts justify choosing or removing either.

No paid provider calls, live API requests, production database operations, migrations, or deployment actions were performed. No secret values were manually inspected or printed. Existing uncommitted files were preserved.

## Isolation, rollback, and architecture decision

- Work continued on branch `phase1-contract-regression`.
- Before edits, a tracked-diff patch (540,672 bytes) and copies of all 266 pre-existing untracked files were saved outside the repository in the session backup directory. No reset, stash, deletion, or unrelated cleanup was used.
- [ADR-GENERATION-EXECUTION.md](./decisions/ADR-GENERATION-EXECUTION.md) compares Inline, Queue, and one logical lifecycle with explicit adapters. It chooses the latter without conflating the different execution and persistence records.
- [GENERATION_CONFIGURATION_MATRIX.md](./GENERATION_CONFIGURATION_MATRIX.md) records repository defaults and prerequisites. Deployed flags, applied migrations, worker operation, hosting limits, provider billing/cancellation semantics, Storage policies and monitoring remain **unknown**, not assumed blockers or assumed operational facts.

```mermaid
flowchart LR
  CAM[Camera / manual selection] --> SNAP[Immutable material snapshot]
  SNAP --> REQ[Generate request + generation ID]
  REQ --> BODY[Bounded JSON parsing]
  BODY --> VALID[Canonical snapshot validation]
  VALID --> AUTH[Guest authentication]
  AUTH --> MODE{Execution adapter}
  MODE --> INLINE[Inline]
  MODE --> QUEUE[Queue + worker]
  INLINE --> PIPE[Shared generation pipeline]
  QUEUE --> PIPE
  PIPE --> PLAN[Validated planning or deterministic material default]
  PLAN --> PROMPT[Deterministic prompt compiler]
  PROMPT --> IMAGE[Image provider]
  IMAGE --> SAVE[Server persistence or browser preflight/upload/finalize]
  SAVE --> HISTORY[History/version records]
  HISTORY --> STATUS[Shared client status projection]
  STATUS --> UI[Generation UI / recovery]
```

The diagram is a repository-level logical flow, not a claim that Queue, worker, or any optional persistence flag is enabled in a deployment.

## Changes and evidence

### Request and validation contracts

- Added [readJsonRequest.js](../features/exploration/readJsonRequest.js#L1): checks declared length and enforces the actual streamed byte count, strict UTF-8 JSON decoding, and explicit 400/413 errors.
- Inline and Queue share the **20,000,000-byte** generation cap ([legacy executor](../features/exploration/legacyGenerationExecution.js#L77), [Queue enqueue](../features/exploration/generationQueueEnqueue.js#L20)). History uses a **150,000-byte** cap on both the declared header and actual stream ([History route](../app/api/spaces/route.js#L149)).
- [generationRequest.js](../features/exploration/generationRequest.js#L47) now delegates snapshot shape/domain checks to the existing `validateMaterialSnapshot`, while retaining generation-specific error messages and the retired-material candidate check. Current and legacy snapshot shapes are covered in [generationCompatibility.test.mjs](../features/exploration/generationCompatibility.test.mjs).
- Raised `/api/generate-space` `maxDuration` to **240 seconds** ([route](../app/api/generate-space/route.js#L26)). This provides 30 seconds beyond the configured 60s planning + 120s image + 30s image-download timeout envelope. A test asserts that configured headroom. It is not a single end-to-end deadline, and host enforcement remains unknown.

### Lifecycle and route regression coverage

- [generationRecovery.js](../features/exploration/generationRecovery.js#L78) now defines `projectGenerationStatus`; polling and progress display consume the same mapping. Existing queue/job backend records and persistence semantics were not merged.
- Added App Router route tests for Inline and Queue generation, validation, authentication, status/owner scoping, and History preflight/finalize/authentication ([generation](../app/api/generate-space/route.test.mjs), [status](../app/api/generation-jobs/status/route.test.mjs), [History](../app/api/spaces/route.test.mjs)).
- Route tests exposed an existing mode mismatch: Queue authentication errors were caught as generic 503 responses while Inline returned 401. Queue now returns the same 401 guest-session response and has a regression test.
- Added fixtures for current/legacy snapshots, UUID and legacy generation-ID handling, backend statuses, and saved-version contracts ([fixture](../features/exploration/fixtures/generationCompatibility.json)).
- [noPaidNetworkGuard.mjs](../scripts/noPaidNetworkGuard.mjs) blocks non-loopback `fetch` during `npm test`; route tests use mocked providers and no production services. The current Qwen path uses `fetch`. This is a test-runner guard, not an OS-level network sandbox.
- Added a Node ESM alias loader so tests can import actual App Router modules. The route tests use Node's `mock.module` API, which is currently experimental.

### Debt finding disposition

| Finding | Phase 1 disposition |
|---|---|
| TD-06 — overlapping manual and Zod snapshot validation | **Reduced:** route validation reuses the canonical snapshot validator; client-facing error semantics and compatibility fixtures remain explicit. |
| TD-08 — overlapping queue/job statuses | **Partially addressed:** one tested client display projection; distinct execution, lease, save and history records remain separate. |
| TD-09 — missing route-level tests | **Improved:** generation, status, History, authentication and owner-scoping route tests added. Browser/device lifecycle gaps remain. |
| TD-11 — unbounded Inline request body | **Addressed:** actual stream cap shared with Queue; malformed/oversized cases tested. |
| TD-12 — stage timeout sum exceeds route duration | **Mitigated:** route duration now has 30 seconds of configured headroom; host support and a unified deadline remain unverified/open. |
| TD-13 — History only checks Content-Length | **Addressed:** actual stream cap added, with request-reader size tests and route-level rejection tests. |
| TD-14 — Queue auth errors reported as 503 | **Found by new route test and fixed:** Queue now returns the same 401 guest-session error as Inline. |
| TD-01 through TD-05, TD-07, TD-10 | **Not addressed in Phase 1:** spend controls, cancellation/unknown outcomes, deployment/worker choice, browser recovery-write handling, save reconciliation, `SpaceeHome` decomposition, and LangGraph module boundaries require their planned evidence and regression work. |

## Validation results

| Command | Result |
|---|---|
| `npm test` | **PASS — 437 tests, 0 failures.** The npm script activates the external-fetch guard and test alias loader. |
| `npm run lint` | **PASS — exit 0.** |
| `npm run build` | **PASS — exit 0.** Next.js 16.4.3 compiled production routes, completed TypeScript validation, and generated static pages. |
| `git diff --check` | **PASS — exit 0.** Git printed line-ending conversion warnings. |

The build reported that Next loaded `.env.local`; no values were read or printed. Automated tests made no non-loopback `fetch` calls. The module-mocking test command emitted Node's experimental-feature warning; the project does not declare a Node engine range.

## Remaining risks and regression considerations

1. **Deployment feasibility is unknown.** A 240-second route configuration is not proof the hosting platform permits it. Queue mode additionally needs the correct deployed migrations, key configuration, independent worker ownership/readiness, and monitoring.
2. **Cancellation and paid-call identity remain open.** Browser abort still does not establish provider cancellation. Transport/status/save retries must not start a second paid request; fake delayed, timeout, unknown-outcome, duplicate-submit, abort and refresh tests remain needed.
3. **Durable cost controls remain open.** Repository migration behavior does not prove which migrations are deployed. Any control must be atomic across execution modes and preserve authorized operator/testing workflows.
4. **Save/history is still multi-step.** Route tests cover mocked preflight/finalize behavior but not Supabase transactions, RLS, Storage failure, orphan reconciliation, or deployed data.
5. **Browser lifecycle is not covered.** Camera permission/restart, localStorage/IndexedDB faults, UI recovery and long-run resource behavior require browser/mock-camera tests and later device rehearsal.
6. **Toolchain compatibility:** `mock.module` requires Node's experimental test-module-mocks option in the current environment (Node 24.19.0). The supported Node range is unspecified; establish it before relying on this test approach in other environments.
7. **Behavioral boundary:** Oversized bodies that previously reached JSON parsing are now rejected at the configured cap. Confirm the cap remains suitable for valid refinement payloads and hosting/body limits before changing it.

## Recommended Phase 2 order

1. Verify authorized non-production facts: target runtime duration/concurrency limits, relevant migration state, feature-flag values, worker ownership/readiness, and provider timeout/billing semantics. Keep unavailable facts marked unknown.
2. Add deterministic delayed/error/timeout/unknown provider tests for duplicate submit, abort, reload, recovery and idempotent retry; maintain one generation ID per logical Generate action.
3. Establish consistent client-visible retry and outcome-unknown behavior without automatic Inline/Queue fallback or a second paid request.
4. Compare execution adapters using those tests and operational evidence. Remove an adapter only with compatibility and rollback evidence; otherwise keep the documented boundary.
5. Design atomic, mode-consistent spend controls and operator diagnostics before changing quota behavior.
6. Continue to Phase 3 save/history and frontend ownership work only after partial-save and retry semantics have fault-injection coverage.

## Phase 2 readiness

**Ready to enter Phase 2 for local and fake-provider work:** route contracts, compatibility fixtures, bounded parsing, status projection, rollback snapshot, offline fetch guard, tests, lint and production build are in place and pass.

**Not production-ready and not a basis for adapter removal:** deployed database/worker/hosting/provider facts and browser/device behavior remain unknown. Phase 2 must preserve current user-visible Camera, Materials, Generation and History behavior and must not silently switch modes or duplicate paid requests. No Phase 2 work was started in this task.
