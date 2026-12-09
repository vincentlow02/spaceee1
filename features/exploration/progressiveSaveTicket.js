import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {isTrustedDashscopeImageUrl} from '../../lib/spaceImageDownload.js';
import {isGenerationId} from './generationTrace.js';

const lifetimeMs=30*60*1000;
function key(secret) {
  if (typeof secret!=='string' || secret.length<32) throw new Error('SAVE_TICKET_UNAVAILABLE');
  return createHash('sha256').update('spaceee-save-ticket-v1:').update(secret).digest();
}

// The authenticated ticket keeps provider URLs and generation context out of client logs.
export function createProgressiveSaveTicket(data,secret=process.env.SUPABASE_SERVICE_ROLE_KEY,now=Date.now()) {
  if (!isGenerationId(data.generationId) || !isGenerationId(data.ownerId) ||
      !isTrustedDashscopeImageUrl(data.payload?.imageUrl)) throw new Error('INVALID_SAVE_TICKET');
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key(secret),iv);
  const body=Buffer.concat([cipher.update(JSON.stringify({...data,expiresAt:now+lifetimeMs}),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url');
}

export function readProgressiveSaveTicket(token,ownerId,secret=process.env.SUPABASE_SERVICE_ROLE_KEY,now=Date.now()) {
  if (typeof token!=='string' || token.length>32000 || !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error('INVALID_SAVE_TICKET');
  try {
    const bytes=Buffer.from(token,'base64url');
    if (bytes.length<29) throw new Error();
    const decipher=createDecipheriv('aes-256-gcm',key(secret),bytes.subarray(0,12));
    decipher.setAuthTag(bytes.subarray(12,28));
    const data=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));
    if (data.ownerId!==ownerId || !isGenerationId(data.generationId) ||
        !Number.isFinite(data.expiresAt) || data.expiresAt<now ||
        !isTrustedDashscopeImageUrl(data.payload?.imageUrl)) throw new Error();
    return data;
  } catch { throw new Error('INVALID_SAVE_TICKET'); }
}
