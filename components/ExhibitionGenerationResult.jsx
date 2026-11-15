'use client';

/* eslint-disable @next/next/no-img-element */
import {useEffect,useState} from 'react';
import {ArrowRight, Download, QrCode, X} from 'lucide-react';
import {QRCodeSVG} from 'qrcode.react';
import {useTranslations} from 'next-intl';
import {isConfirmedGenerationFailure, canRecheckStatus} from '@/features/exploration/generationRecovery';
import {createMaterialSlots} from '@/features/materials/materialViewModel';
import MaterialPhoto from './MaterialPhoto';
import ImmersiveRoomViewer from './workspace/ImmersiveRoomViewer';
import {sunlightDust} from './GenerationAnimationPreview';
import styles from './GenerationAnimationPreview.module.css';

export default function ExhibitionGenerationResult({generation,selectedSpace,headingClassName,onRetry,onResetFailure,onExplore}) {
  const t = useTranslations('home');
  const [exploring,setExploring] = useState(false);
  const [downloadError,setDownloadError] = useState('');
  const [reveal,setReveal] = useState('waiting');
  const [qrUrl,setQrUrl] = useState('');
  const [qrOpen,setQrOpen] = useState(false);
  const [qrLoading,setQrLoading] = useState(false);
  const [imageRetry,setImageRetry] = useState(0);
  const materials = createMaterialSlots(generation.snapshot?.materials || []);
  const image = generation.imageUrl;
  const success = generation.status === 'success' && image;
  const errorLabels = {needs_review:'needsReview',timeout:'pollingTimeout',request_timeout:'generationRequestTimeout',offline:'pollingOffline',unavailable:'statusUnavailable',unauthorized:'statusUnauthorized',not_found:'statusNotFound',invalid:'statusUnavailable',unknown:'statusUnknown',polling_paused:'pollingStopped',saved_without_result:'statusUnavailable',save_failed:'progressSaveFailed',session_unavailable:'sessionUnavailable'};
  const errorMessage = t(errorLabels[generation.errorKind] || (generation.errorCode === 'QUOTA_LIMIT_REACHED' ? 'quotaFailed' : 'progressFailed'));

  useEffect(() => {
    if (!success) return;
    let cancelled=false, timer;
    const photo=new Image();
    photo.src=image;
    photo.decode().then(()=>{
      if (cancelled) return;
      setReveal('revealing');
      timer=window.setTimeout(()=>{if(!cancelled)setReveal('complete');},window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2000);
    }).catch(()=>{if(!cancelled)setReveal('unavailable');});
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[success,image,imageRetry]);

  async function openQr() {
    if (qrLoading || generation.serverPersisted!==true || !generation.generationId) return;
    setQrOpen(true); setQrUrl(''); setQrLoading(true); setDownloadError('');
    try {
      const response=await fetch('/api/spaces/mobile-download',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({generationId:generation.generationId})});
      const data=await response.json();
      if (!response.ok || !data.url) throw new Error('unavailable');
      setQrUrl(data.url);
    } catch {setDownloadError(t('downloadFailed'));}
    finally {setQrLoading(false);}
  }

  async function downloadImage() {
    setDownloadError('');
    try {
      const response = image.startsWith('blob:') || image.startsWith('/api/spaces/image?') ? await fetch(image) : await fetch('/api/download-space', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({imageUrl:image})});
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

  if (!success || reveal!=='complete') return <section className={styles.preview} aria-label="空間の生成状況">
    {selectedSpace?.displayImage && <img className={styles.base} src={selectedSpace.displayImage} alt=""/>}
    <div className={styles.ambient}/>
    {(generation.status==='generating' || success) && <><div className={styles.sunlight} data-phase={reveal} aria-hidden="true"/><div className={styles.dust} data-tea-room={selectedSpace?.displayImage?.endsWith('/tea-room.png')} data-fading={reveal==='revealing'} aria-hidden="true">{sunlightDust.map(({near,style},index)=><span key={index} data-near={near} style={style}/>)}</div></>}
    {success && reveal==='revealing' && <img className={styles.result} src={image} alt=""/>}
    <div className={styles.status} role="status">
      {generation.status === 'generating' || (success && reveal!=='unavailable') ? <p className={headingClassName}>空間をつくっています...</p> : success ? <><p>保存された画像を読み込めませんでした。</p><button type="button" onClick={()=>{setReveal('waiting');setImageRetry(value=>value+1);}}>画像の読み込みを再試行</button></> : <>
        <p>{errorMessage}</p>
        {generation.errorCode && <span>{generation.errorCode}</span>}
        {canRecheckStatus(generation.errorKind) && <button type="button" onClick={onRetry}>{t('checkStatus')}</button>}
        {isConfirmedGenerationFailure(generation.errorKind) && <button type="button" onClick={onResetFailure}>{t('resetFailedGeneration')}</button>}
      </>}
    </div>
  </section>;

  return <section className={styles.resultPage} aria-label="生成された空間">
    {exploring ? <><ImmersiveRoomViewer baseImage={image} spaceId={generation.spaceId || 'result'} spaceName={selectedSpace?.name || ''}/><button type="button" className={styles.exitExplore} onClick={() => setExploring(false)}>結果に戻る <X size={16}/></button></> : <>
      <header className={styles.resultHeader}><span className={headingClassName}>Spaceee</span><div className={styles.resultActions}><button type="button" className={styles.download} aria-label="画像をダウンロード" onClick={downloadImage}><Download size={20}/></button>{generation.serverPersisted===true && <button type="button" className={styles.download} aria-label="Download on phone" onClick={openQr}><QrCode size={20}/></button>}</div></header>
      <main className={styles.resultMain}>
        <img className={styles.resultPhoto} src={image} alt="生成された空間"/>
        {downloadError && <p role="alert">{downloadError}</p>}
        <div className={styles.resultDock}>
          <div className={styles.resultMaterials} aria-label="選択した素材">{materials.map(({position,material}) => <div key={position} className={styles.materialWell}><span>{position}</span>{material && <div className={styles.materialFrame} data-jute={material.id === 'jute'}><MaterialPhoto material={material} className={styles.materialPhoto}/></div>}</div>)}</div>
          <div className={styles.resultSpace}><span>選択した空間</span><strong className={headingClassName}>{selectedSpace?.name}</strong></div>
          <button type="button" className={styles.exploreButton} onClick={() => setExploring(true)}>空間を探索する <ArrowRight size={16}/></button>
        </div>
        {onExplore && <button type="button" className={styles.backButton} onClick={onExplore}>最初に戻る</button>}
      </main>
      {qrOpen && <div className={styles.qrOverlay} onClick={()=>setQrOpen(false)}><div className={styles.qrDialog} role="dialog" aria-modal="true" aria-label="Download on phone" onClick={event=>event.stopPropagation()}><button type="button" className={styles.qrClose} aria-label="Close QR code" onClick={()=>setQrOpen(false)}><X size={18}/></button><h2 className={headingClassName}>Take your space with you</h2>{qrLoading ? <p>Preparing your link…</p> : qrUrl ? <><QRCodeSVG value={qrUrl} size={192} marginSize={4}/><p>Scan to download. This link expires in 5 minutes.</p></> : <><p role="alert">{downloadError}</p><button type="button" onClick={openQr}>Try again</button></>}</div></div>}
    </>}
  </section>;
}
