import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGenerationResponsePayload } from './generationResponse.js';

const response = {
  imageUrl: 'https://example.invalid/result.png',
  requestId: 'request-123',
  sessionId: 'session-123',
  prompt: 'The exact server prompt sent to Qwen.',
  promptVersion: 'v2',
  selectedMaterialIds: ['japanese-igusa', 'oak-knotty-e190', 'black-transparent-pvc-01'],
  materialPromptBlocks: ['MATERIAL 1', 'MATERIAL 2', 'MATERIAL 3'],
  fixedRules: 'Fixed geometry rules.',
};

test('development response exposes the exact server prompt for inspection', () => {
  const payload = buildGenerationResponsePayload(response, 'development');
  assert.deepEqual(payload.debug, {
    promptVersion: response.promptVersion,
    selectedMaterialIds: response.selectedMaterialIds,
    materialPromptBlocks: response.materialPromptBlocks,
    fixedRules: response.fixedRules,
    prompt: response.prompt,
  });
  assert.equal(payload.imageUrl, response.imageUrl);
});

test('production response does not expose the prompt or debug payload', () => {
  const payload = buildGenerationResponsePayload(response, 'production');
  assert.equal(Object.hasOwn(payload, 'debug'), false);
  assert.equal(Object.hasOwn(payload, 'prompt'), false);
});
