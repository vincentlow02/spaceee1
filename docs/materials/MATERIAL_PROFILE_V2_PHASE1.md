# SPACEEE Material Profile V2 — Phase 1 integration

Date: 2026-10-27. Scope: offline evidence integration in the existing Registry.

## Result and canonical inventory

`lib/materials/materials.js` is still the only runtime identity registry. Its 16
records remain readable. Exactly 15 are new-generation candidates and each owns
an immutable `profileV2`; the retired White PVC record has no candidate V2 profile.
Candidate membership does **not** imply approved appearance, installation or
generation readiness. All 15 V2 profiles currently have `generationReady: false`.

| Canonical name | Existing material ID | Original sample evidence |
| --- | --- | --- |
| Japanese Igusa | `japanese-igusa` | Handoff original unavailable; existing Library photo retained |
| Jute | `jute` | `IMG_1629.jpeg` |
| Cork | `cork` | `IMG_1723.jpeg` |
| Split Marble Gray | `split-marble-gray` | `IMG_1721.jpeg`, tentative product mapping |
| Oak Knotty E190 | `oak-knotty-e190` | `IMG_7A50C04C-1BC5-4F1D-8E69-08F9F0742373.jpeg` |
| Cement 02 / EA6652K | `cement-02-ea6652k` | `IMG_1472.jpeg` |
| Aluminum (sample identity unresolved) | `koeido-al-03` | No approved original mapping |
| Acrylic Sheet | `acrylic-sheet-01` | `photo_6226773462269759778_y.jpg`, four finishes / one ID |
| Natural Rubber | `natural-rubber-01` | `IMG_2070.jpeg` |
| Suiren Tile | `suiren-sq-su1010-20` | Exact historic original unresolved |
| Prague Tile / RF-400 | `tilepark-prague-rf400` | `IMG_1996.jpeg` |
| Shoji Paper | `daiso-shoji-paper-01` | Handoff original unavailable; existing Library photo retained |
| Wool Felt | `wool-felt-01` | `IMG_1786.jpeg`, `IMG_1804.jpeg`, one material |
| Bamboo / DAISO chopsticks sample | `bamboo-slat-01` | `photo_6226773462269759774_y.jpg` |
| Ametsuchi Linen | `natsusobiku-ametsuchi-01` | `IMG_1364.jpeg` |

`cork-01` from the handoff is translated only during import to the existing `cork`.
No new identity, runtime alias, supplier record or database row is created.
`koeido-eb-02` / White PVC remains readable by `getMaterialById` and the old label
mapper, including its old metadata and image, for historical display.

## Evidence model

The ZIP's JSON, README and Prompt Playbook are preserved verbatim under
`docs/materials/handoff/`. Their draft instructions are source material, not
authorization to change routing, services, provider calls or history. The human
Phase 1 request governs this implementation. In particular, the Phase 1 request
confirms DAISO shoji paper, DAISO bamboo chopsticks, one Acrylic ID with four
effects, and use of the existing Cork identity; sources named
`phase-1-user-request` refer to those corrections only.

`scripts/normalize-material-profiles-v2.mjs` deterministically converts the handoff
into `lib/materials/materialProfilesV2.data.json`. `materialProfilesV2.js` attaches
this evidence to the Registry's current name, ID and technical category. The
handoff's Natural / Artificial / Cultural labels never replace technical types.
All nested data are frozen. There are no filesystem reads or network calls in
the runtime profile module, so both server and client consumers can read it.

Each visual or physical fact has `value`, `evidenceType`, `verificationStatus`
and `sourceIds`:

- `observed_photo`: qualitative observation of an original, uncalibrated photo;
  it does not establish exact color, dimensions, substrate, performance or SKU.
- `user_confirmed`: only the identity/form corrections in the current request.
- `handoff_reported`: claims supplied by the research package, pending source
  and sample matching. Manufacturer links were not independently reverified.
- `hypothesis`: historical descriptions or proposed applications needing review.
- `unknown`: a null value; nothing is inferred from a material's generic name.
- `design_constraint`: rendering guidance, not a certified physical property.

`visual` separates color, secondary colors, tonal variation, texture pattern,
qualitative/measured scale, finish, reflectivity, direction, translucency and
distinctive features. Each application candidate has provenance. No imported
application is silently promoted to `applications.verified`; conditional uses
in the draft's `verifiedApplications` list also stay candidates.

All V2 thickness, hardness, flexibility, fire/acoustic ratings and measured texture
scale remain null. Reported manufacturer dimensions, composition and finishes
are preserved as `manufacturerClaims`, with `appliesToSample: false` and pending
verification, not copied into known physical facts. No exact RGB is introduced.

Original photographs are copied byte-for-byte to
`public/materials/reference-samples/`. Twelve of the fourteen files are assigned
as evidence to eleven profiles; the two revoked silver photographs are retained
as unassigned archival assets. Photo sources include SHA-256 checksums.
Every existing card image is separately tagged `legacy_library_image` with
`retained_for_compatibility_not_sample_verification`; it is never silently
promoted to original sample evidence. `handoff_reported` photo mappings record
the package's attribution; Stone is explicitly `tentative`.

## Conflicts and pending verification

| Material | Resolution now | Remaining approval |
| --- | --- | --- |
| White PVC | Removed from Library candidates, new manual/camera selections and new generation/preflight; legacy record and label survive | Historical records can be viewed. Starting another generation/refinement using this retired ID is rejected; choose current candidates |
| Cork | V3 frozen visual definition: warm honey-ochre/golden-tan irregular mixed-size fragments, subtle shallow tactile relief, flat dry matte finish and non-directional organic pattern | Exact product, binders, installation and physical properties. V3 application guidance is conceptual only; flooring, acoustic, fire-resistant and structural claims remain unverified |
| Acrylic | Four explicit variant IDs under `acrylic-sheet-01`; silver embossed variant remains acrylic | Exact SKU, dimensions, measured optical properties; future planner must choose explicit variants |
| Aluminum / simulated metal | Keep legacy `koeido-al-03` candidate slot and old metadata; V2 visual facts are null, identity unresolved, no original assigned | Separate physical substrate/product evidence. `IMG_1902.jpeg` and `IMG_5331F03A-0D01-487B-92E4-88675961CDA8.jpeg` are revoked mappings. Existing `koeido-al-03.png` appearance is insufficient to resolve identity |
| Stone | V3 frozen visual definition: dark charcoal-gray, densely packed irregular crystalline grains, distinctly rough granular relief, matte finish and moderate restrained mineral glints; existing sample identity remains unresolved | Registry links Tile Mart / Eurotrust, while handoff mentions Marushika Gray Flat75. Confirm sticker/SKU and geological classification; V3 is visual guidance only and does not approve flooring, countertop, structural or commercial use |
| Cement | V3 frozen visual definition: muted medium-gray cement architectural panel with a subtle gray-green undertone, mild blended mottling, fine sandy mineral granules, subtle relief and completely matte finish | Exact sample/product match and installation suitability remain subject to verified specifications; V3 is visual guidance only and does not approve flooring or structural use |
| Suiren vs Prague | Two independent IDs. Suiren original remains absent; Prague uses the reported blue-tile original | Match Suiren original to SU1010-20. Existing cream card image is compatibility data. Confirm Prague exact RF-400 variant, dimensions and porcelain classification |
| Shoji Paper | V2 confirms DAISO identity; optical/color/fiber fields stay unknown | Exact package, SKU and sample correspondence; existing detailed legacy description is not newly verified |
| Bamboo | V2 explicitly describes DAISO chopsticks and preserves legacy ID | Ends/cross-section, measured size, finish and mounting. Existing legacy supplier/prompt still says unknown/slats; intentionally preserved pending the next compiler phase |
| Jute | Near-black charcoal coarse crossed weave from actual sample; pale lint and tabletop are incidental | Confirm physical product/SKU against Library's Lilycolor LMT15107 attribution; no generic beige-jute substitution |
| Oak | V3 frozen visual definition: natural light oak brown with a subtle warm yellow undertone, matte visually smooth surface, fine dense linear grain and restrained natural knots; original photo observation and vendor claims remain separately tagged | Exact E190 sample, coating and product dimensions. V3 appearance, flooring layout and approximate 190 mm width are visualization guidance, not construction or physical-performance certification |
| Wool Felt | Warm ivory dense nonwoven fibers, two originals / one material | Composition, thickness, mounting and performance. Legacy acoustic/upholstery guidance is not verified by V2 |
| Natural Rubber | Dark fine regular grid/openings visible in photo | Through-perforation, natural-rubber composition and physical performance; old homogeneous-sheet guidance conflicts with the photograph |
| Cement / Linen / Igusa | Keep canonical identity and existing presentation; imported observations/claims carry separate status | Exact product and colorway, calibrated sample appearance and installation suitability; Igusa handoff color remains a hypothesis |

## Existing flow review and compatibility

- **Registry / images:** canonical `getMaterialById` and `resolveMaterial` stay
  compatible. `getLibraryMaterials` now delegates to the 15 generation candidates.
  No current card image is replaced.
- **Recognition:** Teachable Machine label mapping, confidence thresholds and
  technical test classes remain unchanged. Recognition labels are not evidence
  that the deployed model has been retrained or verified for these samples.
  Selection filters retired White PVC without deleting its label identity.
- **Spatial Planning:** `spatialPlanning.js:getMaterialProfiles` still returns
  legacy planning summaries. `planningAdapter.js`, `generationDataContract.js`
  and the LangGraph agent were inspected and left unchanged.
- **Prompt Compiler:** `buildSpatialPrompt` still compiles existing guidance and
  the validated spatial plan. The only new compiler behavior is rejecting a
  retired canonical material before resolver use. Server request preparation
  also rejects retired IDs. Candidate visuals have **not** switched to V2 yet.
- **Boundary:** no Queue, Worker, Storage, History, Supabase data, environment
  files, LangGraph routing or provider implementation was edited. No real AI
  call or generation-quality claim was made.

## Changed files

Runtime/data:

- `lib/materials/materials.js`: attach V2, expose getters, distinguish candidates.
- `lib/materials/materialProfilesV2.js`: immutable Registry extension factory.
- `lib/materials/materialProfilesV2.data.json`: normalized evidence for 15 IDs.
- `features/materials/materialSelectionState.js`: prevent retired IDs from
  manual/camera/stale selections; keep technical test recognition compatible.
- `features/exploration/generationRequest.js`: reject retired new requests.
- `features/exploration/promptGeneration.js`: small retired-ID preflight guard.
- `scripts/normalize-material-profiles-v2.mjs`: repeatable offline normalization.

Tests:

- `lib/materials/materialProfilesV2.test.mjs`: ten offline integration/invariant tests.
- `features/materials/materialSelectionState.test.mjs`: candidate count 16 → 15.
- `features/exploration/generationRequest.test.mjs`
- `features/exploration/promptGeneration.test.mjs`
- `lib/qwenImageRequest.test.mjs`

The last three replace White PVC in **new generation** fixtures with Shoji Paper;
legacy Registry and historical response fixtures continue to exercise old IDs.

Evidence/documentation:

- `docs/materials/handoff/SPACEEE_Material_Profiles_V2_15_Corrected.json`
- `docs/materials/handoff/SPACEEE_Material_Profiles_V2_15_Prompt_Playbook.md`
- `docs/materials/handoff/SPACEEE_Material_Profiles_V2_15_README.md`
- `public/materials/reference-samples/`: all fourteen original ZIP photos.
- `public/materials/README.md`: V2 provenance and compatibility note.
- `docs/materials/MATERIAL_PROFILE_V2_PHASE1.md`: this report.

The workspace already contained extensive uncommitted work at task start;
the existing work was preserved and no commit/reset was performed.

## Validation

- `node --test lib/materials/materialProfilesV2.test.mjs`: **10 passed**.
- `npm test`: **252 passed**, no failures or skips. Provider request tests use
  mocks/builders; Qwen/DashScope process keys were blank during validation.
  A final full run also disabled actual fetch, HTTP requests and socket
  connections using a temporary Node preload outside the repository.
- `npm run lint`: **passed**, no warnings or errors.
- `npm run build` with `SPACEEE_BUILD_WORKERS=2`: **passed**, Next.js 16.4.3 / Turbopack.
- Regenerating the V2 JSON from the archived handoff reproduces identical bytes.
- ZIP source documents and all fourteen copied photographs match their original
  archive bytes; all mapped public paths are readable.

Tests cover uniqueness, 15 candidates, retired selection/request/compiler guards,
legacy read compatibility, photo filename/ID mappings and checksums, four Acrylic
finishes, revoked Aluminum sources, separate Suiren/Prague, Cork ID translation,
DAISO form corrections, null unknown properties, pending manufacturer claims,
deep immutability, and detailed Jute/Oak/Felt observations. A fetch trap verifies
that the new local compatibility test performs no network requests.

## Next phase: reading V2 from the Prompt Compiler

```js
import { getMaterialProfileV2 } from '@/lib/materials/materials';

// In a future compiler adapter; this phase does not activate this code.
const profiles = selectedMaterialIds.map(getMaterialProfileV2);
```

Require exactly three distinct current candidate IDs and reject missing profiles.
Read only these three profiles. Do not confuse the existing
`spatialPlanning.getMaterialProfiles` legacy summary with the V2 getter.

Before compiling a value, check its evidence and source mapping: a non-null
`value` alone does not make it a verified fact. Use `observed_photo` as qualified
appearance evidence only when its sample mapping is acceptable; block unresolved
Aluminum and require review for tentative Stone. Keep `hypothesis`, unknown
values and pending manufacturer claims out of factual prompt assertions.
Do not turn qualitative scale into millimeters or photographs into certifications.

Read `applications.verified` separately from `applications.candidates`; do not
claim installation approval from a candidate. When approval is absent, surface
the need for application review in the next phase's plan/validation contract.
Choose explicit Acrylic `finishVariants[].variantId` values under the same
material ID; never infer a metal substrate from reflectivity. Carry the chosen
variant's source and visual constraints into a compact deterministic prompt.

Introduce that adapter and compare fidelity only in the next scoped phase.
Keep profile version/evidence status reviewable; do not activate the handoff's
agent routing suggestions, automatic reference-image uploads or new services.
