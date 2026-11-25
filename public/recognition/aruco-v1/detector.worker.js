import {createMarkerDetector} from './marker-codec.js';

const detector = createMarkerDetector();
self.onmessage = ({data: {width, height, pixels}}) => {
  const started = performance.now();
  try {
    const markers = detector.detect({width, height, data: new Uint8ClampedArray(pixels)});
    const incomplete = detector.stats.contours > detector.options.maxContours;
    self.postMessage({markers, incomplete, detectionMs: performance.now() - started});
  } catch {
    self.postMessage({error: 'ArUco could not process the camera frame'});
  }
};
