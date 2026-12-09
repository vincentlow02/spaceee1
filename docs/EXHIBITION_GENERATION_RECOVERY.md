# Exhibition generation recovery

For a Guardian installation with `202611250007_exhibition_runtime_recovery.sql`, `202612090001_exhibition_unconfirmed_settle.sql`, and `202612090002_exhibition_manual_runtime_admission.sql`, settled `unknown` attempts receive `exhibition_release.reason=provider_unconfirmed` automatically and no longer block the next generation while keeping reserved unknown cost. Admission follows Owner Start/Pause/Stop only; `starts_at`/`ends_at` do not gate generation. Use the [guarded operator recovery runbook](./architecture/EXHIBITION_OPERATIONS_RUNBOOK.md#人工审核释放) only for crash leftovers still in `dispatched`. The procedure below applies to legacy reservations.

### Rollback note for `202612090001_exhibition_unconfirmed_settle.sql`

The pre-04B `exhibition_has_unresolved_dispatch` (from `202611250007`) treats any attempt with `status in ('dispatched','unknown')` as unresolved unless `exhibition_release->>'reason' is not distinct from 'provider_terminal_reviewed'`. Therefore restoring only that older function definition makes existing rows with `provider_unconfirmed` or `provider_late_rejected` **unresolved again** and will re-block new reservations. A safe rollback must either keep the occupancy-released predicate that recognizes those reasons, or leave the release JSON in place and accept that replaying the old function alone is **not** a no-impact rollback. Do not delete attempt ledger rows to “clear” the block.

The exhibition reservation permits one active generation per database. Confirmed failures release the reservation through their terminal status. While a result is unknown, the browser checks the original generation ID. On Return to Home, the paired controller clears the visible selection and records dismissal. If acknowledgement is unavailable, it retains the ID locally and retries the dismissal before submitting a new generation.

With `202611220001_exhibition_safe_abandonment.sql`, dismissal prevents the same ID from being reserved again and fences subsequent Preview and History writes. It preserves an active reservation if the Qwen outcome is unresolved. The synchronous HTTP request may end locally while the provider continues processing. The server requires a confirmed terminal outcome or a reviewed operator release before it accepts a different ID. Returning home queries or dismisses the existing job only.

For a task from an older application version, an operator can inspect unresolved records using the Supabase SQL Editor. Do not assume that a Storage metadata row proves an image is readable. The status recovery path verifies the image bytes and matching owner before marking a saved History result as complete.

```sql
select j.generation_id, j.status, j.error_code, j.created_at, j.updated_at,
       h.id as saved_version, o.id is not null as storage_object_exists,
       j.exhibition_release, j.abandoned_at
from public.generation_jobs j
left join public.space_generations h on h.id = j.generation_id
left join storage.objects o on o.bucket_id = 'space-images' and o.name = h.storage_path
where j.status in ('running', 'image_generated', 'needs_review')
  and j.exhibition_release is null
order by j.created_at;
```

The operator-only `release_reviewed_exhibition_generation` function remains available for an independently verified, ended legacy request. Visitor-facing abandonment is authenticated and owner-scoped; it preserves the generation record and is not a general operator unlock.

After verifying the old request has ended, an authorized database operator can record evidence and release it with the inspected timestamp. A changed timestamp or previous release makes the function return false. This does not delete the job.

```sql
select public.release_reviewed_exhibition_generation(
  '<generation-id>'::uuid,
  '<inspected-updated-at>'::timestamptz,
  '<evidence that the server request and provider attempt have ended>'
);
```

Before rollout, pause generation and inspect outstanding jobs and migration history, including legacy `visitor_abandoned` releases whose provider outcome may still be uncertain. Apply the required reservation, dismissal and Preview-First migrations in order, then deploy the matching application version before reopening the kiosk. Verify the target Supabase privileges and schema. Keep submissions paused in any application rollback that lacks the new dispatch check. Follow the [operations runbook](./architecture/EXHIBITION_OPERATIONS_RUNBOOK.md) for rollout and recovery.

On 2026-11-17 the production project was updated through SQL Editor in one transaction: the direct planner constraint, the reservation and abandonment migrations, and reconciliation of the verified saved legacy job. This database did not have `supabase_migrations.schema_migrations`; the SQL Editor execution therefore has no Supabase CLI migration-history entry. Do not blindly replay these migrations or run an unrestricted migration push against this database; reconcile migration history and inspect pending SQL first.

For local verification, start the disposable `spaceee-reliability-pg` PostgreSQL 16 container without publishing ports and run `node scripts/verify-exhibition-reservation.mjs`. The script creates and removes a temporary database. For browser checks, build with fixture public Supabase values, start on port 3419, and run `node scripts/verify-exhibition-recovery-browser.mjs`; it intercepts generation, status, image and QR requests and blocks other origins.
