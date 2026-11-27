import 'server-only';
import {normalizeDashboard} from '@/features/exhibition/dashboardRecords';
import {readExhibitionPreview} from './exhibitionPreviews.js';

const batch = 250;
const maxRows = 5000;
const missingTable = error => ['PGRST205','42P01'].includes(error?.code);

async function readRows(query, onLimit, {optional=false}={}) {
  const rows=[];
  for (let offset=0;offset<=maxRows;offset+=batch) {
    const {data,error}=await query().range(offset,offset===maxRows?offset:offset+batch-1);
    if (optional && missingTable(error)) return null;
    if (error) throw error;
    if (offset===maxRows) {
      if (data.length) onLimit();
      break;
    }
    rows.push(...data);
    if (data.length<batch) break;
  }
  return rows;
}

export async function readExhibitionDashboard({db,ownerDb,ownerId,cloudDashboard=false,now=Date.now()}) {
  const owner = (table,columns) => db.from(table).select(columns).eq('owner_id',ownerId);
  const limitedSources=[];
  const unavailableSources=[];
  const read=(source,query,options)=>readRows(query,()=>limitedSources.push(source),options);
  async function readReport(source,query,options) {
    try {
      return await read(source,query,options);
    } catch {
      unavailableSources.push(source);
      return null;
    }
  }
  const optional = {optional:true};
  const sessionColumns='session_id,state,revision,updated_at,display_expires_at';
  async function readSession() {
    const query=columns=>owner('exhibition_remote_session',columns).eq('id',true).maybeSingle();
    let response=await query(sessionColumns+',experience_id');
    if (response.error?.code==='42703') response=await query(sessionColumns);
    if (response.error) throw response.error;
    return response.data;
  }
  const [runtime,session,experiences,attempts,versions,jobs,traces,events,heartbeats] = await Promise.all([
    read('runtime',()=>owner('exhibition_runtime','mode,updated_at,starts_at,ends_at,daily_limit_micros,exhibition_limit_micros,controller_expires_at').order('id'),optional),
    readSession(),
    read('experiences',()=>owner('exhibition_experiences','experience_id,session_id,status,stage,space_type,material_ids,generation_id,started_at,ended_at,expires_at').order('started_at',{ascending:false}).order('experience_id'),optional),
    read('attempts',()=>db.from('exhibition_api_attempts').select('attempt_id,generation_id,experience_id,provider,model,provider_request_id,status,dispatched_at,response_at,finished_at,usage,reserved_cost_micros,estimated_cost_micros,confirmed_cost_micros,cost_status,error_code,exhibition_experiences!inner(owner_id)')
      .eq('exhibition_experiences.owner_id',ownerId).order('dispatched_at',{ascending:false}).order('attempt_id'),optional),
    readReport('versions',()=>ownerDb.from('space_generations').select('id,created_at,snapshot,spaces!inner(owner_id)')
      .eq('spaces.owner_id',ownerId).order('created_at',{ascending:false}).order('id')),
    readReport('jobs',()=>owner('generation_jobs','generation_id,history_version_id,status,created_at,completed_at,updated_at,error_code,provider_started_at,exhibition_release').order('created_at',{ascending:false}).order('generation_id')),
    readReport('traces',()=>owner('generation_events','event_id,generation_id,attempt_id,scope,stage,event_type,status,duration_ms,error_code,safe_metadata,timestamp')
      .or('status.eq.failed,event_type.in.(image.provider,generation.api,experience.preview_received,experience.saved_result_received,experience.image_visible,experience.download_enabled)')
      .order('timestamp',{ascending:false}).order('event_id')),
    read('events',()=>owner('exhibition_dashboard_events','id,experience_id,generation_id,category,event_type,payload,recorded_at').order('recorded_at',{ascending:false}).order('id'),optional),
    readReport('heartbeats',()=>owner('exhibition_dashboard_heartbeats','session_id,component,status,seen_at').order('seen_at',{ascending:false}).order('session_id').order('component'),optional),
  ]);
  const dashboard=normalizeDashboard({runtime:runtime?.[0],session,experiences,attempts,
    versions:versions??[],jobs:jobs??[],traces:traces??[],events,heartbeats,now,
    savedImageRoute:cloudDashboard?'/api/exhibition/dashboard/image':undefined});
  if (dashboard.live?.stage==='result'&&!dashboard.live.sourceImageUrl&&dashboard.live.generationId
    && dashboard.session?.experienceId===dashboard.live.id&&dashboard.session.stage==='result'&&dashboard.session.generationId===dashboard.live.generationId) {
    try {
      const preview=await readExhibitionPreview(db,{...session,owner_id:ownerId},dashboard.live.generationId);
      if (preview) dashboard.live.previewImageUrl='/api/exhibition/dashboard/image?generation='+encodeURIComponent(preview.generationId);
    } catch { /* A temporary image lookup does not block the dashboard read. */ }
  }
  return {...dashboard,limitedSources:limitedSources.sort(),unavailableSources:unavailableSources.sort()};
}
