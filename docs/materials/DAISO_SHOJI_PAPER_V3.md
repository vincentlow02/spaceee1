# DAISO Shoji Paper — Final Visual Profile V3

Date: 2026-10-28. Scope: persist the approved offline visual definition for `daiso-shoji-paper-01` only.

## Saved data and identity

The full eight-paragraph appearance and compact prompt match the supplied request exactly, including paragraph breaks. The existing V2 schema (`2.0.0`), V3 extension, frozen status and immutable profile loader are reused. No optical simulation or second Registry is introduced.

Canonical ID remains `daiso-shoji-paper-01`, historical display name `Shoji Paper`, category `Paper`, and supplier `DAISO`. User identification supports the DAISO source. Exact maker/SKU, fiber composition, handmade washi classification and technical specifications remain unverified. Existing names and recognition labels are retained for compatibility.

```json
{
  "schemaVersion": "2.0.0",
  "materialId": "daiso-shoji-paper-01",
  "visualProfileVersion": "V3",
  "profileStatus": "frozen_for_offline_use",
  "finalVisualDefinition": {
    "appearance": "Soft warm off-white Japanese shoji paper with a subtle milky-white and gentle ivory appearance.\n\nThe material has a delicate, visually calm surface containing faintly visible, fine, naturally irregular paper fibers. The fiber distribution is subtle and organic, without pronounced fiber clumps, coarse pulp patterns, or a structured textile weave.\n\nThe sheet is translucent and light-diffusing rather than clearly transparent. Natural or artificial light passes through it, producing a soft, evenly distributed illumination.\n\nObjects located behind the sheet appear as blurred silhouettes or muted patches of light and color. Their presence may be perceived, but sharp outlines, fine details, and readable text should not remain clearly visible through the material.\n\nWhen backlit, the paper takes on a gentle luminous quality while retaining its warm off-white identity and delicate paper texture.\n\nThe surface is broadly flat and relatively smooth to the touch, with a slight, fine paper-fiber sensation. Its tactile texture remains subtle rather than coarse, fuzzy, or strongly embossed.\n\nThe finish appears fully matte, with no noticeable glossy highlights or mirror-like reflections.\n\nThe material should be recognizable as fine Japanese shoji paper, not transparent glazing, frosted plastic, woven fabric, or an opaque painted panel.",
    "confirmedCharacteristics": {
      "primaryColor": "Soft warm off-white with gentle ivory warmth and a soft milky-white impression",
      "colorLimits": "Not stark cool white, strongly yellow or brown",
      "translucency": "Noticeable light transmission with diffusion; translucent, not clearly transparent",
      "transmittedLight": "Light passes through and is softly diffused",
      "visibilityThroughMaterial": "Blurred silhouettes or muted color and shadow regions; sharp outlines, readable text and fine details are obscured",
      "touch": "Subtle fine paper-fiber sensation on a generally flat, relatively smooth surface; not strongly rough or heavily embossed",
      "fiberVisibility": "Faintly visible fine paper fibers on close inspection",
      "fiberDistribution": "Slight natural irregularity without pronounced strands, large fiber bundles or regular textile grids",
      "surfaceGeometry": "Broadly flat paper sheet; the white sample-display frame is not intrinsic material geometry"
    },
    "avoid": [
      "Clear transparent glass",
      "Clear acrylic",
      "Smoke-black transparent PVC",
      "Sharp see-through visibility",
      "Readable details behind the sheet",
      "Completely opaque white panels",
      "Glossy plastic sheets",
      "Strong mirror reflections",
      "Frosted acrylic or rigid plastic appearance",
      "Linen fabric weave",
      "Jute fiber bundles",
      "Wool Felt fuzz",
      "Thick coarse handmade paper",
      "Large exaggerated pulp fibers",
      "Heavy embossed texture",
      "Plastic mesh",
      "Perforated paper",
      "Artificial printed grids",
      "Strong decorative patterns",
      "Strong yellow or brown discoloration",
      "Featureless white paint"
    ],
    "culturalReference": {
      "canonical": "Traditional Japanese shoji screens and sliding partitions featuring translucent paper surfaces that diffuse daylight and create soft spatial boundaries.",
      "classification": "cultural_and_design_reference",
      "mandatory": false,
      "note": "Cultural context only; no mandatory wooden lattice, frame, sliding door, traditional Japanese room or architectural style."
    },
    "applicationGuidance": "Keep Shoji Paper open to different spatial, tactile and experimental applications. Preserve its warm off-white color, faint fine paper fibers, gentle tactile surface and soft diffuse translucency; keep objects behind the paper blurred rather than sharply visible. Do not automatically add a display frame, wooden lattice or complete sliding door, or impose a room style.",
    "compactPromptBlock": "Soft warm off-white Japanese shoji paper with a gentle ivory warmth and faint, naturally irregular fine paper fibers. Broadly flat surface with a subtle tactile paper-fiber texture and a matte, non-reflective appearance. Translucent and softly light-diffusing: natural light passes through, creating gentle luminous areas, while objects behind appear only as blurred silhouettes without sharp details. Preserve the delicate paper character and diffuse light transmission rather than clear glass-like transparency, opaque white panels, glossy plastic, or woven fabric.",
    "promptVisualConstraints": [],
    "provenance": {
      "appearance": {
        "classification": "photo_observation_plus_user_confirmed_visual_characteristics",
        "sourceIds": [
          "final-v3-user-confirmation",
          "final-v3-photo-review"
        ],
        "note": "The user explicitly confirmed Color A (warm off-white), Translucency B (noticeable transmission with blurred silhouettes and no clear details), Touch B (subtle paper-fiber texture on a generally flat face) and Fiber visibility B (faint fine naturally irregular fibers). Matte appearance comes from photographic observation and visual review, not a separately user-confirmed gloss test."
      },
      "surfaceFinish": {
        "classification": "photo_observation_reported_by_user",
        "sourceIds": [
          "final-v3-photo-review"
        ],
        "description": "Visually matte with no prominent glossy highlights, shiny coating or mirror-like reflection",
        "userGlossTestConfirmed": false,
        "note": "Keep photo-observed matte appearance separate from the four explicit user confirmations; no dedicated physical gloss test was reported."
      },
      "photoObservations": {
        "classification": "photo_observation_reported_by_user",
        "sourceIds": [
          "final-v3-photo-review"
        ],
        "observations": [
          "Soft warm off-white paper appearance",
          "Light passing through a thin-looking sheet",
          "Blurred shapes and muted colors behind the paper",
          "Broadly flat surface",
          "Subtle low-contrast paper texture",
          "No obvious coarse textile weave",
          "No pronounced glossy reflections",
          "White sample-display frames surrounding the paper"
        ],
        "note": "These observations are supplied in the current user's photo-review summary. No original sample photo is mapped in the existing runtime profile; retained Library images remain compatibility images, not independently verified sample evidence. White frames, incidental gradients, shadows and fingerprints are not intrinsic paper texture or mandatory sheet geometry."
      },
      "lightBehavior": {
        "classification": "user_confirmed_translucency_plus_reported_photo_review",
        "sourceIds": [
          "final-v3-user-confirmation",
          "final-v3-photo-review"
        ],
        "note": "Diffuse transmission and obscured details are user-confirmed. Soft backlit luminosity and matte-looking reflection are qualitative visual-review guidance. Large shadow/color regions may be perceptible, but sharp outlines and readable text must not remain clear. This differs from smoke-black transparent PVC, which darkens recognizable details. No optical transmittance percentage or simulation is introduced."
      },
      "culturalReference": {
        "classification": "cultural_and_design_reference",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Traditional shoji context is separate metadata, not a fixed application, frame, lattice or architectural style."
      },
      "applicationGuidance": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Light-diffusing screens, partitions, layered light installations, illuminated surfaces, paper compositions, experimental objects and temporary interventions remain conceptual candidates. Geometry, placement, coverage and visibility belong to a later Agent or SpatialPlan phase. No physical application, fire, outdoor, wet-area, structural or public-installation approval is granted."
      },
      "avoid": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Rendering exclusions only. No exact RGB/HEX, thickness, fiber composition, optical percentage, density, tensile strength, fire rating or durability is inferred. Handmade washi or a particular fiber species is not verified."
      },
      "promptVisualConstraints": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "The compact prompt already supplies concise exclusions. Reuse the established empty V3 override to avoid appending historical fire-rating commentary or repeating all 21 stored negatives in image text."
      }
    }
  },
  "newSources": [
    {
      "id": "final-v3-user-confirmation",
      "type": "user_correction",
      "date": "2026-10-28",
      "verificationStatus": "user_confirmed_visual_characteristics_only",
      "note": "DAISO Shoji Paper Final Visual Profile V3: Color A, Translucency B, Touch B and Fiber visibility B. No dedicated user gloss test, manufacturer SKU, fiber composition or physical performance is confirmed."
    },
    {
      "id": "final-v3-photo-review",
      "type": "research_handoff",
      "date": "2026-10-28",
      "verificationStatus": "reported_pending_review",
      "note": "Photographic observations supplied in the user's Final V3 request, including matte appearance. Original sample-image paths and hashes are not mapped here; this summary must not promote a legacy Library image into verified sample evidence."
    }
  ],
  "verification": {
    "identityStatus": "user_confirmed_identity_or_form",
    "appearanceStatus": "needs_sample_verification",
    "applicationStatus": "needs_application_review",
    "generationReady": false
  }
}
```

## Evidence and verification

- Explicit user confirmations: Color A (warm off-white), Translucency B (transmitted light with blurred silhouettes and no sharp details), Touch B (subtle paper-fiber texture on a generally flat face), Fiber visibility B (faint fine naturally irregular fibers).
- Matte appearance is attributed to the reported photographic/visual review. It is excluded from `confirmedCharacteristics`, has a separate photo-review source, and records `userGlossTestConfirmed: false`. No dedicated gloss-test confirmation is invented.
- Eight photo observations are preserved as user-supplied review observations, including transmitted light, blurred background colors, subtle texture, lack of pronounced gloss and white display frames. This summary is a `research_handoff` with `reported_pending_review`, not a fabricated `sample_photo` source.
- The existing raw V2 profile has no original sample-image mapping. It remains empty. Runtime Library images retain `legacy_library_image` roles and compatibility-only mapping statuses; no image is silently promoted or replaced, and no sample filename/hash is invented. Original photo mapping is an unresolved provenance issue.
- All V2 unknown appearance/optical fields, source records, manufacturer claims, physical fields, application records and verification states are preserved. Two provenance sources and review notes were appended.
- `verification` remains user-confirmed identity, `needs_sample_verification`, `needs_application_review`, and `generationReady: false`. V3 visual approval is represented by `profileStatus`; it does not rewrite historical evidence or physical approval.
- No calibrated color, transmittance percentage, thickness, fiber composition/density, tensile strength, fire, durability or installation performance is inferred. All unknown physical-property values remain null.

## Light behavior and cultural context

Diffuse transmission is stored in the final appearance and confirmed characteristics: light passes through while object outlines, fine details and readable text become obscured. Backlit paper can look gently luminous while retaining warm off-white color and fine fibers. This differs from the unregistered Black Transparent PVC draft, whose tint darkens otherwise recognizable details. No PVC record was added.

The traditional Japanese shoji reference is stored separately as `culturalReference`, with `mandatory: false`. Neither its canonical sentence nor cultural classification is injected as a required layout. The application guidance explicitly avoids forcing frames, wooden lattices, sliding doors or architectural styles. Future conceptual applications remain independent of installation certification and Agent behavior.

## Final stored compact image prompt

Soft warm off-white Japanese shoji paper with a gentle ivory warmth and faint, naturally irregular fine paper fibers. Broadly flat surface with a subtle tactile paper-fiber texture and a matte, non-reflective appearance. Translucent and softly light-diffusing: natural light passes through, creating gentle luminous areas, while objects behind appear only as blurred silhouettes without sharp details. Preserve the delicate paper character and diffuse light transmission rather than clear glass-like transparency, opaque white panels, glossy plastic, or woven fabric.

## Actual offline Shoji material block

This output uses Shoji + Rubber + Ametsuchi and the existing validated fallback plan as a test fixture. The light-filtering panel placement is not a permanent application rule. The full review image prompt is 5,327 characters.

```text
1. Shoji Paper [daiso-shoji-paper-01]
Identity/form: DAISO shoji paper.
Placement: light-filtering panel; in a clearly visible side zone.
Visibility: clearly visible; show the assigned face unobstructed, with readable texture and finish.
Final visual guidance (V3): Soft warm off-white Japanese shoji paper with a gentle ivory warmth and faint, naturally irregular fine paper fibers. Broadly flat surface with a subtle tactile paper-fiber texture and a matte, non-reflective appearance. Translucent and softly light-diffusing: natural light passes through, creating gentle luminous areas, while objects behind appear only as blurred silhouettes without sharp details. Preserve the delicate paper character and diffuse light transmission rather than clear glass-like transparency, opaque white panels, glossy plastic, or woven fabric.
Application guidance: Keep Shoji Paper open to different spatial, tactile and experimental applications. Preserve its warm off-white color, faint fine paper fibers, gentle tactile surface and soft diffuse translucency; keep objects behind the paper blurred rather than sharply visible. Do not automatically add a display frame, wooden lattice or complete sliding door, or impose a room style.
```

Compilation: `compiled_for_review`; `sendable: false`; `generationReady: false`. The complete image prompt was checked to contain no internal status/provenance fields, appearance-unverified review text or physical-certification disclaimers.

## Minimal offline compatibility changes

- Shoji reuses the existing `finalVisualDefinition.promptVisualConstraints: []` mechanism from Rubber. Its compact prompt supplies concise exclusions; old fire-rating commentary and all 21 stored negatives are not appended again. Historical V2 constraints remain intact.
- Optional `reviewMetadataOnly: true` keeps shared physical-approval cautions in structured `reviewNotes`, and missing visual evidence remains represented by existing diagnostics. The contradictory appearance-unverified sentence is omitted from image text in this review-output mode. This changes text placement only: evidence qualification, plan validation, identity restrictions, readiness and `sendable: false` remain enforced.
- The new option defaults to `false`, preserving the existing caller/result format and all non-Shoji default compiler fixtures exactly. No production caller or feature flag is changed. Non-boolean options and live mode are rejected.

```json
{
  "reviewMetadataOnly": true,
  "status": "compiled_for_review",
  "sendable": false,
  "generationReady": false,
  "reviewNotes": [
    "Do not produce a sample board, collage or split screen. Do not invent dimensions, coatings, optical metrics, structural, fire or acoustic performance.",
    "Material placements are visualization concepts; installation suitability and physical performance are not certified. Photo colors and gloss are qualitative, not calibrated measurements."
  ],
  "shojiDiagnostics": [
    {
      "code": "PROFILE_NOT_GENERATION_READY",
      "materialId": "daiso-shoji-paper-01",
      "details": null
    },
    {
      "code": "VISUAL_EVIDENCE_MISSING",
      "materialId": "daiso-shoji-paper-01",
      "details": null
    },
    {
      "code": "NEEDS_APPLICATION_REVIEW",
      "materialId": "daiso-shoji-paper-01",
      "details": "light-filtering panel"
    }
  ]
}
```

The older V2-only readiness assessor still reports missing visual evidence because no original photo is mapped and its selector does not consume the V3 confirmation layer. That diagnostic is retained; it does not block the established offline compiler. No readiness bypass or approval upgrade was added.

## Validation

- Relevant suites: **83 passed, 0 failed**, covering material profiles, Registry, Material-aware Prompt Compiler and Legacy Prompt.
- New/updated regressions cover warm off-white, fine fibers, diffuse translucency, blurred silhouettes, matte attribution without a dedicated user gloss test, optional cultural metadata, original-reference preservation, clean full image text, output-option validation and unchanged Legacy behavior.
- `npm run lint`: **passed**.
- `npm run build`: **passed**, Next.js 16.4.3 / Turbopack, `SPACEEE_BUILD_WORKERS=2`.
- Exact pre-change comparison: all other **14 profiles unchanged**; every original Shoji V2 field unchanged; old source/review-note arrays remain prefixes; canonical Registry records unchanged after excluding attached profiles; Shoji Legacy Prompt result byte-equivalent.
- All **14 non-Shoji default compiler fixtures** reproduce their complete pre-change structured results exactly. Existing coffee-shop checked-in review artifacts also remain reproducible.
- Validation used temporary baseline files and a network-blocking preload outside the repository. No real network or paid AI request was made, no images were generated, and no material photographs were submitted to an API.
- Unrelated Shadow snapshots were not regenerated. Previously documented Jute/Oak Shadow baseline issues remain outside this single-material task.

## Modified files

- `lib/materials/materialProfilesV2.data.json` — only Shoji gains V3 fields, two evidence sources and appended review notes.
- `lib/materials/materialProfilesV2.test.mjs` — Shoji identity, optics, texture, culture and evidence regressions.
- `features/exploration/materialAwarePromptCompiler.js` — optional metadata-only placement of review notes in dry-run output.
- `features/exploration/materialAwarePromptCompiler.test.mjs` — updated Shoji V3 verification, clean image text, evidence/readiness preservation and compatibility.
- `docs/materials/DAISO_SHOJI_PAPER_V3.md` — this saved structure, prompt, output and validation report.

## Compatibility boundary

The 15-candidate roster, Registry, IDs, Legacy generation, production feature flags, LangGraph, Agent, SpatialPlan, Queue, Worker, Storage, History and Supabase remain unchanged. Original sample-photo mapping, exact SKU, composition, measurements and installation suitability remain unresolved. The existing normalizer does not merge V3 extensions and was not run or changed. Work stops after Shoji saving and validation.
