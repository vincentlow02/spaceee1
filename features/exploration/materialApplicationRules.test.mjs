import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {allocateMaterialApplications,formatMaterialApplicationPlan,inspectMaterialCandidate} from './materialApplicationRules.js';

const matrix=JSON.parse(await readFile(new URL('./materialSpaceRulesV1.json',import.meta.url),'utf8')).rules;
const ids=['jute','wool-felt-01','cork'];

test('conflicting locations and unknown bathroom wet zones require review',()=>{
  const rows=ids.map((id,i)=>({material_id:id,suitability:'strong',primary_candidates:['A chair seat'],secondary_candidates:[],detail_candidates:[],avoid:['Wet zones'],design_intent:`Material ${i}`}));
  const plan=allocateMaterialApplications('studio',rows);
  assert.equal(plan.materialAssignments.filter(x=>x.application).length,0);
  assert.equal(plan.status,'needs_manual_design_review');
  assert.equal(allocateMaterialApplications('bathroom',rows).materialAssignments.every(x=>x.application===null),true);
  assert.match(formatMaterialApplicationPlan(plan),/MATERIAL APPLICATION PLAN/);
});

test('living room and bedroom allocations are stable for every material ordering',()=>{
  const permutations=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const plans=[];
  for (const space of ['living-room','bedroom']) {
    const rows=ids.map(id=>matrix.find(row=>row.space_type===space && row.material_id===id));
    const expected=allocateMaterialApplications(space,rows);
    assert.equal(expected.status,'ready');
    for (const order of permutations) assert.deepEqual(allocateMaterialApplications(space,order.map(i=>rows[i])),expected);
    assert.equal(new Set(expected.materialAssignments.map(item=>item.application)).size,3);
    assert.ok(expected.materialAssignments.every(item=>! /sample|swatch/i.test(item.application)));
    plans.push(expected.materialAssignments.map(item=>item.application));
  }
  assert.notDeepEqual(plans[0],plans[1]);
});

test('same surface, unverified conditions and limited suitability require review',()=>{
  const make=(id,description,suitability='strong')=>({material_id:id,suitability,primary_candidates:[description],secondary_candidates:[],detail_candidates:[],avoid:[],design_intent:'test'});
  const duplicate=ids.map(id=>make(id,'A coherent sofa upholstery area'));
  assert.equal(allocateMaterialApplications('living-room',duplicate).status,'needs_manual_design_review');
  const conditional=[make(ids[0],'A wide seat cushion only if dry'),make(ids[1],'A coherent sofa upholstery area'),make(ids[2],'A cabinet door')];
  assert.equal(allocateMaterialApplications('living-room',conditional).status,'needs_manual_design_review');
  conditional[0]=make(ids[0],'A wide seat cushion','limited');
  assert.equal(allocateMaterialApplications('living-room',conditional).status,'needs_manual_design_review');
  assert.deepEqual(inspectMaterialCandidate('living-room',conditional[0],conditional[0].primary_candidates[0]),
    {application_type:null,semantic_mapping_pending:true,review_required:true});
});

test('application plan establishes placement priority while preserving identity and constraints',()=>{
  const rows=ids.map(id=>matrix.find(row=>row.space_type==='living-room' && row.material_id===id));
  const plan=allocateMaterialApplications('living-room',rows);
  const formatted=formatMaterialApplicationPlan(plan);
  assert.equal(plan.status,'ready');
  const byId=Object.fromEntries(plan.materialAssignments.map(item=>[item.materialId,item]));
  assert.match(byId['wool-felt-01'].application,/sofa upholstery/i);
  assert.match(byId.cork.application,/cabinet.*fascia/i);
  assert.match(byId.jute.application,/seat cushion/i);
  assert.match(formatted,/The assigned element determines where that material goes; it overrides earlier free-placement wording/);
  assert.match(formatted,/If that element is absent, create it in a natural position/);
  assert.match(formatted,/never substitute a sample board, loose tabletop sample, isolated block, swatch or small decorative patch/);
  assert.match(formatted,/Primary, Secondary and Detail applications all clearly visible and recognizable/);
  assert.match(formatted,/Keep doors, windows and circulation clear/);
  assert.match(formatted,/If an assignment conflicts with a constraint, do not reinterpret it; stop for manual review/);
  for (const item of plan.materialAssignments) {
    assert.ok(formatted.includes(`Material ID: ${item.materialId}`));
    assert.ok(formatted.includes(`Assigned Interior Element: ${item.application}`));
    assert.ok(formatted.includes(`Constraints: ${item.constraints.join('; ')}`));
  }
  const blocked=rows.map(row=>({...row,avoid:[...row.avoid,...row.primary_candidates,...row.secondary_candidates,...row.detail_candidates]}));
  assert.equal(allocateMaterialApplications('living-room',blocked).status,'needs_manual_design_review');
});
