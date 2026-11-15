import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MATERIALS,
  getMaterialById,
  getMaterialPrompt,
  materialIdFromRecognitionLabel,
} from './materials.js';
import { adaptTeachableMachinePredictions } from '../../features/recognition/teachableMachineAdapter.js';

const identities = [
  ['japanese-igusa', 'Japanese Igusa'],
  ['jute', 'Jute'],
  ['cork', 'Cork'],
  ['split-marble-gray', 'Split Marble Gray'],
  ['oak-knotty-e190', 'Oak Knotty E190'],
  ['cement-02-ea6652k', 'Cement 02 / EA6652K'],
  ['sekaido-silver-metallic-01', 'Sekaido Silver Metallic Finish'],
  ['black-transparent-pvc-01', 'Black Transparent PVC'],
  ['acrylic-sheet-01', 'Acrylic Sheet'],
  ['natural-rubber-01', 'Natural Rubber'],
  ['tilepark-prague-rf400', 'Prague Tile'],
  ['daiso-shoji-paper-01', 'Shoji Paper'],
  ['wool-felt-01', 'Wool Felt'],
  ['bamboo-slat-01', 'Bamboo'],
  ['natsusobiku-ametsuchi-01', 'Ametsuchi Linen'],
];

test('registry contains all requested canonical identities', () => {
  assert.deepEqual(Object.keys(MATERIALS), identities.map(([id]) => id));
  for (const [id, name] of identities) {
    const material = getMaterialById(id);
    assert.equal(material.id, id);
    assert.equal(material.name, name);
    for (const field of ['visualProperties', 'texture', 'color', 'lighting',
      'recommendedUsage', 'avoid', 'materialPrompt']) {
      assert.ok(Object.hasOwn(material, field));
    }
    assert.equal(getMaterialPrompt(id), material.materialPrompt);
  }
});

test('every library material has an explicit Spaceee concept category without replacing its technical type', () => {
  const expected = {
    Natural: ['jute', 'cork', 'split-marble-gray', 'oak-knotty-e190', 'natural-rubber-01', 'wool-felt-01', 'bamboo-slat-01'],
    Artificial: ['cement-02-ea6652k', 'sekaido-silver-metallic-01', 'black-transparent-pvc-01', 'acrylic-sheet-01', 'tilepark-prague-rf400'],
    Cultural: ['japanese-igusa', 'daiso-shoji-paper-01', 'natsusobiku-ametsuchi-01'],
  };
  for (const [conceptCategory, ids] of Object.entries(expected)) {
    assert.deepEqual(Object.values(MATERIALS).filter(material => material.conceptCategory === conceptCategory).map(material => material.id), ids);
  }
  assert.equal(Object.values(MATERIALS).filter(material => !material.conceptCategory).length, 0);
  assert.equal(MATERIALS['oak-knotty-e190'].category, 'Wood');
  assert.equal(MATERIALS['daiso-shoji-paper-01'].category, 'Paper');
});

test('lookups trim whitespace but do not silently alias unknown recognition IDs', () => {
  assert.equal(getMaterialById(' jute '), MATERIALS.jute);
  for (const id of [null, undefined, 1, {}, '', 'Jute', 'unknown',
    'coke-can', 'blackcan', 'tissue', '__proto__', 'constructor', 'toString']) {
    assert.equal(getMaterialById(id), null);
    assert.equal(getMaterialPrompt(id), null);
  }
});

test('the current Teachable Machine labels map only to matching registered materials', () => {
  const labels = [
    ['linen', 'natsusobiku-ametsuchi-01'],
    ['shojipaper', 'daiso-shoji-paper-01'],
    ['Natural stone', 'split-marble-gray'],
    ['tilte', null],
    ['cork', 'cork'],
    ['woolfelt', 'wool-felt-01'],
    ['jute', 'jute'],
    ['tatami', 'japanese-igusa'],
  ];

  for (const [label, expectedId] of labels) {
    assert.equal(materialIdFromRecognitionLabel(label), expectedId, label);
  }
});

test('Cork uses the supplied texture and stays in the Natural concept category', () => {
  const cork = getMaterialById('cork');
  assert.equal(cork.name, 'Cork');
  assert.equal(cork.japaneseName, '天然コルク');
  assert.equal(cork.category, 'Cork');
  assert.equal(cork.conceptCategory, 'Natural');
  assert.equal(cork.imageSrc, '/materials/cork-01.jpg');
  assert.equal(cork.dataStatus, 'needs-sample-verification');
  assert.equal(cork.materialPrompt, 'Material: Cork.');
  assert.equal(materialIdFromRecognitionLabel('cork'), 'cork');
});

test('canonical records and nested data cannot be mutated by consumers', () => {
  const material = getMaterialById('jute');
  assert.ok(Object.isFrozen(MATERIALS));
  assert.ok(Object.isFrozen(material));
  assert.ok(Object.isFrozen(material.visualProperties));
  assert.ok(Object.isFrozen(material.recommendedUsage));
  assert.ok(Object.isFrozen(material.avoid));
  assert.throws(() => { material.name = 'Changed'; }, TypeError);
  assert.throws(() => { material.visualProperties.finish = 'Changed'; }, TypeError);
  assert.throws(() => { material.recommendedUsage.push('Changed'); }, TypeError);
});

test('unverified sample qualities stay explicit rather than invented', () => {
  for (const material of Object.values(MATERIALS).filter(item => item.dataStatus === 'needs-sample-verification')) {
    assert.equal(material.dataStatus, 'needs-sample-verification');
    assert.ok(Object.values(material.visualProperties).every(value => value === null));
    assert.equal(material.texture, null);
    assert.equal(material.color, null);
    assert.equal(material.lighting, null);
    assert.deepEqual(material.recommendedUsage, []);
    assert.deepEqual(material.avoid, []);
    assert.equal(material.materialPrompt, `Material: ${material.name}.`);
  }
});

test('independent Sekaido and black transparent PVC materials expose unresolved identity boundaries', () => {
  const silver = getMaterialById('sekaido-silver-metallic-01');
  assert.equal(silver.name, 'Sekaido Silver Metallic Finish');
  assert.match(silver.materialType, /unverified/i);
  assert.match(silver.materialPrompt, /neutral silver-gray/i);
  assert.equal(silver.imageSrc, '/materials/sekaido-silver-metallic-01.png');
  assert.equal(getMaterialById('black-transparent-pvc-01').name, 'Black Transparent PVC');
  assert.match(getMaterialById('black-transparent-pvc-01').materialPrompt, /transparent PVC/i);
  assert.equal(getMaterialById('black-transparent-pvc-01').imageSrc, '/materials/black-transparent-pvc-01.png');
  assert.equal(getMaterialById('black-transparent-pvc-01').referenceImageSrc, null);
});

test('Split Marble Gray updates its existing identity with the supplied Natural Stone reference and prompts', () => {
  const stone = getMaterialById('split-marble-gray');
  assert.equal(stone.name, 'Split Marble Gray');
  assert.equal(stone.japaneseName, 'スプリットマーブル75 グレー');
  assert.equal(stone.category, 'Stone');
  assert.equal(stone.materialType, 'Natural Stone');
  assert.deepEqual(stone.supplier, {name:'タイルマート / ユーロトラスト株式会社'});
  assert.equal(stone.sourceName, 'タイルマート');
  assert.equal(stone.sourceUrl, 'https://item.rakuten.co.jp/eurotrust/ns-split75100-gray-f75/');
  assert.equal(stone.productCode, 'Split Marble 75・100');
  assert.equal(stone.imageSrc, '/materials/split-marble-gray.png');
  assert.equal(stone.referenceImageSrc, '/materials/split-marble-gray.png');
  assert.deepEqual(stone.properties, {
    material:'Natural Stone',
    texture:'Dense irregular mineral speckles with subtle reference-dependent roughness',
    color:'Medium gray with dark gray and off-white particles, following the supplied reference image',
    form:'Hard, opaque natural mineral surface',
  });
  assert.deepEqual(stone.visualProperties, {
    surface:'Fine-grained mineral texture', pattern:'Random organic granular variation',
    finish:'Natural / low sheen; low-to-moderate reflectivity; non-metallic', opacity:'Opaque',
  });
  assert.equal(stone.physicalSize, null);
  assert.equal(stone.thickness, null);
  assert.match(stone.libraryImagePrompt, /gray natural stone material surface/);
  assert.match(stone.libraryImagePrompt, /densely distributed fine mineral grains/);
  assert.match(stone.libraryImagePrompt, /No exaggerated marble veins/);
  assert.match(stone.materialPrompt, /fine irregular mineral grains, gray-and-white speckles/);
  assert.match(stone.materialPrompt, /floors, walls, counters/);
  assert.equal(Object.keys(MATERIALS).filter(id => id === 'split-marble-gray').length, 1);
});

test('Natural Rubber maps the supplied qualitative facts and both fixed prompts without invented measurements', () => {
  const rubber = getMaterialById('natural-rubber-01');
  assert.equal(rubber.name, 'Natural Rubber');
  assert.equal(rubber.japaneseName, '天然ゴムシート');
  assert.equal(rubber.category, 'Rubber');
  assert.deepEqual(rubber.supplier, {name:'ゴムシート.com / エーフロンティア'});
  assert.equal(rubber.sourceUrl, 'https://gom-sheet.com/sample/');
  assert.equal(rubber.imageSrc, '/materials/natural-rubber-01.jpg');
  assert.equal(rubber.referenceImageSrc, '/materials/natural-rubber-01.jpg');
  assert.equal(rubber.materialType, 'Natural Rubber');
  assert.deepEqual(rubber.properties, {
    material:'Natural Rubber', texture:'Subtle rubber grain',
    color:'Follow reference photo', form:'Flexible, highly elastic elastomer sheet',
  });
  assert.deepEqual(rubber.visualProperties, {
    surface:'Matte / Fine-grain', pattern:'Subtle rubber grain',
    finish:'Matte / low-sheen; low reflectivity; non-metallic; relatively high roughness',
    opacity:'Opaque',
  });
  assert.equal(rubber.physicalSize, null);
  assert.equal(rubber.thickness, null);
  assert.match(rubber.libraryImagePrompt, /no transparency, no metallic reflections, no plastic gloss/);
  assert.match(rubber.materialPrompt, /Dense, flexible natural-rubber sheet/);
  assert.match(rubber.materialPrompt, /floor insets, protective cladding/);
});

test('Acrylic Sheet keeps the supplied four finishes as one exact 2x2 PMMA material', () => {
  const acrylic = getMaterialById('acrylic-sheet-01');
  assert.equal(acrylic.name, 'Acrylic Sheet');
  assert.equal(acrylic.japaneseName, 'アクリル板');
  assert.equal(acrylic.category, 'Plastic');
  assert.deepEqual(acrylic.supplier, {name:'Unknown'});
  assert.equal(acrylic.sourceUrl, null);
  assert.equal(acrylic.productCode, null);
  assert.equal(acrylic.physicalSize, null);
  assert.equal(acrylic.thickness, null);
  assert.equal(acrylic.materialType, 'Acrylic / PMMA');
  assert.equal(acrylic.imageSrc, '/materials/acrylic-sheet-01.png');
  assert.equal(acrylic.referenceImageSrc, '/materials/acrylic-sheet-01.png');
  assert.deepEqual(acrylic.properties, {
    material:'Acrylic (PMMA), polymer family',
    texture:'Mixed frosted, matte, translucent-looking, and reflective acrylic finishes',
    color:'Follow the supplied reference image',
    form:'Acrylic sheet with translucent, frosted, matte, and reflective finish variations',
  });
  assert.deepEqual(acrylic.visualProperties, {
    surface:'Mixed finishes', pattern:'2×2 surface variation',
    finish:'Frosted / Matte / Translucent-looking / Reflective; reflectivity varies by finish; non-metallic base material',
    opacity:'Varies by region; exact optical properties unverified',
  });
  assert.match(acrylic.libraryImagePrompt, /four distinct surface finishes arranged in an exact 2x2 grid/);
  assert.match(acrylic.libraryImagePrompt, /frosted off-white acrylic surface/);
  assert.match(acrylic.libraryImagePrompt, /raised square-pyramid facets/);
  assert.match(acrylic.materialPrompt, /Acrylic \(PMMA\) sheet/);
  assert.match(acrylic.materialPrompt, /do not treat the sample layout itself as a room design/);
  assert.equal(getMaterialById('multi-texture-sample-01'), null);
});

test('Prague Tile keeps its independent user-provided identity and supported appearance facts', () => {
  const tile = getMaterialById('tilepark-prague-rf400');
  assert.equal(tile.name, 'Prague Tile');
  assert.equal(tile.japaneseName, 'プラハ');
  assert.equal(tile.dataStatus, 'user-provided-reference');
  assert.equal(tile.category, 'Tile');
  assert.equal(tile.conceptCategory, 'Artificial');
  assert.deepEqual(tile.supplier, {name:'TILE PARK'});
  assert.equal(tile.sourceName, 'TILE PARK');
  assert.equal(tile.sourceUrl, null);
  assert.equal(tile.productCode, 'RF-400');
  assert.equal(tile.physicalSize, null);
  assert.equal(tile.thickness, null);
  assert.equal(tile.materialType, 'Glazed Ceramic Tile');
  assert.equal(tile.imageSrc, '/materials/tilepark-prague-rf400.png');
  assert.equal(tile.referenceImageSrc, '/materials/tilepark-prague-rf400.png');
  assert.deepEqual(tile.properties, {
    material:'Glazed ceramic tile',
    texture:'Smooth glazed surface with subtle natural variations',
    color:'Deep teal-blue / blue-green, following the supplied photograph',
    form:'Ceramic tile surface; dimensions and tile format unverified',
  });
  assert.deepEqual(tile.visualProperties, {
    surface:'Smooth glazed ceramic surface',
    pattern:'Subtle irregular tonal variation',
    finish:'Glossy and reflective; non-metallic',
    opacity:'Opaque',
  });
  assert.match(tile.materialPrompt, /^Deep teal-blue glazed ceramic tile with a glossy reflective finish and subtle natural tonal variations\./);
  assert.deepEqual(tile.possibleApplications, [
    'interior accent wall',
    'decorative wall finish',
    'kitchen backsplash',
    'architectural feature surface',
  ]);
  assert.equal(getMaterialById('suiren-sq-su1010-20'), null);
});

test('Ametsuchi Linen keeps its user-provided textile identity, image, and supported appearance facts', () => {
  const linen = getMaterialById('natsusobiku-ametsuchi-01');
  assert.equal(linen.name, 'Ametsuchi Linen');
  assert.equal(linen.japaneseName, 'アメツチ 01 生成');
  assert.equal(linen.dataStatus, 'user-provided-reference');
  assert.equal(linen.category, 'Fabric');
  assert.equal(linen.conceptCategory, 'Cultural');
  assert.deepEqual(linen.supplier, {name:'natsusobiku'});
  assert.equal(linen.sourceName, 'natsusobiku');
  assert.equal(linen.sourceUrl, 'https://www.natsusobiku.jp/shopping/item/fab/fab0601');
  assert.equal(linen.productCode, null);
  assert.equal(linen.physicalSize, null);
  assert.equal(linen.thickness, null);
  assert.equal(linen.materialType, '100% Linen');
  assert.equal(linen.imageSrc, '/materials/natsusobiku-ametsuchi-01.jpg');
  assert.equal(linen.referenceImageSrc, '/materials/natsusobiku-ametsuchi-01.jpg');
  assert.deepEqual(linen.properties, {
    material:'100% linen, made in Japan',
    texture:'Dense plain weave with visible linen fibers, subtle irregularities, and natural slubs',
    color:'Natural beige / warm greige',
    form:'Heavyweight woven fabric with natural folds and soft drape',
  });
  assert.deepEqual(linen.visualProperties, {
    surface:'Visible linen fibers with subtle natural slubs',
    pattern:'Dense plain weave with subtle irregularities',
    finish:'Matte, soft, and tactile',
    opacity:null,
  });
  assert.match(linen.materialPrompt, /^Natural heavyweight linen fabric in a soft undyed beige-greige color\./);
  assert.deepEqual(linen.possibleApplications, [
    'curtains and window treatments',
    'soft furnishing accents',
    'cushions',
    'decorative fabric panels',
    'textile accessories',
  ]);
  assert.equal(getMaterialById('jute').name, 'Jute');
  assert.equal(getMaterialById('wool-felt-01').name, 'Wool Felt');
});

test('Shoji Paper maps the supplied qualitative fiber and translucency facts without invented specifications', () => {
  const paper = getMaterialById('daiso-shoji-paper-01');
  assert.equal(paper.name, 'Shoji Paper');
  assert.equal(paper.japaneseName, '障子紙');
  assert.equal(paper.category, 'Paper');
  assert.deepEqual(paper.supplier, {name:'DAISO'});
  assert.equal(paper.sourceName, 'DAISO');
  assert.equal(paper.sourceUrl, null);
  assert.equal(paper.productCode, null);
  assert.equal(paper.physicalSize, null);
  assert.equal(paper.thickness, null);
  assert.equal(paper.materialType, 'Japanese Shoji Paper');
  assert.equal(paper.imageSrc, '/materials/daiso-shoji-paper-01.png');
  assert.equal(paper.referenceImageSrc, '/materials/daiso-shoji-paper-01.png');
  assert.deepEqual(paper.properties, {
    material:'Translucent Japanese Shoji Paper',
    texture:'Fine irregular paper fibers',
    color:'Soft warm-white surface, following the supplied reference photo',
    form:'Thin fibrous paper sheet with soft diffused light transmission',
  });
  assert.deepEqual(paper.visualProperties, {
    surface:'Matte', pattern:'Fine irregular interwoven paper fibers',
    finish:'Very low reflectivity; non-metallic',
    opacity:'Translucent; neither transparent nor opaque',
  });
  assert.match(paper.libraryImagePrompt, /authentic translucent Japanese shoji paper/);
  assert.match(paper.libraryImagePrompt, /not cotton fabric, wool felt, plastic film/);
  assert.match(paper.materialPrompt, /gentle light transmission that diffuses illumination/);
  assert.match(paper.materialPrompt, /translucent screens or light-filtering interior panels/);
});

test('Wool Felt maps the supplied non-woven qualitative properties without invented product specifications', () => {
  const felt = getMaterialById('wool-felt-01');
  assert.equal(felt.name, 'Wool Felt');
  assert.equal(felt.japaneseName, '羊毛フェルト');
  assert.equal(felt.category, 'Textile');
  assert.deepEqual(felt.supplier, {name:'Unknown'});
  assert.equal(felt.sourceUrl, null);
  assert.equal(felt.productCode, null);
  assert.equal(felt.physicalSize, null);
  assert.equal(felt.thickness, null);
  assert.equal(felt.materialType, 'Wool Felt');
  assert.equal(felt.imageSrc, '/materials/wool-felt-01.png');
  assert.equal(felt.referenceImageSrc, '/materials/wool-felt-01.png');
  assert.deepEqual(felt.properties, {
    material:'Wool Felt',
    texture:'Dense non-woven fibrous texture with fine fuzzy felt fibers',
    color:'Follow the supplied reference photo; off-white / soft warm white',
    form:'Soft compressed fibrous sheet with high softness and medium-to-high flexibility',
  });
  assert.deepEqual(felt.visualProperties, {
    surface:'Matte / soft fibrous',
    pattern:'No geometric pattern; subtle organic fiber variation only',
    finish:'Matte; very low reflectivity; non-metallic',
    opacity:'Opaque',
  });
  assert.match(felt.libraryImagePrompt, /dense non-woven fibrous textile surface/);
  assert.match(felt.libraryImagePrompt, /not woven fabric, paper, foam, fleece, cotton batting, or plastic sheet/);
  assert.match(felt.materialPrompt, /Soft warm-white wool felt/);
  assert.match(felt.materialPrompt, /upholstery, acoustic wall treatment/);
});

test('Bamboo maps the supplied vertical slat properties without invented product specifications', () => {
  const bamboo = getMaterialById('bamboo-slat-01');
  assert.equal(bamboo.name, 'Bamboo');
  assert.equal(bamboo.japaneseName, '竹材');
  assert.equal(bamboo.category, 'Natural');
  assert.deepEqual(bamboo.supplier, {name:'Unknown'});
  assert.equal(bamboo.sourceUrl, null);
  assert.equal(bamboo.productCode, null);
  assert.equal(bamboo.physicalSize, null);
  assert.equal(bamboo.thickness, null);
  assert.equal(bamboo.materialType, 'Bamboo');
  assert.equal(bamboo.imageSrc, '/materials/bamboo-slat-01.png');
  assert.equal(bamboo.referenceImageSrc, '/materials/bamboo-slat-01.png');
  assert.deepEqual(bamboo.properties, {
    material:'Bamboo slat surface',
    texture:'Narrow bamboo slats with subtle natural grain and node variation',
    color:'Follow the supplied reference photo; light beige to pale yellow bamboo tone',
    form:'Narrow bamboo strips or rods assembled vertically side by side',
  });
  assert.deepEqual(bamboo.visualProperties, {
    surface:'Smooth natural bamboo',
    pattern:'Vertical linear repetition with slight tonal and node variation',
    finish:'Matte / low sheen; low reflectivity; non-metallic',
    opacity:'Opaque',
  });
  assert.match(bamboo.libraryImagePrompt, /Bamboo slat material, composed of narrow vertical bamboo strips/);
  assert.match(bamboo.libraryImagePrompt, /not flat bamboo flooring, oak planks, rattan weave, wicker/);
  assert.match(bamboo.materialPrompt, /Light beige-to-pale-yellow natural bamboo/);
  assert.match(bamboo.materialPrompt, /screens, cabinetry, furniture/);
});

test('Oak Knotty E190 has official presentation metadata and complete text-only generation profiles', () => {
  const oak = getMaterialById('oak-knotty-e190');
  assert.equal(oak.japaneseName, 'オークノッティE190');
  assert.equal(oak.category, 'Wood');
  assert.equal(oak.imageSrc, '/materials/oak-knotty-e190.jpg');
  assert.deepEqual(oak.supplier, {name: 'Tokyo Koei', logoSrc: '/suppliers/tokyo-koei.svg'});
  assert.equal(oak.sourceUrl, 'https://www.tokyokoei.com/itemlist/oakne190/');
  assert.equal(oak.materialType, 'Natural Oak Wood');
  assert.equal(oak.texture, 'Natural oak grain with visible knots');
  assert.match(oak.libraryImagePrompt, /warm light honey-oak color/);
  assert.match(oak.libraryImagePrompt, /long flowing linear wood grain/);
  assert.match(oak.materialPrompt, /Natural knotty oak with a warm light honey tone/);
  assert.match(oak.materialPrompt, /floors, furniture, cabinetry/);
  assert.ok(Object.isFrozen(oak.supplier));
  for (const id of identities.map(([id]) => id).filter(id => !['japanese-igusa', 'jute', 'cork', 'split-marble-gray', 'oak-knotty-e190', 'cement-02-ea6652k', 'koeido-eb-02', 'koeido-al-03', 'acrylic-sheet-01', 'natural-rubber-01', 'tilepark-prague-rf400', 'daiso-shoji-paper-01', 'wool-felt-01', 'bamboo-slat-01', 'natsusobiku-ametsuchi-01', 'sekaido-silver-metallic-01', 'black-transparent-pvc-01'].includes(id))) {
    const other = getMaterialById(id);
    assert.equal(other.imageSrc, null);
    assert.equal(other.supplier, null);
    assert.equal(other.sourceUrl, null);
  }
});

test('Japanese Igusa uses the Kouhin presentation and complete text-only generation profiles', () => {
  const igusa = getMaterialById('japanese-igusa');
  assert.equal(igusa.japaneseName, '国産い草');
  assert.equal(igusa.category, 'Natural Fiber');
  assert.equal(igusa.imageSrc, '/materials/japanese-igusa-texture.jpg');
  assert.equal(igusa.imageScale, 1);
  assert.deepEqual(igusa.supplier, {name: 'Kouhin', logoSrc: '/suppliers/kouhin-original.png'});
  assert.equal(igusa.sourceUrl, 'https://www.kouhin.com/c/sample/sample10');
  assert.equal(igusa.materialType, 'Japanese Igusa Rush');
  assert.equal(igusa.texture, 'Tightly woven fine igusa rush fibers');
  assert.match(igusa.libraryImagePrompt, /densely and tightly woven from fine natural rush fibers/);
  assert.match(igusa.libraryImagePrompt, /muted pale green-gray color/);
  assert.match(igusa.materialPrompt, /Natural Japanese igusa rush with a muted pale green-gray tone/);
  assert.match(igusa.materialPrompt, /flooring, wall finishes, furniture/);
  assert.ok(Object.isFrozen(igusa.supplier));
});

test('Jute LMT15107 uses the linked Lilycolor product image and keeps its canonical profile', () => {
  const jute = getMaterialById('jute');
  assert.equal(jute.japaneseName, '黄麻');
  assert.equal(jute.category, 'Fabric');
  assert.equal(jute.imageSrc, '/materials/jute.jpg');
  assert.equal(jute.imageScale, 1.4);
  assert.deepEqual(jute.supplier, {name: 'Lilicolor', logoSrc: '/suppliers/lilycolor-original.png'});
  assert.equal(jute.sourceUrl, 'https://www.wako-dou-store.com/view/item/000000013531');
  assert.equal(jute.materialPrompt, 'Material: Jute.');
  assert.equal(jute.texture, null);
  assert.ok(Object.isFrozen(jute.supplier));
});

test('Cement 02 EA6652K has the official product sample and keeps its canonical profile', () => {
  const cement = getMaterialById('cement-02-ea6652k');
  assert.equal(cement.japaneseName, 'セメント02');
  assert.equal(cement.category, 'Stone');
  assert.equal(cement.imageSrc, '/materials/cement-02-ea6652k.jpg');
  assert.deepEqual(cement.supplier, {name: 'KMEW', logoSrc: '/suppliers/kmew-solido.svg'});
  assert.equal(cement.imageScale, 1);
  assert.equal(cement.sourceUrl, 'https://www.kmew.co.jp/shouhin/solido/typeF_facade/spec/');
  assert.equal(cement.materialPrompt, 'Material: Cement 02 / EA6652K.');
  assert.equal(cement.texture, null);
  assert.ok(Object.isFrozen(cement.supplier));
});

test('exact supplied names normalize to canonical IDs through the unchanged adapter', () => {
  for (const [id, name] of identities) {
    const result = adaptTeachableMachinePredictions([
      { className: name, probability: 0.95 },
    ], { position: 2 });
    assert.equal(result.materialId, id);
    assert.equal(result.position, 2);
    assert.equal(result.priority, 2);
    assert.equal(getMaterialById(result.materialId).name, name);
  }
});
