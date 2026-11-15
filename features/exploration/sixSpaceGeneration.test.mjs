import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {SPACE_TYPES} from './spaceTypes.js';
import {prepareGenerationRequest} from './generationRequest.js';
import {savePendingGeneration,readPendingGenerations} from './generationRecovery.js';
import {createGenerationId} from './generationTrace.js';

const materials=['jute','oak-knotty-e190','wool-felt-01'].map((materialId,i)=>({
  materialId,position:i+1,priority:i+1,
}));
const expected={
  'living-room':['livingroom-neutral.png','image/png','Living Room','a living room for relaxation and conversation'],
  'personal-lounge':['personal-lounge.jpg','image/jpeg','Personal Lounge','a personal lounge for quiet individual activities'],
  'tea-room':['tea-room.png','image/png','Tea Room','a tea room for tea and quiet gatherings'],
  bedroom:['bedroom.png','image/png','Bedroom','a bedroom for rest and sleep'],
  bathroom:['Bathroom.png','image/png','Bathroom','a bathroom for bathing and personal care'],
  studio:['studio.jpg','image/jpeg','Studio','a studio for creative work'],
};

test('space configuration has exactly six unique supported IDs',()=>{
  assert.deepEqual(SPACE_TYPES.map(space=>space.id).sort(),Object.keys(expected).sort());
  const livingRoom=SPACE_TYPES.find(space=>space.id==='living-room');
  assert.equal(livingRoom.displayImage,'/images/space-bases/livingroom.png');
  assert.equal(livingRoom.generationBaseImage,'/images/space-bases/livingroom-neutral.png');
  for (const space of SPACE_TYPES.filter(space=>space.id!=='living-room')) {
    assert.equal(space.displayImage,space.generationBaseImage);
  }
});

test('neutral living room base matches the supplied image',async()=>{
  const bytes=await readFile(new URL('../../public/images/space-bases/livingroom-neutral.png',import.meta.url));
  const metadata=await sharp(bytes).metadata();
  assert.equal(metadata.format,'png');
  assert.deepEqual([metadata.width,metadata.height],[1536,1024]);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'f07ece00e360e6065f679b1eac9b7ae98d34da6252e7a5794810c36932aae26d');
});

test('bedroom base is a valid PNG',async()=>{
  const root=new URL('../../public/images/space-bases/',import.meta.url);
  const metadata=await sharp(await readFile(new URL('bedroom.png',root)),{failOn:'error'}).metadata();
  assert.equal(metadata.format,'png');
  assert.ok(metadata.width > 0 && metadata.height > 0);
  await sharp(await readFile(new URL('bedroom.png',root)),{failOn:'error'}).raw().toBuffer();
});

test('new request rejects missing or invalid type and old snapshots remain readable',()=>{
  for (const spaceType of [undefined,null,'unknown','../../secret']) {
    assert.throws(()=>prepareGenerationRequest({snapshot:{status:'captured',spaceType,materials}},{requireSpaceType:true}),
      /valid spaceType/);
  }
  assert.equal(prepareGenerationRequest({snapshot:{status:'captured',materials}}).snapshot.spaceType,undefined);
});

test('pending records retain the space type while old records remain readable',()=>{
  const values=new Map();
  const storage={getItem:key=>values.get(key) || null,setItem:(key,value)=>values.set(key,value)};
  const record={generationId:createGenerationId(),ownerId:createGenerationId(),spaceId:createGenerationId(),
    version:1,mode:'inline',createdAt:Date.now(),snapshot:{status:'captured',spaceType:'studio',materials}};
  assert.equal(savePendingGeneration(record,storage),true);
  assert.equal(readPendingGenerations(storage)[0].snapshot.spaceType,'studio');
  const {spaceType,...oldSnapshot}=record.snapshot;
  assert.equal(spaceType,'studio');
  assert.equal(savePendingGeneration({...record,generationId:createGenerationId(),snapshot:oldSnapshot},storage),true);
  assert.equal(readPendingGenerations(storage).length,2);
});
