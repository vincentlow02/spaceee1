'use client';
import { X } from 'lucide-react';

/* Temporary Qwen URLs are displayed directly and downloaded through the server proxy. */
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import * as Dialog from '@radix-ui/react-dialog';
import { resolveTemporaryMaterialInformation } from '@/features/materials/temporaryMaterialInformation';
import { getMaterialPresentation } from '@/features/materials/materialPresentation';
import { createFrontendTrace, isGenerationId } from '@/features/exploration/generationTrace';
import { canRecheckStatus, isConfirmedGenerationFailure } from '@/features/exploration/generationRecovery';
import RefinementExperience from './RefinementExperience';

export default function LiveRefinementResult({generation,headingClassName,onRetry,onRetrySave,onStopChecking,onResetFailure,onExplore,onResultImageSettled}) {
  const t = useTranslations('home');
  const initialMaterials = useMemo(() => generation.snapshot.materials.map(({materialId}) => {
    const material = resolveTemporaryMaterialInformation(materialId);
    return {id:materialId,name:material?.name || materialId,image:getMaterialPresentation(materialId).imageSrc};
  }),[generation.snapshot]);
  const [notice,setNotice] = useState('');
  const [fullView,setFullView] = useState(false);
  const downloadRef = useRef(null);
  const imageEventsRef = useRef(new Set());
  const imageSpansRef = useRef(new Map());
  const startImageLoad = useCallback((attempt) => {
    if (generation.status !== 'success' || !isGenerationId(generation.generationId)) return;
    const key = `${generation.generationId}:${attempt}`;
    if (imageEventsRef.current.has(key)) return;
    if (!imageSpansRef.current.has(key)) imageSpansRef.current.set(key,createFrontendTrace(generation.generationId).span('frontend_result','frontend_result.image_load'));
  },[generation.generationId,generation.status]);
  const traceImageEvent = useCallback((status,attempt) => {
    if (generation.status !== 'success' || !isGenerationId(generation.generationId)) return;
    const key = `${generation.generationId}:${attempt}`;
    if (imageEventsRef.current.has(key)) return;
    startImageLoad(attempt);
    imageEventsRef.current.add(key);
    const span = imageSpansRef.current.get(key);
    if (status === 'failed') span?.fail('RESULT_IMAGE_LOAD_FAILED');
    else span?.complete();
    imageSpansRef.current.delete(key);
  },[generation.generationId,generation.status,startImageLoad]);
  const onImageLoaded = useCallback(attempt => traceImageEvent('completed',attempt),[traceImageEvent]);
  const onImageError = useCallback(attempt => traceImageEvent('failed',attempt),[traceImageEvent]);
  const names = initialMaterials.map(material => material.name);
  const materialList = names.length > 1 ? `${names.slice(0,-1).join(', ')} and ${names.at(-1)}` : names[0];
  const initialRequest = generation.initialRequest || t('defaultRequest',{materials:materialList});
  const result = {
    imageUrl:generation.imageUrl || '',
    alt:t('generatedAlt',{materials:materialList}),
    description:t('generatedDescriptionAlt',{materials:materialList}),
    generatedLabel:t('generatedNow'),
    timeLabel:t('justNow'),
  };

  useEffect(() => () => downloadRef.current?.abort(),[]);

  async function downloadImage() {
    if (downloadRef.current) return;
    const controller = new AbortController();
    downloadRef.current = controller;
    setNotice(t('downloadPreparing'));
    try {
      const response = generation.imageUrl.startsWith('blob:') || generation.imageUrl.startsWith('/api/spaces/image?')
        ? await fetch(generation.imageUrl,{signal:controller.signal})
        : await fetch('/api/download-space',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({imageUrl:generation.imageUrl}),signal:controller.signal});
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || t('downloadError'));
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = blob.type === 'image/jpeg' ? 'spacee-space.jpg' : blob.type === 'image/webp' ? 'spacee-space.webp' : 'spacee-space.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl),1000);
      setNotice(t('downloadReady'));
    } catch (error) {
      if (error.name !== 'AbortError') setNotice(error.message || t('downloadFailed'));
    } finally {
      if (downloadRef.current === controller) downloadRef.current = null;
    }
  }

  const progressLabels={
    queued:'progressQueued',planning:'progressWorking',working:'progressWorking',generating:'progressGenerating',
    saving:'progressSaving',completed:'progressCompleted',save_failed:'progressSaveFailed',
    checking:'progressChecking',offline:'progressOffline',
  };
  const errorLabels={
    needs_review:'needsReview',failed:generation.errorCode==='QUOTA_LIMIT_REACHED'?'quotaFailed':'progressFailed',
    timeout:'pollingTimeout',request_timeout:'generationRequestTimeout',offline:'pollingOffline',unavailable:'statusUnavailable',
    unauthorized:'statusUnauthorized',not_found:'statusNotFound',invalid:'statusUnavailable',unknown:'statusUnknown',
    polling_paused:'pollingStopped',saved_without_result:'statusUnavailable',
    save_failed:'progressSaveFailed',
    session_unavailable:'sessionUnavailable',
  };
  const baseStatusNotice=generation.status==='error'
    ? t(errorLabels[generation.errorKind] || 'progressFailed')
    : t(progressLabels[generation.progressStage] || (generation.status==='generating'?'progressGenerating':'progressCompleted'));
  const diagnosticCode=generation.status==='error' && generation.errorKind==='failed' &&
    /^[A-Z][A-Z0-9_]{0,63}$/.test(generation.errorCode || '') &&
    generation.errorCode!=='QUOTA_LIMIT_REACHED' ? generation.errorCode : null;
  const statusNotice=diagnosticCode?`${baseStatusNotice} (${diagnosticCode})`:baseStatusNotice;
  const referenceNotice=generation.errorCode==='MATERIAL_REFERENCE_UNAVAILABLE'
    ? t('materialReferenceUnavailable',{materials:(generation.unavailableMaterialIds || [])
      .map(id=>resolveTemporaryMaterialInformation(id)?.name || id).join(', ')}) : null;
  const confirmedFailure = isConfirmedGenerationFailure(generation.errorKind);
  const staffActions = onResetFailure && generation.status === 'error' && <details className="mt-2 text-xs">
    <summary className="cursor-pointer">{t('generationStaff')}</summary>
    <p className="mt-2 break-all">{t('generationReference',{id:generation.generationId})}</p>
    {confirmedFailure
      ? <button type="button" onClick={onResetFailure}>{t('resetFailedGeneration')}</button>
      : <button type="button" onClick={onRetry}>{t('checkStatus')}</button>}
  </details>;
  const mayCheckStatus=generation.status==='error' && canRecheckStatus(generation.errorKind);
  const footerNotice=[
    generation.recoveryUnavailable?t('recoveryUnavailable'):null,
    notice || statusNotice,
  ].filter(Boolean).join(' ');

  return <>
    <RefinementExperience materials={initialMaterials} initialRequest={initialRequest} spatialPlan={generation.spatialPlan} result={result} generationStatus={generation.status} generationError={generation.status==='error'?(referenceNotice || statusNotice):null} progressStage={generation.progressStage} progressLabel={statusNotice} staffActions={staffActions} canCheckStatus={!onResetFailure && mayCheckStatus} canRetrySave={!onResetFailure && generation.errorKind==='save_failed'} onRetry={onRetry} onRetrySave={onRetrySave} onStopChecking={onStopChecking} onDownload={downloadImage} onFullView={() => setFullView(true)} onExplore={onExplore} exploreLabel={onResetFailure && generation.serverPersisted ? t('finishExperience') : undefined} onImageLoadStart={startImageLoad} onImageLoaded={onImageLoaded} onImageError={onImageError} onResultImageSettled={onResultImageSettled} headingClassName={headingClassName} notice={footerNotice}/>
    {result.imageUrl && <Dialog.Root open={fullView} onOpenChange={setFullView}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-40 bg-black/75"/><Dialog.Content className="fixed inset-4 z-50 flex flex-col items-center justify-center rounded-xl bg-white p-4 outline-none"><Dialog.Title className="sr-only">{t('fullViewTitle')}</Dialog.Title><Dialog.Description className="sr-only">{t('fullViewDescription')}</Dialog.Description><img src={result.imageUrl} alt={result.alt} className="max-h-[85vh] max-w-full rounded-lg object-contain"/><Dialog.Close className="absolute top-3 right-4 rounded-full bg-white px-3 py-1 text-xl" aria-label={t('closeFullView')}><X size={18}/></Dialog.Close></Dialog.Content></Dialog.Portal></Dialog.Root>}
  </>;
}
