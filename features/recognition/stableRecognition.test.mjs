import test from 'node:test';
import assert from 'node:assert/strict';
import { stabilizeRecognitionState } from './stableRecognition.js';

function frame(materialId, status = 'recognized') {
  return [1, 2, 3].map(position => ({
    position,
    materialId,
    status,
    confidence: status === 'recognized' ? 0.9 : 0.2,
  }));
}

test('requires two matching frames before a position is stable', () => {
  const first = stabilizeRecognitionState(null, frame('cork'));
  assert.equal(first.positions[0].recognitionStatus, 'recognizing');
  assert.equal(first.positions[0].materialId, null);

  const second = stabilizeRecognitionState(first, frame('cork'));
  assert.equal(second.positions[0].recognitionStatus, 'stable');
  assert.equal(second.positions[0].materialId, 'cork');
});

test('stabilizes each fixed ROI independently', () => {
  const firstFrame = [
    {position:1,materialId:'cork',status:'recognized',confidence:0.9},
    {position:2,materialId:'fabric',status:'recognized',confidence:0.88},
    {position:3,materialId:'wood',status:'recognized',confidence:0.91},
  ];
  const first = stabilizeRecognitionState(null, firstFrame);
  const stable = stabilizeRecognitionState(first, firstFrame);
  assert.deepEqual(
    stable.positions.map(({position,materialId,recognitionStatus}) => ({position,materialId,recognitionStatus})),
    [
      {position:1,materialId:'cork',recognitionStatus:'stable'},
      {position:2,materialId:'fabric',recognitionStatus:'stable'},
      {position:3,materialId:'wood',recognitionStatus:'stable'},
    ]
  );
});

test('a changing class must stabilize before replacing the previous class', () => {
  const stable = stabilizeRecognitionState(
    stabilizeRecognitionState(null, frame('cork')),
    frame('cork')
  );
  const switching = stabilizeRecognitionState(stable, frame('fabric'));
  assert.equal(switching.positions[0].recognitionStatus, 'recognizing');
  assert.equal(switching.positions[0].materialId, null);

  const switched = stabilizeRecognitionState(switching, frame('fabric'));
  assert.equal(switched.positions[0].recognitionStatus, 'stable');
  assert.equal(switched.positions[0].materialId, 'fabric');
});

test('low confidence or unmapped results request user confirmation', () => {
  const uncertain = stabilizeRecognitionState(null, frame(null, 'unknown'));
  assert.equal(uncertain.positions[0].recognitionStatus, 'uncertain');
  assert.equal(uncertain.positions[0].materialId, null);
});
