# V3 legacy rule table retirement

Status: migration prepared, not executed, not ready for production until the checks below are completed. No production connection or mutation was performed during this cleanup.

The drop SQL has been moved to `docs/manual-migrations/202611150001_remove_material_application_rules.sql`, outside the automatic migration directory. It must remain there until the checklist and separate production authorization are complete.

Update: the two historical Universal Generation diagnostic scripts described below were subsequently removed with the abandoned experiment; see `V3_LEGACY_EXPERIMENT_REMOVAL.md`. External consumers must still be checked before migration.

The active V3 direct generation route never queries the pilot rule table. The migration drops only `public.space_material_application_rules` using `IF EXISTS` and `RESTRICT`; it does not use `CASCADE`. Historical migrations, fixture data and receipts remain for traceability. The legacy allocator is retained for offline diagnostics, but its Supabase loader has been removed. `evaluate-universal-generation-v1.mjs` uses the repository snapshot and rejects `--live-rules`. `preflight-furnished-neutral-v1.mjs` stops with a retirement error because substituting snapshot data would invalidate its live-rule comparison.

## Deployment risk

`supabase/config.toml` has database migrations enabled. The drop is now outside `supabase/migrations`, so the normal migration scan will not apply this SQL. External CI, platform integrations and scheduled jobs have not been inspected. Do not deploy the manual SQL before completing this checklist. Preserve the old migrations.

## Checklist for the database owner

1. Confirm the project, environment and target database. Inventory external clients, scheduled jobs, views, functions, foreign keys and other dependencies. In a separately authorized read-only database session inspect `pg_depend`, `pg_constraint`, view definitions and function bodies; PostgreSQL cannot reliably identify dynamic SQL or external consumers. `RESTRICT` catches database-tracked dependencies but not external clients.
2. Export the table schema, data and privileges to a protected, recoverable custom-format backup. For example, with the connection supplied securely using PostgreSQL connection service settings: `pg_dump --format=custom --table=public.space_material_application_rules --file=material-rules.backup`. Record the source, server version, row count and backup checksum; never put credentials or backup contents in Git. Include dependent objects separately if needed. Verify the dump with `pg_restore --list material-rules.backup`.
3. Restore the backup into an isolated database with compatible PostgreSQL extensions and roles using `pg_restore --dbname=<isolated-db> --no-owner material-rules.backup`. Validate schema, row count, RLS, policies and grants; roles must exist for ACL restoration. Confirm any dependent objects separately. Do not use a production connection for this rehearsal.
4. Apply the migration to the isolated copy, confirm the target table is absent and other objects and V3 integration checks still work. If `RESTRICT` reports dependencies, stop and investigate; do not replace it with `CASCADE`.
5. Rehearse restoration into an isolated database after the drop using the same `pg_restore` command. Compare schema, rows, RLS, policies, grants and application behavior to the backup. Restore dependent objects as needed. Record the procedure and recovery time. Restoring a table does not automatically recreate external consumers or unrelated dependent objects.
6. Confirm the two historical diagnostic scripts' retirement is acceptable to their owners, and check external jobs for table references.
7. Only after explicit production authorization, verified backup, successful isolated rehearsal and deployment review, apply the migration using the approved database migration process, targeting the verified project. Verify the migration ledger, table absence and V3 operation without starting paid generation. If recovery is necessary, stop dependent operations and restore from the verified backup using the rehearsed procedure; reconcile migration history deliberately before any later deployment.

## Offline validation

Baseline: 301 passed, 0 failed, 1 skipped. After removal: 294 passed, 0 failed, 1 skipped; seven tests covered the removed loader. TypeScript, lint and production build passed; lint retains three existing image warnings. The offline suite includes V3 six-space and reference ordering, generation lifecycle, persistence and recovery tests; it blocks paid external provider calls. Production database dependencies, physical devices and live image generation were not tested. Isolated build output remains in the workspace.
