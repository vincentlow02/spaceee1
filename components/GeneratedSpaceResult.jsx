'use client';


/* eslint-disable @next/next/no-img-element */
import { Maximize, Download, RefreshCw, X, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { resolveTemporaryMaterialInformation } from '@/features/materials/temporaryMaterialInformation';
import styles from './GeneratedSpaceResult.module.css';

function ResultIcon({type}) {
  const Component={expand:Maximize,download:Download,regenerate:RefreshCw}[type];
  return <Component size={18} strokeWidth={1.75} aria-hidden="true"/>;
}

export default function GeneratedSpaceResult({generation,headingClassName,onRegenerate,onExplore,onImageError}) {
  const t = useTranslations('preview');
  const headingRef = useRef(null);
  const dialogRef = useRef(null);
  const downloadRef = useRef(null);
  const [downloading,setDownloading] = useState(false);
  const [downloadError,setDownloadError] = useState(null);
  const names = generation.snapshot.materials.map(material => resolveTemporaryMaterialInformation(material.materialId)?.name || material.materialId);
  const title = generation.interpretation?.title?.trim() || t('defaultTitle');
  const description = generation.interpretation?.description?.trim() || t('description',{materials:`${names.slice(0,-1).join(', ')} and ${names.at(-1)}`});
  const imageAlt = generation.motionPreview ? t('motionAlt') : t('imageAlt');

  useEffect(() => {headingRef.current?.focus({preventScroll:true}); return () => downloadRef.current?.abort();}, []);

  async function downloadImage() {
    if (downloadRef.current) return;
    const controller = new AbortController();
    downloadRef.current = controller;
    setDownloading(true);
    setDownloadError(null);
    try {
      // Only the explicitly labeled local motion fixture bypasses the download API.
      const response = generation.motionPreview && generation.imageUrl === '/figma/generation-material-slots.svg'
        ? await fetch(generation.imageUrl,{signal:controller.signal})
        : await fetch('/api/download-space',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({imageUrl:generation.imageUrl}),signal:controller.signal});
      if (!response.ok) throw new Error(t('downloadError'));
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = generation.motionPreview ? 'spacee-motion-test.svg' : blob.type === 'image/jpeg' ? 'spacee-space.jpg' : blob.type === 'image/webp' ? 'spacee-space.webp' : 'spacee-space.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl),1000);
    } catch (error) {
      if (error.name !== 'AbortError') setDownloadError(error.message || t('downloadFailed'));
    } finally {
      if (downloadRef.current === controller) {downloadRef.current = null; setDownloading(false);}
    }
  }

  return <section className={styles.resultLayout} aria-label={t('resultLabel')}>
    <aside className={styles.sidebar}>
      <div className={styles.interpretation}>
        <span className={styles.eyebrow}>{generation.motionPreview || generation.layoutPreview ? t('design') : t('interpretation')}</span>
        <h1 ref={headingRef} tabIndex={-1} className={headingClassName}>{title}</h1>
        <p>{description}</p>
      </div>
      <div className={styles.bottomActions}>
        <button className={styles.generateAgain} onClick={onRegenerate}><ResultIcon type="regenerate" />{t('generateAgain')}</button>
        <button className={styles.explore} onClick={onExplore}>{t('exploreMaterials')} <ArrowRight size={18} aria-hidden="true"/></button>
      </div>
    </aside>
    <div className={styles.imageStage}>
      {!generation.layoutPreview && <img className={styles.spaceImage} src={generation.imageUrl} alt={imageAlt} onError={onImageError} />}
      <div className={styles.imageActions}>
        <button disabled={generation.layoutPreview} onClick={() => dialogRef.current?.showModal()}><ResultIcon type="expand" />{t('fullView')}</button>
        <button onClick={downloadImage} disabled={downloading || generation.layoutPreview}><ResultIcon type="download" />{downloading ? t('downloading') : t('download')}</button>
      </div>
      {generation.motionPreview && <span className={styles.previewLabel}>{t('motionLabel')}</span>}
      {generation.layoutPreview && <span className={styles.previewLabel}>{t('layoutLabel')}</span>}
      {downloadError && <p className={styles.downloadError} role="alert">{downloadError}</p>}
    </div>
    {!generation.layoutPreview && <dialog ref={dialogRef} className={styles.imageDialog} aria-label={t('resultFullView')}><button className={styles.closeDialog} onClick={() => dialogRef.current?.close()} autoFocus>{t('close')} <X size={18} aria-hidden="true"/></button><img src={generation.imageUrl} alt={imageAlt} /><p>{names.join(' · ')}</p></dialog>}
    <span className={styles.srOnly} role="status">{generation.layoutPreview ? t('layoutReady') : t('resultReady')}</span>
  </section>;
}
