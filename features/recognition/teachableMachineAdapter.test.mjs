import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adaptTeachableMachinePredictions } from './teachableMachineAdapter.js';
import { createLiveRecognitionState, getDiscoverEligibility } from './positionRecognition.js';
import { stabilizeRecognitionState } from './stableRecognition.js';

const predictions = [
  { className: 'coke can', probability: 0.92 },
  { className: 'black can', probability: 0.05 },
  { className: 'tissue', probability: 0.03 },
];

test('maps a confident class to the fixed Position 1 contract', () => {
  const result = adaptTeachableMachinePredictions(predictions, {
    position: 1,
    threshold: 0.75,
    observedAt: '2026-10-01T00:00:00.000Z',
  });

  assert.deepEqual(result, {
    position: 1,
    priority: 1,
    materialId: 'coke-can',
    className: 'coke can',
    confidence: 0.92,
    status: 'recognized',
    observedAt: '2026-10-01T00:00:00.000Z',
  });
});

test('returns unknown below the configured threshold', () => {
  const result = adaptTeachableMachinePredictions(
    predictions.map((prediction) => ({ ...prediction, probability: prediction.probability / 2 })),
    { threshold: 0.75 }
  );

  assert.equal(result.status, 'unknown');
  assert.equal(result.materialId, null);
  assert.equal(result.className, 'coke can');
});

test('does not reorder raw predictions and confidence never changes priority', () => {
  const raw = [
    { className: 'tissue', probability: 0.1 },
    { className: 'black can', probability: 0.99 },
    { className: 'coke can', probability: 0.2 },
  ];
  const originalOrder = raw.map((prediction) => prediction.className);
  const result = adaptTeachableMachinePredictions(raw, { position: 1 });

  assert.deepEqual(raw.map((prediction) => prediction.className), originalOrder);
  assert.equal(result.materialId, 'black-can');
  assert.equal(result.position, 1);
  assert.equal(result.priority, 1);
});

test('empty predictions produce an unknown Position 1 state', () => {
  const result = adaptTeachableMachinePredictions([]);
  assert.equal(result.position, 1);
  assert.equal(result.priority, 1);
  assert.equal(result.status, 'unknown');
  assert.equal(result.confidence, 0);
});

test('three independent predictions preserve fixed position and priority', () => {
  const classes = [
    { className: 'coke can', probability: 0.92 },
    { className: 'black can', probability: 0.89 },
    { className: 'tissue', probability: 0.95 },
  ];
  const liveState = createLiveRecognitionState(
    classes.map((prediction, index) =>
      adaptTeachableMachinePredictions([prediction], {
        position: index + 1,
        observedAt: '2026-10-01T00:00:00.000Z',
      })
    )
  );

  assert.deepEqual(
    liveState.positions.map(({ position, priority, materialId }) => ({ position, priority, materialId })),
    [
      { position: 1, priority: 1, materialId: 'coke-can' },
      { position: 2, priority: 2, materialId: 'black-can' },
      { position: 3, priority: 3, materialId: 'tissue' },
    ]
  );
});

test('the shipped classifier maps only confirmed class names to selectable material IDs', () => {
  const metadata = JSON.parse(readFileSync(new URL(
    '../../public/models/spaceee-material-v1/metadata.json', import.meta.url
  ), 'utf8'));
  const actual = Object.fromEntries(metadata.labels.map(className => {
    const observation = adaptTeachableMachinePredictions(
      [{ className, probability: 0.99 }], { requireExactNames: true }
    );
    assert.equal(observation.status, observation.materialId ? 'recognized' : 'unknown');
    return [className, observation.materialId];
  }));
  assert.equal(metadata.labels.length, 15);
  assert.deepEqual(actual, {
    'Japanese Igusa': 'japanese-igusa',
    'Oak Knotty E190': 'oak-knotty-e190',
    'Split Marble Gray': 'split-marble-gray',
    'Ametsuchi Linen': 'natsusobiku-ametsuchi-01',
    ' Silver Metallic Finish': 'sekaido-silver-metallic-01',
    Bamboo: 'bamboo-slat-01',
    'Shoji Paper': 'daiso-shoji-paper-01',
    'Cement 02 / EA6652K': 'cement-02-ea6652k',
    Cork: 'cork',
    'Wool Felt': 'wool-felt-01',
    Jute: 'jute',
    'Prague Tile': 'tilepark-prague-rf400',
    'Acrylic Sheet': 'acrylic-sheet-01',
    'Natural Rubber': 'natural-rubber-01',
    'Black Transparent PVC': 'black-transparent-pvc-01',
  });
});

test('empty predictions clear the slot without falling through to a material', () => {
  for (const className of ['Empty', 'Background', 'Empty / Background']) {
    const empty = adaptTeachableMachinePredictions(
      [{ className, probability: 0.99 }, { className: 'Jute', probability: 0.8 }],
      { position: 1, requireExactNames: true }
    );
    const otherPositions = ['Cork', 'Bamboo'].map((className, index) =>
      adaptTeachableMachinePredictions([{ className, probability: 0.99 }], { position: index + 2 }));
    const previous = stabilizeRecognitionState(null, [
      adaptTeachableMachinePredictions([{ className: 'Jute', probability: 0.99 }]),
      ...otherPositions,
    ], 1);
    const current = stabilizeRecognitionState(previous, [empty, ...otherPositions]);
    assert.equal(current.positions[0].status, 'empty');
    assert.equal(current.positions[0].materialId, null);
    assert.equal(current.positions[0].pendingMaterialId, null);
    assert.deepEqual(getDiscoverEligibility(current).positions, [1]);
  }
});
