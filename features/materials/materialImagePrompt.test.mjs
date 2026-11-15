import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildMaterialImagePrompt } from './materialImagePrompt.js';

test('builds the Natural Rubber material-image input from its fixed Registry prompt and real reference', () => {
  const result = buildMaterialImagePrompt('natural-rubber-01');
  assert.equal(result.materialId, 'natural-rubber-01');
  assert.equal(result.referenceImageSrc, '/materials/natural-rubber-01.jpg');
  assert.match(result.prompt, /Natural rubber sheet material, opaque solid rubber surface/);
  assert.match(result.prompt, /Preserve the exact color, surface pattern, and finish shown in the provided reference photograph/);
  assert.doesNotMatch(result.prompt, /silicone-like translucency is acceptable/i);
});

test('the Natural Rubber reference is the supplied local JPEG asset', async () => {
  const bytes = await readFile(new URL('../../public/materials/natural-rubber-01.jpg', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,3)], [255,216,255]);
  assert.equal(bytes.length, 227150);
});

test('builds the Prague Tile visual input from the supplied local PNG', async () => {
  const result = buildMaterialImagePrompt('tilepark-prague-rf400');
  assert.equal(result.materialId, 'tilepark-prague-rf400');
  assert.equal(result.referenceImageSrc, '/materials/tilepark-prague-rf400.png');
  assert.match(result.prompt, /deep teal-blue \/ blue-green color/);
  assert.match(result.prompt, /glossy reflective glaze/);
  assert.match(result.prompt, /subtle irregular natural tonal variations/);
  const bytes = await readFile(new URL('../../public/materials/tilepark-prague-rf400.png', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,8)], [137,80,78,71,13,10,26,10]);
  assert.equal(bytes.readUInt32BE(16), 1024);
  assert.equal(bytes.readUInt32BE(20), 768);
});

test('builds the Ametsuchi Linen visual input from the supplied local JPEG', async () => {
  const result = buildMaterialImagePrompt('natsusobiku-ametsuchi-01');
  assert.equal(result.materialId, 'natsusobiku-ametsuchi-01');
  assert.equal(result.referenceImageSrc, '/materials/natsusobiku-ametsuchi-01.jpg');
  assert.match(result.prompt, /Natural heavyweight linen fabric in a soft undyed beige-greige color/);
  assert.match(result.prompt, /dense plain-weave construction/);
  assert.match(result.prompt, /natural slubs/);
  const bytes = await readFile(new URL('../../public/materials/natsusobiku-ametsuchi-01.jpg', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,3)], [255,216,255]);
  assert.ok(bytes.length < 400000);
});

test('builds the Shoji Paper visual input and uses the supplied local PNG', async () => {
  const result = buildMaterialImagePrompt('daiso-shoji-paper-01');
  assert.equal(result.referenceImageSrc, '/materials/daiso-shoji-paper-01.png');
  assert.match(result.prompt, /Traditional Japanese shoji paper material/);
  assert.match(result.prompt, /fine irregularly interwoven natural-looking fibers/);
  assert.match(result.prompt, /not cotton fabric, wool felt, plastic film/);
  const bytes = await readFile(new URL('../../public/materials/daiso-shoji-paper-01.png', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,8)], [137,80,78,71,13,10,26,10]);
  assert.equal(bytes.length, 2536853);
});

test('builds the Wool Felt visual input and uses the supplied local PNG', async () => {
  const result = buildMaterialImagePrompt('wool-felt-01');
  assert.equal(result.referenceImageSrc, '/materials/wool-felt-01.png');
  assert.match(result.prompt, /Wool felt material, dense non-woven fibrous textile surface/);
  assert.match(result.prompt, /No visible weave grid, no glossy coating/);
  const bytes = await readFile(new URL('../../public/materials/wool-felt-01.png', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,8)], [137,80,78,71,13,10,26,10]);
  assert.equal(bytes.length, 2798372);
});

test('builds the Bamboo visual input and uses the supplied local PNG', async () => {
  const result = buildMaterialImagePrompt('bamboo-slat-01');
  assert.equal(result.referenceImageSrc, '/materials/bamboo-slat-01.png');
  assert.match(result.prompt, /Bamboo slat material, composed of narrow vertical bamboo strips/);
  assert.match(result.prompt, /No exaggerated gloss, no heavy roughness/);
  const bytes = await readFile(new URL('../../public/materials/bamboo-slat-01.png', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,8)], [137,80,78,71,13,10,26,10]);
  assert.equal(bytes.length, 1742072);
});

test('builds the Acrylic Sheet four-finish visual input and uses the supplied local PNG', async () => {
  const result = buildMaterialImagePrompt('acrylic-sheet-01');
  assert.equal(result.materialId, 'acrylic-sheet-01');
  assert.equal(result.referenceImageSrc, '/materials/acrylic-sheet-01.png');
  assert.match(result.prompt, /acrylic sheet material sample showing four distinct surface finishes/);
  assert.match(result.prompt, /exact 2x2 grid/);
  assert.match(result.prompt, /frosted off-white acrylic surface/);
  assert.match(result.prompt, /warm sand-beige acrylic/);
  assert.match(result.prompt, /reflective silver-effect acrylic surface/);
  assert.match(result.prompt, /raised square-pyramid facets/);
  const bytes = await readFile(new URL('../../public/materials/acrylic-sheet-01.png', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,8)], [137,80,78,71,13,10,26,10]);
  assert.equal(bytes.length, 1731788);
});

test('builds the updated Split Marble Gray image prompt and uses the supplied local PNG', async () => {
  const result = buildMaterialImagePrompt('split-marble-gray');
  assert.equal(result.materialId, 'split-marble-gray');
  assert.equal(result.referenceImageSrc, '/materials/split-marble-gray.png');
  assert.match(result.prompt, /Photorealistic gray natural stone material surface/);
  assert.match(result.prompt, /densely distributed fine mineral grains/);
  assert.match(result.prompt, /Naturally randomized granular distribution/);
  assert.match(result.prompt, /opaque, hard mineral surface/);
  assert.match(result.prompt, /No exaggerated marble veins/);
  const bytes = await readFile(new URL('../../public/materials/split-marble-gray.png', import.meta.url));
  assert.deepEqual([...bytes.subarray(0,8)], [137,80,78,71,13,10,26,10]);
  assert.equal(bytes.length, 4406240);
});

test('rejects materials without a fixed image-generation prompt', () => {
  assert.throws(() => buildMaterialImagePrompt('jute'), /registered material image prompt/i);
  assert.throws(() => buildMaterialImagePrompt('not-registered'), /registered material image prompt/i);
  assert.throws(() => buildMaterialImagePrompt('suiren-sq-su1010-20'), /registered material image prompt/i);
});
