'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {getSpaceType,SPACE_TYPES} from '@/features/exploration/spaceTypes';
import {acceptRemotePan,panViewKey} from '@/features/exhibition/panState';
import {useExhibitionPanSocket} from '@/features/exhibition/useExhibitionPanSocket';
import {useDashboardHeartbeat} from '@/features/exhibition/useDashboardHeartbeat';
import {displayBroadcastOptions} from '@/features/exhibition/displayBroadcast';
import {recordPanAudit} from '@/features/exhibition/panAudit';
import {sameExhibitionState} from '@/features/exhibition/sessionState';
import {LATENCY_AUDIT_HEADER,browserLatencyTrace,latencyAuditEnabled,observeLatencyImage} from '@/features/exploration/latencyAudit';
import ImmersiveRoomViewer from '@/components/workspace/ImmersiveRoomViewer';
import {getMaterialById} from '@/lib/materials/materials';
import MaterialPhoto from '@/components/MaterialPhoto';
import SelectedMaterialSamples from '@/components/SelectedMaterialSamples';
import SpaceCardExpansion from '@/components/SpaceCardExpansion';
import DisplaySpaceCarousel from './DisplaySpaceCarousel';
import ExhibitionGenerationBackdrop from './ExhibitionGenerationBackdrop';
import CamoMaterialScanner from './CamoMaterialScanner';
import styles from './RemoteDisplay.module.css';

export default function RemoteDisplay({headingClassName,navigationFontClassName,camoScanner=false,scannerStaff=false,scannerAruco=false,healthTracking=false}) {
  const [state,setState]=useState(null);
  const [candidate,setCandidate]=useState(null);
  const [expiredResultId,setExpiredResultId]=useState(null);
  const [pairing,setPairing]=useState(false);
  const [pairingBusy,setPairingBusy]=useState(false);
  const pairingInFlight=useRef(false);
  const [code,setCode]=useState('');
  const [message,setMessage]=useState('');
  const [topic,setTopic]=useState('');
  const activeTopic=useRef('');
  const refreshDisplay=useRef(null);
  const [loadedResult,setLoadedResult]=useState(null);
  const resultUrl=useRef(null);
  const resultPhoto=useRef(null);
  const backdropRef=useRef(null);
  const displayAudit=useRef(null);
  const lastNotification=useRef(null);
  const stateRef=useRef(null);
  const lastPan=useRef(null);
  const pendingPan=useRef(null);
  const panListener=useRef(null);
  const viewKey=panViewKey(state);
  const applyPan=useCallback((current,payload)=>{
    const next=acceptRemotePan(current,payload,lastPan.current || undefined);
    if (!next) return;
    lastPan.current=next;
    if (panListener.current?.key===next.key) panListener.current.receive(next);
  },[]);
  const receivePan=useCallback(payload=>{
    recordPanAudit('received',payload?.sequence);
    const current=stateRef.current;
    const target={...payload,exploring:payload?.stage==='result'};
    if (panViewKey(target)===panViewKey(current)) applyPan(current,payload);
    // A validated scope can arrive before its authoritative view snapshot.
    else if (payload?.panScope && acceptRemotePan(target,payload) && payload.sequence>(pendingPan.current?.sequence || 0)) {
      pendingPan.current=payload;
    }
  },[applyPan]);
  const {sendScan,clearScan,scanConnection}=useExhibitionPanSocket('display',topic,receivePan);
  useDashboardHeartbeat(healthTracking&&Boolean(topic),()=>({role:'display',socket:scanConnection}));
  const subscribeToPan=useCallback(receive=>{
    const listener={key:viewKey,receive};
    panListener.current=listener;
    if (lastPan.current?.key===viewKey) receive(lastPan.current,{snap:true});
    return ()=>{if (panListener.current===listener) panListener.current=null;};
  },[viewKey]);
  const carouselRef=useRef(null);
  const [expansion,setExpansion]=useState(null);
  const finishExpansion=useCallback(()=>setExpansion(null),[]);
  const displayResult=candidate?.generationId!==expiredResultId ? candidate : null;
  useEffect(()=>{
    const params=new URLSearchParams(window.location.hash.slice(1));
    const code=params.get('pair');
    if (!code) return;
    window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
    let active=true;
    fetch('/api/exhibition/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})})
      .then(response=>{if (!response.ok) throw new Error('Pairing failed');if(active)refreshDisplay.current?.();})
      .catch(()=>{if(active)setMessage('コードを確認してください。');});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    let cancelled=false, timer, controller, reading=false, queued=false;
    const poll=async()=>{
      if (reading) {queued=true;return;}
      reading=true;
      window.clearTimeout(timer);
      controller=new AbortController();
      const auditEnabled=latencyAuditEnabled();
      const startedAt=auditEnabled ? performance.now() : null;
      try {
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12_000)]);
        const response=await fetch('/api/exhibition/display',{signal,cache:'no-store',
          ...(auditEnabled && {headers:{[LATENCY_AUDIT_HEADER]:'1'}})});
        if (response.status===401) {
          if (!cancelled) {
            setPairing(true);setState(null);setCandidate(null);setTopic('');
            activeTopic.current='';
            stateRef.current=null;
            pendingPan.current=null;
            lastPan.current=null;
            setExpansion(null);
            if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
            resultUrl.current=null;
            setLoadedResult(null);
          }
        } else if (response.ok) {
          const body=await response.json();
          if (!cancelled) {
            const nextState=body.state;
            const previous=stateRef.current;
            const currentId=nextState?.generationId;
            const next=currentId && body.preview?.generationId===currentId ? body.preview
              : body.state?.stage==='result' && body.state.generationStatus==='success'
                ? {...body.state,expiresAt:body.resultExpiresAt ?? null} : null;
            if (!next && resultUrl.current) {
              URL.revokeObjectURL(resultUrl.current);
              resultUrl.current=null;
              setLoadedResult(null);
            }
            if (auditEnabled && next && displayAudit.current?.id!==next.generationId) {
              const id=next.generationId;
              const trace=browserLatencyTrace(id);
              const observedAt=performance.now();
              displayAudit.current={id,trace,observedAt,visible:false};
              trace?.record('frontend_result','latency.display_status_observed','completed',{durationMs:observedAt-startedAt});
              const notification=lastNotification.current;
              if (notification && notification.revision===body.revision) {
                trace?.record('frontend_result','latency.display_notification_to_observed','completed',{
                  durationMs:observedAt-notification.receivedAt,
                });
              }
              const serverMs=body.latencyLookupMs;
              if (Number.isFinite(serverMs) && serverMs>=0) {
                trace?.record('frontend_result','latency.display_status_server','completed',{durationMs:serverMs});
              }
            }
            if (previous?.stage==='selection' && nextState?.stage==='materials' &&
                !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              const space=getSpaceType(nextState.spaceType);
              const rect=space && carouselRef.current?.querySelector(`[data-space-card="${space.id}"]`)?.getBoundingClientRect();
              if (rect?.width && rect.height) setExpansion({space,bounds:rect,featuredSpace:previous.featuredSpace});
            } else if (nextState?.stage!=='materials') setExpansion(null);
            stateRef.current=nextState;
            const nextKey=panViewKey(nextState);
            const topicChanged=(body.topic || '')!==activeTopic.current;
            activeTopic.current=body.topic || '';
            if (topicChanged) {lastPan.current=null;pendingPan.current=null;}
            if (nextKey!==panViewKey(previous)) {
              lastPan.current=null;
              const queued=pendingPan.current;
              pendingPan.current=null;
              if (queued) applyPan(nextState,queued);
            }
            if (nextState?.camera) applyPan(nextState,{...nextState,...nextState.camera});
            setState(current=>sameExhibitionState(current,nextState) ? current : nextState);
            setCandidate(current=>current && next && current.generationId===next.generationId &&
              current.generationStatus===next.generationStatus && current.expiresAt===next.expiresAt ? current : next);
            setTopic(body.topic || '');
            setPairing(false);
            setMessage('');
          }
        } else if (!cancelled) setMessage('接続を確認しています…');
      } catch {if(!cancelled)setMessage('接続を確認しています…');}
      reading=false;
      if (!cancelled) {
        const delay=queued ? 0 : 2000;
        queued=false;
        timer=window.setTimeout(poll,delay);
      }
    };
    refreshDisplay.current=poll;
    const resume=()=>{if (!document.hidden) void poll();};
    window.addEventListener('online',poll);
    window.addEventListener('pageshow',resume);
    document.addEventListener('visibilitychange',resume);
    void poll();
    return ()=>{
      cancelled=true;refreshDisplay.current=null;controller?.abort();window.clearTimeout(timer);
      window.removeEventListener('online',poll);
      window.removeEventListener('pageshow',resume);
      document.removeEventListener('visibilitychange',resume);
    };
  },[applyPan]);
  useEffect(()=>{
    const id=displayResult?.generationId;
    if (!id || !Number.isFinite(displayResult.expiresAt)) return;
    const timer=window.setTimeout(()=>setExpiredResultId(id),Math.max(0,displayResult.expiresAt-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[displayResult]);
  useEffect(()=>{
    if (!loadedResult || !Number.isFinite(loadedResult.result.expiresAt)) return;
    const timer=window.setTimeout(()=>{
      setLoadedResult(current=>current===loadedResult ? null : current);
      if (resultUrl.current===loadedResult.url) {
        URL.revokeObjectURL(loadedResult.url);
        resultUrl.current=null;
      }
    },Math.max(0,loadedResult.result.expiresAt-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[loadedResult]);
  useEffect(()=>{
    if (!topic) return;
    const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const channel=client.channel(topic,displayBroadcastOptions(topic)).on('broadcast',{event:'changed'},({payload})=>{
      if (topic!==activeTopic.current) return;
      if (latencyAuditEnabled() && Number.isSafeInteger(payload?.revision)) {
        lastNotification.current={revision:payload.revision,receivedAt:performance.now()};
      }
      refreshDisplay.current?.();
    })
      .on('broadcast',{event:'pan'},({payload})=>{
        if (topic!==activeTopic.current) return;
        receivePan(payload);
      }).subscribe(status=>{if (status==='SUBSCRIBED') refreshDisplay.current?.();});
    return ()=>{void client.removeChannel(channel);};
  },[topic,receivePan]);
  useEffect(()=>{
    if (!displayResult?.generationId) return;
    let cancelled=false, timer;
    const controller=new AbortController();
    const load=async()=>{
      const trace=displayAudit.current?.id===displayResult.generationId ? displayAudit.current.trace : null;
      let transfer=trace?.span('image_download','latency.display_image_transfer');
      try {
        const temporary=displayResult.generationStatus==='preview_ready';
        const response=await fetch(`/api/exhibition/image?generation=${encodeURIComponent(displayResult.generationId)}${temporary?'&preview=1':''}`,
          {cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30_000)]),
            ...(trace && {headers:{[LATENCY_AUDIT_HEADER]:'1'}})});
        if (!response.ok) throw new Error(response.status===410 ? 'PREVIEW_EXPIRED' : 'RESULT_UNAVAILABLE');
        const blob=await response.blob();
        if (!blob.type.startsWith('image/')) throw new Error('INVALID_IMAGE');
        if (!cancelled) transfer?.complete({metadata:{image_bytes:blob.size}});
        transfer=null;
        const storageMs=response.headers.get('X-Spaceee-Storage-Duration-Ms');
        if (!cancelled && storageMs!==null && Number.isFinite(Number(storageMs))) {
          trace?.record('image_download','latency.display_storage_read','completed',{durationMs:Number(storageMs)});
        }
        const sourceMs=response.headers.get('X-Spaceee-Preview-Source-Ready-Ms');
        if (!cancelled && sourceMs!==null && Number.isFinite(Number(sourceMs))) {
          trace?.record('image_download','latency.display_preview_source_ready','completed',{durationMs:Number(sourceMs)});
        }
        const url=URL.createObjectURL(blob);
        const image=new Image();
        const decode=trace?.span('frontend_result','latency.display_decode');
        try {image.src=url;await image.decode();}
        catch {
          if (!cancelled) decode?.fail('IMAGE_DECODE_FAILED');
          URL.revokeObjectURL(url);
          throw new Error('INVALID_IMAGE');
        }
        if (cancelled) {URL.revokeObjectURL(url);return;}
        decode?.complete();
        const previous=resultUrl.current;
        resultUrl.current=url;
        setLoadedResult({generationId:displayResult.generationId,result:displayResult,url,aspectRatio:image.naturalWidth/image.naturalHeight});
        if (previous) URL.revokeObjectURL(previous);
      } catch (error) {
        if (!cancelled) {
          const expired=error?.message==='PREVIEW_EXPIRED';
          transfer?.fail(expired ? 'PREVIEW_EXPIRED' : error?.name==='TimeoutError' ? 'DISPLAY_IMAGE_TIMEOUT' : 'DISPLAY_IMAGE_FAILED');
          if (expired) setExpiredResultId(displayResult.generationId);
          else timer=window.setTimeout(load,3000);
        }
      }
    };
    void load();
    return ()=>{cancelled=true;controller.abort();window.clearTimeout(timer);};
  },[displayResult]);
  useEffect(()=>{
    const audit=displayAudit.current;
    if (!audit?.trace || audit.visible || loadedResult?.generationId!==audit.id ||
        displayResult?.generationId!==audit.id) return;
    return observeLatencyImage(()=>resultPhoto.current,()=>{
      audit.visible=true;
      audit.trace.record('frontend_result','latency.display_result_visible','completed',{
        durationMs:performance.now()-audit.observedAt,
      });
    },()=>backdropRef.current);
  },[loadedResult,displayResult?.generationId]);
  useEffect(()=>()=>{if(resultUrl.current)URL.revokeObjectURL(resultUrl.current);},[]);
  async function pair(event) {
    event.preventDefault();
    if (pairingInFlight.current) return;
    pairingInFlight.current=true;
    setPairingBusy(true);
    setMessage('接続しています…');
    const controller=new AbortController();
    const timer=window.setTimeout(()=>controller.abort(),15000);
    try {
      const response=await fetch('/api/exhibition/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:code.trim()}),signal:controller.signal});
      if (!response.ok) {
        setMessage([400,403].includes(response.status)?'コードを確認してください。':'接続できませんでした。もう一度お試しください。');
        return;
      }
      setCode('');setPairing(false);setMessage('接続しています…');refreshDisplay.current?.();
    } catch {setMessage('接続できませんでした。もう一度お試しください。');}
    finally {window.clearTimeout(timer);pairingInFlight.current=false;setPairingBusy(false);}
  }
  const space=getSpaceType(state?.spaceType);
  if (pairing) return <main className={styles.pairing}><h1>Spaceee</h1><p>コントローラーに表示されたコードを入力してください。</p>
    <form onSubmit={pair}><input aria-label="ペアリングコード" value={code} onChange={event=>setCode(event.target.value)} autoComplete="off" spellCheck="false"/><button type="submit" disabled={pairingBusy}>{pairingBusy?'接続中…':'接続'}</button></form>
    {message&&<p role="status">{message}</p>}</main>;
  if (!state) return <main className={styles.welcome}><h1>Spaceee</h1><p>空間を選んで、素材の可能性を探る。</p>{message&&<p role="status">{message}</p>}</main>;
  const visibleResult=displayResult && loadedResult?.generationId===displayResult.generationId ? loadedResult.result : null;
  const entering=expansion && state.stage==='materials' && state.spaceType===expansion.space.id;
  if (entering || (!visibleResult && !displayResult && (state.stage==='selection' || state.stage==='result'))) return <>
    <DisplaySpaceCarousel headingClassName={headingClassName} navigationFontClassName={navigationFontClassName}
      carouselRef={carouselRef} featuredSpace={entering ? expansion.featuredSpace : state.featuredSpace} entering={Boolean(entering)}/>
    {entering && <SpaceCardExpansion space={expansion.space} bounds={expansion.bounds} onComplete={finishExpansion}/>}
    {message&&<p className={styles.connection} role="status">{message}</p>}
  </>;
  if (displayResult || state.stage==='generation') {
    const resultSpace=getSpaceType(displayResult?.spaceType) || space;
    if (visibleResult && state.exploring && state.generationId===loadedResult.generationId) return <main className={styles.display}>
      <ImmersiveRoomViewer key={viewKey} baseImage={loadedResult.url} spaceId={resultSpace?.id} spaceName={resultSpace?.name || ''}
        locked displayHint subscribeToPan={subscribeToPan}/>
      {message&&<p className={styles.connection} role="status">{message}</p>}
    </main>;
    const spaceNumber=SPACE_TYPES.findIndex(item=>item.id===resultSpace?.id)+1;
    const result=visibleResult && <main className={styles.resultPage}>
      <header className={styles.resultHeader}>
        <div className={styles.resultBrand}><span>Spaceee</span><span className={styles.resultDescriptor}>AI INTERIOR GENERATOR</span></div>
        <div className={styles.resultSpace}><span aria-hidden="true"/>{String(spaceNumber).padStart(2,'0')} — {resultSpace?.name}</div>
      </header>
      <div className={styles.resultBody}>
        <div className={styles.resultImageArea}>
          <div className={styles.resultFrame} style={{'--result-aspect':loadedResult.aspectRatio}}>
            {/* The authenticated image has already been fetched and decoded as a local blob. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={resultPhoto} className={styles.resultPhoto} src={loadedResult.url} alt="生成された空間"/>
          </div>
        </div>
        <section className={styles.resultMaterials} aria-label="生成結果の素材">
          <h2>SELECTED MATERIALS</h2>
          <SelectedMaterialSamples showNames entries={visibleResult.materialIds.map((materialId,index)=>({materialId,position:index+1}))}/>
        </section>
      </div>
      {message&&<p className={styles.connection} role="status">{message}</p>}
    </main>;
    return <>
      {result}
      <ExhibitionGenerationBackdrop key={state.generationId} ref={backdropRef} image={resultSpace?.displayImage}
        resultImage={visibleResult ? loadedResult.url : null} generating={state.generationStatus==='generating'}
        label="生成状況" ready={Boolean(visibleResult)} error={state.generationStatus==='error'}>
        {state.generationStatus==='error' ? <p>生成結果を確認しています。</p> :
          state.generationStatus==='save_failed' ? <p>保存を確認しています。</p> :
          (!visibleResult && displayResult && message) ? <p>{message}</p> : null}
      </ExhibitionGenerationBackdrop>
    </>;
  }
  return <main className={styles.display}><ImmersiveRoomViewer key={viewKey} baseImage={space.displayImage} spaceId={space.id} spaceName={space.name} locked displayHint subscribeToPan={subscribeToPan}/>
    {camoScanner && topic && state.stage==='materials' && state.panScope &&
      <CamoMaterialScanner key={state.panScope + (scannerAruco ? ':aruco' : '')} spaceType={state.spaceType} panScope={state.panScope} healthTracking={healthTracking}
        sendScan={sendScan} clearScan={clearScan} scanConnection={scanConnection} staff={scannerStaff} aruco={scannerAruco}/>}
    <div className={styles.materials} aria-label="選択した素材">{[0,1,2].map(index=>{
      const material=getMaterialById(state.materialSlots ? state.materialSlots[index].materialId : state.materialIds[index]);
      return <div key={index} className={styles.material}><span className={styles.materialNumber}>{index+1}</span>{material&&<div className={styles.materialSample} data-jute={material.id==='jute'}><MaterialPhoto material={material} className={styles.materialPhoto}/></div>}</div>;
    })}<span className={styles.spaceName}>{space.name}</span></div>
    {message&&<p className={styles.connection} role="status">{message}</p>}</main>;
}
