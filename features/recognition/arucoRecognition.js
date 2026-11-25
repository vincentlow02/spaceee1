import {getArucoMaterial} from './arucoMaterials.js';
import {
  EXHIBITION_RECOGNITION, advanceExhibitionSlot, exhibitionCrop, signatureDifference,
} from './exhibitionRecognition.js';

export const ARUCO_TIMING = {
  ...EXHIBITION_RECOGNITION,
  intervalMs: 75,
  materialMs: 200,
  replacementMs: 200,
  maxEvidenceGapMs: 400,
};

export const ARUCO_SLOT_NAMES = ['Left', 'Top', 'Right'];

function matchesEmpty(signature, reference, difference) {
  if (difference > ARUCO_TIMING.emptyDifference) return false;
  const localizedChanges = signature.filter((value, index) => Math.abs(value - reference[index]) > 35);
  return localizedChanges.length / signature.length <= 0.025;
}

export function observeArucoSlots(markers, calibration, frame, signatures, previousSignatures, reference) {
  const circles = calibration.regions.map(region => {
    const crop = exhibitionCrop(region, frame.width, frame.height, calibration);
    return {x: crop.x + crop.width / 2, y: crop.y + crop.height / 2, radius: crop.width / 2};
  });
  const counts = new Map();
  for (const {id} of markers) counts.set(id, (counts.get(id) ?? 0) + 1);

  const hits = circles.map(() => []);
  let invalidGeometry = false;
  const detections = markers.map(({id, corners, hammingDistance}) => {
    const material = getArucoMaterial(id);
    if (corners?.length !== 4 || corners.some(point => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) {
      invalidGeometry = true;
      return {id, corners: [], reason: 'Invalid geometry'};
    }
    const xMin = Math.min(...corners.map(point => point.x));
    const xMax = Math.max(...corners.map(point => point.x));
    const yMin = Math.min(...corners.map(point => point.y));
    const yMax = Math.max(...corners.map(point => point.y));
    // A bounding box touching another slot blocks both slots. Only accept a
    // marker whose entire quadrilateral is comfortably inside one circle.
    const touching = circles.flatMap(({x, y, radius}, index) =>
      Math.hypot(Math.max(xMin - x, x - xMax, 0), Math.max(yMin - y, y - yMax, 0)) <= radius
        ? [index] : []);
    const candidate = touching[0];
    const circle = circles[candidate];
    const assigned = touching.length === 1 && corners.every(({x, y}) =>
      Math.hypot(x - circle.x, y - circle.y) <= circle.radius * 0.92) ? candidate : null;
    let reason = 'Assigned';
    if (!material || hammingDistance !== 0) reason = 'Unknown or invalid marker';
    else if (counts.get(id) !== 1) reason = 'Duplicate marker ID';
    else if (assigned === null) reason = touching.length ? 'Slot boundary' : 'Outside slots';
    const detection = {id, corners, material, slot: assigned, reason};
    for (const index of touching) hits[index].push(detection);
    return detection;
  });

  const observations = hits.map((slotHits, index) => {
    if (frame.incomplete) return {kind: 'unknown', reason: 'Frame exceeded the marker candidate limit'};
    if (invalidGeometry) return {kind: 'unknown', reason: 'Invalid marker geometry'};
    if (slotHits.length > 1) {
      for (const marker of slotHits) {
        if (marker.reason === 'Assigned') marker.reason = 'Multiple markers in slot';
      }
      return {kind: 'unknown', reason: 'Multiple markers in slot'};
    }
    if (slotHits.length === 1) {
      const [marker] = slotHits;
      return marker.reason === 'Assigned' && marker.slot === index
        ? {kind: 'occupied', materialId: marker.material.materialId}
        : {kind: 'unknown', reason: marker.reason};
    }
    const difference = signatureDifference(signatures[index], reference?.signatures[index]);
    const steady = signatureDifference(signatures[index], previousSignatures?.[index]) <= ARUCO_TIMING.emptyDifference;
    return steady && matchesEmpty(signatures[index], reference?.signatures[index], difference)
      ? {kind: 'empty', difference}
      : {kind: 'unknown', reason: reference ? 'Tray does not match empty reference' : 'Empty reference required'};
  });
  return {observations, detections};
}

export function advanceArucoSlots(previous, observations, frame) {
  return previous.map((slot, index) => {
    const observation = observations[index];
    const next = advanceExhibitionSlot(slot, observation, frame, ARUCO_TIMING);
    if (next === slot) return slot;
    return {...next, observation, lastChange: next.changedAt === frame.at ? Date.now() : slot.lastChange};
  });
}

export function arucoCombinationConfirmed(slots) {
  return slots.every(({confirmed, observation}) =>
    confirmed && confirmed.kind === observation?.kind && confirmed.materialId === observation.materialId);
}
