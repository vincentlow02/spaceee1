export const USE_LEGACY_RECOGNITION_MODEL = process.env.NEXT_PUBLIC_TEACHABLE_MODEL_VERSION === 'legacy';
export const RECOGNITION_MODEL_URL = USE_LEGACY_RECOGNITION_MODEL
  ? process.env.NEXT_PUBLIC_TEACHABLE_MODEL_URL?.trim()
  : '/models/spaceee-material-v1/';

/** Temporary Phase 4B-1 development threshold. Tune here after physical tests. */
export const RECOGNITION_THRESHOLD = 0.75;

/** Home screen: refresh all three observed positions every 2.5 seconds. */
export const MATERIAL_RECHECK_INTERVAL_MS = 2500;
