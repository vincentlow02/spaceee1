import test from 'node:test';
import assert from 'node:assert/strict';
import { MaterialSnapshotSchema, validateMaterialSnapshot } from './generationDataContract.js';

const ids = ['natural-rubber-01', 'bamboo-slat-01', 'wool-felt-01'];

function snapshot(materialIds = ids) {
  return {
    sessionId: 'p1-test', createdAt: '2026-10-25T00:00:00.000Z', status: 'captured',
    materials: materialIds.map((materialId, index) => ({
      position: index + 1, priority: index + 1, materialId, confidence: 0.9 - index * 0.1,
    })),
  };
}

const codes = result => result.issues.map(item => item.code);

test('normalizes the real snapshot shape while preserving ID, position and selection order', () => {
  const input = snapshot();
  input.materials[0].clientMaterial = { name: 'forged', possibleApplications: ['load-bearing structure'] };
  input.materials[1].confidence = Number.NaN;
  const result = validateMaterialSnapshot(input);
  assert.equal(result.ok, true);
  assert.equal(MaterialSnapshotSchema.safeParse(result.snapshot).success, true);
  assert.deepEqual(result.snapshot.materials.map(item => item.materialId), ids);
  assert.deepEqual(result.snapshot.materials.map(item => item.position), [1, 2, 3]);
  assert.equal(result.snapshot.materials[1].confidence, 0);
  assert.equal('clientMaterial' in result.snapshot.materials[0], false);
  assert.equal(Object.isFrozen(result.snapshot.materials[0]), true);
});

test('keeps legacy snapshot ordering and optional metadata defaults', () => {
  const input = snapshot();
  input.materials = [input.materials[2], input.materials[0], input.materials[1]];
  delete input.sessionId;
  delete input.createdAt;
  const result = validateMaterialSnapshot(input);
  assert.equal(result.ok, true);
  assert.deepEqual(result.snapshot.materials.map(item => item.position), [3, 1, 2]);
  assert.deepEqual(result.snapshot.materials.map(item => item.materialId), [ids[2], ids[0], ids[1]]);
  assert.equal(result.snapshot.sessionId, 'unspecified-session');
  assert.equal(result.snapshot.createdAt, null);
});

test('rejects malformed, missing, duplicate, unknown and misplaced snapshot materials with paths', () => {
  assert.equal(codes(validateMaterialSnapshot(null))[0], 'INVALID_STRUCTURE');
  assert.ok(codes(validateMaterialSnapshot({ ...snapshot(), materials: snapshot().materials.slice(0, 2) })).includes('MISSING_MATERIAL'));
  const duplicate = snapshot([ids[0], ids[0], ids[2]]);
  assert.deepEqual(codes(validateMaterialSnapshot(duplicate)), ['DUPLICATE_MATERIAL_ID']);
  const unknown = snapshot([ids[0], 'unregistered-material', ids[2]]);
  const unknownResult = validateMaterialSnapshot(unknown);
  assert.deepEqual(codes(unknownResult), ['UNKNOWN_MATERIAL_ID']);
  assert.deepEqual(unknownResult.issues[0].path, ['materials', 1, 'materialId']);
  const misplaced = snapshot();
  misplaced.materials[2].priority = 1;
  assert.ok(codes(validateMaterialSnapshot(misplaced)).includes('INVALID_PRIORITY'));
});
