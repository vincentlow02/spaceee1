import {IMAGE_LIMIT,IMAGE_TYPES,validImageSignature} from '@/features/exploration/cloudContract';
import {isTrustedDashscopeImageUrl} from '@/lib/spaceImageDownload';
import {LATENCY_AUDIT_HEADER} from '@/features/exploration/latencyAudit';

const privacy={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export async function exhibitionPreviewResponse(request,preview) {
  const fail=status=>new Response(null,{status,headers:privacy});
  if (!preview || !isTrustedDashscopeImageUrl(preview.providerUrl)) return fail(404);
  const startedAt=performance.now();
  const upstream=await fetch(preview.providerUrl,{cache:'no-store',redirect:'error',
    signal:AbortSignal.any([request.signal,AbortSignal.timeout(30_000)])});
  const type=upstream.headers.get('content-type')?.split(';')[0].trim();
  const length=Number(upstream.headers.get('content-length'));
  if (!upstream.ok || !IMAGE_TYPES.includes(type) || !upstream.body || length>IMAGE_LIMIT) {
    await upstream.body?.cancel().catch(()=>{});
    return fail([403,404,410].includes(upstream.status) ? 410 : 502);
  }
  const reader=upstream.body.getReader();
  const prefix=new Uint8Array(12);
  const buffered=[];
  let total=0;
  try {
    while (total<prefix.length) {
      const {done,value}=await reader.read();
      if (done) break;
      prefix.set(value.subarray(0,prefix.length-total),total);
      total+=value.byteLength;
      buffered.push(value);
    }
    if (total<prefix.length || total>IMAGE_LIMIT || !validImageSignature(prefix,type)) {
      await reader.cancel();
      return fail(502);
    }
  } catch (error) {
    await reader.cancel().catch(()=>{});
    throw error;
  }
  const body=new ReadableStream({
    async pull(controller) {
      try {
        if (buffered.length) {controller.enqueue(buffered.shift());return;}
        const {done,value}=await reader.read();
        if (done) {controller.close();return;}
        total+=value.byteLength;
        if (total>IMAGE_LIMIT) {
          await reader.cancel();
          controller.error(new Error('PREVIEW_IMAGE_TOO_LARGE'));
          return;
        }
        controller.enqueue(value);
      } catch {controller.error(new Error('PREVIEW_IMAGE_TRANSFER_FAILED'));}
    },
    cancel(reason) {return reader.cancel(reason);},
  });
  const headers={...privacy,'Content-Type':type};
  if (request.headers.get(LATENCY_AUDIT_HEADER)==='1') {
    headers['X-Spaceee-Preview-Source-Ready-Ms']=String(Math.round(performance.now()-startedAt));
  }
  return new Response(body,{headers});
}
