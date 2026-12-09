'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureGuest } from '@/lib/supabase/browser';
import { GENERATION_TRACE_HEADER, createFrontendTrace, createGenerationId, isGenerationId } from './generationTrace.js';
import { readGenerationEvents } from './readGenerationEvents.js';
import { recordGenerationMilestone } from './generationMilestones.js';
import { LATENCY_AUDIT_HEADER, browserLatencyTrace, storeBackendLatencyEvents } from './latencyAudit.js';
import { exhibitionPreviewUrl } from '../exhibition/previewState.js';
import {
  EXHIBITION_DEADLINE_HEADER,
  EXHIBITION_FETCH_TIMEOUT_MS,
  EXHIBITION_VISIBLE_TIMEOUT_MS,
} from '../exhibition/generationDeadlines.js';
import {
  canRecheckStatus, dismissPendingGeneration, isConfirmedGenerationFailure, pendingForOwner, pendingInlineGeneration, pollExistingGeneration,
  recordGenerationDismissal, removePendingGeneration, savePendingGeneration, waitForStatus,
} from './generationRecovery.js';

const workspaceGenerationTimeoutMs = 250_000;
const statusTimeoutMs = 15_000;
const statusRetryDelayMs = 10_000;
const historyGuard = 'spaceeeGenerationGuard';
const previewKey = 'spaceee-progressive-preview-v1';
function trustedPreview(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password && !url.port &&
      /^dashscope-[a-z0-9-]+\.oss(?:-[a-z0-9-]+)?\.aliyuncs\.com$/.test(url.hostname);
  } catch {return false;}
}
function clearPreview() {try {sessionStorage.removeItem(previewKey);} catch {}}

export function useSpaceGeneration({exhibitionMode=false,ownerOnly=false,restorePendingOnMount=true}={}) {
  const [generation, setGeneration] = useState({status:'idle'});
  const requestRef = useRef(null);
  const activeRecordRef = useRef(null);
  const restoreCheckedRef = useRef(false);
  const checkStatusRef = useRef(null);
  const isLocked = useCallback(() => Boolean(activeRecordRef.current), []);

  useEffect(() => {
    const url = window.location.href;
    function beforeUnload(event) {
      if (!activeRecordRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    function onBack(event) {
      if (window.location.href !== url || event.state?.[historyGuard]) return;
      if (activeRecordRef.current) {
        window.history.pushState({[historyGuard]:true}, '', url);
      }
    }
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('popstate', onBack);
    return () => {
      requestRef.current?.abort();
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('popstate', onBack);
    };
  }, []);

  useEffect(() => {
    // The guarded controller restores only the active server round. A previous
    // visitor's browser draft must not lock a newly mounted material workspace.
    const record = activeRecordRef.current || (restorePendingOnMount ? pendingInlineGeneration() : null);
    if (!record) return;
    if (!restoreCheckedRef.current) {
      restoreCheckedRef.current = true;
      activeRecordRef.current = record;
      // Restore the original lock and ID; recovery only queries this existing job.
      setGeneration({...record,status:'error',errorKind:record.failure || 'unknown'});
    }
    let cancelled=false;
    if (exhibitionMode) void (async()=>{
      try {
        const preview=JSON.parse(sessionStorage.getItem(previewKey) || 'null');
        const owner=await ensureGuest();
        if (cancelled || activeRecordRef.current!==record || owner.id!==record.ownerId ||
            preview?.generationId!==record.generationId || preview?.ownerId!==owner.id ||
            typeof preview?.saveTicket!=='string' || preview.saveTicket.length>32000 || !trustedPreview(preview.previewImageUrl)) return;
        const restored={...record,previewImageUrl:preview.previewImageUrl,saveTicket:preview.saveTicket};
        activeRecordRef.current=restored;
        recordGenerationMilestone(record.generationId,'preview_restored',null,{source:'reload'});
        setGeneration({...restored,status:'save_failed',imageUrl:restored.previewImageUrl,serverPersisted:false});
      } catch {}
    })();
    return ()=>{cancelled=true;};
  }, [exhibitionMode,restorePendingOnMount]);

  function showFailure(record, kind, errorCode = null, unavailableMaterialIds = []) {
    if (isConfirmedGenerationFailure(kind)) {
      record = {...record,failure:kind,errorCode,unavailableMaterialIds};
      if (record.ownerId) savePendingGeneration(record);
    }
    activeRecordRef.current = record;
    setGeneration({...record,status:'error',errorKind:kind,errorCode,unavailableMaterialIds,
      progressStage:kind === 'save_failed' ? 'save_failed' : 'failed'});
    return false;
  }

  function applySavedResult(result, record, persistentJobsEnabled, source='inline') {
    if (record?.visibleTimedOut) return false;
    if (result?.serverPersisted !== true || typeof result.imageUrl !== 'string' || !result.imageUrl.trim()) {
      return showFailure(record,'saved_without_result');
    }
    removePendingGeneration(record.generationId,record.ownerId);
    clearPreview();
    activeRecordRef.current = null;
    const savedReceivedAt=browserLatencyTrace(record.generationId) ? performance.now() : null;
    setGeneration({...record,status:'success',imageUrl:record.previewImageUrl || result.imageUrl,savedImageUrl:result.imageUrl,
      requestId:result.requestId || null,spatialPlan:result.spatialPlan || null,
      serverPersisted:true,persistentJobsEnabled,progressStage:'completed',savedReceivedAt});
    recordGenerationMilestone(record.generationId,'saved_result_received',record.traceStartedAt,{source});
    createFrontendTrace(record.generationId).record('frontend_result','frontend_result.state','completed',{
      metadata:{result_state:'ready',version:record.version},
    });
    return true;
  }

  function applyPreviewResult(result,record,persistentJobsEnabled) {
    if (record?.visibleTimedOut) return false;
    if (result?.previewReady!==true || result.imageUrl!==exhibitionPreviewUrl(record.generationId) ||
        !Number.isFinite(result.previewExpiresAt) || result.previewExpiresAt<=Date.now()) {
      return showFailure(record,'failed','PREVIEW_UNAVAILABLE');
    }
    removePendingGeneration(record.generationId,record.ownerId);
    clearPreview();
    activeRecordRef.current=null;
    recordGenerationMilestone(record.generationId,'preview_received',record.traceStartedAt);
    setGeneration({...record,status:'preview_ready',imageUrl:result.imageUrl,previewExpiresAt:result.previewExpiresAt,
      persistentJobsEnabled,progressStage:'completed'});
    return true;
  }

  async function generate(snapshot, version, persistence, {clickStartedAt=null,confirmGeneration}={}) {
    if (activeRecordRef.current || requestRef.current || !snapshot) return false;
    const exhibitionTiming=exhibitionMode || ownerOnly;
    const fetchTimeoutMs=exhibitionTiming ? EXHIBITION_FETCH_TIMEOUT_MS : workspaceGenerationTimeoutMs;
    let record = {generationId:createGenerationId(),spaceId:persistence.spaceId,
      snapshot,version,persistence,mode:'inline',createdAt:Date.now(),clickStartedAt,visibleTimedOut:false};
    const controller = new AbortController();
    requestRef.current = controller;
    activeRecordRef.current = record;
    setGeneration({...record,status:'generating',progressStage:'working'});
    const trace = createFrontendTrace(record.generationId);
    const audit=Number.isFinite(clickStartedAt) ? trace : null;
    audit?.record('selection','latency.generate_clicked','started');
    trace.record('selection','selection.captured','completed',{metadata:{
      material_count:snapshot.materials.length,refinement:false,version,
    }});
    let requestSpan;
    let submitted = false;
    let visibleTimer=null;
    const visibleDeadlineAt=exhibitionTiming ? Date.now()+EXHIBITION_VISIBLE_TIMEOUT_MS : null;
    if (exhibitionTiming) {
      // Show the 90s timeout without aborting the fetch yet, so the server can settle.
      visibleTimer=window.setTimeout(()=>{
        if (controller.signal.aborted) return;
        if (activeRecordRef.current?.generationId!==record.generationId) return;
        record={...record,visibleTimedOut:true};
        activeRecordRef.current=record;
        showFailure(record,'request_timeout');
      }, Math.max(1, visibleDeadlineAt-Date.now()));
    }
    try {
      if (!window.history.state?.[historyGuard]) {
        window.history.pushState({[historyGuard]:true}, '', window.location.href);
      }
      const sessionSpan = trace.span('authentication','authentication.client_session');
      try {
        const owner = await ensureGuest();
        record = {...record,ownerId:owner.id};
        sessionSpan.complete();
      } catch {
        if (controller.signal.aborted) return false;
        sessionSpan.fail('SESSION_UNAVAILABLE');
        return showFailure(record,'session_unavailable');
      }
      if (controller.signal.aborted) return false;
      if (ownerOnly) {
        // Fence a previously dismissed ID before sending a fresh paid request.
        try {
          await Promise.all(pendingForOwner(record.ownerId).filter(previous=>previous.deferred).map(async previous=>{
            await recordGenerationDismissal(previous.generationId,{signal:controller.signal,exhibition:true});
            removePendingGeneration(previous.generationId,record.ownerId);
          }));
        } catch {
          if (controller.signal.aborted) return false;
          return showFailure(record,'failed','EXHIBITION_BUSY');
        }
      }
      if (controller.signal.aborted) return false;
      // Keep the ID across reload before sending anything billable.
      if (!savePendingGeneration(record)) {
        return showFailure(record,'failed','PENDING_GENERATION_STORAGE_UNAVAILABLE');
      }
      let experienceId=null;
      if (confirmGeneration) {
        try {experienceId=await confirmGeneration(record);}
        catch {
          removePendingGeneration(record.generationId,record.ownerId);
          return showFailure(record,'failed','EXPERIENCE_CHANGED');
        }
      }
      if (controller.signal.aborted) return false;
      record={...record,traceStartedAt:performance.now()};
      activeRecordRef.current = record;
      requestSpan = trace.span('request','request.fetch');
      audit?.record('request','latency.click_to_request','completed',{durationMs:record.traceStartedAt-clickStartedAt});
      submitted = true;
      performance.mark(`spaceee:${record.generationId}:request-start`);
      console.info('spaceee.timing',JSON.stringify({generationId:record.generationId,event:'browser_request_start',at:Date.now()}));
      const response = await fetch('/api/generate-space',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(exhibitionMode?{'Accept':'application/x-ndjson'}:{}),
          ...(ownerOnly?{'X-Spaceee-Exhibition-Control':'1'}:{}),...(audit?{[LATENCY_AUDIT_HEADER]:'1'}:{}),
          ...(visibleDeadlineAt!=null?{[EXHIBITION_DEADLINE_HEADER]:String(visibleDeadlineAt)}:{}),
          [GENERATION_TRACE_HEADER]:record.generationId},
        body:JSON.stringify({snapshot,persistence,...(experienceId && {experienceId})}),
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(fetchTimeoutMs)]),
      });
      audit?.record('request','latency.request_to_headers','completed',{
        durationMs:performance.now()-record.traceStartedAt,metadata:{http_status:response.status},
      });
      let result, responseStatus=response.status, responseOk=response.ok, persistentJobsEnabled=response.headers.get('X-Spaceee-Persistent-Jobs') === 'enabled';
      if (response.headers.get('content-type')?.includes('application/x-ndjson')) {
        const terminal=await readGenerationEvents(response,event=>{
          if (event.generationId!==record.generationId || controller.signal.aborted || record.visibleTimedOut) return;
          if (audit && event.type==='generation_started') {
            audit.record('request','latency.request_to_stream_start','completed',{durationMs:performance.now()-record.traceStartedAt});
          }
          if (audit && event.type==='latency_audit') storeBackendLatencyEvents(record.generationId,event.events);
          if (event.type==='preview_ready' && typeof event.imageUrl==='string' && typeof event.ticket==='string') {
            if (!trustedPreview(event.imageUrl) || event.ticket.length>32000) return;
            if (record.visibleTimedOut) return;
            recordGenerationMilestone(record.generationId,'preview_received',record.traceStartedAt);
            record={...record,previewImageUrl:event.imageUrl,saveTicket:event.ticket};
            try {sessionStorage.setItem(previewKey,JSON.stringify({generationId:record.generationId,ownerId:record.ownerId,
              previewImageUrl:record.previewImageUrl,saveTicket:record.saveTicket}));} catch {}
            activeRecordRef.current=record;
            setGeneration({...record,status:'saving',imageUrl:record.previewImageUrl,serverPersisted:false});
          }
        });
        if (terminal.generationId!==record.generationId) throw new Error('GENERATION_ID_MISMATCH');
        result=terminal.result; responseStatus=terminal.status; responseOk=terminal.status>=200 && terminal.status<300;
        persistentJobsEnabled=terminal.persistentJobsEnabled;
      } else result = await response.json();
      if (controller.signal.aborted) return false;
      if (record.visibleTimedOut) {
        // Keep the timeout UX; never re-enter a normal result after the visible deadline.
        if (result?.needsReview) return false;
        return false;
      }
      const correlated = response.headers.get(GENERATION_TRACE_HEADER) === record.generationId;
      if (ownerOnly && correlated && responseOk && responseStatus!==202 && result?.previewReady===true) {
        requestSpan.complete({metadata:{http_status:responseStatus,provider_request_id:result.requestId || null}});
        return applyPreviewResult(result,record,persistentJobsEnabled);
      }
      if (correlated && responseOk && responseStatus !== 202 && result?.serverPersisted === true) {
        requestSpan.complete({metadata:{http_status:responseStatus,provider_request_id:result.requestId || null}});
        return applySavedResult(result,record,persistentJobsEnabled);
      }
      requestSpan.fail('GENERATION_RESPONSE_FAILED',{metadata:{http_status:responseStatus}});
      if (record.previewImageUrl) {
        setGeneration({...record,status:'save_failed',imageUrl:record.previewImageUrl,serverPersisted:false});
        return false;
      }
      if (correlated && !responseOk) {
        if (result?.needsReview) return showFailure(record,'needs_review');
        if (isConfirmedGenerationFailure(result?.status)) return showFailure(record,result.status,result.errorCode,
          result.errorCode==='MATERIAL_REFERENCE_UNAVAILABLE' && Array.isArray(result.materialIds)
            ? result.materialIds.filter(id=>snapshot.materials.some(material=>material.materialId===id)) : []);
      }
      return showFailure(record,'unknown');
    } catch (error) {
      if (controller.signal.aborted) return false;
      if (record.visibleTimedOut) return false;
      const code=error.name === 'TimeoutError' ? 'REQUEST_TIMED_OUT' : 'REQUEST_NETWORK_FAILED';
      requestSpan?.fail(code);
      if (submitted) recordGenerationMilestone(record.generationId,'request_interrupted',record.traceStartedAt,{errorCode:code});
      if (record.previewImageUrl) {
        setGeneration({...record,status:'save_failed',imageUrl:record.previewImageUrl,serverPersisted:false});
        return false;
      }
      if (!submitted) return showFailure(record,'failed');
      return showFailure(record,error.name === 'TimeoutError' ? 'request_timeout' : 'unknown');
    } finally {
      if (visibleTimer!=null) window.clearTimeout(visibleTimer);
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  async function retrySave() {
    const record=activeRecordRef.current;
    if (requestRef.current || !record?.saveTicket || !record.previewImageUrl) return false;
    browserLatencyTrace(record.generationId)?.record('persistence_retry','latency.save_retry','started');
    const controller=new AbortController(); requestRef.current=controller;
    setGeneration({...record,status:'saving',imageUrl:record.previewImageUrl,serverPersisted:false});
    try {
      const response=await fetch('/api/generation-jobs/retry-save',{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:record.saveTicket}),
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(workspaceGenerationTimeoutMs)])});
      const result=await response.json();
      if (controller.signal.aborted) return false;
      if (response.ok && result.serverPersisted===true) return applySavedResult(result,record,true,'save_retry');
      if (response.status===409) {
        const status=await fetch(`/api/generation-jobs/status?generation_id=${encodeURIComponent(record.generationId)}`,
          {signal:controller.signal,cache:'no-store'});
        const current=await status.json();
        if (!controller.signal.aborted && status.ok && current.generationId===record.generationId &&
            current.status==='saved' && current.result?.serverPersisted===true) return applySavedResult(current.result,record,true,'status_recovery');
      }
    } catch { if (controller.signal.aborted) return false; }
    finally {if (requestRef.current===controller) requestRef.current=null;}
    recordGenerationMilestone(record.generationId,'save_retry_failed',record.traceStartedAt,{errorCode:'SAVE_RETRY_FAILED'});
    setGeneration({...record,status:'save_failed',imageUrl:record.previewImageUrl,serverPersisted:false});
    return false;
  }

  async function checkStatus() {
    const record = activeRecordRef.current;
    if (requestRef.current || !record?.ownerId || record.failure) return false;
    const controller = new AbortController();
    requestRef.current = controller;
    if (!exhibitionMode) setGeneration({...record,status:'generating',progressStage:'checking'});
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(statusTimeoutMs)]);
    try {
      const outcome = await pollExistingGeneration({
        generationId:record.generationId,signal,timeoutMs:statusTimeoutMs,sleep:waitForStatus,
        fetchStatus:(id,signal)=>{
          browserLatencyTrace(id)?.record('request','latency.recovery_status_check','started');
          return fetch(`/api/generation-jobs/status?generation_id=${encodeURIComponent(id)}`,{signal,cache:'no-store',
            ...(ownerOnly && {headers:{'X-Spaceee-Exhibition-Control':'1'}})});
        },
      });
      if (controller.signal.aborted) return false;
      if (outcome.kind === 'completed') return applySavedResult(outcome.body.result,record,true,'status_recovery');
      if (ownerOnly && outcome.kind==='preview_ready') return applyPreviewResult(outcome.body.result,record,true);
      return showFailure(record,outcome.kind,outcome.body?.errorCode);
    } catch {
      return controller.signal.aborted ? false : showFailure(record,signal.aborted ? 'timeout' : 'offline');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  useEffect(() => { checkStatusRef.current = checkStatus; });
  useEffect(() => {
    if (generation.status !== 'error' || !canRecheckStatus(generation.errorKind)) return undefined;
    const timer = window.setTimeout(() => { void checkStatusRef.current?.(); }, statusRetryDelayMs);
    return () => window.clearTimeout(timer);
  }, [generation]);

  function reset({confirmedFailure = false} = {}) {
    const record = activeRecordRef.current;
    if (requestRef.current || (record && !(confirmedFailure && record.failure))) return false;
    dismissPendingGeneration(record,true);
    clearPreview();
    activeRecordRef.current = null;
    if (window.history.state?.[historyGuard]) window.history.back();
    setGeneration({status:'idle'});
    return true;
  }

  async function leaveUnresolved() {
    const record=activeRecordRef.current;
    requestRef.current?.abort();
    requestRef.current = null;
    if (ownerOnly) {
      dismissPendingGeneration(record,Boolean(record?.failure));
      clearPreview();
      activeRecordRef.current = null;
      setGeneration({status:'idle'});
      if (record?.ownerId && record?.generationId && !record.failure) {
        void recordGenerationDismissal(record.generationId,{exhibition:true})
          .then(()=>removePendingGeneration(record.generationId,record.ownerId)).catch(()=>{});
      }
      return true;
    }
    if (record?.ownerId && record?.generationId) {
      try {
        await recordGenerationDismissal(record.generationId);
      } catch {
        setGeneration({...record,status:'error',errorKind:'abandon_unavailable'});
        return false;
      }
    }
    dismissPendingGeneration(record,true);
    clearPreview();
    activeRecordRef.current = null;
    setGeneration({status:'idle'});
    return true;
  }

  function restore({snapshot,initialRequest = '',imageUrl,version,userRequest = '',spatialPlan = null,generationId = null,serverPersisted = false}) {
    if (activeRecordRef.current || requestRef.current || !snapshot || !imageUrl) return false;
    const saved=serverPersisted === true && isGenerationId(generationId);
    setGeneration({status:'success',snapshot,initialRequest,imageUrl,version,userRequest,spatialPlan,persisted:true,
      ...(saved ? {generationId,serverPersisted:true} : {}),progressStage:'completed'});
    return true;
  }

  return {generation,generate,checkStatus,restore,reset,isLocked,leaveUnresolved,retrySave};
}
