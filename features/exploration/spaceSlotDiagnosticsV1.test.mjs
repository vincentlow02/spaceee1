import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SPACE_SLOT_REGISTRY_V1, SPACE_SLOT_REGISTRY_V1_ORIGINAL, SPACE_SLOT_MIGRATION_V1, SLOT_MAPPING_STATUSES_V1} from './spaceSlotRegistryV1.mjs';
import {buildCandidateSlotMapV1, fingerprintCandidateSource} from './buildSpaceSlotCandidateMapV1.mjs';
import {auditCandidateMapV1, MATERIAL_COMBINATIONS_V1, MATERIAL_IDS_V1, SPACE_TYPES_V1} from './spaceSlotDiagnosticsV1.mjs';
import {MATERIALS} from '../../lib/materials/materials.js';

const rules = JSON.parse(await readFile(new URL('./materialSpaceRulesV1.json', import.meta.url), 'utf8')).rules;
const structured = JSON.parse(await readFile(new URL('./materialSpaceRulesV11.json', import.meta.url), 'utf8')).rules;
const mapFile = JSON.parse(await readFile(new URL('./materialCandidateSlotMapV1.json', import.meta.url), 'utf8'));

test('registry covers six spaces with stable complete slot fields', () => {
  assert.equal(SPACE_TYPES_V1.length, 6);
  assert.equal(SPACE_SLOT_REGISTRY_V1.slots.length, 37);
  const expected = {'living-room':8, bedroom:7, 'tea-room':6, 'personal-lounge':7, studio:6, bathroom:3};
  for (const space of SPACE_TYPES_V1) assert.equal(SPACE_SLOT_REGISTRY_V1.slots.filter(slot => slot.spaceType === space).length, expected[space]);
  assert.equal(new Set(SPACE_SLOT_REGISTRY_V1.slots.map(slot => slot.slotId)).size, 37);
  for (const slot of SPACE_SLOT_REGISTRY_V1.slots) {
    for (const key of ['slotId','spaceType','furnitureOrSurface','applicationSurface','allowedMaterialCategories','forbiddenConditions','approximateVisualProminence','spatialZone','compatibilityConstraints','conflictKey']) assert.ok(slot[key] !== undefined, `${slot.slotId} missing ${key}`);
    assert.ok(slot.compatibilityConstraints.includes('category_match_is_not_application_permission'));
  }
});

test('Bathroom wet-zone, ceiling, load, heat, and overhead uses remain gated', () => {
  const bathroom = SPACE_SLOT_REGISTRY_V1.slots.filter(slot => slot.spaceType === 'bathroom');
  const tub = bathroom.find(slot => slot.slotId.endsWith('.tub_apron.outer_facing'));
  assert.ok(bathroom.every(slot => slot.designStatus === 'needs_review' && slot.automaticAllocationAllowed === false));
  assert.equal(SPACE_SLOT_MIGRATION_V1['bathroom.floor.finish'].action, 'retire');
  assert.ok(tub.compatibilityConstraints.includes('manual review required for every use'));
  assert.ok(SPACE_SLOT_REGISTRY_V1.slots.filter(slot => slot.slotId.includes('table.top')).every(slot => slot.compatibilityConstraints.some(value => /heat or liquid|heat/.test(value))));
});

test('same furniture can expose separate surfaces with separate conflict keys', () => {
  const sofa = SPACE_SLOT_REGISTRY_V1.slots.find(slot => slot.slotId === 'living-room.sofa.main_upholstery');
  const cushion = SPACE_SLOT_REGISTRY_V1.slots.find(slot => slot.slotId === 'living-room.sofa.independent_cushion');
  assert.equal(sofa.parentElementId, cushion.parentElementId);
  assert.notEqual(sofa.conflictKey, cushion.conflictKey);
  assert.equal(sofa.coexistence, 'exclusive_on_same_conflict_key');
  assert.equal(cushion.coexistence, 'may_coexist_with_sofa_main_upholstery');
});

test('mapping draft covers all 420 candidates and never approves automatic suggestions', () => {
  const built = buildCandidateSlotMapV1(structured);
  assert.equal(MATERIAL_IDS_V1.length, 15);
  assert.deepEqual([...MATERIAL_IDS_V1].sort(), Object.keys(MATERIALS).sort());
  assert.equal(MATERIAL_COMBINATIONS_V1.length, 455);
  assert.equal(rules.length, 90);
  assert.equal(built.candidateCount, 420);
  assert.deepEqual(SLOT_MAPPING_STATUSES_V1, ['unmapped','needs_review','approved','rejected']);
  assert.equal(built.entries.filter(row => row.reviewStatus === 'approved').length, 0);
  assert.ok(built.entries.every(row => row.reviewRequired));
  assert.equal(new Set(built.entries.map(row => row.candidateId)).size, built.entries.length);
  assert.deepEqual(built.entries.map(row => row.sourceFingerprint), mapFile.entries.map(row => row.sourceFingerprint));
});

test('all original slot IDs have traceable migration records and history remains intact', () => {
  assert.equal(SPACE_SLOT_REGISTRY_V1_ORIGINAL.slots.length, 60);
  for (const slot of SPACE_SLOT_REGISTRY_V1_ORIGINAL.slots) {
    const migration = SPACE_SLOT_MIGRATION_V1[slot.slotId];
    assert.ok(migration);
    if (migration.targetSlotId) assert.ok(SPACE_SLOT_REGISTRY_V1.slots.some(active => active.slotId === migration.targetSlotId));
  }
  assert.equal(mapFile.entries.length, 420);
  assert.equal(SPACE_SLOT_MIGRATION_V1['tea-room.seating.independent_cushion'].targetSlotId, 'tea-room.seating.main_surface');
  assert.ok(SPACE_SLOT_REGISTRY_V1.slots.every(slot => !slot.automaticAllocationAllowed));
});

test('even approved candidate labels cannot bypass unresolved slot safety or Bathroom restrictions', () => {
  const approvedMap = {...mapFile, entries:mapFile.entries.map(row => ({...row, reviewStatus:'approved'}))};
  const keys = structured.map(rule => `${rule.material_id}|${rule.space_type}`);
  const diag = auditCandidateMapV1({rules:structured, candidateMap:approvedMap, enabledRuleKeys:keys});
  assert.equal(diag.runtime.formalRuntimeCombinations, 0);
  assert.equal(diag.design.perSpaceCombinations.bathroom.formalRuntimeEnabled, 0);
});

test('Living Room audit contains all 15 valid material IDs and no Suiren', () => {
  const living = structured.filter(rule => rule.space_type === 'living-room');
  assert.equal(living.length, 15);
  assert.deepEqual(new Set(living.map(rule => rule.material_id)), new Set(MATERIAL_IDS_V1));
  assert.ok(!living.some(rule => /suiren/i.test(rule.material_id)));
  assert.equal(mapFile.entries.filter(row => row.spaceType === 'living-room').length, 75);
});

test('source fingerprint changes when source text, avoid, or suitability changes', () => {
  const rule = structured[0];
  const candidate = rule.candidates[0];
  const original = fingerprintCandidateSource(rule, candidate);
  assert.notEqual(fingerprintCandidateSource({...rule, suitability:'limited'}, candidate), original);
  assert.notEqual(fingerprintCandidateSource({...rule, avoid:[...rule.avoid, 'new restriction']}, candidate), original);
  assert.notEqual(fingerprintCandidateSource(rule, {...candidate, description:candidate.description + ' revised'}), original);
});

test('diagnostics separate design suggestions from formal runtime approval', () => {
  const diag = auditCandidateMapV1({rules:structured, candidateMap: mapFile, enabledRuleKeys:['jute|living-room','wool-felt-01|living-room','cork|living-room']});
  assert.equal(Object.values(diag.design.perSpaceCombinations).reduce((sum, row) => sum + row.total, 0), 2730);
  assert.equal(diag.design.candidateCount, 420);
  assert.equal(diag.runtime.approvedCandidates, 0);
  assert.equal(diag.runtime.formalRuntimeCombinations, 0);
  assert.equal(diag.runtime.enabledRuleCount, 3);
  assert.equal(diag.runtime.allProposalsRequireReview, true);
  assert.equal(diag.design.rulesBySuitability.strong + diag.design.rulesBySuitability.conditional + diag.design.rulesBySuitability.limited, 90);
});

test('diagnostics flag stale mapping fingerprints after source rule changes', () => {
  const changedRules = structured.map((rule, index) => index ? rule : {...rule, avoid:[...rule.avoid, 'new source restriction']});
  const diag = auditCandidateMapV1({rules: changedRules, candidateMap: mapFile});
  assert.ok(diag.design.candidateMappingBySpace['living-room'].staleFingerprint > 0);
  assert.ok(Object.values(diag.design.perSpaceCombinations).every(row => row.total === 455));
});
