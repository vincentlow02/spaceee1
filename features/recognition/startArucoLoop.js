import {ARUCO_TIMING} from './arucoRecognition.js';
import {exhibitionCrop, readSlotSignature} from './exhibitionRecognition.js';

export function startArucoLoop(video, calibration, {onFrame, onFreeze, onError, cropPreviews}) {
  function canvasContext(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d', {willReadFrequently: true});
  }

  const frameContext = canvasContext(1, 1);
  const cropContext = canvasContext(64, 64);
  const sampleContext = canvasContext(48, 27);
  const frameCallbacks = typeof video.requestVideoFrameCallback === 'function';
  const worker = new Worker('/recognition/aruco-v1/detector.worker.js', {type: 'module'});
  let lastFrame, lastMediaTime, lastPresented, previousSample, identicalSince, scheduled, timer, pending;
  let active = true;
  let dropped = 0;
  let lastProcessed = null;
  let fps = 0;

  function stop() {
    active = false;
    if (frameCallbacks) video.cancelVideoFrameCallback(scheduled);
    else cancelAnimationFrame(scheduled);
    clearTimeout(timer);
    worker.terminate();
    pending = null;
  }

  function fail(message) {
    if (!active) return;
    stop();
    onError(message);
  }

  worker.onerror = () => fail('ArUco worker failed to load or stopped');
  worker.onmessageerror = () => fail('ArUco worker returned an invalid message');
  worker.onmessage = ({data}) => {
    if (!active || !pending) return;
    clearTimeout(timer);
    const frame = pending;
    pending = null;
    if (data.error) return fail(data.error);
    if (video.videoWidth !== frame.width || video.videoHeight !== frame.height) return;
    const now = performance.now();
    const currentFps = lastProcessed === null ? 0 : 1000 / Math.max(1, now - lastProcessed);
    fps = fps === 0 ? currentFps : 0.8 * fps + 0.2 * currentFps;
    lastProcessed = now;
    const markers = data.markers.map(marker => ({
      ...marker,
      corners: marker.corners.map(({x, y}) => ({x: x * frame.scaleX, y: y * frame.scaleY})),
    }));
    onFrame({...frame, markers, dropped, fps, incomplete: data.incomplete,
      detectionMs: data.detectionMs, inferenceMs: now - frame.at});
  };

  function schedule() {
    if (active) scheduled = frameCallbacks ? video.requestVideoFrameCallback(capture) : requestAnimationFrame(capture);
  }

  function capture(now, metadata) {
    if (!active) return;
    schedule();
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    const mediaTime = metadata?.mediaTime ?? video.currentTime;
    if (mediaTime === lastMediaTime) return;
    lastMediaTime = mediaTime;
    if (lastPresented !== undefined && metadata) dropped += Math.max(0, metadata.presentedFrames - lastPresented - 1);
    lastPresented = metadata?.presentedFrames;
    if (pending || (lastFrame !== undefined && now - lastFrame < ARUCO_TIMING.intervalMs)) {
      dropped++;
      return;
    }
    lastFrame = now;

    try {
      const width = video.videoWidth;
      const height = video.videoHeight;
      const scale = Math.min(1, 1920 / Math.max(width, height), 1080 / Math.min(width, height));
      const scanWidth = Math.round(width * scale);
      const scanHeight = Math.round(height * scale);
      const canvas = frameContext.canvas;
      if (canvas.width !== scanWidth || canvas.height !== scanHeight) {
        canvas.width = scanWidth;
        canvas.height = scanHeight;
        previousSample = undefined;
      }
      frameContext.drawImage(video, 0, 0, scanWidth, scanHeight);
      sampleContext.drawImage(canvas, 0, 0, 48, 27);
      const sample = sampleContext.getImageData(0, 0, 48, 27).data;
      if (previousSample && sample.every((value, index) => value === previousSample[index])) {
        identicalSince ??= now;
        if (now - identicalSince >= ARUCO_TIMING.healthMs) onFreeze();
        dropped++;
        return;
      }
      identicalSince = undefined;
      previousSample = sample;

      const scaleX = width / scanWidth;
      const scaleY = height / scanHeight;
      const signatures = calibration.regions.map((region, index) => {
        const crop = exhibitionCrop(region, width, height, calibration);
        cropContext.drawImage(canvas, crop.x / scaleX, crop.y / scaleY, crop.width / scaleX, crop.height / scaleY, 0, 0, 64, 64);
        cropPreviews?.current[index]?.getContext('2d').drawImage(cropContext.canvas, 0, 0, 96, 96);
        return readSlotSignature(cropContext.getImageData(0, 0, 64, 64));
      });
      pending = {at: now, fresh: true, width, height, scaleX, scaleY, signatures};
      const {data} = frameContext.getImageData(0, 0, scanWidth, scanHeight);
      worker.postMessage({width: scanWidth, height: scanHeight, pixels: data.buffer}, [data.buffer]);
      timer = setTimeout(() => fail('ArUco worker stopped returning frames'), 2000);
    } catch {
      fail('ArUco could not read the camera frame');
    }
  }

  schedule();
  return {stop};
}
