# Phase 1 — Material Default Generation

## Behavior

Initial requests with an omitted, null, empty or whitespace-only `userRequest` are assigned `material_default` on the server after existing Snapshot, Registry, description-length and refinement-image validation. Client-supplied routing fields are ignored.

The shared generation pipeline skips both the configured Agent/legacy planner and development Shadow planning, then uses the existing `buildSpatialPrompt` and material-block/composition helpers. No Agent or SpatialPlan is constructed; result `spatialPlan` is null. Qwen receives creative freedom over living-room layout, spatial elements, furniture and material applications, while the prompt requires a complete furnished living room and tactile, recognizable use of all three selected materials.

Nonempty descriptions keep the existing configured planner and prompt flow. Refinements, including empty refinements, retain their existing behavior. No Registry, profile definition, UI, Agent, SpatialPlan schema, provider, queue/worker, Storage, History, Supabase implementation or feature flag is modified.

## Runtime changes

- `features/exploration/generationRequest.js`: derive the trusted generation mode and use it for preflight compilation.
- `features/exploration/generationPipeline.js`: skip planning for material_default, pass the mode into the existing prompt builder, and record `planning.resolve` with mode/source `material_default`. Image generation, trace correlation and response construction remain shared.
- `features/exploration/promptGeneration.js`: add a small internal material_default branch. Reuse Registry/V3 resolution, `buildMaterialPromptBlock`, fixed-space/output helpers and `composeFinalPrompt`; emit no synthetic plan or predetermined per-material placements. Existing described prompts remain unchanged.
- `features/exploration/legacyGenerationExecution.js`: allow the existing planning-summary log to handle a null plan. Authentication, quota, result persistence and error handling are unchanged.

## Test changes

- `features/exploration/materialDefaultGeneration.test.mjs` (new): server routing, override rejection, real image-provider core with intercepted fetch, exact final payload/base image, actual POST export, authentication/quota/invalid-Snapshot gates, storage handoff and queued Worker behavior.
- `features/exploration/legacyGenerationExecution.test.mjs`: make described-planner regression fixtures explicitly include a description; blank behavior is now covered by dedicated integration tests.
- `features/materials/materialSelectionState.test.mjs`: expect trusted V3 Prague/Linen blocks rather than stale legacy text for blank requests.
- `lib/qwenImageRequest.test.mjs`: replace the prior open-ended empty-description expectation with the complete material-led living room requirement.

## Complete offline default prompt

Example material IDs: jute, oak-knotty-e190, wool-felt-01. Prompt version: v3-material-default-1. Length: 3486 characters.

```text
FIXED SPATIAL RULES

Priority 1 — Fixed Space Geometry: Use the supplied image as the fixed architectural shell. Preserve the room proportions, structural geometry, floor/wall/ceiling boundaries, central window position and proportions, camera viewpoint, scale and perspective. Keep the window usable and unobstructed. The open interior is available for a complete living room design. Add and arrange furniture, lighting, spatial elements and material applications freely within the preserved shell. Priority 2 — Material Identity: Preserve all three selected material appearances, including their color, texture, tactile relief, finish, reflection and light transmission as described below.

MATERIAL 1

Name: Jute
Category: Fabric

Material-specific Prompt:
Pure black, densely woven natural jute textile with a compact square-grid pattern of interlaced horizontal and vertical fiber bundles. Slightly irregular yarns, subtle raised intersections, fine fiber fuzz, and narrow nearly opaque gaps. Mostly flat with gentle woven relief, dry matte finish, and minimal gray highlights revealing texture. Keep the entire textile surface distinctly black and visibly woven, not smooth, glossy, or perforated.

MATERIAL 2

Name: Oak Knotty E190
Category: Wood

Material-specific Prompt:
Oak Knotty E190: natural light oak brown flooring with a subtle warm yellow undertone, fine dense linear oak grain, moderate natural tone variation, matte non-reflective finish, visually smooth surface, and occasional restrained natural knots. Show natural oak planks approximately 190 mm wide, with subtle staggered end joints and narrow realistic seams. Avoid gray-brown oak, orange-heavy wood, glossy finish, oversized knots, and repetitive fake wood grain.

MATERIAL 3

Name: Wool Felt
Category: Textile

Material-specific Prompt:
Soft warm ivory-white wool felt with a dense non-woven surface of clearly visible, fine interlocked fibers. Noticeably fuzzy and gently fluffy, with an exceptionally soft plush texture and subtle wispy fibers. Mostly diffused light with a very slight soft sheen, without glossy highlights. Preserve the natural fibrous character, avoiding regular woven patterns, smooth synthetic foam, coarse wool clumps, or exaggerated long fur.

Create a complete, coherent living room for everyday relaxation and conversation, grounded in all three selected materials. Include comfortable seating, a table, layered lighting and practical circulation.

Freely design the layout, spatial elements, furniture, supporting finishes and material applications. Choose how and where to integrate each material; the selection order does not assign fixed surfaces or equal areas.

Make tactile experience central through inviting, reachable material surfaces, readable texture and thoughtful contrasts in touch. Preserve the supplied material definitions; do not invent fibers, roughness, gloss or transparency.

Show all three selected materials recognizably as integrated parts of the living room rather than isolated samples. Use lighting and viewing scale to reveal their surface character while retaining a cohesive, usable interior.

OUTPUT CONSTRAINTS

Return one complete, coherent, fully furnished photorealistic living room with usable seating, a table, lighting and practical circulation. Do not return an empty shell, unfinished proposal, material board, sample board, split screen, collage, texture swatches or floor plan. No text, labels, diagrams, borders or interface elements.
```

## Image-edit payload shape

The integration test executes the real `generateQwenImageCore`, reads the actual fixed base PNG and intercepts its one fetch before any real network call. It asserts the exact prompt text, exact base-image bytes, one image plus one text, and unchanged model/options. The following preview intentionally replaces image bytes and references the complete prompt above; it is not a sendable API request.

```json
{
  "sendable": false,
  "payload": {
    "model": "qwen-image-2.1-turbo",
    "input": {
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "image": "[existing /images/space-base.png; bytes omitted in this non-sendable review]"
            },
            {
              "text": "[exact complete prompt shown above]"
            }
          ]
        }
      ]
    },
    "parameters": {
      "n": 1,
      "size": "1280*960",
      "prompt_extend": false,
      "watermark": false
    }
  }
}
```

## Validation

- Pre-change full baseline: **337 passed**.
- Focused integration/regression run: **61 passed**.
- Final `npm test`: **342 passed, 0 failed, 0 skipped**.
- `npm run lint`: **passed**.
- `npm run build`: **passed**, Next.js 16.4.3 / Turbopack with `SPACEEE_BUILD_WORKERS=2`.
- Blank generation: zero planner/Agent model calls, one mocked image-provider request, unchanged model `qwen-image-2.1-turbo`, `n=1`, `1280*960`, `prompt_extend=false`, `watermark=false`.
- Actual POST integration and the existing queued Worker both reach the material_default path without calling a planner.
- The existing server storage callback receives the generated result and null SpatialPlan; saved image URLs are returned through the existing response flow.
- Nonempty-description prompt results are deep-equal and byte-identical to two captured pre-change examples. All existing Agent/planning regression tests pass.
- Scope/hash comparison confirms only the seven pre-existing files listed above changed. The test file and this report are the only additions. Registry/profile data, Agent/planning code, queue/worker, provider, persistence and frontend files remain unchanged.
- Validation used a temporary network-blocking preload outside the repository. External I/O was mocked; no paid APIs were called and no images were generated.

## Remaining limitations

- Visual quality has not been evaluated with a paid generation; offline tests verify routing, prompt content and request construction.
- V3 is used wherever the existing resolver has a V3 definition. `acrylic-sheet-01` and `bamboo-slat-01` currently lack V3 and retain their existing Registry guidance. No new Acrylic variant selection or missing profile content is invented in Phase 1.
- `spatialPlan: null` is intentional. The actual layout chosen by Qwen is not reconstructed into structured plan data; the existing image-based refinement path remains available.
- Existing persistent-job/queue rows still store the configured `legacy`/`agent` planner mode under the existing database contract. The actual material_default bypass is recorded in pipeline trace events; no database migration was introduced.
- This phase only changes initial blank-description generation. It does not alter material identity/readiness rules or nonempty-description planning.

## Files changed

- `features/exploration/generationPipeline.js`
- `features/exploration/generationRequest.js`
- `features/exploration/legacyGenerationExecution.js`
- `features/exploration/legacyGenerationExecution.test.mjs`
- `features/exploration/promptGeneration.js`
- `features/materials/materialSelectionState.test.mjs`
- `lib/qwenImageRequest.test.mjs`
- `features/exploration/materialDefaultGeneration.test.mjs` (new)
- `docs/MATERIAL_DEFAULT_GENERATION.md` (new)
