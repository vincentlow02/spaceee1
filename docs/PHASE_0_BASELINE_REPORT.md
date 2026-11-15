# Spaceee Phase 0 Baseline Report

**Date:** 2026-11-05
**Phase:** 0 — baseline, verification, workflow mapping, and decision preparation
**Outcome:** Local baseline passes. Production/deployment facts remain unverified. No application, dependency, configuration, or database changes were made.

## Executive summary

The current working tree supports a useful logical target of **one generation contract and one user-visible lifecycle, with execution adapters retained until hosting evidence supports choosing or removing one**. Inline and queued execution already share `executeGenerationPipeline`; their largest current divergence is request/job/status handling and operational ownership, not duplicated AI/image orchestration.

The ten audit findings were rechecked against current code. The underlying architectural risks remain, with these qualifications:

- The quota-removal migration is present, but its deployment is unknown.
- Queue-worker dependency is conditional on the queue flag; no worker health or deployment evidence was available.
- The Zod snapshot schema is used by agent graph state/domain validation while the route uses a manual request validator. This is cross-mode contract drift risk, not proof that both schemas always validate every request.
- Queue and generation-job tables represent execution and user/history lifecycles respectively. Retaining both may be justified; the public status projection and transitions need to be made explicit.
- `SpaceeHome.jsx` is currently 433 lines and `spatialPlanningAgent.js` 490 lines, rather than the older report’s 451/507-line counts. Both remain large, mixed-responsibility modules.

Three additional issues are supported by code evidence: the synchronous generation path parses an unbounded request body before authentication; the cloud history body limit checks only the declared length; and the maximum configured planning + image + server image-download timeouts (60s + 120s + 30s) exceed the route’s 190s duration. These are conditional availability/reliability risks, not confirmed production incidents.

No P0 issue was established in this phase. Highest-priority remediation remains spend/abuse controls, safe cancellation/idempotency behavior, and a deployment-evidence-based queue decision. Do not select queue-only or inline-only operation yet.

## Scope, evidence, and limits

- Reviewed the remediation plan, prior architecture audit, current package manifest, current route/worker/persistence/client code, relevant SQL migrations, and test inventory.
- Current branch: `feature/shoji-feedback`. The repository already has extensive modified, deleted, and untracked files. Preserve them; the Phase 0 report and execution log are the only files added for this phase.
- No `.env` values or secrets were read. Next’s production build reported loading `.env.local`; no values were printed or inspected.
- No API route was invoked, no production or remote Supabase operation/migration was performed, no camera/device was accessed, and no paid AI provider request was made.
- Findings about migration effects, RLS, flags, worker availability, hosting limits, provider performance/spend, and exhibition hardware are not claims about production. Those facts remain unknown unless explicitly noted otherwise.
- Recommendations below are baseline decisions and gates, not implementation work.

## Dependency baseline

`npm ls --depth=0` resolved all declared top-level dependencies. Relevant installed versions are:

- Next.js **16.4.3**, React / React DOM **19.2.8**.
- Supabase SSR **0.12.7** and Supabase JS **2.118.0**.
- LangGraph **1.5.2**, LangChain core **1.3.0**, and LangChain OpenAI adapter **1.7.0**.
- Teachable Machine image **0.8.5**, Zod **4.6.7**, Motion **14.6.0**, Pixi.js **8.22.0**.

Zustand is not in the manifest or used by the inspected app. Pixi.js is used by the separate `/app/feedback-test/shoji` route, so it is not an unused dependency based on the main workspace alone.

## Current architecture

```mermaid
flowchart TD
  subgraph Browser["Browser / Next.js client"]
    UI["SpaceeHome / workspace UI"]
    CAM["MediaStream camera"]
    TM["Teachable Machine region prediction"]
    SEL["useMaterialSelection\nmanual overrides + live recognition"]
    SNAP["Captured three-material snapshot"]
    GEN["useSpaceGeneration\nrequest / refinement / recovery"]
    LOCAL["localStorage pending ID\nIndexedDB history/cache"]
    UI --> CAM --> TM --> SEL
    UI --> SEL --> SNAP --> GEN
    GEN --> LOCAL
  end

  subgraph Web["Next.js route handlers"]
    API["POST /api/generate-space"]
    MODE{"Queue flag"}
    INLINE["Inline executor"]
    ENQUEUE["Authenticated enqueue"]
    VALID["Manual request validation\ncanonical material registry"]
    PIPE["Shared executeGenerationPipeline"]
    PLAN{"Planning mode"}
    LEGACY["Deterministic planner"]
    AGENT["LangGraph planner\nvalidated candidate + fallback"]
    PROMPT["Deterministic prompt compiler"]
    IMAGE["Qwen image provider"]
    API --> MODE
    MODE -->|off| VALID --> INLINE --> PIPE
    MODE -->|on| VALID --> ENQUEUE --> WORKER --> PIPE
    PLAN --> LEGACY --> PROMPT
    PLAN --> AGENT --> PROMPT
    PROMPT --> IMAGE
  end

  subgraph Durable["Supabase / independently operated worker"]
    QUEUE["generation_job_queue\nleases + encrypted payload"]
    WORKER["generation:worker process"]
    STATUS["Status/events routes"]
    JOBS["generation_jobs + generation_events"]
    HISTORY["spaces + space_generations"]
    STORAGE["Private space-images Storage"]
    ENQUEUE --> QUEUE
    INLINE --> JOBS
    WORKER --> JOBS
    STATUS --> GEN
    IMAGE --> STORAGE
    IMAGE --> HISTORY
    IMAGE --> JOBS
    HISTORY --> STORAGE
  end

  subgraph Fallback["Browser save path when server image persistence is off/fails"]
    PRE["API preflight"]
    UPLOAD["Direct Storage upload"]
    FINAL["API finalize"]
    GEN --> PRE --> UPLOAD --> FINAL
    PRE --> HISTORY
    UPLOAD --> STORAGE
    FINAL --> HISTORY
  end
```

The diagram represents repository code, not verified deployed configuration. In particular, the queue, persistent job tracking, and server-side image persistence are independently feature-flagged.

## Critical workflow trace: Camera → Materials → AI Generation → Persistence → History

1. **Camera and recognition:** `SpaceeHome` controls camera/workspace navigation. `useLiveRecognition` owns prediction state and loop generation IDs; camera cleanup stops its prediction loop and stale callbacks are gated by a version ref. Teachable Machine emits region-specific results.
2. **Materials:** `useMaterialSelection` stores manual overrides; camera-derived candidates remain in recognition state. Selection resolves against the current recognized positions and canonical registry. The selected three materials are converted to a request snapshot before generation; the server does not consume a live camera stream.
3. **Request and identity:** `useSpaceGeneration` creates one generation ID per new Generate/refinement action, writes a compact pending record to localStorage, and posts the snapshot, user request, refinement source, and optional persistence context. The caller does not check the boolean result from `savePendingGeneration()`.
4. **Route split:** `/api/generate-space` selects inline or queue mode via `SPACEEE_GENERATION_QUEUE_ENABLED`. Inline parsing/validation occurs before guest verification; queue enqueue enforces a 20,000,000-byte body limit. Both modes use the same validated generation pipeline.
5. **Planning and provider:** The server rechecks material IDs against the canonical registry. Material-default generation can skip planning; otherwise the planner adapter chooses deterministic legacy planning or LangGraph. Candidate plans are validated, then deterministic prompt compilation precedes the Qwen image request. AI proposes intent/layout; it does not own material facts or final prompt constraints.
6. **Persistence:** With `SPACEEE_SERVER_IMAGE_PERSISTENCE=1`, inline execution or the queue status path can persist the provider image on the server. Otherwise, or on server-save failure, the client tries IndexedDB, then cloud metadata preflight, direct Storage upload, and API finalize.
7. **History/recovery:** History reads owner-scoped Supabase records and safe local-only records. Pending generation recovery uses the stored generation ID to check existing server state; it should not reissue an image generation. Save retries are storage/history-only.

## Verification of the ten audit findings

| ID | Audit finding | Phase 0 verification | Priority / qualification |
|---|---|---|---|
| TD-01 | Generation quota ceilings removed | **Confirmed in repository SQL.** `claim_space_generation()` increments counters but returns `true`; queued enqueue likewise increments counters and accepts new jobs. Actual migration application is unknown ([migration](../supabase/migrations/202610280001_remove_generation_quota_limits.sql#L3), [return](../supabase/migrations/202610280001_remove_generation_quota_limits.sql#L24)). | P1 if deployed; retain as a deployment-dependent cost/abuse risk. |
| TD-02 | Browser abort does not reliably cancel paid server work | **Confirmed limitation.** Client `AbortController` is not passed through the inline route/pipeline to planning or Qwen. The provider has its own 120s timeout. A browser abort is not evidence that an already-started paid operation stopped ([client cleanup](../features/exploration/useSpaceGeneration.js#L26), [request parsing](../features/exploration/legacyGenerationExecution.js#L76), [provider timeout](../lib/qwenImageCore.js#L40)). | P1; safe cancellation, known outcomes, and no duplicate paid call need tests. |
| TD-03 | Queue mode needs an independent worker | **Confirmed conditional dependency.** Queue mode returns accepted asynchronous work, while docs and script show the worker is a separate process not launched by Next. No hosting or worker-health evidence was available ([mode switch](../app/api/generate-space/route.js#L29), [worker operations](./GENERATION_QUEUE_WORKER.md#L5)). | P1 when queue is enabled without reliable worker operations; do not silently fall back to a second paid request. |
| TD-04 | Recovery-storage write failures are ignored by caller | **Confirmed.** `savePendingGeneration()` returns `false` on invalid/unavailable/full storage; all three caller invocations ignore the return value. Refresh recovery can therefore be absent ([return false](../features/exploration/generationRecovery.js#L55), [calls](../features/exploration/useSpaceGeneration.js#L116)). | P2; impact depends on browser storage failure/eviction. |
| TD-05 | History save is multi-step and can leave partial records/objects | **Confirmed workflow and failure mode.** Preflight can create a space row before upload; finalize then verifies the object and writes the generation row. Server persistence also crosses Storage and database operations. No reconciler/TTL cleanup was found in the reviewed paths ([preflight/finalize](../app/api/spaces/route.js#L154), [server persistence](../features/exploration/imagePersistence.js#L36)). | P2; retries are intentionally idempotent, but partial artifacts remain possible. |
| TD-06 | Manual and Zod snapshot contracts can drift | **Confirmed cross-boundary overlap.** The active route uses `generationRequest.js`; `generationDataContract.js` provides Zod snapshot/context/plan schemas used by the LangGraph path. Agent and legacy modes do not necessarily execute identical validators ([manual validator](../features/exploration/generationRequest.js#L32), [Zod schema](../features/exploration/generationDataContract.js#L22), [agent state](../features/exploration/agent/spatialPlanningAgent.js#L19)). | P2; canonicalize with compatibility fixtures, not a blind schema swap. |
| TD-07 | `SpaceeHome` has broad orchestration responsibilities | **Confirmed.** Current file is 433 lines with 20 local state values plus refs/effects and camera, navigation, history, save/recovery, and action flows ([state](../components/SpaceeHome.jsx#L35), [save flow](../components/SpaceeHome.jsx#L139), [generation action](../components/SpaceeHome.jsx#L344)). | P2; extract by cohesive flow only after lifecycle tests. |
| TD-08 | Queue and generation-job states overlap | **Confirmed, but not automatically a schema defect.** Queue state records execution/lease outcome; `generation_jobs` tracks persistence/history lifecycle. Status handlers expose different states by mode, and frontend maps both into display progress ([status mode branch](../app/api/generation-jobs/status/route.js#L30), [queue status](../app/api/generation-jobs/status/route.js#L52), [response projection](../app/api/generation-jobs/status/route.js#L104)). | P2; unify the public lifecycle/status projection first; retain separate persistence and queue tables if their differing purposes remain useful. |
| TD-09 | Broad unit coverage but no route/browser lifecycle tests | **Confirmed inventory.** 38 test files and 415 passing tests; no `app/api` route test files. Existing examples include [queue tests](../features/exploration/generationQueue.test.mjs), [image persistence tests](../features/exploration/imagePersistence.test.mjs), and [recognition flow tests](../features/recognition/realRecognitionFlow.test.mjs); most coverage is at module/adapter level. | P2; route, auth/owner, browser lifecycle, storage-fault, and no-live-network guard coverage is missing. |
| TD-10 | LangGraph planner module is large and mixed-responsibility | **Confirmed.** Current `spatialPlanningAgent.js` is 490 lines and includes graph state, parsing, tool orchestration, validation/repair, fallback, and trace handling ([graph state](../features/exploration/agent/spatialPlanningAgent.js#L19), [deadline orchestration](../features/exploration/agent/spatialPlanningAgent.js#L193)). Older 507-line figure is stale. | P2; separate only stable seams, with prompt and output golden tests. |

### Additional evidence-supported findings

| ID | Finding | Evidence and impact | Priority |
|---|---|---|---|
| TD-11 | Inline generation has no explicit request-byte limit before JSON parsing/authentication | `legacyGenerationExecution.js` calls `request.json()` before `verifiedGuest()` and does not check content length or bounded-read size. The queue path checks declared and actual body size. An oversized body (including ignored extra fields) can consume route memory before authentication. This is an availability risk; no exploit or production incident was tested ([inline parse](../features/exploration/legacyGenerationExecution.js#L76), [queue size check](../features/exploration/generationQueueEnqueue.js#L18)). | P2; add bounded parsing before JSON decode and auth, with route tests. |
| TD-12 | Maximum inline stage timeouts exceed configured route duration | `/api/generate-space` sets `maxDuration=190s`; agent planning allows 60s, Qwen image generation 120s, and server-side generated-image download 30s. When these stages run sequentially at their ceilings, the configured timeouts total 210s before other work. Whether a host enforces `maxDuration` and the real stage latencies are unknown ([route](../app/api/generate-space/route.js#L26), [planning budget](../features/exploration/agent/planningBudget.js#L6), [image timeout](../lib/qwenImageCore.js#L40), [download timeout](../lib/spaceImageDownload.js#L27)). | P2; define a single end-to-end deadline with per-stage budgets and test the boundary. |
| TD-13 | Cloud history request body cap is based only on Content-Length | `/api/spaces` rejects a declared body above 150,000 bytes, then calls `request.json()` without an actual-byte limit. Missing or misleading length metadata may bypass the intended bound on applicable hosts ([header check](../app/api/spaces/route.js#L148), [JSON parse](../app/api/spaces/route.js#L154)). | P2; use bounded parsing if this route is internet-facing under a host that permits such requests. |

## Inline / Queue architecture decision

### Current evidence

- **Shared work:** both modes use `executeGenerationPipeline` for planning, deterministic prompt compilation, and image generation.
- **Distinct execution responsibilities:** inline mode executes during the route request; queue mode encrypts a durable request, claims a lease, executes in a separate worker, and records queue state independently.
- **Distinct lifecycle records:** queue lease/phase state and generation/history save state are not interchangeable. The status route currently branches on configuration rather than exposing one fully unified projection.
- **Operational uncertainty:** actual hosting duration/concurrency limits, worker deployment and ownership, migration state, monitoring, queue age, provider billing/timeout semantics, and failure recovery in the deployed environment were not available.

### Recommendation

Adopt **Option C as a logical interface, not as a mandate to keep both execution modes forever**:

1. Keep one validated generation command, idempotency identity, orchestration pipeline, and client-visible state projection.
2. Keep inline and queue as explicit execution adapters only while both are needed or deployment facts are unknown.
3. Do not merge the worker into the web process, force queue-only, or remove inline mode during Phase 0/1.
4. Before removing either adapter, verify hosting limits, deployment ownership, migrations, worker health/alerts (if queued), provider outcome semantics, and mock recovery behavior. Record the decision and rejected alternatives in an ADR.
5. Unify public status/progress mapping and lifecycle tests before considering merging their database tables. Preserve queue lease fencing and `needs_review` for unknown paid outcomes.

This reduces application-facing complexity without creating an abstraction that hides the material operational differences between synchronous work and a durable worker.

## Proposed target architecture

```mermaid
flowchart LR
  INPUT["Camera / manual material selection / user request"]
  SNAP["Canonical immutable snapshot"]
  CMD["Authenticated Generate command\nidempotency ID + validated contract"]
  SERVICE["Generation service / lifecycle"]
  ADAPTER{"Execution adapter"}
  INLINE["Inline adapter\nbounded by host deadline"]
  QUEUE["Durable queue adapter\nworker + lease + readiness"]
  PLAN["Deterministic or AI planning\nserver-registry grounded"]
  PROMPT["Deterministic prompt compiler"]
  PROVIDER["Qwen provider adapter"]
  SAVE["Idempotent image/version persistence"]
  STATUS["One owner-scoped status projection\nsaved / failed / needs_review / save_failed"]
  UI["Workspace result / recovery UI"]
  HISTORY["History and local recovery"]
  OPS["Operator health / cost / queue diagnostics"]

  INPUT --> SNAP --> CMD --> SERVICE --> ADAPTER
  ADAPTER --> INLINE --> PLAN
  ADAPTER --> QUEUE --> PLAN
  PLAN --> PROMPT --> PROVIDER --> SAVE --> STATUS
  QUEUE --> STATUS
  SERVICE --> STATUS --> UI
  STATUS --> HISTORY
  STATUS --> OPS
```

This is a logical target only. The execution adapter choice remains open pending operational evidence. No global store is proposed; current camera, selection, and generation state ownership in feature hooks is appropriate.

## Prioritized remediation tasks

Ranked by impact, probability, implementation risk, and dependency order. P0 is not assigned because no critical defect was demonstrated.

| Order | Priority | Task | Acceptance evidence | Relative effort |
|---:|---|---|---|---|
| 1 | P1 | Establish deployed spend controls and atomic semantics for both execution modes | Migration/flag facts recorded without production writes; same budget behavior in inline/queue mock tests; concurrency test and alert ownership defined | M |
| 2 | P1 | Define abort/unknown-outcome and idempotency behavior | Slow fake provider, browser abort, refresh, duplicate submit, and retry prove no automatic second paid request; result remains queryable or explicitly needs review | M |
| 3 | P1 | Make queue rollout/worker operation explicit | If queue is deployed: migration/secret readiness, worker health, queue-age/failure monitoring, and restart/recovery tested; otherwise queue flag remains off | M |
| 4 | P2 | Bound request parsing in inline generation and cloud history routes | Oversized and absent-length bodies are rejected before JSON parsing/auth/resource-heavy work; 400/413 error contract covered | S |
| 5 | P2 | Unify lifecycle status projection and end-to-end deadline | Both modes map into the same client status contract; total deadline is below host limit with explicit per-stage budgets; timeout tests cover save and provider boundaries | M |
| 6 | P2 | Add route-level and browser/fault regression coverage | Generate/status/spaces contract + owner tests; camera teardown/restart, localStorage/IndexedDB, retries, save partial failures; deterministic fake provider and network guard | M |
| 7 | P2 | Make partial persistence recoverable and observable | Idempotent preflight/upload/finalize retries and safe reconciliation tests; no cleanup can delete a committed asset; recovery UI reports storage limitations | M |
| 8 | P2 | Consolidate the request/domain snapshot contract | Legacy and current snapshot fixtures have deliberate normalization/rejection parity across planner modes | M |
| 9 | P2 | Extract cohesive history/recovery and generation flows from `SpaceeHome` | Existing user-visible behavior and navigation/save ordering pass component tests; no global store added without measured need | M–L |
| 10 | P2 | Split/version stable planner seams | Prompt golden fixtures, tool-budget/fallback/deadline tests, and unchanged output semantics before extraction | M |

## Regression risks and measurable acceptance criteria

### Main regression risks

- Camera/material synchronization can regress if snapshot capture is moved away from the render that owns current selection/recognition.
- Navigation and history save can race if `SpaceeHome` is split before stale-closure, generation-ID, and pending-save behavior is tested.
- A new status abstraction can conflate queue execution success with image/history persistence success.
- A request schema migration can reject legacy snapshots or change confidence/position normalization.
- Queue changes can violate lease fencing or re-run a provider request after an unknown outcome.
- Persistence cleanup can delete a committed image or history version if ownership/idempotency is not rechecked.
- Planner prompt/graph extraction can change material grounding or generated plan semantics even if TypeScript/tests still pass.

### Acceptance criteria to retain from the remediation plan

- `npm test`, `npm run lint`, and `npm run build` remain green; add route/browser suites and a no-paid-network guard.
- Mock end-to-end Camera → Materials → Generate → Save → History flow passes **30 consecutive runs** with distinct identities and expected versions.
- Camera lifecycle mock passes **30 start/stop/restart cycles** with no stale callback, duplicate loop, or live stream after teardown.
- Fault tests cover permission denial, lost network, slow/error/unknown fake provider, localStorage unavailable/full, IndexedDB failure, and Storage/finalize failure. Each produces a clear, recoverable state and never silently launches a duplicate paid call.
- Save retries preserve generation identity, owner isolation, material snapshot/version, and committed image bytes.
- Queue mode (if retained) proves worker readiness, lease recovery, needs-review behavior, and queue status visibility in a non-production environment.
- Later Phase 4 target: **six-hour mock soak** and real exhibition device/network rehearsal. Neither was run in Phase 0.

## Existing tests and gaps

### Verified local coverage

- **38 test files; 415 tests passed, zero failed** (`npm test`).
- Pure-module and mock coverage exists for camera-region recognition/stability, material contracts/selection, prompt/planning/agent behavior, generation queue/recovery, image persistence, trace sanitization, and mocked provider transport.
- No test files were found under `app/api`; route behavior is not directly covered by this baseline.
- Coverage percentage was not measured.

### Required additions before high-risk changes

1. Route tests for inline and queue request/response parity, auth failure, malformed/oversized bodies, invalid registry IDs, duplicate IDs, and safe error shapes.
2. Owner/RLS integration tests in a non-production Supabase project for spaces, image access, status/events, public share, and delete/unpublish.
3. Fake-provider delay/timeout/unknown-outcome tests for abort, reload, duplicate submit, and retry identity.
4. Browser tests for camera permission/unmount/restart and snapshot consistency during navigation.
5. Storage-failure tests for localStorage and IndexedDB; assert the UI communicates whether recovery is actually available.
6. Persistence fault matrix for preflight, upload, finalize, retry, duplicate upload, and orphan detection/cleanup.
7. A harness-level no-live-provider/network guard so a future test cannot unexpectedly make paid calls.

## Recommended minimal implementation sequence

1. **Preserve/establish a safe rollback point** around the existing dirty worktree. No unrelated changes may be reset, shelved, overwritten, or silently included. Current branch and dirty state are recorded here; choose an isolated worktree or another explicitly safe approach before source edits.
2. **Verify deployment facts** from authorized, non-production/configuration sources: applied migration IDs, flag names/values without secrets, hosting duration/concurrency, worker ownership/health, monitoring, and provider timeout/billing semantics. Production writes and secret changes are out of scope.
3. **Write a short generation execution ADR** choosing inline, queue, or retained adapters based on those facts. The architectural choice is not yet ready.
4. **Add contract and route regression tests** for both modes before altering status/request code; add fake-provider fault and no-network guards.
5. **Bound request parsing and define the end-to-end deadline**, then unify client-visible lifecycle mapping while preserving current backend entities and IDs.
6. **Address spend/idempotency/unknown outcomes**, with concurrency and recovery tests, before any exhibition use.
7. **Improve save/history recovery**, then extract one cohesive `SpaceeHome` responsibility at a time.
8. **Split planner code only where golden tests demonstrate stable boundaries**; reconcile docs and remove unused state after usage and UI behavior are tested.

## Phase 1 entry criteria

Phase 0 local baseline is reproducible and passes. Phase 1 may begin with focused contract/lifecycle regression tests, but **do not remove an execution path or change persisted contracts** until all of these are true:

- [ ] A safe isolated change/rollback strategy exists that preserves the current modified/untracked worktree.
- [ ] Inline and queue modes, persistent jobs, server image persistence, and required migrations are mapped in a mode/configuration matrix.
- [ ] Hosting duration/concurrency limits, worker deployment ownership/health, and provider cancellation/unknown-result semantics are verified or explicitly recorded as unknown with a conservative design.
- [ ] Deterministic fake-provider tests cannot contact live paid services.
- [ ] Route and browser test approach covers current behavior in both execution modes.
- [ ] Current persisted snapshots, generation IDs, queue/job states, and history versions have compatibility fixtures.
- [ ] An ADR records options, selected logical lifecycle, deployment adapter choice (or why it remains open), rollback, and measurable proof.

Until these criteria are met, Phase 1 must not force queue-only operation, remove inline mode, merge queue/job storage, add Zustand, or alter user-visible camera/material behavior.

## Commands and results

| Command/check | Result | Boundary |
|---|---|---|
| `npm test` | **PASS** — 415 tests, 0 failures, 38 test files | Local Node tests and mocks; not route/browser/live-service proof |
| `npm run lint` | **PASS** — exit code 0 | Static lint only |
| `npm run build` | **PASS** — Next.js 16.4.3 production build; compilation, type validation, and static generation completed | Build does not validate deployed flags, migrations, live auth, Qwen, Supabase, or camera hardware |
| `npm ls --depth=0` | **PASS** — declared top-level dependencies resolve | No install or manifest change performed |
| Test inventory | **PASS** — 38 `*.test.mjs` files; no `app/api` route test files found | Test inventory, not coverage measurement |
| Worktree inspection | Branch `feature/shoji-feedback`; substantial pre-existing modified and untracked files | No pre-existing changes were reverted or cleaned |

No `typecheck` script is configured; production build completed Next’s type-validation stage. No additional standalone typecheck was run.

## Unverified assumptions / outstanding evidence

- Whether the quota-removal migration or queue/persistent-job migrations are applied anywhere.
- Which generation/planner/persistence flags are set in staging or production.
- Whether a worker is deployed, monitored, and owned by an operator.
- Actual hosting `maxDuration` enforcement and request-body limits.
- Live Supabase RLS/Storage policy correctness, provider latency/outcome semantics, Qwen spend, and network quality.
- Real camera/device behavior, browser storage quota/eviction, and six-hour endurance.
- Whether preflight-created rows or uploaded orphan objects exist in any deployed database.

These are not reported as failures or successes; they require authorized environment/deployment evidence or controlled non-production tests.
