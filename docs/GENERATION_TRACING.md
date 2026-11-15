# SPACEEE Generation Tracing — P2

**Scope:** Observability for the existing synchronous generation route and its separate browser persistence flow. No LangGraph, job queue, paid API call, database migration, or production deployment is part of P2.

## Trace architecture

The shared Zod contract and best-effort recorder live in `features/exploration/generationTrace.js`. A browser-created UUID is sent in `X-Spaceee-Generation-Id` to `POST /api/generate-space`; the server returns the same header on success and handled failures. The ID is diagnostic only. Authentication still uses `verifiedGuest()` and quota still uses `claim_space_generation`; the ID grants no access and is not an idempotency key.

```text
Material snapshot / browser UUID
  → POST /api/generate-space (same UUID in response header)
  → request validation → verified guest → quota
  → Qwen text planner or deterministic fallback → final prompt → Qwen image request
  → result state → browser image load
  → provider image download → IndexedDB → Supabase preflight
  → direct Storage upload → Supabase finalization → history refresh
```

The result image can render before persistence settles. `frontend_result.state` means the API returned a usable image URL; `frontend_result.image_load` reports whether the browser actually loaded it. `persistence.flow` reports local/cloud save outcomes independently. The full lifecycle is not assigned one misleading success flag.

The live route's business steps remain in the same order. `app/api/generate-space/route.js` now delegates them to `executeLegacyGeneration()` so mock tests can inject Auth, quota, planning, and Qwen boundaries without network access. The response body's existing business fields and error messages are unchanged. Only the diagnostic header is added. `generationRequest.js` still builds its preliminary prompt before Auth/quota; the trace calls this `prompt.preflight` and does not count it as the final image prompt.

## Event contract

`GenerationTraceEventSchema` requires:

| Field | Meaning |
|---|---|
| `generation_id` | UUID for one user-initiated generation or refinement; new UUID on a full generation retry |
| `event_id` | UUID for one event, including each start/end event |
| `attempt_id` | UUID for a storage-only retry; otherwise `null` |
| `timestamp` | ISO 8601 timestamp with offset |
| `scope` | `frontend` or `backend` |
| `stage`, `event_type` | Stable stage and dot-separated operation name |
| `status` | `started`, `completed`, `failed`, or `skipped` |
| `duration_ms` | Elapsed milliseconds on span completion/failure; `null` for point events |
| `error_code` | Uppercase safe code on failure; otherwise `null` |
| `metadata` | Flat allowlisted string, nonnegative integer, boolean, or null values |

The recorder validates every event before handing it to a sink. Logger/storage errors are swallowed at the trace boundary so they do not turn a successful generation or save into a failure. Trace timestamps and durations describe instrumented operations, not queue time or browser paint time. Events from separate clocks should be sorted by timestamp for inspection, but small cross-machine clock skew is possible.

## ID lifecycle and retries

1. `useSpaceGeneration.submitGeneration()` creates a UUID for each generation/refinement invocation. The captured material snapshot and client session event use that ID.
2. The fetch carries the ID in `X-Spaceee-Generation-Id`. The API accepts a syntactically valid UUID for correlation; if absent or invalid, it generates a new server ID and returns it even on handled validation/Auth/quota/provider errors. An unexpected response ID mismatch is recorded client-side.
3. The resulting generation state carries the ID into `SpaceeHome`'s asynchronous persistence effect. A new generation's `space_generations.id` uses the same UUID; it remains a UUID as required by the existing cloud contract. Existing history records keep their existing IDs.
4. Client preflight/finalization requests to `/api/spaces` carry the ID; that route records server spans. Direct Supabase Storage upload is visible from the client span only.
5. Full **generation retry** makes a new `generation_id`, reclaims quota, and can make new AI calls. **Storage-only retry** retains the generation/record ID, creates a new `attempt_id`, and makes no AI call. It can repeat local save/preflight/upload/finalize idempotently.

There is no retry of a failed image request inside the Qwen module. `attempt_id` does not confer authorization or imply a new generated version.

## Stage events

| Stage | Main event(s) | What a failure or skip means |
|---|---|---|
| `selection` | `selection.captured` | Browser selected snapshot; server revalidates trusted IDs |
| `request` | `request.fetch`, `request.validate`, `request.correlation` | Network, JSON, or snapshot/request validation issue |
| `authentication` | `authentication.client_session`, `authentication.verify` | Guest session unavailable |
| `quota` | `quota.claim` | Usage-counter RPC unavailable or authentication rejected |
| `planning` | `planning.resolve` | Overall plan source `ai`, `fallback`, or `reused` |
| `planning_model` | `planning_model.run` | Text provider request failed/invalid; skipped for missing key, prior plan reuse, or injected test planner |
| `planning_fallback` | `planning_fallback.run` | Completed only when deterministic fallback ran; skipped for valid AI/prior plan |
| `prompt` | `prompt.preflight`, `prompt.compile` | Preflight is the existing validation-time build; compile is the final image prompt |
| `image` | `image.generate`, `image.provider` | Provider HTTP/parse/missing image/timeout status and request ID when available |
| `response` | `response.sent` | HTTP status emitted by the generation route |
| `frontend_result` | `frontend_result.state`, `frontend_result.image_load` | API URL received versus actual result image load; restored history has no new generation trace |
| `image_download` | `image_download.fetch`, `image_download.server` | Client fetch and app proxy download of the temporary provider URL |
| `indexeddb` | `indexeddb.save`, `indexeddb.mark_cloud` | Local save or cloud-status update |
| `supabase_preflight` | `.request`, `.server` | Client fetch and server metadata/ownership validation |
| `storage_upload` | `storage_upload.put` | Direct browser upload to the existing private bucket |
| `supabase_finalize` | `.request`, `.server` | Client fetch and server image verification/metadata write |
| `persistence` | `persistence.flow`, `persistence.request`, `persistence.deduplicated` | Overall local/cloud outcome or duplicate in-flight save |
| `history_refresh` | `history_refresh.list` | Recent Spaces reload after save; a cloud read failure can coexist with a saved result |
| `persistence_retry` | `persistence_retry.run` | Storage-only retry with a distinct `attempt_id` |

`skipped` is recorded only where execution reaches an optional branch. A request rejected during validation has no fabricated later planning/image events. Some browser steps do not occur when a tab closes; absence of events is not proof of success or failure.

## AI usage and latency

The Qwen text request records provider, actual configured model ID, request count, HTTP status, provider request ID when returned, duration, safe error code, and input/output tokens **only** if the provider returns nonnegative integer usage. Image request records the image model, request count, requested size, HTTP status, actual count of returned image URLs, provider request ID, and actual returned token usage if present. Missing usage is `usage_status: "unknown"`; no token or cost estimate is invented. The downloaded Blob's `image_bytes` is an observed file size; the requested image dimensions are not reported as confirmed output dimensions. No billing ledger is introduced.

The planner's normal non-OK/malformed response can fall back deterministically. `planning_model` and `planning_fallback` events make that visible. A valid prior plan can skip both. Image failures do not invoke a hidden fallback image model.

## Logging security and retention

The structured event metadata is allowlisted. It can contain counts, booleans, model IDs, safe provider request IDs, status codes, prompt SHA-256 hash/length, and observed image bytes. It cannot contain API keys, Authorization/Supabase tokens, raw prompts, user descriptions, full provider payloads, private URLs, images, Base64, or arbitrary error messages. Error codes are format checked. The prompt hash is for comparing prompt identity in logs; it is not a copy of prompt text.

Backend events are JSON lines prefixed with `spaceee.trace` in the server's standard output. Their durability depends on the deployment log collector and its retention policy; this app does not add a trace database. Frontend events are printed to the console only outside production and kept in a bounded, tab-local `sessionStorage` array (`spaceee-generation-traces-v1`, last 300 events). They disappear when that tab session ends and are not centralized. Browser storage can be unavailable or full without affecting generation. The system therefore offers best-effort cross-end correlation, not an audit-grade permanent record.

P5 adds an optional durable copy using the same P2 event schema. It is controlled only by the server-side `SPACEEE_PERSISTENT_GENERATION_JOBS=1` flag and remains off by default; see [Persistent Generation Jobs](./PERSISTENT_GENERATION_JOBS.md). The existing log and tab-local sinks remain in place, and the persistent copy is operational lifecycle data rather than a billing ledger.

## Developer debugging guide

1. In the browser Network panel, find `POST /api/generate-space` and copy the `X-Spaceee-Generation-Id` response/request header. On errors, the handled API response also includes it. The ID may also appear in development `spaceee.trace` console entries.
2. Filter backend logs for `spaceee.trace` and that UUID. Export relevant server log lines as UTF-8 text. For local development, redirect `npm run dev` output to a log file if needed.
3. In the same browser tab, inspect `JSON.parse(sessionStorage.getItem('spaceee-generation-traces-v1') || '[]').filter(e => e.generation_id === '<UUID>')`. Export the resulting array as JSON if a combined timeline is needed. Do not paste private application data into public tools.
4. Run `node scripts/view-generation-trace.mjs <UUID> server.log browser-trace.json`. It accepts one or more files, or stdin if no files are given. It validates events, ignores unrelated log lines, deduplicates by `event_id`, filters to the UUID, sorts timestamps, and shows stages/status/duration/safe metadata. Try the committed fixture: `node scripts/view-generation-trace.mjs 11111111-1111-4111-8111-111111111111 docs/examples/generation-trace.mock.json`.
5. Check `planning_model` and `planning_fallback` first for model/fallback behavior, then `image.provider` for provider outcome, `frontend_result.image_load` for display, and `persistence.flow` plus child storage stages for durability. A save retry appears under the same `generation_id` with a new `attempt_id`.

The [complete 50-event simulated JSON trace](examples/generation-trace.mock.json) covers selection, client/API handoff, Auth, quota, successful Qwen text and image calls, fallback skip, prompt hash, browser image load, local/cloud save, and history refresh. Its IDs, usage figures, timings, and provider request IDs are invented; the fixture is schema-validated by a test. A short excerpt of its exact event shape is:

```json
{
  "generation_id": "11111111-1111-4111-8111-111111111111",
  "event_id": "00000000-0000-4000-8000-000000000001",
  "attempt_id": null,
  "timestamp": "2026-10-26T08:00:00.000Z",
  "scope": "frontend",
  "stage": "selection",
  "event_type": "selection.captured",
  "status": "completed",
  "duration_ms": null,
  "error_code": null,
  "metadata": { "material_count": 3, "version": 1 }
}
```

## Mock coverage, source changes, and limits

Mock tests cover ID creation/header propagation, Zod validation, cross-end correlation, event duration, safe metadata, actual/unknown usage, normal generation, planner fallback, image timeout, Auth/quota rejection, malformed JSON, local-save/cloud-upload separation, storage-only retry, and logger failure. `generationTrace.test.mjs` also validates every event in the example fixture. The route test injects fake Auth/quota/planner/image functions; it does not contact Supabase or Qwen. React image rendering, browser IndexedDB/Storage, real provider response variants, distributed clock skew, and production log collection are not end-to-end tested in P2.

Final local verification on 2026-10-26: the three dedicated trace test files passed **16/16**; `npm test` passed **160/160**; `npm run lint`, `npm run build`, and `git diff --check` passed. The first lint run picked up an existing `.next-locale-verify` Turbopack output directory; `eslint.config.mjs` now ignores that generated directory, and lint then passed without deleting user files.

| Changed area | Purpose |
|---|---|
| `generationTrace.js`, `persistenceTrace.js`, `legacyGenerationExecution.js` | Shared contract, safe recorder, persistence wrapper, injectable legacy route execution |
| `generationRequest.js`, `spatialPlanning.js`, `lib/qwenImage.js`, `app/api/generate-space/route.js` | Validation, planner/fallback, final prompt, Qwen and API spans |
| `useSpaceGeneration.js`, `SpaceeHome.jsx`, `LiveRefinementResult.jsx`, `RefinementExperience.jsx` | Client ID, result image load, download/save/history flow |
| `historyImages.js`, `historyRepository.js`, `app/api/download-space/route.js`, `app/api/spaces/route.js` | Download and local/cloud persistence/retry correlation |
| `scripts/view-generation-trace.mjs`, `docs/examples/generation-trace.mock.json` | Local/test timeline viewer and complete mock example |
| `*.test.mjs` trace tests | Deterministic mock verification |

The P0 baseline described no durable generation ID or trace ledger. P2 added correlation and stage events; P5 adds an opt-in durable copy without changing the P2 event contract. P1's canonical `MaterialContext`/`SpatialPlan` validators remain separate future contracts. The live route still uses the legacy plan and response shape, including `visualCue` and `composition`. The main workspace still does not expose hook-level refinement, despite its underlying support. P2 does not change those behaviors.

For P3, LangGraph nodes can accept the same `generation_id`, emit the same `GenerationTraceEventSchema`, and use `attempt_id` for retry spans. Node-specific stages can be added to the schema without changing the existing request/response body. Agent state should carry validated P1 contract objects and diagnostic IDs separately; neither trace metadata nor a client ID should be treated as trusted material data or authorization.
