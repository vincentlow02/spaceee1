export function exhibitionPreviewUrl(generationId) {
  return `/api/exhibition/preview?generation=${encodeURIComponent(generationId)}`;
}

export function exhibitionPreviewResult(preview) {
  return {
    previewReady:true,
    imageUrl:exhibitionPreviewUrl(preview.generationId),
    previewExpiresAt:preview.expiresAt,
  };
}
