import { RECOGNITION_STATUSES } from './positionRecognition.js';
import { RECOGNITION_THRESHOLD } from './recognitionConfig.js';
import { materialIdFromRecognitionLabel, resolveMaterial } from '../../lib/materials/materials.js';

/**
 * Adapt one-region Teachable Machine output to a Spacee position record.
 * The highest prediction is found without reordering the raw prediction list.
 */
export function adaptTeachableMachinePredictions(
  predictions,
  { position = 1, threshold = RECOGNITION_THRESHOLD, observedAt, requireExactNames = false } = {}
) {
  const validPredictions = Array.isArray(predictions)
    ? predictions.filter(
        (prediction) =>
          typeof prediction?.className === 'string' &&
          Number.isFinite(prediction?.probability)
      )
    : [];

  let highest = null;
  for (const prediction of validPredictions) {
    if (!highest || prediction.probability > highest.probability) {
      highest = prediction;
    }
  }

  const confidence = highest?.probability ?? 0;
  let status = RECOGNITION_STATUSES.UNKNOWN;
  let materialId = null;
  if (highest && confidence >= threshold) {
    if (/^(?:empty(?:\s*\/\s*background)?|background)$/i.test(highest.className.trim())) {
      status = RECOGNITION_STATUSES.EMPTY;
    } else {
      const mappedId = materialIdFromRecognitionLabel(highest.className, { requireExactNames });
      if (resolveMaterial(mappedId)) {
        materialId = mappedId;
        status = RECOGNITION_STATUSES.RECOGNIZED;
      }
    }
  }

  return {
    position,
    priority: position,
    materialId,
    className: highest?.className ?? null,
    confidence,
    status,
    observedAt: observedAt || new Date().toISOString(),
  };
}
