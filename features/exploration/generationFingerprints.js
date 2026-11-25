import {createHash} from 'node:crypto';

function hash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function generationFingerprints(spaceType, compiled) {
  const referenceImages=compiled.imageManifest.map(({role,materialId,sha256})=>({role,materialId,sha256}));
  const configuration={
    model:compiled.request.model,parameters:compiled.request.parameters,promptVersion:compiled.version,
    materialPromptVersion:compiled.materialPromptVersion,promptHash:compiled.promptSha256,
  };
  return {
    referenceImages,configuration,configurationHash:hash(configuration),
    inputHash:hash({spaceType,referenceImages}),
  };
}
