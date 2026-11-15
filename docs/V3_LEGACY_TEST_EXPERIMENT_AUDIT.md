# V3 legacy test and experiment audit

## Active generation graph

`app/api/generate-space/route.js` validates the request, calls `prepareDirectMaterialGeneration` and `executeDirectMaterialGeneration`, and supplies the Qwen adapter, verified Supabase guest, generation-job repository and image persistence. Direct preparation uses space types, material registry, V3 furniture targets, material identity prompts, approved reference images and `buildQwenImageEditRequest`. Execution and the generation hook preserve generation IDs, duplicate prevention, state recovery and persistence contracts. Existing V3, six-space, request, reference-image, Qwen, job, persistence, recovery and compatibility tests remain.

## Decisions

| Candidate | Decision | Actual consumers and constraint |
| --- | --- | --- |
| Dynamic allocator, slot registry and fixtures | REVIEW | Not imported by the direct V3 route; imported by universal generation, trusted approval adapter, fixtures and their tests. These are pre-existing untracked work and cannot be deleted under the requested constraint. |
| Universal generation | REVIEW | Not the direct V3 route; imported by offline universal tests and historical `evaluate-universal-generation-v1` and `preflight-furnished-neutral-v1` scripts. All are pre-existing untracked work. |
| Historical allocation rules and slot diagnostics | REVIEW | Referenced by diagnostic scripts, fixture generation, trusted approval data and tests. Ownership and historical use need review before removing untracked work. |
| Historical prompt builder and versions | KEEP / REVIEW | `promptGeneration.js` is used by `/recognition-test` and existing request, material and reference tests; several prompt families are pre-existing untracked work. Names alone do not establish that tests are obsolete. |
| V3 generation and shared compatibility tests | KEEP | Cover targets, images, Qwen parameters, selection, IDs, jobs, persistence, recovery and legacy saved data. |
| Isolated obsolete module and associated tests | REMOVE: none found | No additional tracked, unchanged implementation and exclusively associated test pair was established as unused. Do not infer removal from lack of direct production imports. |

This pass removed no code, fixtures or tests and changed no V3 runtime behavior. The repository contains extensive prior tracked edits and untracked files; they were preserved. Existing historical records and database migrations were not changed.

## Validation

Full offline suite: 295 tests, 294 passed, 0 failed, 1 skipped, identical before and after this no-deletion audit. TypeScript passed. Lint passed with three existing preview image warnings. Isolated production build passed. Offline tests use the network guard and do not prove live provider, live Supabase or physical exhibition behavior. No paid generation or production mutation was performed. Build-specific type paths were removed from the existing `tsconfig.json`; isolated build output remains.
