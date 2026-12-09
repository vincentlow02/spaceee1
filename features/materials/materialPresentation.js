/** UI-only product photography. These test classes are not a material database.
 * Set imageSrc to a local /materials/... URL after the cutout photo is provided.
 */
import { resolveMaterial } from '../../lib/materials/materials.js';

const PRESENTATION_IMAGE_OVERRIDES = Object.freeze({
  jute: '/materials/generation-reference-library/jute-user-texture.png',
});

export function getMaterialPresentation(materialId) {
  return { imageSrc: PRESENTATION_IMAGE_OVERRIDES[materialId] ?? resolveMaterial(materialId)?.imageSrc ?? null };
}
