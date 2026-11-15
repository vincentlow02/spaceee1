'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Download, QrCode, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import MaterialPhoto from './MaterialPhoto';
import ImmersiveRoomViewer from './workspace/ImmersiveRoomViewer';
import styles from './GenerationAnimationPreview.module.css';

export const sunlightDust = Array.from({length: 38}, (_, index) => {
  const near = index % 4 === 0;
  const across = ((index + 1) * .618034) % 1;
  const spread = ((index + 1) * .414214) % 1;

  return {
    near,
    style: {
      left: `${42 + across * 52}%`,
      top: `${57 - across * 19 + (spread - .5) * (near ? 40 : 25)}%`,
      '--size': `${near ? 2.8 + spread * 1.2 : 1.5 + spread * 1.2}px`,
      '--duration': `${(near ? 9 : 15) + (index * 7 % 11)}s`,
      '--delay': `${-(index * 7 % 23)}s`,
      '--drift-x': `${(index % 3 === 0 ? 1 : -1) * (near ? 26 : 14)}px`,
      '--drift-y': `${(index % 5 === 0 ? 1 : -1) * (near ? 29 : 17)}px`,
    },
  };
});

// A local visual rehearsal only. It never creates or updates a generation task.
export default function GenerationAnimationPreview({image,selectedSpace,materials,headingClassName,onClose}) {
  const [phase,setPhase] = useState('imagining');
  const [exploring,setExploring] = useState(false);
  const [showQr,setShowQr] = useState(false);
  const [downloadUrl,setDownloadUrl] = useState('');
  const sampleImage = '/images/spaceefurniture/静谧日式茶室与光影.png';
  useEffect(() => {
    let cancelled = false;
    let revealTimer;
    const timer = window.setTimeout(async () => {
      const preview = new Image();
      preview.src = sampleImage;
      try {
        await preview.decode();
        if (cancelled) return;
        setPhase('revealing');
        revealTimer = window.setTimeout(() => { if (!cancelled) setPhase('complete'); }, 2000);
      } catch {
        if (!cancelled) setPhase('unavailable');
      }
    }, 8000);
    return () => { cancelled = true; window.clearTimeout(timer); window.clearTimeout(revealTimer); };
  },[sampleImage]);

  useEffect(() => {
    if (!showQr) return;
    const url = new URL('/api/preview-download', window.location.href);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return;
    const controller = new AbortController();
    fetch('/api/preview-download?address=1', {signal: controller.signal})
      .then(response => response.json())
      .then(({address}) => { if (address) { url.hostname = address; setDownloadUrl(url.href); } })
      .catch(() => {});
    return () => controller.abort();
  },[showQr]);

  function openQr() {
    const url = new URL('/api/preview-download', window.location.href);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) setDownloadUrl(url.href);
    setShowQr(true);
  }

  if (phase === 'complete') return <section className={styles.resultPage} role="dialog" aria-modal="true" aria-label="Generation result preview">
    {exploring ? <>
      <ImmersiveRoomViewer baseImage={sampleImage} spaceId="preview-result" spaceName="Tea Room" />
      <button type="button" className={styles.exitExplore} onClick={() => setExploring(false)}>Back to result <X size={16}/></button>
    </> : <>
      <header className={styles.resultHeader}>
        <span className={headingClassName}>Spaceee <small className={styles.previewLabel}>Preview</small></span>
        <div className={styles.resultActions}>
          <a href={sampleImage} download="spaceee-preview.png" className={styles.download} aria-label="Download preview image"><Download size={20}/></a>
          <button type="button" className={styles.download} aria-label="Download on phone" onClick={openQr}><QrCode size={20}/></button>
        </div>
      </header>
      <main className={styles.resultMain}>
        <img className={styles.resultPhoto} src={sampleImage} alt="Tea room preview" />
        <div className={styles.resultDock}>
          <div className={styles.resultMaterials} aria-label="Selected materials">
            {materials.map(({position,material}) => <div key={position} className={styles.materialWell}><span>{position}</span>{material && <div className={styles.materialFrame} data-jute={material.id === 'jute'}><MaterialPhoto material={material} className={styles.materialPhoto}/></div>}</div>)}
          </div>
          <div className={styles.resultSpace}><span>Selected space</span><strong className={headingClassName}>{selectedSpace.name}</strong></div>
          <button type="button" className={styles.exploreButton} onClick={() => setExploring(true)}>Explore Space <ArrowRight size={16}/></button>
        </div>
        <button type="button" className={styles.backButton} onClick={onClose}>Back to materials</button>
      </main>
      {showQr && <div className={styles.qrOverlay} onClick={() => setShowQr(false)}><div className={styles.qrDialog} role="dialog" aria-modal="true" aria-label="Download on phone" onClick={event => event.stopPropagation()}>
        <button type="button" className={styles.qrClose} aria-label="Close QR code" onClick={() => setShowQr(false)}><X size={18}/></button>
        <h2 className={headingClassName}>Take your space with you</h2>
        {downloadUrl ? <><QRCodeSVG value={downloadUrl} size={192} marginSize={4}/><p>Scan to download your image.</p></> : <p>Connect this computer and your phone to the same network to enable the QR code.</p>}
      </div></div>}
    </>}
  </section>;

  return <section className={styles.preview} role="dialog" aria-modal="true" aria-label="Generation animation preview">
    <img className={styles.base} src={image} alt="" />
    <div className={styles.ambient} />
    {phase !== 'complete' && <div className={styles.sunlight} data-phase={phase} aria-hidden="true" />}
    {(phase === 'imagining' || phase === 'revealing') && (
      <div className={styles.dust} data-tea-room={image.endsWith('/tea-room.png')} data-fading={phase === 'revealing'} aria-hidden="true">
        {sunlightDust.map(({near, style}, index) => <span key={index} data-near={near} style={style} />)}
      </div>
    )}
    {(phase === 'revealing' || phase === 'complete') && <img className={styles.result} src={sampleImage} alt="Sample space used for animation preview" />}
    <div className={styles.status} aria-live="polite">
      {phase === 'imagining' && <p className={headingClassName}>Imagining your space...</p>}
      {phase === 'unavailable' && <><p>Preview image unavailable.</p><button type="button" onClick={onClose}>Back to materials</button></>}
    </div>
    <span className={styles.label}>Preview</span>
  </section>;
}
