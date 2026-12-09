export const IMAGE_OVERSCAN = 0.06;
export function clampPan(value,limit) {
  if (!Number.isFinite(value) || !Number.isFinite(limit) || limit<=0) return 0;
  return Math.max(-limit,Math.min(limit,value));
}
// The image layer is 112% of its measured container and uses background-size: cover.
export function panBounds(width,height,scale) {
  const level=Number.isFinite(scale) ? Math.max(1,scale) : 1;
  const factor=Math.max(0,((1+IMAGE_OVERSCAN*2)*level-1)/2);
  return {x:(Number.isFinite(width)?Math.max(0,width):0)*factor,y:(Number.isFinite(height)?Math.max(0,height):0)*factor};
}
