# Phase 3A material-rule integration assessment

## Current generation

The browser sends three material IDs and a space to `/api/generate-space`. The authenticated server prepares the direct furniture-only prompt and four reference images, reserves the generation job, invokes Qwen, persists the image and manages recovery. `directMaterialGenerationV1.mjs` sorts IDs and constructs three fixed existing-furniture targets per room. `materialPromptsV1.js` describes each material's visual identity. Supabase rules do not currently affect this path.

## Rule data inspected

The checked-in migration creates a service-role-only table with a `(material_id, space_type, rule_version)` primary key. Rows include candidates, avoid lists, design intent, suitability, enabled state, physical verification and review status. The seed identifies itself as development/pilot and defaults to disabled and `design_candidate`. A later migration removes retired Suiren Tile rows.

A read-only service-role query on 2026-11-15 returned 96 v1.0 rows: 16 material IDs for each of six spaces. The application registry contains 15 active IDs; all have six rows, while the database still contains six rows for retired `suiren-sq-su1010-20`. Of all rows, 93 are `design_candidate`, three are `pilot`, and none are `approved`. Only the living-room Jute, Cork and Wool Felt rows are enabled; their physical verification flags are false. This snapshot does not prove other environments have the same coverage or that migrations were applied there.

## Conflicting semantics

Local material prompts specify appearance and the direct compiler fixes three surfaces on existing furniture. Database primary, secondary and detail candidates suggest uses, potentially new objects or surfaces outside these fixed boundaries; the existing `formatMaterialApplicationPlan` explicitly allows creating absent furniture and changing layout. These instructions cannot be combined without conflicting with the existing frozen furniture-only contract. The database `avoid` and `design_intent` fields are free text, so their compatibility with the fixed targets cannot be reliably inferred by string matching. The current loader checks enabled rows but not `review_status`, and therefore cannot on its own establish approval.

The existing trusted allocator requires scoped candidate, slot, visual and reference evidence; that is distinct from a database row merely being enabled or marked pilot. There is no approved mapping in the inspected database establishing how the database candidates apply to each existing fixed target.

## Outcome and requirements

No integration was enabled or implemented: treating pilot/design candidates as approved or inventing target mappings would change prompt semantics and bypass the existing approval boundary. The existing direct path and reference images remain untouched. Required next inputs are approved rule records and an approved material-to-existing-target mapping, including a defined response for a three-material combination without a compatible assignment. Once available, implement a default-off server-only switch, validate status and scope, resolve before provider submission, and fail closed without falling back when enabled. Validate determinism, all six rooms, image hashes, model parameters, failure and recovery with offline mocks before live use.

No paid generation or database mutation was performed. No implementation tests or new production build were run because no runtime code was changed.
