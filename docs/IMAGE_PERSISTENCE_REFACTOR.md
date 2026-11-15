# P7 — Image Generation and Persistence Refactor

## Scope and rollout

The new server-side image persistence path is opt-in: `SPACEEE_SERVER_IMAGE_PERSISTENCE=1`. It is unset by default. P7 does not change the deployed configuration, apply a database migration, start the queue, or call a paid API. The existing browser download, IndexedDB, and cloud-save flow remains the fallback when the flag is off or a server save fails.

This implementation was checked against P0–P6 documents and the actual Image API, P1 request/History contracts, P2 trace, P5 Jobs/Events, and P6 queue/lease code. The owner previously reported that the P5 migration was applied to the formal Supabase project; the P6 migration was not applied as part of these phases and has not been verified against any live database here. The queue remains independently gated by `SPACEEE_GENERATION_QUEUE_ENABLED=1`.

## Shared data flow

```mermaid
flowchart TD
    A[Validated three-material snapshot] --> B[P4 Legacy or Agent planning and unchanged prompt compiler]
    B --> C[Shared image provider adapter]
    C --> D[Existing Qwen image-2.1-turbo request: one call]
    D --> E[Temporary trusted DashScope URL]
    E --> F{Execution path}
    F -->|Synchronous| G[Download, verify, private Storage and History before HTTP result]
    F -->|Queue| H[Lease-fenced finish stores encrypted result]
    H --> I[Worker save or owner-verified status recovery]
    I --> G
    G -->|Saved| J[Stable /api/spaces/image?version=ID]
    G -->|Save failed, URL still usable| K[Existing browser local/cloud save fallback]
    G -->|URL expired or unknown| L[Needs review; no provider retry]
```

`lib/imageProviderAdapter.js` is the one Image Provider entry point used by the synchronous wrapper and queue worker. It delegates to `qwenImageCore.js`; the existing `qwen-image-2.1-turbo` default, Qwen endpoint, base image, prompt, `n: 1`, size, `prompt_extend: false`, watermark setting, timeout, and provider usage tracing are unchanged. The provider call remains in `executeGenerationPipeline()` exactly once per normal generation. `persistGeneratedImage()` never calls the provider.

The browser assigns the Space UUID before generation but creates no History record until an image exists. It sends a small `persistence` context (`spaceId`, `version`, `title`, `initialRequest`); the server derives `ownerId` only from the verified Guest or a claimed queue job. Existing generation response fields remain present. On server save, `imageUrl` becomes the stable, owner-protected image route and `serverPersisted: true` tells the UI to refresh History without uploading the same image again. The client converts that stored image to the existing PNG refinement input when possible. Other clients without a valid persistence context keep the old response path.

## Validation, ownership, and idempotency

The server validates the Space/version context, the exact three canonical Registry materials and their order, the authenticated owner, and the immutable `(ownerId, spaceId, generationId)` Storage path. It accepts only a trusted HTTPS DashScope OSS host without redirects or credentials. The download has a 30-second timeout and 20 MiB limit, and requires PNG/JPEG/WebP MIME plus matching file signature. The private Storage object is downloaded and byte-hash-verified before a visible `space_generations` row is committed. History retains the P1 snapshot, spatial plan, version, refinement instruction, and the existing Space title/initial request shape.

Reentry checks an existing History row and private object first. A saved result returns the stable URL without touching the temporary URL. If an object upload succeeded but the History insert was interrupted, the deterministic path permits a storage-only resume; duplicate objects are accepted only when their bytes match. A mismatched object, foreign owner, or conflicting version is rejected. P5 `history_version_id` remains distinct from the P2 `generation_id` and `attempt_id`, even though the current one-generation-per-version client uses the generation UUID as the History row ID.

## Stages and existing status contracts

| P7 stage | P2 event | Durable P5 / P6 status |
| --- | --- | --- |
| `image_requested` | `image.requested` | P5 `running`; P6 `running(image_in_flight)` |
| `image_generated` | `image.generated` | P5 `image_generated` after queue finish or synchronous result |
| `persisting` | `persistence.persisting` | P5 remains `image_generated` |
| `saved` | `persistence.saved` | P5 `saved` with History link; P6 `succeeded` |
| `save_failed` | `persistence.save_failed` | P5 `save_failed`; P6 may remain `succeeded` because its provider result is durable |
| `needs_review` | `generation.needs_review` / `image.needs_review` | P6 `needs_review` for uncertain provider/lease result; owner status response projects `needs_review` if a checkpointed URL expired without a saved image |

No new database status enum or conflicting queue phase was added. P2 event fields and metadata use the existing allowlist, so signed URLs, prompts, image bytes, tokens, and keys are never stored in trace events.

## Recovery and cost protection

| Failure | Behavior |
| --- | --- |
| Image API timeout, lost lease, or unknown provider result | No automatic second image call. Queue uses P6 `needs_review`; the opt-in synchronous response marks `needsReview` and tells the user not to retry blindly. |
| Temporary URL download fails before upload | No History version is committed. An expired URL requires review; a transient error can be retried while the URL lives. |
| Storage upload fails | Existing result/URL is retained. Only download and Storage/History are retried; Qwen is never called by the persistence service. |
| Worker crashes after fenced queue finish | Encrypted queue result holds the server-produced URL and small persistence context. The owner-verified status route can resume save without another provider call. |
| Worker crashes before fenced finish | P6 lease recovery moves image-in-flight work to `needs_review`; it never resubmits a potentially paid image request. |
| Upload succeeds but History insert fails | The same deterministic private object is hash-checked and the same History version is linked on reentry. |
| Repeated save/status request | Existing private object and History row return the same stable image URL; no duplicate generation or upload is required. |

Queue recovery uses the P6 encrypted `result_ciphertext` only after `finish_generation_job` succeeds under the active lease token. The worker then attempts immediate persistence. The status route can also recover with a fresh owner check. It strips the internal `__persistence` context before responding. Both paths use the same `persistGeneratedImage()` implementation and P5 Jobs/Events where enabled. Neither save path creates a second Qwen call.

## Files changed in P7

- `lib/imageProviderAdapter.js`, `lib/qwenImage.js`, `features/exploration/generationQueueWorker.js`: common Image Provider boundary.
- `lib/spaceImageDownload.js`, `features/exploration/imagePersistence.js`: trusted bounded download, private Storage verification, History association and idempotent recovery.
- `features/exploration/generationPipeline.js`, `features/exploration/legacyGenerationExecution.js`, `app/api/generate-space/route.js`: P2 stages, opt-in synchronous save and unknown-result handling.
- `features/exploration/generationQueueEnqueue.js`, `scripts/generation-worker.mjs`, `app/api/generation-jobs/status/route.js`: encrypted queue checkpoint, immediate server save, owner-verified storage-only recovery.
- `features/exploration/useSpaceGeneration.js`, `components/SpaceeHome.jsx`: early Space ID/context and stable-image delivery without duplicate browser upload; old save path stays available.
- `features/exploration/imagePersistence.test.mjs`, existing generation execution/queue tests: Mock coverage.

## Verification

`npm test`: **230 passed, 0 failed**. Mock cases cover single provider call, success, private object/History restore, download failure, expired URL, Storage failure and retry, duplicate save, mismatched duplicate, owner/material rejection, worker checkpoint, unknown result, and lease behavior. `npm run lint`: passed. `npm run build`: passed. `git diff --check`: passed with Git line-ending warnings from the pre-existing working tree. No live Qwen or Supabase request was made by P7 verification.

## Remaining limits and review gates

The opt-in synchronous path has a short unavoidable crash window after Qwen returns but before the response/Storage write: without a durable provider callback or a separately migrated image-attempt ledger, the temporary URL cannot be recovered from that process. It is reported as uncertain, never automatically regenerated. The queue has a smaller pre-finish window and already routes it to P6 `needs_review`. If the encrypted queue checkpoint's temporary URL expires before any worker/status save, the image is unavailable and the owner sees `needs_review`; this phase does not pretend the paid result can be reconstructed.

Storage and Postgres are not one transaction. An orphan object can remain after a version-index conflict, and a saved History row with a later deleted object needs operational repair. P7 does not delete potentially valuable objects automatically. Queue encrypted result retention and key rotation remain P6 operational concerns. Real Supabase RLS/Storage and worker termination scenarios still require a non-production integration test after reviewed P5/P6 migrations; Mock tests and a successful build do not establish production behavior. The feature flag and Queue remain off. P8 is outside this change.
