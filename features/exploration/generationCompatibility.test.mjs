import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isGenerationId,resolveGenerationId} from './generationTrace.js';
import {prepareGenerationRequest} from './generationRequest.js';
import {validateCloudRecord} from './cloudContract.js';
import {projectGenerationStatus} from './generationRecovery.js';

const fixture=JSON.parse(readFileSync(new URL('./fixtures/generationCompatibility.json',import.meta.url),'utf8'));

test('current and legacy snapshots normalize through the canonical generation contract',()=>{
  const current=prepareGenerationRequest({snapshot:fixture.snapshots.current}).snapshot;
  const legacy=prepareGenerationRequest({snapshot:fixture.snapshots.legacy}).snapshot;
  assert.deepEqual(current.materials.map(item=>item.position),[1,2,3]);
  assert.deepEqual(legacy.materials.map(item=>item.position),[3,1,2]);
  assert.deepEqual(legacy.materials.map(item=>item.materialId),[
    'wool-felt-01','natural-rubber-01','bamboo-slat-01',
  ]);
  assert.equal(legacy.sessionId,'unspecified-session');
  assert.equal(legacy.createdAt,null);
  assert.equal('legacyClientMetadata' in legacy,false);
  assert.equal('legacyLabel' in legacy.materials[0],false);
});

test('current and persisted legacy generation IDs retain UUID identity semantics',()=>{
  for (const id of Object.values(fixture.generationIds)) {
    assert.equal(isGenerationId(id),true);
    assert.equal(resolveGenerationId(id),id);
  }
  assert.equal(isGenerationId('legacy-generation-1'),false);
  assert.equal(isGenerationId(resolveGenerationId('legacy-generation-1')),true);
});

test('both current and legacy saved versions remain accepted by the History contract',()=>{
  for (const version of fixture.savedVersions) {
    const snapshot=fixture.snapshots[version.snapshot];
    const record={
      id:version.generationId,spaceId:version.spaceId,version:version.version,
      initialRequest:'A calm, material-led room.',userRequest:'',
      snapshot,
    };
    const materials=validateCloudRecord({id:version.spaceId,title:'Compatibility room'},record);
    assert.deepEqual(materials.map(item=>item.position),[1,2,3]);
    assert.ok(materials.every(item=>typeof item.name==='string'));
  }
});

test('legacy queue and persistence statuses keep one stable client projection',()=>{
  for (const entry of fixture.statuses) {
    const result=projectGenerationStatus(entry.backend,entry.progress,entry.result);
    assert.deepEqual(result,{state:entry.state,progress:entry.display,terminal:entry.terminal});
  }
});
