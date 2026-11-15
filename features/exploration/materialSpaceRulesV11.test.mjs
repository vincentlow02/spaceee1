import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {getGenerationCandidateMaterials} from '../../lib/materials/materials.js';
import {SPACE_TYPES} from './spaceTypes.js';

const read=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
test('V1.1 preserves all source rules and marks unverified candidates for review',async()=>{
  const original=await read('./materialSpaceRulesV1.json');
  const structured=await read('./materialSpaceRulesV11.json');
  assert.equal(structured.metadata.rule_version,'v1.1');
  assert.equal(structured.rules.length,90);
  const ids=new Set(getGenerationCandidateMaterials().map(item=>item.id));
  const spaces=new Set(SPACE_TYPES.map(item=>item.id));
  const pairs=new Set();
  for (const rule of structured.rules) {
    assert.ok(ids.has(rule.material_id)); assert.ok(spaces.has(rule.space_type));
    const key=`${rule.space_type}:${rule.material_id}`; assert.ok(!pairs.has(key)); pairs.add(key);
    const source=original.rules.find(item=>item.material_id===rule.material_id && item.space_type===rule.space_type);
    assert.equal(rule.design_intent,source.design_intent);
    assert.deepEqual(rule.avoid,source.avoid);
    assert.equal(rule.physical_verified,false); assert.equal(rule.is_enabled,false);
    for (const field of ['primary_candidates','secondary_candidates','detail_candidates']) {
      assert.deepEqual(rule[field],source[field]);
      assert.deepEqual(rule.candidates.filter(candidate=>candidate.source_field===field).map(candidate=>candidate.description),source[field]);
    }
    for (const candidate of rule.candidates) {
      assert.equal(candidate.review_required,true);
      assert.deepEqual(candidate.prohibited_conditions,source.avoid);
      assert.ok(Array.isArray(candidate.required_conditions));
      assert.equal(Boolean(candidate.parent_element_id),Boolean(candidate.surface_id));
      if (candidate.surface_id) assert.ok(candidate.surface_id.startsWith(`${rule.space_type}.`));
    }
  }
  assert.equal(pairs.size,ids.size*spaces.size);
});
