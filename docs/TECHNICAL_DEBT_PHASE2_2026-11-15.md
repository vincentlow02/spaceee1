# Spaceee phase 2 — evidence-based cleanup

## Scope and evidence

The working tree already contained extensive modifications and untracked work. This cleanup did not delete pre-existing untracked files, assets, migrations, production data, APIs, or retained experimental routes. Searches covered app, component, feature, library, scripts and tests, including literal dynamic references and exported names; no repository search can prove the absence of undocumented external file-system consumers.

## Removed

These four tracked files had no uncommitted changes before this phase. A repository-wide search excluding generated output found no imports, dynamic references, tests, scripts, or use of their exported functions outside the files themselves. Their old data shapes are not used by the current three-position selection and recognition flow.

| File | Reason |
| --- | --- |
| `features/exploration/explorationSession.js` | Unused early in-memory session helpers. Current generation uses `useSpaceGeneration` and generation IDs. |
| `features/exploration/explorationState.js` | Unused early category-to-material factory. Current material identity and selection use the material registry and `materialSelectionState.js`. |
| `features/exploration/materialSelection.js` | Unused earlier array-based selector. Current selection preserves three explicit slot positions in `features/materials/materialSelectionState.js`. |
| `features/recognition/recognitionHandler.js` | Unused category ranking converter. Current recognition uses `teachableMachineAdapter`, `positionRecognition` and `useLiveRecognition`. |

**Measured reduction:** 4 tracked source files and 293 lines removed (`git diff --stat`). No dependencies, assets or tests were removed. No public HTTP endpoint was deleted.

## Candidate dependency graph and classification

| Category | Candidate and dependencies | Decision |
| --- | --- | --- |
| REVIEW | `/generation-preview` → `GenerationPreview` → `GenerationExperience` / `GeneratedSpaceResult`, recognition snapshot and `/api/generate-space`; linked from `SidebarAccount` | Retain: active development entry, uses reusable result components and can submit an API request. Its future role requires owner review. |
| REVIEW | `/recognition-test` → `Camera`, Teachable Machine, ROI and position logic, `promptGeneration`, `/api/generate-space`; links `/spacee-prototype` | Retain for external-camera and recognition integration investigation; it currently runs its own camera flow. |
| REVIEW | `/refinement-preview` → `RefinementPreview` → `RefinementExperience` / `WorkspaceShell` | Retain: mock route shares components with live result UI; external usage is unknown. |
| REVIEW | `/spacee-prototype` → mock material catalog, mock position recognition, shared position/snapshot logic; linked by recognition test and development navigation | Retain: it remains an accessible diagnostic entry; no evidence establishes whether its consumers are obsolete. |
| REVIEW | `/feedback-test/shoji` → `ShojiFeedback` → `pixi.js`, texture layers and visual parameter tests | Retain: untracked route and implementation are existing user work, and `pixi.js` has active imports. |
| REVIEW | Historical `promptGeneration` → room prompt families, material registry and snapshot validation; used by `/recognition-test` | Retain: route dependency and historical behavior are not equivalent to the current direct generation prompt. |
| REVIEW | `universalGenerationV1` → allocation registries, rules, trusted approvals, reference loaders and prompt families; used by offline tests and evaluation/preflight scripts | Retain: these are untracked or referenced by existing scripts/tests; no equivalence to the live pipeline has been established. |
| RETAIN FOR INTEGRATION | `GenerationAnimationPreview` → sunlight/dust, result page, `ImmersiveRoomViewer`, `qrcode.react`, development `/api/preview-download`, sample image | Preserve for the intended waiting, result and QR integration. The preview currently serves a sample, not a saved user result. |
| RETAIN FOR INTEGRATION | `materialApplicationRules.js` → Supabase `space_material_application_rules`, tests and database contract | Preserve even though the direct generation route currently does not call this loader. |
| KEEP | Direct Qwen route, six-space configuration, three slots, reference manifest, job reservation, persistence, recovery, database migrations and image storage contracts | Active generation and compatibility paths; unchanged. |
| REVIEW | `LeafShadowBackground` and stylesheet | No repository runtime reference found, but these files are pre-existing untracked work and are retained. |

No dependency was established as unused across both production and retained diagnostic routes, so none was removed. `GenerationExperience.module.css` is tracked with pre-existing changes. The historical architecture document was annotated to identify the deleted modules and link to this report.

## Files modified in this phase

- `docs/architecture/01-current-architecture.md` — added a historical-snapshot notice and a link to this report.
- `docs/TECHNICAL_DEBT_PHASE2_2026-11-15.md` — this report.

The isolated build temporarily added its own paths to `tsconfig.json`; those additions were removed after the build, preserving its pre-existing content.

## Verification

The full offline suite passed with 303 passed, 0 failed and 1 skipped, matching the previous baseline. TypeScript passed, lint passed with the same four warnings, and the production build succeeded with all five experimental routes still listed. The build output `.next-phase2-audit` remains in the workspace; previous audit cleanup was blocked by the environment, and no attempt was made to bypass that restriction.

Offline tests exercise six-space configuration, direct prompt/reference validation, selection, mocked persistence, duplicate prevention and recovery. They do not establish real provider output or live service correctness. No paid image request, external data mutation or production infrastructure change was performed. Real Qwen output, live Supabase behavior and physical exhibition equipment remain outside offline verification.

## Remaining work

1. Separately resolve whether Supabase material rules should be wired into the direct pipeline.
2. Separately integrate the waiting animation, persisted-image reveal and phone download into the real generation lifecycle.
3. Decide ownership of diagnostic routes and historical allocation scripts before further removals. Preserve untracked work unless its owner explicitly approves deletion.
4. Review the historical architecture document before using it as a current system map.
