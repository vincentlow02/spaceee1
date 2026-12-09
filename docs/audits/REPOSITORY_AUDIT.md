# Repository Audit

Audit date: 2026-11-21
Branch: `codex/ipad-display-control`

This is an audit only. No files were deleted or modified. The worktree was already dirty and contains source changes, deleted tracked files, untracked source work, build caches, logs, and artifacts. None of those existing changes were reverted.

## A. Repository Summary

| Metric | Result |
|---|---:|
| Scanned source/config/documentation files | 888 |
| Test files | 74 |
| Markdown/MDX files | 59 |
| Public assets | 101 |
| Duplicate public asset groups found by exact SHA-256 | 7 |
| Generated build directories | 34+ |
| Existing Git changes observed | Multiple source modifications/deletions and many untracked directories/files |

The 888-file count excludes `node_modules`, `.git`, normal Next.js output, and other build/cache directories. Exact test discovery found 69 Node test files plus 5 Playwright specs.

Framework and architecture:

- Next.js 16 App Router with React 19.
- JavaScript/JSX application code, with TypeScript configuration for tooling.
- Main product entry is `/` through [app/page.js](../../../app/page.js) and [components/SpaceeHome.jsx](../../../components/SpaceeHome.jsx).
- `/space-selection` mounts the product space-selection and workspace experience.
- `/control` is the iPad/controller route.
- `/display` is the computer/exhibition-display route.
- `/auth/callback` handles authentication completion.
- Supabase supplies authentication, history, generation jobs, and exhibition sessions.
- Teachable Machine supplies in-browser material recognition.
- Qwen/DashScope is the paid image-generation provider, guarded in the test process.

Active production-critical surfaces:

| Feature | Evidence |
|---|---|
| Space generation | [app/api/generate-space/route.js](../../../app/api/generate-space/route.js), [features/exploration/useSpaceGeneration.js](../../../features/exploration/useSpaceGeneration.js), [features/exploration/directMaterialGenerationPipeline.js](../../../features/exploration/directMaterialGenerationPipeline.js) |
| Material selection | [features/materials/materialSelectionState.js](../../../features/materials/materialSelectionState.js), [components/workspace/MaterialLibrary.jsx](../../../components/workspace/MaterialLibrary.jsx), [components/workspace/MaterialComposer.jsx](../../../components/workspace/MaterialComposer.jsx) |
| 2D space exploration | [components/workspace/ImmersiveRoomViewer.jsx](../../../components/workspace/ImmersiveRoomViewer.jsx), [features/exploration/panBounds.js](../../../features/exploration/panBounds.js) |
| iPad exhibition controller | [app/control/page.js](../../../app/control/page.js), [components/exhibition/RemoteControl.jsx](../../../components/exhibition/RemoteControl.jsx) |
| Computer exhibition display | [app/display/page.js](../../../app/display/page.js), [components/exhibition/RemoteDisplay.jsx](../../../components/exhibition/RemoteDisplay.jsx) |
| Device connection/synchronization | [app/api/exhibition/pair/route.js](../../../app/api/exhibition/pair/route.js), [app/api/exhibition/session/route.js](../../../app/api/exhibition/session/route.js), [app/api/exhibition/pan/route.js](../../../app/api/exhibition/pan/route.js) |
| Library/history | [components/history/SpaceGallery.jsx](../../../components/history/SpaceGallery.jsx), [features/exploration/historyRepository.js](../../../features/exploration/historyRepository.js) |
| Authentication/admin | [components/auth/EmailPasswordAuthDialog.jsx](../../../components/auth/EmailPasswordAuthDialog.jsx), [app/api/exhibition/admin/route.js](../../../app/api/exhibition/admin/route.js), [lib/supabase/exhibitionAdmin.js](../../../lib/supabase/exhibitionAdmin.js) |
| Vercel deployment | Next.js scripts/config and `next.config.mjs`; no CI workflow or `vercel.json` exists in the repository |

Scripts/configuration:

- `npm run dev` starts Next.js 16 with webpack.
- `npm run build` performs the production build.
- `npm run lint` uses ESLint and Next.js rules.
- `npm test` runs Node test discovery with the test alias loader and a paid-network guard.
- `npm run test:browser` runs Playwright against `tests/browser`, starting port 3210 if no external base URL is supplied.
- No `.github/workflows` directory or Vercel workflow file was found.
- [supabase/config.toml](../../../supabase/config.toml) and 15 migration files under [supabase/migrations/](../../../supabase/migrations/) are present.

Generated state is substantial. Named build directories such as `.next-audit-*`, `.next-perf-*`, `.next-legacy-*`, `.next-material-*`, `.next-real-*`, `.next-v3-*`, and `.next-webpack-*` are untracked. The largest groups total approximately 7 GB. `artifacts/` is approximately 200 MB and contains generated media/evaluation reports. These directories are not tracked by Git.

## B. Test Audit

Actual runner: `npm test` discovers `*.test.mjs`/Node test files; [playwright.config.js](../../../playwright.config.js) is the only browser runner and targets `tests/browser/*.spec.js`.

No strong evidence supports removing a currently executed test merely because it is old or lacks CI evidence. No test was classified `REMOVE CANDIDATE`.

### KEEP — active, valuable, or uniquely protecting behavior

| Area | Exact paths | Evidence |
|---|---|---|
| Generation API | [app/api/generate-space/route.test.mjs](../../../app/api/generate-space/route.test.mjs), [app/api/generation-jobs/status/route.test.mjs](../../../app/api/generation-jobs/status/route.test.mjs), [app/api/generation-jobs/retry-save/route.test.mjs](../../../app/api/generation-jobs/retry-save/route.test.mjs), [app/api/generation-jobs/abandon/route.test.mjs](../../../app/api/generation-jobs/abandon/route.test.mjs) | Directly cover the generation and recovery APIs. High deletion risk. |
| Space persistence/library | [app/api/spaces/route.test.mjs](../../../app/api/spaces/route.test.mjs), [app/api/spaces/mobile-download/route.test.mjs](../../../app/api/spaces/mobile-download/route.test.mjs), [features/exploration/historyRepository.test.mjs](../../../features/exploration/historyRepository.test.mjs), [features/exploration/imagePersistence.test.mjs](../../../features/exploration/imagePersistence.test.mjs), [lib/spaceImageDownload.test.mjs](../../../lib/spaceImageDownload.test.mjs) | Protect library, URL trust, image persistence, and download behavior. |
| Generation provider/core | [lib/qwenImageCore.test.mjs](../../../lib/qwenImageCore.test.mjs), [lib/qwenImageRequest.test.mjs](../../../lib/qwenImageRequest.test.mjs), [features/exploration/generationRequest.test.mjs](../../../features/exploration/generationRequest.test.mjs), [features/exploration/generationResponse.test.mjs](../../../features/exploration/generationResponse.test.mjs), [features/exploration/generationDataContract.test.mjs](../../../features/exploration/generationDataContract.test.mjs), [features/exploration/generationCompatibility.test.mjs](../../../features/exploration/generationCompatibility.test.mjs), [features/exploration/cloudContract.test.mjs](../../../features/exploration/cloudContract.test.mjs) | Core AI request/response, provider timeout, model/URL validation, and compatibility protection. |
| Generation jobs/recovery | [features/exploration/generationJobsRepository.test.mjs](../../../features/exploration/generationJobsRepository.test.mjs), [features/exploration/generationRecovery.test.mjs](../../../features/exploration/generationRecovery.test.mjs), [features/exploration/automaticGenerationRecovery.test.mjs](../../../features/exploration/automaticGenerationRecovery.test.mjs), [features/exploration/generationEventStream.test.mjs](../../../features/exploration/generationEventStream.test.mjs), [features/exploration/generationMilestones.test.mjs](../../../features/exploration/generationMilestones.test.mjs), [features/exploration/progressiveSaveTicket.test.mjs](../../../features/exploration/progressiveSaveTicket.test.mjs), [features/exploration/readGenerationEvents.test.mjs](../../../features/exploration/readGenerationEvents.test.mjs), [features/exploration/reconcileSavedGeneration.test.mjs](../../../features/exploration/reconcileSavedGeneration.test.mjs), [features/exploration/restoredGeneration.test.mjs](../../../features/exploration/restoredGeneration.test.mjs), [features/exploration/persistenceTrace.test.mjs](../../../features/exploration/persistenceTrace.test.mjs) | Critical for retries, duplicate prevention, lost responses, save failures, and job event ordering. |
| Direct generation | [features/exploration/directMaterialGenerationV1.test.mjs](../../../features/exploration/directMaterialGenerationV1.test.mjs), [features/exploration/generationReferenceImages.test.mjs](../../../features/exploration/generationReferenceImages.test.mjs), [features/exploration/materialReferenceImages.test.mjs](../../../features/exploration/materialReferenceImages.test.mjs), [features/exploration/sixSpaceGeneration.test.mjs](../../../features/exploration/sixSpaceGeneration.test.mjs), [features/exploration/generationBudget.test.mjs](../../../features/exploration/generationBudget.test.mjs), [features/exploration/testingAccountBudget.test.mjs](../../../features/exploration/testingAccountBudget.test.mjs) | The direct route references material/direct generation and shared generation identities. |
| Materials/library | [lib/materials/materials.test.mjs](../../../lib/materials/materials.test.mjs), [lib/materials/materialProfilesV2.test.mjs](../../../lib/materials/materialProfilesV2.test.mjs), [features/materials/materialSelectionState.test.mjs](../../../features/materials/materialSelectionState.test.mjs), [features/materials/materialViewModel.test.mjs](../../../features/materials/materialViewModel.test.mjs), [features/materials/materialImagePrompt.test.mjs](../../../features/materials/materialImagePrompt.test.mjs), [features/materials/materialScannerRendering.test.mjs](../../../features/materials/materialScannerRendering.test.mjs) | Protect catalog, slot behavior, camera/library precedence, rendering, and prompt data. |
| Recognition/touch | [features/recognition/positionRecognition.test.mjs](../../../features/recognition/positionRecognition.test.mjs), [features/recognition/realRecognitionFlow.test.mjs](../../../features/recognition/realRecognitionFlow.test.mjs), [features/recognition/recognitionRegions.test.mjs](../../../features/recognition/recognitionRegions.test.mjs), [features/recognition/stableRecognition.test.mjs](../../../features/recognition/stableRecognition.test.mjs), [features/recognition/teachableMachineAdapter.test.mjs](../../../features/recognition/teachableMachineAdapter.test.mjs), [features/exploration/panBounds.test.mjs](../../../features/exploration/panBounds.test.mjs) | Core camera recognition and 2D exploration behavior. |
| Exhibition | [app/api/exhibition/admin/route.test.mjs](../../../app/api/exhibition/admin/route.test.mjs), [app/api/exhibition/display/route.test.mjs](../../../app/api/exhibition/display/route.test.mjs), [app/api/exhibition/image/route.test.mjs](../../../app/api/exhibition/image/route.test.mjs), [app/api/exhibition/pair/route.test.mjs](../../../app/api/exhibition/pair/route.test.mjs), [app/api/exhibition/pan/route.test.mjs](../../../app/api/exhibition/pan/route.test.mjs), [app/api/exhibition/session/route.test.mjs](../../../app/api/exhibition/session/route.test.mjs), [features/exhibition/panState.test.mjs](../../../features/exhibition/panState.test.mjs), [features/exhibition/sessionSecurity.test.mjs](../../../features/exhibition/sessionSecurity.test.mjs), [features/exhibition/sessionState.test.mjs](../../../features/exhibition/sessionState.test.mjs), [lib/supabase/exhibitionAdmin.test.mjs](../../../lib/supabase/exhibitionAdmin.test.mjs) | Preserve pairing, security, screen state, pan sync, and remote session behavior. |
| Authentication/i18n | [components/auth/emailPasswordAuth.test.mjs](../../../components/auth/emailPasswordAuth.test.mjs), [lib/i18n/messages.test.mjs](../../../lib/i18n/messages.test.mjs) | Protect login/admin UI and localized strings. |
| Safety/tooling | [scripts/noPaidNetworkGuard.test.mjs](../../../scripts/noPaidNetworkGuard.test.mjs), [scripts/localMockProvider.test.mjs](../../../scripts/localMockProvider.test.mjs), [scripts/generation-report.test.mjs](../../../scripts/generation-report.test.mjs), [scripts/spaceee-benchmark.test.mjs](../../../scripts/spaceee-benchmark.test.mjs) | Protect the no-paid-call test boundary and offline benchmark/report behavior. |
| Browser E2E | [tests/browser/exhibition-intro.spec.js](../../../tests/browser/exhibition-intro.spec.js), [tests/browser/exhibition-remote.spec.js](../../../tests/browser/exhibition-remote.spec.js), [tests/browser/exploration-boundaries.spec.js](../../../tests/browser/exploration-boundaries.spec.js), [tests/browser/tactile-material-dock.spec.js](../../../tests/browser/tactile-material-dock.spec.js), [tests/browser/workspace-material-navigation.spec.js](../../../tests/browser/workspace-material-navigation.spec.js) | Playwright is configured to run these; they cover exhibition, touch/dock, pan boundaries, and workspace navigation. |

### REVIEW — possibly outdated or historical, but not proven obsolete

| Exact path | Purpose/evidence | Risk/recommendation |
|---|---|---|
| [features/exploration/materialSpaceRulesV1.test.mjs](../../../features/exploration/materialSpaceRulesV1.test.mjs) | Material-rule version behavior. | Medium. Keep until migration and direct-route rule ownership is confirmed. |
| [features/exploration/materialSpaceRulesV11.test.mjs](../../../features/exploration/materialSpaceRulesV11.test.mjs) | Material-rule V11 behavior. | Medium. Supabase migration history includes rule removal/planner changes; do not delete without cross-checking implementation and migrations. |
| [features/exploration/spaceSlotDiagnosticsV1.test.mjs](../../../features/exploration/spaceSlotDiagnosticsV1.test.mjs) | Slot candidate diagnostics. | Medium. Shared with benchmark/fixture scripts and historical approval data, but not a direct production route dependency. |
| [features/exploration/livingRoomCompositionStrategy.test.mjs](../../../features/exploration/livingRoomCompositionStrategy.test.mjs) | Living-room composition strategy. | Medium. The implementation may be historical or shared; verify references before removal. |
| [lib/materials/stagedMaterialProfiles.test.mjs](../../../lib/materials/stagedMaterialProfiles.test.mjs) | Staging profile boundaries and unresolved identities. | Medium. It protects registered-vs-staged identity evidence, but should not be mistaken for production material enablement. |
| [app/feedback-test/shoji/shojiVisualParameters.test.mjs](../../../app/feedback-test/shoji/shojiVisualParameters.test.mjs) | Visual parameters for an experimental Shoji feedback route. | Medium/low for production; keep if the route is deliberately retained, otherwise remove route and test together. |
| [features/exploration/generationTrace.test.mjs](../../../features/exploration/generationTrace.test.mjs), [features/exploration/generationJobsRepository.test.mjs](../../../features/exploration/generationJobsRepository.test.mjs), [features/exploration/persistenceTrace.test.mjs](../../../features/exploration/persistenceTrace.test.mjs) | Some tracing/persistence contracts overlap. | Low/medium. There is no evidence of duplicate assertions; preserve until trace migration behavior is validated. |

Additional test names in the KEEP section cover the remaining 67 files. Existing duplicate coverage should be measured from assertion behavior, not filename or age.

## C. Documentation Audit

### KEEP — important current documentation

- [AGENTS.md](../../../AGENTS.md) — active agent instructions and project safety rules.
- [CLAUDE.md](../../../CLAUDE.md) — redirects to `AGENTS.md`.
- [docs/architecture/01-current-architecture.md](../../../docs/architecture/01-current-architecture.md) — current architecture and route/component boundaries.
- [docs/AI_ENGINEERING.md](../../../docs/AI_ENGINEERING.md) — active AI engineering guidance.
- [docs/EXHIBITION_CONNECTION_ADMIN.md](../../../docs/EXHIBITION_CONNECTION_ADMIN.md) — exhibition connection/admin documentation.
- [docs/EXHIBITION_GENERATION_RECOVERY.md](../../../docs/EXHIBITION_GENERATION_RECOVERY.md) — recovery behavior.
- [docs/IPAD_DISPLAY_DEPLOYMENT.md](../../../docs/IPAD_DISPLAY_DEPLOYMENT.md) — iPad/display deployment knowledge.
- [docs/GENERATION_QUEUE_WORKER.md](../../../docs/GENERATION_QUEUE_WORKER.md), [docs/GENERATION_TRACING.md](../../../docs/GENERATION_TRACING.md), [docs/GENERATION_DATA_CONTRACT.md](../../../docs/GENERATION_DATA_CONTRACT.md), [docs/GENERATION_CONFIGURATION_MATRIX.md](../../../docs/GENERATION_CONFIGURATION_MATRIX.md), [docs/PERSISTENT_GENERATION_JOBS.md](../../../docs/PERSISTENT_GENERATION_JOBS.md) — active generation contracts and operations.
- [docs/decisions/ADR-GENERATION-EXECUTION.md](../../../docs/decisions/ADR-GENERATION-EXECUTION.md) and [docs/decisions/furniture-only-generation-route-v3.md](../../../docs/decisions/furniture-only-generation-route-v3.md) — architectural decisions.
- [docs/supabase-history.md](../../../docs/supabase-history.md) and [supabase/migrations/](../../../supabase/migrations/) — schema history/deployment context.

### REVIEW — stale or needs updating

- [README.md](../../../README.md) — still contains create-next-app boilerplate and generic Next/Vercel instructions; setup text is incomplete for the current Supabase, exhibition, and validation workflows.
- [docs/UNLIMITED_ADMIN_TESTING.md](../../../docs/UNLIMITED_ADMIN_TESTING.md), [docs/V3_RULE_TABLE_MIGRATION_READINESS.md](../../../docs/V3_RULE_TABLE_MIGRATION_READINESS.md), [docs/GENERATION_FRONTEND_RECOVERY.md](../../../docs/GENERATION_FRONTEND_RECOVERY.md) — may describe an older or transitional state; verify against current migrations/components.
- [public/materials/README.md](../../../public/materials/README.md) — asset registry documentation; validate after asset cleanup.

### ARCHIVE CANDIDATES — historical implementation records

- [docs/PHASE_0_BASELINE_REPORT.md](../../../docs/PHASE_0_BASELINE_REPORT.md)
- [docs/PHASE_1_IMPLEMENTATION_REPORT.md](../../../docs/PHASE_1_IMPLEMENTATION_REPORT.md)
- [docs/PHASE_2_IMPLEMENTATION_REPORT.md](../../../docs/PHASE_2_IMPLEMENTATION_REPORT.md)
- [docs/PHASE_3_IMPLEMENTATION_REPORT.md](../../../docs/PHASE_3_IMPLEMENTATION_REPORT.md)
- [docs/PHASE_3A_RULE_INTEGRATION_ASSESSMENT_2026-11-15.md](../../../docs/PHASE_3A_RULE_INTEGRATION_ASSESSMENT_2026-11-15.md)
- [docs/PHASE_4_EXHIBITION_READINESS.md](../../../docs/PHASE_4_EXHIBITION_READINESS.md)
- [docs/TECH_DEBT_EXECUTION_LOG.md](../../../docs/TECH_DEBT_EXECUTION_LOG.md)
- [docs/TECHNICAL_DEBT_AUDIT_2026-11-15.md](../../../docs/TECHNICAL_DEBT_AUDIT_2026-11-15.md)
- [docs/TECHNICAL_DEBT_PHASE2_2026-11-15.md](../../../docs/TECHNICAL_DEBT_PHASE2_2026-11-15.md)
- [docs/TECHNICAL_DEBT_PHASE2_FOLLOWUP_2026-11-15.md](../../../docs/TECHNICAL_DEBT_PHASE2_FOLLOWUP_2026-11-15.md)
- [docs/ARCHITECTURE_TECH_DEBT_AUDIT.md](../../../docs/ARCHITECTURE_TECH_DEBT_AUDIT.md)
- [docs/V3_LEGACY_EXPERIMENT_REMOVAL.md](../../../docs/V3_LEGACY_EXPERIMENT_REMOVAL.md)
- [docs/V3_LEGACY_TEST_EXPERIMENT_AUDIT.md](../../../docs/V3_LEGACY_TEST_EXPERIMENT_AUDIT.md)
- [docs/TECHNICAL_DEBT_PHASE2_2026-11-15.md](../../../docs/TECHNICAL_DEBT_PHASE2_2026-11-15.md)
- [docs/V3_RULE_TABLE_MIGRATION_READINESS.md](../../../docs/V3_RULE_TABLE_MIGRATION_READINESS.md)

These are valuable records of prior decisions, removed experiments, validation, and migration state. They should be archived, not deleted, unless a separate documentation consolidation is approved.

Material handoff/spec files and quality evaluation reports under [docs/materials/](../../../docs/materials/) and [artifacts/](../../../artifacts/) contain historical evidence and approved/unresolved material identity boundaries. Archive or retain; do not delete without a product-owner decision.

No documentation has been modified during this audit.

## D. Unused Code and Assets

### P0 — generated state with strong evidence

| Candidate | Evidence | Risk |
|---|---|---|
| `.next/` | Recreated build cache; untracked; approximately 1.68 GB. | Low if no running process depends on the cache. |
| Named `.next-*` directories | All are untracked isolated build/audit outputs; examples include `.next-audit-*`, `.next-perf-*`, `.next-legacy-*`, `.next-real-*`, and `.next-v3-*`; approximately 6+ GB combined. | Low if no external script points to them via `SPACEEE_DIST_DIR`; inspect the scripts/processes first. |
| `.tmp-*.log` and `.tmp-*` directories | Untracked temporary validation/build state/logs. [`.tmp-furniture-v2-tests.log`](../../../.tmp-furniture-v2-tests.log) is a tagged example. | Low after confirming no active process owns them. |
| `.tmp-build/`, `.tmp-eslint/` | Untracked build/lint scratch output. | Low generated state. |

### P1 — manual verification required

| Candidate | Concrete evidence | Recommendation |
|---|---|---|
| `artifacts/` | 199.9 MB untracked generated media, locks, benchmark/evaluation records. | Archive only if the project owner wants it outside Git; do not delete evidence used for historical validation. |
| [public/auth/login-interior-exhibition.jpg](../../../public/auth/login-interior-exhibition.jpg) | Exact byte duplicate of [public/auth/login-interior.jpg](../../../public/auth/login-interior.jpg). | Confirm runtime reference and rename versus alias before changing. |
| [public/japanese-igusa.jpg and japanese-igusa-texture.jpg](../../../public/materials/) | Exact duplicate pair in `public/materials`. | Verify presentation vs texture semantics; filenames may represent intentional roles. |
| [public/images/space-bases/](../../../public/images/space-bases/) and [public/images/spaceefurniture/](../../../public/images/spaceefurniture/) | Several exact duplicate furnished-base images exist across both directories. | Verify canonical runtime mapping in `spaceTypes.js` and generation tracing before replacing/removing copies. |
| [public/file.svg](../../../public/file.svg), [public/globe.svg](../../../public/globe.svg), [public/window.svg](../../../public/window.svg), [public/next.svg](../../../public/next.svg), [public/vercel.svg](../../../public/vercel.svg) | Create-next-app assets with no source reference found. | Confirm visual ownership; P1, not P0. |
| [components/LeafShadowBackground.jsx](../../../components/LeafShadowBackground.jsx) | No source import/reference found; stylesheet exists beside it. | Keep pending owner verification. |
| [components/motion-primitives/morphing-dialog.tsx](../../../components/motion-primitives/morphing-dialog.tsx) and [components/motion-primitives/useClickOutside.tsx](../../../components/motion-primitives/useClickOutside.tsx) | No application import found. | Review as shared UI snippets; P1. |
| [components/ui/alert-dialog.jsx](../../../components/ui/alert-dialog.jsx) | No source import found. | Confirm whether generated by scaffolding before removal. |
| [components/ui/input.jsx](../../../components/ui/input.jsx) | No direct source import found. | Confirm UI reuse and remove only as a small wrapper if unused. |
| Experimental routes | `/recognition-test`, `/spacee-prototype`, `/generation-preview`, `/refinement-preview`, `/feedback-test/shoji` are actual Next.js routes. | Retain unless user explicitly de-scopes diagnostic routes; `/generation-preview` can make real paid API calls, and `/recognition-test` uses real camera/Qwen paths. |
| [ChatGPT Image Oct 2, 2026, 09_18_52 PM.jpg](../../../ChatGPT%20Image%20Oct%202,%202026,%2009_18_52%20PM.jpg) | Root-level untracked image; architecture audit found no runtime reference. | P1: ownership/backup verification needed. |
| `.env.local.p9-original-*` backup | Environment backup file is untracked/ignored; may contain sensitive configuration. | Do not display or delete. Confirm secret ownership with local environment policy. |
| `.tmp-*` asset directories | Untracked furniture/oak/KMew assets and prompt work. | Inspect first; these may be source material or temporary validation fixtures. |

There are 31 public assets for which exact filename references were not found. This is a heuristic, not proof of non-use: Next.js paths may be constructed dynamically, CSS may use relative names, or names may differ after URL encoding.

### KEEP

Do not remove:

- Supabase migrations, including [docs/manual-migrations/202611150001_remove_material_application_rules.sql](../../../docs/manual-migrations/202611150001_remove_material_application_rules.sql).
- Environment example/configuration files and local secret stores.
- `public/images/space-bases/*`, `public/materials/reference-samples/*`, and material registry assets referenced by [next.config.mjs](../../../next.config.mjs).
- Exhibition routes, API routes, authentication code, and remote-session migrations.
- Material profile, prompt, trace, history, and generation recovery modules.
- Browser Playwright specs and Node unit tests protecting generation, recognition, synchronization, auth, and touch behavior.

## E. Dependencies

No package in `dependencies` or `devDependencies` is proven safely removable by this audit.

| Package | Evidence | Uncertainty |
|---|---|---|
| `@radix-ui/react-alert-dialog` | [components/ui/alert-dialog.jsx](../../../components/ui/alert-dialog.jsx) has no source consumer import. | Low-to-medium: candidate to remove wrapper and package together after confirming no dynamic usage. |
| `@radix-ui/react-popover` | Used by [components/workspace/SidebarAccount.jsx](../../../components/workspace/SidebarAccount.jsx). | Keep. |
| `@teachablemachine/image` | Dynamically loaded by [lib/teachableMachine.js](../../../lib/teachableMachine.js). | Keep. |
| `pixi.js` | Used only by `/feedback-test/shoji`. | Keep while the route remains; remove route and dependency together only if route is intentionally retired. |
| `qrcode.react` | Used by controller, display, and generation-result flows. | Keep. |
| `@supabase/ssr`, `@supabase/supabase-js` | Used by browser/server Supabase and generation/exhibition clients. | Keep. |
| `next-intl`, `zod`, `motion`, `lucide-react`, Radix packages, `clsx`, `tailwind-merge`, `class-variance-authority` | Direct source imports found. | Keep until per-package source analysis identifies a wrapper that is not used. |
| `@types/react`, TypeScript, Tailwind/PostCSS, ESLint, Playwright | Used by validation/configuration or framework tooling. | Keep. |

No lockfile duplication or separate package-manager lockfile was found. `package-lock.json` is the lock source.

## F. Cleanup Priority

### P0 — safe cleanup candidates with strong evidence

Only generated directories and scratch logs with no tracked source relationship:

- `/ .next/`
- Named `.next-*` build/audit directories, after active process verification.
- `.tmp-*.log`
- `.tmp-build/`, `.tmp-eslint/`
- `.tmp-kmew-assets/`, `.tmp-oak-assets/`, `.tmp-space-prompts/` after confirming they are scratch state, not source fixtures.

Do not delete `.env*` backups or generated data merely because their names are experimental.

### P1 — cleanup candidates requiring manual verification

- `artifacts/`
- duplicate public assets and 31 potentially unreferenced public assets
- root-level untracked JPG
- environment backup
- `LeafShadowBackground`
- motion-primitives snippet files
- `components/ui/alert-dialog.jsx`, `components/ui/input.jsx`
- unused create-next-app public assets
- experimental routes and their route-specific tests/modules
- staged/rule/slot diagnostic tests and modules
- `.gitignore` gaps for custom build and scratch directories

### P2 — historical material to archive

- implementation reports and phase verification documents
- technical debt audit duplicates
- legacy/experiment removal records
- material quality, handoff, prompt, and evaluation reports
- artifacts retained as decision/evidence records

### KEEP — essential project assets

- application source and routes
- Supabase migrations/configuration
- generation and exhibition API implementation
- authentication and history code
- tests protecting production behavior
- runtime public assets
- [AGENTS.md](../../../AGENTS.md), architecture docs, deployment docs, and ADRs

## G. Expected Impact

| Metric | Estimate |
|---|---:|
| Potentially removable file count | 30–70 from P0/P1 scratch/build state; 0 source files safely confirmed so far |
| Repository size reduction | Before cleanup estimate was approximately 7.2 GB; verified net logical removal was 8,503,026,275 bytes (about 7.92 GiB), excluding retained artifacts and temp data |
| Markdown complexity reduction | 1 README rewrite plus optional archival consolidation; no deletion recommendation without owner approval |
| Test-suite reduction | 0 remove candidates established |
| Maintenance benefit | Faster repository scans, fewer confused audit/build directories, clearer generated-file ignore rules |
| Primary risk | Breaking an undocumented external consumer or deleting runtime assets, secret backups, or historical evidence |

Validation requirements before cleanup:

1. Stop or verify no Next.js/dev/build process owns a build directory.
2. Verify `SPACEEE_DIST_DIR` references in scripts/process configuration.
3. Run Git status and diff preservation review.
4. Run the Node test suite with the existing paid-network guard.
5. Run Playwright only if an authorized local/mock environment is available.
6. Run lint and typecheck/build in isolated output directories.
7. Confirm runtime asset URLs and duplicate aliases.
8. Confirm whether exhibition diagnostic routes are product routes or diagnostic-only routes.
9. Do not delete environment backups or database migrations during source cleanup.

## Gitignore Cleanup Note

[.gitignore](../../../.gitignore) ignores `.next/` and now ignores root `.next-*` output directories. It does not ignore `.tmp-*` directories, `artifacts/`, or `.tmp-build/`-style state. It also ignores `node_modules`, coverage, Playwright reports, `.env*` except `.env.example`, `.vercel`, and `*.tsbuildinfo`.

The broader patterns below were not applied because those directories can contain user data or experiment evidence:

```gitignore
/.tmp-*/
/artifacts/
```

These patterns must be checked against whether a future command intentionally tracks artifact evidence.

## Cleanup Execution Record

On 2026-11-21, 35 individually verified, inactive Next.js output directories were removed. All were root-level regular directories, untracked or ignored by Git, and contained Next.js manifests, bundles, traces, and/or build caches. No process command line referenced this workspace or these directories. The one live Next.js development server found belonged to a different repository and was not touched.

| Removed directory | File bytes removed |
|---|---:|
| `.next/` | 1,767,036,406 |
| `.next-audit-baseline/` | 267,786,756 |
| `.next-audit-final/` | 266,202,107 |
| `.next-direct-v6-build/` | 258,388,334 |
| `.next-dock-v3-build/` | 256,869,636 |
| `.next-exhibition-combined/` | 895,888 |
| `.next-exp-removal-after/` | 165,010,184 |
| `.next-exp-removal-baseline/` | 164,844,480 |
| `.next-furnished-spaces-build/` | 261,551,411 |
| `.next-ipad-display-check/` | 458,230,882 |
| `.next-legacy-review-after/` | 164,246,283 |
| `.next-legacy-review-baseline/` | 165,144,491 |
| `.next-legacy-tests-audit/` | 164,690,922 |
| `.next-material-detail-check/` | 166,866,977 |
| `.next-material-detail-dev/` | 185,868 |
| `.next-material-reference-build/` | 256,837,119 |
| `.next-perf-audit-final/` | 236,104,159 |
| `.next-perf-audit-turbo-after/` | 265,376,302 |
| `.next-perf-audit-turbo-ssr-lazy/` | 238,565,001 |
| `.next-perf-audit-turbo/` | 127,001,207 |
| `.next-perf-audit-webpack-after/` | 240,604,870 |
| `.next-perf-audit-webpack/` | 176,356,581 |
| `.next-phase2-audit/` | 267,143,658 |
| `.next-phase4-readiness-retry/` | 160,483,948 |
| `.next-phase4-readiness/` | 160,414,273 |
| `.next-phase4-webpack/` | 207,064,097 |
| `.next-playwright-universal/` | 270,530,165 |
| `.next-playwright/` | 287,454,482 |
| `.next-real-experience-final-2/` | 167,033,442 |
| `.next-real-experience-final/` | 165,678,277 |
| `.next-real-experience-validation/` | 165,554,262 |
| `.next-reliability-check/` | 896,132 |
| `.next-user-dev/` | 201,564,778 |
| `.next-v3-cleanup-validation/` | 164,492,368 |
| `.next-webpack-check/` | 215,920,529 |
| **Initial cleanup total** | **8,503,026,275** |

During validation, `.next-playwright/` (113,568,472 bytes) and the isolated
`.next-cleanup-validation/` build output (170,619,448 bytes) were created and
then removed after their processes exited. Gross generated-file bytes removed
across the cleanup and validation outputs: **8,787,214,195 bytes** (about
8.18 GiB). Net logical removal of pre-existing build outputs was
**8,503,026,275 bytes** (about 7.92 GiB). The initial 35-directory cleanup
increased the volume's reported free space by **8,541,696,000 bytes**. No
user-authored `artifacts/`, `.tmp-*`, uploads, screenshots, test files, or
application source files were deleted.

Validation:

- `npm test`: 350 tests; 349 passed, 1 skipped, 0 failed. The repository's
  paid-network guard was active; no paid generation API was called.
- `npm run lint`: passed with 0 errors and 4 existing `<img>` warnings.
- `npx tsc --noEmit --pretty false`: passed before and after cleanup.
- Isolated `npm run build` using `SPACEEE_DIST_DIR=.next-cleanup-validation`:
  passed with Next.js 16.4.5 Turbopack; the generated output was removed.
  Next.js temporarily added two generated type paths to `tsconfig.json`; those
  two additions were removed, preserving the prior user changes.
- `npm run test:browser`: did not start because the configured webpack dev
  server failed to compile `components/workspace/ImmersiveRoomViewer.module.css`
  at line 34. CSS Modules rejected the global-only selector as impure. This
  stylesheet was already modified in the worktree and was not changed during
  cleanup. The failed run's `.next-playwright/` output was removed.
- `git diff --check`: passed. No source code, tests, migration, production
  data, or deployment configuration was changed.

