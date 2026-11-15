'use client';
import { ArrowRight } from 'lucide-react';

/* All domain data and actions are supplied by the parent. No recognition or API calls. */
import { useEffect,useRef,useState } from 'react';
import { motion,useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import CurrentContext from './CurrentContext';
import RefinementIcon from './RefinementIcon';
import styles from './RefinementExperience.module.css';

function SpacePreview({result,status,error,progressLabel,staffActions,canCheckStatus,canRetrySave,onRetry,onRetrySave,onStopChecking,onFullView,onDownload,onImageLoadStart,onImageLoaded,onImageError,onResultImageSettled}) {
  const t = useTranslations('home');
  const [loaded,setLoaded] = useState(false);
  const [failed,setFailed] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const reduced = useReducedMotion();
  const imageRef = useRef(null);
  const settledAttempt = useRef(null);
  const fadeWithPage = Boolean(onResultImageSettled);
  function handleImageError() {
    setFailed(true);
    onImageError?.(attempt);
  }
  useEffect(() => {
    if ((!loaded && !failed) || settledAttempt.current === attempt) return;
    settledAttempt.current = attempt;
    onResultImageSettled?.(loaded);
  },[attempt,failed,loaded,onResultImageSettled]);
  useEffect(() => {if (result.imageUrl) onImageLoadStart?.(attempt);},[result.imageUrl,attempt,onImageLoadStart]);
  useEffect(() => {
    // Cached images may finish before React attaches the load listener.
    if (!imageRef.current?.complete || !imageRef.current.naturalWidth) return;
    const frame = requestAnimationFrame(() => {setLoaded(true); onImageLoaded?.(attempt);});
    return () => cancelAnimationFrame(frame);
  },[attempt,onImageLoaded]);
  return <section className={styles.preview} aria-label={t('resultLabel')}>
    <div className={`${styles.imageStage} ${status === 'generating' ? styles.generatingStage : ''}`}>
      {status === 'generating' && <div className={styles.generatingMessage} role="status"><span className={styles.generatingMark} aria-hidden="true"><i/><i/><i/></span><span>{progressLabel}</span>{onStopChecking && <button type="button" className={styles.secondaryAction} onClick={onStopChecking}>{t('stopChecking')}</button>}</div>}
      {status === 'error' && <div className={styles.errorMessage} role="alert"><p>{error || t('generationFailed')}</p>{canCheckStatus && <button type="button" onClick={onRetry}>{t('checkStatus')}</button>}{canRetrySave && <button type="button" onClick={onRetrySave}>{t('retrySaving')}</button>}{staffActions}</div>}
      {result.imageUrl && !failed && <motion.img key={`${result.imageUrl}-${attempt}`} ref={imageRef} src={result.imageUrl} alt={result.alt} className={styles.image} initial={fadeWithPage ? false : {opacity:0,filter:reduced ? 'blur(0px)' : 'blur(24px)',scale:reduced ? 1 : .98}} animate={fadeWithPage ? undefined : loaded ? {opacity:1,filter:'blur(0px)',scale:1} : {opacity:0}} transition={{duration:reduced ? 0 : 2.8,ease:[.22,1,.36,1]}} onLoad={() => {setLoaded(true); onImageLoaded?.(attempt);}} onError={handleImageError}/>}
      {failed && <div className={styles.errorMessage} role="alert"><p>{t('imageFailed')}</p><button type="button" onClick={() => {setFailed(false); setLoaded(false); setAttempt(current => current + 1);}}>{t('reloadImage')}</button></div>}
    </div>
    <footer className={styles.imageFooter}><div><h2 className="text-sm font-semibold">{t('yourSpace')}</h2><p className="mt-0.5 text-xs text-[#8990aa]">{progressLabel || result.generatedLabel}</p></div><div className="flex gap-2"><button className={styles.action} disabled={!result.imageUrl} onClick={() => onFullView(result)}><RefinementIcon type="expand"/>{t('fullView')}</button><button className={styles.action} disabled={!result.imageUrl} onClick={() => onDownload(result)}><RefinementIcon type="download"/>{t('download')}</button></div></footer>
  </section>;
}

export default function RefinementExperience({materials,initialRequest,spatialPlan,result,generationStatus = 'success',generationError,progressStage,progressLabel,staffActions,canCheckStatus,canRetrySave,onRetry,onRetrySave,onStopChecking,onDownload,onFullView,onExplore,exploreLabel,onImageLoadStart,onImageLoaded,onImageError,onResultImageSettled,headingClassName,notice}) {
  const t = useTranslations('home');
  const generating = generationStatus === 'generating' || progressStage==='saving';
  return <section className={styles.page} aria-label={t('resultLabel')}>
    <header className={styles.header}><h1 className={headingClassName}>{t('yourSpaceTitle')}</h1><p>{t('generatedDescription')}</p>{generating && <div className={styles.topGenerating} aria-hidden="true"><span/><span/><span/> {progressLabel}</div>}</header>
    <div className={styles.layout}>
      <SpacePreview key={result.imageUrl} result={result} status={generationStatus} error={generationError} progressLabel={progressLabel} staffActions={staffActions} canCheckStatus={canCheckStatus} canRetrySave={canRetrySave} onRetry={onRetry} onRetrySave={onRetrySave} onStopChecking={onStopChecking} onFullView={onFullView} onDownload={onDownload} onImageLoadStart={onImageLoadStart} onImageLoaded={onImageLoaded} onImageError={onImageError} onResultImageSettled={onResultImageSettled}/>
      <section className={styles.conversation} aria-label={t('materialsUsed')}>
        <header className={styles.conversationHeader}><h2 className={headingClassName}>{t('materialsUsed')}</h2><p>{t('selectionDescription')}</p></header>
        <div className={styles.contextArea}><CurrentContext materials={materials} initialRequest={initialRequest} spatialPlan={spatialPlan}/></div>
      </section>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center text-[11px] text-spacee-muted"><p role="status">{notice || t('generatedNotice')}</p>{onExplore && <button type="button" onClick={onExplore} className="underline decoration-black/20 underline-offset-4 hover:text-spacee-ink">{exploreLabel || t('newSpace')} <ArrowRight size={16} className="inline" aria-hidden="true"/></button>}</div>
  </section>;
}
