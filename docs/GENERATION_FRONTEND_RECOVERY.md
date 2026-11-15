# P8 — Frontend Progress and Recovery

## Source review and scope

P8 follows the existing P5 persistent Job contract, P6 queue status/lease contract, P7 image persistence contract, `SpaceeHome.jsx`, `useSpaceGeneration.js`, the owner-scoped Job Status API, and the existing IndexedDB/cloud History repository. No P7.5 document was present in the project or `D:\dowload\` at implementation time; this document records the actual P7 code as the immediate predecessor. No generation, planner, provider, quota, or database schema was changed in P8.

The P5, P6, and P7 feature flags remain opt-in and unchanged. Queue polling only happens for an existing generation ID; P8 never automatically resubmits `POST /api/generate-space` to recover a task.

## State and data flow

```mermaid
flowchart TD
  A[Generate clicked] --> B[Create P2 generation ID]
  B --> C[Verify Guest owner and save small local recovery pointer]
  C --> D[POST /api/generate-space once]
  D -->|202 queue| E[GET existing owner-scoped Job Status API]
  D -->|200 sync| F[Receive image result]
  E -->|queued / planning / image| E
  E -->|succeeded with result| F
  E -->|failed / needs_review| G[Show terminal reason; no automatic provider retry]
  F -->|server saved| H[Protected stable image route and History]
  F -->|temporary URL| I[Existing local/cloud save]
  I -->|save failure| J[Existing Storage/History-only retry]
  C -->|refresh or reopened page| K[Owner check and History lookup]
  K -->|saved version| H
  K -->|no saved version| E
```

The local recovery pointer is an owner-bound, bounded `localStorage` array (`spaceee-pending-generations-v1`, at most eight items). Each item contains the existing generation ID, owner ID, Space ID, three-material snapshot, short request context, version, mode, and creation time. It contains no image bytes, provider URL, API key, or full base image. It is written after Guest verification and before the POST, so a page close after submission cannot cause a silent second POST. Same-generation writes replace the pointer rather than creating duplicates. Other owners' pointers are ignored. The server also verifies the Guest and filters every Job lookup by owner.

On reopen, the creation workspace looks for the current owner's latest pointer. It first checks existing History for that exact generation ID. A cloud version is restored through `/api/spaces/image?version=...`; a local version is restored only if its image Blob exists. Otherwise the UI resumes **GET-only** status polling with the saved ID. An absent Job or disabled Status API is shown as unavailable; it is not treated as permission to resubmit an image call.

## Progress and controls

The UI projects existing backend values; it stores no new backend status and shows no percentage:

| Existing backend state | User-visible state |
| --- | --- |
| Queue `queued` or `claimed` | Queued, unless backend progress already says planning |
| Queue `running/planning` | Planning |
| Queue `running/image` | Generating |
| P5 `running` in synchronous mode | Working on the space; finer progress is unavailable |
| P5 `image_generated`, or received temporary image before local/cloud save | Saving |
| P5 `save_failed` or failed client cloud save | Save failed |
| P5 `saved`, or queue result plus verified server/client save | Completed |
| P5/P6 `failed` | Failed, with quota reason when available |
| P6 `needs_review`, or P7 expired checkpointed URL | Needs review; no generation retry button |

The queue poll starts with an immediate status GET, uses bounded backoff, and stops after ten minutes. Transient network errors keep the same ID and continue status checks until the deadline. A timeout, offline result, or explicit **Stop checking** action keeps the recovery pointer and sends no cancellation request. Queued work can continue; a disconnected synchronous request may have an unknown server outcome. **Check status** performs only a status GET. There is no backend cancellation API in this phase.

`needs_review` has a clear warning about uncertain cost and no automatic or one-click generation retry. Known terminal failures end status polling. A P5 `save_failed` response also stops provider-status polling and offers the existing `retryPendingHistory()` Storage/History-only path; after a verified cloud save, History is reopened through the stable image route. This action never calls the Image API. Temporary URLs are used only while completing an unsaved result.

The UI keeps the existing layout, preview, materials context, typography, and responsive rules. P8 adds compact status text and a secondary polling control within the current result surface, plus a small resume notice on the creation page.

## Legacy synchronous behavior

With all P5–P7 flags off, the successful synchronous response and existing browser save still work. The recovery pointer is removed after a verified cloud save or a usable local Blob save. If the page closes before a synchronous response or local image save, the legacy flow may have no durable image result to query. The UI reports the task as unavailable or uncertain and does not automatically generate again. If P5 is enabled, the existing Job Status API now also returns an owner-scoped synchronous Job state and, for a saved History version, the stable authenticated image URL. P5 `image_generated` alone does not expose an expired temporary URL as a recoverable image.

## Changed files and validation

- `features/exploration/generationRecovery.js`: small owner-bound recovery pointer, backend progress projection, bounded GET-only polling.
- `features/exploration/useSpaceGeneration.js`: writes the pointer, resumes an existing ID, separates status recheck from generation submission, and reports client save completion.
- `components/SpaceeHome.jsx`: restores saved History first, resumes pending tasks, keeps Storage-only save retry, and shows a resume notice.
- `components/GenerationExperience.jsx`, `components/refinement/LiveRefinementResult.jsx`, `components/refinement/RefinementExperience.jsx`, its CSS, and `lib/i18n/messages.js`: factual progress and recovery controls in the current design.
- `features/exploration/generationJobsRepository.js`, `app/api/generation-jobs/status/route.js`: owner-scoped P5 synchronous status read and stable saved-image result, using the existing endpoint.
- `features/exploration/generationRecovery.test.mjs` and `generationJobsRepository.test.mjs`: Mock refresh, phases, terminal outcomes, timeout, network loss, correlation, duplicates, and owner isolation. Existing P6/P7 tests cover generation success and Storage-only retry without another provider call.

Verification: `npm test` **239 passed**; `npm run lint` and `npm run build` passed. `git diff --check` passed with pre-existing line-ending warnings. All tests are Mock/local; no paid API, formal migration, production Supabase modification, deployment, or queue activation occurred.

## Real-environment limits

The P6 queue migration and worker behavior, Supabase Auth cookie continuity, Storage/RLS, temporary URL expiry, tab closure during each provider/save window, and cross-device recovery were not exercised against a live project. A pointer is local to one browser and current Guest identity; another browser/device cannot discover an unfinished task from that pointer. If localStorage is unavailable, the current page still works but reopen recovery is unavailable. P7's synchronous crash window and queue pre-checkpoint window remain: an unknown paid result must be reviewed rather than regenerated automatically. P8 does not add cancellation, a provider callback, or a durable image-attempt ledger.
