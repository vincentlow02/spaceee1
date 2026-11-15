import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {buildQwenImageEditRequest} from '../../lib/qwenImageRequest.js';
import {VERIFIED_MATERIAL_REFERENCES} from './materialReferenceImages.js';
import {
  GENERATION_REFERENCE_IMAGES,
  loadGenerationReferenceImages,
} from './generationReferenceImages.js';

const materials=['jute','wool-felt-01','cork'].map((materialId,index)=>({
  materialId,position:index+1,priority:index+1,
}));

test('Library generation references stay isolated from formal sample-photo whitelist',async()=>{
  assert.deepEqual(Object.keys(GENERATION_REFERENCE_IMAGES).sort(),['cork','jute','wool-felt-01']);
  assert.deepEqual(Object.keys(VERIFIED_MATERIAL_REFERENCES).sort(),['cork','jute','wool-felt-01']);
  assert.equal(VERIFIED_MATERIAL_REFERENCES.jute.file,'IMG_1629.jpeg');
  assert.equal(VERIFIED_MATERIAL_REFERENCES['wool-felt-01'].file,'IMG_1786.jpeg');
  assert.equal(VERIFIED_MATERIAL_REFERENCES.cork.file,'IMG_1723.jpeg');
  for (const entry of Object.values(GENERATION_REFERENCE_IMAGES)) {
    assert.equal(entry.experimentOnly,true);
    assert.equal(entry.reference_image_approved,undefined);
  }

  const jute=GENERATION_REFERENCE_IMAGES.jute;
  const mapped=await readFile(`public${jute.generationReferenceImage}`);
  assert.equal(jute.sourceImage,'D:/深黑粗织天然纤维纹理.png');
  assert.equal(jute.sourceSha256,jute.sha256);
  assert.equal(createHash('sha256').update(mapped).digest('hex'),jute.sha256);
});

test('generation reference loader validates original Library assets and crop in selected order',async()=>{
  const images=await loadGenerationReferenceImages(materials);
  assert.equal(images.length,3);
  for (const [index,item] of materials.entries()) {
    const entry=GENERATION_REFERENCE_IMAGES[item.materialId];
    assert.equal(images[index].startsWith(`data:${entry.mime};base64,`),true);
    const bytes=Buffer.from(images[index].split(',')[1],'base64');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
    const metadata=await sharp(bytes,{failOn:'error'}).metadata();
    assert.equal(metadata.format,entry.mime==='image/png'?'png':'jpeg');
    assert.equal(metadata.width,entry.width);
    assert.equal(metadata.height,entry.height);
    await sharp(bytes,{failOn:'error'}).raw().toBuffer();
  }
});

test('isolated mock request changes only Image 2 to 4 source assets',async()=>{
  const images=await loadGenerationReferenceImages(materials);
  const baseBytes=await readFile('public/images/space-bases/livingroom-neutral.png');
  const base=`data:image/png;base64,${baseBytes.toString('base64')}`;
  const prompt='Fixed Four-Image Compact Prompt mock fixture.';
  const request=buildQwenImageEditRequest(prompt,base,'qwen-image-2.1-turbo','living-room',images);
  const content=request.input.messages[0].content;

  assert.equal(request.model,'qwen-image-2.1-turbo');
  assert.deepEqual(request.parameters,{n:1,size:'1536*1024',prompt_extend:false,watermark:false});
  assert.deepEqual(content,[{image:base},...images.map(image=>({image})),{text:prompt}]);
  assert.equal(content.filter(item=>typeof item.image==='string').length,4);
});

test('generation references reject unlisted materials and tampered image bytes',async()=>{
  await assert.rejects(loadGenerationReferenceImages([
    {materialId:'unlisted-material'},materials[1],materials[2],
  ]),error=>error.code==='GENERATION_REFERENCE_IMAGE_UNAVAILABLE');

  const references={...GENERATION_REFERENCE_IMAGES,jute:{
    ...GENERATION_REFERENCE_IMAGES.jute,
    sha256:'0'.repeat(64),
  }};
  await assert.rejects(loadGenerationReferenceImages(materials,{references}),
    error=>error.code==='GENERATION_REFERENCE_IMAGE_UNAVAILABLE');
});
