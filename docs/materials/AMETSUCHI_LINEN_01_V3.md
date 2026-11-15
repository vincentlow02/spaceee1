# Ametsuchi Linen 01 — Final Visual Profile V3

Date: 2026-10-28. Scope: save the user-approved offline visual and tactile definition for `natsusobiku-ametsuchi-01` only.

## Saved data and identity

The complete six-paragraph appearance and compact prompt match the supplied request exactly, including paragraph breaks. The existing V2 schema (`2.0.0`) and V3 extension are reused. No schema, compiler, Registry or production code change was necessary.

Canonical identity remains `natsusobiku-ametsuchi-01`, display name `Ametsuchi Linen`, category `Fabric`, supplier `natsusobiku`, Japanese reference `アメツチ 01 生成`, and existing product/source links. The display name and recognition labels remain unchanged. The material stays distinct from Jute, Wool Felt, Shoji Paper and Japanese Igusa. Existing composition and variant records remain historical claims; no new manufacturing specification or performance verification is asserted.

```json
{
  "schemaVersion": "2.0.0",
  "materialId": "natsusobiku-ametsuchi-01",
  "visualProfileVersion": "V3",
  "profileStatus": "frozen_for_offline_use",
  "finalVisualDefinition": {
    "appearance": "Light warm greige linen textile with a muted, softly balanced mixture of pale gray-beige, natural beige, and subtle warm ivory yarn tones.\n\nThe surface features a fine, tightly woven structure with slender horizontal and vertical threads interlacing to create a delicate, small-scale woven grid.\n\nThe overall weave is orderly and closely packed, while individual yarns show slight natural variations in thickness and coloration. These subtle irregularities give the textile an authentic linen character without pronounced coarse fibers, large knots, or visible open gaps.\n\nThe surface remains broadly flat, with delicate shallow woven relief that can be felt by touch but does not create a rough or heavily raised texture.\n\nThe finish is completely matte and non-reflective, preserving the dry, understated appearance of natural linen fibers.\n\nThe material should be visually recognizable as a fine, natural woven textile rather than a featureless beige fabric, coarse jute, fuzzy felt, or smooth synthetic surface.",
    "confirmedCharacteristics": {
      "primaryColor": "Light warm greige",
      "secondaryTones": "Pale gray-beige, natural beige and subtle warm ivory yarn tones",
      "colorSaturation": "Low and muted",
      "colorTemperature": "Slightly warm; not strongly yellow or cool gray",
      "weaveStructure": "Fine, densely interlaced horizontal and vertical yarns forming a delicate small-scale woven grid",
      "weaveRegularity": "Orderly and compact, without large open gaps, oversized knots or dominant coarse fiber bundles",
      "yarnVariation": "Slight natural differences in individual yarn thickness and coloration",
      "surfaceGeometry": "Broadly flat textile surface with delicate shallow woven relief",
      "touch": "Fine woven texture is perceptible but not coarse or rough; no pronounced coarse yarn ridges",
      "finish": "Completely matte; no silky or satin-like glossy appearance",
      "reflection": "No noticeable reflection",
      "visualIdentity": "Fine natural woven linen textile, distinct from Jute, Wool Felt, Shoji Paper, Japanese Igusa and smooth synthetic fabric"
    },
    "avoid": [
      "Coarse burlap",
      "Thick jute fiber bundles",
      "Large open woven grids",
      "Oversized yarn knots",
      "Highly irregular chunky weaving",
      "Fuzzy wool felt surfaces",
      "Smooth painted beige panels",
      "Featureless fabric textures",
      "Glossy satin or silk appearance",
      "Synthetic plastic-like fabric",
      "Strong yellow coloration",
      "Strong blue-gray coloration",
      "Heavy textile fuzz",
      "Artificial repeated printed weave patterns",
      "Exaggerated raised textile relief",
      "Deep wrinkles that obscure the underlying weave"
    ],
    "applicationGuidance": "Keep Ametsuchi Linen 01 open to different spatial and experimental applications. Preserve its light warm greige color, fine interlaced yarn structure, slight natural yarn variations, delicate shallow relief and completely matte finish across applications. Keep the fine weave recognizable at an appropriate viewing distance. Do not reproduce the sample's square outline, wrapped block, folded corners or backing board as part of the textile itself.",
    "compactPromptBlock": "Light warm greige linen textile with subtle pale gray-beige, natural beige, and warm ivory yarn variations. Fine, densely interlaced horizontal and vertical threads form a delicate, small-scale woven grid. The weave is orderly but shows slight natural differences in yarn thickness and coloration. Broadly flat surface with subtle shallow woven relief, finely tactile but not coarse, completely matte and non-reflective. Preserve the clearly recognizable fine linen weave without coarse jute fibers, fuzzy felt, glossy finishes, or featureless smooth fabric.",
    "provenance": {
      "appearance": {
        "classification": "photo_observation_plus_user_confirmed_visual_characteristics",
        "sourceIds": [
          "sample-photo-1",
          "final-v3-user-confirmation"
        ],
        "note": "The user explicitly confirmed Color B (light gray-beige with a subtle warm undertone), Touch B (perceptible fine woven texture without coarseness), Finish A (fully matte) and Weave B (generally orderly with subtle yarn thickness and color differences). User-confirmed observations take priority over uncertain photographic color judgments. These are qualitative visual and tactile characteristics, not calibrated measurements or physical-performance certification."
      },
      "photoObservations": {
        "classification": "photo_observation_reported_by_user",
        "sourceIds": [
          "sample-photo-1",
          "final-v3-user-confirmation"
        ],
        "observations": [
          "Compact, finely woven textile face",
          "Small-scale horizontal and vertical thread intersections",
          "Subtle light beige and gray-beige yarn variation",
          "Minimal visible fiber fuzz",
          "Broadly flat textile surface",
          "Fabric wrapped around a square sample substrate"
        ],
        "note": "The current request supplies these photo observations, consistent with the retained IMG_1364.jpeg sample presentation. The wrapped square substrate, folds and backing are display construction, not intrinsic linen geometry or evidence of textile thickness. Fine plain-weave appearance is a visual description, not a verified manufacturing weave specification."
      },
      "applicationGuidance": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Do not permanently restrict the material to curtains, upholstery, furniture or walls. Future SpatialPlan or Agent decisions may consider the user's concept, three-material relationships, tactile contrast, unconventional applications, visibility and composition. No new planning behavior or physical installation approval is implemented."
      },
      "avoid": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Rendering exclusions only. Do not infer calibrated RGB/HEX, yarn diameter, exact weave density, tensile strength, fire ratings, acoustic performance or durability from the photograph or wrapped sample block."
      }
    }
  },
  "confirmationSource": {
    "id": "final-v3-user-confirmation",
    "type": "user_correction",
    "date": "2026-10-28",
    "verificationStatus": "user_confirmed_visual_characteristics_only",
    "note": "Ametsuchi Linen 01 Final Visual Profile V3: Color B, Touch B, Finish A and Weave B. Visual appearance and touch only; manufacturer claims, sample/SKU verification and physical application approval are unchanged."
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

- User confirmations: Color B (light gray-beige with a subtle warm undertone), Touch B (perceptible fine weave without coarseness), Finish A (fully matte), Weave B (generally orderly, with slight yarn thickness and color variation).
- Original photo `/materials/reference-samples/IMG_1364.jpeg`, source mapping and SHA-256 `fdde99bdd440f5fa672f619a7e40e5e49d2e2140676d76156142d65fc650e33a` are unchanged. The retained photo was inspected; user-confirmed color and touch take priority over photographic interpretation.
- Photographic observations are separately attributed: compact fine weave, small horizontal/vertical intersections, beige/gray-beige variation, minimal fuzz, broadly flat surface and textile wrapped around a square substrate. The sample block, corners and backing are not intrinsic textile geometry or evidence of thickness.
- V2 visual facts, original reference images, old sources, manufacturer claims, applications and verification fields are unchanged. Only one V3 user-confirmation source and review notes were appended. Vendor links remain unverified for the sample, and manufacturer claims retain `appliesToSample: false`.
- `verification` remains sample/SKU pending, photo appearance uncalibrated, applications needing review and `generationReady: false`. The approved offline V3 state is stored in `profileStatus`; historical evidence is not silently promoted.
- Fine plain-weave appearance is a visual description, not a verified manufacturing weave specification. No calibrated RGB/HEX, yarn diameter, weave density, tensile strength, fire, acoustic, durability or installation claim is introduced. Existing physical-property values remain null.

## Final stored compact image prompt

Light warm greige linen textile with subtle pale gray-beige, natural beige, and warm ivory yarn variations. Fine, densely interlaced horizontal and vertical threads form a delicate, small-scale woven grid. The weave is orderly but shows slight natural differences in yarn thickness and coloration. Broadly flat surface with subtle shallow woven relief, finely tactile but not coarse, completely matte and non-reflective. Preserve the clearly recognizable fine linen weave without coarse jute fibers, fuzzy felt, glossy finishes, or featureless smooth fabric.

## Actual offline Ametsuchi material block

This output comes from the unchanged offline compiler using Ametsuchi + Jute + Wool Felt. The cushions placement is only the existing fallback-plan validation fixture; it is not a permanent application rule. The full three-material review prompt is 5,429 characters.

```text
1. Ametsuchi Linen [natsusobiku-ametsuchi-01]
Placement: cushions; near the foreground.
Visibility: clearly visible; show the assigned face unobstructed, with readable texture and finish.
Final visual guidance (V3): Light warm greige linen textile with subtle pale gray-beige, natural beige, and warm ivory yarn variations. Fine, densely interlaced horizontal and vertical threads form a delicate, small-scale woven grid. The weave is orderly but shows slight natural differences in yarn thickness and coloration. Broadly flat surface with subtle shallow woven relief, finely tactile but not coarse, completely matte and non-reflective. Preserve the clearly recognizable fine linen weave without coarse jute fibers, fuzzy felt, glossy finishes, or featureless smooth fabric.
Application guidance: Keep Ametsuchi Linen 01 open to different spatial and experimental applications. Preserve its light warm greige color, fine interlaced yarn structure, slight natural yarn variations, delicate shallow relief and completely matte finish across applications. Keep the fine weave recognizable at an appropriate viewing distance. Do not reproduce the sample's square outline, wrapped block, folded corners or backing board as part of the textile itself.
Avoid: jute coarse weave; wool felt nonwoven pile; flat synthetic plastic cloth; overly transparent gauze unless actual sample is translucent; chunky coarse burlap; white fluffy nonwoven felt; smooth painted wall; high-gloss synthetic textile.
```

Compilation status: `compiled_for_review`; `sendable: false`; `generationReady: false`. V3 light warm greige, visible fine interlacing, subtle natural yarn variation, shallow tactile relief and matte finish are retained. Historical photo observations remain available in structured evidence metadata rather than replacing the V3 material description.

No internal verification fields, source metadata or physical certification notes are inserted into the Ametsuchi material block. The shared compiler still appends its pre-existing composition-level physical-approval cautions to the full review prompt; those were left unchanged to preserve the current compiler and other material outputs. No production bypass or feature flag change was introduced.

## Validation

- Relevant tests: **80 passed, 0 failed** across `lib/materials/materialProfilesV2.test.mjs`, `lib/materials/materials.test.mjs`, `features/exploration/materialAwarePromptCompiler.test.mjs`, and `features/exploration/promptGeneration.test.mjs`.
- New regressions cover stable identity, distinction from Jute/Felt, warm greige color, fine compact weave, slight yarn variation, matte finish, shallow touch relief, display-geometry exclusions, evidence/source preservation, readiness and Legacy compatibility.
- `npm run lint`: **passed**.
- `npm run build`: **passed**, Next.js 16.4.3 / Turbopack, `SPACEEE_BUILD_WORKERS=2`.
- Exact source-text checks: full appearance and compact prompt match the current user-supplied specification.
- Exact pre-change comparison: all other **14 profiles unchanged**, including Prague V3; every original Ametsuchi V2 field unchanged; original sources and review notes retained as prefixes; canonical Registry records unchanged after excluding attached profiles; the Ametsuchi Legacy Prompt result byte-equivalent.
- Temporary validation snapshots and a network-blocking preload were kept outside the repository. No real image-generation API or paid AI service was called, no images were generated, and no sample photograph was submitted to a provider.
- Unrelated Shadow snapshots were not regenerated. The previously documented Jute/Oak Shadow baseline issues are outside this material-only change; this run uses the four relevant suites listed above.

## Modified files

- `lib/materials/materialProfilesV2.data.json` — only Ametsuchi receives V3 fields, one confirmation source and appended review notes.
- `lib/materials/materialProfilesV2.test.mjs` — V3 persistence, identity and evidence regression.
- `features/exploration/materialAwarePromptCompiler.test.mjs` — offline V3 fidelity, readiness and Legacy regression.
- `docs/materials/AMETSUCHI_LINEN_01_V3.md` — this saved definition, prompt, actual offline output and validation report.

## Compatibility boundaries

The 15-candidate roster, Registry, material IDs, Legacy generation, production feature flags, LangGraph, Agent, SpatialPlan, Queue, Worker, Storage, History and Supabase remain unchanged. Actual maker/SKU and colorway matching, measured textile specifications and physical application suitability still need separate evidence. The existing handoff normalizer does not merge V3 extensions and was not run or modified. Work stops at saving and offline validation of this material.
