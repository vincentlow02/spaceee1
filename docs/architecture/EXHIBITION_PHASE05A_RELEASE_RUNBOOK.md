# Phase 05A — Final Pre-production Release Runbook

Candidate branch: `fix/exhibition-generation-recovery`  
Feature commit: `893f90dc93420a9ebbd1366d20d3b18d563127b7`  
Production Supabase ref: `tjtiwumzsjeozqbzyzef`  
Baseline tag (immutable): `spaceee-production-baseline-v1.1` → `99398b1`

**Owner simplifications (accepted):**

| Item | Status |
|---|---|
| Isolated PostgreSQL concurrency / transaction proof | **NOT RUN — Owner Accepted Risk** (not PASS) |
| Non-exhibition workspace timeout E2E | **KNOWN** — skipped; exhibition 90s path covered separately |
| Docker / new test DB / paid infra | Not used |

This runbook does **not** authorize production writes by itself. Use the one-shot authorization checklist; only then Pause → migrate → budget → deploy → smoke.

## 0. Deploy trigger safety (candidate push)

| Check | Result |
|---|---|
| GitHub Actions in repo | None (no `.github` workflows) |
| Default branch | `masters` |
| Candidate branch | `fix/exhibition-generation-recovery` (not default) |
| Production DB on push | Not triggered by git push; migrations are manual SQL Editor / approved CLI only |

**Stop if:** a new Vercel Production branch mapping is discovered for this candidate branch, or a workflow appears that runs `supabase db push` / production migrate on push.

Safe action when above holds: push candidate branch only. Do **not** merge `masters`/`master`. Do **not** move baseline tag.

---

## 1. Owner read-only preflight (required before any write)

**Page:** Supabase Dashboard → project **`tjtiwumzsjeozqbzyzef`** → **SQL** → **SQL Editor** → New query.

**SQL:** copy the entire file `docs/architecture/EXHIBITION_PRODUCTION_PREFLIGHT.sql` (SELECT-only).

**Expect:** version string; migration rows; function definitions for admit/finish/has_unresolved; runtime budget row; zero unresolved occupied; billable micros ≈ 3,960,000.

**Paste back for review:** postgres version; migration version list (names only); whether `release_guarded_exhibition_occupancy` exists; admit/has_unresolved/finish definition excerpts (no secrets); runtime micros; unresolved count; billable micros.

**Do not paste:** service role keys, DB passwords, JWTs, API keys, full connection strings, owner emails beyond already-known UUIDs if avoidable.

**Stop if:** wrong project ref; unresolved `dispatched` > 0; cannot read function definitions needed for compatibility check.

---

## 2. Pause generation

| | |
|---|---|
| **How** | Admin Dashboard → Pause generation (or `set_exhibition_runtime_mode(...,'paused')`) |
| **Pre** | Preflight clean; no visitor mid-generate if possible |
| **Expect** | `exhibition_runtime.mode = paused`; new admits return paused |
| **Verify** | Dashboard mode + `select mode from exhibition_runtime` |
| **Stop** | Mode will not leave `running` / active paid admit still succeeding |
| **Rollback** | Resume only if aborting the whole release window |

---

## 3. Save current function definitions

| | |
|---|---|
| **How** | Re-run preflight section 3; save results offline |
| **Pre** | Paused |
| **Expect** | Full `pg_get_functiondef` for admit / finish / has_unresolved / reserve |
| **Stop** | Definitions unavailable |

---

## 4. Apply Migration 001

| | |
|---|---|
| **How** | SQL Editor → paste **only** `supabase/migrations/202612090001_exhibition_unconfirmed_settle.sql` → Run |
| **Pre** | Paused; dispatched/unknown unresolved = 0; backup/PITR confirmed |
| **Expect** | Success; `exhibition_occupancy_released` + updated finish/has_unresolved; `release_guarded_exhibition_occupancy` exists |
| **Verify** | `select proname from pg_proc ...` includes new helpers; ledger row count unchanged |
| **Stop** | Any error; ledger row count changes; permissions grant failures |
| **Rollback** | Prefer keep 001 if any soft-release semantics already needed; do **not** restore old has_unresolved if soft-release rows exist. Do not delete attempts. If 001 must be reversed before any soft-release traffic: restore saved finish/has_unresolved defs from step 3 under Owner approval |

---

## 5. Apply Migration 002 (corrected occupied gate)

| | |
|---|---|
| **How** | SQL Editor → paste **only** `202612090002_exhibition_manual_runtime_admission.sql` → Run |
| **Pre** | 001 succeeded and verified |
| **Expect** | admit definition has occupied check, no starts_at/ends_at gate, full-ledger budget sum |
| **Verify** | `pg_get_functiondef('admit_guarded_exhibition_attempt')` contains `exhibition_has_unresolved_dispatch` and lacks `now_at<settings.starts_at` |
| **Stop** | 002 fails after 001 success → **intermediate state**: leave paused; do not deploy app; do not open visitors; fix 002 or restore admit from step-3 backup under Owner approval while **keeping** 001 soft-release helpers if already depended upon |
| **Rollback** | Restore previous admit def only; keep 001 occupancy-released semantics |

---

## 6. Budget configuration (approved values; separate Owner write approval)

Target: daily `20_000_000`, total `20_000_000`, attempt `30_000`.

| | |
|---|---|
| **How** | While paused: `update_guarded_exhibition_budget` for daily/total; then controlled `attempt_cost_micros` update per Operations Runbook |
| **Pre** | 001+002 verified; mode paused/stopped |
| **Expect** | Runtime shows 20M/20M/30k; historical attempts still sum ≈ 3.96 USD reserved |
| **Verify** | Select runtime + sum(greatest(reserved,confirmed)) |
| **Stop** | Function returns non-`updated`; historical rows rewritten |
| **Rollback** | Re-apply previous micros via same operator path; never delete ledger |

---

## 7. Deploy application candidate

| | |
|---|---|
| **How** | Deploy commit `893f90d` (or later approved RC) to the exhibition hosting target |
| **Pre** | DB 001+002+budget done; still paused to public visitors |
| **Expect** | App build includes `release_guarded_exhibition_occupancy` client call + 90s deadlines |
| **Verify** | Deployment SHA; health of `/control` `/display`; no paid call yet |
| **Stop** | Deploy SHA mismatch; app boot errors |
| **Intermediate: DB new / App old** | Keep paused. Old app lacks late-release RPC usage → unknown may still soft-finish in DB after 001, but late-reject path may error until app deploy. Do not open visitors. |
| **Intermediate: App new / DB old** | **Unsafe for open exhibition** — new app calls missing `release_guarded_exhibition_occupancy`. Roll back app to baseline `99398b1` or complete DB migrate first. |
| **Rollback app** | Redeploy `99398b1` / baseline tag; prefer **keep** new DB functions if any `provider_unconfirmed` / `provider_late_rejected` rows exist |

---

## 8. Controlled smoke (requires separate paid-API approval)

| | |
|---|---|
| **How** | Brief Resume → 1–N approved real generations → Pause if needed |
| **Pre** | DB+App matched; Owner authorizes counting toward 10 real API quota |
| **Expect** | Generate → dual screen → QR match → Reset → budget +30k micros each; Pause/Stop work |
| **Verify** | Attempt ledger; screens; QR; runtime mode |
| **Stop** | Wrong image/QR; double dispatch; budget jump ≠ 30k; unresolved occupied |
| **Rollback** | Pause; keep ledger; app rollback rules above |

Smoke **cannot** be done while paused. Between migrate and smoke, do not open ordinary visitors.

---

## 9. Resume exhibition

| | |
|---|---|
| **How** | Resume / Start after smoke pass |
| **Pre** | Smoke verified |
| **Expect** | `mode=running`; admits succeed under budget |
| **Stop** | Any smoke failure leftover |

---

## Compatibility matrix

| App | DB | Open visitors? |
|---|---|---|
| Old (`99398b1`) | Old | Yes (baseline behavior; known F-02/F-03 gaps) |
| Old | New (001+002) | **No** until verified; unknown soft-release helps, late-release RPC unused |
| New (`893f90d`) | Old | **No** — missing release RPC |
| New | New | Yes after smoke |

App-only rollback after soft-release rows exist: **keep new DB functions**.
