import { getMaterialById } from '../../lib/materials/materials.js';

export const MATERIAL_RULE_VERSION = 'v1.0';

// Only explicit, unconditioned applications are classified automatically. More
// ambiguous proposals remain available in the source data for design review.
const categories=[
  ['cushion',/\b(?:seat cushion|cushion cover|cushion facing|cushion upholstery)\b/i],
  ['sofa_upholstery',/\bsofa upholstery\b/i],
  ['headboard',/\b(?:bed headboard|bedhead)\b/i],
  ['cabinet',/\b(?:cabinet|storage) (?:cladding|fascia)\b/i],
  ['cabinet',/\bcabinet or storage fascia\b/i],
  ['side_table',/\bside-table facing\b/i],
  ['wall',/\bwall upholstery panel\b/i],
  ['cabinet',/\bcabinet door\b/i],
  ['storage_tray',/\bstorage tray\b/i],
];
const unsafe=/\b(?:if|unless|where|only|verified|rated|certified|waterproof|fireproof|heat|hot|structural|load-bearing|sample|swatch|wet|splash|protected|dry|backed|backing|away from|outside|with suitable)\b/i;

export function classifyMaterialCandidate(spaceType,rule,description) {
  if (spaceType==='bathroom' || rule.suitability!=='strong' || unsafe.test(description)) return null;
  const keys=[...new Set(categories.filter(([,pattern])=>pattern.test(description)).map(([key])=>key))];
  if (keys.length!==1) return null;
  const avoid=rule.avoid.join(' ').toLowerCase();
  if (rule.avoid.some(item=>description.toLowerCase().includes(item.trim().toLowerCase()))) return null;
  const tokens={cushion:/\bcushion\b/,sofa_upholstery:/\bsofa\b/,headboard:/\b(?:headboard|bedhead)\b/,
    cabinet:/\bcabinet\b/,side_table:/\b(?:side.table|table)\b/,wall:/\bwall\b/,storage_tray:/\btray\b/};
  if (tokens[keys[0]].test(avoid)) return null;
  return keys[0];
}

export function inspectMaterialCandidate(spaceType,rule,description) {
  const applicationType=classifyMaterialCandidate(spaceType,rule,description);
  return {application_type:applicationType,semantic_mapping_pending:applicationType===null,
    review_required:applicationType===null};
}

export function allocateMaterialApplications(spaceType,rules) {
  const fields=[['primary_candidates',30],['secondary_candidates',20],['detail_candidates',10]];
  const sorted=[...rules].sort((a,b)=>a.material_id.localeCompare(b.material_id,'en'));
  const options=sorted.map(rule=>fields.flatMap(([field,score])=>rule[field].map(description=>({
    rule,description,key:inspectMaterialCandidate(spaceType,rule,description).application_type,score,
  })).filter(item=>item.key)));
  const combinations=[];
  for (const a of options[0] || []) for (const b of options[1] || []) for (const c of options[2] || []) {
    const items=[a,b,c];
    if (new Set(items.map(item=>item.key)).size!==3 || !items.some(item=>item.score===30)) continue;
    combinations.push(items);
  }
  const visualWeight={sofa_upholstery:5,headboard:4,cabinet:3,side_table:2,wall:2,cushion:1,storage_tray:0};
  const total=items=>items.reduce((sum,item)=>sum+item.score+visualWeight[item.key],0);
  combinations.sort((a,b)=>total(b)-total(a) ||
    a.map(x=>x.description).join('|').localeCompare(b.map(x=>x.description).join('|'),'en'));
  const chosen=combinations[0]?.sort((a,b)=>(b.score+visualWeight[b.key])-(a.score+visualWeight[a.key]) || a.rule.material_id.localeCompare(b.rule.material_id,'en'));
  const assignments=(chosen || sorted.map(rule=>({rule,description:null}))).map(({rule,description},index)=>({
    materialId:rule.material_id,materialName:getMaterialById(rule.material_id).name,role:['Primary','Secondary','Detail'][index],
    application:description,guidance:rule.design_intent,constraints:rule.avoid,
    status:description ? 'candidate' : 'needs_manual_design_review',
  }));
  return {ruleVersion:MATERIAL_RULE_VERSION,spaceType,materialAssignments:assignments,
    status:chosen ? 'ready' : 'needs_manual_design_review'};
}

export function formatMaterialApplicationPlan(plan) {
  return ['MATERIAL APPLICATION PLAN',
    'APPLICATION PRIORITY: Treat every assigned element below as required. Preserve each material identity, including its real color, texture, gloss, reflectance and surface structure described in MATERIALS. The assigned element determines where that material goes; it overrides earlier free-placement wording. Never move it to an unrelated surface.',
    'FUNCTIONAL INTEGRATION: Apply each material to the complete functional furniture or architectural element named below. If that element is absent, create it in a natural position. A material must form the named upholstery, cushion, cabinet fascia or other usable surface; never substitute a sample board, loose tabletop sample, isolated block, swatch or small decorative patch.',
    'VISUAL READABILITY: Make Primary, Secondary and Detail applications all clearly visible and recognizable. Detail is still required; do not omit or hide it. Preserve the material-specific colors, textures, gloss and surface structures from MATERIALS.',
    'SPATIAL FIT: Keep doors, windows and circulation clear. Freely design furniture form, supporting details, layout, lighting, composition and atmosphere around the assigned applications. Preserve every constraint below. Do not imply unverified water, fire, heat or structural resistance. If an assignment conflicts with a constraint, do not reinterpret it; stop for manual review.',
    ...plan.materialAssignments.map(item=>[
    `Material ID: ${item.materialId}`,
    `Material Name: ${item.materialName}`,
    `Assigned Role: ${item.role}`,
    `Assigned Interior Element: ${item.application}`,
    `Application Guidance: ${item.guidance}`,
    `Constraints: ${item.constraints.join('; ')}`,
  ].join('\n'))].join('\n\n');
}
