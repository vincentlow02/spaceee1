/**
 * Temporary Phase 5A material information resolver.
 *
 * These records only support the current recognition test classes. They are
 * intentionally factual and sparse, and are not the final Material Database.
 */
import { resolveMaterial } from '../../lib/materials/materials.js';

const UNKNOWN_PROPERTIES = Object.freeze({
  material: 'unknown',
  texture: 'unknown',
  color: 'unknown',
  form: 'unknown',
});

export function resolveTemporaryMaterialInformation(materialId) {
  if (typeof materialId !== 'string' || materialId.trim().length === 0) {
    throw new Error('A materialId is required to resolve material information.');
  }

  const normalizedId = materialId.trim();
  const known = resolveMaterial(normalizedId);
  return known
    ? {
        ...known,
        properties: { ...UNKNOWN_PROPERTIES, ...known.properties },
      }
    : null;
}
