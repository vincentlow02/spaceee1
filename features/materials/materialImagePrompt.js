import { getMaterialById } from '../../lib/materials/materials.js';

/** Build the fixed visual-generation input for a registered Library material. */
export function buildMaterialImagePrompt(materialId) {
  const material = getMaterialById(materialId);
  if (!material?.libraryImagePrompt) {
    throw new Error('A registered material image prompt is required.');
  }

  return Object.freeze({
    materialId: material.id,
    prompt: material.libraryImagePrompt,
    referenceImageSrc: material.referenceImageSrc,
  });
}
