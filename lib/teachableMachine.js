/**
 * teachableMachine.js
 *
 * Encapsulates all Teachable Machine model concerns:
 *  - Loading the model from a configurable URL
 *  - Running continuous predictions against a live video element
 *  - Stopping the prediction loop cleanly
 *
 * This module is browser-only (accesses window/navigator indirectly via TM).
 * Import it only inside Client Components or client-side hooks.
 *
 * The model URL should point to the folder containing model.json and metadata.json.
 */

const modelLoads = new Map();
const predictingModels = new WeakSet();

/**
 * Loads and initialises a Teachable Machine image classification model.
 *
 * @param {string} modelUrl - Base URL of the TM model folder
 *   (must end with '/' or point to model.json directly).
 * @returns {Promise<object>} Loaded TM model instance
 */
export async function loadModel(modelUrl) {
  if (!modelUrl) {
    throw new Error(
      'loadModel: modelUrl is required. ' +
        'Set NEXT_PUBLIC_TEACHABLE_MODEL_URL in your .env.local.'
    );
  }

  const modelJSON = modelUrl.endsWith('.json')
    ? modelUrl
    : `${modelUrl.replace(/\/$/, '')}/model.json`;
  const metadataURL = modelUrl.endsWith('.json')
    ? modelUrl.replace('model.json', 'metadata.json')
    : `${modelUrl.replace(/\/$/, '')}/metadata.json`;

  if (!modelLoads.has(modelJSON)) {
    modelLoads.set(modelJSON, import('@teachablemachine/image')
      .then(tm => tm.load(modelJSON, metadataURL))
      .catch(error => {
        modelLoads.delete(modelJSON);
        throw error;
      }));
  }
  return modelLoads.get(modelJSON);
}

// The SDK normally allocates a new crop canvas in predict(). The exhibition
// loop already has an input-sized canvas and can use the same preprocessing.
export async function createPreparedCropPredictor(model) {
  const [tf,{capture}]=await Promise.all([
    import('@tensorflow/tfjs'),
    import('@teachablemachine/image/dist/utils/tf.js'),
  ]);
  const {imageSize,grayscale,labels}=model.getMetadata();
  return {
    cropSize:imageSize,
    memory:()=>tf.memory(),
    async predict(canvas) {
      const logits=tf.tidy(()=>model.model.predict(capture(canvas,grayscale)));
      try {
        const probabilities=await logits.data();
        return labels.map((className,index)=>({className,probability:probabilities[index]}));
      } finally {logits.dispose();}
    },
  };
}

/**
 * Starts a continuous prediction loop against a live <video> element.
 *
 * @param {object}   model          - Loaded TM model instance
 * @param {HTMLVideoElement} videoEl - The live camera feed element
 * @param {function} onPrediction   - Callback called with raw TM predictions array
 *                                    on every frame: (predictions) => void
 * @returns {{ stop: () => void }}  - Control object; call stop() to cancel the loop
 */
export function startPredictionLoop(model, videoEl, onPrediction) {
  let active = true;

  async function loop() {
    if (!active) return;

    if (!predictingModels.has(model)) {
      predictingModels.add(model);
      try {
        const predictions = await model.predict(videoEl);
        if (active) onPrediction(predictions);
      } catch (err) {
        if (active) console.warn('teachableMachine: prediction error (skipping frame)', err);
      } finally {
        predictingModels.delete(model);
      }
    }

    if (active) {
      requestAnimationFrame(loop);
    }
  }

  requestAnimationFrame(loop);

  return {
    stop() {
      active = false;
    },
  };
}

/**
 * Run one model against several fixed crops from one live video stream.
 * A complete set is emitted together so React never sees a half-updated frame.
 *
 * @param {object} model Loaded Teachable Machine model.
 * @param {HTMLVideoElement} videoEl The single live camera element.
 * @param {Array<object>} regions Normalized ROI definitions with a position.
 * @param {object} options Loop and crop configuration.
 * @param {function} onPredictionSet Receives [{ position, predictions }, ...].
 * @returns {{ stop: () => void }}
 */
export function startRegionPredictionLoop(
  model,
  videoEl,
  regions,
  {
    cropSize = 224,
    intervalMs = 150,
    mirrored = false,
    resolveRegion,
    onPredictionSet,
    onError,
    freshFrames = false,
    onCrops,
    predictCrop = canvas => model.predict(canvas),
  }
) {
  if (typeof resolveRegion !== 'function') {
    throw new Error('startRegionPredictionLoop: resolveRegion is required.');
  }

  let active = true;
  let frameRequest = null;
  let lastStartedAt = -Infinity;
  let lastMediaTime = -Infinity;
  const useVideoFrames = freshFrames && typeof videoEl.requestVideoFrameCallback === 'function';
  function schedule() {
    frameRequest = useVideoFrames ? videoEl.requestVideoFrameCallback(predictRegions) : requestAnimationFrame(predictRegions);
  }
  const crops = regions.map((region) => {
    const canvas = document.createElement('canvas');
    canvas.width = cropSize;
    canvas.height = cropSize;
    return { region, canvas, context: canvas.getContext('2d',freshFrames ? {willReadFrequently:true} : undefined) };
  });

  async function predictRegions(timestamp, metadata) {
    if (!active) return;

    const mediaTime = metadata?.mediaTime ?? videoEl.currentTime;
    if (
      timestamp - lastStartedAt < intervalMs ||
      (freshFrames && (!Number.isFinite(mediaTime) || mediaTime <= lastMediaTime)) ||
      predictingModels.has(model) ||
      videoEl.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      !videoEl.videoWidth ||
      !videoEl.videoHeight
    ) {
      schedule();
      return;
    }

    lastStartedAt = timestamp;
    lastMediaTime = mediaTime;
    predictingModels.add(model);

    try {
      const predictionSet = [];

      // Copy all three ROIs synchronously before awaiting the first prediction.
      for (const { region, canvas, context } of crops) {
        const source = resolveRegion(region, videoEl.videoWidth, videoEl.videoHeight, { mirrored });
        if (freshFrames) context.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? cropSize : 0, 0);
        context.drawImage(
          videoEl,
          source.x,
          source.y,
          source.width,
          source.height,
          0,
          0,
          cropSize,
          cropSize
        );
      }
      const frame = {at: timestamp, mediaTime, fresh: true, width: videoEl.videoWidth, height: videoEl.videoHeight};
      onCrops?.(crops, frame);
      for (const { region, canvas } of crops) {
        if (!active) return;
        try {
          predictionSet.push({ position: region.position, predictions: await predictCrop(canvas) });
        } catch (error) {
          if (!freshFrames) throw error;
          predictionSet.push({ position: region.position, predictions: [], error });
        }
      }

      if (active) onPredictionSet(predictionSet, {...frame, inferenceMs: performance.now() - timestamp});
    } catch (error) {
      if (active) onError?.(error);
    } finally {
      predictingModels.delete(model);
    }

    if (active) schedule();
  }

  schedule();

  return {
    stop() {
      active = false;
      if (frameRequest !== null) {
        if (useVideoFrames) videoEl.cancelVideoFrameCallback(frameRequest);
        else cancelAnimationFrame(frameRequest);
      }
    },
  };
}
