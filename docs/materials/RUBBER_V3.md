# Rubber — Final Visual Profile V3

Date: 2026-10-28. Scope: save the user-approved offline visual and tactile definition for `natural-rubber-01` only.

## Saved data and identity

The complete seven-paragraph appearance and compact prompt match the supplied request exactly, including paragraph breaks. The existing schema (`2.0.0`), `visualProfileVersion: V3`, frozen status and immutable runtime profile loader are reused.

Canonical identity remains `natural-rubber-01`, historical display name `Natural Rubber`, category `Rubber`, supplier `ゴムシート.com / エーフロンティア`, and source `https://gom-sheet.com/sample/`. The historical name, ID and legacy material fields are compatibility records, not new verification of natural-rubber percentage or chemical formulation. The saved V3 appearance describes Rubber without assuming those properties.

```json
{
  "schemaVersion": "2.0.0",
  "materialId": "natural-rubber-01",
  "visualProfileVersion": "V3",
  "profileStatus": "frozen_for_offline_use",
  "finalVisualDefinition": {
    "appearance": "A deep charcoal-black rubber surface with a subtle neutral gray undertone, maintaining an overall dark and subdued appearance.\n\nThe face features a dense, regular pattern of tiny square and slightly rectangular recessed impressions, closely arranged in precise horizontal and vertical rows to form a fine orthogonal micro-grid.\n\nThese impressions are shallow and pressed into the solid rubber surface. They do not penetrate through the material and must not appear as open holes, perforations, or a woven mesh.\n\nSmall raised edges around the recessed details create delicate variations in light and shadow. The micro-grid remains clearly recognizable at close viewing distances while the overall sheet appears broadly flat and orderly.\n\nThe texture creates fine tactile relief that can be felt by touch, without pronounced roughness, deep cavities, or large protruding studs.\n\nThe finish is completely matte and visually non-reflective. Under directional lighting, the texture is revealed primarily through subtle shadows and small tonal variations rather than glossy highlights.\n\nThe overall material should read as solid, finely embossed rubber with a restrained industrial character, distinctly different from natural woven textiles or smooth plastic surfaces.",
    "confirmedCharacteristics": {
      "primaryColor": "Deep charcoal black; very dark and almost black",
      "undertone": "Slight neutral gray cast; not warm brown-black or necessarily pure jet black",
      "surfacePattern": "Dense, fine orthogonal micro-grid of tiny square and slightly rectangular recessed impressions",
      "patternDirection": "Regular horizontal and vertical rows with uniform micro-grid distribution",
      "impressionDepth": "Shallow details pressed into a solid rubber surface",
      "throughHoles": false,
      "surfaceGeometry": "Broadly flat and orderly sheet with small edges around shallow recessed details; no large raised studs or deep cavities",
      "touch": "Dense fine grid relief is perceptible by touch while the material remains generally flat and not aggressively rough",
      "finish": "Completely matte and visually non-reflective",
      "lightResponse": "Subtle micro-shadows and small tonal variations reveal the pattern without noticeable specular reflection or glossy sheen",
      "textileDistinction": "Pressed recesses in solid rubber, not over-under interlacing, natural-fiber yarns, woven mesh or Jute",
      "compositionLimit": "Exact rubber formulation and natural-rubber percentage remain unverified"
    },
    "avoid": [
      "Through-holes",
      "Perforated rubber",
      "Open mesh",
      "Woven Jute",
      "Interlaced natural-fiber yarns",
      "Linen weave",
      "Fabric-like texture",
      "Large honeycomb cavities",
      "Oversized geometric perforations",
      "Raised rubber studs",
      "Large embossed bumps",
      "Leather grain",
      "Smooth featureless black plastic",
      "Glossy vinyl",
      "Glossy PVC",
      "Wet-looking black surfaces",
      "Metallic sparkle",
      "Strong mirror-like reflections",
      "Deep rough cavities",
      "Thick rope-like surface details",
      "Artificial high-contrast printed grid patterns"
    ],
    "applicationGuidance": "Keep Rubber open to different spatial and experimental applications while preserving its charcoal-black color, recessed orthogonal micro-grid, shallow tactile relief and completely matte surface. Keep the tiny pressed impressions recognizable at an appropriate viewing scale. Do not copy the sample's backing, edge support or display structure into the applied rubber face, or recolor the material to match its surroundings.",
    "compactPromptBlock": "Deep charcoal-black rubber with a slight neutral gray cast and a dense field of tiny shallow recessed square impressions arranged in a fine regular orthogonal micro-grid. The impressions are pressed into the solid surface without passing through it. Subtle tactile micro-relief remains visible while the overall sheet is broadly flat and orderly. Completely matte and non-reflective, with texture revealed by soft micro-shadows rather than glossy highlights. Preserve the appearance of solid embossed rubber, not woven fabric, perforated mesh, raised studs, or glossy plastic.",
    "promptVisualConstraints": [],
    "provenance": {
      "appearance": {
        "classification": "photo_observation_plus_user_confirmed_visual_characteristics",
        "sourceIds": [
          "sample-photo-1",
          "final-v3-user-confirmation"
        ],
        "note": "The user explicitly confirmed Color B (deep charcoal black with slight gray), Pattern B (tiny pressed impressions that do not penetrate the rubber), Touch B (perceptible dense grid relief on a generally flat face) and Finish A (fully matte without noticeable reflection). The confirmed non-through recesses supersede historical V2 photo interpretations of perforations or apertures. This does not verify composition, indentation dimensions or physical performance."
      },
      "photoObservations": {
        "classification": "photo_observation_reported_by_user",
        "sourceIds": [
          "sample-photo-1",
          "final-v3-user-confirmation"
        ],
        "observations": [
          "Dark charcoal-black surface",
          "Dense repeated fine grid of micro-scale recess-like details",
          "Small regularly spaced square-like impressions",
          "Fine surface relief",
          "Broadly planar sample face",
          "Low apparent reflectivity",
          "Pale backing or supporting layer near the sample edges"
        ],
        "note": "These qualitative photo observations are reported in the current request and associated with retained IMG_2070.jpeg. Fine grid distribution and sample-edge appearance are photographic observations; non-through structure and tactile relief are user-confirmed. The photograph alone does not establish penetration, exact depth, thickness, composition or whether the pale edge support is part of the supplied rubber material. Dust, scratches and edge damage are incidental."
      },
      "applicationGuidance": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Future conceptual possibilities include furniture components, partitions, architectural inserts, tactile interaction surfaces, wall or panel accents, floor-related concepts and installations. Placement, geometry, coverage and visibility belong to a later SpatialPlan or Agent phase. No application is permanently required, no new Agent behavior is implemented, and no installation, safety or performance approval is granted."
      },
      "avoid": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Rendering exclusions only; no calibrated RGB/HEX, indentation measurements, manufacturing tolerances, hardness, elasticity, durability, chemical resistance, slip resistance or fire performance is inferred."
      },
      "promptVisualConstraints": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "An intentional empty V3 prompt-constraint override keeps the approved compact prompt self-contained and avoids repeating all 21 exclusions. Historical V2 negatives, including unperforated black plastic and certification wording, remain archived but must not contradict the confirmed non-through V3 surface in offline image text."
      }
    }
  },
  "confirmationSource": {
    "id": "final-v3-user-confirmation",
    "type": "user_correction",
    "date": "2026-10-28",
    "verificationStatus": "user_confirmed_visual_characteristics_only",
    "note": "Rubber Final Visual Profile V3: Color B, Pattern B, Touch B and Finish A. The user confirms recessed non-through surface impressions. Chemical composition, natural-rubber percentage, measured properties and physical application approval remain unverified."
  },
  "verification": {
    "identityStatus": "registry_identity_retained_sample_sku_pending",
    "appearanceStatus": "photo_observed_uncalibrated",
    "applicationStatus": "needs_application_review",
    "generationReady": false
  }
}
```

## Evidence and verification

- User-confirmed: Color B (deep charcoal black with slight neutral gray), Pattern B (tiny pressed non-through recesses), Touch B (fine tactile grid on a generally flat face), Finish A (fully matte without noticeable reflection). These confirmations take priority over the old V2 perforation interpretation.
- Photo-observed/reported: fine grid distribution and scale, square-like details, low apparent reflection, planar face and pale edge support. The retained original photo was inspected. Photographs alone do not establish whether recesses pass through or provide measured texture depth.
- Original photo `/materials/reference-samples/IMG_2070.jpeg`, mapping and SHA-256 `3efbc1b5515cfa63214d11f1731bc4f68bc4459d446579ef4b6fd0695635cf54` are unchanged. The pale backing/support is excluded from the black rubber face; it does not establish material thickness.
- All V2 visual facts, constraints, original source records, image mappings, physical fields, application records and verification states remain unchanged. One user-confirmation source and review notes were appended. V2 perforation wording remains historical evidence in structured metadata and is superseded by the confirmed V3 in offline material text.
- `verification` remains sample/SKU pending, photo appearance uncalibrated, applications needing review and `generationReady: false`. All unknown physical-property values remain null; manufacturer claims remain empty.
- Exact formulation, natural-rubber percentage, hardness, elasticity, durability, chemical resistance, slip resistance, fire performance and installation suitability are not verified. No calibrated RGB/HEX, indentation dimensions, thickness or manufacturing tolerance is invented.

## Minimal offline compatibility extension

The old Rubber constraints include ambiguous perforation wording, `unperforated black plastic`, and a slip-certification statement. Copying that list into V3 image text would undermine the user-confirmed solid non-through surface.

The optional `finalVisualDefinition.promptVisualConstraints` field reuses the existing constraint-list representation. Only an explicitly V3, `frozen_for_offline_use` profile may override historical negatives in the offline compiler. An intentional empty array means the compact prompt already contains the concise exclusions; it avoids repeating all 21 saved negative terms and suppresses conflicting historical wording. Other profiles omit this field and retain their existing constraint behavior. The historical list is neither overwritten nor deleted.

No new Registry, production routing, readiness bypass or evidence type was introduced. The original evidence/source validation for nonempty constraint facts remains in place.

## Final stored compact image prompt

Deep charcoal-black rubber with a slight neutral gray cast and a dense field of tiny shallow recessed square impressions arranged in a fine regular orthogonal micro-grid. The impressions are pressed into the solid surface without passing through it. Subtle tactile micro-relief remains visible while the overall sheet is broadly flat and orderly. Completely matte and non-reflective, with texture revealed by soft micro-shadows rather than glossy highlights. Preserve the appearance of solid embossed rubber, not woven fabric, perforated mesh, raised studs, or glossy plastic.

## Actual offline Rubber material block

This is the offline output for Rubber + Jute + Wool Felt. The furniture placement is the existing fallback-plan validation fixture, not a permanent application restriction. The full three-material review prompt is 5,179 characters.

```text
1. Natural Rubber [natural-rubber-01]
Placement: functional furniture detail; in a clearly visible side zone.
Visibility: clearly visible; show the assigned face unobstructed, with readable texture and finish.
Final visual guidance (V3): Deep charcoal-black rubber with a slight neutral gray cast and a dense field of tiny shallow recessed square impressions arranged in a fine regular orthogonal micro-grid. The impressions are pressed into the solid surface without passing through it. Subtle tactile micro-relief remains visible while the overall sheet is broadly flat and orderly. Completely matte and non-reflective, with texture revealed by soft micro-shadows rather than glossy highlights. Preserve the appearance of solid embossed rubber, not woven fabric, perforated mesh, raised studs, or glossy plastic.
Application guidance: Keep Rubber open to different spatial and experimental applications while preserving its charcoal-black color, recessed orthogonal micro-grid, shallow tactile relief and completely matte surface. Keep the tiny pressed impressions recognizable at an appropriate viewing scale. Do not copy the sample's backing, edge support or display structure into the applied rubber face, or recolor the material to match its surroundings.
```

Compilation status: `compiled_for_review`; `sendable: false`; `generationReady: false`. The Rubber block uses charcoal-black, shallow recessed non-through impressions and matte micro-shadow detail. It does not reuse old perforation claims, Jute fiber descriptions, certification notes, source metadata or readiness flags. The backing is mentioned only as an explicit exclusion, never a required face feature.

Jute remains pure black woven natural textile with interlaced fiber bundles and its existing exclusions. Its complete stored V3 definition is unchanged. Rubber remains a solid surface with pressed recesses; the two descriptions are not substituted.

The shared compiler still retains its pre-existing composition-level physical-approval cautions in the full multi-material review prompt. Those global sentences were not rewritten in this single-material change; the Rubber material block itself contains no physical-certification notes. Structured source/evidence, application status and readiness remain available in review metadata.

## Validation

- Relevant suites: **82 passed, 0 failed** across material profiles, Registry, Material-aware Prompt Compiler and Legacy Prompt tests.
- New regressions cover charcoal/gray color, shallow orthogonal recessed grid, explicit non-through confirmation, flat tactile relief, matte finish, backing exclusion, preservation of historical evidence, unresolved composition, Jute distinction and Legacy compatibility.
- `npm run lint`: **passed**.
- `npm run build`: **passed**, Next.js 16.4.3 / Turbopack with `SPACEEE_BUILD_WORKERS=2`.
- Exact source-text checks passed for the complete appearance and compact prompt.
- Exact pre-change comparison: other **14 profiles unchanged**, including Jute, Prague and Ametsuchi V3; every original Rubber V2 field unchanged; old source and review-note arrays preserved as prefixes; canonical Registry records unchanged after excluding attached profiles; Rubber Legacy Prompt result byte-equivalent.
- All **14 non-Rubber compiler fixtures** reproduce their entire pre-change structured output exactly, including prompts, diagnostics and readiness. Existing coffee-shop checked-in review outputs also remain reproducible by the compiler suite.
- Temporary baseline snapshots and a network-blocking preload were kept outside the repository. No real network or paid AI service was called, no images were generated, and no sample photograph was submitted to a provider.
- Unrelated Shadow snapshots were not regenerated. Previously documented Jute/Oak Shadow baseline issues remain outside this material-only change.

## Modified files

- `lib/materials/materialProfilesV2.data.json` — only Rubber receives V3 fields, one confirmation source and appended review notes.
- `lib/materials/materialProfilesV2.test.mjs` — persistence, evidence, non-through structure and approval regression.
- `features/exploration/materialAwarePromptCompiler.js` — optional approved V3 prompt-constraint override in the offline compiler.
- `features/exploration/materialAwarePromptCompiler.test.mjs` — recessed Rubber/Jute distinction, historical-constraint precedence, readiness and Legacy regression.
- `docs/materials/RUBBER_V3.md` — this saved structure, prompt, actual offline output and validation report.

## Compatibility boundaries

The 15-candidate roster, Registry IDs, supplier records, Legacy generation, production feature flags, LangGraph, Agent, SpatialPlan, Queue, Worker, Storage, History and Supabase remain unchanged. No production image request implementation was changed and V3 remains offline-only. The existing handoff normalizer does not merge V3 extensions and was not run or modified. Work stops after saving and validation of Rubber.
