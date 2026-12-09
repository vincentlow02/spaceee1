import {ownerSession} from '@/lib/supabase/exhibitionSession';
import {isSameOrigin} from '@/features/exhibition/sessionSecurity';
import {parseExhibitionState} from '@/features/exhibition/sessionState';
import {readJsonRequest} from '@/features/exploration/readJsonRequest';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {acceptRemotePan,readPanPosition} from '@/features/exhibition/panState';
import {exhibitionBroadcastChannel,requireControllerDevice} from '@/lib/supabase/exhibitionGuardian';

export const runtime='nodejs';
const reply=(body,status=200,timing)=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...(timing && {'Server-Timing':timing})}});

export async function POST(request) {
  if (!isSameOrigin(request)) return reply({error:'Invalid origin.'},403);
  const audit=request.headers.get('X-Spaceee-Pan-Audit')==='1';
  try {
    const started=performance.now();
    const {ownerId,db}=await ownerSession();
    await requireControllerDevice(db,ownerId);
    const authenticated=performance.now();
    const input=await readJsonRequest(request,1024);
    if (!isGenerationId(input?.sessionId) || !readPanPosition(input) ||
        (input.panScope!==undefined && !isGenerationId(input.panScope)) ||
        !['materials','result'].includes(input.stage)) return reply({error:'Invalid position.'},400);
    const {data,error}=await db.from('exhibition_remote_session')
      .select('state,display_hash,display_expires_at').eq('id',true).eq('owner_id',ownerId)
      .eq('session_id',input.sessionId).maybeSingle();
    const loaded=performance.now();
    if (error) throw error;
    const expires=Date.parse(data?.display_expires_at);
    if (!data?.display_hash || !Number.isFinite(expires) || expires<=Date.now()) return reply({error:'Display not connected.'},409);
    const state=parseExhibitionState(data.state);
    const position=acceptRemotePan(state,input);
    if (!position) return reply({error:'Display state changed.'},409);
    const sending=performance.now();
    const sent=await exhibitionBroadcastChannel(db,data.display_hash).httpSend('pan',{
      stage:input.stage,spaceType:state.spaceType,generationId:state.generationId,
      ...(state.panScope && {panScope:state.panScope}),
      sequence:position.sequence,x:position.x,y:position.y,zoom:position.zoom,
    },{timeout:750});
    const timing=audit ? `auth;dur=${(authenticated-started).toFixed(1)}, lookup;dur=${(loaded-authenticated).toFixed(1)}, broadcast;dur=${(performance.now()-sending).toFixed(1)}` : undefined;
    return sent?.success ? reply({ok:true},200,timing) : reply({error:'Unable to reach the display.'},503,timing);
  } catch(error) {
    if (['OWNER_REQUIRED','CONTROLLER_REQUIRED'].includes(error?.message)) return reply({error:'Controller authentication required.'},401);
    return reply({error:'Unable to control the display.'},503);
  }
}
