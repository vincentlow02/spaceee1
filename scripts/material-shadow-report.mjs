import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runOfflineShadowEntry } from './material-shadow-offline-entry.mjs';

export async function createShadowEntryArtifacts() {
  const off = await runOfflineShadowEntry({shadow: false});
  const on = await runOfflineShadowEntry();
  assert.equal(on.status, 200);
  assert.deepEqual(on.response, off.response);
  assert.deepEqual(on.payloads, off.payloads);
  assert.deepEqual(on.calls, off.calls);
  assert.equal(on.calls.network, 0);
  const comparison = on.comparisons[0];
  assert.equal(comparison.v2.status, 'compiled_for_review');
  const finalPayload = on.payloads[0];
  const legacyPrompt = finalPayload.input.messages[0].content[1].text;
  assert.equal(legacyPrompt, comparison.legacyPrompt);
  const sourceImage = finalPayload.input.messages[0].content[0].image;
  const sourceBytes = Buffer.from(sourceImage.split(',')[1], 'base64');
  assert.deepEqual([...sourceBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const payload = structuredClone(finalPayload);
  payload.input.messages[0].content[0].image = '[actual fixed base-room PNG bytes omitted from this non-sendable review preview]';
  const applications = comparison.v2.materials.map(material => {
    const original = on.response.spatialPlan.materialAssignments.find(item => item.materialId === material.materialId);
    return {materialId: material.materialId, name: material.name, application: material.application,
      location: material.location, visibility: material.visibility, applicationStatus: material.applicationStatus,
      matchesProductionPlan: original.application === material.application && original.location === material.location &&
        original.visibility === material.visibility};
  });
  assert.ok(applications.every(item => item.matchesProductionPlan));
  return {
    legacyPrompt, v2Prompt: comparison.v2.prompt,
    applicationPlan: {source: on.entrypoint, legacySpatialPlan: on.response.spatialPlan,
      shadowValidatedSpatialPlan: comparison.v2.spatialPlan, materials: applications},
    payloadPreview: {sendable: false, actualPromptSource: 'Legacy', payload,
      image: {publicPath: '/images/space-base.png', byteLength: sourceBytes.length,
        sha256: createHash('sha256').update(sourceBytes).digest('hex')}},
    evidenceReport: {
      source: on.entrypoint, selectedMaterialIds: comparison.selectedMaterialIds, userDescribe: 'coffee shop',
      mockBoundaries: on.mockBoundaries, calls: on.calls,
      shadowOff: {calls: off.calls, comparisons: off.comparisons.length},
      identicalLegacyResponse: true, identicalImagePayload: true,
      legacyPromptLength: legacyPrompt.length, v2PromptLength: comparison.v2.promptLength,
      readiness: comparison.readiness, compilerDiagnostics: comparison.v2.diagnostics,
      mapping: applications,
      internalMarkerLeaks: /needs_application_review|PROFILE_NOT_GENERATION_READY|CONCEPT ONLY/.test(comparison.v2.prompt),
      paidCalls: 0, liveModeEnabled: false,
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const artifacts = await createShadowEntryArtifacts();
  const output = new URL('../docs/materials/phase2b/', import.meta.url);
  await mkdir(output, {recursive: true});
  for (const [filename, value] of Object.entries({
    'A-legacy-final-prompt.txt': `${artifacts.legacyPrompt}\n`,
    'B-v2-final-prompt.txt': `${artifacts.v2Prompt}\n`,
    'C-material-application-plan.json': `${JSON.stringify(artifacts.applicationPlan, null, 2)}\n`,
    'D-final-payload-preview.json': `${JSON.stringify(artifacts.payloadPreview, null, 2)}\n`,
    'E-evidence-readiness-report.json': `${JSON.stringify(artifacts.evidenceReport, null, 2)}\n`,
  })) await writeFile(new URL(filename, output), value);
  console.log(JSON.stringify({entrypoint: artifacts.evidenceReport.source,
    calls: artifacts.evidenceReport.calls, legacyLength: artifacts.legacyPrompt.length,
    v2Length: artifacts.v2Prompt.length, mapping: artifacts.applicationPlan.materials.every(item => item.matchesProductionPlan)}));
}
