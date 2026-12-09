import { getSpaceType } from '../exploration/spaceTypes.js';
import { isGenerationId } from '../exploration/generationTrace.js';
import { getMaterialById } from '../../lib/materials/materials.js';
import { createLiveRecognitionState, RECOGNITION_STATUSES } from '../recognition/positionRecognition.js';

export function readExhibitionScan(input) {
  const { spaceType, panScope, materialIds, confirmedSlots, sequence } = input ?? {};
  if (!getSpaceType(spaceType) || !isGenerationId(panScope) ||
      !Array.isArray(materialIds) || materialIds.length !== 3 ||
      materialIds.some(id => {
        if (id === null) return false;
        const material = getMaterialById(id);
        return material?.id !== id || !material?.generationCandidate;
      }) ||
      (confirmedSlots !== undefined && (!Array.isArray(confirmedSlots) || confirmedSlots.length !== 3 ||
        confirmedSlots.some((confirmed,index)=>typeof confirmed!=='boolean' || (!confirmed && materialIds[index]!==null)))) ||
      (sequence !== undefined && (!Number.isSafeInteger(sequence) || sequence<1))) return null;
  return {spaceType,panScope,materialIds:[...materialIds],
    ...(confirmedSlots && {confirmedSlots:[...confirmedSlots]}),
    ...(sequence !== undefined && {sequence})};
}

export function mergeExhibitionScan(state, previous, scan) {
  const current = scanMatchesView(state,previous) ? previous : null;
  if (current?.sequence !== undefined && (scan.sequence === undefined || scan.sequence<=current.sequence)) return current;
  const known = current?.materialIds || state.materialSlots?.map(slot=>slot.source==='camera' ? slot.materialId : null);
  return {...scan,materialIds:scan.materialIds.map((id,index)=>scan.confirmedSlots?.[index]===false ? known?.[index] ?? null : id)};
}

export function scanMatchesView(state, scan) {
  return Boolean(scan && state?.stage === 'materials' &&
    state.spaceType === scan.spaceType && state.panScope === scan.panScope);
}

export function scanToLiveState(scan) {
  return createLiveRecognitionState(scan.materialIds.map((materialId, index) => ({
    position: index + 1,
    priority: index + 1,
    materialId,
    status: materialId ? RECOGNITION_STATUSES.RECOGNIZED : RECOGNITION_STATUSES.UNKNOWN,
  })));
}
