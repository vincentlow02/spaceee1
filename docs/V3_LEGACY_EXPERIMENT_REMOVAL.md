# V3 legacy experiment removal

The user authorized removal of pre-existing untracked files exclusively belonging to the abandoned Universal Generation and Dynamic Allocation experiments, with verified external backup. The following exact files were backed up under `C:\Users\user\spaceee-backups\legacy-experiments-20261115`, preserving their relative paths. Every copy matched its original SHA-256 before deletion.

- `features/exploration/dynamicMaterialAllocatorV1.mjs`
- `features/exploration/dynamicMaterialAllocatorV1.fixture.mjs`
- `features/exploration/dynamicMaterialAllocatorV1.test.mjs`
- `features/exploration/dynamicMaterialSlotRegistryV1.mjs`
- `features/exploration/universalGenerationV1.mjs`
- `features/exploration/universalGenerationV1.test.mjs`
- `features/exploration/trustedMaterialApprovalAdapterV1.mjs`
- `features/exploration/trustedMaterialApprovalAdapterV1.test.mjs`
- `features/exploration/trustedMaterialApprovalSourceV1.server.mjs`
- `scripts/evaluate-universal-generation-v1.mjs`
- `scripts/preflight-furnished-neutral-v1.mjs`

The three deleted test files exclusively imported the removed experimental implementations and covered 25 tests. Their implementations, fixtures, adapters and diagnostics formed a closed code dependency group; the active V3 route did not import the group. Historical documentation may still refer to these files as historical records. An undocumented external filesystem consumer cannot be excluded.

Shared or historical files remain, including `spaceSlotRegistryV1`, rule matrices, candidate map, approval data, generation records and their other diagnostic scripts/tests. `promptGeneration.js` remains used by recognition-test and shared tests. V3 prompts, references, six-space targets, request parameters, jobs, persistence and recovery are unchanged.

Before: 295 tests, 294 passed, 0 failed, 1 skipped. After: 270 tests, 269 passed, 0 failed, 1 skipped. TypeScript, lint and isolated production builds passed before and after; lint retains three existing image warnings. No paid generation or production data change was performed. Isolated build outputs remain. Offline validation cannot establish live provider, Supabase or physical exhibition behavior.
