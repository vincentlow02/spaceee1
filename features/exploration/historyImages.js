import { GENERATION_TRACE_HEADER, isGenerationId } from './generationTrace.js';

export async function fetchGeneratedImageBlob(imageUrl, generationId = null) {
  const response = await fetch('/api/download-space', {
    method: 'POST',
    headers: {'Content-Type': 'application/json',...(isGenerationId(generationId) ? {[GENERATION_TRACE_HEADER]:generationId} : {})},
    body: JSON.stringify({imageUrl}),
  });
  if (!response.ok) throw new Error('The generated image could not be saved locally.');
  const blob = await response.blob();
  if (!blob.type.startsWith('image/') || blob.size === 0) throw new Error('The generated image is incomplete.');
  return blob;
}
