import assert from 'node:assert/strict';
import test from 'node:test';
import {getGenerationCandidateMaterials} from '../../lib/materials/materials.js';
import {createMarkerDetector, dictionary} from '../../public/recognition/aruco-v1/marker-codec.js';
import {packBits} from '../../public/recognition/aruco-v1/vendor/dictionary.js';
import {ARUCO_MATERIALS} from './arucoMaterials.js';
import {advanceArucoSlots, arucoCombinationConfirmed, observeArucoSlots} from './arucoRecognition.js';
import {createExhibitionSlots, INITIAL_EXHIBITION_REGIONS} from './exhibitionRecognition.js';

const frame = {width: 640, height: 480, fresh: true};
const calibration = {regions: INITIAL_EXHIBITION_REGIONS, mirrored: false};
const signatures = [[200, 200, 200], [150, 150, 150], [100, 100, 100]];
const reference = {signatures};
const centers = [[160, 350], [320, 120], [480, 350]];

function marker(id, x, y) {
  return {id, hammingDistance: 0, corners: [
    {x: x - 9, y: y - 9}, {x: x + 9, y: y - 9}, {x: x + 9, y: y + 9}, {x: x - 9, y: y + 9},
  ]};
}

function observations(markers, options = {}) {
  return observeArucoSlots(markers, {...calibration, ...options.calibration},
    frame, options.signatures || signatures, signatures, options.calibrated === false ? null : reference).observations;
}

function advance(slots, markers, at, options) {
  return advanceArucoSlots(slots, observations(markers, options), {...frame, at});
}

test('permanent marker IDs cover exactly the current 15 canonical generation candidates', () => {
  assert.equal(dictionary.name, 'DICT_4X4_50');
  assert.equal(dictionary.markSize, 6);
  assert.equal(ARUCO_MATERIALS.length, 15);
  assert.deepEqual(new Set(ARUCO_MATERIALS.map(item => item.materialId)),
    new Set(getGenerationCandidateMaterials().map(item => item.id)));
  assert.equal(new Set(ARUCO_MATERIALS.map(item => item.markerId)).size, 15);
  for (const {markerId} of ARUCO_MATERIALS) {
    const bits = dictionary.bitsFor(markerId);
    const side = dictionary.gridSize;
    const reflected = bits.map((_, index) => bits[Math.floor(index / side) * side + side - 1 - index % side]);
    const hit = dictionary.find(packBits(reflected, dictionary.lanes), 0);
    assert.ok(!hit || hit.id === markerId, 'mirrored code must not decode as a different marker');
  }
});

test('coordinates assign three slots, support mirror and reject unsafe geometries and IDs', () => {
  const known = centers.map(([x, y], index) => marker(index, x, y));
  const kinds = (markers, options) => observations(markers, options).map(slot => slot.kind);
  assert.deepEqual(kinds(known), ['occupied', 'occupied', 'occupied']);
  assert.deepEqual(observations(known, {calibration: {mirrored: true}}).map(slot => slot.materialId),
    ['cork', 'jute', 'japanese-igusa']);
  assert.deepEqual(kinds([known[0], marker(0, 610, 300)]), ['unknown', 'empty', 'empty']);
  assert.deepEqual(kinds([known[0], marker(2, 180, 350)]), ['unknown', 'empty', 'empty']);
  assert.deepEqual(kinds([marker(17, 320, 120), marker(-1, 480, 350)]), ['empty', 'unknown', 'unknown']);
  assert.deepEqual(kinds([marker(0, 211, 350)]), ['unknown', 'empty', 'empty']);
  assert.deepEqual(kinds([known[0]], {calibration: {regions: [
    INITIAL_EXHIBITION_REGIONS[0], {...INITIAL_EXHIBITION_REGIONS[0], position: 2}, INITIAL_EXHIBITION_REGIONS[2],
  ]}}), ['unknown', 'unknown', 'empty']);
  assert.deepEqual(kinds([{...known[0], hammingDistance: 1}]), ['unknown', 'empty', 'empty']);
});

test('debounce holds a full triplet during occlusion and publishes a swap or removal only after agreement', () => {
  const known = centers.map(([x, y], index) => marker(index, x, y));
  const swapped = [marker(2, ...centers[0]), known[1], marker(0, ...centers[2])];
  let slots = createExhibitionSlots();
  for (const time of [0, 100, 200]) slots = advance(slots, known, time);
  assert.ok(arucoCombinationConfirmed(slots));
  assert.deepEqual(slots.map(slot => slot.confirmed.materialId), ['japanese-igusa', 'jute', 'cork']);
  const occlusion = {signatures: [[20, 20, 20], ...signatures.slice(1)]};
  slots = advance(slots, known.slice(1), 300, occlusion);
  assert.ok(!arucoCombinationConfirmed(slots));
  assert.equal(slots[0].confirmed.materialId, 'japanese-igusa');
  slots = advance(slots, swapped, 400);
  assert.ok(!arucoCombinationConfirmed(slots));
  slots = advance(slots, swapped, 600);
  assert.ok(arucoCombinationConfirmed(slots));
  assert.deepEqual(slots.map(slot => slot.confirmed.materialId), ['cork', 'jute', 'japanese-igusa']);
  for (const time of [700, 900, 1100, 1300, 1500, 1700, 1900]) slots = advance(slots, swapped.slice(1), time);
  assert.ok(!arucoCombinationConfirmed(slots));
  slots = advance(slots, swapped.slice(1), 2000);
  assert.ok(arucoCombinationConfirmed(slots));
  assert.equal(slots[0].confirmed.kind, 'empty');
});

test('no marker without a verified background remains unknown and evidence cannot bridge a stalled feed', () => {
  assert.ok(observations([], {calibrated: false}).every(slot => slot.kind === 'unknown'));
  const known = centers.map(([x, y], index) => marker(index, x, y));
  let slots = advance(createExhibitionSlots(), known, 10);
  slots = advance(slots, known, 1000);
  slots = advance(slots, known, 1000);
  assert.ok(!arucoCombinationConfirmed(slots));
  slots = advance(slots, known, 1200);
  assert.ok(arucoCombinationConfirmed(slots));
});

test('localized differences or a partial detector pass cannot prove an empty slot', () => {
  const empty = new Array(120).fill(200);
  const partial = empty.map((value, index) => index < 4 ? 150 : value);
  const tray = [partial, empty, empty];
  const reference = {signatures: [empty, empty, empty]};
  assert.deepEqual(observeArucoSlots([], calibration, frame, tray, tray, reference).observations.map(slot => slot.kind),
    ['unknown', 'empty', 'empty']);
  const markers = centers.map(([x, y], id) => marker(id, x, y));
  const result = observeArucoSlots(markers, calibration, {...frame, incomplete: true}, tray, tray, reference);
  assert.ok(result.observations.every(slot => slot.kind === 'unknown'));
});

function renderScene(markers, {width = 640, height = 480, blur = false} = {}) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const {id, x, y, size, angle = 0, skew = 0, flipIndex} of markers) {
    const bits = dictionary.bitsFor(id);
    const extent = Math.ceil(size * 0.9);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let dy = -extent; dy <= extent; dy++) {
      for (let dx = -extent; dx <= extent; dx++) {
        const u = (dx * cos + dy * sin) / size;
        const v = (-dx * sin + dy * cos) / size;
        const col = Math.floor((u / (1 + skew * v) + 0.5) * 6);
        const row = Math.floor((v / (1 + skew * v) + 0.5) * 6);
        if (col < 0 || row < 0 || col >= 6 || row >= 6) continue;
        const border = col === 0 || col === 5 || row === 0 || row === 5;
        const bitIndex = (row - 1) * 4 + col - 1;
        const value = !border && (bits[bitIndex] ^ Number(flipIndex === bitIndex)) ? 255 : 0;
        const offset = ((y + dy) * width + x + dx) * 4;
        data.fill(value, offset, offset + 3);
      }
    }
  }
  if (blur) {
    const original = data.slice();
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const offset = (y * width + x) * 4;
        let sum = 0;
        for (const dy of [-1, 0, 1]) {
          for (const dx of [-1, 0, 1]) sum += original[offset + (dy * width + dx) * 4];
        }
        data.fill(sum / 9, offset, offset + 3);
      }
    }
  }
  return {width, height, data};
}

test('the real detector reads all 15 IDs, arbitrary rotations, perspective and moderate blur', () => {
  const detector = createMarkerDetector();
  for (let index = 0; index < ARUCO_MATERIALS.length; index += 3) {
    const ids = [index, index + 1, index + 2];
    for (const options of [{size: 18}, {size: 32, angle: Math.PI / 7, skew: 0.36},
      {size: 36, angle: -Math.PI / 5, skew: -0.22, blur: true}]) {
      const image = renderScene(centers.map(([x, y], slot) => ({id: ids[slot], x, y, ...options})), options);
      assert.deepEqual(detector.detect(image).map(item => item.id).sort((a, b) => a - b), ids);
    }
  }
  assert.deepEqual(detector.detect(renderScene([{id: 1, x: 200, y: 200, size: 42, flipIndex: 0}])), []);
  assert.deepEqual(detector.detect(renderScene([])), []);
});
