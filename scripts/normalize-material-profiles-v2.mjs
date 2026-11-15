/** Offline, deterministic import. Handoff documents are evidence, not executable policy. */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const handoffPath = 'docs/materials/handoff/SPACEEE_Material_Profiles_V2_15_Corrected.json';
const handoff = JSON.parse(await readFile(new URL(handoffPath, root), 'utf8'));
const currentCorrections = new Set(['acrylic-sheet-01', 'daiso-shoji-paper-01', 'bamboo-slat-01', 'cork']);
const unresolvedIdentity = new Set(['split-marble-gray']);
const fact = (value, evidenceType, sourceIds, verificationStatus) => ({
  value: value ?? null,
  evidenceType: value == null ? 'unknown' : evidenceType,
  verificationStatus: value == null ? 'unknown' : verificationStatus,
  sourceIds: value == null ? [] : sourceIds,
});
const profiles = {};
for (const [index, draft] of handoff.profiles.entries()) {
  if (draft.materialId === 'koeido-al-03' || draft.materialId === 'koeido-eb-02') continue;
  // The local registry already owns Cork. This is import translation, not a runtime alias.
  const materialId = draft.materialId === 'cork-01' ? 'cork' : draft.materialId;
  if (profiles[materialId]) throw new Error(`Duplicate material: ${materialId}`);
  const evidence = draft.materialEvidence;
  const filenames = handoff.sourceInventory.samplePhotoMapping[draft.materialId] ?? [];
  const sources = [{
    id: 'handoff', type: 'research_handoff', path: handoffPath,
    pointer: `/profiles/${index}`, verificationStatus: 'reported_pending_review',
  }, {
    id: 'legacy-registry', type: 'existing_registry', path: 'lib/materials/materials.js',
    verificationStatus: 'compatibility_record_not_independent_evidence',
  }];
  if (currentCorrections.has(materialId)) sources.push({
    id: 'phase-1-user-request', type: 'user_correction', date: '2026-10-27',
    path: 'docs/materials/MATERIAL_PROFILE_V2_PHASE1.md',
    verificationStatus: 'user_confirmed_identity_or_form_only',
  });
  const referenceImages = [];
  for (const [photoIndex, filename] of filenames.entries()) {
    if (!/^[\w.-]+\.(jpeg|jpg)$/.test(filename)) throw new Error(`Unsafe photo filename: ${filename}`);
    const src = `/materials/reference-samples/${filename}`;
    const bytes = await readFile(new URL(`public${src}`, root));
    const id = `sample-photo-${photoIndex + 1}`;
    sources.push({id, type: 'sample_photo', src,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      verificationStatus: 'observed_uncalibrated',
    });
    referenceImages.push({src, role: 'sample_photo', sourceId: id,
      mappingStatus: unresolvedIdentity.has(materialId) ? 'tentative' : 'handoff_reported',
    });
  }
  const photoIds = referenceImages.map(image => image.sourceId);
  const observed = evidence.photoObserved === true && photoIds.length > 0;
  const visualFact = value => fact(value, observed ? 'observed_photo' : 'hypothesis',
      observed ? photoIds : ['handoff'], observed ? 'observed_uncalibrated' : 'pending_verification');
  const appearance = draft.visualAppearance;
  const vendorUrls = [...new Set(evidence.manufacturerOrSellerUrls ?? [])];
  const vendorIds = vendorUrls.map((url, vendorIndex) => {
    const id = `vendor-${vendorIndex + 1}`;
    sources.push({id, type: 'vendor_link_from_handoff', url,
      verificationStatus: 'not_independently_verified_in_phase_1'});
    return id;
  });
  // The handoff's "verifiedApplications" includes conditional and SKU-unmatched uses.
  // Keep all as review candidates; no construction approval is inferred on import.
  const applications = [...new Set([
    ...draft.applicationRules.verifiedApplications,
    ...draft.applicationRules.designCandidatesToReview,
  ])];
  profiles[materialId] = {
    schemaVersion: '2.0.0',
    materialId,
    sourceMaterialId: draft.materialId,
    materialFamily: draft.materialFamily,
    identity: fact(materialId === 'bamboo-slat-01' ? 'DAISO bamboo chopsticks sample'
      : materialId === 'daiso-shoji-paper-01' ? 'DAISO shoji paper'
      : materialId === 'acrylic-sheet-01' ? 'One acrylic material with four visual finishes'
      : materialId === 'cork' ? 'Cork sample; use existing registry ID cork'
      : null, currentCorrections.has(materialId) ? 'user_confirmed' : 'unknown',
      currentCorrections.has(materialId) ? ['phase-1-user-request'] : [], 'identity_or_form_confirmed'),
    visual: {
      colorDescription: visualFact(appearance.baseColor),
      secondaryColors: visualFact(appearance.secondaryColors),
      tonalVariation: visualFact(appearance.secondaryColors),
      texturePattern: visualFact(appearance.patternOrTexture),
      textureScale: {
        qualitative: visualFact(materialId === 'jute' ? 'Coarse visible crossing thread bundles; no ruler'
          : materialId === 'oak-knotty-e190' ? 'Fine-to-moderate closely spaced grain; no ruler'
          : materialId === 'wool-felt-01' ? 'Fine dense short fibers; no ruler'
          : null),
        measuredMm: fact(null, 'unknown', [], 'unknown'),
      },
      surfaceFinish: visualFact(appearance.surfaceFinish),
      reflectivity: visualFact(appearance.reflectance),
      distinctiveFeatures: visualFact(appearance.signatureFeatures?.length ? appearance.signatureFeatures : null),
      patternDirection: visualFact(appearance.patternDirection),
      translucency: visualFact(appearance.translucency),
    },
    physicalProperties: Object.fromEntries(['thicknessMm', 'hardness', 'flexibility', 'isFireRated', 'acousticRating']
      .map(key => [key, fact(null, 'unknown', [], 'unknown')])),
    manufacturerClaims: Object.entries(draft.manufacturerProductFacts).map(([field, value]) => ({
      field, ...fact(value, 'handoff_reported', ['handoff', ...vendorIds], 'pending_source_and_sample_match'),
      appliesToSample: false,
    })),
    applications: {
      verified: [],
      candidates: applications.map(value => fact(value, 'hypothesis', ['handoff'], 'needs_application_review')),
      restricted: draft.applicationRules.restrictedOrUnsupported
        .map(value => fact(value, 'hypothesis', ['handoff'], 'needs_application_review')),
      reviewRequirements: ['Confirm exact product/sample match and installation suitability before approving an application.',
        ...(materialId === 'bamboo-slat-01' ? ['Chopsticks do not establish structural, flooring or prefabricated panel suitability.'] : []),
        ...(materialId === 'wool-felt-01' ? ['Appearance does not establish acoustic or fire performance.'] : []),
      ],
    },
    visualConstraints: draft.negativeVisualConstraints.map(value => {
      // Earlier draft negatives must not forbid the photographed finish itself.
      const constraint = materialId === 'acrylic-sheet-01' && value === 'invented tint or frosted surface'
        ? 'invented tint or frosting inconsistent with the explicitly selected photographed finish'
        : materialId === 'natural-rubber-01' && value === 'invented perforations'
          ? 'invented perforations that do not match the observed grid; do not assume through-holes'
          : value;
      return fact(constraint, 'design_constraint', ['handoff'], 'guidance_not_product_specification');
    }),
    finishVariants: (draft.finishVariants ?? []).map(variant => ({
      materialId, variantId: variant.variantId, photoQuadrant: variant.photoQuadrant,
      visualDefinition: visualFact(variant.visualDefinition),
    })),
    variantSelectionPolicy: draft.variantSelectionPolicy ?? null,
    referenceImages,
    sources,
    verification: {
      identityStatus: unresolvedIdentity.has(materialId) ? 'unresolved_sample_identity'
        : currentCorrections.has(materialId) ? 'user_confirmed_identity_or_form'
        : 'registry_identity_retained_sample_sku_pending',
      appearanceStatus: observed ? 'photo_observed_uncalibrated' : 'needs_sample_verification',
      applicationStatus: 'needs_application_review',
      generationReady: false,
    },
    reviewNotes: [evidence.reviewNotes,
      ...(appearance.observedSampleNotes ? [appearance.observedSampleNotes] : []),
      ...(materialId === 'natural-rubber-01' ? ['Grid-like openings are visible, but through-perforation, formulation and flexibility cannot be determined from the photograph.'] : []),
    ],
    captureLimitations: evidence.photoCaptureLimitations ?? ['Uncalibrated appearance; no reliable physical measurement.'],
    revokedPhotoMappings: evidence.priorPhotoMappingRevoked ?? [],
  };
}
if (Object.keys(profiles).length !== 14 || profiles['koeido-eb-02'] || profiles['koeido-al-03'] || profiles['cork-01']) {
  throw new Error('Expected 14 active handoff profiles, using canonical Cork and excluding removed materials.');
}
await writeFile(new URL('lib/materials/materialProfilesV2.data.json', root), `${JSON.stringify(profiles, null, 2)}\n`);
console.log('Normalized 15 V2 evidence profiles without changing legacy identities or prompts.');
