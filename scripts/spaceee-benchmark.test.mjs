import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../docs/examples/spaceee-evaluation-v1.json' with {type:'json'};
import {prepareDirectMaterialGeneration} from '../features/exploration/directMaterialGenerationV1.mjs';
import {generationFingerprints} from '../features/exploration/generationFingerprints.js';
import {MATERIALS} from '../lib/materials/materials.js';
import {SPACE_TYPES} from '../features/exploration/spaceTypes.js';
import {benchmarkReport,compareBenchmarks,evaluationTemplate} from './spaceee-benchmark.mjs';

test('benchmark covers every registered material, with three distinct cases per space',()=>{
  assert.equal(fixture.cases.length,18);
  assert.equal(new Set(fixture.cases.map(item=>item.id)).size,18);
  assert.equal(new Set(fixture.cases.map(item=>[item.spaceType,...[...item.materialIds].sort()].join('/'))).size,18);
  assert.deepEqual(new Set(fixture.cases.flatMap(item=>item.materialIds)),new Set(Object.keys(MATERIALS)));
  for (const {id} of SPACE_TYPES) assert.equal(fixture.cases.filter(item=>item.spaceType===id).length,3);
});

for (const item of fixture.cases) {
  test(`fixture ${item.id} compiles the furniture-only edit with the registered references`,async()=>{
    const compiled=await prepareDirectMaterialGeneration(item);
    assert.equal(compiled.status,'ready');
    assert.match(compiled.prompt,/DESIGNATED FURNITURE TARGETS/);
    assert.match(compiled.prompt,/Use Image 2, Image 3 and Image 4 exactly once each/);
    assert.match(compiled.prompt,/Preserve its camera, architecture, lighting and layout/);
    assert.equal(compiled.prompt.match(/^Target [123]:/gm)?.length,3);
    assert.deepEqual(compiled.imageManifest.slice(1).map(image=>image.materialId),[...item.materialIds].sort());
    assert.equal(compiled.request.input.messages[0].content.length,5);
    assert.equal(compiled.request.parameters.n,1);
    const hashes=generationFingerprints(item.spaceType,compiled);
    assert.match(hashes.inputHash,/^[a-f0-9]{64}$/);
    assert.match(hashes.configurationHash,/^[a-f0-9]{64}$/);
  });
}

test('offline benchmark detects paired regressions and rejects mismatched input evidence',()=>{
  const item={id:'sample',spaceType:'studio',materialIds:['jute','cork','wool-felt-01'],inputHash:'same',configurationHash:'config',
    configuration:{model:'qwen',promptVersion:'v3',promptHash:'hash'}};
  const manifest={datasetVersion:'offline-fixture',cases:[item]};
  const evidence={
    generationId:'fixture-id',model:'qwen',promptVersion:'v3',promptHash:'hash',inputHash:'same',configurationHash:'config',
    timings:{firstVisibleMs:1800},attempts:[{latencyMs:1000}],status:'saved',unknownCostAttempts:0,estimatedUsd:0.016,
  };
  const [template]=evaluationTemplate(manifest);
  assert.equal(benchmarkReport(manifest,[template],{generations:[]}).cases[0].outcome,'unmeasured');
  const observations=[{...template,generationId:'fixture-id',method:'human-v1',scores:{materialFidelity:4}}];
  const baseline=benchmarkReport(manifest,observations,{generations:[evidence]});
  const candidate=benchmarkReport(manifest,[{...observations[0],scores:{materialFidelity:3}}],
    {generations:[{...evidence,attempts:[{latencyMs:1600}],status:'save_failed'}]});
  assert.deepEqual(compareBenchmarks(baseline,candidate)[0].regressions,['materialFidelity','savedOutcome','providerMs']);
  assert.throws(()=>benchmarkReport(manifest,observations,{generations:[{...evidence,inputHash:'other'}]}),/Different generation inputs/);
  assert.throws(()=>compareBenchmarks(baseline,{...candidate,cases:[{...candidate.cases[0],inputHash:'other'}]}),/inputs changed/);
  const sparse=benchmarkReport(manifest,observations,{generations:[{...evidence,configurationHash:null}]});
  assert.equal(compareBenchmarks(baseline,sparse)[0].providerMs,null);
});
