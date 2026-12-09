export const MIN_CAMERA_ZOOM=1;
export const MAX_CAMERA_ZOOM=1.2;

export function panViewKey(state) {
  if (state?.stage!=='materials' && !(state?.stage==='result' && state.exploring)) return null;
  return `${state.stage}:${state.spaceType}:${state.generationId || ''}:${state.panScope || ''}`;
}

export function readPanPosition(value) {
  const zoom=value?.zoom===undefined ? MIN_CAMERA_ZOOM : value.zoom;
  if (!Number.isSafeInteger(value?.sequence) || value.sequence<1 || !Number.isFinite(value.x) || !Number.isFinite(value.y) ||
      Math.abs(value.x)>1 || Math.abs(value.y)>1 || !Number.isFinite(zoom) || zoom<MIN_CAMERA_ZOOM || zoom>MAX_CAMERA_ZOOM) return null;
  return {sequence:value.sequence,x:value.x,y:value.y,zoom};
}

export function acceptRemotePan(state,payload,last={key:'',sequence:0}) {
  const key=panViewKey(state);
  if (!key || payload?.stage!==state.stage || payload.spaceType!==state.spaceType || payload.generationId!==state.generationId ||
      (payload.panScope ?? null)!==(state.panScope ?? null)) return null;
  const position=readPanPosition(payload);
  if (!position) return null;
  if (last.key===key && payload.sequence<=last.sequence) return null;
  return {key,...position};
}
