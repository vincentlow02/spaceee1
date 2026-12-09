export const DISPLAY_PAN_BLEND_MS=48;

export function interpolatePan(from,to,progress) {
  const fraction=Math.max(0,Math.min(1,progress));
  if (fraction===1) return to;
  return {
    x:from.x+(to.x-from.x)*fraction,
    y:from.y+(to.y-from.y)*fraction,
    zoom:from.zoom+(to.zoom-from.zoom)*fraction,
  };
}
