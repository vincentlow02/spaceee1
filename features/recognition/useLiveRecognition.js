'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {createLiveRecognitionState} from './positionRecognition';
import {loadExhibitionCalibration} from './exhibitionCalibration';
import {useExhibitionRecognition} from './useExhibitionRecognition';

function emptyState() {
  return createLiveRecognitionState([1, 2, 3].map(position => ({
    position, priority: position, materialId: null, confidence: 0, status: 'unknown',
  })));
}

export function useLiveRecognition(enabled = false) {
  const [calibration, setCalibration] = useState(() => loadExhibitionCalibration(true));
  const [liveState, setLiveState] = useState(emptyState);
  const videoRef = useRef(null);
  const previousCombination = useRef(null);
  const onConfirmed = useCallback(slots => {
    const combination = JSON.stringify(slots.map(({confirmed}) => confirmed.materialId ?? null));
    if (combination === previousCombination.current) return;
    previousCombination.current = combination;
    setLiveState(createLiveRecognitionState(slots.map(({position, confirmed}) => ({
      position, priority: position, materialId: confirmed.materialId ?? null,
      status: confirmed.kind === 'occupied' ? 'recognized' : 'unknown', confidence: 1,
    }))));
  }, []);
  const scanner = useExhibitionRecognition({calibration, enabled, onConfirmed});
  const {onVideoReady: startScanner, reset} = scanner;

  useEffect(() => {
    if (!enabled) return;
    const update = () => setCalibration(loadExhibitionCalibration(true));
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [enabled]);

  const onVideoReady = useCallback(video => {
    videoRef.current = video;
    startScanner(video);
  }, [startScanner]);

  const resetRecognition = useCallback(() => {
    videoRef.current = null;
    previousCombination.current = null;
    setLiveState(emptyState());
    reset();
  }, [reset]);

  return {
    liveState, videoRef, onVideoReady, resetRecognition, calibration,
    cameraRun: scanner.cameraRun, cameraOpen: scanner.cameraOpen,
    onCameraError: scanner.onCameraError,
    status: scanner.health === 'Live' ? 'running' : scanner.camera ? 'loading' : 'waiting',
    error: scanner.health === 'Empty reference required'
      ? 'Calibrate empty slots at /recognition-test/aruco before using the camera.'
      : scanner.cameraStatus === 'error' ? scanner.health : '',
  };
}
