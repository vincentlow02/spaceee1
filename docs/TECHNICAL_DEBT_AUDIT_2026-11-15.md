# Spaceee technical debt audit — 2026-11-15

## Scope and working tree

The working tree contained extensive tracked changes and untracked source, assets, documents, and build directories before this audit. They were preserved. Static references, route entrypoints, the direct generation path, dependency usage, and automated checks were inspected; dynamic imports, deployed consumers and all historical assets cannot be proven unused by text search alone.

## Active architecture

- `/` and `/space-selection` render `SpaceSelectionExperience`, which selects one of six space types and mounts `SpaceeHome` in exhibition mode. `SpaceeHome` combines material selection, the 2D room viewer, workspace navigation and generation state. The exhibition workflow currently has no automatic local camera capture; the separate recognition test and non-exhibition camera panel retain camera functionality.
- Three selected material positions are validated and captured by the material selection and generation request contracts. `useSpaceGeneration` creates a generation ID, locks duplicate submissions, records pending work locally and submits to `/api/generate-space`.
- The live route prepares `furniture-only-material-application-v3` via `directMaterialGenerationV1.mjs`. It reads the local material library input manifest, three approved image references, material prompt text and the furnished base for the chosen space. It compiles room-specific furniture targets and sends four images through the Qwen adapter. `qwenImageRequest.js` defaults to `qwen-image-2.1-turbo`, `n: 1`, `1536*1024`, `prompt_extend: false` and `watermark: false` for a space.
- The server verifies the guest, reserves a generation job, checks quota, calls the provider, persists the result and returns success only after saving. The browser keeps the generation ID for uncertain outcomes and exposes status verification and explicit reset for confirmed failure. `/api/generation-jobs/status` and `/events`, `/api/spaces`, `/api/spaces/image`, `/api/download-space`, Supabase auth and storage support these flows.
- The current production result uses `GenerationExperience` and `LiveRefinementResult`. The separate `generation-preview=1` path and `/api/preview-download` are development-only visual previews with a sample image; they are not evidence of a real generation or persisted result.

## Findings and classification

| Category | Finding | Evidence and action |
| --- | --- | --- |
| KEEP | Direct furniture-only pipeline and Qwen adapter | `/api/generate-space/route.js` invokes `directMaterialGenerationV1.mjs`, `directMaterialGenerationExecution.js` and `directMaterialGenerationPipeline.js`. Preserve request parameters, input hashes and fail-closed validation. |
| REVIEW | Supabase material application rules are not in the live direct pipeline | `materialApplicationRules.js` exports `loadMaterialApplicationRules`; repository source search found its caller in its tests, while the live route calls `prepareDirectMaterialGeneration` without that loader. Determine whether live database rules are intended before changing this contract. |
| REVIEW | Historical prompt and allocation paths | `promptGeneration.js` is used by `/recognition-test`; `universalGenerationV1.mjs` is used by tests and evaluation/preflight scripts. They are not the active `/api/generate-space` path, but are not safe to delete solely on that basis. |
| REVIEW | Experimental pages, assets and components | `/generation-preview`, `/recognition-test`, `/refinement-preview`, `/spacee-prototype` and `/feedback-test/shoji` are actual route entrypoints. `pixi.js` is used by the shoji route. `LeafShadowBackground` has no source reference found, but both it and its stylesheet are untracked user work. Keep pending owner review. |
| REVIEW | QR preview is local and temporary | `/api/preview-download` is development-only and serves a fixed sample; it is not a cross-device download mechanism for persisted real results. |
| REVIEW | Waiting and result preview integration | `GenerationAnimationPreview` is entered only by the development query flag. The production generation result still uses the refinement page, so its animated reveal and QR result experience are not connected to actual saved results. |
| KEEP | Generation lock, recovery, history compatibility and persistence | Existing records and unknown outcomes rely on `useSpaceGeneration`, `generationRecovery`, owner-scoped jobs and history adapters. Tests exercise duplicate prevention, timeout recovery and persistence. |
| REMOVE | Broken test-only literal | Removed the standalone literal `\\r\\n` from `app/api/generate-space/route.test.mjs`, which prevented Node from parsing the file. |
| CONSOLIDATE | No safe consolidation established | Prompt paths have distinct consumers and historical contracts. No equivalence was established that would justify merging or removing them. |

## Cleanup completed

- `app/api/generate-space/route.test.mjs` — removed the stray literal escape line so the existing tests run.
- `features/exploration/generationJobsRepository.test.mjs` — changed test reservations from historical `legacy`/`agent` modes to the supported `direct` mode, retaining ownership, idempotency, status and event assertions.
- `features/exploration/sixSpaceGeneration.test.mjs` — imported the missing generation ID helper.
- `features/materials/materialScannerRendering.test.mjs` — resolved `next/image` in its Node test loader, allowing the scanner rendering tests to execute.
- `features/exploration/universalGenerationV1.test.mjs` — updated outdated wording assertions to check the current distinct-material and separation requirements; prompt code and frozen fixtures were not altered.
- `components/GenerationAnimationPreview.jsx` — moved synchronous QR URL initialization out of an effect into its button handler to fix the lint error.
- `eslint.config.mjs` — excluded generated `.next-*` and `.tmp-*` directories from lint, without deleting them.

## Measured change

No source files, assets or dependencies were deleted, and no generation implementations were consolidated. One invalid test line was removed. The offline suite initially could not parse the generation route test; after that repair, 288 passed, 12 failed and one was skipped. The final results are reported below. Tracked and untracked work present before this audit remains in the working tree.

## Validation and limits

- TypeScript: `npx tsc --noEmit --incremental false` passed.
- Production build: `npm run build` passed with an isolated build directory and two workers. The build added build-specific type paths to `tsconfig.json`; the audit-specific type paths were removed afterwards. The two audit build directories remain because the environment blocked the recursive cleanup command.
- Lint: `npm run lint` passed with zero errors and four existing warnings: three image optimization warnings in the development preview and one effect dependency warning in space selection.
- Targeted route, jobs, six-space configuration and scanner tests: 33 passed and one skipped. Tests use the offline network guard and mocked services.
- Full offline suite: 304 tests, 303 passed, zero failed, one skipped. `scripts/noPaidNetworkGuard.mjs` blocked external network access. One skipped test is the browser-simulated direct generation case.
- Real paid generation, live Supabase database/storage and physical exhibition camera were not exercised. Automated tests do not prove the visual output quality, physical material compatibility, live persistence, or the end-to-end experience on exhibition hardware.

## Remaining priorities

1. Confirm whether Supabase material rules are a required production input, then reconcile the direct route with the approved contract without changing frozen references implicitly.
2. Connect and validate the real generation waiting, saved-image reveal, result page and mobile download only after the appropriate generation and storage interfaces are available.
3. Verify six real space flows and the remote camera integration on the exhibition device once hardware and service access are available.
4. Review experimental routes, historical prompt families, assets and their consumers before removing them. Separate or archive generated build output after confirming ownership.
5. Resolve the four lint warnings and audit build output exclusions once the active UI and preview behavior are finalized.
