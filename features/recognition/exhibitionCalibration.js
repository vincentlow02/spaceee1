import {INITIAL_EXHIBITION_REGIONS} from './exhibitionRecognition.js';

const STORAGE_KEY = 'spaceee.exhibition-camera.v1';
const MODE_KEY = 'spaceee.exhibition-camera.manual';
export const DEFAULT_CALIBRATION = {
  deviceId: '', mirrored: false, regions: INITIAL_EXHIBITION_REGIONS, reference: null,
};

export function loadExhibitionCalibration(aruco = false) {
  try {
    const saved = JSON.parse(localStorage.getItem(aruco ? STORAGE_KEY + '.aruco' : STORAGE_KEY));
    if (saved && typeof saved.deviceId === 'string' && typeof saved.mirrored === 'boolean' &&
        saved.regions?.length === 3 && saved.regions.every((region, index) =>
          region.position === index + 1 && [region.x, region.y, region.size].every(Number.isFinite) &&
          region.x >= 0 && region.x <= 1 && region.y >= 0 && region.y <= 1 &&
          region.size >= 0.05 && region.size <= 0.75)) return saved;
  } catch {}
  return DEFAULT_CALIBRATION;
}

export function saveExhibitionCalibration(calibration, aruco = false) {
  localStorage.setItem(aruco ? STORAGE_KEY + '.aruco' : STORAGE_KEY, JSON.stringify(calibration));
}

export function exhibitionAutomaticMode(aruco = false) {
  try {return localStorage.getItem(aruco ? MODE_KEY + '.aruco' : MODE_KEY)!=='1';} catch {return true;}
}

export function saveExhibitionAutomaticMode(automatic, aruco = false) {
  localStorage.setItem(aruco ? MODE_KEY + '.aruco' : MODE_KEY,automatic ? '0' : '1');
}

export function referenceMatchesCamera(reference, deviceId, width, height) {
  return Boolean(reference && reference.deviceId === deviceId &&
    Math.abs(reference.aspect - width / height) <= 0.015 &&
    reference.signatures?.length === 3 && reference.signatures.every(signature =>
      Array.isArray(signature) && signature.length > 0 && signature.every(Number.isFinite)));
}
