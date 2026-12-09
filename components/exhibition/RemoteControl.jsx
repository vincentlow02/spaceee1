'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Settings} from 'lucide-react';
import SettingsPage from '@/components/workspace/SettingsPage';
import ConnectionAdmin from './ConnectionAdmin';
import {INITIAL_EXHIBITION_STATE,exhibitionGenerationStatus,sameExhibitionState} from '@/features/exhibition/sessionState';
import {LATENCY_AUDIT_HEADER,browserLatencyTrace,storeBackendLatencyEvents} from '@/features/exploration/latencyAudit';
import {exhibitionPreviewUrl} from '@/features/exhibition/previewState';
import {panAuditEnabled,recordPanAudit} from '@/features/exhibition/panAudit';
import {panViewKey} from '@/features/exhibition/panState';
import {createPanSender} from '@/features/exhibition/panSender';
import {useExhibitionPanSocket} from '@/features/exhibition/useExhibitionPanSocket';
import {useDashboardHeartbeat} from '@/features/exhibition/useDashboardHeartbeat';
import {mergeExhibitionScan,readExhibitionScan,scanMatchesView,scanToLiveState} from '@/features/exhibition/recognitionState';
import {exhibitionLibraryCache} from '@/features/exploration/libraryCache';
import {getSpaceType, SPACE_TYPES} from '@/features/exploration/spaceTypes';
import {pollExistingGeneration,recordGenerationDismissal,removePendingGeneration,savePendingGeneration,waitForStatus} from '@/features/exploration/generationRecovery';
import ExhibitionGenerationResult from '@/components/ExhibitionGenerationResult';
import {browserSupabase} from '@/lib/supabase/browser';
import SpaceSelectionExperience from '@/components/SpaceSelectionExperience';
import EmailPasswordAuthDialog from '@/components/auth/EmailPasswordAuthDialog';
import styles from './RemoteControl.module.css';

const MATERIAL_IDLE_MS=120_000;
const CAMERA_SAVE_DELAY_MS=180;
const RECOVERY_MESSAGES={
  not_found:'生成記録を確認できません。もう一度確認するか、最初に戻ってください。',
  unauthorized:'ログインの有効期限が切れました。再度ログインしてください。',
  forbidden:'この生成結果を確認する権限がありません。',
  rate_limited:'確認が混み合っています。しばらくしてからお試しください。',
  unavailable:'生成状況の確認が一時的に利用できません。',
  offline:'接続できません。ネットワークを確認してください。',
  timeout:'生成が時間内に完了しませんでした。リセットして再開できます。',
  needs_review:'生成結果を確認できません。リセットして再開できます。問題が続く場合はスタッフへ。',
  failed:'空間をつくれませんでした。',
  save_failed:'画像を保存できませんでした。',
};

export default function RemoteControl({healthTracking=false}) {
  const [session,setSession]=useState(null);
  const [owner,setOwner]=useState(null);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [adminOpen,setAdminOpen]=useState(false);
  const [mode,setMode]=useState('loading');
  const [code,setCode]=useState('');
  const [screen,setScreen]=useState(INITIAL_EXHIBITION_STATE);
  const [error,setError]=useState('');
  const [loginOpen,setLoginOpen]=useState(false);
  const [loginCount,setLoginCount]=useState(0);
  const [displayUrl,setDisplayUrl]=useState('');
  const [syncing,setSyncing]=useState(false);
  const [guardianEnabled,setGuardianEnabled]=useState(false);
  const [deviceRequired,setDeviceRequired]=useState(false);
  const [carouselVisit,setCarouselVisit]=useState(0);
  const revision=useRef(0);
  const confirmedState=useRef(null);
  const sessionId=useRef(null);
  const guarded=useRef(false);
  const experienceId=useRef(null);
  const pending=useRef(null);
  const writing=useRef(false);
  const activeFlush=useRef(null);
  const panSender=useRef(null);
  const cameraTimer=useRef(null);
  const panSequence=useRef(0);
  const [generation,setGeneration]=useState({status:'idle'});
  const [fallback,setFallback]=useState(false);
  const [recoveredPreview,setRecoveredPreview]=useState(null);
  const [recovery,setRecovery]=useState(null);
  const [recoveryAttempt,setRecoveryAttempt]=useState(0);
  const [initialState,setInitialState]=useState(INITIAL_EXHIBITION_STATE);
  const hasRestored=useRef(false);
  const screenRef=useRef(screen);
  const [scan,setScan]=useState(null);
  useDashboardHeartbeat(healthTracking&&guardianEnabled&&mode==='ready',()=>({role:'controller'}));
  const receiveScan=useCallback(input=>{
    const next=readExhibitionScan(input);
    const view=screenRef.current;
    if (scanMatchesView(view,next)) setScan(previous=>mergeExhibitionScan(view,previous,next));
  },[]);
  const {send:sendSocketPan,ready:socketReady}=useExhibitionPanSocket(
    'control',mode==='ready' && session?.paired && session.sessionId,undefined,receiveScan
  );
  const scanLiveState=useMemo(()=>{
    if (scanMatchesView(screen,scan)) return scanToLiveState(scan);
    if (screen.stage==='materials' && screen.materialSlots) return scanToLiveState({
      materialIds:screen.materialSlots.map(slot=>slot.source==='camera' ? slot.materialId : null),
    });
    return null;
  },[scan,screen]);

  const flushWork=useCallback(async()=>{
    if (writing.current || !sessionId.current) return;
    writing.current=true;
    let inFlight=null;
    let syncSpan;
    try {
      while (pending.current) {
        const state=pending.current;
        const {endExperience,...screenState}=state;
        inFlight=state;
        pending.current=null;
        const confirmed=confirmedState.current;
        const resultChanged=state.stage==='result' && (confirmed?.stage!=='result' ||
          confirmed.generationId!==state.generationId || confirmed.generationStatus!==state.generationStatus);
        const audit=resultChanged ? browserLatencyTrace(state.generationId) : null;
        syncSpan=audit?.span('frontend_result','latency.controller_result_sync');
        const response=await fetch('/api/exhibition/session',{method:'PUT',headers:{'Content-Type':'application/json',
          ...(audit && {[LATENCY_AUDIT_HEADER]:'1'})},
          body:JSON.stringify({sessionId:sessionId.current,revision:revision.current,state:screenState,
            ...(guarded.current && {experienceId:experienceId.current,endExperience:endExperience===true})}),
          signal:AbortSignal.timeout(12_000)});
        if (!response.ok) {
          syncSpan?.fail('RESULT_SYNC_FAILED',{metadata:{http_status:response.status}});
          syncSpan=null;
        }
        if (response.status===409) {
          const check=await fetch('/api/exhibition/session',{cache:'no-store',signal:AbortSignal.timeout(12_000)});
          const current=check.ok ? (await check.json()).session : null;
          if (current?.sessionId===sessionId.current && sameExhibitionState(current.state,state)) {
            revision.current=current.revision;
            experienceId.current=current.experienceId ?? null;
            confirmedState.current=current.state;
            panSender.current?.wake();
            inFlight=null;
            continue;
          }
          // Pairing can advance the revision without changing the experience.
          if (current?.sessionId===sessionId.current && current.revision>revision.current &&
              (!guarded.current || current.experienceId===experienceId.current) &&
              sameExhibitionState(current.state,confirmedState.current)) {
            revision.current=current.revision;
            pending.current=pending.current || state;
            inFlight=null;
            continue;
          }
          if (current && (current.sessionId!==sessionId.current || current.revision>revision.current)) {
            sessionId.current=current.sessionId;
            revision.current=current.revision;
            experienceId.current=current.experienceId ?? null;
            confirmedState.current=current.state;
            pending.current=null;
            inFlight=null;
            setSession(current);
            setScreen(current.state);
            screenRef.current=current.state;
            panSender.current?.clear();
            window.clearTimeout(cameraTimer.current);
            setError('セッションが更新されました。現在の状態を確認してください。');
            return;
          }
        }
        if (!response.ok) {
          if (guarded.current && [401,403,422,423].includes(response.status)) {
            if (response.status===401 || response.status===403) {setDeviceRequired(true);setMode('setup');}
            pending.current=null;
            inFlight=null;
            screenRef.current=confirmedState.current;
            setScreen(confirmedState.current);
            setError('現在の状態を確認して、もう一度お試しください。');
            return;
          }
          pending.current=pending.current || state;
          throw new Error('同期できません。接続を確認してください。');
        }
        const saved=await response.json();
        syncSpan?.complete();
        syncSpan=null;
        if (audit) storeBackendLatencyEvents(state.generationId,saved.latencyEvents);
        revision.current=saved.revision;
        experienceId.current=saved.experienceId ?? null;
        confirmedState.current=saved.state ?? state;
        panSender.current?.wake();
        inFlight=null;
      }
      setError('');
    } catch {
      syncSpan?.fail('RESULT_SYNC_NETWORK_FAILED');
      if (!pending.current && inFlight) pending.current=inFlight;
      setError('同期できません。接続を確認してください。');
    }
    finally {writing.current=false;setSyncing(Boolean(pending.current));}
  },[]);
  const flush=useCallback(()=>{
    if (!activeFlush.current) {
      activeFlush.current=flushWork().finally(()=>{activeFlush.current=null;});
    }
    return activeFlush.current;
  },[flushWork]);
  const publish=useCallback((state,{endExperience=false}={})=>{
    const current=screenRef.current;
    const {camera,panScope,...base}=state;
    const currentView=panViewKey({...current,panScope:undefined});
    const nextView=panViewKey(base);
    if (nextView && nextView===currentView) {
      base.panScope=current.panScope || crypto.randomUUID();
      const position=camera ?? current.camera;
      if (position) base.camera=position;
    } else {
      panSender.current?.clear();
      window.clearTimeout(cameraTimer.current);
      if (nextView) base.panScope=crypto.randomUUID();
    }
    if (sameExhibitionState(current,base) && !(guarded.current && endExperience)) return;
    screenRef.current=base;setScreen(base);
    pending.current=guarded.current && endExperience ? {...base,endExperience:true} : base;
    setSyncing(true);
    return flush();
  },[flush]);

  const returnToCarousel=useCallback(()=>{
    hasRestored.current=false;
    setRecoveredPreview(null);
    setInitialState(INITIAL_EXHIBITION_STATE);
    setGeneration({status:'idle'});
    setFallback(false);
    setCarouselVisit(visit=>visit+1);
    publish({...INITIAL_EXHIBITION_STATE,featuredSpace:SPACE_TYPES[0].id},{endExperience:true});
  },[publish]);

  useEffect(()=>{
    if (mode!=='ready' || screen.stage!=='materials' || settingsOpen || adminOpen) return;
    let timer;
    const pressed=new Set();
    const restart=()=>{
      window.clearTimeout(timer);
      if (pressed.size) return;
      timer=window.setTimeout(()=>{
        if (screenRef.current.stage==='materials') returnToCarousel();
      },MATERIAL_IDLE_MS);
    };
    const press=event=>{pressed.add(event.pointerId);restart();};
    const release=event=>{pressed.delete(event.pointerId);restart();};
    const blur=()=>{if (pressed.size) {pressed.clear();restart();}};
    const listeners=[['pointerdown',press],['pointerup',release],['pointercancel',release],
      ['click',restart],['keydown',restart],['wheel',restart],['input',restart],['blur',blur]];
    for (const [event,handler] of listeners) window.addEventListener(event,handler,{capture:true,passive:true});
    restart();
    return ()=>{
      window.clearTimeout(timer);
      for (const [event,handler] of listeners) window.removeEventListener(event,handler,true);
    };
  },[mode,screen.stage,settingsOpen,adminOpen,returnToCarousel]);

  useEffect(()=>{
    let active=true, timer;
    const connect=async()=>{
      try {
        const {data}=await browserSupabase().auth.getSession();
        if (!data.session || data.session.user.is_anonymous) {if(active)setMode('login');return;}
        if(active)setOwner(data.session.user);
        const response=await fetch('/api/exhibition/session',{cache:'no-store',signal:AbortSignal.timeout(12_000)});
        if (response.status===401) {if(active)setMode('login');return;}
        if (response.status===403) {
          if (active) {
            guarded.current=true;
            setGuardianEnabled(true);
            setDeviceRequired(true);
            setMode('setup');
          }
          return;
        }
        if (!response.ok) throw new Error('SESSION_UNAVAILABLE');
        const body=await response.json();
        if (!active) return;
        guarded.current=body.guardian===true;
        setGuardianEnabled(guarded.current);
        setDeviceRequired(false);
        if (body.session) {
          const {state}=body.session;
          const preview=body.session.preview;
          if (preview) removePendingGeneration(preview.generationId,data.session.user.id);
          sessionId.current=body.session.sessionId;revision.current=body.session.revision;
          experienceId.current=body.session.experienceId ?? null;
          confirmedState.current=state;
          setSession(body.session);setMode('ready');
          const expired=state.generationStatus==='preview_ready' && !preview;
          const generationInProgress=state.stage==='generation' && !preview;
          if (expired || (loginCount>0 && state.stage!=='selection' && !generationInProgress)) {
            returnToCarousel();
            return;
          }
          setInitialState(state);
          setFallback(['generation','result'].includes(state.stage));
          const restored=preview ? {...state,stage:'result',generationStatus:'preview_ready'} : state;
          screenRef.current=restored;
          setScreen(restored);
          setRecoveredPreview(preview || null);
          if (panViewKey(restored) && !restored.panScope) publish(restored);
        } else setMode('setup');
      } catch {
        if(active) {
          setMode('unavailable');
          timer=window.setTimeout(connect,5000);
        }
      }
    };
    void connect();
    return ()=>{active=false;window.clearTimeout(timer);};
  },[loginCount,publish,returnToCarousel]);

  useEffect(()=>{
    const retry=()=>{if(pending.current)void flush();};
    const timer=window.setInterval(retry,3000);
    window.addEventListener('online',retry);
    return ()=>{window.clearInterval(timer);window.removeEventListener('online',retry);};
  },[flush]);

  useEffect(()=>{
    if (!owner?.id) return;
    exhibitionLibraryCache.setOwner(owner.id);
    const {data:{subscription}}=browserSupabase().auth.onAuthStateChange((event,session)=>{
      const next=session?.user.id ?? null;
      if (event!=='INITIAL_SESSION' && next!==owner.id) {
        exhibitionLibraryCache.setOwner(null);
        window.location.reload();
      }
    });
    const refreshLibrary=()=>{if (!document.hidden) exhibitionLibraryCache.revalidateOnResume(owner.id);};
    document.addEventListener('visibilitychange',refreshLibrary);
    window.addEventListener('online',refreshLibrary);
    window.addEventListener('pageshow',refreshLibrary);
    return ()=>{
      subscription.unsubscribe();
      document.removeEventListener('visibilitychange',refreshLibrary);
      window.removeEventListener('online',refreshLibrary);
      window.removeEventListener('pageshow',refreshLibrary);
    };
  },[owner?.id]);

  useEffect(()=>{
    if (mode!=='ready' || !session?.sessionId) return;
    const controller=new AbortController();
    let running=false;
    const verifyPair=async()=>{
      if (running || document.hidden || controller.signal.aborted) return;
      running=true;
      try {
        const response=await fetch('/api/exhibition/session',{cache:'no-store',
          signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])});
        if (guarded.current && response.status===403 && !controller.signal.aborted) {
          pending.current=null;setDeviceRequired(true);setMode('setup');return;
        }
        if (!response.ok) return;
        const body=await response.json();
        if (!controller.signal.aborted && body.session?.sessionId===session.sessionId) {
          const latest=body.session;
          if (guarded.current && !writing.current && !pending.current && latest.revision>revision.current &&
              latest.experienceId!==experienceId.current) {
            revision.current=latest.revision;experienceId.current=latest.experienceId;
            confirmedState.current=latest.state;screenRef.current=latest.state;setScreen(latest.state);
            setInitialState(latest.state);setGeneration({status:'idle'});setFallback(false);
            setRecoveredPreview(null);hasRestored.current=false;setCarouselVisit(visit=>visit+1);
            panSender.current?.clear();window.clearTimeout(cameraTimer.current);
          }
          if (!body.session.paired) setScan(null);
          setSession(current=>current && current.paired!==body.session.paired
            ? {...current,paired:body.session.paired} : current);
        }
      } catch {} finally {running=false;}
    };
    const timer=window.setInterval(verifyPair,5000);
    window.addEventListener('online',verifyPair);
    document.addEventListener('visibilitychange',verifyPair);
    window.addEventListener('pageshow',verifyPair);
    return ()=>{
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('online',verifyPair);
      document.removeEventListener('visibilitychange',verifyPair);
      window.removeEventListener('pageshow',verifyPair);
    };
  },[mode,session?.sessionId]);

  useEffect(()=>{
    if (!fallback || mode!=='ready' || screen.stage!=='generation' || !screen.generationId || generation.status!=='idle') return;
    const id=screen.generationId;
    const session=sessionId.current;
    const controller=new AbortController();
    let timer;
    const isCurrent=()=>!controller.signal.aborted && sessionId.current===session &&
      screenRef.current.stage==='generation' && screenRef.current.generationId===id;
    const recover=async remaining=>{
      const outcome=await pollExistingGeneration({
        generationId:id,signal:controller.signal,timeoutMs:15_000,retryNotFound:2,sleep:waitForStatus,
        fetchStatus:(id,signal)=>{
          browserLatencyTrace(id)?.record('request','latency.recovery_status_check','started');
          return fetch(`/api/generation-jobs/status?generation_id=${encodeURIComponent(id)}`,{
            cache:'no-store',signal,headers:{'X-Spaceee-Exhibition-Control':'1'},
          });
        },
      }).catch(()=>({kind:'offline'}));
      if (!isCurrent()) return;
      const {kind,body}=outcome;
      // After a visible timeout the shared session is already `error`; never re-enter result.
      const timedOutLocally=generation.status==='error'
        && ['request_timeout','needs_review','timeout'].includes(generation.errorKind);
      if (screenRef.current.generationStatus==='error' || timedOutLocally) {
        if (screenRef.current.generationStatus!=='error') {
          publish({...screenRef.current,generationStatus:'error'});
        }
        return;
      }
      if (kind==='preview_ready' && body.preview?.generationId===id) {
        if (owner?.id) removePendingGeneration(id,owner.id);
        setRecoveredPreview(body.preview);
        publish({...screenRef.current,stage:'result',generationStatus:'preview_ready'});
      } else if (kind==='completed' && body.result?.serverPersisted) {
        if (owner?.id) removePendingGeneration(id,owner.id);
        publish({...screenRef.current,stage:'result',generationStatus:'success'});
      } else {
        const retryAt=kind==='rate_limited' ? Date.now()+Math.min(300_000,outcome.retryAfterMs || 5000) : 0;
        setRecovery({id,attempt:recoveryAttempt,kind,retryAt});
        if (['failed','save_failed','needs_review','request_timeout','timeout'].includes(kind) &&
            screenRef.current.generationStatus!=='error') {
          publish({...screenRef.current,generationStatus:'error'});
        }
        if (remaining>0 && ['timeout','offline','unavailable','not_found','rate_limited'].includes(kind)) {
          timer=window.setTimeout(()=>void recover(remaining-1),Math.max(4000,retryAt-Date.now()));
        }
      }
    };
    const resume=()=>{if (isCurrent()) setRecoveryAttempt(value=>value+1);};
    window.addEventListener('online',resume);
    void recover(3);
    return ()=>{controller.abort();window.clearTimeout(timer);window.removeEventListener('online',resume);};
  },[fallback,mode,screen.stage,screen.generationId,generation.status,generation.errorKind,owner?.id,publish,recoveryAttempt]);

  useEffect(()=>{
    if (!sessionId.current || !generation.generationId) return;
    if (guarded.current && screenRef.current.generationId!==generation.generationId) return;
    const status=exhibitionGenerationStatus(generation);
    if (!status) return;
    const snapshot=generation.snapshot;
    if (!snapshot?.spaceType || !Array.isArray(snapshot.materials) || snapshot.materials.length!==3) return;
    // Reflect the existing generation hook into the shared session.
    const next={stage:['success','preview_ready'].includes(status)?'result':'generation',spaceType:snapshot.spaceType,
      materialIds:snapshot.materials.map(item=>item.materialId),generationStatus:status,generationId:generation.generationId};
    if (next.stage==='result' && screenRef.current.generationId===next.generationId && screenRef.current.exploring) next.exploring=true;
    if (!sameExhibitionState(screenRef.current,next)) publish(next);
  },[generation, publish]);

  const returnToMaterials=useCallback((spaceType,materialIds=[],remount=false)=>{
    const next={stage:'materials',spaceType,materialIds,generationStatus:'idle',generationId:null};
    setGeneration({status:'idle'});
    setRecoveredPreview(null);
    if (remount) {
      hasRestored.current=false;
      setInitialState({...next,openMaterialCards:true});
      setFallback(false);
      setCarouselVisit(visit=>visit+1);
    }
    publish(next);
  },[publish]);

  async function createSession() {
    if (writing.current || pending.current) return 409;
    writing.current=true;
    setSyncing(true);
    try {
      const response=await fetch('/api/exhibition/session',{method:'POST'});
      if (!response.ok) return response.status;
      const body=await response.json();
      sessionId.current=body.sessionId;revision.current=body.revision;
      experienceId.current=body.experienceId ?? null;
      confirmedState.current=body.state;
      if (!pending.current) {screenRef.current=body.state;setScreen(body.state);}
      setDisplayUrl(new URL('/display',window.location.origin).href);
      setScan(null);
      setCode(body.pairingCode);setSession({sessionId:body.sessionId,paired:false});
      if (!deviceRequired) setMode('ready');
      setError('');
      return 200;
    } catch {return 503;}
    finally {
      writing.current=false;
      setSyncing(Boolean(pending.current));
      if (pending.current) void flush();
    }
  }
  useEffect(()=>{
    const sender=createPanSender({
      getSessionId:position=>panViewKey(confirmedState.current)===panViewKey(position) ? sessionId.current : null,
      getInterval:()=>socketReady()?33:50,
      async send(id,position,final) {
        const audit=panAuditEnabled();
        recordPanAudit('dispatched',position.sequence);
        if (sendSocketPan(position,final)) return;
        recordPanAudit('http_fallback',position.sequence);
        const response=await fetch('/api/exhibition/pan',{method:'POST',headers:{'Content-Type':'application/json',
          ...(audit && {'X-Spaceee-Pan-Audit':'1'})},body:JSON.stringify({sessionId:id,...position}),signal:AbortSignal.timeout(2000)});
        if (audit) {
          recordPanAudit(response.ok ? 'acknowledged' : 'rejected',position.sequence);
          for (const metric of response.headers.get('server-timing')?.split(',') || []) {
            const match=metric.trim().match(/^(auth|lookup|broadcast);dur=(\d+(?:\.\d+)?)$/);
            if (match) recordPanAudit(`server_${match[1]}`,position.sequence,Number(match[2]));
          }
        }
      },
    });
    panSender.current=sender;
    return ()=>{sender.close();panSender.current=null;window.clearTimeout(cameraTimer.current);};
  },[sendSocketPan,socketReady]);
  const onPanChange=useCallback(({x,y,zoom},{final=false}={})=>{
    let state=screenRef.current;
    if (!sessionId.current || !panViewKey(state)) return;
    // Older saved sessions acquire a distinct view identity on their first interaction.
    if (!state.panScope) {publish(state);state=screenRef.current;}
    const key=panViewKey(state);
    panSequence.current=Math.max(panSequence.current+1,(state.camera?.sequence || 0)+1,Date.now());
    const camera={sequence:panSequence.current,x,y,zoom};
    panSender.current?.offer({stage:state.stage,spaceType:state.spaceType,generationId:state.generationId,
      ...(state.exploring && {exploring:true}),panScope:state.panScope,...camera},final);
    if (!final) return;
    window.clearTimeout(cameraTimer.current);
    cameraTimer.current=window.setTimeout(()=>{
      const current=screenRef.current;
      if (panViewKey(current)===key) publish({...current,camera});
    },CAMERA_SAVE_DELAY_MS);
  },[publish]);

  const onExploreChange=useCallback((exploring,generationId)=>{
    const current=screenRef.current;
    if (current.stage!=='result' || current.generationId!==generationId || Boolean(current.exploring)===exploring) return;
    const next={...current};
    if (exploring) next.exploring=true;
    else delete next.exploring;
    publish(next);
  },[publish]);

  const onGalleryFocus=useCallback(spaceId=>{
    const current=screenRef.current;
    if (current.stage!=='selection' || current.featuredSpace===spaceId) return;
    publish({...INITIAL_EXHIBITION_STATE,featuredSpace:spaceId});
  },[publish]);

  const onOpenSpaceSelection=useCallback(spaceId=>{
    publish(spaceId ? {...INITIAL_EXHIBITION_STATE,featuredSpace:spaceId} : INITIAL_EXHIBITION_STATE);
  },[publish]);

  const confirmGeneration=useCallback(async({generationId,snapshot})=>{
    if (!guarded.current) return null;
    const confirmed=confirmedState.current;
    const currentExperience=experienceId.current;
    if (!currentExperience || confirmed?.stage!=='materials') throw new Error('EXPERIENCE_CHANGED');
    await publish({stage:'generation',spaceType:snapshot.spaceType,
      materialIds:snapshot.materials.map(material=>material.materialId),generationStatus:'generating',generationId});
    if (experienceId.current!==currentExperience || confirmedState.current?.generationId!==generationId) {
      throw new Error('EXPERIENCE_CHANGED');
    }
    return currentExperience;
  },[publish]);

  const remote=useMemo(()=>({
    initialState,ownerId:owner?.id,guardianEnabled,hasRestored,scanLiveState,onPanChange,onExploreChange,onGalleryFocus,onOpenSpaceSelection,onOpenConnection:()=>setAdminOpen(true),
    getMaterialCamera:spaceType=>{
      const current=screenRef.current;
      return current.stage==='materials' && current.spaceType===spaceType ? current.camera : null;
    },
    canGenerate:()=>!pending.current && !writing.current,
    onEnterSpace:spaceType=>{
      const current=screenRef.current;
      if (current.stage==='materials' && current.spaceType===spaceType) return;
      publish({stage:'materials',spaceType,materialIds:[],generationStatus:'idle',generationId:null});
    },
    onMaterialsChange:(spaceType,materialIds,materialSlots)=>{
      const current=screenRef.current;
      if (current.stage!=='materials' || current.spaceType!==spaceType) return;
      const next={stage:'materials',spaceType,materialIds,materialSlots,generationStatus:'idle',generationId:null};
      if (!sameExhibitionState(current,next)) publish(next);
    },
    onGenerationChange:setGeneration,confirmGeneration,
    onReturnToMaterials:returnToMaterials,
    onEndExperience:returnToCarousel,
  }),[publish,initialState,owner?.id,guardianEnabled,scanLiveState,onPanChange,onExploreChange,onGalleryFocus,onOpenSpaceSelection,confirmGeneration,returnToCarousel,returnToMaterials]);
  function startOver() {
    const current=screenRef.current;
    if (current.stage==='generation' && current.generationId && owner?.id) {
      const generationId=current.generationId;
      savePendingGeneration({generationId,ownerId:owner.id,spaceId:generationId,version:1,
        mode:'inline',deferred:true,createdAt:Date.now(),snapshot:{spaceType:current.spaceType,
          materials:current.materialIds.map((materialId,index)=>({materialId,position:index+1,priority:index+1}))}});
      void recordGenerationDismissal(generationId,{exhibition:true})
        .then(()=>removePendingGeneration(generationId,owner.id)).catch(()=>{});
    }
    returnToCarousel();
  }
  if (mode==='loading') return <main className={styles.center}>読み込み中…</main>;
  if (mode==='login') return <main className={styles.center}><h1>Spaceee</h1><p>オーナーアカウントでログインしてください。</p>
    <button onClick={()=>setLoginOpen(true)}>ログイン</button>
    <EmailPasswordAuthDialog open={loginOpen} onOpenChange={setLoginOpen} initialMode="sign-in" onAuthenticated={()=>{setMode('loading');setLoginCount(count=>count+1);}}/>
  </main>;
  if (mode==='unavailable') return <main className={styles.center}>接続を確認しています…</main>;

  const admin=<ConnectionAdmin open={adminOpen} onClose={()=>setAdminOpen(false)} onIssueCode={createSession} session={session} code={code} displayUrl={displayUrl} syncing={syncing} onClearCode={()=>setCode('')} guardianEnabled={guardianEnabled}/>;
  const settings=<SettingsPage open={settingsOpen} user={owner} onOpenChange={setSettingsOpen} onConnectionManagement={()=>setAdminOpen(true)} onOpenAuth={()=>setLoginOpen(true)} onLogout={async()=>{await browserSupabase().auth.signOut();window.location.reload();}}/>;
  if (mode==='setup') return <><main className={styles.center}><h1>Spaceee</h1><p>{deviceRequired?'設定からこの端末を認証してください。':'設定からディスプレイを接続してください。'}</p><button onClick={()=>setSettingsOpen(true)}>設定</button></main>{settings}{admin}</>;
  if (!fallback) return <>
    <SpaceSelectionExperience key={carouselVisit} remote={remote}/>
    {['selection','generation'].includes(screen.stage) && <button className={styles.settingsButton} data-stage={screen.stage} aria-label="設定" onClick={()=>setSettingsOpen(true)}><Settings size={18}/></button>}
    {error && <p role="alert" className={styles.syncNotice}>{error}</p>}
    {settings}{admin}
  </>;
  const restoredPreview=screen.generationStatus==='preview_ready' && recoveredPreview?.generationId===screen.generationId;
  const restoredSaved=screen.stage==='result' && screen.generationStatus==='success';
  if (restoredPreview || restoredSaved) {
    return <ExhibitionGenerationResult key={screen.generationId} generation={{
      status:screen.generationStatus,generationId:screen.generationId,serverPersisted:restoredSaved,
      imageUrl:restoredPreview ? exhibitionPreviewUrl(screen.generationId) : `/api/spaces/image?version=${encodeURIComponent(screen.generationId)}`,
      previewExpiresAt:recoveredPreview?.expiresAt,
      snapshot:{materials:screen.materialIds.map((materialId,index)=>({materialId,position:index+1}))},
    }} selectedSpace={getSpaceType(screen.spaceType)} qrOnly recurringHint initialExploring={Boolean(screen.exploring)} initialPan={screen.camera}
      onExploreChange={onExploreChange} onPanChange={onPanChange} onRecreate={returnToCarousel}/>;
  }
  const recoveryStatus=recovery?.id===screen.generationId && recovery.attempt===recoveryAttempt ? recovery : null;
  return <><main className={styles.page}>
    <header className={styles.header}><div><span>SPACEEE</span><h1>空間をつくる</h1></div></header>
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    <section className={styles.status}><h2>{screen.stage==='result'?'空間が完成しました':recoveryStatus || screen.generationStatus==='error'?'生成結果を確認しています':'空間をつくっています…'}</h2>
      {recoveryStatus && <p role="status">{RECOVERY_MESSAGES[recoveryStatus.kind] || '生成結果を確認できません。'}</p>}
      <div className={styles.resultActions}>
        <button type="button" className={styles.primary} onClick={startOver}>最初に戻る</button>
        {recoveryStatus?.kind==='unauthorized'
          ? <button type="button" className={styles.secondary} onClick={()=>setLoginOpen(true)}>再ログイン</button>
          : recoveryStatus && <button type="button" className={styles.secondary}
            onClick={()=>{if (Date.now()>=recoveryStatus.retryAt) setRecoveryAttempt(value=>value+1);}}>もう一度確認する</button>}
      </div>
    </section>
  </main><EmailPasswordAuthDialog open={loginOpen} onOpenChange={setLoginOpen} initialMode="sign-in"
    onAuthenticated={()=>setRecoveryAttempt(value=>value+1)}/>
    {screen.stage==='generation' && <button className={styles.settingsButton} data-stage={screen.stage} aria-label="設定" onClick={()=>setSettingsOpen(true)}><Settings size={18}/></button>}{settings}{admin}</>;
}
