# Prague RF-400 — Final Visual Profile V3

Date: 2026-10-28. Scope: persist the user-approved offline visual definition for `tilepark-prague-rf400` only.

## Saved data and identity

The complete appearance and compact prompt below match the supplied request exactly, including paragraph breaks. The existing V2 schema (`2.0.0`) and V3 extension are reused. No schema or compiler code change was necessary.

Canonical identity remains `tilepark-prague-rf400`, display name `Prague Tile`, category `Tile`, supplier `TILE PARK`, product code `RF-400`. The display name and recognition labels were retained for compatibility. This is distinct from Suiren and Acrylic. The existing material-family label and manufacturer claims are retained without newly verifying porcelain classification or specifications.

```json
{
  "schemaVersion": "2.0.0",
  "materialId": "tilepark-prague-rf400",
  "visualProfileVersion": "V3",
  "profileStatus": "frozen_for_offline_use",
  "finalVisualDefinition": {
    "appearance": "Deep muted ocean-blue glazed ceramic tile with a predominantly blue appearance and minimal visible green undertones.\n\nThe glazed surface displays subtle, naturally irregular, cloud-like tonal variations. Gentle transitions between deeper ocean blue, slightly lighter muted blue, and soft blue-gray areas create a sense of natural depth within the glaze itself.\n\nThese tonal variations are intrinsic to the glaze and remain visible independently of environmental reflections. They should not appear as printed patterns, decorative graphics, heavy stains, or exaggerated flowing glaze streaks.\n\nThe surface is exceptionally smooth to the touch, comparable to smooth glazed ceramic or glass, without granular roughness, raised relief, or pronounced physical texture.\n\nThe continuous glazed finish has a distinct glossy sheen. Reflections of light and nearby objects are clearly present but remain soft and slightly distorted rather than perfectly sharp or mirror-like.\n\nThe surface should preserve a rich, predominantly blue ceramic appearance with restrained natural glaze variation, a very smooth finish, and realistic glossy light behavior.\n\nThe overall material must remain visually identifiable as deep blue glazed ceramic tile rather than a synthetic plastic, metal, painted panel, or glass sheet.",
    "confirmedCharacteristics": {
      "primaryColor": "Deep muted blue / deep ocean blue; predominantly blue",
      "greenUndertone": "Minimal; not strongly teal or green",
      "glazeVariation": "Soft, naturally irregular cloud-like transitions between deeper ocean blue, slightly lighter muted blue and occasional soft blue-gray areas",
      "variationOrigin": "Intrinsic to the glaze; remains visible when the tile is rotated and independently of environmental reflections",
      "variationContrast": "Gentle tonal transitions without strong contrasting patches or exaggerated decorative patterns",
      "surfaceGloss": "Distinct glossy continuous glaze; not matte",
      "reflections": "Clearly present, soft and slightly distorted; not perfectly sharp or mirror-like",
      "touch": "Exceptionally smooth, comparable to smooth glazed ceramic or glass; no perceptible sandy granules or noticeable roughness",
      "surfaceGeometry": "Broadly flat ceramic tile face with continuous glaze and no significant raised relief or strongly embossed pattern",
      "materialIdentity": "Deep blue glazed ceramic tile, distinct from Suiren Tile, Acrylic Sheet, metal, transparent glass and painted plastic"
    },
    "avoid": [
      "Teal-green dominant coloration",
      "Bright turquoise",
      "Bright cyan",
      "Pure royal-blue paint",
      "Uniform flat blue color without natural glaze variation",
      "Matte ceramic surface",
      "Rough stone texture",
      "Cement-like sandy granules",
      "Pronounced physical relief",
      "Strongly embossed patterns",
      "Metallic blue appearance",
      "Chrome-like reflections",
      "Perfect mirror reflections",
      "Plastic sheet appearance",
      "Transparent glass appearance",
      "High-contrast decorative graphics",
      "Heavy flowing glaze streaks",
      "Large artificial color patches",
      "Repetitive printed patterns"
    ],
    "applicationGuidance": "Keep Prague RF-400 open to material-first spatial exploration across different surfaces, room types and experimental applications. Preserve its predominantly deep blue color, intrinsic cloud-like glaze variation, glossy soft reflections and exceptionally smooth surface across applications. Do not automatically reproduce the sample's cut edges or grooved backside on a finished interior surface.",
    "compactPromptBlock": "Deep muted ocean-blue glazed ceramic tile, predominantly blue with minimal green undertones. Soft, naturally irregular cloud-like variations within the glaze shift between deep ocean blue, slightly lighter muted blue, and subtle blue-gray tones. Exceptionally smooth ceramic surface with a distinct glossy finish, soft slightly distorted environmental reflections, and no noticeable physical relief. Preserve the rich blue ceramic appearance and gentle intrinsic glaze variation.\n\nAvoid green-dominant teal, flat blue paint, matte surfaces, rough mineral texture, metallic reflections, plastic appearance, and perfect mirror glare.",
    "provenance": {
      "appearance": {
        "classification": "photo_observation_plus_user_confirmed_visual_characteristics",
        "sourceIds": [
          "sample-photo-1",
          "final-v3-user-confirmation"
        ],
        "note": "The user explicitly confirmed Color B (predominantly blue with very little green), Variation B (intrinsic cloud-like blue variation remains visible when rotated), Gloss B (obvious soft, slightly distorted reflections) and Touch A (very smooth like glass or glazed ceramic). These final confirmations take priority over the retained V2 teal-blue photographic interpretation; they do not establish calibrated color, glaze chemistry or physical performance."
      },
      "photoObservations": {
        "classification": "photo_observation_reported_by_user",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "observations": [
          "Deep blue glazed face",
          "Subtle tonal variation",
          "Environmental reflections",
          "Light-colored ceramic-looking body at the cut/sample edge",
          "Grooved reverse surface"
        ],
        "note": "The current request reports these photographic observations. The retained IMG_1996.jpeg shows the glazed face; edge/body and reverse observations are not treated as independently verified product specifications or a new reverse-photo mapping. A cut sample does not establish the complete manufactured product format."
      },
      "applicationGuidance": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Walls, counters, furniture, partitions, decorative elements, installations and unconventional applications remain conceptual candidates. No room type or surface is mandatory. Application geometry, placement, scale, visibility and composition belong to SpatialPlan or a later Agent phase; no new planning behavior is implemented. No installation, structural, friction, durability or fire approval is granted."
      },
      "avoid": {
        "classification": "design_guidance",
        "sourceIds": [
          "final-v3-user-confirmation"
        ],
        "note": "Rendering exclusions only. Dust, scratches, fingerprints, photographic highlights and accidental reflections must not become permanent texture requirements."
      }
    }
  },
  "confirmationSource": {
    "id": "final-v3-user-confirmation",
    "type": "user_correction",
    "date": "2026-10-28",
    "verificationStatus": "user_confirmed_visual_characteristics_only",
    "note": "Prague RF-400 Final Visual Profile V3: Color B, Variation B, Gloss B and Touch A. Visual appearance and touch only; manufacturer specifications and physical application approval are unchanged."
  },
  "verification": {
    "identityStatus": "registry_identity_retained_sample_sku_pending",
    "appearanceStatus": "photo_observed_uncalibrated",
    "applicationStatus": "needs_application_review",
    "generationReady": false
  }
}
```

## Evidence and readiness

- User confirmations: Color B (deep predominantly blue, minimal green), Variation B (intrinsic cloud-like glaze variation persists when rotated), Gloss B (distinct gloss with soft distorted reflections), Touch A (exceptionally smooth).
- Original photo `/materials/reference-samples/IMG_1996.jpeg` and SHA-256 `985e59d4784cb3f17cc72b2f69a8f4ab38a92059dfb178c9df1bf5e824784711` are unchanged. Its glazed face was inspected; its original mapping and uncalibrated evidence status remain unchanged.
- Pale cut/body and grooved reverse observations are attributed to the user-provided photo summary. The retained front photo is not presented as independent verification of the reverse, full product format or physical composition.
- Historical V2 teal-blue observations remain in `visual`; final user-confirmed V3 blue appearance takes priority in the offline material block. Vendor claims remain pending source/sample matching with `appliesToSample: false`.
- `verification` is unchanged: sample/SKU confirmation pending, photo observations uncalibrated, applications need review, `generationReady: false`. V3 visual approval is represented by `profileStatus` and the confirmation source, without upgrading historical evidence statuses.
- No calibrated RGB/HEX, glaze chemistry, friction, durability, resistance, fire, structural or installation claims were introduced. All existing unknown physical-property values remain null.

## Final stored compact image prompt

Deep muted ocean-blue glazed ceramic tile, predominantly blue with minimal green undertones. Soft, naturally irregular cloud-like variations within the glaze shift between deep ocean blue, slightly lighter muted blue, and subtle blue-gray tones. Exceptionally smooth ceramic surface with a distinct glossy finish, soft slightly distorted environmental reflections, and no noticeable physical relief. Preserve the rich blue ceramic appearance and gentle intrinsic glaze variation.

Avoid green-dominant teal, flat blue paint, matte surfaces, rough mineral texture, metallic reflections, plastic appearance, and perfect mirror glare.

## Actual offline Prague material block

This is the unchanged offline compiler output using Prague + Jute + Wool Felt. Placement below is a validation fixture from the existing fallback plan, not a permanent material application rule. The three-material review prompt is 5,421 characters.

```text
1. Prague Tile [tilepark-prague-rf400]
Placement: interior accent wall; near the foreground.
Visibility: clearly visible; show the assigned face unobstructed, with readable texture and finish.
Final visual guidance (V3): Deep muted ocean-blue glazed ceramic tile, predominantly blue with minimal green undertones. Soft, naturally irregular cloud-like variations within the glaze shift between deep ocean blue, slightly lighter muted blue, and subtle blue-gray tones. Exceptionally smooth ceramic surface with a distinct glossy finish, soft slightly distorted environmental reflections, and no noticeable physical relief. Preserve the rich blue ceramic appearance and gentle intrinsic glaze variation.

Avoid green-dominant teal, flat blue paint, matte surfaces, rough mineral texture, metallic reflections, plastic appearance, and perfect mirror glare.
Application guidance: Keep Prague RF-400 open to material-first spatial exploration across different surfaces, room types and experimental applications. Preserve its predominantly deep blue color, intrinsic cloud-like glaze variation, glossy soft reflections and exceptionally smooth surface across applications. Do not automatically reproduce the sample's cut edges or grooved backside on a finished interior surface.
Avoid: matte fabric; solid teal paint with no tile joints; relief variant RF-400-97 as substitute for flat RF-400; perfectly uniform glaze; matte teal paint; clear glass; smooth blue plastic; glittery stone.
```

Compilation status: `compiled_for_review`; `sendable: false`; `generationReady: false`. Evidence excerpts, provenance and `needs_application_review` remain in structured review metadata. No new evidence fields, status flags or certification warnings were inserted into the Prague image-prompt block. The shared compiler's existing composition-level physical-approval cautions remain unchanged; removing those globally is outside this material-only task.

## Validation

- Relevant suites: **78 passed, 0 failed** — material profile, Registry, Material-aware Prompt Compiler and Legacy Prompt tests.
- New regressions cover stable identity, distinct Suiren identity, exact V3 properties, intrinsic glaze variation, minimal green, glossy soft reflections, smooth touch, original photo evidence, readiness and Legacy compatibility.
- Additional Shadow suite: **12 passed, 2 failed**. Both failures also reproduce when loading the exact pre-change profile data through a temporary read-only module hook. They are existing Jute/Oak V2 expectations and Phase 2B snapshots that predate their V3 definitions; neither failure involves Prague. No unrelated tests, materials or snapshots were changed.
- `npm run lint`: **passed**.
- `npm run build`: **passed**, Next.js 16.4.3 / Turbopack, `SPACEEE_BUILD_WORKERS=2`.
- Validation used a temporary network-blocking preload outside the repository. No real network or paid AI calls were made; provider-path tests use existing mocks. No images were generated or sample photographs submitted to a provider.
- Exact baseline comparison: other **14 profiles unchanged**; every original Prague V2 field unchanged; original sources and review notes retained as prefixes; all canonical Registry records unchanged after excluding attached profiles; Prague Legacy Prompt output byte-equivalent.
- Existing changed files are limited to the profile JSON and the two test files listed below. This report is the only new project file.

## Modified files

- `lib/materials/materialProfilesV2.data.json` — only the Prague record receives V3 fields, one user-confirmation source and appended review notes.
- `lib/materials/materialProfilesV2.test.mjs` — Prague persistence and evidence regression.
- `features/exploration/materialAwarePromptCompiler.test.mjs` — V3 precedence, structured evidence, offline-only status and Legacy regression.
- `docs/materials/PRAGUE_RF400_V3.md` — this saved definition and validation report.

## Compatibility boundaries

No Registry, material ID, roster, Legacy Prompt, feature flag, Agent, SpatialPlan, Queue, Worker, Storage, History, Supabase or production AI request implementation changed. The current 15-candidate list remains unchanged. Exact sample/SKU, full format, porcelain classification and physical application suitability remain pending evidence. The existing normalizer rebuilds the old 15-profile handoff and does not merge V3 extensions; it was not run or changed, and should not be used to regenerate these extensions without a separate preservation change.
