import assert from 'node:assert/strict';
import test from 'node:test';
import { getShojiVisualParameters } from './shojiVisualParameters.js';

test('Shoji visual parameters increase continuously across the slider range', () => {
  const roughnessLevels = [0, 25, 50, 70, 75, 100];
  const samples = roughnessLevels.map(getShojiVisualParameters);
  const increasingParameters = [
    'perceivedIntensity',
    'fiberOpacity',
    'reliefOpacity',
    'grainOpacity',
    'directionalLight',
    'displacementX',
    'displacementY',
    'motionAmplitude',
  ];

  for (const parameter of increasingParameters) {
    for (let index = 1; index < samples.length; index += 1) {
      assert.ok(
        samples[index][parameter] > samples[index - 1][parameter],
        `${parameter} should increase from ${roughnessLevels[index - 1]} to ${roughnessLevels[index]}`
      );
    }
  }
});

test('zero keeps the original photograph free of procedural overlays and movement', () => {
  const parameters = getShojiVisualParameters(0);

  assert.equal(parameters.fiberOpacity, 0);
  assert.equal(parameters.reliefOpacity, 0);
  assert.equal(parameters.grainOpacity, 0);
  assert.equal(parameters.motionAmplitude, 0);
  assert.equal(parameters.displacementX, 0);
  assert.equal(parameters.displacementY, 0);
});

test('midpoint and maximum amplify texture while keeping displacement restrained', () => {
  const midpoint = getShojiVisualParameters(50);
  const maximum = getShojiVisualParameters(100);

  assert.ok(midpoint.fiberOpacity > 0.3);
  assert.ok(midpoint.reliefOpacity > 0.2);
  assert.ok(midpoint.grainOpacity > 0.1);
  assert.ok(maximum.fiberOpacity > midpoint.fiberOpacity);
  assert.ok(maximum.reliefOpacity > midpoint.reliefOpacity);
  assert.ok(maximum.grainOpacity > midpoint.grainOpacity);
  assert.ok(maximum.displacementX <= 0.08);
  assert.ok(maximum.displacementY <= 0.06);
});

test('roughness input is clamped and invalid values fall back to zero', () => {
  assert.equal(getShojiVisualParameters(-10).roughness, 0);
  assert.equal(getShojiVisualParameters(150).roughness, 100);
  assert.equal(getShojiVisualParameters(Number.NaN).roughness, 0);
});
