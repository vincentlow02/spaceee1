# Spaceee Exhibition Control

`/admin-dashboard` reads Supabase through an owner- and administrator-authenticated server route. The response uses private, no-store caching. A successful foreground read refreshes every ten seconds. The page responds to reconnect and visibility changes, labels retained reads as stale or offline, and clears them when authorization expires.

| Page | Source and interpretation |
| --- | --- |
| Overview | `exhibition_experiences` supplies starts, completion among ended experiences, and average ended duration. API request counts include persisted dispatches and separately identified provider trace evidence. Runtime mode comes from `exhibition_runtime`. An average API cost per experience requires the ledger and known costs for its recorded dispatches. |
| Live Experience | Active, unexpired `exhibition_experiences` supplies the current round. `exhibition_remote_session` supplies device session and slot snapshot. The journal records accepted stage and slot changes. Job state, costs, saved versions and an authorized current preview supply generation detail. |
| Experience History | Experiences use their own IDs. Older jobs and saved versions are shown as generation records and matched via `history_version_id` or the exact version ID. They do not create anonymous experience counts. Private images use the existing authenticated image endpoint. |
| Analytics | Experience start times determine the JST report cohort and hourly or daily grouping. Material frequency counts recorded slot assignments and replacements. Final combinations are unordered groups of three, and the matrix uses final material membership. Drop-off uses exited, reset and expired among ended experiences. Result latency joins request and result events by generation ID. Souvenir rates use experiences with a recorded start event. Experiences are not unique-person counts. |
| API Usage | `exhibition_api_attempts` is authoritative. Older recorded `image.provider` spans can supply request and latency evidence with unknown price. Confirmed amounts take precedence over estimates. No tariff assumption is made. Budget headroom uses the Guardian window, UTC days and the greater of reserved or confirmed cost for each dispatch. |
| System Health | Authenticated device heartbeats, reported WebSocket fallback, scanner freshness, recent database reads, recorded trace failures and operational events. Pairing is authorization evidence. AI and storage health remain unknown without sufficient evidence. The dashboard makes no paid health probes. |
| Settings & Emergency Control | The authenticated API performs pause, resume, stop, device revocation and a reset scoped to the active experience and the session revision shown in the confirmation. The dashboard reads pending provider attempts and configured limits. Budget edits use `update_guarded_exhibition_budget` through an authorized database operator, with an approval reference and a current runtime version. Confirmation of upstream completion also requires database operator access. Authorize the controller on the intended iPad in Connection Management. |

The journal migration `202611250006_exhibition_dashboard_events.sql` adds restricted event and heartbeat tables, triggers on authoritative P1 rows, and scoped RPCs. Repeated unchanged materials produce no event. Souvenir open/save actions are unique per generation and event type. Device heartbeats are updated at most once per 30 seconds per session and component and become stale after 120 seconds. The journal stores no prompts, pairing hashes or raw camera frames. Existing records are not reconstructed as events.

CSV exports are `sessions.csv`, `interaction_events.csv`, `api_usage.csv` and `system_events.csv`. Experience and interaction exports share the experience-start cohort. API and system exports use their own event timestamps. Timestamps in files are UTC. Reads have a hard cap of 5,000 rows per source and show an explicit error above the cap. Server-side aggregation or paging is a follow-up if rehearsal volumes approach that limit.

## Local verification

The owner-scoped read returned 36 distinct generation records, including 10 saved version links. A sample private PNG was readable. The connected database lacked the P1 experience, admission and runtime tables and the P3 journal and heartbeat tables when inspected. Its saved trace events contained no authoritative provider spans for the dashboard. These findings came from read-only queries. The local unlock screen is configured for the authenticated Spaceee Owner. End-to-end authentication and control from a phone over HTTPS remain pending.

The offline suite passed 403 tests with one existing skip. TypeScript, scoped ESLint, and the Webpack production build passed. The build retained the existing TensorFlow/node-fetch optional `encoding` warning. The selected Dashboard and exhibition browser cases passed across the primary run and focused reruns. They exercised all four CSV files, admin expiry, server-confirmed failure handling, dual-screen preview and remote recovery, the Camo fixture and the original souvenir download. An isolated PostgreSQL engine via PGlite verified triggers, slot deduplication, scoped QR and heartbeat reporting, stop audit, and role permissions. Provider billing and physical-device readiness remain outside this verification.

## Activation and review

1. Follow the [P4 release candidate migration runbook](../../docs/architecture/EXHIBITION_P4_RELEASE_CANDIDATE.md). Reporting flags are off by default.
2. Configure the existing owner ID, service role, and administrator password hash. Production requires `SPACEEE_ADMIN_DASHBOARD_ENABLED=1`. Review Guardian setup separately. Enable `SPACEEE_EXHIBITION_DASHBOARD_EVENTS=1` and `SPACEEE_EXHIBITION_HEALTH_TRACKING=1` after the schema is available.
3. The configured existing Supabase can serve legacy history before the P1/P3 schema exists. Missing optional tables are surfaced as unavailable. Review can continue with generation paused.
4. For rollback, turn off dashboard and passive telemetry flags. Retain journal records. Removing database triggers requires a separate reviewed forward migration.

## P4 verification

- On isolated HTTPS, verify owner and admin role separation, session expiry, cookie flags, cross-origin rejection, and credential revocation.
- Run physical iPad, Windows, camera and Safari QR journeys across two days. Check heartbeat and stale thresholds with Wi-Fi interruptions and tab suspension. Measure dashboard read load.
- Reconcile a small set of explicitly authorized provider runs with the ledger and actual provider billing. Check a known failure and an unknown outcome with staff recovery. Exercise stop and recovery while an already dispatched task is present.
- Review retention and access to exports, validate prolonged operation, and approve the release and rollback runbook.

Development simulation remains available at `/admin-dashboard?mock=1`. The default route uses Supabase. The layout continues to use the project’s shadcn/ui components and Recharts.

Browser tests are `tests/browser/admin-dashboard-data.spec.js` and `tests/browser/admin-dashboard-prototype.spec.js`. Run `scripts/verify-exhibition-dashboard-postgres.mjs` with `SPACEEE_PGLITE_ENTRY` pointing to an installed PGlite entry module for isolated SQL verification.
