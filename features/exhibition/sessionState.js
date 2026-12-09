import {getSpaceType} from '../exploration/spaceTypes.js';
import {getMaterialById} from '../../lib/materials/materials.js';
import {isGenerationId} from '../exploration/generationTrace.js';
import {isConfirmedGenerationFailure} from '../exploration/generationRecovery.js';
import {isExhibitionTerminalTimeoutKind} from './generationDeadlines.js';
import {panViewKey,readPanPosition} from './panState.js';

export const INITIAL_EXHIBITION_STATE = Object.freeze({
  stage:'selection',spaceType:null,materialIds:[],generationStatus:'idle',generationId:null,
});

// Recoverable network blips may stay `generating`. Visible 90s timeout / needs_review
// must leave `generating` so late publish cannot satisfy exhibition_generation_is_current.
export function exhibitionGenerationStatus(generation) {
  if (generation.status==='error') {
    if (isConfirmedGenerationFailure(generation.errorKind) || isExhibitionTerminalTimeoutKind(generation.errorKind)) {
      return 'error';
    }
    return 'generating';
  }
  return {generating:'generating',saving:'saving',save_failed:'save_failed',success:'success',preview_ready:'preview_ready'}[generation.status] || null;
}

export function recoveredExhibitionStatus(status) {
  if (status==='saved') return 'success';
  if (['failed','save_failed','needs_review','abandoned'].includes(status)) return 'error';
  return null;
}

export function sameExhibitionState(left,right) {
  try {
    const a=parseExhibitionState(left), b=parseExhibitionState(right);
    return a.stage===b.stage && a.spaceType===b.spaceType && a.generationStatus===b.generationStatus &&
      a.featuredSpace===b.featuredSpace && a.exploring===b.exploring &&
      a.panScope===b.panScope && JSON.stringify(a.camera || null)===JSON.stringify(b.camera || null) &&
      a.generationId===b.generationId && a.materialIds.length===b.materialIds.length &&
      a.materialIds.every((id,index)=>id===b.materialIds[index]) &&
      JSON.stringify(a.materialSlots || null)===JSON.stringify(b.materialSlots || null) &&
      JSON.stringify(a.lastResult || null)===JSON.stringify(b.lastResult || null);
  } catch {return false;}
}

// Only this public projection is shared with a paired screen.
export function parseExhibitionState(value) {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw new Error('INVALID_STATE');
  const {stage,spaceType,materialIds,generationStatus,generationId}=value;
  if (!['selection','materials','generation','result'].includes(stage)) throw new Error('INVALID_STAGE');
  if (spaceType!==null && !getSpaceType(spaceType)) throw new Error('INVALID_SPACE');
  if (!Array.isArray(materialIds) || materialIds.length>3 ||
      materialIds.some(id=>typeof id!=='string' || !getMaterialById(id)) ||
      new Set(materialIds).size!==materialIds.length) throw new Error('INVALID_MATERIALS');
  if (!['idle','generating','saving','save_failed','success','preview_ready','error'].includes(generationStatus)) throw new Error('INVALID_STATUS');
  if (generationId!==null && !isGenerationId(generationId)) throw new Error('INVALID_GENERATION');
  if (stage==='selection' && (spaceType!==null || materialIds.length || generationStatus!=='idle' || generationId!==null)) throw new Error('INVALID_STATE');
  if (stage!=='selection' && !spaceType) throw new Error('INVALID_STATE');
  if (stage==='materials' && (generationStatus!=='idle' || generationId!==null)) throw new Error('INVALID_STATE');
  if (['generation','result'].includes(stage) && (materialIds.length!==3 || !generationId || generationStatus==='idle')) throw new Error('INVALID_STATE');
  if (stage==='result' && !['success','preview_ready'].includes(generationStatus)) throw new Error('INVALID_STATE');
  if (stage==='generation' && ['success','preview_ready'].includes(generationStatus)) throw new Error('INVALID_STATE');
  const state={stage,spaceType,materialIds:[...materialIds],generationStatus,generationId};
  if (value.materialSlots!==undefined) {
    const slots=value.materialSlots;
    if (stage!=='materials' || !Array.isArray(slots) || slots.length!==3 ||
        slots.some(slot=>!slot || !['camera','library'].includes(slot.source) ||
          (slot.materialId!==null && !getMaterialById(slot.materialId)) ||
          (slot.source==='library' && !slot.materialId))) throw new Error('INVALID_MATERIALS');
    const ids=[...new Set(slots.map(slot=>slot.materialId).filter(Boolean))];
    if (ids.length!==materialIds.length || ids.some((id,index)=>id!==materialIds[index])) throw new Error('INVALID_MATERIALS');
    state.materialSlots=slots.map(({materialId,source})=>({materialId,source}));
  }
  if (value.featuredSpace != null) {
    if (stage!=='selection' || !getSpaceType(value.featuredSpace)) throw new Error('INVALID_FEATURED_SPACE');
    state.featuredSpace=value.featuredSpace;
  }
  if (value.exploring != null) {
    if (stage!=='result' || typeof value.exploring!=='boolean') throw new Error('INVALID_EXPLORATION');
    if (value.exploring) state.exploring=true;
  }
  if (value.panScope!==undefined) {
    if (!panViewKey(state) || !isGenerationId(value.panScope)) throw new Error('INVALID_PAN_SCOPE');
    state.panScope=value.panScope;
  }
  if (value.camera!==undefined) {
    const position=readPanPosition(value.camera);
    if (!state.panScope || !position) throw new Error('INVALID_CAMERA');
    state.camera=position;
  }
  if (value.lastResult != null) {
    const previous=parseExhibitionState({...value.lastResult,stage:'result',generationStatus:'success',lastResult:null});
    state.lastResult={spaceType:previous.spaceType,materialIds:previous.materialIds,generationId:previous.generationId};
  }
  return state;
}
