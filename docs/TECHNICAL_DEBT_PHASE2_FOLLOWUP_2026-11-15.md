# Phase 2 legacy cleanup follow-up

## Baseline and active flow

This pass started with extensive tracked changes and pre-existing untracked work. The earlier Phase 2 report records four previously deleted modules; they are not counted in this pass. Sentry was removed in a separate task. Webpack remains the development default.

The live generation route calls direct material preparation and execution, coordinating authentication, generation IDs, job reservation, Qwen and image persistence. Selection, recognition, lock and recovery remain unchanged. Supabase material rules and result/QR previews remain for their planned integration.

## Changes completed

- Removed `features/recognition/materialMapper.js`, an unchanged tracked module defining an early three-category registry. Searches for its path, filename and three exports across source, tests, scripts and documentation found no consumer. Current material categorization and recognition use other modules. Git reports one file and 44 lines removed. Undocumented external consumers cannot be ruled out.
- Added this report. Next.js temporarily appended isolated build paths to the existing untracked `tsconfig.json`; those additions were removed after the builds.
- No dependency, asset, route or test was deleted in this pass.

## Candidate decisions

| Classification | Candidate | Evidence and decision |
| --- | --- | --- |
| REMOVE | `materialMapper.js` | No discovered consumers; removed. |
| KEEP | Direct generation, jobs, history and recovery | Production route and persistence contracts depend on them. |
| KEEP | Material rules, waiting animation, result and QR preview | Explicitly retained for future integration. |
| REVIEW | `/generation-preview`, `/recognition-test`, `/spacee-prototype` | Development navigation links to these; recognition test links to the prototype and uses the historical prompt builder. |
| REVIEW | `/refinement-preview` | Shares refinement and workspace components; owner and external use are unknown. |
| REVIEW | `/feedback-test/shoji` and `pixi.js` | The route and implementation are pre-existing untracked work; the route imports Pixi. |
| REVIEW | Historical prompts and allocation experiments | Recognition tests, offline tests or diagnostic scripts reference them; many are untracked existing work. Equivalence is not established. |
| CONSOLIDATE | None | No implementations were proven equivalent for all consumers. |

No further removal is justified without reviewing ownership of diagnostics and untracked work. Approval is required before deleting pre-existing untracked files.

## Verification before and after

Both runs: 302 offline tests, 301 passed, 0 failed, 1 skipped; TypeScript passed; lint passed with the same three preview image warnings. Both isolated production builds succeeded and list the five diagnostic routes. Compilation took 25.9 seconds before and 23.2 seconds after; these single runs do not establish a performance improvement. Next config took 28 ms and 27 ms respectively. No development server or build configuration was altered.

Tests exercise mocked generation, persistence and recovery and block external provider requests. They do not validate live Qwen, live Supabase or exhibition hardware. No paid generation or database mutation was performed. Isolated build outputs remain in the workspace; prior attempts to delete generated directories were blocked by environment policy.

## Remaining decisions

Review ownership and retention of diagnostic routes and historical experiments before removing their dependencies. Separately plan material-rule and saved-result integrations. Three existing image lint warnings remain. No commit or push was performed.
