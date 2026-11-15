import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {LIVING_ROOM_COMPOSITION_V1,LIVING_ROOM_COMPOSITION_V1_SHA256} from './livingRoomCompositionV1.js';
import {
  resolveLivingRoomCompositionV1,validateLivingRoomCompositionPlan,loadApprovedCompositionReferenceImages,
  validateLivingRoomCompositionBase,LIVING_ROOM_COMPOSITION_V1_IMAGE_ORDER,
  orderCompositionMaterialsById,
} from './livingRoomCompositionStrategy.js';
import {buildSpatialPrompt} from './promptGeneration.js';
import {GENERATION_REFERENCE_IMAGES} from './generationReferenceImages.js';

const materials=['jute','wool-felt-01','cork'].map((materialId,index)=>({materialId,position:index+1,priority:index+1,confidence:1}));
const snapshot={spaceType:'living-room',sessionId:'test',createdAt:null,status:'captured',referenceMode:'B',materials};
const validPlan={status:'ready',ruleVersion:'v1.0',spaceType:'living-room',materialAssignments:[
  {materialId:'jute',role:'Detail',application:'A wide black woven seat cushion',guidance:'Cushion remains functional.',constraints:['Avoid wet zone']},
  {materialId:'cork',role:'Secondary',application:'A broad cork-finish cabinet fascia',guidance:'Use functional storage.',constraints:['Avoid loose sample']},
  {materialId:'wool-felt-01',role:'Primary',application:'A coherent sofa upholstery area',guidance:'Show visible fibers.',constraints:['Avoid wet floor']},
]};

test('Composition V1 source matches accepted prompt SHA-256 exactly',()=>{
  assert.equal(createHash('sha256').update(LIVING_ROOM_COMPOSITION_V1).digest('hex'),LIVING_ROOM_COMPOSITION_V1_SHA256);
  assert.equal(LIVING_ROOM_COMPOSITION_V1_SHA256,'5710ca173835f7c32d98fff57124a5b73ceea0a322834cd8e1e4cf6684891a5b');
});

test('strategy is default-off and scoped by space plus Material IDs independent of order',()=>{
  assert.equal(resolveLivingRoomCompositionV1(snapshot)?.id,undefined);
  const strategy=resolveLivingRoomCompositionV1(snapshot,{enabled:true,referenceMode:'B'});
  assert.equal(strategy.id,'living-room-composition-v1');
  assert.deepEqual(strategy.materialImageOrder,LIVING_ROOM_COMPOSITION_V1_IMAGE_ORDER);
  assert.deepEqual(orderCompositionMaterialsById([...materials].reverse()).map(item=>item.materialId),['jute','wool-felt-01','cork']);
  const reversed={...snapshot,materials:[...materials].reverse()};
  assert.equal(resolveLivingRoomCompositionV1(reversed,{enabled:true,referenceMode:'B'}).id,strategy.id);
  assert.equal(resolveLivingRoomCompositionV1({...snapshot,spaceType:'bedroom'},{enabled:true,referenceMode:'B'}),null);
  assert.equal(resolveLivingRoomCompositionV1({...snapshot,materials:[...materials.slice(0,2),{...materials[2],materialId:'oak-knotty-e190'}]},{enabled:true,referenceMode:'B'}),null);
});

test('Composition V1 returns exact accepted prompt without old prompt layers or material blocks',()=>{
  const result=buildSpatialPrompt(snapshot,{referenceMode:'B',generationStrategy:{id:'living-room-composition-v1'}});
  assert.equal(result.prompt,LIVING_ROOM_COMPOSITION_V1);
  assert.equal(result.promptVersion,'living-room-composition-v1');
  assert.deepEqual(result.materialPromptBlocks,[]);
  assert.doesNotMatch(result.prompt,/LIVING ROOM DESIGN TASK|MATERIAL APPLICATION PLAN|MATERIAL-DRIVEN ATMOSPHERE|COMPLETE SPACE TRANSFORMATION/i);
});

test('database plan is checked by Material ID and intended element, not input order',()=>{
  assert.equal(validateLivingRoomCompositionPlan(validPlan),true);
  assert.equal(validateLivingRoomCompositionPlan({...validPlan,materialAssignments:[...validPlan.materialAssignments].reverse()}),true);
  const conflicting={...validPlan,materialAssignments:validPlan.materialAssignments.map(item=>item.materialId==='cork'?{...item,application:'A loose cork sample on a table'}:item)};
  assert.equal(validateLivingRoomCompositionPlan(conflicting),false);
  assert.equal(validateLivingRoomCompositionPlan({...validPlan,materialAssignments:validPlan.materialAssignments.map(item=>item.materialId==='jute'?{...item,application:'A wall finish'}:item)}),false);
});

test('designer-approved Composition references load in stable ID order with verified original bytes',async()=>{
  const images=await loadApprovedCompositionReferenceImages([...materials].reverse());
  assert.equal(images.length,3);
  for(const [index,materialId] of LIVING_ROOM_COMPOSITION_V1_IMAGE_ORDER.entries()){
    const entry=GENERATION_REFERENCE_IMAGES[materialId];
    assert.equal(entry.compositionV1Approved,true);
    assert.equal(entry.approvalSource,'designer_confirmation');
    assert.equal(entry.compositionV1ApprovalScope,'living-room-composition-v1-generation-pilot');
    const [mime,encoded]=images[index].match(/^data:(image\/(?:png|jpeg));base64,(.+)$/).slice(1);
    const bytes=Buffer.from(encoded,'base64');
    assert.equal(mime,entry.mime);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
    if(materialId==='jute'){
      assert.equal(entry.sourceKind,'ai-generated-texture');
      assert.equal(entry.physicalEvidence,undefined);
    }
  }
});

test('Composition V1 base still matches the accepted Living Room file and SHA-256',async()=>{
  const strategy=resolveLivingRoomCompositionV1(snapshot,{enabled:true,referenceMode:'B'});
  assert.equal(await validateLivingRoomCompositionBase(strategy),true);
  await assert.rejects(validateLivingRoomCompositionBase({...strategy,baseImageSha256:'0'.repeat(64)}),{code:'COMPOSITION_V1_BASE_MISMATCH'});
});
