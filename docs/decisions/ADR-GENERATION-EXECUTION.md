# ADR: Generation lifecycle and execution adapters

- **Status:** Accepted; runtime adapter choice intentionally deferred
- **Date:** 2026-11-05
- **Context:** Spaceee currently supports request-scoped inline generation and an opt-in durable queue/worker. Both invoke the shared generation pipeline. Repository/deployment evidence does not establish which hosting limits or worker operations are available in production.

## Decision

Define one application-facing generation lifecycle and status projection while retaining the existing Inline and Queue execution adapters. Phase 2 does not select queue-only or inline-only operation, remove an adapter, change feature flags, or merge their database records.

This is a bounded decision, not an indefinite generic execution framework: both adapters remain only while supported deployments require them or while their operational requirements remain unknown. Revisit after the configuration and operations facts below are verified. No unavailable fact is treated as an automatic blocker to route-contract tests or compatible lifecycle work.

## Evidence and alternatives

| Option | Evidence-backed benefit | Evidence-backed cost / remaining unknown |
|---|---|---|
| A. Inline with durable job record | Uses the existing shared pipeline; no separate worker process. | Route has finite `maxDuration`; browser abort does not prove provider cancellation; host limit and real provider latency are unknown. |
| B. Durable Queue + worker | Existing SQL queue provides leases, fencing, encrypted payloads, recovery, and `needs_review` for unknown paid outcomes. | Requires queue migrations, key configuration, independent worker ownership, health/age monitoring, and recovery procedures; deployed readiness is unknown. |
| C. One lifecycle with explicit adapters | Reuses existing shared pipeline while stabilizing route/status semantics across deployment modes. | Temporary dual-adapter maintenance remains. Avoid hiding the material operational differences behind automatic failover. |

**Selected:** C as the logical contract, with A and B retained as explicit existing adapters. This resolves the user-visible contract question without asserting that both modes are operationally suitable everywhere.

## Phase 2 reliability decisions

- Every Inline request must reserve a durable `generation_jobs` row before quota, planning, or image-provider work. `generation_id` is the idempotency key; a same-owner duplicate returns the existing status and must not call the provider again. Queue submission keeps its atomic database enqueue/reservation path.
- Provider timeout, request failure, malformed response, and missing-image outcomes are uncertain paid outcomes. They become terminal `needs_review` jobs and are never automatically resubmitted. Browser abort does not imply server or provider cancellation; recovery checks the existing ID only.
- An Inline `image_generated` job without a recoverable image is surfaced as `saved_without_result` instead of polling indefinitely. Queue results remain recoverable from the encrypted queue result. Server image persistence can make Inline results available through History, but browser-local-only results cannot be restored after client loss.
- The new `202611050001_generation_lifecycle_controls.sql` migration restores shared database-enforced limits (100 generations globally and 10 per owner per UTC day by default) for Inline and Queue. Service-role-managed owner exemptions support authorized exhibition/developer use. The policy is configurable without changing application code.
- The migration is **not applied or PostgreSQL-integration-tested**. Inline now fails closed if its durable reservation schema is unavailable; applying and validating the migration against a non-production database is a deployment prerequisite.
- Keep both adapters. Their execution, lease, result-recovery, and operational requirements differ; hosting/worker/deployment evidence is unavailable, so removing either path would be speculative.

## Lifecycle contract

The client uses a small display projection over legacy backend statuses:

| Backend status | Client lifecycle/display | Terminal for polling? |
|---|---|---|
| `queued`, `claimed` | queued | No |
| `running` + `planning` / `image` / other | planning / generating / working | No |
| `image_generated` | image generated; save may still be pending or unrecoverable after refresh | Refresh recovery stops as `saved_without_result` when no result is available |
| `succeeded` | Queue result generated; save may still be pending | Result is consumed; no resubmission |
| `save_failed` | save failed; storage/history retry only | Yes |
| `saved` | saved/completed | Yes |
| `failed` | failed | Yes |
| `needs_review` | outcome unknown; manual review | Yes |

Generation ID remains the idempotency identity for one paid request. Storage/history retries do not create another provider request. An aborted browser fetch does not claim that provider work was cancelled. Queue lease state and generation/history persistence state remain separate storage concerns; consumers share a tested projection rather than merging their rows.

## Configuration and deployment facts

See [Generation Configuration Matrix](../GENERATION_CONFIGURATION_MATRIX.md). Current repository flag defaults and code prerequisites are recorded there. Applied migrations, deployed flag values, host limits, worker health/ownership, provider billing semantics, and live monitoring remain **unknown**; local contract and fault tests use deterministic dependencies.

## Rollback and migration

- No schema or flag changes are made by this ADR.
- Preserve existing generation IDs, queue/job rows, history snapshots, and response fields.
- Roll back a lifecycle implementation by restoring the prior projection while leaving execution and persistence records intact.
- Do not automatically switch from accepted queue work to inline execution; that could duplicate paid work.
- Revisit adapter removal only after deployment facts and non-production fault/recovery tests are recorded.

## Consequences

- API route and compatibility tests can proceed without production access.
- The target does not add another execution mode, global state store, queue abstraction, or third-party dependency.
- Operational choice remains open until actual deployment evidence is available.
