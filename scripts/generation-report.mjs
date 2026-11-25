import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {GenerationTraceEventSchema,isGenerationId,safeTraceErrorCode,safeTraceMetadata} from '../features/exploration/generationTrace.js';
import rates from './generation-pricing.json' with {type:'json'};

const byTime = (a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp) || a.event_id.localeCompare(b.event_id);
const integer = value=>Number.isSafeInteger(value) && value>=0 ? value : null;
const usd = micros=>micros===null ? null : micros/1_000_000;

export function parseTraceInput(input) {
  let rows;
  try {
    const value=JSON.parse(input);
    rows=Array.isArray(value) ? value : [value];
  } catch {
    rows=input.split(/\r?\n/).flatMap(line=>{
      const marker='spaceee.trace ';
      const index=line.indexOf(marker);
      try {return [JSON.parse(index<0 ? line.trim() : line.slice(index+marker.length).trim())];}
      catch {return [];}
    });
  }
  return rows.flatMap(row=>{
    if (!row || typeof row!=='object') return [];
    const {safe_metadata,metadata}=row;
    const event=Object.fromEntries(Object.keys(GenerationTraceEventSchema.shape)
      .filter(key=>key!=='metadata').map(key=>[key,row[key]]));
    const result=GenerationTraceEventSchema.safeParse({...event,metadata:safeTraceMetadata(safe_metadata ?? metadata)});
    return result.success ? [result.data] : [];
  });
}

function estimate(event, model, region, reportedImages) {
  if (!event || reportedImages===null) return null;
  if (event.metadata.image_count>0 && reportedImages!==event.metadata.image_count) return null;
  const date=new Date(event.timestamp).toISOString().slice(0,10);
  const rate=rates.filter(rate=>rate.provider===event.metadata.provider && rate.model===model &&
    rate.region===region && rate.effectiveFrom<=date).sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  if (!rate) return null;
  const amount=integer(rate.unitPriceMicros*reportedImages);
  return amount===null ? null : {...rate,estimatedMicros:amount};
}

function imageAttempts(events) {
  const byAttempt=new Map();
  for (const event of events.filter(event=>event.event_type==='image.provider')) {
    // The historical inline path allowed one provider call per generation.
    const key=event.attempt_id ?? 'legacy';
    const items=byAttempt.get(key) ?? [];
    items.push(event);
    byAttempt.set(key,items);
  }
  return [...byAttempt.entries()].map(([key,items])=>{
    const first=items.find(event=>event.status==='started');
    const terminal=items.find(event=>['completed','failed'].includes(event.status));
    const model=terminal?.metadata.model ?? first?.metadata.model ?? null;
    const region=terminal?.metadata.provider_region ?? first?.metadata.provider_region ?? null;
    const usage=terminal?.metadata ?? {};
    const reportedImages=integer(usage.reported_image_count);
    const pricing=estimate(terminal,model,region,reportedImages);
    return {
      attemptId:key==='legacy' ? null : key,
      model,region,providerRequestId:usage.provider_request_id ?? null,
      status:terminal?.status ?? 'unknown',latencyMs:terminal?.duration_ms ?? null,errorCode:terminal?.error_code ?? null,
      returnedImages:integer(usage.image_count),reportedImages,inputTokens:integer(usage.input_tokens),
      outputTokens:integer(usage.output_tokens),reasoningTokens:integer(usage.reasoning_tokens),
      estimatedUsd:usd(pricing?.estimatedMicros ?? null),pricing,actualInvoiceAmount:null,
    };
  });
}

function summarizeDurations(values) {
  const ordered=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if (!ordered.length) return null;
  const middle=Math.floor(ordered.length/2);
  return {samples:ordered.length,minMs:ordered[0],maxMs:ordered.at(-1),
    medianMs:ordered.length%2 ? ordered[middle] : (ordered[middle-1]+ordered[middle])/2};
}

export function buildGenerationReport(events, jobs=[]) {
  const grouped=new Map();
  const byJob=new Map();
  for (const job of jobs) {
    if (!isGenerationId(job?.generation_id) ||
      !['running','image_generated','save_failed','saved','failed','needs_review'].includes(job.status)) continue;
    byJob.set(job.generation_id,job);
    grouped.set(job.generation_id,new Map());
  }
  for (const event of events) {
    if (!grouped.has(event.generation_id)) grouped.set(event.generation_id,new Map());
    grouped.get(event.generation_id).set(event.event_id,event);
  }
  const generations=[...grouped.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([generationId,rows])=>{
    const ordered=[...rows.values()].sort(byTime);
    const job=byJob.get(generationId);
    const backend=ordered.filter(event=>event.scope==='backend');
    const front=ordered.filter(event=>event.scope==='frontend'&&event.stage==='frontend_result');
    const find=(items,name,status='completed')=>items.find(event=>event.event_type===name && event.status===status);
    const prompt=find(backend,'prompt.compile')?.metadata ?? {};
    const attempts=imageAttempts(backend);
    const observedSaved=find(backend,'generation.saved');
    const duration=name=>front.find(event=>event.event_type===`experience.${name}` &&
      event.status==='completed' && event.duration_ms!==null)?.duration_ms ?? null;
    const estimatedMicros=attempts.reduce((sum,item)=>sum+(item.pricing?.estimatedMicros ?? 0),0);
    const pricedAttempts=attempts.filter(item=>item.pricing!==null).length;
    return {
      generationId,observedAt:ordered[0]?.timestamp ?? null,status:job?.status ?? (observedSaved ? 'saved' :
        find(backend,'generation.needs_review','failed') ? 'needs_review' :
        find(backend,'persistence.save_failed','failed') ? 'save_failed' :
        find(backend,'generation.api','failed') ? 'failed' : 'unknown'),
      abandoned:Boolean(job?.abandoned_at),
      model:attempts.find(item=>item.model)?.model ?? null,
      promptVersion:prompt.prompt_version ?? null,materialPromptVersion:prompt.material_prompt_version ?? null,
      promptHash:prompt.prompt_hash ?? null,
      inputHash:prompt.input_hash ?? null,configurationHash:prompt.configuration_hash ?? null,
      timings:{
        previewReceivedMs:duration('preview_received'),firstVisibleMs:duration('image_visible'),
        downloadEnabledMs:duration('download_enabled'),savedResultReceivedMs:duration('saved_result_received'),
        serverSavedMs:observedSaved?.duration_ms ?? null,
        persistenceAttempts:backend.filter(event=>event.event_type==='persistence.persisting' && event.status!=='started')
          .map(({attempt_id,status,duration_ms})=>({attemptId:attempt_id,status,durationMs:duration_ms})),
      },
      recoverySource:observedSaved?.metadata.source ?? find(front,'experience.saved_result_received')?.metadata.source ?? null,
      errors:[...new Set([...ordered.map(event=>event.error_code),job?.error_code && safeTraceErrorCode(job.error_code)].filter(Boolean))],
      latencyAudit:ordered.filter(event=>event.event_type.startsWith('latency.'))
        .map(({event_type,scope,status,duration_ms,error_code,metadata})=>({
          event:event_type,scope,status,durationMs:duration_ms,errorCode:error_code,metadata,
        })),
      attempts,pricedAttempts,unknownCostAttempts:attempts.length-pricedAttempts,
      estimatedMicros:pricedAttempts ? estimatedMicros : null,estimatedUsd:pricedAttempts ? usd(estimatedMicros) : null,
      actualInvoiceAmount:null,
    };
  });
  const saved=generations.filter(generation=>generation.status==='saved').length;
  const totalImageAttempts=generations.reduce((sum,g)=>sum+g.attempts.length,0);
  const unknownCostAttempts=generations.reduce((sum,g)=>sum+g.unknownCostAttempts,0);
  const knownEstimate=generations.reduce((sum,g)=>sum+(g.estimatedMicros ?? 0),0);
  const missingProviderEvidence=generations.filter(g=>!g.attempts.length).length;
  const latencyDurations=new Map();
  for (const generation of generations) {
    for (const event of generation.latencyAudit) {
      if (event.status!=='completed' || event.durationMs===null) continue;
      const key=event.event;
      const values=latencyDurations.get(key) ?? [];
      values.push(event.durationMs);
      latencyDurations.set(key,values);
    }
  }
  const latencySummary=Object.fromEntries([...latencyDurations].map(([key,values])=>[key,summarizeDurations(values)]));
  latencySummary['image.provider']=summarizeDurations(generations.flatMap(generation=>
    generation.attempts.filter(attempt=>attempt.status==='completed').map(attempt=>attempt.latencyMs)));
  return {aggregate:{
    generations:generations.length,successfulSavedGenerations:saved,totalImageAttempts,unknownCostAttempts,missingProviderEvidence,
    knownEstimatedSpendUsd:totalImageAttempts>unknownCostAttempts ? usd(knownEstimate) : null,
    knownSpendPerSavedGenerationUsd:saved && totalImageAttempts>unknownCostAttempts ? usd(knownEstimate)/saved : null,
    costPerSuccessfulSavedGenerationUsd:saved && totalImageAttempts && !unknownCostAttempts && !missingProviderEvidence
      ? usd(knownEstimate)/saved : null,
    actualInvoiceAmount:null,
  },latencySummary,generations};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2);
  const jobIndex=args.indexOf('--jobs');
  const jobsPath=jobIndex<0 ? null : args.splice(jobIndex,2)[1];
  if (!args.length || (jobIndex>=0 && !jobsPath)) {
    console.error('Usage: node scripts/generation-report.mjs [--jobs jobs.json] <events.json|server.log> [...]');
    process.exitCode=1;
  } else {
    const events=(await Promise.all(args.map(path=>readFile(path,'utf8')))).flatMap(parseTraceInput);
    const jobs=jobsPath ? JSON.parse(await readFile(jobsPath,'utf8')) : [];
    console.log(JSON.stringify(buildGenerationReport(events,jobs),null,2));
  }
}
