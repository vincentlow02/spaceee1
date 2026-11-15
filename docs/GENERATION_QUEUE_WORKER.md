# P6 Generation Queue and Worker

## Scope and defaults

P6 adds an opt-in asynchronous path backed by the existing Supabase/PostgreSQL project. It does not replace the synchronous path, add a third-party queue, or perform the migration. `SPACEEE_GENERATION_QUEUE_ENABLED` must equal `1` to enqueue or poll queue jobs; unset or any other value preserves the current synchronous `/api/generate-space` flow. No worker is started by the web process.

The queue depends on the P5 `generation_jobs`, `generation_events`, and `space_generation_budget` objects, plus the submitted P6 migration `202610260002_generation_queue.sql`. Apply that migration only after review in a non-production project first. The queue flag must remain unset until the P6 migration and server-only secrets are configured.

## Architecture

```text
Browser
  POST /api/generate-space
    queue flag off -> existing synchronous handler, response unchanged
    queue flag on  -> validate/Auth -> enqueue_generation_job RPC
                              | atomic quota claim + unique reservation
                              v
                      generation_job_queue (encrypted request)
                              |
             independently started generation:worker
              claim_generation_job (SKIP LOCKED + lease)
                              |
                shared P4 planning/image pipeline
                              |
                  encrypted result + P2 events
                              v
             GET /api/generation-jobs/status?generation_id=...
                              |
                 existing client cloud-save flow
```

The P6 queue table is inaccessible to `anon` and `authenticated`; status reads and all writes go through server routes using `SUPABASE_SERVICE_ROLE_KEY`. Routes verify the current Supabase Guest with `verifiedGuest()` and filter status reads and Repository operations by that user's owner ID. The service-role key is server-only and must never use a `NEXT_PUBLIC_` variable.

Queue request and result values are encrypted with AES-256-GCM before being stored. Configure `SPACEEE_QUEUE_ENCRYPTION_KEY` as a base64-encoded random 32-byte key in both the web server and worker environments. Do not log ciphertext plaintext, prompts, private image URLs, or keys. Requests are deleted when a job reaches a terminal queue state. Results contain the temporary provider image URL and are retained for the corresponding queue row until an explicitly reviewed retention policy is added; only the authenticated owner can retrieve them through the status route.

The browser uses its existing generation ID as the idempotency key. The SQL enqueue function serializes same-ID submissions, returns the existing job without another usage-count increment, and checks the existing P5 generation table so a queue request cannot reuse a synchronous generation ID. Durable Job reservation and usage-counter updates are handled in one database transaction. The follow-up `202610280001_remove_generation_quota_limits.sql` migration removes per-user and global count-based denial while retaining authentication and idempotency checks.

The synchronous generation pipeline is shared with `executeLegacyGeneration()` and still uses the existing Feature-Flag-selected Legacy/Agent planning adapter, P1 validation, prompt compiler, and Qwen Image API. The worker claims jobs only when explicitly run. The status route returns the validated response shape needed by the current frontend save flow; it does not save History or Storage itself.

## State and lease model

Queue status is stored separately from the P5 Job lifecycle:

```text
queued -> claimed -> running(planning) -> running(image_in_flight) -> succeeded
    ^         |              |                         |
    |         | expired      | expired                 | expired / unknown result
    +---------+ safe retry   +-> needs_review          +-> needs_review
```

`generation_jobs.status` remains the P5 record (`running`, `image_generated`, etc.). On queue success it advances to `image_generated`; existing `/api/spaces` save/finalization continues to advance it to `saved`. A queue error proven before the image request marks the P5 Job failed. An uncertain provider result leaves the P5 Job running and marks the queue record `needs_review`, which is the authoritative async outcome.

Claiming is atomic with `FOR UPDATE SKIP LOCKED`, a random lease token, worker ID, heartbeat timestamp, and expiration. Each mutating worker RPC is fenced by the active lease token. The worker heartbeats while processing and does not act after lease loss.

Recovery runs as part of each worker loop:

- Expired `claimed` jobs have not entered planning and may safely return to `queued`; quota is not claimed again.
- Expired `planning` jobs move to `needs_review`. Planning may have invoked a paid text model, so recovery does not silently repeat it.
- Expired `image_in_flight` jobs move to `needs_review`. The Image API result may be unknown; the worker never automatically retries it.
- Errors from the Image API after the durable `image_in_flight` marker also move to `needs_review`, including timeouts or unreadable responses. This is intentionally conservative.
- Only explicit operator review may decide how to resolve `needs_review`; P6 does not add a retry endpoint or automatically repeat a paid request.
- A worker failure before entering planning is reported failed by the running worker. A process crash before that phase is safe to requeue.

The lease default is 90 seconds and heartbeat default is 20 seconds. Provider image calls currently have a 120-second timeout, so heartbeats are required during that call. Operators must not shorten the lease below the heartbeat/host scheduling envelope.

## Trace, progress, and frontend

Queue work appends backend events using the P2 `GenerationTraceEventSchema` and P5 Repository sanitizer. The status endpoint returns only owner-scoped queue state, safe error code, progress stage, and the decrypted result for `succeeded`. It never returns the encrypted request, raw prompt, provider credentials, or another owner's record. The frontend polls with bounded backoff for up to ten minutes and then stops without resubmitting the generation. A `needs_review` result is shown as uncertain; the client must not automatically create another paid Image API request.

The existing cloud-save flow is unchanged after a successful result. Storage-only save retries remain within existing P5 behavior and do not invoke the worker or Image API again.

## Running the worker manually

Do not start the worker in development or production without an approved test environment, migration, and secrets. For a controlled environment:

1. Apply the reviewed P5 and P6 migrations to a non-production Supabase project.
2. Configure `SUPABASE_SERVICE_ROLE_KEY`, `SPACEEE_QUEUE_ENCRYPTION_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, and `SPACEEE_GENERATION_QUEUE_ENABLED=1` only in server/worker secret stores.
3. Verify the Auth/session owner checks, unmetered generation path, status API, and storage save path with a fake/mock provider first.
4. Start the web application separately from the worker. The worker command is `npm run generation:worker`; `npm run generation:worker -- --once` claims at most one job and is intended only for controlled diagnostics.
5. Monitor lease recovery, `needs_review`, error codes, queue depth, quota, and storage/save completion. Unset the queue flag to stop new async submissions; already queued jobs remain until the worker is deliberately run again.

The worker is a long-running process and is never launched by `next start`, Next.js route handlers, or this implementation task.

## Tests and verification boundary

Mock tests cover exact-`1` flag behavior, encryption, duplicate submissions with one quota claim, atomic one-worker claim, lease-token fencing, safe claimed-phase recovery, manual review after lease expiry in risky phases, successful completion, and the no-repeat rule after an unknown image result. Existing route tests cover disabled-flag synchronous behavior and the shared image pipeline's single-call property.

No P6 Migration is executed here. No production Supabase rows are changed, no worker is started, and no Qwen text or Image API is called.

## Production enablement checklist

- Apply P6 SQL in a disposable project and test role grants, RPC permissions, transaction rollback, quota contention, and concurrent `SKIP LOCKED` claims.
- Verify the project has the P5 migrations, quota table/function, expected Auth roles, and required RPC exposure through PostgREST.
- Configure and rotate the service-role and AES-GCM keys using server-side secret management; plan key rotation and encrypted-result retention.
- Exercise lease-expiry cases including worker termination before planning, during planning, immediately before image request, during image request, and after provider success but before result commit.
- Verify temporary provider URLs remain private, expire safely, and the owner can complete the existing Storage/History save flow.
- Set `SPACEEE_GENERATION_QUEUE_ENABLED=1` only in a deliberate rollout after mock and non-production end-to-end acceptance. The flag is not enabled by this change.
