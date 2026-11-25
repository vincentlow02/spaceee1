import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareDirectMaterialGeneration} from '../features/exploration/directMaterialGenerationV1.mjs';
import {generationFingerprints} from '../features/exploration/generationFingerprints.js';
import fixture from '../docs/examples/spaceee-evaluation-v1.json' with {type:'json'};

export const dimensions=['materialFidelity','spatialConsistency','ruleAdherence','visualQuality','reliability'];

export async function prepareBenchmark(dataset=fixture) {
  const cases=[];
  for (const item of dataset.cases) {
    const compiled=await prepareDirectMaterialGeneration(item);
    if (compiled.status!=='ready') throw new Error(`Fixture could not compile: ${item.id}`);
    cases.push({...item,...generationFingerprints(item.spaceType,compiled)});
  }
  return {datasetVersion:dataset.version,cases};
}

export function evaluationTemplate(manifest) {
  return manifest.cases.map(({id,inputHash})=>({
    caseId:id,inputHash,generationId:null,evaluatedAt:null,method:null,
    scores:Object.fromEntries(dimensions.map(dimension=>[dimension,null])),
  }));
}

export function benchmarkReport(manifest, observations, generationReport) {
  const fixtures=new Map(manifest.cases.map(row=>[row.id,row]));
  const generations=new Map(generationReport.generations.map(row=>[row.generationId,row]));
  const observed=new Map();
  const usedGenerations=new Set();
  for (const row of observations) {
    const item=fixtures.get(row.caseId);
    if (!item || row.inputHash!==item.inputHash || observed.has(item.id)) throw new Error(`Invalid or duplicate case: ${row.caseId}`);
    if (row.generationId && (!generations.has(row.generationId) || usedGenerations.has(row.generationId))) {
      throw new Error(`Missing or reused generation: ${row.caseId}`);
    }
    if (row.generationId) usedGenerations.add(row.generationId);
    observed.set(item.id,row);
  }
  const cases=manifest.cases.map(item=>{
    const observation=observed.get(item.id);
    const evidence=generations.get(observation?.generationId);
    for (const key of ['model','promptVersion','materialPromptVersion','promptHash']) {
      if (evidence?.[key] && evidence[key]!==item.configuration[key]) throw new Error(`Configuration mismatch for ${item.id}: ${key}`);
    }
    if (evidence?.inputHash && evidence.inputHash!==item.inputHash) throw new Error(`Different generation inputs: ${item.id}`);
    if (evidence?.configurationHash && evidence.configurationHash!==item.configurationHash) throw new Error(`Different generation configuration: ${item.id}`);
    const verifiedConfiguration=Boolean(evidence?.model && evidence?.promptVersion && evidence?.promptHash &&
      evidence?.inputHash && evidence?.configurationHash);
    const method=observation?.method ?? null;
    const scores=Object.fromEntries(dimensions.map(key=>{
      const value=observation?.scores?.[key] ?? null;
      if (value!==null && (!method || !Number.isInteger(value) || value<1 || value>5)) throw new Error(`Invalid score: ${item.id}/${key}`);
      return [key,value];
    }));
    return {
      caseId:item.id,inputHash:item.inputHash,spaceType:item.spaceType,materialIds:item.materialIds,
      configuration:item.configuration,verifiedConfiguration,generationId:evidence?.generationId ?? null,
      observedAt:evidence?.observedAt ?? null,
      evaluatedAt:observation?.evaluatedAt ?? null,method,scores,outcome:evidence?.status ?? 'unmeasured',
      providerMs:evidence?.attempts?.[0]?.latencyMs ?? null,
      firstVisibleMs:evidence?.timings?.firstVisibleMs ?? null,
      downloadEnabledMs:evidence?.timings?.downloadEnabledMs ?? null,
      estimatedUsd:evidence?.unknownCostAttempts===0 ? evidence.estimatedUsd : null,
    };
  });
  return {datasetVersion:manifest.datasetVersion,cases};
}

export function compareBenchmarks(baseline, candidate) {
  if (baseline.datasetVersion!==candidate.datasetVersion || baseline.cases.length!==candidate.cases.length) {
    throw new Error('Benchmark runs use different datasets.');
  }
  const previous=new Map(baseline.cases.map(row=>[row.caseId,row]));
  return candidate.cases.map(next=>{
    const before=previous.get(next.caseId);
    if (!before || before.inputHash!==next.inputHash) throw new Error(`Benchmark inputs changed: ${next.caseId}`);
    const comparable=before.verifiedConfiguration && next.verifiedConfiguration;
    const delta=(a,b)=>comparable && Number.isFinite(a) && Number.isFinite(b) ? b-a : null;
    const scoreDeltas=Object.fromEntries(dimensions.map(key=>[key,
      before.method && before.method===next.method ? delta(before.scores[key],next.scores[key]) : null,
    ]));
    const providerMs=delta(before.providerMs,next.providerMs);
    const firstVisibleMs=delta(before.firstVisibleMs,next.firstVisibleMs);
    const downloadEnabledMs=delta(before.downloadEnabledMs,next.downloadEnabledMs);
    const estimatedUsd=delta(before.estimatedUsd,next.estimatedUsd);
    const savedRegression=comparable && before.outcome==='saved' && ['failed','save_failed','needs_review'].includes(next.outcome);
    const regressions=[
      ...Object.entries(scoreDeltas).filter(([,value])=>value<0).map(([key])=>key),
      ...(savedRegression ? ['savedOutcome'] : []),
      ...Object.entries({providerMs,firstVisibleMs,downloadEnabledMs}).filter(([key,value])=>
        value>Math.max(250,before[key]*0.1)).map(([key])=>key),
      ...(estimatedUsd!==null && estimatedUsd>0.0000005 ? ['estimatedUsd'] : []),
    ];
    return {caseId:next.caseId,comparable,before:before.outcome,after:next.outcome,
      scoreDeltas,providerMs,firstVisibleMs,downloadEnabledMs,estimatedUsd,regressions};
  });
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [command,...paths]=process.argv.slice(2);
  const json=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''));
  let result;
  if (command==='prepare' && !paths.length) result=await prepareBenchmark();
  else if (command==='template' && paths.length===1) result=evaluationTemplate(await json(paths[0]));
  else if (command==='report' && paths.length===3) result=benchmarkReport(...await Promise.all(paths.map(json)));
  else if (command==='compare' && paths.length===2) result=compareBenchmarks(...await Promise.all(paths.map(json)));
  else throw new Error('Usage: spaceee-benchmark.mjs prepare | template MANIFEST | report MANIFEST OBSERVATIONS GENERATIONS | compare BASELINE CANDIDATE');
  console.log(JSON.stringify(result,null,2));
}
