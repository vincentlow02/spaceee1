# Sekaido Silver Metallic Finish — Independent V3 Staging Candidate

Date: 2026-10-28. Material ID used in staging: `sekaido-silver-metallic-01`. Name: `Sekaido Silver Metallic Finish`.

## Later workspace observation

The remaining sections record the staging-creation snapshot and its validation results. Subsequent shared-workspace edits changed the runtime Registry, profile data, planning/compiler code, the staging JSON and its tests. The earlier statement that all original files remain unchanged is no longer a description of the latest workspace; the final baseline comparison detected those changes. They were not reverted or overwritten by this staging task.

In the later runtime observation, the Library has 16 selectable candidates, including Sekaido Silver Metallic Finish and Black Transparent PVC. The silver JSON now records `registered_v3_source`, `runtimeRegistered: true` and `productionSelectionEnabled: true`; the original `koeido-al-03` lookup returns null. Earlier inactive-staging and preservation assertions below are historical results, not current runtime guarantees. The 89-test/lint/build results likewise refer to the earlier snapshot and must not be presented as validation of these later runtime changes.

## Identity correction and saved location

The user withdrew the earlier requested association with `koeido-al-03` and explicitly stated: “世界堂银色金属效果样本是新的独立材料，以前可能没有录入 Material Registry。” This candidate is therefore independent of the historical Aluminum entry and all Acrylic variants.

- [Canonical staging JSON](staging/sekaido-silver-metallic-01.v3.json)
- [Staging and isolation tests](../../lib/materials/stagedMaterialProfiles.test.mjs)

No ID conflict exists in the runtime Registry or current profile data. The new ID is assigned to this staging artifact only; it has not been registered or activated at runtime.

## Registry and candidate status

The existing factory sets `generationCandidate` from `profileV2 !== null`, and the Library directly lists those candidates. Attaching a new Registry record and profile would create a 16th selectable candidate even with `generationReady: false`. The current architecture has no independent candidate-only lifecycle gate.

The user-authorized fallback is used: one standalone staging JSON outside all runtime imports. It is not a second Registry or a production bypass. Its status fields document the state; actual production isolation comes from remaining unregistered and unimported.

| Inventory | Result |
| --- | --- |
| Historical canonical Registry records | 16, unchanged, including retired White PVC |
| Existing active candidate/profile IDs | 15, unchanged |
| New independent staged candidates in this task | 1 |
| New runtime Registry entries | 0 |
| Production selectable/generatable new material | No |

```json
{
  "stagingStatus": "offline_candidate_not_registered",
  "runtimeRegistered": false,
  "productionSelectionEnabled": false,
  "sendable": false,
  "profile": {
    "schemaVersion": "2.0.0",
    "materialId": "sekaido-silver-metallic-01",
    "name": "Sekaido Silver Metallic Finish",
    "category": "Silver reflective metallic-effect material",
    "materialFamily": null,
    "visualProfileVersion": "V3",
    "profileStatus": "frozen_for_offline_use",
    "verification": {
      "identityStatus": "unresolved_sample_identity",
      "appearanceStatus": "needs_sample_verification",
      "applicationStatus": "needs_application_review",
      "generationReady": false
    }
  },
  "purchaseSource": {
    "value": "Sekaido（世界堂）",
    "role": "purchase_source_not_manufacturer",
    "evidenceType": "user_confirmed",
    "verificationStatus": "user_confirmed_purchase_source_only",
    "sourceIds": [
      "independent-material-user-correction"
    ]
  },
  "unverifiedIdentity": {
    "actualSubstrate": null,
    "manufacturer": null,
    "productNameOrSku": null,
    "coatingOrPlatingProcess": null
  }
}
```

## Saved Final V3 definition

Neutral silver-gray metallic-looking surface with a smooth, flat, uniform reflective appearance.

The surface produces pronounced silvery highlights and visible but softly blurred environmental reflections rather than sharply defined mirror images.

The surface is exceptionally smooth to the touch, with little to no perceptible tactile relief.

There is no intentional brushed grain, directional hairline pattern, embossing, or granular roughness.

Fine scratches visible on the original sample are incidental handling marks, not intrinsic material texture.

The material should read as a realistic reflective silver metallic-effect surface without becoming a perfect chrome mirror or matte gray paint.

The staging file additionally preserves Color A, Reflection B, Texture B and Touch A, rendering exclusions, open conceptual application guidance and resolvable provenance. The established `schemaVersion: 2.0.0` plus V3 extension convention is reused.

## Stored Compact Image Prompt

Neutral silver-gray metallic-effect surface with pronounced silvery highlights and visible but softly blurred environmental reflections. Exceptionally smooth and flat, without intentional brushed grain or tactile roughness. Preserve realistic reflective metallic appearance without perfect chrome mirror clarity, glitter, permanent scratches, or matte gray paint.

## Original image mapping and evidence

- Sekaido（世界堂）is a user-confirmed purchase source, not a verified manufacturer. Actual substrate, maker, product/SKU and coating or plating process remain null/unverified.
- User-confirmed appearance and touch are recorded separately from prior photo-review observations. No aluminum, stainless steel, acrylic, PVC or specific alloy is assigned as the substrate.
- `profile.referenceImages` remains empty because no original image has been explicitly mapped to this new independent ID. No old Aluminum or Acrylic image is substituted.
- The two existing silver archives remain unassigned. Their revoked historical association with `koeido-al-03` is unchanged, and their bytes/hashes are preserved. They are inventory references in `imageEvidenceReview`, not mapped sample evidence in the profile.

| Unassigned archive | SHA-256 |
| --- | --- |
| /materials/reference-samples/IMG_5331F03A-0D01-487B-92E4-88675961CDA8.jpeg | `94a2ca32cbaef5f9c1e25270de3e3f8e0c7fcd01add310e2be3f68260da9e198` |
| /materials/reference-samples/IMG_1902.jpeg | `f80385254f78ed94c7491b6a75e5d49526b3fb5ef1560dd2ca31f51cdd695db4` |

Visual data is `frozen_for_offline_use`; the historical-schema appearance/evidence state stays `needs_sample_verification`. Substrate identity is `unresolved_sample_identity`, application status is `needs_application_review`, and `generationReady` is false. Visual approval does not certify product composition, engineering properties or installation suitability. No physical measurements or manufacturer claims were invented.

## Existing safe offline review result

The staged definition and compact prompt can be read directly for offline data review. The existing full Material-aware compiler deliberately requires registered canonical candidates. A normal dry-run, an explicit `allowUnresolvedVisualReview: true` dry-run, and an attempt to supply the staged profile all remain blocked by the existing unknown-ID guard. No temporary alias, fake Registry record, alternative compiler or production bypass was added.

```json
{
  "mode": "dry-run",
  "status": "blocked",
  "prompt": null,
  "sendable": false,
  "generationReady": false,
  "diagnostics": [
    {
      "code": "UNKNOWN_MATERIAL_ID",
      "materialId": "sekaido-silver-metallic-01",
      "details": null
    }
  ]
}
```

This is the expected isolation result, not a successful spatial-prompt compilation. `allowUnresolvedVisualReview` can review unresolved identities only after canonical registration; it cannot authorize an unknown staging ID. No image request was built or sent for the candidate.

## Minimal future integration requirement

1. Separate explicit candidate lifecycle/active-roster membership from profile existence while preserving the current 15 entries and their behavior.
2. Register this independent ID only with production selection disabled and unresolved substrate identity retained. Do not inherit Aluminum supplier/SKU/dimension claims or merge Acrylic finishes.
3. Resolve original sample-photo mapping independently. Existing unassigned archive files must not become verified sample evidence through visual resemblance alone.
4. Review any future offline access to inactive candidates separately under the existing dry-run, identity and readiness safeguards. Do not bypass unknown-ID validation or activate production generation to preview the material.

No part of this integration plan was implemented in the runtime.

## Validation

- Relevant material/profile/compiler/Legacy/staging suites: **89 passed, 0 failed**.
- Four staging regressions cover independent identity, exact approved V3 text, unresolved composition, source roles, preserved archive checksums, absence from Library/UI selection, server rejection and compiler isolation even with explicit unresolved review.
- `npm run lint`: **passed**.
- `npm run build`: **passed**, Next.js 16.4.3 / Turbopack with `SPACEEE_BUILD_WORKERS=2`.
- JSON parsing and evidence/source-reference validation passed.
- Baseline comparison confirms all original **15 profile definitions** and the complete runtime Registry are unchanged, including `koeido-al-03`, its sources, photos, revoked mappings and verification state.
- Existing candidate IDs, Legacy Prompt output and **15 existing-material compiler fixtures** reproduce the complete pre-change results exactly.
- All **212 previously present source/data/document files** in the task baseline remain byte-identical. The two unassigned archive files also retain their original hashes. This task adds three files and edits no existing project file.
- Validation uses a temporary network-blocking preload and snapshots outside the repository. No real network, Qwen or other paid AI call was made; no image was generated or sample photograph uploaded.
- Unrelated Shadow snapshots were not regenerated. Previously documented Jute/Oak Shadow baseline issues remain outside this staging task.

## Files added

- `docs/materials/staging/sekaido-silver-metallic-01.v3.json` — independent inactive candidate and evidence/integration metadata.
- `lib/materials/stagedMaterialProfiles.test.mjs` — staging integrity and production-isolation regression tests.
- `docs/materials/SEKAIDO_SILVER_METALLIC_01_V3.md` — this report.

No Registry, current V2/V3 definitions, Legacy compiler, production feature flag, LangGraph, SpatialPlan, Queue, Worker, Storage, History or Supabase implementation changed. Work stops after staging and verification.
