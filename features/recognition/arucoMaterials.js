import {getMaterialById} from '../../lib/materials/materials.js';

// Index is the permanent DICT_4X4_50 ID printed on the physical sample.
const materialIds = [
  'japanese-igusa',
  'jute',
  'cork',
  'split-marble-gray',
  'oak-knotty-e190',
  'cement-02-ea6652k',
  'sekaido-silver-metallic-01',
  'black-transparent-pvc-01',
  'acrylic-sheet-01',
  'natural-rubber-01',
  'tilepark-prague-rf400',
  'daiso-shoji-paper-01',
  'wool-felt-01',
  'bamboo-slat-01',
  'natsusobiku-ametsuchi-01',
];

export const ARUCO_MATERIALS = Object.freeze(materialIds.map((materialId, markerId) => {
  const material = getMaterialById(materialId);
  if (material?.id !== materialId || !material.generationCandidate) {
    throw new Error('ArUco mapping points to an invalid material: ' + materialId);
  }
  return Object.freeze({markerId, materialId, name: material.name});
}));

export function getArucoMaterial(markerId) {
  return Number.isInteger(markerId) ? ARUCO_MATERIALS[markerId] : undefined;
}
