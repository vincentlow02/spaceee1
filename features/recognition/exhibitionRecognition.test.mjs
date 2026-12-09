import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceExhibitionSlot,createExhibitionSlots,exhibitionCrop,INITIAL_EXHIBITION_REGIONS,
  readOccupancy,signatureDifference,
} from './exhibitionRecognition.js';
import {referenceMatchesCamera} from './exhibitionCalibration.js';
import {mergeExhibitionScan,readExhibitionScan,scanMatchesView} from '../exhibition/recognitionState.js';
import {startRegionPredictionLoop} from '../../lib/teachableMachine.js';

const empty={kind:'empty'};
const unknown={kind:'unknown'};
const material=materialId=>({kind:'occupied',materialId});
const observe=(slot,observation,at,fresh=true)=>advanceExhibitionSlot(slot,observation,{at,fresh});
const repeat=(slot,observation,times)=>times.reduce((state,at)=>observe(state,observation,at),slot);

test('only sustained fresh evidence changes an individual physical slot',()=>{
  let [left,top,right]=createExhibitionSlots();
  assert.equal(left.confirmed,null);
  [left,top,right]=[left,top,right].map(slot=>repeat(slot,empty,[0,500,1000,1500]));
  assert.deepEqual([left,top,right].map(slot=>slot.confirmed),[empty,empty,empty]);
  [left,top,right]=[left,top,right].map((slot,index)=>
    repeat(slot,material(['jute','cork','bamboo-slat-01'][index]),[2000,2500,3000]));
  assert.deepEqual([left,top,right].map(slot=>slot.confirmed.materialId),['jute','cork','bamboo-slat-01']);
  top=observe(top,unknown,3500);
  top=observe(top,material('wool-felt-01'),4000);
  top=observe(top,unknown,4500);
  assert.equal(top.confirmed.materialId,'cork');
  top=repeat(top,material('wool-felt-01'),[5000,5500,6000]);
  assert.equal(top.confirmed.materialId,'wool-felt-01');
  top=repeat(top,empty,[6500,7000,7500]);
  assert.equal(top.confirmed.materialId,'wool-felt-01');
  assert.deepEqual(observe(top,empty,8000).confirmed,empty);
  assert.equal(left.confirmed.materialId,'jute');
  assert.equal(right.confirmed.materialId,'bamboo-slat-01');
});

test('duplicates, older observations and long recovery gaps cannot accumulate confirmation',()=>{
  const [left]=createExhibitionSlots();
  const jute=material('jute');
  const pending=observe(left,jute,500);
  assert.equal(observe(pending,jute,1500,false),pending);
  assert.equal(observe(pending,jute,500),pending);
  assert.equal(observe(pending,empty,499),pending);
  const recovered=observe(pending,jute,10000);
  assert.equal(recovered.confirmed,null);
  assert.equal(recovered.pending.since,10000);
  assert.deepEqual(observe(recovered,jute,11000).confirmed,jute);
});

test('empty depends on evidence rather than low confidence, and motion interrupts evidence',()=>{
  const reference=[100,110,120,110,120,130];
  const materialPixels=[38,45,51,210,218,223];
  const materialPrediction={status:'recognized',materialId:'cork'};
  assert.equal(signatureDifference(reference,reference.map(value=>value+7)),0);
  assert.equal(readOccupancy({signature:reference,reference,prediction:materialPrediction}).kind,'empty');
  assert.equal(readOccupancy({signature:materialPixels,reference,prediction:{status:'unknown'}}).kind,'unknown');
  assert.equal(readOccupancy({signature:reference,reference,previousSignature:materialPixels,prediction:{status:'empty'}}).kind,'unknown');
  assert.equal(readOccupancy({signature:materialPixels,reference,previousSignature:materialPixels,prediction:materialPrediction}).materialId,'cork');
  assert.equal(readOccupancy({signature:materialPixels,prediction:{status:'empty'}}).kind,'empty');
  assert.equal(readOccupancy({signature:materialPixels,prediction:{status:'unknown'}}).kind,'unknown');
  const calibration={deviceId:'fixture',aspect:16/9,signatures:[reference,reference,reference]};
  assert.equal(referenceMatchesCamera(calibration,'fixture',1280,720),true);
  assert.equal(referenceMatchesCamera(calibration,'fixture',720,1280),false);
  assert.equal(referenceMatchesCamera(calibration,'other',1280,720),false);
});

test('the three square crops follow left-bottom, top, right-bottom through aspect and mirror',()=>{
  for (const [width,height] of [[1280,720],[720,1280]]) {
    const [left,top,right]=INITIAL_EXHIBITION_REGIONS.map(region=>exhibitionCrop(region,width,height));
    assert.ok(left.x<top.x && top.x<right.x);
    assert.ok(top.y<left.y && left.y===right.y);
    assert.equal(left.width,left.height);
    const mirrored=exhibitionCrop(INITIAL_EXHIBITION_REGIONS[0],width,height,{mirrored:true});
    assert.deepEqual(mirrored,right);
  }
});

test('cloud merges only confirmed positions and ignores older or duplicate scanner sequences',()=>{
  const panScope='22222222-2222-4222-8222-222222222222';
  const state={stage:'materials',spaceType:'studio',panScope,
    materialSlots:[{source:'camera',materialId:'jute'},{source:'library',materialId:'cork'},{source:'camera',materialId:'wool-felt-01'}]};
  const scan=readExhibitionScan({spaceType:'studio',panScope,sequence:10,
    materialIds:[null,'bamboo-slat-01',null],confirmedSlots:[false,true,true]});
  assert.equal(scanMatchesView(state,scan),true);
  const merged=mergeExhibitionScan(state,null,scan);
  assert.deepEqual(merged.materialIds,['jute','bamboo-slat-01',null]);
  assert.equal(mergeExhibitionScan(state,merged,{...scan,sequence:9}),merged);
  assert.equal(mergeExhibitionScan(state,merged,scan),merged);
  assert.equal(scanMatchesView({...state,stage:'generation'},scan),false);
  assert.equal(readExhibitionScan({...scan,confirmedSlots:[false,false,true]}),null);
});

test('the frame loop copies one frame, isolates a failed ROI and cancels pending callbacks',async()=>{
  const previousDocument=globalThis.document;
  const previousMedia=globalThis.HTMLMediaElement;
  const draws=[];
  globalThis.document={createElement:()=>({getContext:()=>({setTransform(){},drawImage(...args){draws.push(args);}})})};
  globalThis.HTMLMediaElement={HAVE_CURRENT_DATA:2};
  let scheduled;
  let cancelled=0;
  const video={readyState:2,videoWidth:1280,videoHeight:720,
    requestVideoFrameCallback(callback){scheduled=callback;return 1;},
    cancelVideoFrameCallback(){cancelled++;scheduled=null;}};
  const sets=[];
  const model={};
  let predictions=0;
  const loop=startRegionPredictionLoop(model,video,INITIAL_EXHIBITION_REGIONS,{
    freshFrames:true,resolveRegion:exhibitionCrop,intervalMs:500,
    predictCrop:async()=>{
      assert.equal(draws.length%3,0);
      if (++predictions===2) throw new Error('slot failed');
      return [{className:'Jute',probability:0.95}];
    },
    onPredictionSet:(set,frame)=>sets.push({set,frame}),
  });
  try {
    await scheduled(1000,{mediaTime:1});
    await scheduled(1600,{mediaTime:1});
    assert.equal(sets.length,1);
    assert.equal(sets[0].set[1].error.message,'slot failed');
    assert.equal(sets[0].set[2].predictions[0].className,'Jute');
    await scheduled(1700,{mediaTime:1.7});
    assert.equal(sets.length,2);
    assert.equal(draws.length,6);
  } finally {
    loop.stop();
    globalThis.document=previousDocument;
    globalThis.HTMLMediaElement=previousMedia;
  }
  assert.equal(cancelled,1);
  assert.equal(scheduled,null);
});
