import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { messages } from '../../lib/i18n/messages.js';
import { createMaterialSlots } from './materialViewModel.js';
import { emptyMaterialSelection, selectLibraryMaterial, removeLibraryMaterial, resolveMaterialSelection } from './materialSelectionState.js';

// Exercise the real JSX components offline with the existing Node test runner.
// Only JSX compilation, project aliases and CSS module names need adaptation.
const root = new URL('../../', import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/image') return nextResolve('next/image.js', context);
    if (specifier.startsWith('@/') || (specifier.startsWith('.') && context.parentURL)) {
      const url = specifier.startsWith('@/') ? new URL(specifier.slice(2), root) : new URL(specifier, context.parentURL);
      for (const candidate of [url.href, `${url.href}.js`, `${url.href}.jsx`]) {
        if (existsSync(new URL(candidate))) return {url:candidate, shortCircuit:true};
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith(root.href) && url.endsWith('.module.css')) {
      return {format:'module', source:'export default new Proxy({}, {get: (_, key) => key});', shortCircuit:true};
    }
    if (url.startsWith(root.href) && url.endsWith('.jsx')) {
      const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        compilerOptions:{jsx:ts.JsxEmit.ReactJSX, target:ts.ScriptTarget.ESNext, module:ts.ModuleKind.ESNext},
      }).outputText;
      return {format:'module', source, shortCircuit:true};
    }
    return nextLoad(url, context);
  },
});
const {default:CameraRecognitionPanel} = await import('../../components/workspace/CameraRecognitionPanel.jsx');
const {default:MaterialComposer} = await import('../../components/workspace/MaterialComposer.jsx');

const frame = ids => ({positions:ids.map((materialId,index)=>({position:index+1,materialId,status:materialId?'recognized':'unknown',recognitionStatus:materialId?'stable':'waiting'}))});
function renderSlots(overrides, liveState = null, cameraActive = false, error = '') {
  const materials = createMaterialSlots(resolveMaterialSelection(overrides, liveState, cameraActive).map((slot,index)=>({...slot,position:index+1})));
  const render = child => renderToStaticMarkup(React.createElement(NextIntlClientProvider,{locale:'en',messages:messages.en,timeZone:'Asia/Singapore'},child));
  return {
    materials,
    scanner:render(React.createElement(CameraRecognitionPanel, {materials,liveState,cameraStarted:cameraActive,cameraStatus:cameraActive?'active':'idle',recognitionStatus:error?'error':cameraActive?'running':'waiting',error,videoRef:{current:null}})),
    chips:render(React.createElement(MaterialComposer, {materials,canGenerate:false})),
  };
}
function roi(html, position) {
  const match = html.match(new RegExp(`<button\\b[^>]*data-position="${position}"[^>]*>[\\s\\S]*?</button>`));
  assert.ok(match, `ROI ${position} must be present`);
  return match[0];
}

test('manual Jute in slot 02 renders its real photo and Manual label inside the ROI without a camera',()=>{
  const overrides = selectLibraryMaterial(emptyMaterialSelection(),2,'jute');
  const view = renderSlots(overrides);
  const second = roi(view.scanner,2);
  assert.match(second,/data-material-source="library".*data-status="manual"/);
  assert.match(second,/src="\/materials\/generation-reference-library\/jute-user-texture\.png"/);
  assert.match(second,/>Jute<.*>Manual</);
  assert.doesNotMatch(second,/lucide-check/);
  assert.match(second,/left:8%;top:60%;width:30%;height:30%/);
  assert.doesNotMatch(roi(view.scanner,1)+roi(view.scanner,3),/<img/);
  assert.match(view.chips,/Position 2: Jute/);
  assert.match(view.chips,/chipManual[^>]*>Manual</);
  assert.doesNotMatch(view.chips,/lucide-check/);
});

test('camera-only slots retain a video and camera recognition marks without static material photos',()=>{
  const view = renderSlots(emptyMaterialSelection(),frame(['cork','jute','wool-felt-01']),true);
  assert.match(view.scanner,/<video/);
  assert.doesNotMatch(view.scanner,/<img/);
  for (const position of [1,2,3]) {
    assert.match(roi(view.scanner,position),/data-material-source="camera".*data-status="stable"/);
    assert.match(roi(view.scanner,position),/lucide-check/);
    assert.doesNotMatch(roi(view.scanner,position),/>Manual</);
  }
});

test('mixed slots independently display manual texture or live video, including recognition failure',()=>{
  const overrides = selectLibraryMaterial(emptyMaterialSelection(),2,'jute');
  const live = frame(['cork','natural-rubber-01','wool-felt-01']);
  for (const error of ['', 'Camera recognition unavailable']) {
    const view = renderSlots(overrides,live,true,error);
    assert.match(view.scanner,/<video/);
    assert.match(roi(view.scanner,2),/src="\/materials\/generation-reference-library\/jute-user-texture\.png"/);
    assert.doesNotMatch(roi(view.scanner,2),/lucide-check/);
    assert.doesNotMatch(roi(view.scanner,1)+roi(view.scanner,3),/<img/);
    assert.equal(view.materials[1].source,'library');
    assert.match(view.chips,/Position 2: Jute/);
  }
});

test('new predictions cannot overwrite a manual slot; replacing and deleting update ROI and chips together',()=>{
  let overrides = selectLibraryMaterial(emptyMaterialSelection(),2,'jute');
  for (const id of ['cork','natural-rubber-01','bamboo-slat-01']) {
    const view = renderSlots(overrides,frame(['wool-felt-01',id,'oak-knotty-e190']),true);
    assert.equal(view.materials[1].material.id,'jute');
    assert.match(roi(view.scanner,2),/\/materials\/generation-reference-library\/jute-user-texture\.png/);
    assert.match(view.chips,/Position 2: Jute/);
  }
  overrides = selectLibraryMaterial(overrides,2,'cork');
  const live = frame(['wool-felt-01','bamboo-slat-01','oak-knotty-e190']);
  const replaced = renderSlots(overrides,live,true);
  assert.match(roi(replaced.scanner,2),/\/materials\/cork-01.jpg/);
  assert.match(replaced.chips,/Position 2: Cork/);
  overrides = removeLibraryMaterial(overrides,2);
  const resumed = renderSlots(overrides,live,true);
  assert.equal(resumed.materials[1].source,'camera');
  assert.equal(resumed.materials[1].material.id,'bamboo-slat-01');
  assert.doesNotMatch(roi(resumed.scanner,2),/<img/);
  assert.match(roi(resumed.scanner,2),/lucide-check/);
  assert.match(resumed.chips,/Position 2: Bamboo/);
  const disconnected = renderSlots(overrides,null,false);
  assert.equal(disconnected.materials[1].material,null);
  assert.doesNotMatch(disconnected.scanner,/<img/);
  assert.doesNotMatch(disconnected.chips,/Position 2: (Cork|Jute|Bamboo)/);
});
