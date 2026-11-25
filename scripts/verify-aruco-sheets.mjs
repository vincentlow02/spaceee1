import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {sheetDefinitions} from './generate-aruco-sheets.mjs';
import {createMarkerDetector} from '../public/recognition/aruco-v1/marker-codec.js';

const detector = createMarkerDetector();
const dpi = 150;
const pixelsPerMm = dpi / 25.4;
const directory = new URL('../output/pdf/aruco-v1/', import.meta.url);

function pdfPixels(file) {
  const ppm = execFileSync('pdftoppm', ['-r', String(dpi), '-singlefile', file], {maxBuffer: 16 * 1024 * 1024});
  const header = ppm.subarray(0, 40).toString('ascii').match(/^P6\n(\d+) (\d+)\n255\n/);
  assert.ok(header, 'expected binary PPM');
  const [, columns, rows] = header;
  const width = Number(columns);
  const height = Number(rows);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, source = header[0].length; i < data.length; i += 4, source += 3) {
    data[i] = ppm[source];
    data[i + 1] = ppm[source + 1];
    data[i + 2] = ppm[source + 2];
    data[i + 3] = 255;
  }
  return {width, height, data};
}

function verifyCalibrationRule({width, data}) {
  const row = Math.round(265.12 * pixelsPerMm) * width;
  let length = 0;
  for (let x = 0; x < Math.round(70 * pixelsPerMm); x++) {
    if (data[(row + x) * 4] < 140) length++;
  }
  assert.ok(Math.abs(length / pixelsPerMm - 50) < 0.5, '50 mm physical calibration line');
}

let verified = 0;
for (const {filename, labels} of sheetDefinitions) {
  for (const extension of ['pdf', 'svg']) {
    const file = fileURLToPath(new URL(filename + '.' + extension, directory));
    if (extension === 'svg') {
      assert.match(await readFile(file, 'utf8'), /width="210mm" height="297mm" viewBox="0 0 210 297"/);
    }
    const image = extension === 'pdf' ? pdfPixels(file) : await sharp(file, {density: dpi})
      .resize(Math.round(210 * pixelsPerMm), Math.round(297 * pixelsPerMm), {fit: 'fill'})
      .ensureAlpha().raw().toBuffer({resolveWithObject: true}).then(({data, info}) => ({data, ...info}));
    assert.ok(Math.abs(image.width / pixelsPerMm - 210) < 0.4 && Math.abs(image.height / pixelsPerMm - 297) < 0.4);
    verifyCalibrationRule(image);
    const markers = detector.detect(image);
    assert.equal(markers.length, labels.length, file);
    for (const {markerId, size, x, y} of labels) {
      const expectedX = x * pixelsPerMm;
      const expectedY = (y + size / 2) * pixelsPerMm;
      const marker = markers.find(({corners}) =>
        Math.hypot(corners.reduce((sum, point) => sum + point.x, 0) / 4 - expectedX,
          corners.reduce((sum, point) => sum + point.y, 0) / 4 - expectedY) < 3);
      assert.equal(marker?.id, markerId, file + ' at ' + x + ', ' + y);
      const side = Math.hypot(marker.corners[0].x - marker.corners[1].x, marker.corners[0].y - marker.corners[1].y);
      assert.ok(Math.abs(side / pixelsPerMm - size) < 0.6, file + ' wrong black-square size');
      verified++;
    }
    console.log(`${filename}.${extension}  ${labels.length}/${labels.length} IDs and A4 dimensions verified`);
  }
}
console.log(`${verified} total marker decodes with the browser worker's detector`);
