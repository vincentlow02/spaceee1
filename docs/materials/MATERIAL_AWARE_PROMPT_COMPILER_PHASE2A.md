# SPACEEE Phase 2A — Material-aware Prompt Compiler

Date: 2026-10-27. Status: **offline dry-run only; waiting for review**.

Phase 2B note: this report describes the completed Phase 2A boundary. The linked
After/compilation artifacts have since been regenerated to remove internal audit
markers from image text (now 5,256 characters for this fixture). The compiler is
now also reachable through a default-off development Shadow guard; see
`MATERIAL_PROMPT_SHADOW_PHASE2B.md`. The old 5,623-character count below describes
the original Phase 2A rendering. Legacy output remains unchanged.

## 1. Current implementation findings

The existing Registry is unchanged. `getMaterialProfileV2(materialId)` returns
the V2 attached to the same canonical `materials.js` record. There are still 15
candidates, and all 15 retain `verification.generationReady: false`.

The production path currently works as follows:

1. `prepareGenerationRequest` validates the snapshot and builds a legacy prompt
   for preflight. Removed material IDs are rejected; it does not check V2 readiness.
2. `planningAdapter` / the existing planner produces a SpatialPlan. The
   stronger `validateSpatialPlanCandidate` validator checks selected IDs,
   assignment structure, roles, visibility and the **legacy** Registry application
   allowlist/restrictions. This is not evidence that an application is approved
   by V2 or that a product is suitable for construction.
3. `buildSpatialPrompt` reads old Registry properties and planning summaries.
   It builds `materialPromptBlocks` but passes an empty array of those blocks
   into the final composition function. The final material appearance therefore
   comes primarily from the plan's `visualCue` through `buildSpatialImagePrompt`.
4. `generationPipeline` sends that final string to the existing Qwen client.
   The pure `buildQwenImageEditRequest` puts it in a single user message alongside
   the fixed base-room image (or current image for refinement), with
   `model=qwen-image-2.1-turbo`, `n=1`, `size=1280*960`, `prompt_extend=false`,
   and `watermark=false`. No Material Library photo or V2 JSON is attached.

Observed problems in that legacy text:

- Jute's identity can be only `Material: Jute.`; the dark sample color and crossed
  weave are absent. A generic beige-jute interpretation is not prevented.
- Oak still uses the Library's light honey description and old grain/knots
  language rather than the supplied muted tan-brown sample observation.
- Wool Felt's summary can include `high softness and medium-to-high flexibility`,
  which is not verified by the photograph. Its old acoustic guidance must not be
  treated as a confirmed product capability.
- Planner `visualCue` is free text. Passing structural validation does not make
  its material descriptions into evidence.
- Acrylic's old summary combines the four finishes; the legacy path has no
  explicit variant selection contract.
- Legacy Bamboo remains described as slats. V2 identifies DAISO chopsticks.
- Missing evidence, application approvals and unresolved identities are not
  represented separately in the current image prompt.

These observations do not change the production implementation in this phase.
`generationReady=false` still does not block the Legacy path. The new compiler
does not set readiness to true or add a readiness check to Legacy.

## 2. New isolated compiler

Entry point:

```js
import { compileMaterialAwarePromptDryRun } from
  '@/features/exploration/materialAwarePromptCompiler';

const result = compileMaterialAwarePromptDryRun({
  selectedMaterialIds: ['jute', 'oak-knotty-e190', 'wool-felt-01'],
  // Optional profiles must exactly match the canonical V2 records.
  // Omit them to load from getMaterialProfileV2.
  spatialPlan,
  planFormat: 'legacy', // 'canonical' also supported
  userDescribe: 'A coffee shop with a service counter, comfortable seating and clear circulation.',
  // acrylicVariantId: 'milky-frosted', // required only if Acrylic is selected
});
```

This is deterministic JavaScript without AI calls, randomness or timestamps.
No production route, queue, worker, planner, UI or legacy compiler imports it.
It has no switch that can enable a generation mode: `mode` must be `dry-run`.
Every result has `sendable: false` and `generationReady: false`.

Successful output has `status: compiled_for_review`, the image `prompt`, explicit
sections, three material summaries with source IDs, the revalidated canonical
plan, profile/compiler versions, and review diagnostics. Blocking input yields
`status: blocked`, `prompt: null` and reason codes; it never silently drops one
material or substitutes a legacy description.

Validation and evidence behavior:

- Require exactly three distinct current candidate IDs. Removed material IDs cannot
  enter this compiler, even though its history record remains readable.
- Load identities from the existing Registry. Optional caller profiles are
  compared with these records and cannot inject invented properties or readiness.
- Reuse `validateSpatialPlanCandidate` for both canonical and legacy plans;
  supplied validation labels alone are not trusted.
- Use photograph facts only when the fact's status, source, reference-image
  role and mapping agree. Revoked images, tentative Stone mappings, hypotheses,
  missing sources and legacy Library images cannot establish appearance.
- Label photo descriptions **uncalibrated observations**. Keep them separate
  from manufacturer-verified appearance. Future manufacturer facts require
  `vendor_verified` / `source_verified` plus a `manufacturer_document` source
  explicitly verified and matched to the same sample. Phase 1 has no such
  verified appearance facts; no pending claim is promoted.
- Do not compile raw `manufacturerClaims`, unknown physical properties,
  `materialPrompt`, `libraryImagePrompt` or planner `visualCue` / `visibleCue`
  into appearance assertions.
- Emit confirmed DAISO chopsticks identity/form from the user-correction source.
  Do not infer a bamboo board, structural slat, finish or measured dimensions.
- Require exactly one valid explicit Acrylic variant. Use only that variant's
  visual definition, not the generic four-finish appearance fields. Missing,
  invalid, multiple or unselected variants are blocked. Reflective Acrylic
  remains polymer; unresolved Aluminum is blocked rather than represented as
  real aluminum. Stone's unresolved product identity is also blocked.
- Assign each material's application and location from the validated plan,
  require its visibility, and add its forbidden substitutions. V2 restrictions
  are checked in addition to the legacy validator.
- Only an independently verified, sample-matched application can receive
  `manufacturer_verified_for_sample`. All current applications instead receive
  `needs_application_review`, both in structured output and inside each material
  block. Conditional candidate wording such as "manufacturer confirmed" in a
  research draft is not sufficient evidence.
- Preserve scene intent separately from appearance evidence. Plan layout,
  camera, lighting and composition guidance remain subject to identity and
  material constraints. Scene text is not a product specification.
- Limit the image prompt to 8,000 characters. Oversize output is blocked;
  material identities or restrictions are not silently truncated away.

`allowFallback: true` explicitly permits the existing deterministic fallback
planner **inside this offline utility only**, when no plan is supplied. It
retains all three IDs, V2 appearance and user brief, revalidates the fallback,
and marks the result `FALLBACK_PLAN_REQUIRES_REVIEW`. A nonempty coffee-shop
brief is not replaced by the old fallback's default living-space text. Generic
fallback locations still require a reviewer to select concrete surfaces; this
is not a new Workflow/Agent routing policy. An invalid supplied plan is blocked,
not silently replaced. Missing profiles never fall back to old visual claims.

## 3. Before / After using the same coffee-shop plan

The offline fixture uses these conceptual placements, pending product suitability:

| Material | Application | Visible face |
| --- | --- | --- |
| Jute | Small non-load-bearing interior detail | Framed woven wall insert beside the coffee counter |
| Oak Knotty E190 | Flooring | Open floor between counter and seating |
| Wool Felt | Soft furniture detail | Felt face of the foreground seating-back panel |

The fixture is shared by tests and the example exporter; its material appearance
is always loaded from Registry data, not a second list of hard-coded descriptions.

| Concern | Before: unchanged Legacy | After: isolated V2 dry-run |
| --- | --- | --- |
| Jute | `Visible identity: Material: Jute.` | Near-black charcoal, coarse crossed bundles, matte fibrous relief; reject beige jute/flat black substitutes |
| Oak | Light honey Library appearance | Muted warm tan-brown, fine closely spaced natural grain, low sheen/satin appearance; no inferred coating |
| Felt | Includes unsupported high softness/flexibility language | Warm ivory fine dense nonwoven face, subtle fuzz and diffuse matte appearance |
| Appearance provenance | Planner text and legacy summary | Explicit uncalibrated photo observations; source IDs retained in audit output |
| Applications | Registry possible-use list | Explicit locations plus `needs_application_review`, no product approval claims |
| Composition | Existing room/geometry constraints | All three visible in one functional coffee shop, circulation and furnishings retained |
| Length | 4,224 characters | 5,623 characters, below 6,500 for this fixture and the 8,000 hard limit |

Full reproducible outputs:

- [Complete Before Prompt](phase2a/coffee-shop.before.txt)
- [Complete After Prompt — Jute + Oak + Felt coffee shop](phase2a/coffee-shop.after.txt)
- [Complete structured compilation, evidence and review diagnostics](phase2a/coffee-shop.compilation.json)
- [Qwen payload shape preview](phase2a/coffee-shop.payload-preview.json)

The payload preview uses the existing pure request builder. Its text is exactly
the compiled prompt, with one image field and one text field; all existing model
parameters are retained. The image bytes are replaced with an explicit
placeholder, and the preview is marked non-sendable. No provider client was
called. Audit JSON, source IDs and diagnostics are not placed in the Qwen text.

To reproduce the artifacts locally:

```sh
node scripts/material-aware-prompt-example.mjs
```

## 4. Files added in Phase 2A

No existing runtime file, Registry data, environment configuration or dependency
file was edited in this phase.

1. `features/exploration/materialAwarePromptCompiler.js`
2. `features/exploration/materialAwarePromptCompiler.test.mjs`
3. `scripts/material-aware-prompt-example.mjs`
4. `docs/materials/phase2a/coffee-shop.before.txt`
5. `docs/materials/phase2a/coffee-shop.after.txt`
6. `docs/materials/phase2a/coffee-shop.compilation.json`
7. `docs/materials/phase2a/coffee-shop.payload-preview.json`
8. `docs/materials/MATERIAL_AWARE_PROMPT_COMPILER_PHASE2A.md`

Existing uncommitted work, including Phase 1 changes, remains intact. Queue,
Worker, Storage, History, Supabase, LangGraph and existing generation modes are
unchanged. No Qwen or other AI API was invoked.

## 5. Validation

- New compiler tests: **19 passed**.
- Full `npm test`: **271 passed**, no failures, skips or cancellations.
  The full suite ran with actual fetch, HTTP requests and socket connections
  disabled through a temporary Node preload outside the repository, and empty
  Qwen/DashScope process keys. Request tests use mocks or pure builders.
- `npm run lint`: **passed**.
- `npm run build` with `SPACEEE_BUILD_WORKERS=2`: **passed**.
- Checked-in Before/After, structured compilation and payload-preview artifacts
  are reproduced exactly by tests.

Coverage includes all three visual definitions and placements, unknown and
missing data, source qualification, hypothetical facts, source/sample matching,
immutability and determinism, canonical/legacy validators, forbidden applications,
all four explicit Acrylic variants and variant failures, unresolved Aluminum and
Stone, DAISO chopsticks, missing Shoji appearance, fallback behavior, length
limits, caller profile tampering, legacy byte-equivalent results and production
entrypoint isolation. All tests are offline; this is not an image fidelity eval.

## 6. Human review still required

- Approve or reject the three coffee-shop application proposals. All current V2
  verified application lists are empty; the compiler cannot certify flooring,
  upholstery, mounting, acoustics or fire performance from these photos.
- Confirm Jute's exact product/SKU, Oak E190 sample/coating and Wool Felt
  composition/installation. Photo color and sheen remain qualitative.
- Supply a chosen Acrylic finish for each intended use; verify product and
  optical data separately if needed.
- Resolve actual Aluminum versus simulated-metal substrate, and Stone's exact
  SKU/photo correspondence. Neither is released as a confirmed identity here.
- Match Suiren's original photo; verify Shoji appearance, Bamboo dimensions and
  any remaining sample/product attributes before factual claims are added.
- Review fallback locations, scene guidance and the complete sample output.
  Structural plan validation cannot establish the naturalness or suitability of
  arbitrary free-text locations.
- Review future production integration separately. No image has been generated
  to assess visual fidelity, and no new mode has been activated in this phase.

Implementation stops at this offline review boundary.
