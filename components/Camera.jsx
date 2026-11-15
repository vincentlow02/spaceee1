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

export default function Camera({ onVideoReady, onError, onStatusChange, videoClassName = '' }) {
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

    async function initCamera() {
      setStatus('requesting');
      onStatusChangeRef.current?.('requesting');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });

        if (cancelled) {
          // Component unmounted while permission was being requested
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        video.srcObject = stream;

        // Wait for video metadata to load before signalling readiness
        await new Promise((resolve, reject) => {
          video.onloadedmetadata = resolve;
          video.onerror = reject;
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
      // Stop all tracks to release the camera hardware
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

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
