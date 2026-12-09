'use client';

/**
 * Camera.jsx
 *
 * Reusable webcam component.
 *
 * Responsibilities:
 *  - Request user camera permission
 *  - Initialise and display the live video stream
 *  - Expose the underlying <video> element via the onVideoReady callback
 *  - Clean up the MediaStream on unmount
 *
 * Props:
 *  - onVideoReady(videoElement): called once the video is playing.
 *                                Pass this element to startPredictionLoop().
 *  - onError(errorMessage):      called if permission is denied or camera fails.
 *  - onStatusChange(status):      reports idle/requesting/active/error.
 */

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { captureAppFailure } from '@/lib/monitoring/captureAppFailure';

const expectedCameraErrors=new Set([
  'AbortError',
  'NotAllowedError',
  'NotFoundError',
  'OverconstrainedError',
  'SecurityError',
]);

const isCamo = label => /\bcamo\b/i.test(label || '');

async function openCamera(devices, camoOnly, deviceId, videoSettings) {
  if (deviceId) return devices.getUserMedia({video:{...videoSettings,deviceId:{exact:deviceId}},audio:false});
  if (!camoOnly) return devices.getUserMedia({video:{facingMode:'environment',...videoSettings},audio:false});

  const cameras=(await devices.enumerateDevices()).filter(device=>device.kind==='videoinput');
  const camo=cameras.find(device=>isCamo(device.label));
  // Browsers hide device labels until permission is granted. Select Camo as the
  // browser's default before granting permission on the scanner page.
  if (!camo && cameras.some(device=>device.label)) throw new DOMException('Camo Camera is unavailable.', 'NotFoundError');
  const stream=await devices.getUserMedia({
    video:camo ? {...videoSettings,deviceId:{exact:camo.deviceId}} : (videoSettings || true),
    audio:false,
  });
  if (camo || isCamo(stream.getVideoTracks()[0]?.label)) return stream;
  stream.getTracks().forEach(track=>track.stop());
  throw new DOMException('Select Camo Camera in browser settings.', 'NotFoundError');
}

export default function Camera({ onVideoReady, onError, onStatusChange, videoClassName = '', camoOnly = false, deviceId, videoSettings }) {
  const t = useTranslations('camera');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const onVideoReadyRef = useRef(onVideoReady);
  const onErrorRef = useRef(onError);
  const onStatusChangeRef = useRef(onStatusChange);
  const translationsRef = useRef(t);
  const [status, setStatus] = useState('idle'); // 'idle' | 'requesting' | 'active' | 'error'
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    onVideoReadyRef.current = onVideoReady;
    onErrorRef.current = onError;
    onStatusChangeRef.current = onStatusChange;
    translationsRef.current = t;
  }, [onVideoReady, onError, onStatusChange,t]);

  useEffect(() => {
    let cancelled = false;
    const lifecycle=new AbortController();
    const video=videoRef.current;
    const releaseStream=()=>{
      if (!streamRef.current) return;
      streamRef.current.getVideoTracks()[0]?.removeEventListener('ended',onCameraEnded);
      streamRef.current.getTracks().forEach(track=>track.stop());
      streamRef.current=null;
      video.srcObject=null;
    };
    const onCameraEnded=()=>{
      if (cancelled) return;
      const message=translationsRef.current('unavailable');
      setStatus('error');
      setErrorMessage(message);
      onStatusChangeRef.current?.('error');
      onErrorRef.current?.(message);
    };

    async function initCamera() {
      setStatus('requesting');
      onStatusChangeRef.current?.('requesting');

      try {
        const stream = await openCamera(navigator.mediaDevices,camoOnly,deviceId,videoSettings);

        if (cancelled) {
          // Component unmounted while permission was being requested
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoSettings || camoOnly) stream.getVideoTracks()[0]?.addEventListener('ended',onCameraEnded,{once:true});
        // Wait for video metadata to load before signalling readiness
        await new Promise((resolve, reject) => {
          const listeners=new AbortController();
          const timer=setTimeout(()=>finish(new Error('Camera did not deliver video metadata.')),5000);
          const finish=error=>{
            clearTimeout(timer);
            listeners.abort();
            if (error) reject(error);
            else resolve();
          };
          lifecycle.signal.addEventListener('abort',()=>finish(lifecycle.signal.reason),{signal:listeners.signal});
          video.addEventListener('loadedmetadata',()=>finish(),{signal:listeners.signal});
          video.addEventListener('error',()=>finish(new Error('Camera playback failed.')),{signal:listeners.signal});
          video.srcObject=stream;
        });

        await video.play();
        if (cancelled) return;
        setStatus('active');
        onStatusChangeRef.current?.('active');

        if (onVideoReadyRef.current) {
          onVideoReadyRef.current(video);
        }
      } catch (err) {
        if (cancelled) return;
        releaseStream();
        if (!expectedCameraErrors.has(err?.name)) {
          captureAppFailure(err,{area:'camera',operation:'camera_start'});
        }

        const msg =
          err.name === 'NotAllowedError'
            ? translationsRef.current('permissionDenied')
            : translationsRef.current('error',{message:err.message});

        setStatus('error');
        setErrorMessage(msg);
        onStatusChangeRef.current?.('error');
        if (onErrorRef.current) onErrorRef.current(msg);
      }
    }

    initCamera();

    return () => {
      cancelled = true;
      lifecycle.abort();
      releaseStream();
    };
  }, [camoOnly,deviceId,videoSettings]);

  return (
    <div className="camera-wrapper">
      {status === 'requesting' && (
        <p className="camera-status">{t('requesting')}</p>
      )}

      {status === 'error' && (
        <p className="camera-error">{errorMessage}</p>
      )}

      {/* Video element is always in the DOM so the ref is available during setup */}
      <video
        ref={videoRef}
        className={`camera-video ${videoClassName}`.trim()}
        muted
        playsInline
        style={{ display: status === 'active' ? 'block' : 'none' }}
      />
    </div>
  );
}
