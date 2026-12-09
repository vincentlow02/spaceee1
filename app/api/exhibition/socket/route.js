import {createHmac,randomUUID} from 'node:crypto';
import {upgradeWebSocket} from '@vercel/functions';
import {displaySession,ownerSession} from '@/lib/supabase/exhibitionSession';
import {isSameOrigin} from '@/features/exhibition/sessionSecurity';
import {guardianDeploymentEnabled,requireControllerDevice,verifyControllerHash} from '@/lib/supabase/exhibitionGuardian';
import {readPanPosition} from '@/features/exhibition/panState';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {getSpaceType} from '@/features/exploration/spaceTypes';
import {readExhibitionScan,scanMatchesView} from '@/features/exhibition/recognitionState';

export const runtime='nodejs';
export const maxDuration=300;
const reply=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});

function activePair(db) {
  return db.from('exhibition_remote_session')
    .select('session_id,display_hash,display_expires_at,state').eq('id',true)
    .not('display_hash','is',null).gt('display_expires_at',new Date().toISOString());
}

async function relay(ws,db,role,ownerId,pair,key,controllerHash=null) {
  let channel,joined=false,closed=false,checking=false,timer;
  const peerId=role==='display' ? randomUUID() : null;
  const signalReceiver=available=>channel.send({type:'broadcast',event:'receiver',payload:{peerId,available}});
  const dispose=()=>{
    if (closed) return;
    closed=true;
    clearInterval(timer);
    if (channel) {
      const departure=peerId && joined && db.realtime.isConnected() ? signalReceiver(false).catch(()=>{}) : Promise.resolve();
      void departure.finally(()=>db.removeChannel(channel)).catch(()=>{}).finally(()=>db.realtime.disconnect());
    }
  };
  const close=code=>{ws.close(code);dispose();};
  const write=message=>{
    if (ws.readyState!==1) return;
    if (ws.bufferedAmount>4096) {close(1013);return;}
    ws.send(JSON.stringify(message));
  };
  ws.on('close',dispose);
  ws.on('error',dispose);
  let budget=12,updated=performance.now();
  let checkingScan=false,lastScanAt=-Infinity;
  ws.on('message',(bytes,binary)=>{
    if (closed) return;
    if (binary) {close(1008);return;}
    if (!joined || !db.realtime.isConnected()) {close(1013);return;}
    const now=performance.now();
    budget=Math.min(12,budget+(now-updated)*0.05);
    updated=now;
    if (budget<1) {close(1008);return;}
    budget--;
    let input;
    try {input=JSON.parse(bytes.toString());} catch {close(1008);return;}
    if (peerId) {
      if (input?.type==='material_scan') {
        const scan=readExhibitionScan(input);
        if (!scan) {close(1008);return;}
        if (checkingScan || (scan.sequence===undefined && now-lastScanAt<500)) return;
        checkingScan=true;
        lastScanAt=now;
        void (async()=>{
          try {
            const {data,error}=await activePair(db).eq('owner_id',ownerId).eq('session_id',pair.session_id)
              .eq('display_hash',pair.display_hash).abortSignal(AbortSignal.timeout(5000)).maybeSingle();
            if (closed) return;
            if (error || !data) {close(error ? 1013 : 1008);return;}
            if (scanMatchesView(data.state,scan)) {
              const status=await channel.send({type:'broadcast',event:'material_scan',payload:scan});
              if (status!=='ok') {close(1013);return;}
            }
            if (scan.sequence!==undefined) write({type:'scan_ack',sequence:scan.sequence});
          } catch {if (!closed) close(1013);}
          finally {checkingScan=false;}
        })();
        return;
      }
      if (input?.type!=='receiver' || Object.keys(input).length!==1) {close(1008);return;}
      void signalReceiver(true).then(status=>{if (!closed && status!=='ok') close(1013);})
        .catch(()=>{if (!closed) close(1013);});
      return;
    }
    if (input?.type==='scan_request' && Object.keys(input).length===1) {
      void channel.send({type:'broadcast',event:'scan_request',payload:{}})
        .then(status=>{if (!closed && status!=='ok') close(1013);}).catch(()=>{if (!closed) close(1013);});
      return;
    }
    const position=readPanPosition(input);
    const {stage,spaceType,generationId,panScope}=input ?? {};
    if (!position || !getSpaceType(spaceType) || !isGenerationId(panScope) ||
        !(stage==='materials' && generationId===null || stage==='result' && isGenerationId(generationId))) {
      close(1008);
      return;
    }
    void channel.send({type:'broadcast',event:'pan',payload:{stage,spaceType,generationId,panScope,...position}})
      .then(status=>{if (!closed && status!=='ok') close(1013);}).catch(()=>{if (!closed) close(1013);});
  });

  try {
    await db.realtime.setAuth(key);
    if (closed) return;
    const namespace=guardianDeploymentEnabled()?'spaceee-pan-guardian':'spaceee-pan-v1';
    const topic=createHmac('sha256',key).update(`${namespace}:${pair.session_id}:${pair.display_hash}`).digest('hex');
    channel=db.channel(topic,{config:{private:true,broadcast:{ack:false}}});
    if (peerId) {
      channel.on('broadcast',{event:'pan'},({payload})=>write({type:'pan',position:payload}));
      channel.on('broadcast',{event:'scan_request'},()=>write({type:'scan_request'}));
    }
    else {
      channel.on('broadcast',{event:'material_scan'},({payload})=>{
        const scan=readExhibitionScan(payload);
        if (scan) write({type:'material_scan',scan});
      });
      channel.on('broadcast',{event:'receiver'},({payload})=>{
        if (isGenerationId(payload?.peerId) && typeof payload.available==='boolean') {
          write({type:'receiver',peerId:payload.peerId,available:payload.available});
        }
      });
    }
    channel.subscribe(status=>{
      if (closed) return;
      joined=status==='SUBSCRIBED';
      if (joined) write({type:'ready'});
      else close(1013);
    });
    if (closed) return;
    timer=setInterval(async()=>{
      if (closed || checking) return;
      checking=true;
      try {
        if (controllerHash && !await verifyControllerHash(db,ownerId,controllerHash,AbortSignal.timeout(5000))) {
          close(1008);return;
        }
        const {data,error}=await activePair(db).eq('owner_id',ownerId).eq('session_id',pair.session_id)
          .eq('display_hash',pair.display_hash).abortSignal(AbortSignal.timeout(5000)).maybeSingle();
        if (!closed && (!data || error)) close(error ? 1013 : 1008);
      } catch {if (!closed) close(1013);}
      finally {checking=false;}
    },10_000);
  } catch {if (!closed) close(1013);}
}

export async function GET(request) {
  if (request.headers.get('upgrade')?.toLowerCase()!=='websocket') return reply(426);
  if (!isSameOrigin(request)) return reply(403);
  const role=new URL(request.url).searchParams.get('role');
  if (role!=='control' && role!=='display') return reply(400);
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return reply(503);
  try {
    if (role==='display') {
      const {db,session}=await displaySession();
      return await upgradeWebSocket(ws=>relay(ws,db,role,session.owner_id,session,key),{maxPayload:1024});
    }
    const {db,ownerId}=await ownerSession();
    const controllerHash=await requireControllerDevice(db,ownerId);
    const {data,error}=await activePair(db).eq('owner_id',ownerId).maybeSingle();
    if (error) return reply(503);
    if (!data) return reply(401);
    return await upgradeWebSocket(ws=>relay(ws,db,role,ownerId,data,key,controllerHash),{maxPayload:1024});
  } catch(error) {
    if (['OWNER_REQUIRED','PAIRING_REQUIRED','CONTROLLER_REQUIRED'].includes(error?.message) ||
        role==='control' && error?.message==='SESSION_UNAVAILABLE') return reply(401);
    return reply(503);
  }
}
