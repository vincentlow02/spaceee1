import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  MATERIALS, getMaterialById, getMaterialProfileV2, getLibraryMaterials,
  getGenerationCandidateMaterials, isGenerationCandidateMaterial, materialIdFromRecognitionLabel,
} from './materials.js';
import {
  emptyMaterialSelection, selectLibraryMaterial, resolveMaterialSelection,
  getMaterialSelectionEligibility, selectionToPositionState,
} from '../../features/materials/materialSelectionState.js';
import { prepareGenerationRequest } from '../../features/exploration/generationRequest.js';
import { buildSpatialPrompt } from '../../features/exploration/promptGeneration.js';
import { adaptTeachableMachinePredictions } from '../../features/recognition/teachableMachineAdapter.js';

const photoMap = {
  'japanese-igusa': [],
  jute: ['IMG_1629.jpeg'],
  cork: ['IMG_1723.jpeg'],
  'split-marble-gray': ['IMG_1721.jpeg'],
  'oak-knotty-e190': ['IMG_7A50C04C-1BC5-4F1D-8E69-08F9F0742373.jpeg'],
  'cement-02-ea6652k': ['IMG_1472.jpeg'],
  'sekaido-silver-metallic-01': [],
  'black-transparent-pvc-01': [],
  'acrylic-sheet-01': ['photo_6226773462269759778_y.jpg'],
  'natural-rubber-01': ['IMG_2070.jpeg'],
  'tilepark-prague-rf400': ['IMG_1996.jpeg'],
  'daiso-shoji-paper-01': [],
  'wool-felt-01': ['IMG_1786.jpeg', 'IMG_1804.jpeg'],
  'bamboo-slat-01': ['photo_6226773462269759774_y.jpg'],
  'natsusobiku-ametsuchi-01': ['IMG_1364.jpeg'],
};
const snapshot = (ids = ['jute', 'oak-knotty-e190', 'wool-felt-01']) => ({
  status: 'captured', sessionId: 'offline-v2-test',
  materials: ids.map((materialId, index) => ({materialId, position: index + 1, priority: index + 1})),
});

test('the 15 candidates extend canonical records with unique IDs and complete V2 profiles', () => {
  const candidates = getGenerationCandidateMaterials();
  assert.deepEqual(candidates.map(material => material.id), Object.keys(photoMap));
  assert.equal(new Set(candidates.map(material => material.id)).size, 15);
  assert.deepEqual(getLibraryMaterials(), candidates);
  assert.equal(Object.keys(MATERIALS).length, 15);
  for (const material of candidates) {
    const profile = getMaterialProfileV2(material.id);
    assert.equal(profile, material.profileV2);
    assert.equal(profile.schemaVersion, '2.0.0');
    assert.equal(profile.materialId, material.id);
    assert.equal(profile.name, material.name);
    assert.equal(profile.category, material.category);
    for (const field of ['colorDescription', 'secondaryColors', 'tonalVariation', 'texturePattern',
      'textureScale', 'surfaceFinish', 'reflectivity', 'distinctiveFeatures']) {
      assert.ok(Object.hasOwn(profile.visual, field), `${material.id}: ${field}`);
    }
    assert.ok(profile.sources.length);
    assert.ok(Array.isArray(profile.referenceImages));
    assert.ok(profile.applications.candidates.length);
    assert.ok(Array.isArray(profile.visualConstraints));
  }
});

test('removed materials are unknown and cannot enter Library or generation', () => {
  for (const removedId of ['koeido-al-03', 'koeido-eb-02']) {
    assert.equal(getMaterialById(removedId), null);
    assert.equal(getMaterialProfileV2(removedId), null);
    assert.equal(isGenerationCandidateMaterial(removedId), false);
    assert.equal(materialIdFromRecognitionLabel(removedId), null);
    const empty = emptyMaterialSelection();
    assert.equal(selectLibraryMaterial(empty, 1, removedId), empty);
    assert.throws(() => prepareGenerationRequest({
      snapshot: snapshot([removedId, 'jute', 'cork']),
    }), /Unknown material|not registered|must exist|Retired materials/);
    assert.throws(() => buildSpatialPrompt(snapshot([removedId, 'jute', 'cork'])),
      /Unknown material|not registered|must exist|Retired materials/);
  }
});

test('sample paths, ID mappings and original image bytes agree with the offline handoff', async () => {
  for (const [materialId, filenames] of Object.entries(photoMap)) {
    const profile = getMaterialProfileV2(materialId);
    const photos = profile.referenceImages.filter(image => image.role === 'sample_photo');
    assert.deepEqual(photos.map(photo => photo.src.split('/').at(-1)), filenames, materialId);
    for (const reference of profile.referenceImages) {
      assert.match(reference.src, /^\/materials\/[\w./-]+$/);
      assert.ok(!reference.src.includes('..'));
      const bytes = await readFile(new URL(`../../public${reference.src}`, import.meta.url));
      assert.ok(bytes.length > 0);
      if (reference.role === 'sample_photo') {
        const source = profile.sources.find(source => source.id === reference.sourceId);
        assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
      }
    }
  }
  const source = JSON.parse(await readFile(new URL(
    '../../docs/materials/handoff/SPACEEE_Material_Profiles_V2_15_Corrected.json', import.meta.url)));
  assert.equal(source.profiles.find(profile => profile.materialId === 'cork-01').displayName, 'Cork');
  assert.equal(getMaterialById('cork-01'), null, 'no duplicate runtime ID or implicit alias');
  assert.equal(getMaterialProfileV2('cork').sourceMaterialId, 'cork-01');
});

test('four Acrylic finishes stay under one polymer ID; revoked silver photos cannot become Aluminum facts', () => {
  const acrylic = getMaterialProfileV2('acrylic-sheet-01');
  assert.deepEqual(acrylic.finishVariants.map(variant => variant.photoQuadrant),
    ['top-left', 'top-right', 'bottom-left', 'bottom-right']);
  assert.equal(new Set(acrylic.finishVariants.map(variant => variant.variantId)).size, 4);
  assert.ok(acrylic.finishVariants.every(variant => variant.materialId === acrylic.materialId));
  assert.match(acrylic.finishVariants[3].visualDefinition.value, /actual substrate remains acrylic/);
  assert.match(acrylic.variantSelectionPolicy, /explicitly name/);
  assert.ok(acrylic.visualConstraints.every(fact => fact.value !== 'invented tint or frosted surface'));
  assert.equal(getGenerationCandidateMaterials().filter(material => /acrylic/i.test(material.name)).length, 1);
  const silver = getMaterialProfileV2('sekaido-silver-metallic-01');
  assert.equal(silver.verification.identityStatus, 'unresolved_sample_identity');
  assert.equal(silver.referenceImages.filter(image => image.role === 'sample_photo').length, 0);
  assert.notEqual(silver.materialId, acrylic.materialId);
});

test('removed material has no active V2 profile', () => {
  assert.equal(getMaterialProfileV2('suiren-sq-su1010-20'), null);
});

test('DAISO form corrections do not infer bamboo boards or shoji optical specifications', () => {
  const bamboo = getMaterialProfileV2('bamboo-slat-01');
  assert.equal(bamboo.identity.value, 'DAISO bamboo chopsticks sample');
  assert.match(bamboo.visual.texturePattern.value, /individual parallel bamboo sticks\/chopsticks/);
  assert.equal(bamboo.visual.surfaceFinish.value, null);
  assert.equal(bamboo.applications.verified.length, 0);
  assert.match(bamboo.applications.reviewRequirements.join(' '), /Chopsticks do not establish structural/);
  const shoji = getMaterialProfileV2('daiso-shoji-paper-01');
  assert.equal(shoji.identity.value, 'DAISO shoji paper');
  assert.equal(shoji.identity.evidenceType, 'user_confirmed');
  for (const field of ['colorDescription', 'texturePattern', 'surfaceFinish', 'translucency']) {
    assert.equal(shoji.visual[field].value, null);
    assert.equal(shoji.visual[field].verificationStatus, 'unknown');
  }
});

test('every fact carries resolvable provenance and unverified properties are never promoted', () => {
  const evidenceTypes = new Set(['unknown', 'observed_photo', 'hypothesis', 'handoff_reported', 'user_confirmed', 'design_constraint']);
  for (const material of getGenerationCandidateMaterials()) {
    const profile = material.profileV2;
    const sourceIds = new Set(profile.sources.map(source => source.id));
    function check(value) {
      if (!value || typeof value !== 'object') return;
      assert.ok(Object.isFrozen(value));
      if (Object.hasOwn(value, 'evidenceType')) {
        assert.ok(evidenceTypes.has(value.evidenceType));
        assert.ok(value.verificationStatus);
        assert.ok(value.sourceIds.every(sourceId => sourceIds.has(sourceId)));
        if (value.value === null) assert.equal(value.evidenceType, 'unknown');
        else assert.ok(value.sourceIds.length);
        if (value.evidenceType === 'observed_photo') {
          assert.ok(value.sourceIds.every(id => profile.sources.find(source => source.id === id).type === 'sample_photo'));
        }
      }
      for (const child of Object.values(value)) check(child);
    }
    check(profile);
    assert.equal(profile.verification.generationReady, false);
    assert.deepEqual(profile.applications.verified, []);
    assert.equal(profile.visual.textureScale.measuredMm.value, null);
    for (const property of Object.values(profile.physicalProperties)) assert.equal(property.value, null);
    for (const claim of profile.manufacturerClaims) {
      if (claim.value !== null) assert.equal(claim.verificationStatus, 'pending_source_and_sample_match');
      assert.equal(claim.appliesToSample, false);
    }
    assert.doesNotMatch(JSON.stringify(profile.visual), /#[0-9a-f]{6}|rgb\(/i);
  }
  assert.throws(() => {getMaterialProfileV2('jute').visual.colorDescription.value = 'beige';}, TypeError);
  for (const id of [null, undefined, {}, '__proto__', 'constructor', 'cork-01', 'missing']) {
    assert.equal(getMaterialProfileV2(id), null);
    assert.equal(isGenerationCandidateMaterial(id), false);
  }
});

test('Stone sample identity stays tentative while its photograph is accessible', () => {
  const stone = getMaterialProfileV2('split-marble-gray');
  assert.equal(stone.verification.identityStatus, 'unresolved_sample_identity');
  assert.equal(stone.referenceImages.find(image => image.role === 'sample_photo').mappingStatus, 'tentative');
  assert.match(stone.visual.texturePattern.value, /granular\/crystalline mineral/);
  assert.equal(getMaterialById('stone'), null);
});

test('Jute, Oak and Wool Felt expose detailed sample visuals and exclude incidental scenery', () => {
  const [jute, oak, felt] = ['jute', 'oak-knotty-e190', 'wool-felt-01'].map(getMaterialProfileV2);
  assert.match(jute.visual.colorDescription.value, /very dark charcoal \/ near-black/);
  assert.match(jute.visual.texturePattern.value, /horizontal\/vertical thread bundles/);
  assert.match(jute.visualConstraints.map(fact => fact.value).join(' '), /incidental white speck|photo background wood/);
  assert.match(oak.visual.colorDescription.value, /warm tan oak-brown/);
  assert.match(oak.visual.texturePattern.value, /closely spaced.*linear wood grain/);
  assert.match(oak.visualConstraints.map(fact => fact.value).join(' '), /incidental red marks/);
  assert.match(felt.visual.colorDescription.value, /soft ivory/);
  assert.match(felt.visual.texturePattern.value, /dense, nonwoven/);
  assert.match(felt.visualConstraints.map(fact => fact.value).join(' '), /background wood texture/);
  for (const profile of [jute, oak, felt]) {
    assert.equal(profile.visual.colorDescription.evidenceType, 'observed_photo');
    assert.equal(profile.visual.colorDescription.verificationStatus, 'observed_uncalibrated');
    assert.ok(profile.visual.textureScale.qualitative.value);
  }
});

test('Oak Knotty E190 preserves the V3 visual freeze without changing readiness or evidence history', () => {
  const oak = getMaterialProfileV2('oak-knotty-e190');
  assert.equal(oak.visualProfileVersion, 'V3');
  assert.equal(oak.profileStatus, 'frozen_for_offline_use');
  assert.match(oak.finalVisualDefinition.appearance, /natural light oak brown/i);
  assert.match(oak.finalVisualDefinition.flooringGuidance, /190 mm/);
  assert.equal(oak.finalVisualDefinition.avoid.length, 9);
  assert.match(oak.finalVisualDefinition.compactPromptBlock, /subtle warm yellow undertone/);
  assert.equal(oak.finalVisualDefinition.provenance.appearance.classification, 'user_confirmed_visual_definition');
  assert.equal(oak.verification.generationReady, false);
  assert.equal(oak.sources.find(source => source.id === 'sample-photo-1').verificationStatus, 'observed_uncalibrated');
  assert.equal(oak.sources.find(source => source.id === 'vendor-1').verificationStatus,
    'not_independently_verified_in_phase_1');
});

test('Cork preserves the V3 visual freeze, tactile relief and conceptual-only application guidance', () => {
  const cork = getMaterialProfileV2('cork');
  assert.equal(cork.materialId, 'cork');
  assert.equal(cork.visualProfileVersion, 'V3');
  assert.equal(cork.profileStatus, 'frozen_for_offline_use');
  assert.match(cork.finalVisualDefinition.appearance, /honey-ochre and golden-tan/);
  assert.equal(cork.finalVisualDefinition.confirmedCharacteristics.touch, 'Subtle tactile bumps, generally flat surface');
  assert.match(cork.finalVisualDefinition.appearance, /subtle, shallow granular relief/);
  assert.equal(cork.finalVisualDefinition.avoid.length, 10);
  assert.match(cork.finalVisualDefinition.compactPromptBlock, /larger flattened cork pieces mixed with finer granules/i);
  assert.match(cork.finalVisualDefinition.applicationGuidance, /Do not automatically assign Cork to flooring/);
  assert.equal(cork.finalVisualDefinition.provenance.appearance.classification,
    'photo_observation_plus_user_confirmed_touch');
  assert.equal(cork.verification.generationReady, false);
  assert.equal(cork.sources.find(source => source.id === 'sample-photo-1').verificationStatus,
    'observed_uncalibrated');
});

test('Split Marble Gray preserves unresolved identity while storing the V3 stone appearance', () => {
  const stone = getMaterialProfileV2('split-marble-gray');
  assert.equal(stone.materialId, 'split-marble-gray');
  assert.equal(stone.visualProfileVersion, 'V3');
  assert.equal(stone.profileStatus, 'frozen_for_offline_use');
  assert.match(stone.finalVisualDefinition.appearance, /dark charcoal-gray natural stone/i);
  assert.equal(stone.finalVisualDefinition.confirmedCharacteristics.tactileRoughness,
    'Very rough, with clearly noticeable unevenness');
  assert.equal(stone.finalVisualDefinition.confirmedCharacteristics.mineralGlints,
    'Moderate frequency, small scattered silvery-white highlights');
  assert.equal(stone.finalVisualDefinition.avoid.length, 11);
  assert.match(stone.finalVisualDefinition.compactPromptBlock, /dense, irregular angular crystalline grains/i);
  assert.doesNotMatch(stone.finalVisualDefinition.applicationGuidance, /verified|approved/i);
  assert.equal(stone.verification.identityStatus, 'unresolved_sample_identity');
  assert.equal(stone.verification.generationReady, false);
  assert.equal(stone.sources.find(source => source.id === 'sample-photo-1').verificationStatus,
    'observed_uncalibrated');
});

test('Jute preserves the V3 pure-black compact weave and subtle tactile relief', () => {
  const jute = getMaterialProfileV2('jute');
  assert.equal(jute.materialId, 'jute');
  assert.equal(jute.visualProfileVersion, 'V3');
  assert.equal(jute.profileStatus, 'frozen_for_offline_use');
  assert.equal(jute.finalVisualDefinition.confirmedCharacteristics.color, 'Pure black');
  assert.equal(jute.finalVisualDefinition.confirmedCharacteristics.gaps, 'Narrow and nearly opaque');
  assert.equal(jute.finalVisualDefinition.confirmedCharacteristics.touch, 'Slight woven relief, generally flat surface');
  assert.match(jute.finalVisualDefinition.appearance, /compact, small-scale square-grid weave/);
  assert.match(jute.finalVisualDefinition.compactPromptBlock, /Pure black.*compact square-grid pattern/i);
  assert.doesNotMatch(jute.finalVisualDefinition.compactPromptBlock, /charcoal|warm brown|natural beige/i);
  assert.equal(jute.finalVisualDefinition.avoid.length, 10);
  assert.equal(jute.verification.generationReady, false);
  assert.equal(jute.sources.find(source => source.id === 'sample-photo-1').verificationStatus,
    'observed_uncalibrated');
});

test('Cement 02 preserves the V3 fine sandy matte panel appearance and stays distinct from Stone', () => {
  const cement = getMaterialProfileV2('cement-02-ea6652k');
  const stone = getMaterialProfileV2('split-marble-gray');
  assert.equal(cement.materialId, 'cement-02-ea6652k');
  assert.equal(cement.visualProfileVersion, 'V3');
  assert.equal(cement.profileStatus, 'frozen_for_offline_use');
  assert.equal(cement.finalVisualDefinition.confirmedCharacteristics.baseColor, 'Muted medium gray');
  assert.equal(cement.finalVisualDefinition.confirmedCharacteristics.tactileRoughness,
    'Mildly rough, with a fine sandy sensation');
  assert.equal(cement.finalVisualDefinition.confirmedCharacteristics.finishAppearance,
    'Completely matte, no noticeable reflection');
  assert.match(cement.finalVisualDefinition.appearance, /subtle gray-green undertone/);
  assert.match(cement.finalVisualDefinition.appearance, /fine-grained mineral texture/);
  assert.doesNotMatch(cement.finalVisualDefinition.compactPromptBlock.split(' Avoid ')[0],
    /coarse crystalline stone|exposed-aggregate concrete/i);
  assert.equal(cement.finalVisualDefinition.avoid.length, 11);
  assert.match(cement.finalVisualDefinition.compactPromptBlock, /dense fine-grained sandy mineral texture/i);
  assert.notEqual(cement.finalVisualDefinition.compactPromptBlock, stone.finalVisualDefinition.compactPromptBlock);
  assert.equal(cement.verification.generationReady, false);
  assert.equal(cement.sources.find(source => source.id === 'sample-photo-1').verificationStatus,
    'observed_uncalibrated');
  assert.equal(cement.sources.find(source => source.id === 'vendor-2').verificationStatus,
    'reference_only_not_sample_matched');
});

test('Japanese Igusa preserves V3 rush fibers, cultural reference and open application strategy', () => {
  const igusa = getMaterialProfileV2('japanese-igusa');
  assert.equal(igusa.materialId, 'japanese-igusa');
  assert.equal(igusa.visualProfileVersion, 'V3');
  assert.equal(igusa.profileStatus, 'frozen_for_offline_use');
  assert.match(igusa.finalVisualDefinition.appearance, /muted pale straw yellow-green/i);
  assert.match(igusa.finalVisualDefinition.appearance, /parallel grass fibers.*transverse tonal bands/i);
  assert.equal(igusa.finalVisualDefinition.confirmedCharacteristics.touch,
    'Fine grass-fiber texture is noticeable but not rough');
  assert.equal(igusa.finalVisualDefinition.confirmedCharacteristics.finish,
    'Completely matte and non-reflective');
  assert.equal(igusa.finalVisualDefinition.avoid.length, 13);
  assert.equal(igusa.finalVisualDefinition.culturalReference.mandatory, false);
  assert.equal(igusa.finalVisualDefinition.layoutStrategy.mandatory, false);
  assert.match(igusa.finalVisualDefinition.applicationGuidance, /Do not restrict it to flooring/i);
  assert.doesNotMatch(igusa.finalVisualDefinition.applicationGuidance, /must|force|mandatory/i);
  assert.equal(igusa.verification.generationReady, false);
});

test('Wool Felt preserves the V3 warm fuzzy non-woven sample definition', () => {
  const felt = getMaterialProfileV2('wool-felt-01');
  const final = felt.finalVisualDefinition;
  assert.equal(felt.materialId, 'wool-felt-01');
  assert.equal(felt.visualProfileVersion, 'V3');
  assert.equal(felt.profileStatus, 'frozen_for_offline_use');
  assert.match(final.appearance, /soft warm ivory-white wool felt/i);
  assert.match(final.appearance, /clearly visible fine fibers/i);
  assert.match(final.confirmedCharacteristics.tactileQuality, /exceptionally soft and noticeably plush/i);
  assert.match(final.confirmedCharacteristics.fiberStructure, /non-woven fibers/i);
  assert.match(final.confirmedCharacteristics.opticalFinish, /very slight soft sheen/i);
  assert.match(final.confirmedCharacteristics.fiberStructure,
    /without a regular woven grid/i);
  assert.equal(final.avoid.length, 23);
  assert.match(final.compactPromptBlock, /dense non-woven surface/i);
  assert.match(final.compactPromptBlock, /exceptionally soft plush texture/i);
  assert.equal(final.provenance.sampleAssociation.classification,
    'user_confirmed_sample_association');
  assert.equal(felt.sources.find(source => source.id === 'final-v3-user-confirmation').verificationStatus,
    'user_confirmed_visual_characteristics_only');
  assert.deepEqual(felt.referenceImages
    .filter(image => image.role === 'sample_photo')
    .map(image => image.sourceId),
    ['sample-photo-1', 'sample-photo-2']);
  assert.equal(felt.verification.generationReady, false);
});

test('Prague RF-400 freezes the user-confirmed V3 glaze while retaining V2 evidence and identity', () => {
  const id = 'tilepark-prague-rf400';
  const prague = getMaterialProfileV2(id);
  const final = prague.finalVisualDefinition;
  assert.equal(prague.schemaVersion, '2.0.0');
  assert.equal(prague.visualProfileVersion, 'V3');
  assert.equal(prague.profileStatus, 'frozen_for_offline_use');
  assert.equal(prague.materialId, id);
  assert.equal(getGenerationCandidateMaterials().filter(material => material.id === id).length, 1);
  assert.equal(getGenerationCandidateMaterials().length, 15);
  assert.equal(getMaterialProfileV2('suiren-sq-su1010-20'), null);
  assert.equal(getMaterialById(id).supplier.name, 'TILE PARK');
  assert.equal(getMaterialById(id).productCode, 'RF-400');
  assert.equal(prague.category, 'Tile');
  assert.equal(final.appearance.split('\n\n').length, 7, 'retain the complete seven-paragraph definition');
  assert.match(final.appearance, /^Deep muted ocean-blue glazed ceramic tile/);
  assert.match(final.appearance, /remain visible independently of environmental reflections/);
  assert.match(final.appearance, /soft and slightly distorted/);
  assert.match(final.appearance, /rather than a synthetic plastic, metal, painted panel, or glass sheet\.$/);
  assert.equal(final.confirmedCharacteristics.primaryColor, 'Deep muted blue / deep ocean blue; predominantly blue');
  assert.equal(final.confirmedCharacteristics.greenUndertone, 'Minimal; not strongly teal or green');
  assert.match(final.confirmedCharacteristics.variationOrigin, /remains visible when the tile is rotated/);
  assert.match(final.confirmedCharacteristics.touch, /Exceptionally smooth/);
  assert.match(final.confirmedCharacteristics.surfaceGloss, /Distinct glossy continuous glaze/);
  assert.match(final.confirmedCharacteristics.surfaceGeometry, /no significant raised relief/);
  assert.equal(final.avoid.length, 19);
  const [positive, negative] = final.compactPromptBlock.split('\n\nAvoid ');
  assert.match(positive, /predominantly blue with minimal green undertones/);
  assert.match(positive, /cloud-like variations within the glaze/);
  assert.match(positive, /soft slightly distorted environmental reflections/);
  assert.doesNotMatch(positive, /teal|turquoise|cyan|matte|sandy|metallic|plastic/i);
  assert.match(negative, /green-dominant teal/);
  assert.match(final.applicationGuidance, /different surfaces, room types and experimental applications/);
  assert.match(final.applicationGuidance, /Do not automatically reproduce the sample's cut edges or grooved backside/);
  assert.equal(final.provenance.appearance.classification, 'photo_observation_plus_user_confirmed_visual_characteristics');
  assert.equal(final.provenance.photoObservations.classification, 'photo_observation_reported_by_user');
  assert.equal(final.provenance.photoObservations.observations.length, 5);
  assert.match(final.provenance.photoObservations.note, /not treated as independently verified/);
  assert.ok(final.provenance.appearance.sourceIds.every(sourceId => prague.sources.some(source => source.id === sourceId)));
  assert.equal(prague.sources.find(source => source.id === 'final-v3-user-confirmation').verificationStatus,
    'user_confirmed_visual_characteristics_only');
  assert.equal(prague.visual.colorDescription.value, 'dark teal-blue / deep petrol blue');
  assert.equal(prague.visual.colorDescription.evidenceType, 'observed_photo');
  assert.equal(prague.sources.find(source => source.id === 'sample-photo-1').sha256,
    '985e59d4784cb3f17cc72b2f69a8f4ab38a92059dfb178c9df1bf5e824784711');
  assert.equal(prague.sources.find(source => source.id === 'vendor-1').verificationStatus,
    'not_independently_verified_in_phase_1');
  assert.ok(prague.manufacturerClaims.every(claim => claim.appliesToSample === false));
  assert.deepEqual(prague.verification, {
    identityStatus: 'registry_identity_retained_sample_sku_pending',
    appearanceStatus: 'photo_observed_uncalibrated',
    applicationStatus: 'needs_application_review',
    generationReady: false,
  });
  assert.deepEqual(prague.applications.verified, []);
  assert.ok(Object.values(prague.physicalProperties).every(property => property.value === null));
});

test('Ametsuchi Linen 01 freezes fine warm-greige V3 weave while retaining V2 evidence and approval states', () => {
  const id = 'natsusobiku-ametsuchi-01';
  const linen = getMaterialProfileV2(id);
  const final = linen.finalVisualDefinition;
  assert.equal(linen.materialId, id);
  assert.equal(linen.schemaVersion, '2.0.0');
  assert.equal(linen.visualProfileVersion, 'V3');
  assert.equal(linen.profileStatus, 'frozen_for_offline_use');
  assert.equal(getGenerationCandidateMaterials().length, 15);
  assert.equal(getGenerationCandidateMaterials().filter(material => material.id === id).length, 1);
  assert.equal(getMaterialById(id).supplier.name, 'natsusobiku');
  assert.equal(linen.category, 'Fabric');
  assert.notEqual(linen.materialId, getMaterialProfileV2('jute').materialId);
  assert.notEqual(linen.materialId, getMaterialProfileV2('wool-felt-01').materialId);
  assert.equal(final.appearance.split('\n\n').length, 6);
  assert.match(final.appearance, /^Light warm greige linen textile/);
  assert.match(final.appearance, /slender horizontal and vertical threads interlacing/);
  assert.match(final.appearance, /without pronounced coarse fibers, large knots, or visible open gaps/);
  assert.match(final.appearance, /does not create a rough or heavily raised texture/);
  assert.match(final.appearance, /completely matte and non-reflective/);
  assert.equal(final.confirmedCharacteristics.primaryColor, 'Light warm greige');
  assert.match(final.confirmedCharacteristics.secondaryTones, /Pale gray-beige, natural beige and subtle warm ivory/);
  assert.match(final.confirmedCharacteristics.colorTemperature, /not strongly yellow or cool gray/);
  assert.match(final.confirmedCharacteristics.weaveRegularity, /Orderly and compact/);
  assert.match(final.confirmedCharacteristics.yarnVariation, /thickness and coloration/);
  assert.match(final.confirmedCharacteristics.touch, /perceptible but not coarse or rough/);
  assert.match(final.confirmedCharacteristics.surfaceGeometry, /delicate shallow woven relief/);
  assert.equal(final.confirmedCharacteristics.reflection, 'No noticeable reflection');
  assert.equal(final.avoid.length, 16);
  const positive = final.compactPromptBlock.split(' without coarse jute fibers')[0];
  assert.match(positive, /Light warm greige/);
  assert.match(positive, /horizontal and vertical threads/);
  assert.match(positive, /slight natural differences in yarn thickness and coloration/);
  assert.match(positive, /finely tactile but not coarse, completely matte and non-reflective/);
  assert.doesNotMatch(positive, /strong yellow|blue-gray|felt|burlap|satin|silk|glossy|featureless/i);
  assert.match(final.applicationGuidance, /different spatial and experimental applications/);
  assert.match(final.applicationGuidance, /appropriate viewing distance/);
  assert.match(final.applicationGuidance, /Do not reproduce the sample's square outline, wrapped block, folded corners or backing board/);
  assert.match(final.provenance.applicationGuidance.note, /Do not permanently restrict/);
  assert.equal(final.provenance.photoObservations.observations.length, 6);
  assert.match(final.provenance.photoObservations.note, /not a verified manufacturing weave specification/);
  for (const entry of Object.values(final.provenance)) {
    assert.ok(entry.sourceIds.every(sourceId => linen.sources.some(source => source.id === sourceId)));
  }
  assert.equal(linen.sources.find(source => source.id === 'final-v3-user-confirmation').verificationStatus,
    'user_confirmed_visual_characteristics_only');
  assert.equal(linen.visual.colorDescription.value, 'muted pale gray-beige / greige');
  assert.equal(linen.visual.colorDescription.evidenceType, 'observed_photo');
  assert.equal(linen.sources.find(source => source.id === 'sample-photo-1').sha256,
    'fdde99bdd440f5fa672f619a7e40e5e49d2e2140676d76156142d65fc650e33a');
  assert.ok(linen.sources.filter(source => source.type === 'vendor_link_from_handoff')
    .every(source => source.verificationStatus === 'not_independently_verified_in_phase_1'));
  assert.ok(linen.manufacturerClaims.every(claim => claim.appliesToSample === false));
  assert.ok(Object.values(linen.physicalProperties).every(property => property.value === null));
  assert.deepEqual(linen.applications.verified, []);
  assert.deepEqual(linen.verification, {
    identityStatus: 'registry_identity_retained_sample_sku_pending',
    appearanceStatus: 'photo_observed_uncalibrated',
    applicationStatus: 'needs_application_review',
    generationReady: false,
  });
});

test('Rubber V3 confirms shallow non-through recesses while preserving V2 evidence and unverified composition', () => {
  const id = 'natural-rubber-01';
  const rubber = getMaterialProfileV2(id);
  const final = rubber.finalVisualDefinition;
  assert.equal(rubber.materialId, id);
  assert.equal(rubber.schemaVersion, '2.0.0');
  assert.equal(rubber.visualProfileVersion, 'V3');
  assert.equal(rubber.profileStatus, 'frozen_for_offline_use');
  assert.equal(getGenerationCandidateMaterials().length, 15);
  assert.equal(getGenerationCandidateMaterials().filter(material => material.id === id).length, 1);
  assert.equal(rubber.category, 'Rubber');
  assert.equal(getMaterialById(id).supplier.name, 'ゴムシート.com / エーフロンティア');
  assert.notEqual(rubber.materialId, getMaterialProfileV2('jute').materialId);
  assert.equal(final.appearance.split('\n\n').length, 7);
  assert.match(final.appearance, /^A deep charcoal-black rubber surface with a subtle neutral gray undertone/);
  assert.match(final.appearance, /tiny square and slightly rectangular recessed impressions/);
  assert.match(final.appearance, /They do not penetrate through the material/);
  assert.match(final.appearance, /without pronounced roughness, deep cavities, or large protruding studs/);
  assert.match(final.appearance, /completely matte and visually non-reflective/);
  assert.equal(final.confirmedCharacteristics.throughHoles, false);
  assert.match(final.confirmedCharacteristics.undertone, /Slight neutral gray cast/);
  assert.match(final.confirmedCharacteristics.patternDirection, /horizontal and vertical rows/);
  assert.match(final.confirmedCharacteristics.impressionDepth, /Shallow details pressed into a solid rubber surface/);
  assert.match(final.confirmedCharacteristics.touch, /generally flat and not aggressively rough/);
  assert.match(final.confirmedCharacteristics.textileDistinction, /not over-under interlacing/);
  assert.match(final.confirmedCharacteristics.compositionLimit, /remain unverified/);
  assert.equal(final.avoid.length, 21);
  assert.deepEqual(final.promptVisualConstraints, [], 'the approved compact prompt supplies its own concise exclusions');
  const positive = final.compactPromptBlock.split(', not woven fabric')[0];
  assert.match(positive, /Deep charcoal-black rubber with a slight neutral gray cast/);
  assert.match(positive, /tiny shallow recessed square impressions/);
  assert.match(positive, /without passing through it/);
  assert.match(positive, /broadly flat and orderly/);
  assert.match(positive, /Completely matte and non-reflective/);
  assert.doesNotMatch(positive, /interlac|fiber bundles|black mesh|woven black grid|pale backing|through-holes|studs/i);
  assert.match(final.applicationGuidance, /different spatial and experimental applications/);
  assert.match(final.applicationGuidance, /Do not copy the sample's backing/);
  assert.match(final.provenance.applicationGuidance.note, /later SpatialPlan or Agent phase/);
  assert.equal(final.provenance.photoObservations.observations.length, 7);
  assert.match(final.provenance.photoObservations.note, /non-through structure and tactile relief are user-confirmed/);
  for (const entry of Object.values(final.provenance)) {
    assert.ok(entry.sourceIds.every(sourceId => rubber.sources.some(source => source.id === sourceId)));
  }
  assert.equal(rubber.sources.find(source => source.id === 'final-v3-user-confirmation').type, 'user_correction');
  assert.equal(rubber.sources.find(source => source.id === 'final-v3-user-confirmation').verificationStatus,
    'user_confirmed_visual_characteristics_only');
  assert.equal(rubber.sources.find(source => source.id === 'sample-photo-1').verificationStatus, 'observed_uncalibrated');
  assert.equal(rubber.sources.find(source => source.id === 'sample-photo-1').sha256,
    '3efbc1b5515cfa63214d11f1731bc4f68bc4459d446579ef4b6fd0695635cf54');
  assert.match(rubber.visual.texturePattern.value, /small perforations/, 'preserve the historical V2 interpretation');
  assert.ok(rubber.visualConstraints.some(fact => fact.value === 'unperforated black plastic'));
  assert.deepEqual(rubber.manufacturerClaims, []);
  assert.ok(Object.values(rubber.physicalProperties).every(property => property.value === null));
  assert.deepEqual(rubber.applications.verified, []);
  assert.deepEqual(rubber.verification, {
    identityStatus: 'registry_identity_retained_sample_sku_pending',
    appearanceStatus: 'photo_observed_uncalibrated',
    applicationStatus: 'needs_application_review',
    generationReady: false,
  });
});

test('DAISO Shoji V3 preserves diffuse translucency, separate photo-only finish and optional cultural context', () => {
  const id = 'daiso-shoji-paper-01';
  const paper = getMaterialProfileV2(id);
  const final = paper.finalVisualDefinition;
  assert.equal(paper.materialId, id);
  assert.equal(paper.schemaVersion, '2.0.0');
  assert.equal(paper.visualProfileVersion, 'V3');
  assert.equal(paper.profileStatus, 'frozen_for_offline_use');
  assert.equal(getMaterialById(id).supplier.name, 'DAISO');
  assert.equal(paper.category, 'Paper');
  assert.equal(getGenerationCandidateMaterials().length, 15);
  assert.equal(getGenerationCandidateMaterials().filter(material => material.id === id).length, 1);
  for (const otherId of ['natsusobiku-ametsuchi-01', 'wool-felt-01', 'acrylic-sheet-01']) {
    assert.notEqual(paper.materialId, getMaterialProfileV2(otherId).materialId);
  }
  assert.equal(getMaterialProfileV2('black-transparent-pvc-01').materialId,
    'black-transparent-pvc-01');
  assert.equal(final.appearance.split('\n\n').length, 8);
  assert.match(final.appearance, /^Soft warm off-white Japanese shoji paper/);
  assert.match(final.appearance, /faintly visible, fine, naturally irregular paper fibers/);
  assert.match(final.appearance, /translucent and light-diffusing rather than clearly transparent/);
  assert.match(final.appearance, /sharp outlines, fine details, and readable text should not remain clearly visible/);
  assert.match(final.appearance, /When backlit, the paper takes on a gentle luminous quality/);
  assert.match(final.confirmedCharacteristics.primaryColor, /Soft warm off-white with gentle ivory warmth/);
  assert.match(final.confirmedCharacteristics.colorLimits, /Not stark cool white, strongly yellow or brown/);
  assert.match(final.confirmedCharacteristics.translucency, /translucent, not clearly transparent/);
  assert.match(final.confirmedCharacteristics.visibilityThroughMaterial, /Blurred silhouettes/);
  assert.match(final.confirmedCharacteristics.touch, /Subtle fine paper-fiber sensation/);
  assert.match(final.confirmedCharacteristics.fiberDistribution, /without pronounced strands/);
  assert.ok(!Object.keys(final.confirmedCharacteristics).some(key => /finish|gloss|reflection/i.test(key)),
    'photo-only matte appearance must not become a dedicated user gloss confirmation');
  assert.equal(final.provenance.surfaceFinish.classification, 'photo_observation_reported_by_user');
  assert.equal(final.provenance.surfaceFinish.userGlossTestConfirmed, false);
  assert.deepEqual(final.provenance.surfaceFinish.sourceIds, ['final-v3-photo-review']);
  assert.match(final.provenance.surfaceFinish.description, /Visually matte/);
  assert.equal(paper.sources.find(source => source.id === 'final-v3-photo-review').type, 'research_handoff');
  assert.equal(paper.sources.find(source => source.id === 'final-v3-photo-review').verificationStatus, 'reported_pending_review');
  assert.equal(paper.sources.find(source => source.id === 'final-v3-user-confirmation').type, 'user_correction');
  assert.match(paper.sources.find(source => source.id === 'final-v3-user-confirmation').note,
    /Color A, Translucency B, Touch B and Fiber visibility B/);
  for (const entry of Object.values(final.provenance)) {
    assert.ok(entry.sourceIds.every(sourceId => paper.sources.some(source => source.id === sourceId)));
  }
  assert.equal(final.provenance.photoObservations.observations.length, 8);
  assert.match(final.provenance.photoObservations.note, /No original sample photo is mapped/);
  assert.match(final.provenance.lightBehavior.note, /differs from smoke-black transparent PVC/);
  assert.equal(final.culturalReference.mandatory, false);
  assert.equal(final.culturalReference.classification, 'cultural_and_design_reference');
  assert.match(final.culturalReference.canonical, /Traditional Japanese shoji screens/);
  assert.match(final.applicationGuidance, /Do not automatically add a display frame, wooden lattice or complete sliding door/);
  assert.equal(final.avoid.length, 21);
  assert.deepEqual(final.promptVisualConstraints, []);
  assert.equal(paper.referenceImages.filter(image => image.role === 'sample_photo').length, 0);
  assert.ok(paper.referenceImages.every(image => image.role === 'legacy_library_image' &&
    image.mappingStatus === 'retained_for_compatibility_not_sample_verification'));
  for (const field of ['colorDescription', 'texturePattern', 'surfaceFinish', 'translucency']) {
    assert.equal(paper.visual[field].value, null);
    assert.equal(paper.visual[field].verificationStatus, 'unknown');
  }
  assert.ok(Object.values(paper.physicalProperties).every(property => property.value === null));
  assert.ok(paper.manufacturerClaims.every(claim => claim.appliesToSample === false));
  assert.deepEqual(paper.applications.verified, []);
  assert.deepEqual(paper.verification, {
    identityStatus: 'user_confirmed_identity_or_form',
    appearanceStatus: 'needs_sample_verification',
    applicationStatus: 'needs_application_review',
    generationReady: false,
  });
});

test('camera labels and fixed prompt share the canonical material IDs', t => {
  t.mock.method(globalThis, 'fetch', () => {throw new Error('Real network calls are forbidden in this test.');});
  for (const material of getLibraryMaterials()) {
    const recognized = adaptTeachableMachinePredictions([{className: material.name, probability: 0.99}]);
    assert.equal(recognized.materialId, material.id);
  }
  const result = buildSpatialPrompt(prepareGenerationRequest({snapshot: snapshot()}).snapshot);
  assert.deepEqual(result.selectedMaterialIds, ['jute', 'oak-knotty-e190', 'wool-felt-01']);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});
