import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';

const GENERATION_REFERENCE_ERROR='GENERATION_REFERENCE_IMAGE_UNAVAILABLE';

/** Experiment-only Library textures. These entries do not extend the formal sample-photo whitelist. */
export const GENERATION_REFERENCE_IMAGES=Object.freeze({
  jute:Object.freeze({
    file:'materials/generation-reference-library/jute-user-texture.png',
    generationReferenceImage:'/materials/generation-reference-library/jute-user-texture.png',
    mime:'image/png',width:1536,height:1024,
    sha256:'a7120324e7bfd40b69d810ed6389814bfa57dd1c591e56436dcd3f827588b91d',
    sourceImage:'D:/深黑粗织天然纤维纹理.png',
    sourceSha256:'a7120324e7bfd40b69d810ed6389814bfa57dd1c591e56436dcd3f827588b91d',
    compositionV1Approved:true,
    approvalSource:'designer_confirmation',
    compositionV1ApprovalScope:'living-room-composition-v1-generation-pilot',
    sourceKind:'ai-generated-texture',
    experimentOnly:true,
  }),
  'wool-felt-01':Object.freeze({
    file:'materials/wool-felt-01.png',
    generationReferenceImage:'/materials/wool-felt-01.png',
    mime:'image/png',width:1254,height:1254,
    sha256:'ccef410b5296d34ff3839fb52a600cac119fe6671c3de90c39caa62c81e22011',
    sourceLibraryImage:'/materials/wool-felt-01.png',
    sourceSha256:'ccef410b5296d34ff3839fb52a600cac119fe6671c3de90c39caa62c81e22011',
    compositionV1Approved:true,
    approvalSource:'designer_confirmation',
    compositionV1ApprovalScope:'living-room-composition-v1-generation-pilot',
    experimentOnly:true,
  }),
  cork:Object.freeze({
    file:'materials/cork-01.jpg',
    generationReferenceImage:'/materials/cork-01.jpg',
    mime:'image/jpeg',width:1133,height:768,
    sha256:'093f682b5597f50857f37d066da841e141597930e761fecb4c0bca817e62f666',
    sourceLibraryImage:'/materials/cork-01.jpg',
    sourceSha256:'093f682b5597f50857f37d066da841e141597930e761fecb4c0bca817e62f666',
    compositionV1Approved:true,
    approvalSource:'designer_confirmation',
    compositionV1ApprovalScope:'living-room-composition-v1-generation-pilot',
    experimentOnly:true,
  }),
});

function unavailable(message,materialIds) {
  return Object.assign(new Error(message),{
    code:GENERATION_REFERENCE_ERROR,
    ...(materialIds?.length?{materialIds}:{}),
  });
}

/** Load only this separate, experiment-only mapping; never promotes entries to the formal whitelist. */
export async function loadGenerationReferenceImages(materials,{
  references=GENERATION_REFERENCE_IMAGES,
  read=readFile,
}={}) {
  if (!Array.isArray(materials) || materials.length!==3) {
    throw unavailable('Three experiment generation references are required.');
  }
  const missing=materials.filter(material=>!Object.hasOwn(references,material?.materialId) ||
    references[material.materialId]?.experimentOnly!==true).map(material=>material?.materialId);
  if (missing.length) throw unavailable('Experiment generation reference is unavailable.',missing);

  const result=[];
  for (const {materialId} of materials) {
    result.push(await loadGenerationReferenceImage(materialId,{references,read}));
  }
  return result;
}

export async function loadGenerationReferenceImage(materialId,{references=GENERATION_REFERENCE_IMAGES,read=readFile}={}) {
  const entry=Object.hasOwn(references,materialId)?references[materialId]:null;
  if (!entry || entry.experimentOnly!==true ||
      !/^materials\/[a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg)$/i.test(entry.file) ||
      entry.file.split(/[\\/]/).includes('..') ||
      !/^image\/(?:png|jpeg)$/.test(entry.mime) ||
      !/^[a-f0-9]{64}$/.test(entry.sha256 || '') ||
      !Number.isInteger(entry.width) || !Number.isInteger(entry.height)) {
    throw unavailable(`Invalid experiment generation reference for ${materialId}.`,[materialId]);
  }

  let bytes;
  try {
    bytes=await read(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ process.cwd(),'public',entry.file));
  } catch {
    throw unavailable(`Experiment generation reference cannot be read for ${materialId}.`,[materialId]);
  }
  const signature=Buffer.isBuffer(bytes) && (entry.mime==='image/png'
    ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : bytes[0]===255 && bytes[1]===216 && bytes[2]===255);
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length>10*1024*1024 || !signature ||
      createHash('sha256').update(bytes).digest('hex')!==entry.sha256) {
    throw unavailable(`Invalid experiment generation image bytes for ${materialId}.`,[materialId]);
  }

  try {
    const {default:sharp}=await import('sharp');
    const image=sharp(bytes,{limitInputPixels:64_000_000,failOn:'error'});
    const metadata=await image.metadata();
    if (metadata.format!==(entry.mime==='image/png'?'png':'jpeg') ||
        metadata.width!==entry.width || metadata.height!==entry.height ||
        metadata.width>8000 || metadata.height>8000 || (metadata.pages || 1)!==1) {
      throw new Error('Image metadata mismatch.');
    }
    await image.raw().toBuffer();
  } catch {
    throw unavailable(`Invalid experiment generation image for ${materialId}.`,[materialId]);
  }
  return `data:${entry.mime};base64,${bytes.toString('base64')}`;
}
