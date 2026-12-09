import {createHash,randomBytes} from 'node:crypto';

export const DISPLAY_COOKIE='spaceee_display_pair';
export function newPairingSecret() {return randomBytes(32).toString('base64url');}
export function digestSecret(secret) {
  if (typeof secret!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return null;
  return createHash('sha256').update(secret).digest('hex');
}
export function isOwner(user,configuredId) {
  return Boolean(user && user.is_anonymous===false && configuredId && user.id===configuredId);
}
export function allowsPrivateExhibitionRead(request) {
  const site=request.headers.get('sec-fetch-site');
  return site===null || site==='none' || site==='same-origin';
}
export function isSameOrigin(request) {
  const origin=request.headers.get('origin');
  if (!origin) return false;
  const configuredOrigin=process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN;
  if (configuredOrigin!==undefined) {
    // A TLS proxy can leave Next's request URL on the internal hostname and port.
    // Match a server-owned origin and the preserved Host, independent of forwarding headers.
    try {
      const publicUrl=new URL(configuredOrigin);
      return publicUrl.protocol==='https:' &&
        (configuredOrigin===publicUrl.origin || configuredOrigin===publicUrl.origin+'/') &&
        origin===publicUrl.origin && request.headers.get('host')?.toLowerCase()===publicUrl.host;
    } catch {return false;}
  }
  const target=new URL(request.url);
  if (process.env.NODE_ENV==='development' && target.protocol==='http:' && target.hostname==='localhost') {
    // Next dev can normalize request.url to localhost while preserving the
    // browser-visible loopback host on the request.
    const loopbackHost=target.host.replace('localhost','127.0.0.1');
    if (request.headers.get('host')===loopbackHost) return origin==='http://'+loopbackHost;
  }
  return origin===target.origin;
}
