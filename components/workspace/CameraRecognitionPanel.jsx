'use client';

import { Camera as CameraIcon, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import Camera from '../Camera';
import MaterialPhoto from '../MaterialPhoto';
import { getContainedVideoRect, RECOGNITION_REGION_LIST } from '@/features/recognition/recognitionRegions';
import {exhibitionCrop} from '@/features/recognition/exhibitionRecognition';
import styles from './CameraRecognitionPanel.module.css';

const VIDEO_SETTINGS = {width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}};

export default function CameraRecognitionPanel({cameraStarted,cameraOpen=true,cameraKey,cameraStatus,recognitionStatus,liveState,materials,videoRef,calibration,activePosition,onEnableCamera,onSelectPosition,onVideoReady,onCameraError,onCameraStatusChange,onRestart,error}) {
  const t = useTranslations('camera');
  const previewRef = useRef(null);
  const [videoRect,setVideoRect] = useState(null);
  const cameraActive = cameraStatus === 'active';
  const hasManualMaterial = materials.some(entry => entry.source === 'library' && entry.material);
  useEffect(() => {
    const preview = previewRef.current;
    const video = videoRef.current;
    if (!preview || !video || cameraStatus !== 'active') return;
    const update = () => setVideoRect({...getContainedVideoRect(preview.clientWidth,preview.clientHeight,video.videoWidth,video.videoHeight),
      sourceWidth:video.videoWidth,sourceHeight:video.videoHeight});
    update();
    const observer = new ResizeObserver(update);
    observer.observe(preview);
    return () => observer.disconnect();
  },[cameraStatus,videoRef]);

  return <section className={styles.panel} aria-label={t('recognition')}>
    <div className={styles.preview} ref={previewRef} aria-label={t('liveCamera')} data-node-id="140:114">
      {cameraStarted ? cameraOpen && <Camera key={cameraKey} camoOnly={calibration?.deviceId === ''}
        deviceId={calibration?.deviceId === 'default' ? undefined : calibration?.deviceId}
        videoSettings={VIDEO_SETTINGS} onVideoReady={onVideoReady} onError={onCameraError} onStatusChange={onCameraStatusChange} videoClassName={styles.video} /> : <div className={styles.emptyPreview}>
        <div className={styles.frameCorners} aria-hidden="true"/>
        <div className={styles.cameraPrompt}>
          <button type="button" className={styles.pasteButton} onClick={onEnableCamera}>
            <span className={styles.imageIcon} aria-hidden="true"><CameraIcon size={24} strokeWidth={1.75} aria-hidden="true"/></span>
            <strong>{t('enable')}</strong>
          </button>
          <p>{t('pointMaterials')}</p>
        </div>
      </div>}
      {recognitionStatus === 'loading' && <span className={styles.cameraBadge}>{t('preparing')}</span>}
      {(hasManualMaterial || cameraActive) && (calibration?.regions || RECOGNITION_REGION_LIST).map(sourceRegion => {
        const crop = cameraActive && videoRect && calibration
          ? exhibitionCrop(sourceRegion, videoRect.sourceWidth, videoRect.sourceHeight, calibration)
          : null;
        const region = crop ? {...sourceRegion, x: crop.x / videoRect.sourceWidth, y: crop.y / videoRect.sourceHeight,
          width: crop.width / videoRect.sourceWidth, height: crop.height / videoRect.sourceHeight}
          : sourceRegion.width ? sourceRegion : {...sourceRegion, x: sourceRegion.x - sourceRegion.size / 2,
            y: sourceRegion.y - sourceRegion.size / 2, width: sourceRegion.size, height: sourceRegion.size};
        const slot = materials.find(entry => entry.position === region.position);
        const material = slot?.material;
        const manual = slot?.source === 'library' && Boolean(material);
        const positionState = liveState?.positions?.find(entry => entry.position === region.position);
        const status = manual ? 'manual' : cameraActive && material && !error && recognitionStatus !== 'error'
          ? 'stable'
          : cameraActive && error
            ? 'uncertain'
            : cameraActive ? positionState?.recognitionStatus || (recognitionStatus === 'running' ? 'recognizing' : 'waiting') : 'waiting';
        const name = material?.name;
        // Inactive/manual-only previews use the same normalized ROI positions.
        // Live video continues to use its measured object-fit: contain rectangle.
        const rect = cameraActive ? videoRect : null;
        return <button
          key={region.position}
          type="button"
          className={`${styles.roi} ${activePosition === region.position ? styles.roiActive : ''}`}
          data-position={region.position}
          data-material-source={manual ? 'library' : 'camera'}
          data-status={status}
          style={rect ? {left:rect.left + region.x * rect.width,top:rect.top + region.y * rect.height,width:region.width * rect.width,height:region.height * rect.height} : {left:`${region.x * 100}%`,top:`${region.y * 100}%`,width:`${region.width * 100}%`,height:`${region.height * 100}%`}}
          aria-label={manual ? t('roiManual',{position:region.position,name}) : status === 'stable' ? t('roiStable',{position:region.position,name}) : status === 'uncertain' ? t('roiUncertain',{position:region.position}) : status === 'recognizing' ? t('roiRecognizing',{position:region.position}) : t('roiWaiting',{position:region.position})}
          aria-pressed={activePosition === region.position}
          onClick={() => onSelectPosition(region.position)}
        >
          {manual && <span className={styles.manualVisual}><MaterialPhoto key={material.id} material={material} className={styles.manualImage} placeholderClassName={styles.manualFallback}/></span>}
          <span className={styles.number}>{String(region.position).padStart(2,'0')}</span>
          {manual
            ? <span className={styles.result}><span>{name}</span><small className={styles.manualStatus}>{t('manual')}</small></span>
            : status === 'stable' && name
            ? <span className={styles.result}><span>{name}</span><Check size={15} strokeWidth={2} aria-hidden="true"/></span>
            : status === 'recognizing'
              ? <span className={`${styles.result} ${styles.pending}`}>{t('recognizing')}</span>
              : status === 'uncertain'
                ? <span className={`${styles.result} ${styles.uncertain}`}>{t('confirmMaterial')}</span>
                : null}
        </button>;
      })}
    </div>
    {error && <div className={styles.error} role="alert"><p>{error}</p><button onClick={onRestart}>{t('restart')}</button></div>}
  </section>;
}
