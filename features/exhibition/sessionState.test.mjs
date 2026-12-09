import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL_EXHIBITION_STATE,exhibitionGenerationStatus,parseExhibitionState,recoveredExhibitionStatus,sameExhibitionState} from './sessionState.js';

test('the display state preserves automatic and manual material positions with gaps',()=>{
  const state={...INITIAL_EXHIBITION_STATE,stage:'materials',spaceType:'studio',materialIds:['jute','cork'],
    materialSlots:[
      {materialId:'jute',source:'camera'},
      {materialId:null,source:'camera'},
      {materialId:'cork',source:'library'},
    ]};
  assert.deepEqual(parseExhibitionState(state),state);
  assert.equal(sameExhibitionState(state,{...state,materialSlots:[state.materialSlots[1],state.materialSlots[0],state.materialSlots[2]]}),false);
  assert.throws(()=>parseExhibitionState({...state,materialIds:['cork','jute']}),/INVALID_MATERIALS/);
});

test('only the approved screen projection is retained',()=>{
  const state=parseExhibitionState({...INITIAL_EXHIBITION_STATE,secret:'do-not-share'});
  assert.deepEqual(state,INITIAL_EXHIBITION_STATE);
});

test('invalid rooms, duplicate materials and incomplete generation are rejected',()=>{
  assert.throws(()=>parseExhibitionState({...INITIAL_EXHIBITION_STATE,stage:'materials',spaceType:'unknown'}));
  assert.throws(()=>parseExhibitionState({...INITIAL_EXHIBITION_STATE,stage:'materials',spaceType:'studio',materialIds:['jute','jute']}));
  assert.throws(()=>parseExhibitionState({...INITIAL_EXHIBITION_STATE,stage:'generation',spaceType:'studio',generationStatus:'generating'}));
});

test('carousel focus and exploration stay scoped to their respective views',()=>{
  const carousel={...INITIAL_EXHIBITION_STATE,featuredSpace:'tea-room'};
  const result={stage:'result',spaceType:'tea-room',materialIds:['jute','cork','wool-felt-01'],
    generationStatus:'preview_ready',generationId:'22222222-2222-4222-8222-222222222222'};
  assert.deepEqual(parseExhibitionState(carousel),carousel);
  assert.equal(sameExhibitionState(carousel,INITIAL_EXHIBITION_STATE),false);
  assert.throws(()=>parseExhibitionState({...carousel,featuredSpace:'invalid'}));
  assert.throws(()=>parseExhibitionState({...result,featuredSpace:'tea-room'}));
  assert.throws(()=>parseExhibitionState({...carousel,exploring:true}));
  assert.equal(sameExhibitionState(result,{...result,exploring:true}),false);
  assert.equal(sameExhibitionState(result,{...result,exploring:false}),true);
});

test('lost response recovery compares state semantically despite JSONB key ordering',()=>{
  const state={stage:'materials',spaceType:'studio',materialIds:['jute','cork'],generationStatus:'idle',generationId:null};
  const reordered={generationId:null,generationStatus:'idle',materialIds:['jute','cork'],spaceType:'studio',stage:'materials'};
  assert.equal(sameExhibitionState(state,reordered),true);
  assert.equal(sameExhibitionState(state,{...reordered,materialIds:['cork','jute']}),false);
  assert.equal(sameExhibitionState(state,null),false);
});

test('only an active scoped 2D view can persist a bounded final camera',()=>{
  const panScope='44444444-4444-4444-8444-444444444444';
  const camera={sequence:200,x:-.25,y:.5,zoom:1.16};
  const state={stage:'materials',spaceType:'studio',materialIds:[],generationStatus:'idle',generationId:null,panScope,camera};
  assert.deepEqual(parseExhibitionState(state),state);
  assert.equal(sameExhibitionState(state,{...state,camera:{...camera,sequence:199}}),false);
  assert.throws(()=>parseExhibitionState({...state,panScope:undefined}));
  assert.throws(()=>parseExhibitionState({...state,camera:{...camera,x:3}}));
  assert.throws(()=>parseExhibitionState({...INITIAL_EXHIBITION_STATE,panScope,camera}));
});

test('a new material selection retains only a valid saved-result reference',()=>{
  const lastResult={spaceType:'tea-room',materialIds:['jute','cork','wool-felt-01'],generationId:'22222222-2222-4222-8222-222222222222',secret:'hidden'};
  const state={stage:'materials',spaceType:'studio',materialIds:[],generationStatus:'idle',generationId:null,lastResult};
  const parsed=parseExhibitionState(state);
  assert.deepEqual(parsed.lastResult,{spaceType:lastResult.spaceType,materialIds:lastResult.materialIds,generationId:lastResult.generationId});
  assert.equal(sameExhibitionState(state,parsed),true);
  assert.equal(sameExhibitionState(state,{...state,lastResult:null}),false);
  assert.throws(()=>parseExhibitionState({...state,lastResult:{...lastResult,generationId:'invalid'}}));
  assert.throws(()=>parseExhibitionState({...state,lastResult:{...lastResult,materialIds:['jute']}}));
});

test('unknown client outcomes keep checking the existing job; terminal backend states permit recovery',()=>{
  for (const errorKind of ['unknown','offline','not_found']) {
    assert.equal(exhibitionGenerationStatus({status:'error',errorKind}),'generating');
  }
  // Visible 90s timeout / needs_review must leave generating so late publish cannot stay current.
  for (const errorKind of ['request_timeout','needs_review','timeout']) {
    assert.equal(exhibitionGenerationStatus({status:'error',errorKind}),'error');
  }
  assert.equal(exhibitionGenerationStatus({status:'error',errorKind:'failed'}),'error');
  assert.equal(exhibitionGenerationStatus({status:'save_failed'}),'save_failed');
  for (const status of ['failed','save_failed','needs_review','abandoned']) assert.equal(recoveredExhibitionStatus(status),'error');
  assert.equal(recoveredExhibitionStatus('saved'),'success');
  assert.equal(recoveredExhibitionStatus('running'),null);
});
