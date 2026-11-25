import assert from 'node:assert/strict';
import {createMarkerDetector, dictionary} from '../public/recognition/aruco-v1/marker-codec.js';

assert.ok(global.gc, 'Run with node --expose-gc scripts/benchmark-aruco.mjs');
const frames = 300;
const ids = [0, 7, 14];

function cameraFixture(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const value = 178 + ((x * 31 + y * 17) % 39);
      data.set([value, value - 6, value - 14, 255], offset);
    }
  }
  ids.forEach((id, index) => {
    const x = Math.round(width * (index + 1) / 4);
    const y = Math.round(height * (index === 1 ? 0.25 : 0.73));
    const cell = 6;
    const bits = dictionary.bitsFor(id);
    for (let py = -cell; py < cell * (dictionary.markSize + 1); py++) {
      for (let px = -cell; px < cell * (dictionary.markSize + 1); px++) {
        const col = Math.floor(px / cell);
        const row = Math.floor(py / cell);
        const quiet = col < 0 || row < 0 || col >= dictionary.markSize || row >= dictionary.markSize;
        const border = col === 0 || row === 0 || col === dictionary.markSize - 1 || row === dictionary.markSize - 1;
        const value = quiet || (!border && bits[(row - 1) * dictionary.gridSize + col - 1]) ? 255 : 0;
        const offset = ((y + py) * width + x + px) * 4;
        data.fill(value, offset, offset + 3);
      }
    }
  });
  return {width, height, data};
}

for (const [width, height] of [[1280, 720], [1920, 1080]]) {
  const detector = createMarkerDetector();
  const image = cameraFixture(width, height);
  for (let i = 0; i < 30; i++) detector.detect(image);
  global.gc();
  const before = process.memoryUsage();
  const cpuBefore = process.cpuUsage();
  const durations = [];
  for (let i = 0; i < frames; i++) {
    const started = performance.now();
    const detected = detector.detect(image);
    durations.push(performance.now() - started);
    assert.deepEqual(detected.map(item => item.id).sort((a, b) => a - b), ids);
    assert.ok(detector.stats.contours <= detector.options.maxContours);
  }
  const cpu = process.cpuUsage(cpuBefore);
  global.gc();
  const after = process.memoryUsage();
  durations.sort((a, b) => a - b);
  const ms = (value) => value.toFixed(1);
  const mb = value => (value / 1024 ** 2).toFixed(2);
  console.log(`${width}x${height}  ${frames} frames / ${frames * ids.length} correct decodes`);
  console.log(`  P50 ${ms(durations[Math.ceil(frames * 0.50) - 1])} ms / P95 ${ms(durations[Math.ceil(frames * 0.95) - 1])} ms / CPU ${ms((cpu.user + cpu.system) / frames / 1e3)} ms/frame`);
  console.log(`  After warmup and explicit GC, heap delta ${mb(after.heapUsed - before.heapUsed)} MiB / ArrayBuffer delta ${mb(after.arrayBuffers - before.arrayBuffers)} MiB / RSS delta ${mb(after.rss - before.rss)} MiB`);
}
