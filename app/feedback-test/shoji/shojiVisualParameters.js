const MAX_DISPLACEMENT = { x: 0.08, y: 0.06 };

export function getShojiVisualParameters(subjectiveRoughness) {
  const numericValue = Number(subjectiveRoughness);
  const roughness = Number.isFinite(numericValue)
    ? Math.min(100, Math.max(0, numericValue))
    : 0;
  const normalizedRoughness = roughness / 100;
  const perceivedIntensity = normalizedRoughness ** 0.78;

  return {
    roughness,
    perceivedIntensity,
    fiberOpacity: perceivedIntensity * 0.95,
    reliefOpacity: perceivedIntensity * 0.9,
    grainOpacity: perceivedIntensity * 0.44,
    directionalLight: perceivedIntensity * 0.18,
    displacementX: normalizedRoughness * MAX_DISPLACEMENT.x,
    displacementY: normalizedRoughness * MAX_DISPLACEMENT.y,
    motionAmplitude: perceivedIntensity * 0.08,
  };
}
