export const EXHIBITION_RECOGNITION = Object.freeze({
  width: 1280,
  height: 720,
  frameRate: 24,
  intervalMs: 500,
  confidence: 0.8,
  materialMs: 1000,
  replacementMs: 1000,
  emptyMs: 1250,
  healthMs: 4000,
  inferenceTimeoutMs: 15000,
  maxEvidenceGapMs: 1600,
  retryMs: [500, 1500, 3000],
  emptyDifference: 0.035,
  occupiedDifference: 0.085,
  motionDifference: 0.075,
});

// Starting positions only. The installation determines the saved coordinates.
export const INITIAL_EXHIBITION_REGIONS = [
  {position: 1, x: 0.25, y: 0.73, size: 0.24},
  {position: 2, x: 0.50, y: 0.25, size: 0.24},
  {position: 3, x: 0.75, y: 0.73, size: 0.24},
];

export function exhibitionCrop(region, width, height, {mirrored = false} = {}) {
  const size = Math.min(width, height) * region.size;
  const center = mirrored ? 1 - region.x : region.x;
  return {
    x: Math.round(Math.max(0, Math.min(width - size, center * width - size / 2))),
    y: Math.round(Math.max(0, Math.min(height - size, region.y * height - size / 2))),
    width: Math.round(size),
    height: Math.round(size),
  };
}

export function createExhibitionSlots() {
  return [1, 2, 3].map(position => ({
    position, confirmed: null, pending: null, observedAt: null, changedAt: null,
  }));
}

export function advanceExhibitionSlot(previous, observation, frame, config = EXHIBITION_RECOGNITION) {
  if (!frame.fresh || !Number.isFinite(frame.at) ||
      (previous.observedAt !== null && frame.at <= previous.observedAt)) return previous;
  const {kind, materialId} = observation;
  const state = {...previous, observedAt: frame.at};
  if (kind === 'unknown') return {...state, pending: null};
  const candidate = kind === 'empty' ? {kind} : {kind, materialId};
  const matches = evidence => evidence?.kind === candidate.kind && evidence.materialId === candidate.materialId;
  if (matches(previous.confirmed)) return {...state, pending: null};
  const continuous = matches(previous.pending) && frame.at - previous.observedAt <= config.maxEvidenceGapMs;
  const since = continuous ? previous.pending.since : frame.at;
  const duration = kind === 'empty' ? config.emptyMs :
    previous.confirmed?.kind === 'occupied' ? config.replacementMs : config.materialMs;
  return continuous && frame.at - since >= duration
    ? {...state, confirmed: candidate, pending: null, changedAt: frame.at}
    : {...state, pending: {...candidate, since}};
}

// A small spatial RGB signature inside the circular slot is used only for
// occupancy. The classifier continues to receive its full square crop.
export function readSlotSignature({data, width, height}) {
  const signature = [];
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const x = (col + 0.5) / 12;
      const y = (row + 0.5) / 12;
      if (Math.hypot(x - 0.5, y - 0.5) > 0.44) continue;
      const index = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
      signature.push(data[index], data[index + 1], data[index + 2]);
    }
  }
  return signature;
}

export function signatureDifference(left, right) {
  if (!left?.length || left.length !== right?.length) return Infinity;
  const shift = Math.max(-12, Math.min(12,
    left.reduce((sum, value, index) => sum + value - right[index], 0) / left.length));
  return left.reduce((sum, value, index) => sum + Math.abs(value - right[index] - shift), 0) / (255 * left.length);
}

export function readOccupancy({signature, reference, previousSignature, prediction}, config = EXHIBITION_RECOGNITION) {
  const difference = reference ? signatureDifference(signature, reference) : null;
  const unknown = {kind: 'unknown', difference};
  if (previousSignature && signatureDifference(signature, previousSignature) > config.motionDifference) return unknown;
  if (prediction.status === 'empty' || (difference !== null && difference <= config.emptyDifference)) {
    return {kind: 'empty', difference};
  }
  if (prediction.status !== 'recognized' || (difference !== null && difference < config.occupiedDifference)) return unknown;
  return {kind: 'occupied', materialId: prediction.materialId, difference};
}
