'use client';

/* eslint-disable @next/next/no-img-element */
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowRight, Compass, Download, X} from 'lucide-react';
import {useTranslations} from 'next-intl';
import {isConfirmedGenerationFailure, canRecheckStatus} from '@/features/exploration/generationRecovery';
import {recordGenerationMilestone} from '@/features/exploration/generationMilestones';
import {LATENCY_AUDIT_HEADER,browserLatencyTrace,downloadLatencyAudit,latencyAuditEnabled,observeLatencyImage} from '@/features/exploration/latencyAudit';
import SelectedMaterialSamples from './SelectedMaterialSamples';
import ExhibitionDownloadQr from './ExhibitionDownloadQr';
import ImmersiveRoomViewer from './workspace/ImmersiveRoomViewer';
import ExhibitionGenerationBackdrop from './exhibition/ExhibitionGenerationBackdrop';
import styles from './GenerationAnimationPreview.module.css';

export default function ExhibitionGenerationResult({generation,selectedSpace,headingClassName,onResetFailure,onRecreate,onLeave,onCheckStatus,onRetrySave,onPanChange,onExploreChange,initialExploring=false,initialPan,recurringHint=false,qrOnly=false}) {
  const t = useTranslations('home');
  const [exploring,setExploring] = useState(initialExploring);
  const [downloadError,setDownloadError] = useState('');
  const [downloadState,setDownloadState] = useState('ready');
  const [imageAsset,setImageAsset] = useState(null);
  const downloadPending=useRef(false);
  const [reveal,setReveal] = useState('waiting');
  const [imageRetry,setImageRetry] = useState(0);
  const [useSavedImage,setUseSavedImage] = useState(false);
  const [expiredPreview,setExpiredPreview]=useState(null);
  const resultImageRef = useRef(null);
  const backdropRef = useRef(null);
  const imageObserved = useRef(null);
  const savedImageObserved = useRef(null);
  const traceId = generation.persisted ? null : generation.generationId;
  const traceStartedAt = generation.traceStartedAt;
  const clickStartedAt = generation.clickStartedAt;
  const savedReceivedAt = generation.savedReceivedAt;
  const image = useSavedImage && generation.savedImageUrl ? generation.savedImageUrl : generation.imageUrl;
  const temporary=generation.status==='preview_ready';
  const previewExpired=temporary && expiredPreview===generation.generationId;
  const localAsset=imageAsset && imageAsset.source===image ? imageAsset : null;
  const finalImage=localAsset?.url || image;
  const success = ['success','saving','save_failed','preview_ready'].includes(generation.status) && Boolean(image);
  const saved = generation.status === 'success' && generation.serverPersisted===true;
  const resultReady=saved || (temporary && Boolean(localAsset));
  const revealed=success && reveal==='complete';
  const loading=generation.status==='generating' || (success && reveal!=='unavailable');
  const uncertain = canRecheckStatus(generation.errorKind);
  const confirmedFailure = isConfirmedGenerationFailure(generation.errorKind);
  const occupied = generation.errorCode === 'EXHIBITION_BUSY';
  const showTryAgain = confirmedFailure && !occupied;
  let errorDescription = 'generationErrorDescription';
  if (occupied) errorDescription = 'generationOccupied';
  else if (uncertain) errorDescription = 'generationOutcomeChecking';
  else if (!confirmedFailure) errorDescription = 'generationStaffReview';
  else if (generation.errorKind === 'save_failed') errorDescription = 'generationSaveError';

  useEffect(()=>{
    if (!temporary || !Number.isFinite(generation.previewExpiresAt)) return;
    const timeout=setTimeout(()=>setExpiredPreview(generation.generationId),Math.max(0,generation.previewExpiresAt-Date.now()));
    return ()=>clearTimeout(timeout);
  },[temporary,generation.generationId,generation.previewExpiresAt]);

  useEffect(() => {
    if (!success) return;
    const controller=new AbortController();
    const audit=browserLatencyTrace(traceId);
    let objectUrl,span;
    async function load() {
      let blob;
      try {
        if (temporary || image.startsWith('/api/spaces/image?')) {
          if (temporary) span=audit?.span('image_download','latency.ipad_preview_transfer');
          const response=await fetch(image,{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30_000)]),
            ...(audit && {headers:{[LATENCY_AUDIT_HEADER]:'1'}})});
          if (!response.ok) throw new Error(response.status===410 ? 'PREVIEW_EXPIRED' : 'PREVIEW_IMAGE_FAILED');
          blob=await response.blob();
          if (controller.signal.aborted) return;
          span?.complete({metadata:{image_bytes:blob.size}});
          objectUrl=URL.createObjectURL(blob);
        }
        span=audit?.span('frontend_result','latency.ipad_decode');
        const photo=new Image();
        photo.src=objectUrl || image;
        await photo.decode();
        if (controller.signal.aborted) return;
        span?.complete();
        if (objectUrl) setImageAsset({blob,url:objectUrl,source:image});
        setReveal('complete');
      } catch(error) {
        if (controller.signal.aborted) return;
        if (temporary && error?.message==='PREVIEW_EXPIRED') setExpiredPreview(generation.generationId);
        span?.fail(error?.name==='TimeoutError' ? 'PREVIEW_IMAGE_TIMEOUT' :
          error?.message==='PREVIEW_EXPIRED' ? 'PREVIEW_EXPIRED' : 'IMAGE_DECODE_FAILED');
        setReveal('unavailable');
      }
    }
    void load();
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[success,image,imageRetry,traceId,temporary,generation.generationId]);

  useEffect(()=>{
    if (resultReady && reveal==='complete') {
      recordGenerationMilestone(traceId,'download_enabled',traceStartedAt);
    }
    if (reveal==='unavailable') {
      recordGenerationMilestone(traceId,'image_unavailable',traceStartedAt,{errorCode:'IMAGE_DECODE_FAILED'});
    }
  },[resultReady,reveal,traceId,traceStartedAt]);

  useEffect(()=>{
    if (!traceId || !revealed || exploring || imageObserved.current===traceId) return;
    return observeLatencyImage(()=>resultImageRef.current,()=>{
      imageObserved.current=traceId;
      recordGenerationMilestone(traceId,'image_visible',traceStartedAt);
      if (Number.isFinite(clickStartedAt)) {
        browserLatencyTrace(traceId)?.record('frontend_result','latency.click_to_first_visible','completed',{
          durationMs:performance.now()-clickStartedAt,
        });
      }
    },()=>backdropRef.current);
  },[revealed,image,traceId,traceStartedAt,clickStartedAt,exploring]);

  useEffect(()=>{
    if (!resultReady || reveal!=='complete' || exploring || savedImageObserved.current===traceId) return;
    const audit=browserLatencyTrace(traceId);
    if (!audit) return;
    return observeLatencyImage(()=>resultImageRef.current,()=>{
      savedImageObserved.current=traceId;
      audit.record('frontend_result','latency.ipad_result_visible','completed',{
        durationMs:Number.isFinite(clickStartedAt) ? performance.now()-clickStartedAt : null,
      });
      if (Number.isFinite(savedReceivedAt)) {
        audit.record('frontend_result','latency.ipad_saved_to_visible','completed',{durationMs:performance.now()-savedReceivedAt});
      }
    },()=>backdropRef.current);
  },[resultReady,reveal,exploring,traceId,clickStartedAt,savedReceivedAt]);

  async function downloadPreview() {
    if (downloadPending.current) return;
    const audit=browserLatencyTrace(traceId);
    const span=audit?.span('image_download','latency.optional_download_ready');
    setDownloadError('');
    setDownloadState('preparing_download');
    downloadPending.current=true;
    try {
      if (!localAsset?.blob || generation.previewExpiresAt<=Date.now()) throw new Error('PREVIEW_EXPIRED');
      const {blob,url}=localAsset;
      const extension=blob.type==='image/jpeg' ? 'jpg' : blob.type==='image/webp' ? 'webp' : 'png';
      const file=new File([blob],`spaceee-space.${extension}`,{type:blob.type});
      span?.complete({metadata:{image_bytes:blob.size}});
      if (navigator.share && navigator.canShare?.({files:[file]})) {
        await navigator.share({files:[file]});
      } else {
        const link=document.createElement('a');
        link.href=url;
        link.download=file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      setDownloadState('download_ready');
    } catch(error) {
      if (error?.name==='AbortError') {
        setDownloadState('ready');
        return;
      }
      audit?.record('image_download','latency.optional_download_failed','failed',{errorCode:'DOWNLOAD_HANDOFF_FAILED'});
      setDownloadState('download_failed');
      setDownloadError(error?.message==='PREVIEW_EXPIRED' ? '画像の有効期限が切れました。' : '画像を渡せませんでした。もう一度お試しください。');
    } finally { downloadPending.current=false; }
  }

  async function downloadImage() {
    if (!saved) return;
    setDownloadError('');
    try {
      const downloadSource=generation.savedImageUrl || image;
      const response = downloadSource.startsWith('blob:') || downloadSource.startsWith('/api/spaces/image?') ? await fetch(downloadSource) : await fetch('/api/download-space', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({imageUrl:downloadSource})});
      if (!response.ok) throw new Error(t('downloadError'));
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = blob.type === 'image/jpeg' ? 'spaceee-space.jpg' : blob.type === 'image/webp' ? 'spaceee-space.webp' : 'spaceee-space.png';
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setDownloadError(t('downloadFailed')); }
  }

  function changeExplore(next) {
    setExploring(next);
    onExploreChange?.(next,generation.generationId);
  }

  if (typeof document==='undefined') return null;
  const backdrop=createPortal(<ExhibitionGenerationBackdrop ref={backdropRef} image={selectedSpace?.displayImage}
    resultImage={finalImage} generating={generation.status==='generating'}
    label="空間の生成状況" headingClassName={headingClassName} ready={revealed} error={!loading}>
      {previewExpired && !revealed ? <><p>プレビューの公開期間が終了しました。</p><button type="button" onClick={onRecreate}>{t('returnHome')}</button></> :
        loading ? null : success ? <><p>画像を読み込めませんでした。</p><button type="button" onClick={()=>{setReveal('waiting');if(generation.savedImageUrl && image!==generation.savedImageUrl)setUseSavedImage(true);else setImageRetry(value=>value+1);}}>画像の読み込みを再試行</button>{generation.status==='save_failed' && <button type="button" onClick={onRetrySave}>{t('progressiveRetrySaving')}</button>}<button type="button" onClick={saved || temporary ? onRecreate : onLeave}>{t('returnHome')}</button></> : (
        <div className={styles.errorCard}>
          <p className={styles.errorTitle}>{t(showTryAgain ? 'generationErrorTitle' : 'generationUnconfirmedTitle')}</p>
          <p className={styles.errorDescription}>{t(errorDescription)}</p>
          {qrOnly && uncertain && onCheckStatus && <button type="button" onClick={onCheckStatus}>もう一度確認する</button>}
          <button type="button" onClick={confirmedFailure ? onResetFailure : onLeave}>
            {t(showTryAgain ? 'tryAgain' : 'returnHome')}
          </button>
        </div>
      )}
  </ExhibitionGenerationBackdrop>,document.body);

  if (revealed && exploring && !previewExpired) return createPortal(
    <section className={styles.explorationPage} aria-label="生成された空間">
      <ImmersiveRoomViewer baseImage={finalImage} spaceId={generation.spaceId || 'result'} spaceName={selectedSpace?.name || ''} recurringHint={recurringHint} onPanChange={onPanChange} initialPan={initialPan}/>
      <button type="button" className={styles.exitExplore} onClick={()=>changeExplore(false)}>結果に戻る <X size={16} aria-hidden="true"/></button>
    </section>,document.body);

  const result=revealed && <section className={styles.resultPage} data-exhibition aria-label="生成された空間">
      <header className={styles.resultHeader}><span className={headingClassName}>Spaceee</span><div className={styles.resultActions}>
        <button type="button" className={styles.exploreAction} disabled={!resultReady || previewExpired} onClick={()=>changeExplore(true)}><Compass size={18} aria-hidden="true"/>
          <span>空間を探索する{onExploreChange && <small>2Dビューを上下左右にドラッグ</small>}</span>
        </button>
        {!qrOnly && <button type="button" className={styles.download} aria-label="画像をダウンロード" onClick={temporary ? downloadPreview : downloadImage} disabled={!resultReady || previewExpired || downloadState==='preparing_download'}><Download size={20} aria-hidden="true"/></button>}
        {!previewExpired && <ExhibitionDownloadQr key={generation.generationId} generationId={generation.generationId}
          temporary={temporary} souvenir={qrOnly} disabled={!resultReady} onResultExpired={()=>setExpiredPreview(generation.generationId)}/>}
      </div></header>
      <main className={styles.resultMain}>
        <img ref={resultImageRef} className={styles.resultPhoto} src={finalImage} alt="生成された空間"/>
        {previewExpired && <p className={styles.savingNotice} role="status">プレビューの公開期間が終了しました。</p>}
        {!saved && !temporary && <p className={styles.savingNotice} role="status">{t(generation.status==='saving' ? 'progressiveSaving' : 'progressiveSavePending')}</p>}
        {generation.status==='save_failed' && <div className={styles.savingActions}><button type="button" onClick={onRetrySave}>{t('progressiveRetrySaving')}</button><button type="button" onClick={onLeave}>{t('returnHome')}</button></div>}
        {downloadError && <p role="alert">{downloadError}</p>}
        {downloadState==='download_ready' && <p role="status">画像を端末に渡しました。</p>}
        <div className={styles.resultDock}>
          <SelectedMaterialSamples entries={generation.snapshot?.materials || []}/>
          <div className={styles.resultSpace}><span>選択した空間</span><strong className={headingClassName}>{selectedSpace?.name}</strong></div>
          <button type="button" className={styles.exploreButton} disabled={!resultReady} onClick={onRecreate}>もう一度つくる <ArrowRight size={16}/></button>
        </div>
        {resultReady && traceId && latencyAuditEnabled() && <button type="button" className={styles.backButton} onClick={()=>downloadLatencyAudit(traceId)}>Export latency trace</button>}
      </main>
    </section>;
  return <>{result}{backdrop}</>;
}
