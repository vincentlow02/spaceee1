import {LIVING_ROOM_COMPOSITION_V1_SHA256,LIVING_ROOM_COMPOSITION_V1_VERSION} from './livingRoomCompositionV1.js';
import {GENERATION_REFERENCE_IMAGES,loadGenerationReferenceImages} from './generationReferenceImages.js';
import {loadSpaceBaseImageWithMetadata} from '../../lib/spaceBaseImageCore.js';

export const LIVING_ROOM_COMPOSITION_V1_MATERIAL_IDS=Object.freeze(['cork','jute','wool-felt-01']);
export const LIVING_ROOM_COMPOSITION_V1_IMAGE_ORDER=Object.freeze(['jute','wool-felt-01','cork']);
export const LIVING_ROOM_COMPOSITION_V1_BASE_SHA256='f07ece00e360e6065f679b1eac9b7ae98d34da6252e7a5794810c36932aae26d';
export const LIVING_ROOM_COMPOSITION_V1_QWEN_PARAMETERS=Object.freeze({n:1,size:'1536*1024',prompt_extend:false,watermark:false});

export function resolveLivingRoomCompositionV1(snapshot,{enabled=false,referenceMode='A'}={}) {
  const ids=snapshot?.materials?.map(material=>material.materialId).sort();
  const matches=snapshot?.spaceType==='living-room' && ids?.length===3 &&
    ids.every((id,index)=>id===LIVING_ROOM_COMPOSITION_V1_MATERIAL_IDS[index]);
  if (!enabled || !matches) return null;
  if (referenceMode!=='B') {
    throw Object.assign(new Error('Composition V1 requires four-image Mode B.'),{code:'COMPOSITION_V1_MODE_B_REQUIRED'});
  }
  return Object.freeze({
    id:LIVING_ROOM_COMPOSITION_V1_VERSION,
    strategyVersion:'living-room-composition-strategy-v1',
    promptVersion:LIVING_ROOM_COMPOSITION_V1_VERSION,
    promptSha256:LIVING_ROOM_COMPOSITION_V1_SHA256,
    baseImage:'/images/space-bases/livingroom-neutral.png',
    baseImageSha256:LIVING_ROOM_COMPOSITION_V1_BASE_SHA256,
    materialIds:LIVING_ROOM_COMPOSITION_V1_MATERIAL_IDS,
    materialImageOrder:LIVING_ROOM_COMPOSITION_V1_IMAGE_ORDER,
    qwenModel:'qwen-image-2.1-turbo',
    qwenParameters:LIVING_ROOM_COMPOSITION_V1_QWEN_PARAMETERS,
  });
}

const TARGETS=Object.freeze({
  'wool-felt-01':{role:'Primary',test:/\bsofa\b/i,application:/\bupholstery\b/i},
  cork:{role:'Secondary',test:/\b(cabinet|storage)\b/i,application:/\b(fascia|surface|finish)\b/i},
  jute:{role:'Detail',test:/\b(cushion|seat)\b/i,application:/\b(cushion|upholstery|woven)\b/i},
});

/** Validate database-derived plan by stable material identity; never alter its assignments. */
export function validateLivingRoomCompositionPlan(plan) {
  if (plan?.status!=='ready' || !Array.isArray(plan.materialAssignments) ||
      plan.materialAssignments.length!==3 || plan.ruleVersion!=='v1.0' || plan.spaceType!=='living-room') return false;
  const assignments=new Map(plan.materialAssignments.map(item=>[item.materialId,item]));
  if (assignments.size!==3) return false;
  return Object.entries(TARGETS).every(([materialId,target])=>{
    const item=assignments.get(materialId);
    return item?.role===target.role && target.test.test(item?.application || '') &&
      target.application.test(item?.application || '');
  });
}

export async function loadApprovedCompositionReferenceImages(materials,options) {
  const ids=materials?.map(material=>material.materialId).sort();
  if (!ids || ids.length!==3 || ids.some((id,index)=>id!==LIVING_ROOM_COMPOSITION_V1_MATERIAL_IDS[index]) ||
      ids.some(id=>GENERATION_REFERENCE_IMAGES[id]?.compositionV1Approved!==true ||
        GENERATION_REFERENCE_IMAGES[id]?.approvalSource!=='designer_confirmation' ||
        GENERATION_REFERENCE_IMAGES[id]?.compositionV1ApprovalScope!=='living-room-composition-v1-generation-pilot')) {
    throw Object.assign(new Error('Composition V1 generation references await designer approval.'),{
      code:'COMPOSITION_V1_REFERENCES_NOT_APPROVED',
      materialIds:ids || [],
    });
  }
  return loadGenerationReferenceImages(orderCompositionMaterialsById(materials),options);
}

export function getCompositionReferenceSha256(materialId) {
  return GENERATION_REFERENCE_IMAGES[materialId]?.sha256 || null;
}

export function orderCompositionMaterialsById(materials) {
  const byId=new Map(materials.map(material=>[material.materialId,material]));
  return LIVING_ROOM_COMPOSITION_V1_IMAGE_ORDER.map(materialId=>byId.get(materialId));
}

export async function validateLivingRoomCompositionBase(strategy) {
  if (strategy?.id!==LIVING_ROOM_COMPOSITION_V1_VERSION) return true;
  const base=await loadSpaceBaseImageWithMetadata('living-room');
  if (base.path!==strategy.baseImage || base.sha256!==strategy.baseImageSha256) {
    throw Object.assign(new Error('Composition V1 base image differs from the accepted baseline.'),{code:'COMPOSITION_V1_BASE_MISMATCH'});
  }
  return true;
}
