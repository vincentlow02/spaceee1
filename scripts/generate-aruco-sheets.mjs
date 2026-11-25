import {mkdir, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ARUCO_MATERIALS} from '../features/recognition/arucoMaterials.js';
import {dictionary} from '../public/recognition/aruco-v1/marker-codec.js';

const directory = new URL('../output/pdf/aruco-v1/', import.meta.url);
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const label = (x, y, content, {size = 3.1, align = 'start', bold = false} = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${align}" font-weight="${bold ? 'bold' : 'normal'}">${escape(content)}</text>`;
const rectangle = (x, y, width, height, fill) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;

function marker(markerId, centerX, top, size) {
  const x = centerX - size / 2;
  const cellSize = size / dictionary.markSize;
  const quiet = cellSize;
  const bits = dictionary.bitsFor(markerId);
  const shapes = [
    rectangle(x - quiet, top - quiet, size + 2 * quiet, size + 2 * quiet, '#ffffff'),
    rectangle(x, top, size, size, '#000000'),
  ];
  for (let row = 0; row < dictionary.gridSize; row++) {
    for (let col = 0; col < dictionary.gridSize; col++) {
      if (bits[row * dictionary.gridSize + col]) {
        shapes.push(rectangle(x + (col + 1) * cellSize, top + (row + 1) * cellSize, cellSize, cellSize, '#ffffff'));
      }
    }
  }
  return shapes;
}

function svgSheet(title, subtitle, artwork) {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297" font-family="Arial, Helvetica, sans-serif">',
    rectangle(0, 0, 210, 297, '#ffffff'),
    label(16, 16, 'SPACEEE / ARUCO V1', {size: 3.4, bold: true}),
    label(16, 26, title, {size: 7, bold: true}),
    label(16, 33, subtitle),
    ...artwork,
    rectangle(16, 265, 50, 0.3, '#000000'),
    rectangle(16, 263, 0.3, 4.3, '#000000'),
    rectangle(65.7, 263, 0.3, 4.3, '#000000'),
    label(71, 266.2, '50 mm calibration rule (measure between outer edges)'),
    label(16, 276, 'Print on A4 at Actual Size / 100%. Disable Fit to Page.'),
    label(16, 282, 'Measure the rule before cutting. Keep the white margin around every black square.'),
    '</svg>\n',
  ].join('\n');
}

const testSizes = [10, 15, 20, 25, 30];
const materialSizes = [10, 15, 20, 30];
const testId = ARUCO_MATERIALS[0].markerId;
export const sheetDefinitions = [
  {filename: 'size-test-a4', title: 'Marker size test',
    subtitle: dictionary.name + ' / ID ' + testId + ' / Show only one copy to the camera at a time.',
    labels: testSizes.map((size, index) => ({
      markerId: testId, size, x: [47, 105, 163, 76, 134][index], y: index < 3 ? 68 : 137,
      name: size + ' mm', textY: index < 3 ? 107 : 176,
    })),
  },
  ...materialSizes.map(size => ({
    filename: 'materials-' + size + 'mm-a4',
    title: 'Material markers / ' + size + ' mm', subtitle: dictionary.name + ' / 15 materials / Size refers to the outer black square.',
    labels: ARUCO_MATERIALS.map(({markerId, name}, index) => ({
      markerId, size, x: 46 + index % 3 * 59, y: 43 + Math.floor(index / 3) * 43 + (30 - size) / 2,
      name: 'ID ' + markerId + ' / ' + name, textY: 81 + Math.floor(index / 3) * 43,
    })),
  })),
];

async function generate() {
  await mkdir(directory, {recursive: true});
  const sourceFiles = [];
  for (const {filename, title, subtitle, labels} of sheetDefinitions) {
    const file = new URL(filename + '.svg', directory);
    await writeFile(file, svgSheet(title, subtitle, labels.flatMap(({markerId, size, x, y, name, textY}) => [
      ...marker(markerId, x, y, size),
      label(x, textY, name, {size: 2.9, align: 'middle'}),
    ])));
    sourceFiles.push(fileURLToPath(file));
  }
  await writeFile(new URL('material-marker-ids.md', directory), [
    '# Spaceee ArUco V1 material markers', '',
    'Dictionary DICT_4X4_50 with one black border module.', '',
    '| Marker ID | Material | Registry ID |', '| ---: | --- | --- |',
    ...ARUCO_MATERIALS.map(({markerId, materialId, name}) => `| ${markerId} | ${name} | \`${materialId}\` |`),
    '',
  ].join('\n'));
  execFileSync(process.env.SPACEEE_PDF_PYTHON || 'python',
    [fileURLToPath(new URL('./render-aruco-sheets.py', import.meta.url)), ...sourceFiles], {stdio: 'inherit'});
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await generate();
