# Phase 2: single-pass spatial planning

Described requests in Agent mode now preload the three server-resolved materials before the first Qwen Plus call. `createPlanningTools()` builds that projection with the same functions used by its optional material-context and spatial-guidelines tools. Complete V3 compact prompt blocks are preserved, alongside material IDs, names, profile versions, nonbinding application suggestions and existing shell guidance. There is no new material database.

The Agent receives the Description, validated previous plan when present, trusted context and JSON Schema generated from the existing `SpatialPlanSchema`. It is instructed to return one concise canonical JSON plan directly. Concept, spatial elements, relationships, material applications and tactile interaction remain model decisions; no furniture list, fixed arrangement, equal prominence or application mapping is added.

## Execution

Previously, a normal run required model-requested material lookup and a validation-tool submission. Requesting spatial guidelines added another model round. Each round shared the same deadline.

The normal path is now:

```text
Validated Snapshot -> existing Registry/V3 context + spatial guidance
  -> LangGraph agent (one Qwen Plus call, direct canonical JSON)
  -> existing final backend SpatialPlan validation
  -> existing planning adapter and V3 Prompt Builder
  -> existing Qwen Image Edit payload, storage and history
```

The optional tools remain bound and guarded. A successful validation-tool submission still routes directly to final validation without another model call. A rejected direct response may receive the existing single repair, provided the shared deadline and model budget permit it. No new retry chain is introduced.

The original ceilings remain: **15,000 ms total**, five model calls, eight tool attempts, one final-validation repair, recursion limit 40, zero SDK retries and a 1,200-token model output cap. Optional tool use can still require extra calls; one call is the normal instructed path, not a guarantee about provider behavior.

Invalid, unavailable or timed-out Agent output keeps the existing diagnostic fallback result. For a nonempty Description, the unchanged production adapter rejects that fallback with `PLANNING_FALLBACK_REQUIRES_RETRY` before prompt/image execution. A generic fallback is never silently sent to paid image generation.

Phase 1 is unchanged: an initial blank/whitespace Description goes directly to `material_default`, with zero planner calls. Refinements retain their previous image; blank refinement text reuses a validated previous plan, while new text reaches the Agent with that plan as context.

## Scope and checkpoint

Runtime changes are limited to `agent/planningTools.js` and `agent/spatialPlanningAgent.js`. The canonical schema, Registry, V3 profiles, planning adapter, production prompt builder, image integration, storage/history, routing and Phase 1 implementation are untouched.

Before editing, the five Phase 1 offline integration tests passed. Its nine implementation/test/documentation files were copied with a SHA-256 manifest into:

`C:\Users\user\AppData\Local\CodexCheckpoints\spaceee1\phase1-20261028-192017.zip`

This scoped checkpoint includes no environment files, credentials or unrelated working-tree files. The working tree was already dirty; unrelated changes were preserved.

## Offline verification

Tests use scripted planning models and intercept the real image transport. The integration path exercises actual LangGraph execution, material resolution, canonical validation, the planning adapter, production prompt builder and Qwen image request serialization. No paid provider is called.

- Normal and three distinct creative-direction fixtures: one model call, zero tool calls, no repair.
- First model input contains the complete selected V3 blocks and the same material/guideline projection returned by optional tools.
- Spatial choices, all three material IDs and trusted V3 appearance survive into the exact image request body, including the fixed PNG and existing image parameters.
- Invalid material IDs and malformed JSON: two model calls total (one bounded repair), then production rejection with zero image requests.
- Timeout and provider failure: one model call, production rejection and zero image requests. Timeout tests lower the existing budget to 40 ms; the production ceiling stays 60 seconds.
- Blank refinements reuse their plan with zero model calls; described refinements use one call with the previous plan and preserve their refinement image.
- Existing optional-tool guards, trace privacy, Phase 1 bypass, request validation and legacy behavior remain covered.

Traces retain model success/failure and usage, final validation status, run duration, actual source, model/tool/repair counts and fallback reason. `agent.context_preloaded` records only the material count; no prompt, Description or material payload is logged.

Verified on 2026-10-28 with an external-network blocking preload: focused tests **110/110**, full regression **349/349**, ESLint and production build passed. The build used the existing optional two-worker cap. Git whitespace checks passed, including explicit checks of the untracked files. A SHA-256 comparison confirms that all nine checkpointed Phase 1 files and all unrelated source files remain unchanged.

Offline verification establishes the execution and payload contracts. Live Qwen latency, JSON compliance, visual quality and cancellation/billing behavior still require an explicitly requested real test. This implementation does not run one.
