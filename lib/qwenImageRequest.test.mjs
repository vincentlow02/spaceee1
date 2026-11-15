import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildQwenImageEditRequest } from './qwenImageRequest.js';
import { SPACE_BASE_IMAGE } from '../features/exploration/spatialTemplate.js';
import { buildSpatialPrompt } from '../features/exploration/promptGeneration.js';
import { buildGenerationResponsePayload } from '../features/exploration/generationResponse.js';

const snapshot = {
  status:'captured',
  sessionId:'qwen-request-test',
  materials:['japanese-igusa','oak-knotty-e190','daiso-shoji-paper-01'].map((materialId,index) => ({
    position:index+1,
    priority:index+1,
    materialId,
  })),
};

test('the fixed base PNG is valid and matches the configured spatial aspect ratio', async () => {
  const image = await readFile(new URL('../public/images/space-base.png',import.meta.url));
  assert.deepEqual([...image.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  assert.ok(image.length < 10 * 1024 * 1024);
  assert.equal(image.readUInt32BE(16),SPACE_BASE_IMAGE.width);
  assert.equal(image.readUInt32BE(20),SPACE_BASE_IMAGE.height);
  const [width,height]=SPACE_BASE_IMAGE.outputSize.split('*').map(Number);
  assert.equal(width/height,SPACE_BASE_IMAGE.width/SPACE_BASE_IMAGE.height);
});

test('material-only generation sends one base room and one fixed server prompt', async () => {
  const bytes = await readFile(new URL('../public/images/space-base.png',import.meta.url));
  const baseImage = `data:image/png;base64,${bytes.toString('base64')}`;
  const compiled = buildSpatialPrompt(snapshot);
  const request = buildQwenImageEditRequest(compiled.prompt,baseImage);
  const content = request.input.messages[0].content;

  assert.equal(request.model,'qwen-image-2.1-turbo');
  assert.deepEqual(content,[{image:baseImage},{text:compiled.prompt}]);
  assert.deepEqual(request.parameters,{n:1,size:'1280*960',prompt_extend:false,watermark:false});
  assert.match(compiled.prompt,/Space: Living Room/);
  assert.match(compiled.prompt,/Make tactile experience central/);
  for (const name of ['Japanese Igusa','Oak Knotty E190','Shoji Paper']) {
    assert.ok(compiled.prompt.includes(name));
  }
  assert.doesNotMatch(compiled.prompt,/SpatialPlan|USER SPACE DESCRIPTION|libraryImagePrompt|Professional architectural material sample photography/);
  assert.equal(buildGenerationResponsePayload({
    ...compiled,imageUrl:'https://example.invalid/result.png',sessionId:snapshot.sessionId,
  },'development').debug.prompt,content[1].text);
});

test('rejects unsupported models and untrusted image input before submitting to Qwen', () => {
  assert.throws(
    () => buildQwenImageEditRequest('Edit the base','data:image/png;base64,AA==','qwen-image-plus'),
    error => error.code === 'INVALID_IMAGE_EDIT_MODEL',
  );
  assert.throws(
    () => buildQwenImageEditRequest('Edit the base','https://example.com/image.png'),
    error => error.code === 'INVALID_IMAGE_EDIT_INPUT',
  );
  assert.throws(
    () => buildQwenImageEditRequest('Edit the base',null),
    error => error.code === 'INVALID_IMAGE_EDIT_INPUT',
  );
});
