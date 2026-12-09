import { createLiveRecognitionState, RECOGNITION_STATUSES } from './positionRecognition.js';

export function stabilizeRecognitionState(previousState, candidates, confirmationCount = 2) {
  const previousPositions = new Map(
    (previousState?.positions ?? []).map(entry => [entry.position, entry])
  );

  return createLiveRecognitionState(candidates.map(candidate => {
    const previous = previousPositions.get(candidate.position);
    const recognized = candidate.status === RECOGNITION_STATUSES.RECOGNIZED &&
      typeof candidate.materialId === 'string' &&
      candidate.materialId.length > 0;

    if (!recognized) {
      return {
        ...candidate,
        materialId: null,
        status: candidate.status === RECOGNITION_STATUSES.EMPTY
          ? RECOGNITION_STATUSES.EMPTY : RECOGNITION_STATUSES.UNKNOWN,
        recognitionStatus: 'uncertain',
        pendingMaterialId: null,
        pendingCount: 0,
      };
    }

    if (
      previous?.recognitionStatus === 'stable' &&
      previous.materialId === candidate.materialId
    ) {
      return {
        ...candidate,
        recognitionStatus: 'stable',
        pendingMaterialId: candidate.materialId,
        pendingCount: confirmationCount,
      };
    }

    const pendingCount = previous?.pendingMaterialId === candidate.materialId
      ? previous.pendingCount + 1
      : 1;

    if (pendingCount >= confirmationCount) {
      return {
        ...candidate,
        recognitionStatus: 'stable',
        pendingMaterialId: candidate.materialId,
        pendingCount,
      };
    }

    return {
      ...candidate,
      materialId: null,
      status: RECOGNITION_STATUSES.UNKNOWN,
      recognitionStatus: 'recognizing',
      pendingMaterialId: candidate.materialId,
      pendingCount,
    };
  }));
}
