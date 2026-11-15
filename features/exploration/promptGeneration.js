import { getMaterialById } from '../../lib/materials/materials.js';
import { validateGenerationSnapshot } from './generationRequest.js';
import { getSpaceType } from './spaceTypes.js';
import { BEDROOM_PROMPT_V1 } from './bedroomPrompt.js';
import { TEA_ROOM_PROMPT_V1 } from './teaRoomPrompt.js';
import { LIVING_ROOM_PROMPT_V1 } from './livingRoomPrompt.js';
import { LIVING_ROOM_PROMPT_V11 } from './livingRoomPromptV11.js';
import { PERSONAL_LOUNGE_PROMPT_V1 } from './personalLoungePrompt.js';
import { PERSONAL_LOUNGE_PROMPT_V12 } from './personalLoungePromptV12.js';
import { PERSONAL_LOUNGE_PROMPT_V13 } from './personalLoungePromptV13.js';
import { STUDIO_PROMPT_V1 } from './studioPrompt.js';
import { STUDIO_PROMPT_V11 } from './studioPromptV11.js';
import { BATHROOM_PROMPT_V1 } from './bathroomPrompt.js';
import { BATHROOM_PROMPT_V12 } from './bathroomPromptV12.js';
import { LIVING_ROOM_COMPOSITION_V1, LIVING_ROOM_COMPOSITION_V1_VERSION } from './livingRoomCompositionV1.js';

export const SPATIAL_PROMPT_VERSION = 'v4-six-spaces-1';

const fixedRules = [
  'Priority 1 — Fixed Space Geometry: Use the supplied image as the fixed architectural shell. Preserve the room proportions, structural geometry, floor/wall/ceiling boundaries, existing openings, camera viewpoint, scale and perspective. Keep existing openings usable and unobstructed.',
  'Create a complete interior design. Add and arrange furniture, lighting, spatial elements and material applications within the preserved shell.',
  'Priority 2 — Material Identity: Preserve all three selected material appearances, including their color, texture, tactile relief, finish, reflection and light transmission as described below.',
].join(' ');

const outputConstraints = [
  'Return one complete, coherent, fully furnished photorealistic interior appropriate to the requested space, with practical circulation.',
  'Do not return an empty shell, unfinished proposal, material board, sample board, split screen, collage, texture swatches or floor plan.',
  'No text, labels, diagrams, borders or interface elements.',
].join(' ');

const sharedDirection = [
  'Create a complete, coherent interior grounded in all three selected materials. Include appropriate furnishings, lighting and practical circulation.',
  'Freely design the layout, spatial elements, furniture, supporting finishes and material applications. Choose how and where to integrate each material; the selection order does not assign fixed surfaces or equal areas.',
  'Make tactile experience central through inviting, reachable material surfaces, readable texture and thoughtful contrasts in touch. Preserve the supplied material definitions; do not invent fibers, roughness, gloss or transparency.',
  'Show all three selected materials recognizably as integrated parts of the interior rather than isolated samples. Use lighting and viewing scale to reveal their surface character while retaining a cohesive, usable interior.',
];

function materialPromptBlock(material, index) {
  const { profileV2, name, category } = material;
  const visualDefinition = profileV2?.visualProfileVersion === 'V3'
    ? profileV2.finalVisualDefinition?.compactPromptBlock
    : null;
  const guidance = visualDefinition || material.materialPrompt ||
    `Use the registered ${name} sample as the visual source of truth; avoid unsupported texture or performance claims.`;
  return [
    `MATERIAL ${index + 1}`,
    '',
    `Name: ${name}`,
    ...(category ? [`Category: ${category}`] : []),
    '',
    'Material-specific Prompt:',
    guidance,
  ].join('\n');
}

/** Deterministic material-only compiler. Snapshot order is the material order. */
export function buildSpatialPrompt(input, {referenceMode='A',generationStrategy=null} = {}) {
  const snapshot = validateGenerationSnapshot(input);
  if (generationStrategy?.id===LIVING_ROOM_COMPOSITION_V1_VERSION && snapshot.spaceType==='living-room') {
    return {
      prompt:LIVING_ROOM_COMPOSITION_V1,
      promptVersion:LIVING_ROOM_COMPOSITION_V1_VERSION,
      selectedMaterialIds:snapshot.materials.map(material=>material.materialId),
      materialPromptBlocks:[],
      fixedRules:[],
    };
  }
  const space = getSpaceType(snapshot.spaceType || 'living-room');
  const selectedMaterialIds = snapshot.materials.map(material => material.materialId);
  const materialPromptBlocks = selectedMaterialIds.map((id, index) => materialPromptBlock(getMaterialById(id), index));
  const prompt = snapshot.spaceType === 'bathroom' ? [
    referenceMode === 'B' ? BATHROOM_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0] : BATHROOM_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0].replace(
      /\r?\n\r?\nImages 2, 3, and 4 are visual references for the three selected physical materials, in their corresponding order\. Use them together with the supplied material descriptions to faithfully preserve each material's authentic appearance\./,
      '',
    ),
    BATHROOM_PROMPT_V12,
    'MATERIALS',
    ...materialPromptBlocks,
  ].join('\n\n') : snapshot.spaceType === 'studio' ? [
    referenceMode === 'B' ? STUDIO_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0] : STUDIO_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0].replace(
      /\r?\n\r?\nImages 2, 3, and 4 are reference images for the three selected physical materials, in their corresponding order\. Use these references together with the supplied material descriptions to preserve their authentic visual identity\./,
      '',
    ),
    STUDIO_PROMPT_V11,
    'MATERIALS',
    ...materialPromptBlocks,
  ].join('\n\n') : snapshot.spaceType === 'personal-lounge' ? [
    referenceMode === 'B' ? PERSONAL_LOUNGE_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0] : PERSONAL_LOUNGE_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0].replace(
      /\r?\n\r?\nImages 2, 3, and 4 are visual references for the three selected physical materials, in their corresponding order\. Use these references together with the supplied material descriptions to preserve their authentic appearance\./,
      '',
    ),
    PERSONAL_LOUNGE_PROMPT_V12,
    PERSONAL_LOUNGE_PROMPT_V13,
    'MATERIALS',
    ...materialPromptBlocks,
  ].join('\n\n') : snapshot.spaceType === 'living-room' ? [
    referenceMode === 'B' ? LIVING_ROOM_PROMPT_V1.split('\n\nCORE PRIORITIES')[0] : LIVING_ROOM_PROMPT_V1.split('\n\nCORE PRIORITIES')[0].replace(
      '\nWhen material reference images are provided, Images 2, 3, and 4 represent the three selected physical materials in their corresponding order. Use these images together with the supplied material descriptions to preserve their authentic visual appearance.',
      '',
    ),
    LIVING_ROOM_PROMPT_V11,
    'MATERIALS',
    ...materialPromptBlocks,
  ].join('\n\n') : snapshot.spaceType === 'tea-room' ? [
    referenceMode === 'B' ? TEA_ROOM_PROMPT_V1 : TEA_ROOM_PROMPT_V1.replace(
      '\nImages 2, 3, and 4 are visual references for the three selected physical materials, in their corresponding order. Preserve their authentic visual identity faithfully.',
      '',
    ),
    'MATERIALS',
    ...materialPromptBlocks,
  ].join('\n\n') : snapshot.spaceType === 'bedroom' ? [
    referenceMode === 'B' ? BEDROOM_PROMPT_V1 : BEDROOM_PROMPT_V1.replace(
      '\nImages 2, 3, and 4 are reference images for the three selected physical materials. Preserve their real visual identity faithfully.',
      '',
    ),
    'MATERIALS',
    ...materialPromptBlocks,
  ].join('\n\n') : [
    'SHARED RULES',
    fixedRules,
    ...sharedDirection,
    ...(referenceMode==='B' ? ['IMAGE REFERENCES',
      'Image 1 is the space base image. Images 2, 3, and 4 are the visual references for MATERIAL 1, MATERIAL 2, and MATERIAL 3 respectively.'] : []),
    'SPACE CONTEXT',
    `Space: ${space.name}. Design ${space.context}.`,
    'MATERIALS',
    ...materialPromptBlocks,
    'OUTPUT CONSTRAINTS',
    outputConstraints,
  ].join('\n\n');

  return {
    prompt,
    promptVersion: snapshot.spaceType === 'bathroom' ? 'bathroom-v1.2'
      : snapshot.spaceType === 'studio' ? 'studio-v1.1'
      : snapshot.spaceType === 'personal-lounge' ? 'personal-lounge-v1.3'
      : snapshot.spaceType === 'living-room' ? 'living-room-v1.1'
      : snapshot.spaceType === 'tea-room' ? 'tea-room-v1'
      : snapshot.spaceType === 'bedroom' ? 'bedroom-v1' : SPATIAL_PROMPT_VERSION,
    selectedMaterialIds,
    materialPromptBlocks,
    fixedRules,
  };
}
