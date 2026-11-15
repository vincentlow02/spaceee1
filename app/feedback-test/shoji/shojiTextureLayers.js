import { Texture } from 'pixi.js';

const MAX_TEXTURE_SIZE = 1024;
const LIGHT_DIRECTION = { x: -0.58, y: -0.82 };

function clamp(value, minimum = 0, maximum = 1) {
  return Math.min(maximum, Math.max(minimum, value));
}

function hashLattice(x, y, seed) {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function smoothValueNoise(u, v, gridX, gridY, seed) {
  const x = u * gridX;
  const y = v * gridY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const top = hashLattice(x0, y0, seed) * (1 - sx) + hashLattice(x0 + 1, y0, seed) * sx;
  const bottom =
    hashLattice(x0, y0 + 1, seed) * (1 - sx) +
    hashLattice(x0 + 1, y0 + 1, seed) * sx;

  return top * (1 - sy) + bottom * sy;
}

function multiScaleNoise(u, v) {
  return (
    smoothValueNoise(u, v, 7, 6, 1) * 0.42 +
    smoothValueNoise(u, v, 23, 19, 2) * 0.34 +
    smoothValueNoise(u, v, 71, 59, 3) * 0.24
  );
}

function createTextureFromData(width, height, data) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('This browser could not create the Shoji microtexture layers.');
  }

  const imageData = context.createImageData(width, height);
  imageData.data.set(data);
  context.putImageData(imageData, 0, 0);
  return Texture.from(canvas);
}

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createShortFibers(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('This browser could not create the Shoji fiber texture.');
  }

  const random = createSeededRandom(width * 73856093 ^ height * 19349663);
  const count = Math.round((width * height) / 60);

  for (let index = 0; index < count; index += 1) {
    const x = random() * width;
    const y = random() * height;
    const angle = random() * Math.PI;
    const length = 3 + random() ** 1.7 * 12;
    const bend = (random() - 0.5) * length * 0.36;
    const halfLength = length / 2;
    const endX = x + Math.cos(angle) * halfLength;
    const endY = y + Math.sin(angle) * halfLength;
    const controlX = x + Math.cos(angle) * halfLength * 0.5 - Math.sin(angle) * bend;
    const controlY = y + Math.sin(angle) * halfLength * 0.5 + Math.cos(angle) * bend;
    const isHighlight = Math.cos(angle + 0.72) > 0;

    context.strokeStyle = isHighlight
      ? `rgba(255, 249, 230, ${0.25 + random() * 0.27})`
      : `rgba(61, 56, 48, ${0.22 + random() * 0.26})`;
    context.lineWidth = 0.5 + random() * 0.6;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(controlX, controlY, endX, endY);
    context.stroke();
  }

  return context.getImageData(0, 0, width, height).data;
}

function createDisplacementTexture() {
  const size = 512;
  const data = new Uint8ClampedArray(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      const roughNoise = multiScaleNoise(u, v);
      const crossNoise = multiScaleNoise(v + 0.173, u + 0.317);
      data[index] = 128 + (roughNoise - 0.5) * 16;
      data[index + 1] = 128 + (crossNoise - 0.5) * 14;
      data[index + 2] = 128;
      data[index + 3] = 255;
    }
  }

  return createTextureFromData(size, size, data);
}

export function createShojiTextureLayers(photoTexture) {
  const source = photoTexture.source;
  const resource = source.resource;
  const sourceWidth = source.resourceWidth;
  const sourceHeight = source.resourceHeight;

  if (!resource || !sourceWidth || !sourceHeight) {
    throw new Error('The Shoji photograph could not be sampled for tactile detail.');
  }

  const resolution = Math.min(1, MAX_TEXTURE_SIZE / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * resolution));
  const height = Math.max(1, Math.round(sourceHeight * resolution));
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true });

  if (!sourceContext) {
    throw new Error('This browser could not read the Shoji photograph for texture detail.');
  }

  sourceContext.drawImage(resource, 0, 0, width, height);
  const photoData = sourceContext.getImageData(0, 0, width, height).data;
  const fiberData = new Uint8ClampedArray(width * height * 4);
  const reliefData = new Uint8ClampedArray(width * height * 4);
  const grainData = new Uint8ClampedArray(width * height * 4);
  const lightingData = new Uint8ClampedArray(width * height * 4);
  const fiberMask = createShortFibers(width, height);

  const getLuminance = (x, y) => {
    const offset = (y * width + x) * 4;
    return (
      photoData[offset] * 0.2126 +
      photoData[offset + 1] * 0.7152 +
      photoData[offset + 2] * 0.0722
    );
  };

  for (let y = 0; y < height; y += 1) {
    const previousY = Math.max(0, y - 1);
    const nextY = Math.min(height - 1, y + 1);
    const v = y / height;

    for (let x = 0; x < width; x += 1) {
      const previousX = Math.max(0, x - 1);
      const nextX = Math.min(width - 1, x + 1);
      const index = (y * width + x) * 4;
      const u = x / width;
      const center = getLuminance(x, y);
      const horizontalGradient = (getLuminance(nextX, y) - getLuminance(previousX, y)) / 255;
      const verticalGradient = (getLuminance(x, nextY) - getLuminance(x, previousY)) / 255;
      const neighborhood =
        (getLuminance(previousX, y) +
          getLuminance(nextX, y) +
          getLuminance(x, previousY) +
          getLuminance(x, nextY)) /
        4;
      const photoDetail = clamp(Math.abs(center - neighborhood) / 10);
      const fiberAlpha = fiberMask[index + 3] / 255;
      const noise = multiScaleNoise(u, v);
      const fineNoise = smoothValueNoise(u, v, 153, 131, 7);
      const density = 0.46 + noise * 0.54;
      const enhancedFiberAlpha =
        fiberAlpha * (0.42 + density * 0.52 + photoDetail * 0.72);

      fiberData[index] = fiberMask[index];
      fiberData[index + 1] = fiberMask[index + 1];
      fiberData[index + 2] = fiberMask[index + 2];
      fiberData[index + 3] = enhancedFiberAlpha * 255;

      const directionalRelief =
        horizontalGradient * LIGHT_DIRECTION.x + verticalGradient * LIGHT_DIRECTION.y;
      const microRelief = (fineNoise - 0.5) * 0.065 + directionalRelief * 0.72;
      const reliefMask = Math.max(fiberAlpha, photoDetail * 0.7);
      const reliefStrength = clamp(
        reliefMask * (0.18 + photoDetail * 0.4 + Math.abs(microRelief) * 1.8),
        0,
        0.56
      );
      const isHighlight = microRelief >= 0;
      reliefData[index] = isHighlight ? 255 : 58;
      reliefData[index + 1] = isHighlight ? 249 : 53;
      reliefData[index + 2] = isHighlight ? 229 : 47;
      reliefData[index + 3] = reliefStrength * 255;

      const grainStrength =
        (0.12 + fiberAlpha * 0.42 + photoDetail * 0.36) *
        (0.42 + Math.abs(fineNoise - 0.5) * 0.9);
      const isGrainHighlight = fineNoise > 0.53;
      grainData[index] = isGrainHighlight ? 255 : 67;
      grainData[index + 1] = isGrainHighlight ? 250 : 61;
      grainData[index + 2] = isGrainHighlight ? 235 : 54;
      grainData[index + 3] = grainStrength * 255;

      const lightFalloff = clamp(
        0.5 + (1 - u) * 0.18 + (1 - v) * 0.14 + (noise - 0.5) * 0.08
      );
      lightingData[index] = 255;
      lightingData[index + 1] = 248;
      lightingData[index + 2] = 229;
      lightingData[index + 3] = lightFalloff * (0.08 + fiberAlpha * 0.12) * 255;
    }
  }

  const textures = [];
  try {
    const fiber = createTextureFromData(width, height, fiberData);
    textures.push(fiber);
    const relief = createTextureFromData(width, height, reliefData);
    textures.push(relief);
    const grain = createTextureFromData(width, height, grainData);
    textures.push(grain);
    const lighting = createTextureFromData(width, height, lightingData);
    textures.push(lighting);
    const displacement = createDisplacementTexture();
    textures.push(displacement);

    return { fiber, relief, grain, lighting, displacement };
  } catch (error) {
    for (const texture of textures) {
      texture.destroy(true);
    }
    throw error;
  }
}
