# Generation Configuration Matrix

Repository defaults and code-path requirements only; this matrix does not assert deployed values or migration state. No environment values or secrets were read.

## Runtime flags

| Queue `SPACEEE_GENERATION_QUEUE_ENABLED` | Persistent jobs `SPACEEE_PERSISTENT_GENERATION_JOBS` | Server image persistence `SPACEEE_SERVER_IMAGE_PERSISTENCE` | Code behavior | Prerequisites / notes |
|---|---|---|---|---|
| Off | Off | Off | Inline request; durable job status/idempotency; browser IndexedDB/local + cloud preflight/upload/finalize History save. Per-generation event rows are off. | Requires generation-job schema, `202611050001_generation_lifecycle_controls.sql`, and owner-scoped service repository. Qwen/guest auth configuration required for live use. |
| Off | On | Off | Same Inline path, with generation event persistence enabled; browser History save. | Same schema and migration prerequisites; persistent-jobs flag controls event rows, not durable job reservation. |
| Off | Off | On | Inline request; durable job status; server image persistence with browser save fallback on server-save failure. Per-generation event rows are off. | Requires the lifecycle migration plus private Storage and History schema/policies. |
| Off | On | On | Same Inline path with event rows and server image persistence. | Requires lifecycle migration, job/event tables, private Storage, and History schema/policies. |
| On | Off | Off | Durable enqueue/worker; queue status polling; browser History save. Queue/job records and Queue trace events remain durable. | Queue and generation-job migrations, service role, encryption key, independent worker, and lifecycle migration required. Persistent-jobs flag does not disable Queue events. |
| On | On | Off | Same Queue path; persistent-jobs flag does not alter Queue event persistence. | Same Queue, worker, lifecycle migration and encryption prerequisites. |
| On | Off | On | Durable enqueue/worker; status read may persist returned image server-side. | Queue worker, queue/job/lifecycle/History migrations, private Storage, service role, and encryption key required. |
| On | On | On | Same Queue path with server image persistence; persistent-jobs flag does not alter Queue event persistence. | Same Queue, worker, lifecycle/History/Storage and encryption prerequisites. |

The queue path is not a fallback for an unavailable inline request and inline is not an automatic fallback for an accepted queue job. The queue worker is an independently launched process.

## Other mode inputs

| Setting | Repository behavior | Unknown deployment fact |
|---|---|---|
| `SPACEEE_PLANNER_MODE` | Exact `agent` selects LangGraph; other values resolve to deterministic `legacy` mode. | Deployed value and model availability are unknown. |
| `SPACEEE_QUEUE_ENCRYPTION_KEY` | Required by queue request/result encryption; configure as a base64-encoded 32-byte key in web and worker environments. | Whether provisioned, rotated, or backed up is unknown. Never read or print values for this audit. |
| Supabase URL / anon key / service-role key | Guest auth and server-side queue/history operations use Supabase. Service-role key stays server-side. | Environment availability, RLS/Storage policy state, and applied migrations are unknown. |
| Daily generation budget | New lifecycle migration defaults to 100 global and 10 per owner per UTC day; `NULL` disables a specific cap. Service-role-managed owner exemptions bypass both caps. | Migration is unapplied; deployed limits, exemption policy/owners, budget monitoring, and spend remain unknown. |
| `QWEN_API_KEY` and provider model configuration | Used only by live provider paths; automated tests use fake providers and block external fetch. Uncertain provider outcomes are not retried automatically. | Provider account, timeout/billing/cancellation semantics, and current spend are unknown. |

## Deployment facts to verify before selecting/removing an adapter

- Hosting provider, route duration/concurrency limits, and enforcement of Next.js `maxDuration`.
- Applied migration IDs for history, generation jobs/events, queue, and the shared budget lifecycle migration.
- Flag values by environment (names and values only where authorized; never secrets).
- Worker deployment owner, readiness signal, restart behavior, queue-age/failure monitoring.
- Provider timeout/cancellation/unknown-result and billing semantics.
- Storage retention, orphan reconciliation, and budget alerts.

Unknown values are explicitly unknown, not assumed false, assumed true, or automatic blockers for local Phase 1 work.
