# Spaceee Architecture & Technical Debt Audit

**Scope:** Current repository working tree; static source and test inspection only.
**Date:** 2026-11-05
**Status:** Read-only audit. The only task change is this report.

## Executive summary

Spaceee is a Next.js App Router application with browser-side camera recognition, a server-owned material registry and prompt pipeline, optional LangGraph planning, Qwen image generation, Supabase authentication/history, IndexedDB cache, and an optional separately operated generation queue. The system has meaningful trust boundaries and a good amount of deterministic unit coverage.

The main architectural issue is not the camera/material boundary: material overrides and live recognition are kept in focused hooks and collapsed into a snapshot before generation. The largest risks are instead operational and cross-boundary:

1. A migration deliberately removes the per-guest and global generation caps. If applied, authenticated anonymous sessions can continue creating billable generations without the former daily ceilings.
2. The default synchronous path aborts the browser fetch but does not propagate cancellation to server planning or Qwen. Leaving/restarting a request can therefore hide a still-running paid operation.
3. There are several combinations of synchronous/queued execution, client/server image persistence, and job status models. They are documented and partly tested, but make deployment and recovery correctness depend on matching flags, worker availability, and database migrations.
4. `SpaceeHome` combines camera/workspace UI, navigation, history, save/retry, and recovery orchestration in one 451-line client component.
5. A new Zod generation-data contract exists alongside a separate manual request validator; the route still uses the manual validator.

No P0 issue was evidenced in this static audit. The most useful immediate actions are to restore explicit abuse/spend controls, add route-level and lifecycle regression tests, verify the deployed migrations/worker/flags, and then make narrow refactors. Do not start by replacing the state model or merging all persistence paths.

## Scope, evidence, and limits

- The working tree was already heavily modified before this audit, including changes to generation, API, UI, docs, dependencies, and migrations. This report describes that current tree; it does not claim a clean-branch or production comparison.
- No `.env` files or secret values were read. No remote Supabase operations, migrations, camera access, or paid Qwen calls were performed.
- Production feature flags, the applied migration set, active RLS policies, provider spend, and whether a worker is deployed are **not verified**. References to migration effects below describe repository SQL, with live effect conditional on that migration having been applied.
- Test result is the local Node test suite with mocked provider transports, not a live-service or browser acceptance test.

## Current architecture

```mermaid
flowchart TD
  subgraph Browser["Browser / Next.js client"]
    UI["SpaceeHome + WorkspaceShell"]
    CAM["Camera / MediaStream"]
    TM["Teachable Machine region loop"]
    SEL["useMaterialSelection\nmanual overrides + live recognition"]
    SNAP["Captured material snapshot"]
    GEN["useSpaceGeneration"]
    REC["localStorage pending ID\n+ IndexedDB history/cache"]
    GALLERY["History / public gallery"]
    UI --> CAM --> TM --> SEL
    UI --> SEL
    SEL --> SNAP --> GEN
    GEN --> REC
  end

  subgraph Server["Next.js route handlers / server-only modules"]
    API["POST /api/generate-space"]
    VALID["generationRequest validation\ncanonical registry lookup"]
    MODE{"Queue flag enabled?"}
    INLINE["Inline execution\nlegacyGenerationExecution"]
    ENQ["Queue enqueue\nverified guest + encrypted payload"]
    PIPE["generationPipeline"]
    PLAN{"Planner mode"}
    LEGACY["Deterministic legacy planner"]
    AGENT["LangGraph / Qwen planning agent\nvalidated plan + bounded fallback"]
    PROMPT["Deterministic prompt compiler"]
    IMAGE["Qwen image edit API"]
    API --> VALID --> MODE
    MODE -->|no| INLINE --> PIPE
    MODE -->|yes| ENQ
    PIPE --> PLAN
    PLAN --> LEGACY --> PROMPT
    PLAN --> AGENT --> PROMPT
    PROMPT --> IMAGE
  end

  subgraph Durable["Supabase / independently operated worker"]
    QUEUE["generation_job_queue\nleases + encrypted request/result"]
    WORKER["scripts/generation-worker.mjs"]
    STATUS["generation-jobs status/events routes"]
    STORAGE["Private space-images Storage"]
    DB["spaces + space_generations + shared_spaces"]
    JOBS["generation_jobs + generation_events"]
    ENQ --> QUEUE --> WORKER
    WORKER --> PIPE
    WORKER --> STORAGE
    WORKER --> DB
    QUEUE --> STATUS
    JOBS --> STATUS
    STATUS --> GEN
  end

  subgraph SavePaths["History persistence alternatives"]
    CLIENTSAVE["Browser save: IndexedDB\n→ API preflight → Storage upload\n→ API finalize"]
    SERVERSAVE["Optional server-side image persistence\n→ Storage + history rows"]
    IMAGE --> CLIENTSAVE
    INLINE --> SERVERSAVE
    WORKER --> SERVERSAVE
    CLIENTSAVE --> STORAGE
    CLIENTSAVE --> DB
    SERVERSAVE --> STORAGE
    SERVERSAVE --> DB
  end

  DB --> GALLERY
  STORAGE --> GALLERY
```

### Camera/material → generation → save/history trace

1. `SpaceeHome` owns the camera-start/status, workspace navigation, and history UI state. `useLiveRecognition` owns prediction state and loop versioning. The camera gets one `MediaStream`; the Teachable Machine helper predicts sequentially over fixed regions and emits a complete region set ([`useLiveRecognition.js:19`](../features/recognition/useLiveRecognition.js#L19), [`teachableMachine.js:113`](../lib/teachableMachine.js#L113)).
2. `useMaterialSelection` stores manual library overrides only. Camera-origin slots resolve against the latest recognized positions; manual slots resolve against the material registry. Eligibility and snapshot conversion bridge selection into the existing physical-position contract ([`materialSelectionState.js:9`](../features/materials/materialSelectionState.js#L9), [`materialSelectionState.js:38`](../features/materials/materialSelectionState.js#L38)).
3. `generateSpace` captures the selection snapshot and persistence identity/title, switches to the result view, and calls `useSpaceGeneration.generate` ([`SpaceeHome.jsx:344`](../components/SpaceeHome.jsx#L344)). The hook creates a generation ID, verifies/initializes the guest, stores a compact recovery record, then POSTs snapshot, description, refinement image, and persistence context to `/api/generate-space` ([`useSpaceGeneration.js:86`](../features/exploration/useSpaceGeneration.js#L86), [`useSpaceGeneration.js:108`](../features/exploration/useSpaceGeneration.js#L108), [`useSpaceGeneration.js:118`](../features/exploration/useSpaceGeneration.js#L118)).
4. The route chooses between an inline path and queued path using `SPACEEE_GENERATION_QUEUE_ENABLED`. Both validate the selected material IDs against the server registry and share the pipeline. Planner mode chooses the legacy deterministic planner or LangGraph agent; candidate plans are validated before the deterministic prompt compiler constructs the final image prompt ([`generate-space/route.js:28`](../app/api/generate-space/route.js#L28), [`generationRequest.js:99`](../features/exploration/generationRequest.js#L99), [`generationPipeline.js:9`](../features/exploration/generationPipeline.js#L9)).
5. The image provider has a 120-second request timeout. The queue path stores encrypted request/result payloads, uses database lease/heartbeat RPCs, and treats an uncertain in-flight provider call as `needs_review` rather than automatically paying for a duplicate ([`qwenImageCore.js:40`](../lib/qwenImageCore.js#L40), [`generationQueueWorker.js:45`](../features/exploration/generationQueueWorker.js#L45), [`generationQueueWorker.js:87`](../features/exploration/generationQueueWorker.js#L87)).
6. On success, either inline or queued execution can persist the image on the server if `SPACEEE_SERVER_IMAGE_PERSISTENCE=1`; otherwise the client fetches the generated image and `saveSpaceVersion` attempts IndexedDB first, then cloud metadata preflight, direct Storage upload, and API finalize. Subsequent history reads combine owner-scoped cloud records with safe local-only records ([`imagePersistence.js:31`](../features/exploration/imagePersistence.js#L31), [`legacyGenerationExecution.js:166`](../features/exploration/legacyGenerationExecution.js#L166), [`historyRepository.js:84`](../features/exploration/historyRepository.js#L84), [`historyRepository.js:95`](../features/exploration/historyRepository.js#L95), [`SpaceeHome.jsx:139`](../components/SpaceeHome.jsx#L139)).

## Architecture assessment

### Boundaries and state ownership

- **No Zustand is installed or used.** Business state is local React state in `SpaceeHome`/`WorkspaceShell` and focused feature hooks. The recognition hook owns live observations; the selection hook owns manual overrides; the generation hook owns generation/refinement state. This is a reasonable model for the current single-workspace product and avoids an unnecessary global store.
- Material selection is synchronized by deriving camera-owned slots from current recognition and capturing an immutable request snapshot. Workspace restore rehydrates materials as library overrides; the live camera is stopped when viewing a result. There is no confirmed material/camera synchronization defect in the inspected path.
- `activeSpaceIdRef`, `spacesRef`, and async pending refs mirror selected React state to support callbacks/effects that outlive a render. That duplication is defensible for current async flows, though it is hard to reason about when mixed with many independent state variables.
- `SpaceeHome` is the primary architectural hotspot: 20 local state values plus several refs, effects, and navigation/save/retry flows. Component extraction is justified; introducing a store is not.
- The frontend/backend directory split is useful, but responsibilities are distributed among a large controller component, hooks, repositories, route handlers, and worker modules. Feature flags multiply which path a maintainer must reason about.

### Backend, auth, validation, and Supabase

- Server routes call `verifiedGuest()` before owner-scoped private history operations. Supabase service-role use is isolated to server-only modules and checks expected owner IDs. The migrations define owner RLS for private records and a separate published snapshot model ([`server.js:12`](../lib/supabase/server.js#L12), [`generationJobs.js:15`](../lib/supabase/generationJobs.js#L15), [`202610200001_space_history.sql:29`](../supabase/migrations/202610200001_space_history.sql#L29)).
- `cloudContract` validates cloud metadata and image MIME/signature checks are performed before finalizing history. The direct Storage upload is a justified boundary to avoid pushing image bytes through a route request.
- The route does **not** use the new Zod snapshot schema as its single wire contract. It calls `generationRequest.js`, which manually validates/copies the payload; `generationDataContract.js` separately defines Zod snapshot, material context, canonical/legacy plan schemas, and candidate validation. This is a manageable migration bridge today, but two validators can drift.
- Cloud save is intentionally a retryable multi-step workflow, not an atomic transaction: preflight may create a `spaces` row, then the client uploads an object, then finalize writes `space_generations`. This handles payload limits and retry idempotency, but can leave orphan rows/objects after failure. The server persistence path repeats similar ownership and identity checks.
- Static review supports the intended auth/data boundaries. It does not prove that the migrations are applied or that deployed RLS/storage policies match the repository.

### AI pipeline and prompt management

- The separation of responsibilities is sound: deterministic code owns canonical materials, suitability constraints, prompt assembly, and final plan validation; AI is used to propose spatial intent/layout. Material context is reconstructed on the server rather than trusting client-provided facts ([`generationDataContract.js:227`](../features/exploration/generationDataContract.js#L227), [`generationDataContract.js:350`](../features/exploration/generationDataContract.js#L350)).
- LangGraph has model/tool/repair budgets and a 60-second planning deadline; the Qwen planning client sets zero automatic retries. The image call has its own 120-second timeout ([`planningBudget.js:2`](../features/exploration/agent/planningBudget.js#L2), [`qwenPlanningModel.js:8`](../features/exploration/agent/qwenPlanningModel.js#L8), [`qwenImageCore.js:40`](../lib/qwenImageCore.js#L40)).
- The queue’s at-most-once treatment of an uncertain image request is a good paid-call safety property: a crash after `image_in_flight` becomes `needs_review`, not an automatic provider retry ([`202610260002_generation_queue.sql:279`](../supabase/migrations/202610260002_generation_queue.sql#L279), [`GENERATION_QUEUE_WORKER.md:59`](./GENERATION_QUEUE_WORKER.md#L59)).
- A deliberate availability tradeoff exists: in agent mode, a fallback plan is rejected for a non-empty user request so a generic fallback cannot silently claim to fulfill creative intent ([`planningAdapter.js:89`](../features/exploration/planningAdapter.js#L89)). Keep this unless product explicitly chooses different behavior.
- `spatialPlanningAgent.js` is 507 lines and contains graph state, parsing, tool summaries, trace metadata, system instructions, tool execution, validation/repair, fallback, and final graph wiring. The image prompt has a version (`v3`), but the long planner instructions are embedded in orchestration code rather than independently versioned. Extract prompt constants only with golden/contract tests; avoid changing the wording as part of a structural refactor.

### Abstraction assessment

**Keep / justified**

- `useLiveRecognition`, `useMaterialSelection`, and `useSpaceGeneration`: independent hardware, selection, and async-generation lifecycles.
- Server-authoritative material registry, strict material context, plan validation, and deterministic prompt compilation.
- Injected pipeline dependencies and local mock-provider tests; these enable offline tests without paid API calls.
- The queue’s durable lease/fencing model and `needs_review` state for an unknown provider outcome.
- Direct browser-to-private-Storage upload with server preflight/finalize; the image does not belong in ordinary JSON history requests.
- `generationTrace` allowlisting/sanitization; traces intentionally avoid storing prompts, keys, or signed URLs.

**Simplify carefully**

- Use one canonical request/schema boundary instead of parallel manual and Zod snapshot validators, while preserving compatibility for saved legacy snapshots.
- Reduce `SpaceeHome` to composition/navigation; move history mutation/recovery and save orchestration behind focused hooks/services.
- Remove the unused `libraryOpen` state after checking the current UI behavior; panel state already uses `panelView`.
- Make queue/business-job status mapping explicit in one tested adapter. The two tables have different purposes, but consumers should not independently infer a shared workflow state.
- Do not add a generic global state library, another queue abstraction, or more persistence modes without a demonstrated need.

## Top 10 prioritized findings

| # | Priority | Finding | Evidence class | Evidence / impact | Confidence | Effort |
|---|---|---|---|---|---:|---|
| 1 | **P1** | Generation caps are removed in repository migrations. | Confirmed SQL; deployment effect unverified | `claim_space_generation()` counts but always returns `true`; queued enqueue no longer rejects over-limit counts. If applied, verified guest sessions have no daily per-user or project ceiling, increasing abuse and provider-cost exposure. [`202610280001_remove_generation_quota_limits.sql:3`](../supabase/migrations/202610280001_remove_generation_quota_limits.sql#L3), [`202610280001_remove_generation_quota_limits.sql:24`](../supabase/migrations/202610280001_remove_generation_quota_limits.sql#L24), [`202610280001_remove_generation_quota_limits.sql:93`](../supabase/migrations/202610280001_remove_generation_quota_limits.sql#L93) | 10/10 code; live apply unknown | S–M |
| 2 | **P1** | Synchronous cancellation does not cancel paid server work. | Confirmed code path; cost impact conditional | Browser aborts its `fetch` on cleanup/reset, but `executeLegacyGeneration` runs planning and Qwen without the request signal; Qwen has its own 120s timeout. Navigation/retry can therefore hide a still-running provider call and permit another generation. [`useSpaceGeneration.js:26`](../features/exploration/useSpaceGeneration.js#L26), [`legacyGenerationExecution.js:23`](../features/exploration/legacyGenerationExecution.js#L23), [`generationPipeline.js:76`](../features/exploration/generationPipeline.js#L76), [`qwenImageCore.js:40`](../lib/qwenImageCore.js#L40) | 9/10 | M |
| 3 | **P1** | Operational reliability depends on out-of-band queue configuration and worker service. | Conditional operational risk | Queue mode is opt-in; route returns accepted async jobs while the worker is an independent process and is not launched by Next. If the flag is enabled without an available worker, requests remain queued and clients eventually stop polling. Docs already require external worker deployment/monitoring; no application health/age alarm is evident. [`generate-space/route.js:29`](../app/api/generate-space/route.js#L29), [`GENERATION_QUEUE_WORKER.md:5`](./GENERATION_QUEUE_WORKER.md#L5), [`GENERATION_QUEUE_WORKER.md:79`](./GENERATION_QUEUE_WORKER.md#L79), [`generationRecovery.js:95`](../features/exploration/generationRecovery.js#L95) | 8/10 conditional | S–M |
| 4 | **P2** | Recovery depends on browser storage writes whose failure is silently ignored by the caller. | Confirmed handling gap; impact conditional | `savePendingGeneration()` can return `false` for invalid/full/unavailable localStorage, but `useSpaceGeneration` ignores all three return values. On refresh, the client then has no generation ID to query. This is especially relevant if browser storage is disabled/full or a private window evicts it. [`generationRecovery.js:55`](../features/exploration/generationRecovery.js#L55), [`useSpaceGeneration.js:116`](../features/exploration/useSpaceGeneration.js#L116) | 9/10 | S |
| 5 | **P2** | Cloud history persistence is a multi-step saga with incomplete orphan cleanup. | Confirmed multi-step flow; orphaning is a failure-mode risk | API preflight can create the space row before image upload; finalization later validates the object and writes the generation row. Failures between these stages can leave empty metadata rows or orphaned Storage objects. Retry behavior is intentionally idempotent, but there is no visible reconciler/TTL cleanup in this path. [`spaces/route.js:163`](../app/api/spaces/route.js#L163), [`spaces/route.js:172`](../app/api/spaces/route.js#L172), [`spaces/route.js:181`](../app/api/spaces/route.js#L181), [`historyRepository.js:109`](../features/exploration/historyRepository.js#L109) | 8/10 | M |
| 6 | **P2** | Generation request validation is duplicated across manual and Zod contracts. | Confirmed duplication; drift is a future risk | Active API uses `generationRequest.validateGenerationSnapshot`; the Zod `MaterialSnapshotSchema` and `validateMaterialSnapshot` live separately in the agent contract. The legacy/canonical plan adapters add a further compatibility boundary. Drift can yield a request accepted in one path and rejected in another. [`generationRequest.js:32`](../features/exploration/generationRequest.js#L32), [`generationDataContract.js:22`](../features/exploration/generationDataContract.js#L22), [`generationDataContract.js:227`](../features/exploration/generationDataContract.js#L227) | 9/10 | M |
| 7 | **P2** | `SpaceeHome` is a high-coupling workspace controller. | Confirmed structure; regression impact is risk | One 451-line component owns 20 state values, camera-to-selection wiring, navigation guards, guest recovery, result persistence, history refresh, and CRUD/share actions. This raises stale-state and regression risk and makes feature work harder to isolate. [`SpaceeHome.jsx:29`](../components/SpaceeHome.jsx#L29), [`SpaceeHome.jsx:35`](../components/SpaceeHome.jsx#L35), [`SpaceeHome.jsx:139`](../components/SpaceeHome.jsx#L139), [`SpaceeHome.jsx:344`](../components/SpaceeHome.jsx#L344) | 10/10 | M–L |
| 8 | **P2** | Queue and generation-job tables model related states separately. | Confirmed state duplication; reconciliation impact is risk | Queue status (`queued/claimed/running/succeeded/needs_review`) and job/persistence status (`running/image_generated/save_failed/saved/failed`) are separate, and status routes map between them. The split supports queue and non-queue job tracking, but creates reconciliation and UI-mapping complexity. [`202610260001_generation_jobs.sql:7`](../supabase/migrations/202610260001_generation_jobs.sql#L7), [`202610260002_generation_queue.sql:8`](../supabase/migrations/202610260002_generation_queue.sql#L8), [`status/route.js:45`](../app/api/generation-jobs/status/route.js#L45), [`status/route.js:52`](../app/api/generation-jobs/status/route.js#L52) | 8/10 | M |
| 9 | **P2** | Existing tests are broad at the pure-module level but do not exercise API routes or real browser/storage lifecycles. | Confirmed test inventory | 38 test files and 415 passing tests cover recognition, contracts, planning, queue/recovery, and persistence helpers; no `app/api` route test files were found. Auth/RLS, request limits, status response integration, abort behavior, multi-tab guest initialization, and browser IndexedDB/localStorage failure paths therefore lack direct regression coverage. | 10/10 for inventory | M |
| 10 | **P2** | AI planning orchestration and prompt instructions are concentrated in a large, mixed-responsibility module. | Confirmed code structure; change risk | `spatialPlanningAgent.js` combines graph state, prompt text, tool loop, output parsing, validation, repair, fallback, and tracing in 507 lines. Planner instructions lack the explicit versioning used by the image prompt. Changes are difficult to review independently and may alter behavior unintentionally. [`spatialPlanningAgent.js:182`](../features/exploration/agent/spatialPlanningAgent.js#L182), [`spatialPlanningAgent.js:249`](../features/exploration/agent/spatialPlanningAgent.js#L249), [`spatialPlanningAgent.js:439`](../features/exploration/agent/spatialPlanningAgent.js#L439), [`promptGeneration.js:7`](../features/exploration/promptGeneration.js#L7) | 9/10 | M |

### Other confirmed debt / documentation drift

- **P3 — dead state:** `libraryOpen` is written but its state value is never read; `panelView` is the operative value. This is minor dead state, not a user-visible defect ([`SpaceeHome.jsx:40`](../components/SpaceeHome.jsx#L40)).
- **P2 — documentation drift:** `docs/architecture/01-current-architecture.md` contains claims contradicted by the current tree: it says the description is draft-only and not sent to generation ([line 249](./architecture/01-current-architecture.md#L249)), while `generateSpace` sends it in the snapshot request path; it also predates the current cloud history, queue, and recovery implementation. Treat it as historical until reconciled.
- **P3 — onboarding debt:** `README.md` is still mostly the generic create-next-app guide. It does not describe the actual worker, history setup, deployment flags, or safe test workflow.
- **P3 — possible stale experiments:** preview/test routes and scripts exist. Their presence alone does not prove they are dead or safe to remove; audit route exposure and explicit production gating before pruning.
- Per route, malformed/untrusted inputs often receive safe generic errors, but several UI/repository paths intentionally suppress local-storage or cache exceptions. Where persistence can be lost, convert silent `false`/fallbacks into a visible degraded-state signal and structured diagnostic.

## Reliability and security notes

- **No confirmed auth bypass found in the inspected paths.** Private reads/writes use verified guest identity and Supabase owner RLS in the checked code/migrations. Production policy state remains unverified.
- **Do not auto-retry an unknown image result.** The current queue's transition to `needs_review` after an image request is in flight is appropriate to prevent duplicate paid generation.
- **Generation request size differs by mode.** The queue enqueue path checks a 20 MB body limit; the synchronous route reads JSON without an explicit equivalent request-byte limit. Snapshot/text fields are validated after parsing, but oversized extra fields can still be read/allocated before rejection. Add a bounded body reader if synchronous mode remains supported.
- **Queue result retention and operations matter.** The queue docs state the worker is separate and encrypted results are retained until a deliberate retention policy is introduced. Validate monitoring, retention, key rotation, and stuck-job handling before enabling the flag.
- **History/image persistence is carefully owner-scoped but non-atomic.** Preserve immutable IDs and idempotent retries; add reconciliation/cleanup rather than replacing the flow with one large image-body API.

## Existing test coverage and missing regression tests

**Observed coverage**

- `npm test`: 415 tests passed, zero failed, across 38 test files.
- Existing focused coverage includes material selection, region recognition/stabilization, server request and material contracts, prompt generation, LangGraph agent behavior, queue lease/recovery, image persistence, trace sanitization, and local mock provider behavior.
- Generation transport tests use mocked `fetch`; this audit did not contact Qwen.

**Missing/high-value tests**

1. Route-handler tests for `/api/generate-space` in both feature-flag modes: auth failures, malformed/oversized bodies, invalid registry IDs, provider errors, and response/error shape.
2. API tests for `/api/spaces` preflight/upload/finalize, ownership conflict, duplicate upload/finalize, partial failure, orphan reconciliation, and image-signature rejection.
3. Status/events route tests for wrong owner, missing job, invalid event metadata, queue-success/job-save-failed mapping, and persistence retry outcomes.
4. Browser lifecycle tests for getUserMedia permission/unmount races, recognition loop teardown, repeated camera restart, generation cancellation, and result changes during pending saves.
5. Storage-failure tests where localStorage is disabled/full and IndexedDB is unavailable/quota-exceeded; assert the UI still communicates whether recovery is possible.
6. DB/integration verification in a non-production Supabase project for migrations, RLS, Storage policies, concurrent enqueue/claim, lease expiry at each phase, and public-share unpublish behavior.
7. A no-live-provider test guard for the entire `npm test` command (or explicit harness-level network denial), so future tests cannot accidentally perform paid calls.

Coverage percentage was not measured. No route test files were found under `app/api`.

## Refactor recommendations: benefit and regression risk

| Recommendation | Expected benefit | Main regression risk / guard |
|---|---|---|
| Reinstate explicit, atomic per-owner and project-wide generation limits; pair with alerting/rate controls. | Bounds abuse and provider spend in both synchronous and queued modes. | Legitimate users may hit limits; define behavior, retry window, and clear UI. Test concurrency and both route modes against the same budget semantics. |
| Treat queue enablement as an operational rollout gate: verify migration, worker readiness, queue age, failure/needs-review rates, and persistence completion. | Prevents accepted jobs from silently accumulating without a worker. | Do not automatically fall back to inline execution on worker health failure; that can duplicate paid work. Provide explicit failure or controlled operator action. |
| Make synchronous cancellation semantics explicit. Prefer queue-backed execution for long work; otherwise record idempotent generation identity and communicate “request may still complete” when cancellation cannot stop the provider. | Avoids hidden spend and duplicate user attempts. | Provider completion can race cancellation; tests must assert no automatic resubmission and correct terminal status. |
| Consolidate request validation on one canonical schema with a deliberate adapter for legacy history. | Prevents contract drift and reduces validation duplication. | Legacy snapshots and stored plans may be rejected or normalized differently; add compatibility fixtures before changing acceptance. |
| Extract `SpaceeHome` by responsibility: workspace navigation/draft, generation-result persistence/recovery, and history CRUD/share. Keep state local to the relevant hook/component. | Smaller units, clearer ownership, easier lifecycle tests. | Stale closures and ordering across async save/navigation are likely regressions; add component-level tests before extraction. |
| Add a single tested mapper for queue/job/persistence statuses and a cleanup/reconciliation policy for preflight rows and orphaned objects. | Reduces state interpretation and storage leakage. | DB migration/backfill risk; preserve the current retry-idempotency guarantees and ensure cleanup never deletes a committed image. |
| Split planner prompts/tool logic from graph orchestration without changing prompt content; version planner instructions and add golden/contract tests. | Easier review and clearer model/tool boundaries. | Tiny prompt changes can materially change generated plans. Keep byte-for-byte prompt fixtures or explicit reviewed version changes. |
| Remove dead state and reconcile the existing architecture and README docs after behavior stabilizes. | Less misleading onboarding and lower maintenance noise. | Old docs may contain still-relevant historical constraints; label superseded sections rather than deleting useful migration context. |

## Recommended minimal refactor sequence

1. **Verify deployment facts without changing code:** determine which migrations are applied, current generation flags, worker liveness, retention, and spend alerts. Do not infer this from local `.env` files or docs.
2. **Close the cost-control gap first:** implement a reviewed atomic limit/abuse policy that applies to both queue and synchronous generation; add concurrency tests and provider spend alerting.
3. **Add API/lifecycle regression coverage:** focus first on request aborts, route validation/auth, queue status mapping, local storage failure, and multi-stage save retries.
4. **Clarify operational modes:** document and validate the supported combinations of queue, persistent jobs, and server image persistence. Add observable readiness/queue-age reporting; do not silently switch modes.
5. **Unify wire validation:** consolidate the client request schema and canonical server material/plan contract, with fixtures for persisted legacy records.
6. **Extract `SpaceeHome` incrementally:** move one cohesive flow at a time (history persistence/recovery first), retaining its public props and behavior; remove `libraryOpen` only with the panel test.
7. **Separate/version planner prompt content:** preserve current strings and add golden tests before any prompt edits.
8. **Reconcile docs and prune experiments only after checking deployment route exposure and active usage.**

## Areas that should remain unchanged

- Keep live camera recognition and physical-region stability in the recognition feature; the generation request should consume a captured snapshot, not a streaming camera object.
- Keep server-owned registry/profile facts authoritative. Do not accept client-supplied names, material properties, or application suitability as trusted generation context.
- Keep deterministic prompt construction and strict candidate-plan validation as the boundary around AI-generated planning.
- Keep guest verification, private Storage, owner-scoped RLS, and server-only service-role credentials.
- Keep queue lease fencing and `needs_review` for unknown in-flight provider results; do not blindly retry paid work after a worker crash.
- Keep immutable generation IDs and retryable direct Storage uploads. Do not route large image bytes through general JSON APIs or expose signed/private object URLs.
- Do not introduce Zustand solely to centralize current UI state. First reduce the parent coordinator and test the existing feature-local ownership.

## Commands and results

| Command | Result |
|---|---|
| `npm test` | **Passed:** 415 tests, 0 failures. Provider transport tests are mocked. |
| `npm run lint` | **Passed:** exit code 0; no lint errors reported. |
| `npm run build` | **Not run.** No production build or live-service validation is claimed. |
| Supabase migrations / live API calls | **Not run.** No database writes or paid AI calls were made. |
