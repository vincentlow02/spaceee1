import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  MATERIALS, getMaterialById, getMaterialProfileV2, getGenerationCandidateMaterials,
  getLibraryMaterials, isGenerationCandidateMaterial, resolveMaterial,
} from './materials.js';
import { emptyMaterialSelection, selectLibraryMaterial } from '../../features/materials/materialSelectionState.js';
import { prepareGenerationRequest } from '../../features/exploration/generationRequest.js';

const stagingUrl = new URL('../../docs/materials/staging/sekaido-silver-metallic-01.v3.json', import.meta.url);
const stage = JSON.parse(await readFile(stagingUrl, 'utf8'));
const id = 'sekaido-silver-metallic-01';
const profile = stage.profile;

test('independent Sekaido profile is registered without enabling production generation', () => {
  assert.equal(profile.materialId, id);
  assert.match(id, /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/);
  assert.equal(profile.sourceMaterialId, id);
  assert.equal(profile.name, 'Sekaido Silver Metallic Finish');
  assert.equal(profile.category, 'Silver reflective metallic-effect material');
  assert.equal(stage.stagingStatus, 'registered_v3_source');
  assert.equal(stage.runtimeRegistered, true);
  assert.equal(stage.productionSelectionEnabled, true);
  assert.equal(stage.sendable, false);
  assert.deepEqual(stage.identityCorrection.independentFrom, ['acrylic-sheet-01']);
  assert.match(stage.identityCorrection.statement, /independent material/);
  assert.equal(getMaterialById(id).name, 'Sekaido Silver Metallic Finish');
  assert.equal(getMaterialProfileV2(id).materialId, id);
  assert.equal(resolveMaterial(id).id, id);
  assert.equal(isGenerationCandidateMaterial(id), true);
  assert.equal(Object.keys(MATERIALS).length, 15, 'keep the active Registry at 15 materials');
  assert.equal(getGenerationCandidateMaterials().length, 15);
  assert.equal(getLibraryMaterials().length, 15);
  assert.ok(getLibraryMaterials().some(material => material.id === id));
  const empty = emptyMaterialSelection();
  assert.equal(selectLibraryMaterial(empty, 1, id)[0].materialId, id);
  assert.equal(getMaterialProfileV2(id).verification.generationReady, false);
});

test('staged silver V3 preserves the approved appearance while leaving substrate and performance unresolved', () => {
  assert.equal(profile.schemaVersion, '2.0.0');
  assert.equal(profile.visualProfileVersion, 'V3');
  assert.equal(profile.profileStatus, 'frozen_for_offline_use');
  const final = profile.finalVisualDefinition;
  assert.equal(final.appearance, [
    'Neutral silver-gray metallic-looking surface with a smooth, flat, uniform reflective appearance.',
    'The surface produces pronounced silvery highlights and visible but softly blurred environmental reflections rather than sharply defined mirror images.',
    'The surface is exceptionally smooth to the touch, with little to no perceptible tactile relief.',
    'There is no intentional brushed grain, directional hairline pattern, embossing, or granular roughness.',
    'Fine scratches visible on the original sample are incidental handling marks, not intrinsic material texture.',
    'The material should read as a realistic reflective silver metallic-effect surface without becoming a perfect chrome mirror or matte gray paint.',
  ].join('\n\n'));
  assert.equal(final.compactPromptBlock,
    'Neutral silver-gray metallic-effect surface with pronounced silvery highlights and visible but softly blurred environmental reflections. Exceptionally smooth and flat, without intentional brushed grain or tactile roughness. Preserve realistic reflective metallic appearance without perfect chrome mirror clarity, glitter, permanent scratches, or matte gray paint.');
  assert.equal(final.confirmedCharacteristics.primaryColor, 'Neutral silver-gray');
  assert.match(final.confirmedCharacteristics.reflection, /softly blurred/);
  assert.match(final.confirmedCharacteristics.surfaceTexture, /incidental scratches, not intentional brushing/);
  assert.match(final.confirmedCharacteristics.touch, /Exceptionally smooth/);
  assert.doesNotMatch(final.compactPromptBlock, /aluminum|stainless|chrome-plated|metallized|PMMA|PVC|verified/i);
  assert.deepEqual(final.promptVisualConstraints, []);
  assert.equal(profile.materialFamily, null);
  assert.ok(Object.values(stage.unverifiedIdentity).every(value => value === null));
  assert.equal(profile.verification.identityStatus, 'unresolved_sample_identity');
  assert.equal(profile.verification.appearanceStatus, 'needs_sample_verification');
  assert.equal(profile.verification.applicationStatus, 'needs_application_review');
  assert.equal(profile.verification.generationReady, false);
  assert.deepEqual(profile.applications.verified, []);
  assert.deepEqual(profile.manufacturerClaims, []);
  assert.ok(Object.values(profile.physicalProperties).every(fact => fact.value === null && fact.evidenceType === 'unknown'));
  assert.equal(profile.visual.textureScale.measuredMm.value, null);
});

test('staging distinguishes confirmed purchase and appearance from reported photos and unassigned archives', async () => {
  assert.equal(stage.purchaseSource.value, 'Sekaido（世界堂）');
  assert.equal(stage.purchaseSource.role, 'purchase_source_not_manufacturer');
  assert.equal(stage.purchaseSource.evidenceType, 'user_confirmed');
  const sourceIds = new Set(profile.sources.map(source => source.id));
  function checkSources(value) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value.sourceIds)) assert.ok(value.sourceIds.every(sourceId => sourceIds.has(sourceId)));
    if (Object.hasOwn(value, 'evidenceType')) {
      if (value.value === null) assert.equal(value.evidenceType, 'unknown');
      else assert.ok(value.sourceIds.length);
    }
    for (const child of Object.values(value)) checkSources(child);
  }
  checkSources(stage);
  assert.equal(profile.sources.find(source => source.id === 'independent-material-user-correction').type, 'user_correction');
  assert.equal(profile.sources.find(source => source.id === 'prior-silver-visual-review').type, 'research_handoff');
  assert.equal(profile.finalVisualDefinition.provenance.photoObservations.classification, 'photo_observation_reported_by_user');
  assert.ok(profile.sources.every(source => source.type !== 'sample_photo' && source.type !== 'manufacturer_document'));
  assert.deepEqual(profile.referenceImages, []);
  assert.equal(stage.imageEvidenceReview.mappingStatus, 'unconfirmed_for_new_material');
  for (const archive of stage.imageEvidenceReview.retainedUnassignedArchives) {
    assert.equal(archive.role, 'unassigned_archive');
    assert.equal(archive.assignedToMaterialId, null);
    assert.match(archive.src, /^\/materials\/reference-samples\/[\w.-]+\.jpeg$/);
    const bytes = await readFile(new URL(`../../public${archive.src}`, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), archive.sha256);
  }
  assert.ok(stage.imageEvidenceReview.retainedUnassignedArchives.every(archive => archive.assignedToMaterialId === null));
});

test('fixed generation preserves existing Sekaido registry identity without mutating evidence', async t => {
  t.mock.method(globalThis, 'fetch', () => {throw new Error('No network or paid AI is permitted.');});
  const before = JSON.stringify(MATERIALS);
  const selectedMaterialIds = [id, 'natural-rubber-01', 'natsusobiku-ametsuchi-01'];
  const snapshot = {status: 'captured', sessionId: 'staging-isolation-test', materials:
    selectedMaterialIds.map((materialId, index) => ({materialId, position: index + 1, priority: index + 1}))};
  assert.doesNotThrow(() => prepareGenerationRequest({snapshot}));
  assert.equal(getMaterialById('koeido-al-03'), null);
  assert.equal(getMaterialProfileV2('koeido-al-03'), null);
  assert.equal(getMaterialById('koeido-eb-02'), null);
  assert.equal(getMaterialProfileV2('acrylic-sheet-01').finishVariants.length, 4);
  assert.equal(JSON.stringify(MATERIALS), before);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});
