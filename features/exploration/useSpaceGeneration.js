'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureGuest } from '@/lib/supabase/browser';
import { GENERATION_TRACE_HEADER, createFrontendTrace, createGenerationId } from './generationTrace.js';
import {
  isConfirmedGenerationFailure, pendingInlineGeneration, pollExistingGeneration,
  removePendingGeneration, savePendingGeneration, waitForStatus,
} from './generationRecovery.js';

const generationTimeoutMs = 250_000;
const statusTimeoutMs = 15_000;
const historyGuard = 'spaceeeGenerationGuard';

export function useSpaceGeneration() {
  const [generation, setGeneration] = useState({status:'idle'});
  const requestRef = useRef(null);
  const activeRecordRef = useRef(null);
  const restoreCheckedRef = useRef(false);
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
    if (restoreCheckedRef.current) return;
    restoreCheckedRef.current = true;
    const record = pendingInlineGeneration();
    if (!record) return;
    activeRecordRef.current = record;
    // Restore only the lock and ID. A status check is a staff action.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGeneration({...record,status:'error',errorKind:record.failure || 'unknown'});
  }, []);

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

  function applySavedResult(result, record, persistentJobsEnabled) {
    if (result?.serverPersisted !== true || typeof result.imageUrl !== 'string' || !result.imageUrl.trim()) {
      return showFailure(record,'saved_without_result');
    }
    removePendingGeneration(record.generationId,record.ownerId);
    activeRecordRef.current = null;
    setGeneration({...record,status:'success',imageUrl:result.imageUrl,
      requestId:result.requestId || null,spatialPlan:result.spatialPlan || null,
      serverPersisted:true,persistentJobsEnabled,progressStage:'completed'});
    createFrontendTrace(record.generationId).record('frontend_result','frontend_result.state','completed',{
      metadata:{result_state:'ready',version:record.version},
    });
    return true;
  }

  async function generate(snapshot, version, persistence) {
    if (activeRecordRef.current || requestRef.current || !snapshot) return false;
    let record = {generationId:createGenerationId(),spaceId:persistence.spaceId,
      snapshot,version,persistence,mode:'inline',createdAt:Date.now()};
    const controller = new AbortController();
    requestRef.current = controller;
    activeRecordRef.current = record;
    setGeneration({...record,status:'generating',progressStage:'working'});
    const trace = createFrontendTrace(record.generationId);
    trace.record('selection','selection.captured','completed',{metadata:{
      material_count:snapshot.materials.length,refinement:false,version,
    }});
    let requestSpan;
    let submitted = false;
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
        sessionSpan.fail('SESSION_UNAVAILABLE');
        return showFailure(record,'session_unavailable');
      }
      if (controller.signal.aborted) return false;
      // Keep the ID across reload before sending anything billable.
      if (!savePendingGeneration(record)) {
        return showFailure(record,'failed','PENDING_GENERATION_STORAGE_UNAVAILABLE');
      }
      activeRecordRef.current = record;
      requestSpan = trace.span('request','request.fetch');
      submitted = true;
      const response = await fetch('/api/generate-space',{
        method:'POST',
        headers:{'Content-Type':'application/json',[GENERATION_TRACE_HEADER]:record.generationId},
        body:JSON.stringify({snapshot,persistence}),
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(generationTimeoutMs)]),
      });
      const result = await response.json();
      if (controller.signal.aborted) return false;
      const correlated = response.headers.get(GENERATION_TRACE_HEADER) === record.generationId;
      if (correlated && response.ok && response.status !== 202 && result?.serverPersisted === true) {
        requestSpan.complete({metadata:{http_status:response.status,provider_request_id:result.requestId || null}});
        return applySavedResult(result,record,response.headers.get('X-Spaceee-Persistent-Jobs') === 'enabled');
      }
      requestSpan.fail('GENERATION_RESPONSE_FAILED',{metadata:{http_status:response.status}});
      if (correlated && !response.ok) {
        if (result?.needsReview) return showFailure(record,'needs_review');
        if (isConfirmedGenerationFailure(result?.status)) return showFailure(record,result.status,result.errorCode,
          result.errorCode==='MATERIAL_REFERENCE_UNAVAILABLE' && Array.isArray(result.materialIds)
            ? result.materialIds.filter(id=>snapshot.materials.some(material=>material.materialId===id)) : []);
      }
      return showFailure(record,'unknown');
    } catch (error) {
      if (controller.signal.aborted) return false;
      requestSpan?.fail(error.name === 'TimeoutError' ? 'REQUEST_TIMED_OUT' : 'REQUEST_NETWORK_FAILED');
      if (!submitted) return showFailure(record,'failed');
      return showFailure(record,error.name === 'TimeoutError' ? 'request_timeout' : 'unknown');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  async function checkStatus() {
    const record = activeRecordRef.current;
    if (requestRef.current || !record?.ownerId || record.failure) return false;
    const controller = new AbortController();
    requestRef.current = controller;
    setGeneration({...record,status:'generating',progressStage:'checking'});
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(statusTimeoutMs)]);
    try {
      const outcome = await pollExistingGeneration({
        generationId:record.generationId,signal,timeoutMs:statusTimeoutMs,sleep:waitForStatus,
        fetchStatus:(id,signal)=>fetch(`/api/generation-jobs/status?generation_id=${encodeURIComponent(id)}`,{
          signal,cache:'no-store',
        }),
      });
      if (controller.signal.aborted) return false;
      if (outcome.kind === 'completed') return applySavedResult(outcome.body.result,record,true);
      return showFailure(record,outcome.kind,outcome.body?.errorCode);
    } catch {
      return controller.signal.aborted ? false : showFailure(record,signal.aborted ? 'timeout' : 'offline');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  function reset({confirmedFailure = false} = {}) {
    const record = activeRecordRef.current;
    if (requestRef.current || (record && !(confirmedFailure && record.failure))) return false;
    if (record?.ownerId) removePendingGeneration(record.generationId,record.ownerId);
    activeRecordRef.current = null;
    if (window.history.state?.[historyGuard]) window.history.back();
    setGeneration({status:'idle'});
    return true;
  }

  function restore({snapshot,initialRequest = '',imageUrl,version,userRequest = '',spatialPlan = null}) {
    if (activeRecordRef.current || requestRef.current || !snapshot || !imageUrl) return false;
    setGeneration({status:'success',snapshot,initialRequest,imageUrl,version,userRequest,spatialPlan,persisted:true,progressStage:'completed'});
    return true;
  }

  return {generation,generate,checkStatus,restore,reset,isLocked};
}
