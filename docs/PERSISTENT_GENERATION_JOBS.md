# Persistent Generation Jobs and Events — P5

## Scope and rollout

P5 adds an opt-in durable record around the existing synchronous generation and cloud-save lifecycle. It does not add a queue, worker, automatic retry, billing system, or new History version. The migration is submitted for review only; it has **not** been applied to any database.

Persistence is controlled by the server-only variable `SPACEEE_PERSISTENT_GENERATION_JOBS`. Only the exact value `1` enables it; unset, misspelled, and other values leave the existing route and save behavior unchanged. Apply and review the migration before enabling the flag in a non-production environment. The separate `SPACEEE_PLANNER_MODE` switch is unchanged.

When enabled, the generation route reserves the job after `verifiedGuest()` and before quota. A reservation or initial event-write failure returns an explicit 503 before quota or AI calls. A duplicate `generation_id` returns 409 before quota, planning, or image generation. After an image is returned, job/event persistence failures are logged with only a generation ID and safe error code; they do not convert the successful response into a retry invitation or repeat an image request.

## Schema

`supabase/migrations/202610260001_generation_jobs.sql` creates:

### `generation_jobs`

| Column | Purpose |
|---|---|
| `generation_id` | P2 UUID primary key and duplicate-request reservation key |
| `owner_id` | `auth.users(id)` owner; includes anonymous Supabase users |
| `history_version_id` | Nullable unique link to the existing `space_generations.id`; bound only after cloud metadata upsert |
| `planner_mode` | `legacy` or `agent`, resolved server-side |
| `status` | `running`, `image_generated`, `save_failed`, `saved`, or `failed` |
| `created_at`, `updated_at`, `completed_at` | Database lifecycle timestamps |
| `error_code` | Constrained safe uppercase code, never provider text |

`generation_events` stores the **P2 `GenerationTraceEventSchema`**, not a second event contract: event/generation/attempt IDs, scope, stage, type, status, duration, safe error code, allowlisted `safe_metadata`, and the original P2 timestamp. Each event has a unique `event_id` and a composite owner/generation foreign key. Re-appending the same event ID is idempotent.

The database metadata validator mirrors the current `safeTraceMetadata()` allowlist and value restrictions. Both server writers re-validate events against P2 and re-apply its sanitizer. Raw prompts, image content, private URLs, credentials, raw tool arguments, and arbitrary provider/error payloads are not stored. The submitted migration intentionally contains no prompt, image, user text, provider URL, or token column.

Indexes support owner history, job status operations, event timelines, and attempt filtering. Events are ordered by their P2 timestamps; consumers should use `event_id` as a stable tie-breaker when timestamps match.

## State machine

```text
                 +----------------> failed
                 |
running ---------+----> image_generated ----> saved
                                        \
                                         +----> save_failed ----> saved
                                                   ^       |
                                                   +-------+
```

- `running` is reserved before quota and provider work.
- `image_generated` means the synchronous API produced and returned a usable provider image URL. It does **not** mean that the image is permanent or in History.
- `save_failed` means a cloud-save step failed after image generation. Storage-only retry can continue from this state.
- `saved` means the existing `/api/spaces` finalization verified the uploaded object and wrote History metadata.
- `failed` represents a generation/quota failure before successful image completion.

The migration trigger rejects illegal transitions and immutable identity changes. `saved` and `failed` are terminal. A new full generation attempt uses a new `generation_id`; it never reuses a failed reservation.

## Identity, Auth, quota, and History

- `generation_id` identifies one user-requested generation/refinement and is carried by the existing P2 header.
- `attempt_id` is nullable on first-run events and identifies a storage-only retry. Retry requests now carry `X-Spaceee-Attempt-Id`; it is correlation only, not authorization.
- The existing History version ID remains unchanged and is represented by a separate `history_version_id` column. Today the value equals `generation_id` for the corresponding result, as documented in P2; keeping separate columns preserves the domain distinction without rewriting History rows or IndexedDB keys. `attempt_id` remains a third, nullable retry correlation ID.
- Auth remains `verifiedGuest()` and quota remains the existing `claim_space_generation()` RPC. The feature flag does not bypass either. Duplicate reservation is checked before quota so a repeated request cannot silently claim quota or call the image provider twice.
- `generation_jobs` and `generation_events` allow `authenticated` users to select only rows owned by their `auth.uid()`. They have no direct insert, update, or delete grants. Writes use the server-only `SUPABASE_SERVICE_ROLE_KEY`; the server verifies the current Guest session, binds the repository to that user ID, and filters every operation by that owner. The key is never included in a client bundle or response. Owner or Auth-user deletion cascades the related job and events.
- Backend writes run only through server routes using the server-only repository factory. The event-ingest endpoint accepts only P2 events with `scope: frontend`, checks the current Guest and generation/attempt IDs, and sanitizes metadata before service-role insertion; a browser cannot submit backend-scope events through this endpoint.

The client posts its safe P2 frontend events to `POST /api/generation-jobs/events` only after a successful generation enabled the feature, and for storage-only retry events. The route authenticates the current Guest, checks generation/attempt correlation, accepts only valid frontend P2 events, and appends them under that owner. The existing `/api/spaces` finalization advances the job to `saved`; failure events can mark it `save_failed`. No database History schema or response payload changes are required.

## Migration and manual enablement

1. Review the complete SQL migration and confirm the target project/schema. Apply it only after the existing `202610200001_space_history.sql` migration has been reviewed/applied. Do **not** apply it from this implementation task.
2. In the correct Supabase project's SQL Editor, apply `supabase/migrations/202610260001_generation_jobs.sql` once, after checking that neither new table already exists. Do not link to or run against another project.
3. Configure `SUPABASE_SERVICE_ROLE_KEY` only in the server environment. Never prefix it with `NEXT_PUBLIC_`, pass it to a browser, or include it in logs.
4. Verify the two tables, indexes, update trigger, composite foreign key, RLS, policies, grants, and metadata validator. Test with two separate Guest identities; each must be unable to write directly to either table or read the other's records. Verify that the authenticated event API accepts only frontend-scope events.
5. Keep `SPACEEE_PERSISTENT_GENERATION_JOBS` unset for existing behavior. In a controlled environment after SQL/RLS verification and server-key configuration, explicitly set the server variable to `1`, restart the application, and use mock/low-risk validation before any rollout.
6. Roll back the feature by unsetting the variable. Do not drop tables or event history as a feature rollback.

If the flag is enabled before the migration exists, job reservation fails closed with a safe 503 before quota or AI usage. The flag is not automatically enabled by this change.

## Save failure and retry behavior

The browser's existing local IndexedDB save and cloud save are still separate outcomes. A locally saved image is not marked `saved` in the durable job table. The job reaches `saved` only after cloud finalization confirms the object and persists the existing generation metadata.

Cloud-save failures do not call the generation or image API again. A storage-only retry preserves `generation_id` and the existing History record ID and uses a new `attempt_id`; the existing immutable Storage path/upsert behavior remains in force. If persistent job status/event writes fail after image generation, the result response is still returned, safe server logs identify the persistence failure, and the unique reservation prevents a duplicate generation under that ID. Such a row can remain `running` or `image_generated` and requires later reconciliation; no hidden retry or extra charge is initiated.

## Retention

P5 adds no scheduled cleanup or automatic time-based deletion. Jobs/events remain until their owner is deleted (the Auth foreign key cascades) or an explicitly reviewed retention operation is added. Decide and document a retention period and deletion process before enabling broad rollout; do not infer a cost/billing record from this operational trace.

## Mock verification

`generationJobsRepository.test.mjs` covers opt-in flag parsing, duplicate concurrent reservations, event-ID idempotency, P2 metadata filtering, owner isolation, status transitions, and migration RLS declarations. `legacyGenerationExecution.test.mjs` covers reservation ordering, duplicate-request protection before quota/image calls, fail-closed reservation errors, unchanged successful response shape, and one image invocation. Existing History and trace tests continue to cover local/cloud save separation, same-generation storage retries, and attempt correlation.

No live Supabase, paid model, Image API, deployment, or migration was used in verification.

## P6 interface boundary

P5 intentionally adds only the authenticated event-ingest endpoint needed for client P2 events; it does not add a public job query API. A later P6 may add owner-filtered, paginated job/event reads keyed by `generation_id`, optionally filtered by `attempt_id`, returning only the existing P2 safe event fields. It must retain RLS, avoid exposing private URLs/prompt/image data, and keep History version IDs separate from retry attempts.
