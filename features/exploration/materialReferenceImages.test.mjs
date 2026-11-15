import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {loadMaterialReferenceImages,VERIFIED_MATERIAL_REFERENCES} from './materialReferenceImages.js';
import {buildSpatialPrompt} from './promptGeneration.js';
import {BEDROOM_PROMPT_V1} from './bedroomPrompt.js';
import {TEA_ROOM_PROMPT_V1} from './teaRoomPrompt.js';
import {PERSONAL_LOUNGE_PROMPT_V1} from './personalLoungePrompt.js';
import {PERSONAL_LOUNGE_PROMPT_V12} from './personalLoungePromptV12.js';
import {PERSONAL_LOUNGE_PROMPT_V13} from './personalLoungePromptV13.js';
import {STUDIO_PROMPT_V1} from './studioPrompt.js';
import {STUDIO_PROMPT_V11} from './studioPromptV11.js';
import {BATHROOM_PROMPT_V1} from './bathroomPrompt.js';
import {BATHROOM_PROMPT_V12} from './bathroomPromptV12.js';
import {buildQwenImageEditRequest} from '../../lib/qwenImageRequest.js';
import {loadSpaceBaseImage} from '../../lib/spaceBaseImageCore.js';
import {readFile} from 'node:fs/promises';
import {getGenerationCandidateMaterials} from '../../lib/materials/materials.js';

const materials=['jute','cork','wool-felt-01'].map((materialId,i)=>({
  materialId,position:i+1,priority:i+1,
}));
const snapshot={status:'captured',spaceType:'living-room',materials};

test('formal whitelist verifies the three approved references and rejects every other material',async()=>{
  const ids=['jute','wool-felt-01','cork'];
  const selected=ids.map((materialId,position)=>({materialId,position:position+1,priority:position+1}));
  const data=await loadMaterialReferenceImages(selected);
  assert.equal(data.length,3);
  for (const [index,id] of ids.entries()) {
    const entry=VERIFIED_MATERIAL_REFERENCES[id];
    assert.equal(entry.reference_image_approved,true);
    assert.equal(entry.approval_source,'designer_confirmation');
    assert.equal(entry.physical_verified,false);
    assert.equal(data[index].startsWith('data:image/jpeg;base64,'),true);
  }
  assert.equal(Object.keys(VERIFIED_MATERIAL_REFERENCES).length,3);
  const others=getGenerationCandidateMaterials().map(item=>item.id).filter(id=>!ids.includes(id));
  assert.equal(others.length,12);
  for (const id of others) await assert.rejects(
    loadMaterialReferenceImages([{materialId:id},selected[1],selected[2]]),
    {code:'MATERIAL_REFERENCE_UNAVAILABLE'},id,
  );
});

test('Living Room V1 roles and material blocks match image inputs',()=>{
  const a=buildSpatialPrompt(snapshot,{referenceMode:'A'});
  const b=buildSpatialPrompt(snapshot,{referenceMode:'B'});
  const base='data:image/jpeg;base64,AA==';
  const refs=['data:image/png;base64,AQ==','data:image/png;base64,Ag==','data:image/png;base64,Aw=='];
  assert.equal(a.promptVersion,'living-room-v1.1');
  assert.doesNotMatch(a.prompt,/Images 2, 3, and 4/);
  assert.match(b.prompt,/Images 2, 3, and 4 represent/);
  assert.deepEqual(a.materialPromptBlocks,b.materialPromptBlocks);
  assert.deepEqual(buildQwenImageEditRequest(a.prompt,base,undefined,'living-room').input.messages[0].content.filter(x=>x.image).map(x=>x.image),[base]);
  assert.deepEqual(buildQwenImageEditRequest(b.prompt,base,undefined,'living-room',refs).input.messages[0].content.filter(x=>x.image).map(x=>x.image),[base,...refs]);
});

test('bedroom image roles match Mode A and B image inputs',()=>{
  const bedroom={...snapshot,spaceType:'bedroom'};
  const base='data:image/png;base64,AA==';
  const references=['data:image/png;base64,AQ==','data:image/png;base64,Ag==','data:image/png;base64,Aw=='];
  const a=buildSpatialPrompt(bedroom,{referenceMode:'A'});
  const b=buildSpatialPrompt(bedroom,{referenceMode:'B'});
  const aContent=buildQwenImageEditRequest(a.prompt,base,undefined,'bedroom').input.messages[0].content;
  const bContent=buildQwenImageEditRequest(b.prompt,base,undefined,'bedroom',references).input.messages[0].content;
  assert.equal(aContent.filter(item=>item.image).length,1);
  assert.equal(bContent.filter(item=>item.image).length,4);
  assert.match(a.prompt,/Image 1 is the base architectural shell/);
  assert.doesNotMatch(a.prompt,/Images 2, 3, and 4/);
  assert.match(b.prompt,/Images 2, 3, and 4 are reference images/);
  assert.deepEqual(a.materialPromptBlocks,b.materialPromptBlocks);
});

test('Personal Lounge V1 uses ordered material blocks and image roles for both modes',async()=>{
  const lounge={...snapshot,spaceType:'personal-lounge'};
  const a=buildSpatialPrompt(lounge,{referenceMode:'A'});
  const b=buildSpatialPrompt(lounge,{referenceMode:'B'});
  assert.equal(b.promptVersion,'personal-lounge-v1.3');
  assert.equal(b.prompt,[PERSONAL_LOUNGE_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0],PERSONAL_LOUNGE_PROMPT_V12,PERSONAL_LOUNGE_PROMPT_V13,'MATERIALS',...b.materialPromptBlocks].join('\n\n'));
  assert.doesNotMatch(a.prompt,/Images 2, 3, and 4/);
  assert.match(b.prompt,/Images 2, 3, and 4 are visual references/);
  assert.deepEqual(a.materialPromptBlocks,b.materialPromptBlocks);
  assert.deepEqual(b.selectedMaterialIds,materials.map(m=>m.materialId));
  const base=await loadSpaceBaseImage('personal-lounge');
  const bytes=await readFile(new URL('../../public/images/space-bases/personal-lounge.jpg',import.meta.url));
  assert.equal(base,`data:image/jpeg;base64,${bytes.toString('base64')}`);
  const refs=['data:image/png;base64,AQ==','data:image/png;base64,Ag==','data:image/png;base64,Aw=='];
  for (const [built,images,expected] of [[a,undefined,[base]],[b,refs,[base,...refs]]]) {
    const content=buildQwenImageEditRequest(built.prompt,base,undefined,'personal-lounge',images).input.messages[0].content;
    assert.deepEqual(content.filter(x=>x.image).map(x=>x.image),expected);
    assert.equal(content.at(-1).text,built.prompt);
  }
});

test('Studio V1 keeps ordered material blocks and image roles in both modes',async()=>{
  const studio={...snapshot,spaceType:'studio'};
  const a=buildSpatialPrompt(studio,{referenceMode:'A'});
  const b=buildSpatialPrompt(studio,{referenceMode:'B'});
  assert.equal(b.promptVersion,'studio-v1.1');
  assert.equal(b.prompt,[STUDIO_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0],STUDIO_PROMPT_V11,'MATERIALS',...b.materialPromptBlocks].join('\n\n'));
  assert.doesNotMatch(a.prompt,/Images 2, 3, and 4/);
  assert.match(b.prompt,/Images 2, 3, and 4 are reference images/);
  assert.deepEqual(a.materialPromptBlocks,b.materialPromptBlocks);
  assert.deepEqual(b.selectedMaterialIds,materials.map(m=>m.materialId));
  const base=await loadSpaceBaseImage('studio');
  const bytes=await readFile(new URL('../../public/images/space-bases/studio.jpg',import.meta.url));
  assert.equal(base,`data:image/jpeg;base64,${bytes.toString('base64')}`);
  const refs=['data:image/png;base64,AQ==','data:image/png;base64,Ag==','data:image/png;base64,Aw=='];
  for (const [built,images,expected] of [[a,undefined,[base]],[b,refs,[base,...refs]]]) {
    const content=buildQwenImageEditRequest(built.prompt,base,undefined,'studio',images).input.messages[0].content;
    assert.deepEqual(content.filter(x=>x.image).map(x=>x.image),expected);
    assert.equal(content.at(-1).text,built.prompt);
  }
});

test('Bathroom V1 keeps ordered material blocks and image roles in both modes',async()=>{
  const bathroom={...snapshot,spaceType:'bathroom'};
  const a=buildSpatialPrompt(bathroom,{referenceMode:'A'});
  const b=buildSpatialPrompt(bathroom,{referenceMode:'B'});
  assert.equal(b.promptVersion,'bathroom-v1.2');
  assert.equal(b.prompt,[BATHROOM_PROMPT_V1.split(/\r?\n\r?\n## CORE PRIORITIES/)[0],BATHROOM_PROMPT_V12,'MATERIALS',...b.materialPromptBlocks].join('\n\n'));
  assert.doesNotMatch(a.prompt,/Images 2, 3, and 4/);
  assert.match(b.prompt,/Images 2, 3, and 4 are visual references/);
  assert.deepEqual(a.materialPromptBlocks,b.materialPromptBlocks);
  assert.deepEqual(b.selectedMaterialIds,materials.map(m=>m.materialId));
  const base=await loadSpaceBaseImage('bathroom');
  const bytes=await readFile(new URL('../../public/images/space-bases/Bathroom.png',import.meta.url));
  assert.equal(base,`data:image/png;base64,${bytes.toString('base64')}`);
  const refs=['data:image/png;base64,AQ==','data:image/png;base64,Ag==','data:image/png;base64,Aw=='];
  for (const [built,images,expected] of [[a,undefined,[base]],[b,refs,[base,...refs]]]) {
    const content=buildQwenImageEditRequest(built.prompt,base,undefined,'bathroom',images).input.messages[0].content;
    assert.deepEqual(content.filter(x=>x.image).map(x=>x.image),expected);
    assert.equal(content.at(-1).text,built.prompt);
  }
});

test('Tea Room V1 keeps prompt, materials, image roles, and base routing aligned',async()=>{
  const tea={...snapshot,spaceType:'tea-room'};
  const builtA=buildSpatialPrompt(tea,{referenceMode:'A'});
  const builtB=buildSpatialPrompt(tea,{referenceMode:'B'});
  assert.equal(builtA.promptVersion,'tea-room-v1');
  assert.equal(builtB.promptVersion,'tea-room-v1');
  assert.equal(builtB.prompt,[TEA_ROOM_PROMPT_V1,'MATERIALS',...builtB.materialPromptBlocks].join('\n\n'));
  assert.ok(!builtA.prompt.includes('Images 2, 3, and 4'));
  assert.match(builtB.prompt,/Images 2, 3, and 4 are visual references/);
  assert.doesNotMatch(builtA.prompt,/Space: Tea Room|a tea room for tea and quiet gatherings/);
  for (const text of [builtA.prompt,builtB.prompt]) {
    assert.doesNotMatch(text,/Space: Living Room|central window position|fully furnished photorealistic living room/i);
    assert.match(text,/MATERIAL 1\s+Name: Jute/);
    assert.match(text,/MATERIAL 2\s+Name: Cork/);
    assert.match(text,/MATERIAL 3\s+Name: Wool Felt/);
  }
  assert.deepEqual(builtA.materialPromptBlocks,builtB.materialPromptBlocks);
  const base=await readFile(new URL('../../public/images/space-bases/tea-room.png',import.meta.url));
  const image=await loadSpaceBaseImage('tea-room');
  assert.equal(image,`data:image/png;base64,${base.toString('base64')}`);
  const references=['data:image/png;base64,AQ==','data:image/png;base64,Ag==','data:image/png;base64,Aw=='];
  const a=buildQwenImageEditRequest(builtA.prompt,image,undefined,'tea-room').input.messages[0].content;
  const b=buildQwenImageEditRequest(builtB.prompt,image,undefined,'tea-room',references).input.messages[0].content;
  assert.deepEqual(a.filter(item=>item.image).map(item=>item.image),[image]);
  assert.deepEqual(b.filter(item=>item.image).map(item=>item.image),[image,...references]);
  assert.equal(b[4].text,builtB.prompt);
});

test('unverified, malformed, missing and oversized references fail closed',async()=>{
  assert.equal(Object.keys(VERIFIED_MATERIAL_REFERENCES).length,3);
  const entry={verified:true,file:'test.png',mime:'image/png',sha256:'0'.repeat(64)};
  const references=Object.fromEntries(materials.map(m=>[m.materialId,entry]));
  for (const bytes of [Buffer.from('bad'),Buffer.alloc(10*1024*1024+1),Buffer.from([137,80,78,71,13,10,26,10])]) {
    await assert.rejects(loadMaterialReferenceImages(materials,{references,read:async()=>bytes}),
      error=>error.code==='MATERIAL_REFERENCE_UNAVAILABLE');
  }
  const truncated=Buffer.from([137,80,78,71,13,10,26,10]);
  const truncatedRefs=Object.fromEntries(materials.map(m=>[m.materialId,{
    ...entry,sha256:createHash('sha256').update(truncated).digest('hex'),
  }]));
  await assert.rejects(loadMaterialReferenceImages(materials,{references:truncatedRefs,read:async()=>truncated}),
    error=>error.code==='MATERIAL_REFERENCE_UNAVAILABLE');
  await assert.rejects(loadMaterialReferenceImages(materials,{references,read:async()=>{throw new Error('missing');}}),
    error=>error.code==='MATERIAL_REFERENCE_UNAVAILABLE');
  await assert.rejects(loadMaterialReferenceImages(materials,{references:{
    ...references,jute:{...entry,file:'../other.png'},
  },read:async()=>Buffer.alloc(1)}),error=>error.code==='MATERIAL_REFERENCE_UNAVAILABLE');
});

test('verified JPEG retains the original bytes and MIME',async()=>{
  const bytes=await sharp({create:{width:2,height:2,channels:3,background:'#777777'}}).jpeg().toBuffer();
  const entry={verified:true,file:'sample.jpg',mime:'image/jpeg',
    sha256:createHash('sha256').update(bytes).digest('hex')};
  const references=Object.fromEntries(materials.map(m=>[m.materialId,entry]));
  const images=await loadMaterialReferenceImages(materials,{references,read:async()=>bytes});
  assert.deepEqual(images,materials.map(()=>`data:image/jpeg;base64,${bytes.toString('base64')}`));
  const wrongMime=Object.fromEntries(materials.map(m=>[m.materialId,{...entry,mime:'image/png'}]));
  await assert.rejects(loadMaterialReferenceImages(materials,{references:wrongMime,read:async()=>bytes}),
    error=>error.code==='MATERIAL_REFERENCE_UNAVAILABLE');
});
