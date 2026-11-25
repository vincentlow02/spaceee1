import {createHmac,timingSafeEqual} from 'node:crypto';
import {isGenerationId} from '@/features/exploration/generationTrace';

function signature(payload) {
  const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || secret.length<32) throw new Error('DOWNLOAD_TOKEN_UNAVAILABLE');
  return createHmac('sha256',secret).update('spaceee-preview-download-v1:').update(payload).digest('base64url');
}

export const EXHIBITION_DOWNLOAD_TTL_MS=300_000;

export function createExhibitionDownloadToken(result,session,{saved=false}={}) {
  const limit=Date.now()+EXHIBITION_DOWNLOAD_TTL_MS;
  const expiresAt=saved ? limit : Math.min(result.expiresAt,limit);
  if (expiresAt<=Date.now()) throw new Error('PREVIEW_EXPIRED');
  const payload=Buffer.from(JSON.stringify({generationId:result.generationId,ownerId:session.owner_id,
    sessionId:session.session_id,expiresAt,...(saved && {source:'saved'})})).toString('base64url');
  return `${payload}.${signature(payload)}`;
}

export function readExhibitionDownloadToken(token) {
  try {
    if (typeof token!=='string' || token.length>2048) return null;
    const [payload,mac,extra]=token.split('.');
    if (!payload || !mac || extra) return null;
    const expected=Buffer.from(signature(payload));
    const actual=Buffer.from(mac);
    if (expected.length!==actual.length || !timingSafeEqual(expected,actual)) return null;
    const data=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
    if (![data.generationId,data.ownerId,data.sessionId].every(isGenerationId) ||
        (data.source!==undefined && data.source!=='saved') ||
        !Number.isFinite(data.expiresAt) || data.expiresAt<=Date.now()) return null;
    return data;
  } catch {return null;}
}
