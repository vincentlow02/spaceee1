'use client';

import * as local from './spaceHistory.js';
import { browserSupabase, ensureGuest } from '@/lib/supabase/browser';
import { IMAGE_LIMIT, IMAGE_TYPES, validImageSignature } from './cloudContract.js';
import {
  GENERATION_ATTEMPT_HEADER,
  GENERATION_TRACE_HEADER,
  createFrontendTrace,
  createGenerationId,
} from './generationTrace.js';
import { tracePersistenceStep } from './persistenceTrace.js';
import { persistFrontendGenerationEvents } from './generationJobsClient.js';
export { titleForSpace } from './spaceHistory.js';

export async function cloudRequest(url='/api/spaces', options={}) {
  const response = await fetch(url,{...options,cache:'no-store'});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Cloud history is unavailable.');
  return data;
}
const json = (method,body) => ({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

async function verifyStoredImage(bucket,path,image) {
  const {data,error}=await bucket.download(path);
  if (error || !data || data.type!==image.type || data.size!==image.size) {
    throw new Error('Stored image verification failed.');
  }
  const [storedBytes,expectedBytes]=await Promise.all([data.arrayBuffer(),image.arrayBuffer()]);
  const stored=new Uint8Array(storedBytes);
  const expected=new Uint8Array(expectedBytes);
  if (stored.some((byte,index)=>byte!==expected[index])) {
    throw new Error('Stored image does not match this generation.');
  }
}

export function fromCloud(space) {
  const versions = [...(space.space_generations || [])].sort((a,b) => b.generation_index-a.generation_index);
  return {
    id:space.id,ownerId:space.owner_id,title:space.title,createdAt:space.created_at,updatedAt:space.updated_at,
    latestVersion:versions[0]?.generation_index || 0,latestGenerationId:versions[0]?.id,
    thumbnail:versions[0] ? `/api/spaces/image?version=${versions[0].id}` : '',
    materials:space.selected_materials,description:space.description,spaceType:versions[0]?.snapshot?.spaceType || null,
    published:Boolean(space.shared_spaces?.length || space.shared_spaces?.generation_id),cloud:true,
  };
}

export async function historyPage({page=0,query='',scope='private',signal=AbortSignal.timeout(12_000)}={}) {
  if (scope === 'public') {
    const result = await cloudRequest(`/api/spaces?scope=public&page=${page}`,{signal});
    return {spaces:result.spaces.map(s => ({id:s.space_id,title:s.title,description:s.description,materials:s.selected_materials,createdAt:s.published_at,thumbnail:`/api/spaces/image?shared=${s.space_id}`,published:true})),hasMore:result.spaces.length===20};
  }
  await ensureGuest();
  const result = await cloudRequest(`/api/spaces?page=${page}&q=${encodeURIComponent(query)}`,{signal});
  return {spaces:result.spaces.filter(s=>s.space_generations?.length).map(fromCloud),hasMore:result.spaces.length===20};
}

export async function listSpacesWithStatus() {
  const cached = await local.listSpaces().catch(() => []);
  let guest;
  try {guest = await ensureGuest();} catch (error) {return {spaces:cached.filter(s => !s.ownerId),error};}
  const safeLocal = cached.filter(s => !s.ownerId || s.ownerId===guest.id);
  try {
    const {spaces} = await historyPage();
    // Cloud wins. Legacy/local-only records remain separately marked.
    return {
      spaces:[...spaces,...safeLocal.filter(s => !spaces.some(c => c.id===s.id) && !s.cloud)]
        .sort((a,b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
      error:null,
    };
  } catch (error) {return {spaces:safeLocal,error};}
}

export async function listSpaces() {
  return (await listSpacesWithStatus()).spaces;
}

export async function listGenerations(spaceId) {
  const cached = await local.listGenerations(spaceId).catch(() => []);
  let guest;
  try {guest = await ensureGuest();} catch {return cached.filter(r => !r.ownerId);}
  const safe = cached.filter(r => !r.ownerId || r.ownerId===guest.id);
  try {
    const {space,generations} = await cloudRequest(`/api/spaces?id=${spaceId}`);
    const cloud = generations.map(g => ({
      id:g.id,spaceId:g.space_id,ownerId:space.owner_id,version:g.generation_index,createdAt:g.created_at,
      snapshot:g.snapshot,spatialPlan:g.spatial_plan,initialRequest:space.description,userRequest:g.refinement_instruction,
      sourceImageUrl:`/api/spaces/image?version=${g.id}`,cloud:true,
      imageBlob:safe.find(r=>r.id===g.id)?.imageBlob,
    }));
    return [...cloud,...safe.filter(r=>!cloud.some(c=>c.id===r.id))].sort((a,b)=>a.version-b.version);
  } catch {return safe;}
}

const inFlight = new Map();
const pending = new Map();
export async function saveSpaceVersion(space, record, {trace = null, attemptId = null, persistentJobsEnabled = false} = {}) {
  const activeTrace = trace || createFrontendTrace(record.id,{attemptId});
  if (inFlight.has(record.id)) {
    activeTrace.record('persistence','persistence.deduplicated','skipped',{attemptId,metadata:{skip_reason:'in_flight'}});
    return inFlight.get(record.id);
  }
  const work = (async () => {
    // Owner is assigned at creation, never when retrying old unassociated history.
    pending.set(record.id,{space,record,persistentJobsEnabled});
    let localSaved=false;
    try {
      await tracePersistenceStep(activeTrace,{stage:'indexeddb',eventType:'indexeddb.save',errorCode:'INDEXEDDB_SAVE_FAILED',attemptId},()=>local.saveSpaceVersion(space,record));
      localSaved=true;
    } catch {}
    if (!record.ownerId) {
      activeTrace.record('supabase_preflight','supabase_preflight.request','skipped',{attemptId,metadata:{skip_reason:'owner_unavailable'}});
      activeTrace.record('storage_upload','storage_upload.put','skipped',{attemptId,metadata:{skip_reason:'owner_unavailable'}});
      activeTrace.record('supabase_finalize','supabase_finalize.request','skipped',{attemptId,metadata:{skip_reason:'owner_unavailable'}});
      pending.delete(record.id);
      return {cloud:false,local:localSaved};
    }
    let cloudStepStarted = false;
    let cloudErrorCode = 'CLOUD_SAVE_FAILED';
    try {
      const guest = await ensureGuest();
      if (guest.id !== record.ownerId) throw new Error('Guest identity changed.');
      const image = record.imageBlob;
      if (!(image instanceof Blob) || !IMAGE_TYPES.includes(image.type) || !image.size || image.size > IMAGE_LIMIT ||
          !validImageSignature(new Uint8Array(await image.slice(0,12).arrayBuffer()),image.type)) throw new Error('Image unavailable.');
      const metadata = {...record,imageBlob:undefined,sourceImageUrl:undefined};
      const tracedRequest = body => {
        const options = json('POST',body);
        options.headers[GENERATION_TRACE_HEADER] = record.id;
        if (attemptId) options.headers[GENERATION_ATTEMPT_HEADER] = attemptId;
        return options;
      };
      cloudErrorCode = 'SUPABASE_PREFLIGHT_FAILED';
      cloudStepStarted = true;
      const {path} = await tracePersistenceStep(activeTrace,{stage:'supabase_preflight',eventType:'supabase_preflight.request',errorCode:cloudErrorCode,attemptId},()=>cloudRequest('/api/spaces',tracedRequest({space,record:metadata})));
      cloudStepStarted = false;
      cloudErrorCode = 'STORAGE_UPLOAD_FAILED';
      const bucket = browserSupabase().storage.from('space-images');
      cloudStepStarted = true;
      await tracePersistenceStep(activeTrace,{stage:'storage_upload',eventType:'storage_upload.put',errorCode:cloudErrorCode,attemptId,completionMetadata:{image_bytes:image.size}},async()=>{
        const upload = await bucket.upload(path,image,{contentType:image.type,cacheControl:'0',upsert:false});
        if (upload.error && upload.error.statusCode !== '409' && upload.error.error !== 'Duplicate' && !/already exists/i.test(upload.error.message)) throw upload.error;
        await verifyStoredImage(bucket,path,image);
      });
      cloudStepStarted = false;
      // Duplicate uploads are safe: immutable paths and IDs make retry idempotent.
      cloudErrorCode = 'SUPABASE_FINALIZE_FAILED';
      cloudStepStarted = true;
      await tracePersistenceStep(activeTrace,{stage:'supabase_finalize',eventType:'supabase_finalize.request',errorCode:cloudErrorCode,attemptId},()=>cloudRequest('/api/spaces',tracedRequest({space,record:metadata,finalize:true})));
      cloudStepStarted = false;
      try {
        await tracePersistenceStep(activeTrace,{stage:'indexeddb',eventType:'indexeddb.mark_cloud',errorCode:'INDEXEDDB_MARK_FAILED',attemptId},()=>local.saveSpaceVersion({...space,cloud:true},{...record,cloud:true}));
        localSaved=true;
      } catch {}
      pending.delete(record.id);
      return {cloud:true,local:localSaved};
    } catch {
      if (cloudErrorCode === 'CLOUD_SAVE_FAILED') activeTrace.record('supabase_preflight','supabase_preflight.request','skipped',{attemptId,metadata:{skip_reason:'cloud_prerequisite_unavailable'}});
      else if (cloudErrorCode === 'STORAGE_UPLOAD_FAILED' && !cloudStepStarted) activeTrace.record('storage_upload','storage_upload.put','failed',{attemptId,errorCode:cloudErrorCode});
      if (cloudErrorCode !== 'STORAGE_UPLOAD_FAILED' && cloudErrorCode !== 'SUPABASE_FINALIZE_FAILED') {
        activeTrace.record('storage_upload','storage_upload.put','skipped',{attemptId,metadata:{skip_reason:'preflight_unavailable'}});
      }
      if (cloudErrorCode !== 'SUPABASE_FINALIZE_FAILED') activeTrace.record('supabase_finalize','supabase_finalize.request','skipped',{attemptId,metadata:{skip_reason:'upstream_unavailable'}});
      return {cloud:false,local:localSaved};
    }
  })().finally(() => inFlight.delete(record.id));
  inFlight.set(record.id,work);
  return work;
}

export async function retryPendingHistory() {
  const guest = await ensureGuest();
  const spaces = await local.listSpaces().catch(()=>[]);
  const attempts = new Map(pending);
  let failed = false;
  for (const space of spaces.filter(s => s.ownerId===guest.id)) {
    for (const record of await local.listGenerations(space.id)) {
      if (record.ownerId===guest.id && !record.cloud) {
        attempts.set(record.id,{space,record});
      }
    }
  }
  for (const {space,record,persistentJobsEnabled = false} of attempts.values()) {
    if (record.ownerId!==guest.id) continue;
    const attemptId = createGenerationId();
    const trace = createFrontendTrace(record.id,{attemptId});
    try {
      await tracePersistenceStep(trace,{stage:'persistence_retry',eventType:'persistence_retry.run',errorCode:'PERSISTENCE_RETRY_FAILED',attemptId,metadata:{attempt_kind:'storage_only'},completionMetadata:{cloud_saved:true}},async()=>{
        if (!(await saveSpaceVersion(space,record,{trace,attemptId})).cloud) throw new Error('Cloud retry failed.');
      });
      if (persistentJobsEnabled) {
        try {await persistFrontendGenerationEvents(record.id,attemptId);}
        catch {
          console.error('Generation retry trace persistence failed.',{
            generationId:record.id,errorCode:'FRONTEND_TRACE_PERSIST_FAILED',
          });
        }
      }
    } catch {failed=true;}
  }
  if (failed) throw new Error('Some spaces still could not be saved.');
}

export async function renameSpace(id,title,knownSpace) {
  const space = knownSpace || (await listSpaces()).find(s=>s.id===id);
  if (space?.cloud) await cloudRequest('/api/spaces',json('PATCH',{id,title}));
  await local.renameSpace(id,title);
}
export async function deleteSpace(id,knownSpace) {
  const space = knownSpace || (await listSpaces()).find(s=>s.id===id);
  if (space?.cloud) await cloudRequest(`/api/spaces?id=${id}`,{method:'DELETE'});
  await local.deleteSpace(id);
  for(const [key,value] of pending) if(value.space.id===id) pending.delete(key);
}
export async function publishSpace(space) {
  if (!space.cloud) throw new Error('Save this space to the cloud before sharing.');
  await cloudRequest('/api/spaces',json('PATCH',{id:space.id,publish:!space.published,generationId:space.latestGenerationId}));
}
