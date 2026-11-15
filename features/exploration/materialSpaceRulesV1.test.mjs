import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {getGenerationCandidateMaterials} from '../../lib/materials/materials.js';
import {SPACE_TYPES} from './spaceTypes.js';

test('material space matrix contains all canonical pairs as unverified disabled candidates',async()=>{
  const {metadata,rules}=JSON.parse(await readFile(new URL('./materialSpaceRulesV1.json',import.meta.url),'utf8'));
  const materials=getGenerationCandidateMaterials().map(material=>material.id);
  const spaces=SPACE_TYPES.map(space=>space.id);
  assert.equal(metadata.rule_version,'v1.0');
  assert.equal(metadata.material_count,15);
  assert.equal(metadata.rule_count,90);
  assert.equal(materials.length,15);
  assert.equal(spaces.length,6);
  assert.equal(rules.length,90);
  const pairs=new Set();
  for (const rule of rules) {
    assert.ok(materials.includes(rule.material_id));
    assert.ok(spaces.includes(rule.space_type));
    assert.equal(rule.rule_version,'v1.0');
    assert.equal(rule.is_enabled,false);
    assert.equal(rule.physical_verified,false);
    const key=`${rule.space_type}:${rule.material_id}`;
    assert.ok(!pairs.has(key));
    pairs.add(key);
    for (const field of ['primary_candidates','secondary_candidates','detail_candidates','avoid']) {
      assert.ok(Array.isArray(rule[field]));
    }
  }
  for (const space of spaces) for (const material of materials) assert.ok(pairs.has(`${space}:${material}`));
});
