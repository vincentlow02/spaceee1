import 'server-only';
import {cookies} from 'next/headers.js';
import {createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(scryptCallback);
export const ADMIN_COOKIE='spaceee_exhibition_admin';
export const ADMIN_TTL_SECONDS=15*60;

function config() {
  const value=process.env.SPACEEE_ADMIN_PASSWORD_HASH || '';
  const match=/^scrypt\$([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(value);
  if (!match) throw new Error('ADMIN_NOT_CONFIGURED');
  return {value,salt:Buffer.from(match[1],'hex'),expected:Buffer.from(match[2],'hex')};
}
export async function verifyAdminPassword(password) {
  if (typeof password!=='string' || password.length<1 || Buffer.byteLength(password,'utf8')>256) return false;
  const {salt,expected}=config();
  const derived=await scrypt(password,salt,32,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  return timingSafeEqual(derived,expected);
}
function sessionHash(token) {
  return createHmac('sha256',config().value).update(token).digest('hex');
}
export async function createAdminSession(db,ownerId) {
  const token=randomBytes(32).toString('base64url');
  const expiresAt=new Date(Date.now()+ADMIN_TTL_SECONDS*1000).toISOString();
  const {data,error}=await db.from('exhibition_admin_security').update({session_hash:sessionHash(token),session_expires_at:expiresAt,attempts:0,window_started_at:new Date().toISOString()}).eq('owner_id',ownerId).select('owner_id').maybeSingle();
  if (error || !data) throw new Error('ADMIN_UNAVAILABLE');
  (await cookies()).set(ADMIN_COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/api/exhibition',maxAge:ADMIN_TTL_SECONDS});
  return expiresAt;
}
export async function requireAdminSession(db,ownerId) {
  const token=(await cookies()).get(ADMIN_COOKIE)?.value || '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('ADMIN_REQUIRED');
  const {data,error}=await db.from('exhibition_admin_security').select('session_hash,session_expires_at').eq('owner_id',ownerId).maybeSingle();
  if (error) throw new Error('ADMIN_UNAVAILABLE');
  if (!data?.session_hash || !Number.isFinite(Date.parse(data.session_expires_at)) || Date.parse(data.session_expires_at)<=Date.now()) throw new Error('ADMIN_REQUIRED');
  const actual=Buffer.from(sessionHash(token),'hex'), expected=Buffer.from(data.session_hash,'hex');
  if (actual.length!==expected.length || !timingSafeEqual(actual,expected)) throw new Error('ADMIN_REQUIRED');
  return data.session_expires_at;
}
export async function revokeAdminSession(db,ownerId) {
  const token=(await cookies()).get(ADMIN_COOKIE)?.value || '';
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
    const {error}=await db.from('exhibition_admin_security').update({session_hash:null,session_expires_at:null}).eq('owner_id',ownerId).eq('session_hash',sessionHash(token));
    if (error) throw new Error('ADMIN_UNAVAILABLE');
  }
  (await cookies()).set(ADMIN_COOKIE,'',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/api/exhibition',maxAge:0});
}
