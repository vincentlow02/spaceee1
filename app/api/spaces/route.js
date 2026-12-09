import { verifiedGuest, serverSupabase } from '@/lib/supabase/server';
import {
  historyVersionMatches,isUuid,validateCloudRecord,IMAGE_LIMIT,IMAGE_TYPES,validImageSignature,
} from '@/features/exploration/cloudContract';
import {
  GENERATION_ATTEMPT_HEADER,
  GENERATION_TRACE_HEADER,
  createGenerationTrace,
  isGenerationId,
} from '@/features/exploration/generationTrace';
import {
  persistentGenerationJobsEnabled,
} from '@/features/exploration/generationJobsRepository';
import { createVerifiedGenerationJobsRepository } from '@/lib/supabase/generationJobs';
import { JsonRequestError, readJsonRequest } from '@/features/exploration/readJsonRequest';

export const runtime = 'nodejs';
const reply = (data, status=200) => Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const fail = error => reply({error:error.message === 'SESSION_UNAVAILABLE' ? 'Your guest session is unavailable. Please retry.' : 'Cloud history is temporarily unavailable.'},error.message === 'SESSION_UNAVAILABLE' ? 401 : 503);

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const explore = url.searchParams.get('scope') === 'public';
    const page = Math.max(0, Math.min(10000, Number(url.searchParams.get('page')) || 0));
    const id = url.searchParams.get('id');
    if (id && !isUuid(id)) return reply({error:'Invalid space.'},400);
    const supabase = explore ? await serverSupabase() : (await verifiedGuest()).supabase;
    if (explore) {
      let query = supabase.from('shared_spaces').select('*').order('published_at',{ascending:false}).order('space_id');
      if (id) query = query.eq('space_id',id);
      const {data,error} = await query.range(page*20,page*20+19);
      if (error) throw error;
      return reply({spaces:data});
    }
    if (id) {
      const {data:space,error} = await supabase.from('spaces').select('*').eq('id',id).maybeSingle();
      if (error) throw error;
      if (!space) return reply({error:'Space not found.',errorCode:'SPACE_NOT_FOUND'},404);
      const versions = await supabase.from('space_generations').select('*').eq('space_id',id).order('generation_index');
      if (versions.error) throw versions.error;
      return reply({space,generations:versions.data});
    }
    let query = supabase.from('spaces').select('*,space_generations(id,generation_index,snapshot),shared_spaces(generation_id)').order('updated_at',{ascending:false}).order('id');
    const search = url.searchParams.get('q')?.trim().slice(0,80);
    if (search) query = query.ilike('title',`%${search.replace(/[%_\\]/g,'\\$&')}%`);
    const {data,error} = await query.range(page*20,page*20+19);
    if (error) throw error;
    return reply({spaces:data});
  } catch(error) {
    if (error.code==='42501') {
      return reply({error:'Access to cloud history is denied.',errorCode:'SPACE_ACCESS_DENIED'},403);
    }
    return fail(error);
  }
}

// Metadata preflight precedes direct-to-Storage upload (avoids deployment body limits).
export async function POST(request) {
  const traceId = request.headers.get(GENERATION_TRACE_HEADER);
  const attemptHeader=request.headers.get(GENERATION_ATTEMPT_HEADER);
  const attemptId=attemptHeader && isGenerationId(attemptHeader) ? attemptHeader : null;
  const events=[];
  const trace = isGenerationId(traceId) ? createGenerationTrace({
    generationId:traceId,scope:'backend',attemptId,
    sink:event=>{events.push(event);console.info('spaceee.trace',JSON.stringify(event));},
  }) : null;
  let jobContext=null;
  let jobGenerationId=null;
  let jobHistoryVersionId=null;
  let jobStatus=null;
  let jobErrorCode=null;
  let jobRepository=null;
  const persistJobEvents=async()=>{
    if (!persistentGenerationJobsEnabled() || !jobContext || !jobGenerationId) return;
    if (!jobRepository) {
      try {
        jobRepository=await createVerifiedGenerationJobsRepository(jobContext.user.id);
      } catch(error) {
        console.error('Generation job repository unavailable during save tracing.',{
          generationId:jobGenerationId,
          errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'JOB_REPOSITORY_UNAVAILABLE',
        });
        return;
      }
    }
    const repository=jobRepository;
    if (jobStatus==='saved' && jobHistoryVersionId) {
      try {
        await repository.markSaved({
          generationId:jobGenerationId,ownerId:jobContext.user.id,
          historyVersionId:jobHistoryVersionId,
        });
      } catch(error) {
        console.error('Generation saved status update failed.',{
          generationId:jobGenerationId,
          errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'JOB_STATUS_UPDATE_FAILED',
        });
      }
    } else if (jobHistoryVersionId) {
      try {
        await repository.linkHistoryVersion({
          generationId:jobGenerationId,ownerId:jobContext.user.id,
          historyVersionId:jobHistoryVersionId,
        });
      } catch(error) {
        console.error('Generation History version link failed.',{
          generationId:jobGenerationId,
          errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'HISTORY_VERSION_LINK_FAILED',
        });
      }
    }
    if (jobStatus && jobStatus!=='saved') {
      try {
        await repository.transition({
          generationId:jobGenerationId,ownerId:jobContext.user.id,status:jobStatus,
          errorCode:jobStatus==='save_failed' ? jobErrorCode || 'CLOUD_SAVE_FAILED' : null,
        });
      } catch(error) {
        console.error('Generation save status update failed.',{
          generationId:jobGenerationId,
          errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'JOB_STATUS_UPDATE_FAILED',
        });
      }
    }
    try {
      await repository.appendEvents({generationId:jobGenerationId,ownerId:jobContext.user.id,events});
    } catch(error) {
      console.error('Generation save event persistence failed.',{
        generationId:jobGenerationId,
        errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'JOB_EVENT_PERSIST_FAILED',
      });
    }
  };
  let stageSpan = null;
  const tracedReply = async (data,status=200) => {
    if (status >= 400) stageSpan?.fail('CLOUD_PERSISTENCE_REJECTED',{metadata:{http_status:status}});
    else stageSpan?.complete({metadata:{http_status:status}});
    stageSpan = null;
    if (persistentGenerationJobsEnabled()) {
      if (status >= 400) {
        jobStatus='save_failed';
        jobErrorCode='CLOUD_PERSISTENCE_REJECTED';
      } else if (jobStatus !== 'saved' && data.saved === true) {
        jobHistoryVersionId=jobGenerationId;
        jobStatus='saved';
        jobErrorCode=null;
      }
      await persistJobEvents();
    }
    return reply(data,status);
  };
  try {
    if (persistentGenerationJobsEnabled() && attemptHeader && !attemptId) {
      return reply({error:'Invalid save attempt.'},400);
    }
    if (Number(request.headers.get('content-length')) > 150000) {
      trace?.record('persistence','persistence.request','failed',{errorCode:'REQUEST_TOO_LARGE'});
      return reply({error:'Request too large.'},413);
    }
    const {supabase,user} = await verifiedGuest();
    jobContext={supabase,user};
    let body;
    try {body=await readJsonRequest(request,150000);}
    catch(error) {
      const status=error instanceof JsonRequestError?error.status:400;
      trace?.record('persistence','persistence.request','failed',{
        errorCode:status===413?'REQUEST_TOO_LARGE':'INVALID_JSON',
      });
      return reply({error:status===413?'Request too large.':'A valid JSON request body is required.'},status);
    }
    const {space,record,finalize} = body;
    if (persistentGenerationJobsEnabled()) {
      if (!isGenerationId(traceId) || record?.id !== traceId) return reply({error:'Invalid generation correlation.'},400);
      jobGenerationId=record.id;
    }
    stageSpan = trace?.span(finalize ? 'supabase_finalize' : 'supabase_preflight',finalize ? 'supabase_finalize.server' : 'supabase_preflight.server',{save_scope:'cloud'});
    let materials;
    try {materials = validateCloudRecord(space,record);} catch {return await tracedReply({error:'Invalid space details.'},400);}
    const path = `${user.id}/${space.id}/${record.id}`;
    const expectedVersion={
      id:record.id,spaceId:space.id,version:record.version,path,
      snapshot:record.snapshot,spatialPlan:record.spatialPlan ?? null,userRequest:record.userRequest,
    };
    const existing = await supabase.from('spaces').select('id').eq('id',space.id).maybeSingle();
    if (existing.error) throw existing.error;
    if (!existing.data) {
      const created = await supabase.from('spaces').insert({id:space.id,owner_id:user.id,title:space.title.trim(),description:record.initialRequest,selected_materials:materials});
      if (created.error && created.error.code !== '23505') throw created.error;
    }
    // An ownership conflict is never accepted as a successful preflight.
    const owned = await supabase.from('spaces').select('id').eq('id',space.id).eq('owner_id',user.id).single();
    if (owned.error) return await tracedReply({error:'Space not found.'},404);
    if (!finalize) return await tracedReply({path,ownerId:user.id});
    const {data:existingVersion,error:existingVersionError}=await supabase.from('space_generations')
      .select('id,space_id,generation_index,storage_path,snapshot,spatial_plan,refinement_instruction')
      .eq('id',record.id).maybeSingle();
    if (existingVersionError) throw existingVersionError;
    if (existingVersion && !historyVersionMatches(existingVersion,expectedVersion)) {
      return await tracedReply({error:'This generation ID is already saved with different details.'},409);
    }
    const image = await supabase.storage.from('space-images').info(path);
    if (image.error || !image.data) return await tracedReply({error:'Upload the image before saving.'},400);
    const downloaded = await supabase.storage.from('space-images').download(path);
    if (downloaded.error || !downloaded.data || downloaded.data.size > IMAGE_LIMIT || !IMAGE_TYPES.includes(downloaded.data.type) ||
        !validImageSignature(new Uint8Array(await downloaded.data.slice(0,12).arrayBuffer()),downloaded.data.type)) {
      return await tracedReply({error:'Use a valid PNG, JPEG or WebP image.'},400);
    }
    if (!existingVersion) {
      const saved=await supabase.from('space_generations').insert({
        id:record.id,space_id:space.id,generation_index:record.version,storage_path:path,
        snapshot:record.snapshot,spatial_plan:record.spatialPlan ?? null,
        refinement_instruction:record.userRequest,
      });
      if (saved.error && saved.error.code!=='23505') throw saved.error;
      if (saved.error?.code==='23505') {
        const {data:concurrentVersion,error:concurrentVersionError}=await supabase.from('space_generations')
          .select('id,space_id,generation_index,storage_path,snapshot,spatial_plan,refinement_instruction')
          .eq('id',record.id).maybeSingle();
        if (concurrentVersionError) throw concurrentVersionError;
        if (!historyVersionMatches(concurrentVersion,expectedVersion)) {
          return await tracedReply({error:'This generation ID is already saved with different details.'},409);
        }
      }
    }
    if (persistentGenerationJobsEnabled()) jobHistoryVersionId=record.id;
    const updated = await supabase.from('spaces').update({updated_at:new Date().toISOString()})
      .eq('id',space.id).eq('owner_id',user.id);
    if (updated.error) throw updated.error;
    return await tracedReply({saved:true,ownerId:user.id});
  } catch(error) {
    stageSpan?.fail('CLOUD_PERSISTENCE_FAILED');
    if (!stageSpan) trace?.record('persistence','persistence.request','failed',{errorCode:'CLOUD_PERSISTENCE_FAILED'});
    if (persistentGenerationJobsEnabled()) {
      jobStatus=jobGenerationId ? 'save_failed' : null;
      jobErrorCode='CLOUD_PERSISTENCE_FAILED';
      await persistJobEvents();
    }
    return fail(error);
  }
}

export async function PATCH(request) {
  try {
    const {supabase} = await verifiedGuest();
    const body = await request.json();
    if (!isUuid(body.id)) return reply({error:'Invalid space.'},400);
    if ('publish' in body) {
      if (typeof body.publish !== 'boolean' || (body.publish && !isUuid(body.generationId))) return reply({error:'Invalid version.'},400);
      const {error} = await supabase.rpc('publish_space',{target:body.id,version_id:body.publish ? body.generationId : null});
      if (error) throw error;
    } else {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 80) return reply({error:'Use a title between 1 and 80 characters.'},400);
      const {data,error} = await supabase.from('spaces').update({title:body.title.trim(),updated_at:new Date().toISOString()}).eq('id',body.id).select('id').single();
      if (error || !data) return reply({error:'Space not found.'},404);
    }
    return reply({saved:true});
  } catch(error) {return fail(error);}
}

export async function DELETE(request) {
  try {
    const {supabase,user} = await verifiedGuest();
    const id = new URL(request.url).searchParams.get('id');
    if (!isUuid(id)) return reply({error:'Invalid space.'},400);
    const owned = await supabase.from('spaces').select('id').eq('id',id).single();
    if (owned.error) return reply({error:'Space not found.'},404);
    // Hide shared work before removing images. Keep metadata on failure so retry works.
    const unpublished = await supabase.rpc('publish_space',{target:id,version_id:null});
    if (unpublished.error) throw unpublished.error;
    const folder = `${user.id}/${id}`;
    for (;;) {
      const listed = await supabase.storage.from('space-images').list(folder,{limit:100});
      if (listed.error) throw listed.error;
      if (!listed.data.length) break;
      const removed = await supabase.storage.from('space-images').remove(listed.data.map(file => `${folder}/${file.name}`));
      if (removed.error) throw removed.error;
    }
    const result = await supabase.from('spaces').delete().eq('id',id);
    if (result.error) throw result.error;
    return reply({deleted:true});
  } catch(error) {return fail(error);}
}
