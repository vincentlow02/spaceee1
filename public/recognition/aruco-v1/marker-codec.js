import {Detector} from './vendor/detector.js';
import {Dictionary} from './vendor/dictionary.js';
import definition from './vendor/dictionaries/dict-4x4-50.js';

export const dictionary = new Dictionary(definition);

export function createMarkerDetector() {
  return new Detector({
    dictionary,
    adaptiveThresholdOffset: 20,
    maxHammingDistance: 0,
    borderErrorRate: 0,
    minEdgeLength: 12,
  });
}
