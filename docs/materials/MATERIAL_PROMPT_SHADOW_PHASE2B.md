# SPACEEE Phase 2B — Shadow Integration

2026-10-27. Complete, default off, awaiting review. No live Qwen request was made.

## Actual code path

This trace was checked against current source, rather than inherited architecture
notes. `SpaceeHome.generateSpace` captures the current Library/camera selections
with `createMaterialSelectionSnapshot`. `useSpaceGeneration.submitGeneration`
sends their IDs, positions, user request, optional previous plan and refinement
source to `POST /api/generate-space`.

```mermaid
flowchart TD
  A[Library drag or camera recognition] --> B[resolveMaterialSelection and canonical Registry]
  B --> C[createMaterialSelectionSnapshot]
  C --> D[useSpaceGeneration: POST snapshot and userRequest]
  D --> E[Actual generate-space POST]
  E --> F{Existing Queue flag}
  F -->|off| G[executeLegacyGeneration]
  G --> H[prepareGenerationRequest: ID validation and Legacy preflight]
  H --> I[Existing authentication and quota checks]
  I --> J[executeGenerationPipeline]
  F -->|on| K[Existing enqueue and Worker - unchanged]
  K --> J
  J --> L[resolveSpatialPlan: existing Legacy or Agent path]
  L --> M[buildSpatialPrompt: final Legacy prompt]
  M --> N{Development and Shadow flag exactly 1?}
  N -->|no| P[Original Legacy prompt string]
  N -->|yes| O[Clone inputs and load three V2 profiles]
  O --> Q[Revalidate plan and compile V2 for review]
  Q --> R[Redacted bounded local comparison buffer]
  R --> P
  P --> S[generateQwenImage and imageProviderAdapter]
  S --> T[buildQwenImageEditRequest: base image plus Legacy text]
  T --> U[Existing provider boundary]
```

Validation has two levels in the existing implementation:

- Legacy `planMaterialApplications` and `buildSpatialPrompt` use the looser
  `validateSpatialPlan`: IDs, assignment count, roles, text and visibility.
- Agent adaptation additionally uses `validateSpatialPlanCandidate`, including
  the old Registry application allowlist and restrictions. The stronger validator
  is **not** universally applied by Legacy and does not certify V2 physical uses.
- Shadow independently reuses the stronger validator and V2 evidence checks.
  A Shadow rejection never changes which plan or text Legacy uses.

The final request normally reaches `generateQwenImageCore`, which loads the base
image (or refinement image) and calls the existing pure request builder. There
is one image generation request. Shadow never calls that client or builder to
submit a second generation, and never replaces the `prompt` variable.

## Integration point and default-off behavior

The only new production hook is in `features/exploration/generationPipeline.js`,
after successful final Legacy compilation and before `beforeImageRequest`.
Preflight is untouched, so Shadow runs at most once per executed pipeline.

It requires both server conditions:

```js
process.env.NODE_ENV === 'development' &&
process.env.SPACEEE_MATERIAL_PROMPT_SHADOW === '1'
```

No environment file was edited and no flag was enabled persistently. An absent
flag, `0`, `true`, or any production environment leaves Shadow off. When off,
there is only this guard check: no dynamic Shadow import, extra profile lookup,
clone, compilation, observer call or comparison allocation. Existing Registry
initialization remains as it was before this phase.

When enabled, a dynamically imported observer receives only selected IDs,
the already-built Legacy string, a **cloned** plan, scene text, an optional
`acrylicVariantId`, planner fallback provenance and refinement status. It reads
the corresponding V2 profiles from the existing Registry. Request headers,
cookies, auth/session objects, API keys, full request bodies and provider URLs
are not passed into the observer.

Both hook and observer contain exceptions. There is no error-message/stack
logging; failures have a fixed `SHADOW_COMPILE_FAILED` diagnostic when available.
Observer sync throws and async rejections are also contained. Optional developer
callbacks receive separate copies and are not awaited on the image path.

Development comparisons are retained in an in-process buffer of **eight**
records, readable with `getMaterialPromptShadowComparisons()` from the same server
debugger/module. Reads return clones and are disabled outside the enabled dev
environment. No HTTP debug endpoint, response property, persistent storage,
trace payload, History field or Supabase row was added. Restart or explicit
`clearMaterialPromptShadowComparisons()` discards the buffer.

Before entering that buffer, common accidental credential assignments, bearer
tokens, secret-key formats, URLs/data-image strings and email addresses are
redacted. Full prompts are not written to console or generation trace events.
The feature is for local inspection; arbitrary free-text scene instructions
still require sensible handling as potentially private developer data.

The existing Queue/Worker imports this shared pipeline. Its implementation and
contracts are unchanged; it encounters the same default-off dev-only guard.
This phase's end-to-end artifacts exercise the synchronous POST branch, with
Queue, job persistence and image persistence disabled in the **test process**.
Those existing flags were not changed in configuration files or production.

## Final prompt quality changes

`materialAwarePromptCompiler.js` still returns a non-sendable review result;
compiler version is `material-aware-v2-shadow-2`. No image mode was added.

- Current sample observations remain intact: Jute is dark charcoal/near-black
  coarse crossed weave; Oak is muted warm tan-brown with fine natural grain and
  low-sheen appearance; Felt is warm ivory with fine dense nonwoven fibers.
- Locations and visibility come from the same actual plan used by Legacy. The
  coffee fixture matches all three ID/application/location/visibility mappings.
- Internal `needs_application_review`, `PROFILE_NOT_GENERATION_READY` and
  `CONCEPT ONLY` strings are retained only in structured audit metadata or
  diagnostics. They no longer appear in V2 image text. A single natural-language
  sentence states that visual placements do not certify installation/performance.
- Repeated location text was removed from visibility lines. The `.;` artifact
  in joined composition requirements was also removed. No appearance facts or
  forbidden substitutions were discarded.
- Existing fallback provenance can be passed without generating a new plan.
  A nonempty user brief is not overwritten by a generic fallback space label.
  The actual plan's assignments remain unchanged and require review.
- Acrylic requires one explicit variant. `body.acrylicVariantId`, if provided,
  is passed only to Shadow and validated by the compiler. No finish is selected
  automatically. The current UI does not provide a variant selector; absent
  selection therefore correctly blocks V2 for Acrylic. Legacy remains unchanged.
- Aluminum and tentative Stone identities block V2. This does not remove their
  existing Legacy behavior. White PVC continues to fail the existing new-request
  gate before authentication, quota or image calls; its historical ID survives.
- The compiler is currently for initial generation. Refinement Shadow returns
  `SHADOW_REFINEMENT_NOT_SUPPORTED` instead of emitting an initial-room prompt
  that could redesign the current image. Legacy refinement is unchanged.

## A–E outputs from the actual production entry

Run:

```sh
node scripts/material-shadow-report.mjs
```

The harness executes the **actual exported `POST` in
`app/api/generate-space/route.js`**, using a real `Request` object and the normal
handler/pipeline, not a reconstructed version of the route. Node's built-in
module hooks resolve project aliases and replace four external I/O boundaries:

1. `verifiedGuest`: an offline authenticated guest.
2. quota RPC: a counted offline `claim_space_generation` result.
3. planner model reply: a structured coffee-shop SpatialPlan fixture, then the
   real `planMaterialApplications` and existing validation/fallback code.
4. image provider I/O: the real `buildQwenImageEditRequest`, using bytes read from
   the actual fixed base-room PNG, followed by an offline provider-shaped result.

Auth/quota checks still execute. No fake live credentials are needed. Jobs and
Storage functions are tripwires and cannot write anything in this harness. All
fetch and socket/HTTP network access is blocked during full-suite validation.
The fixture is a **model-plan reply**, not handwritten Legacy/V2 prompt text;
every output prompt is produced inside the actual POST execution. This validates
server data transfer and compilation, not real model planning or image fidelity.

Input is the three selected IDs `jute`, `oak-knotty-e190`, `wool-felt-01`, with
`userRequest` exactly **`coffee shop`**. Selection/snapshot use the real selection
helpers. Actual Shadow-off and Shadow-on POST runs produce identical Legacy
responses and image request payloads.

| Output | Actual artifact |
| --- | --- |
| A — Legacy Final Prompt | [A-legacy-final-prompt.txt](phase2b/A-legacy-final-prompt.txt) |
| B — V2 Final Prompt | [B-v2-final-prompt.txt](phase2b/B-v2-final-prompt.txt) |
| C — Structured application plan | [C-material-application-plan.json](phase2b/C-material-application-plan.json) |
| D — Final payload preview | [D-final-payload-preview.json](phase2b/D-final-payload-preview.json) |
| E — Evidence/readiness report | [E-evidence-readiness-report.json](phase2b/E-evidence-readiness-report.json) |

Artifact D contains the **Legacy** prompt captured at the actual provider
boundary. It is not a V2 payload. The real base-image bytes are checked as PNG
and recorded by byte length/SHA-256, then replaced with an explicit placeholder
in the review file. `sendable: false` belongs to that preview wrapper, not to a
new provider contract. The image parameters remain `n=1`, `1280*960`,
`prompt_extend=false`, `watermark=false`. No profile/audit JSON enters image text.

| Measured property | Result |
| --- | --- |
| Actual entry | `app/api/generate-space/route.js:POST` |
| Response | 200 |
| Auth / quota / mock planner / mock image calls | 1 / 1 / 1 / 1 in each run |
| Real network / paid API calls | 0 / 0 |
| Shadow records off / on | 0 / 1; preflight does not duplicate it |
| Legacy prompt length | 4,086 characters |
| V2 prompt length | 5,187 characters |
| Shadow off/on Legacy response and payload | Identical |
| Internal V2 marker leaks | None |

Three-material mapping:

| ID | Actual assigned visible position | V2 evidence | Physical approval |
| --- | --- | --- | --- |
| `jute` | Framed woven wall insert beside the coffee counter | Near-black coarse crossed weave, matte | Not approved |
| `oak-knotty-e190` | Open floor between counter and seating | Muted warm tan-brown fine grain, low sheen | Not approved |
| `wool-felt-01` | Felt face of foreground seating-back panel | Warm ivory dense fine nonwoven fibers | Not approved |

All three IDs, applications, locations and visibility values agree between
selection, snapshot, production plan and compiled material summaries. V2 keeps
the photographed appearance; Legacy still uses Jute's sparse identity, old
honey-oak wording and Felt's old flexibility language. Legacy is not silently
corrected by this feature.

An additional real-fallback test exposes an existing issue: Legacy's fallback
can still label a `coffee shop` request as `contemporary living space`. Shadow
keeps the coffee brief, preserves the actual fallback assignments, and marks
them for review. Generic fallback positions still need a concrete-surface and
layout review; this phase does not refactor the planner or LangGraph.

## Readiness analysis and minimal proposal

`generationCandidate` is inventory membership. `verification.generationReady`
is currently a broad release/readiness field, false for all 15 profiles, without
separate visual and installation meanings. Current Legacy does **not** read it
as a generation gate. The review compiler returns its own `sendable:false` /
`generationReady:false`, which is not a Registry update or approval bypass.

`materialProfileReadiness.js` adds a derived, read-only **assessment**, without
writing new Registry fields or changing any production gate:

| Dimension | Minimal state proposal | Current assessment |
| --- | --- | --- |
| Visual profile | `needs_visual_review`, `sufficient_for_concept_review`, `variant_required`, `blocked_identity` | Jute/Oak/Felt have sourced color, texture and finish sufficient **for concept review**, not automatic release |
| Physical use | Per exact sample + application: unreviewed/not approved, manufacturer-verified, or restricted | All core coffee-shop placements are `not_approved` |
| Release | Keep existing `generationReady` pending an explicitly reviewed policy | All 15 remain false |

Visual assessment uses the same qualified evidence selector as the compiler.
Acrylic is assessed only for its explicit finish. Bamboo lacks confirmed finish
information, Shoji lacks visual evidence, and Aluminum/Stone have identity blocks.
Assessment does not reclassify those as ready because their names are known.

Physical approval is independently checked against the existing verified
application facts and matching manufacturer sources. A caller-provided status
string cannot approve a use. No installation recommendation, acoustics, fire
rating, structural performance or safety certification follows from a photo.

If separate statuses are persisted in a later phase, retain profile/variant
version, exact application, evidence source and reviewer alongside the decision.
Do not use a single global material boolean to approve every installation.
This is a proposal only: no batch approvals, migrations or Supabase changes
were performed. Production activation requires a separate review.

## Files added/changed

Runtime:

- Modified `features/exploration/generationPipeline.js`: guarded, lazy,
  exception-contained Shadow observer after final Legacy compilation.
- Modified `features/exploration/materialAwarePromptCompiler.js`: clean image
  text, fallback provenance, reusable verified-use evidence check, version bump.
- Added `features/exploration/materialPromptShadow.js`: isolated compilation,
  redaction, optional dev observer and bounded local comparison buffer.
- Added `features/exploration/materialProfileReadiness.js`: assessment only.

Tests and reproducible offline execution:

- Added `features/exploration/materialPromptShadow.test.mjs`: 14 tests.
- Modified `features/exploration/materialAwarePromptCompiler.test.mjs`: audit
  statuses remain structured; image text must exclude internal marker strings.
- Added `scripts/material-shadow-offline-entry.mjs`: actual POST harness.
- Added `scripts/material-shadow-report.mjs`: A–E exporter/assertions.

Documentation/artifacts:

- Added this report and the five `docs/materials/phase2b/` artifacts above.
- Refreshed Phase 2A `coffee-shop.after.txt`, `coffee-shop.compilation.json`
  and `coffee-shop.payload-preview.json` through the existing exporter to reflect
  the cleaned V2 renderer; its Legacy Before file stays unchanged.
- Added a Phase 2B update note to `MATERIAL_AWARE_PROMPT_COMPILER_PHASE2A.md`.

No Registry/profile data, UI, route implementation, LangGraph, Queue/Worker,
Storage/History, Supabase, provider/request builder, dependency or environment
file was edited. Existing uncommitted work was preserved; no commit/reset.

## Validation and remaining review

- Shadow suite: **14/14 passed**.
- Full `npm test`: **285/285 passed**, no skips/failures/cancellations, with real
  fetch/HTTP/socket access disabled and Qwen/DashScope process keys blank.
- `npm run lint`: **passed**.
- `npm run build` with `SPACEEE_BUILD_WORKERS=2`: **passed**, Next.js 16.4.3.
- A–E artifacts reproduce the actual POST output exactly in tests.
- Actual POST failure injection at the Shadow hook leaves Legacy response,
  payload and one mock image call unchanged; exception text is not logged.
- Coverage includes default-off and production gates, preflight isolation,
  mapping, marker exclusion, variant uniqueness, identity blocks, retired White
  PVC, fallback, refinement isolation, redaction, bounded/cloned dev records,
  observer exceptions and unchanged readiness.

Human review remains necessary for the three proposed coffee-shop applications,
photo/SKU and finish matching, unknown material identities, explicit Acrylic
selection/UI contract, fallback surface specificity, and eventual release rules.
Visual fidelity and real planner/provider behavior have not been evaluated.
Shadow is left off and no live generation was started. Work stops for review.
