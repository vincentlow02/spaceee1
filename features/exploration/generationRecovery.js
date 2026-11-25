import { isGenerationId } from './generationTrace.js';
import { getSpaceType } from './spaceTypes.js';

export const PENDING_GENERATIONS_KEY='spaceee-pending-generations-v1';
const MAX_RECORDS=8;
const dismissedThisPage=new Set();

function validRecord(value) {
  return value && isGenerationId(value.generationId) && isGenerationId(value.ownerId) &&
    isGenerationId(value.spaceId) && Number.isInteger(value.version) &&
    value.version>=1 && value.version<=1000 &&
    Array.isArray(value.snapshot?.materials) && value.snapshot.materials.length===3 &&
    value.snapshot.materials.every(item=>item && Number.isInteger(item.position) &&
      item.position>=1 && item.position<=3 && item.priority===item.position &&
      typeof item.materialId==='string' && item.materialId.length<=80) &&
    new Set(value.snapshot.materials.map(item=>item.position)).size===3 &&
    (value.snapshot.spaceType===undefined || Boolean(getSpaceType(value.snapshot.spaceType))) &&
    (value.initialRequest===undefined || (typeof value.initialRequest==='string' && value.initialRequest.length<=1000)) &&
    (value.userRequest===undefined || (typeof value.userRequest==='string' && value.userRequest.length<=1000)) &&
    ['submitting','queue','sync','inline'].includes(value.mode) &&
    Number.isFinite(value.createdAt);
}

function compactRecord(value) {
  return {
    generationId:value.generationId,ownerId:value.ownerId,spaceId:value.spaceId,
    version:value.version,mode:value.mode,createdAt:value.createdAt,
    ...(value.deferred === true ? {deferred:true} : {}),
    ...(value.mode==='inline' && isConfirmedGenerationFailure(value.failure)
      ? {failure:value.failure} : {}),
    ...(value.failure && /^[A-Z][A-Z0-9_]{0,63}$/.test(value.errorCode || '')
      ? {errorCode:value.errorCode} : {}),
    ...(value.errorCode==='MATERIAL_REFERENCE_UNAVAILABLE' && Array.isArray(value.unavailableMaterialIds)
      ? {unavailableMaterialIds:value.unavailableMaterialIds.filter(id=>
          value.snapshot.materials.some(material=>material.materialId===id)).slice(0,3)} : {}),
    // Older jobs retain their text for history only. New jobs do not store it.
    ...(value.initialRequest ? {initialRequest:value.initialRequest} : {}),
    ...(value.userRequest ? {userRequest:value.userRequest} : {}),
    snapshot:{status:'captured',sessionId:typeof value.snapshot.sessionId==='string'
      ? value.snapshot.sessionId.slice(0,120) : 'recovered-session',
      createdAt:typeof value.snapshot.createdAt==='string'?value.snapshot.createdAt.slice(0,40):null,
      ...(value.snapshot.spaceType ? {spaceType:value.snapshot.spaceType} : {}),
      ...(['A','B'].includes(value.snapshot.referenceMode) ? {referenceMode:value.snapshot.referenceMode} : {}),
      materials:[...value.snapshot.materials].sort((a,b)=>a.position-b.position).map(item=>({
        position:item.position,priority:item.priority,materialId:item.materialId,
        confidence:Number.isFinite(item.confidence)?item.confidence:0,
      }))},
    persistence:value.persistence && typeof value.persistence==='object'
      ? {spaceId:value.spaceId,version:value.version,
          title:typeof value.persistence.title==='string'?value.persistence.title.slice(0,80):'',
          initialRequest:typeof value.persistence.initialRequest==='string'
            ? value.persistence.initialRequest.slice(0,1000):''}
      : null,
  };
}

export function readPendingGenerations(storage=null) {
  try {
    const target=storage || globalThis.localStorage;
    const rows=JSON.parse(target.getItem(PENDING_GENERATIONS_KEY) || '[]');
    return Array.isArray(rows) ? rows.filter(validRecord).slice(-MAX_RECORDS).map(compactRecord) : [];
  } catch {return [];}
}

export function pendingForOwner(ownerId,storage=null) {
  return readPendingGenerations(storage).filter(record=>record.ownerId===ownerId)
    .sort((a,b)=>b.createdAt-a.createdAt);
}

export function pendingInlineGeneration(storage=null) {
  return readPendingGenerations(storage).filter(record=>record.mode!=='queue' && !record.deferred &&
      !dismissedThisPage.has(record.generationId))
    .sort((a,b)=>b.createdAt-a.createdAt)[0] || null;
}

export function isConfirmedGenerationFailure(kind) {
  return kind==='failed' || kind==='save_failed' || kind==='session_unavailable';
}

export function savePendingGeneration(record,storage=null) {
  if (!validRecord(record)) return false;
  try {
    const target=storage || globalThis.localStorage;
    const rows=readPendingGenerations(storage).filter(item=>item.generationId!==record.generationId);
    const serialized=JSON.stringify([...rows,compactRecord(record)].slice(-MAX_RECORDS));
    if (serialized.length>64_000) return false;
    target.setItem(PENDING_GENERATIONS_KEY,serialized);
    return true;
  } catch {return false;}
}

export function removePendingGeneration(generationId,ownerId,storage=null) {
  if (!isGenerationId(generationId) || !isGenerationId(ownerId)) return false;
  try {
    const target=storage || globalThis.localStorage;
    const rows=readPendingGenerations(storage);
    target.setItem(PENDING_GENERATIONS_KEY,JSON.stringify(rows.filter(row=>
      row.generationId!==generationId || row.ownerId!==ownerId)));
    return true;
  } catch {return false;}
}

export function dismissPendingGeneration(record, confirmedFailure) {
  if (!record?.ownerId) return;
  const persisted = confirmedFailure
    ? removePendingGeneration(record.generationId,record.ownerId)
    : savePendingGeneration({...record,deferred:true});
  if (!persisted) dismissedThisPage.add(record.generationId);
}

export function projectGenerationStatus(status,progress=null,result=null) {
  if (status==='queued' || status==='claimed') {
    return {state:'queued',progress:progress==='planning'?'planning':'queued',terminal:false};
  }
  if (status==='running') {
    return {state:'running',progress:progress==='planning'?'planning':progress==='image'?'generating':'working',terminal:false};
  }
  if (status==='image_generated') return {state:'image_generated',progress:'saving',terminal:false};
  if (status==='succeeded') {
    return {state:result?.serverPersisted?'saved':'image_generated',
      progress:result?.serverPersisted?'completed':'saving',terminal:true};
  }
  if (status==='save_failed') return {state:'save_failed',progress:'save_failed',terminal:true};
  if (status==='saved') return {state:'saved',progress:'completed',terminal:true};
  if (status==='failed') return {state:'failed',progress:'failed',terminal:true};
  if (status==='needs_review') return {state:'needs_review',progress:'needs_review',terminal:true};
  return {state:'checking',progress:'checking',terminal:false};
}

/** P5 and P6 are the source of truth; this is only a display projection. */
export function progressFromBackend(status,progress=null,result=null) {
  return projectGenerationStatus(status,progress,result).progress;
}

export function canRecheckStatus(kind) {
  return ['timeout','request_timeout','offline','unavailable','unknown','not_found','polling_paused','saved_without_result','invalid'].includes(kind);
}

export async function pollExistingGeneration({generationId,fetchStatus,sleep,signal,onStatus,
  now=Date.now,timeoutMs=10*60*1000,requestTimeoutMs=5000,retryNotFound=0}={}) {
  if (!isGenerationId(generationId)) throw new Error('INVALID_GENERATION_ID');
  const deadline=now()+timeoutMs;
  let delay=1000;
  let outcome='timeout',missing=0;
  while (now()<deadline) {
    if (signal?.aborted) throw new DOMException('Status checking stopped.','AbortError');
    try {
      const deadlineSignal=AbortSignal.timeout(Math.min(requestTimeoutMs,Math.max(1,deadline-now())));
      const requestSignal=signal ? AbortSignal.any([signal,deadlineSignal]) : deadlineSignal;
      const response=await fetchStatus(generationId,requestSignal);
      if (response.status===401) return {kind:'unauthorized'};
      if (response.status===403) return {kind:'forbidden'};
      if (response.status===429) {
        const value=response.headers.get('Retry-After');
        const retryAfterMs=value && /^\d+$/.test(value) ? Number(value)*1000 : Date.parse(value)-now();
        return {kind:'rate_limited',retryAfterMs:Number.isFinite(retryAfterMs)?Math.max(0,retryAfterMs):0};
      }
      if (response.status===404) {
        const body=await response.json().catch(()=>null);
        if (body?.errorCode!=='GENERATION_NOT_FOUND' || body.generationId!==generationId) return {kind:'unavailable'};
        if (++missing>retryNotFound) return {kind:'not_found',body};
        outcome='not_found';
      } else if (!response.ok) {
        missing=0;
        outcome='unavailable';
        onStatus?.({generationId,status:'network_unavailable',progress:null});
      } else {
        const body=await response.json();
        if (body.generationId!==generationId) return {kind:'invalid'};
        missing=0;
        outcome='timeout';
        onStatus?.(body);
        if (body.status==='preview_ready' && body.result?.previewReady===true) return {kind:'preview_ready',body};
        if (body.status==='abandoned') return {kind:body.reservationPending ? 'needs_review' : 'failed',body};
        const projection=projectGenerationStatus(body.status,body.progress,body.result);
        if (projection.terminal && ['image_generated','saved'].includes(projection.state)) {
          return body.result?.imageUrl ? {kind:'completed',body} : {kind:'saved_without_result',body};
        }
        if (['failed','needs_review','save_failed'].includes(projection.state)) return {kind:projection.state,body};
      }
    } catch(error) {
      if (signal?.aborted || error?.name==='AbortError') throw error;
      missing=0;
      outcome=error?.name==='TimeoutError' ? 'timeout' : 'offline';
      onStatus?.({generationId,status:'network_unavailable',progress:null});
    }
    if (now()>=deadline) break;
    await sleep(Math.min(delay,Math.max(0,deadline-now())),signal);
    delay=Math.min(Math.round(delay*1.5),5000);
  }
  return {kind:outcome};
}

export async function recordGenerationDismissal(generationId,{signal,exhibition=false}={}) {
  const deadline=AbortSignal.timeout(6000);
  const response=await fetch('/api/generation-jobs/abandon',{
    method:'POST',headers:{'Content-Type':'application/json',...(exhibition && {'X-Spaceee-Exhibition-Control':'1'})},
    body:JSON.stringify({generationId}),
    signal:signal ? AbortSignal.any([signal,deadline]) : deadline,
  });
  if (!response.ok || !(await response.json()).abandoned) throw new Error('ABANDON_FAILED');
}

export function waitForStatus(ms,signal) {
  return new Promise((resolve,reject)=>{
    if (signal?.aborted) return reject(new DOMException('Status checking stopped.','AbortError'));
    const timer=setTimeout(done,ms);
    function onAbort() {clearTimeout(timer);signal?.removeEventListener('abort',onAbort);reject(new DOMException('Status checking stopped.','AbortError'));}
    function done() {signal?.removeEventListener('abort',onAbort);resolve();}
    signal?.addEventListener('abort',onAbort,{once:true});
  });
}
