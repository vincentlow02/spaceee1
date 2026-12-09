import { loadSpaceBaseImageWithMetadata } from './spaceBaseImageCore.js';
import { buildQwenImageEditRequest, DEFAULT_IMAGE_EDIT_MODEL } from './qwenImageRequest.js';
import { createGenerationId, providerUsageMetadata } from '../features/exploration/generationTrace.js';

const QWEN_IMAGE_API_URL=
  'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation';
const DEFAULT_PROVIDER_TIMEOUT_MS=120_000;

export async function generateQwenImageCore(prompt,trace=null,spaceType,materialReferenceImages,preparedRequest) {
  const apiKey=process.env.QWEN_API_KEY;
  if (!apiKey) {
    const error=new Error('Qwen API is not configured.');
    error.code='MISSING_API_KEY';
    throw error;
  }
  const configuredTimeout=Number(preparedRequest?.timeoutMs);
  const providerTimeoutMs=Number.isFinite(configuredTimeout) && configuredTimeout>=1_000
    ? Math.floor(configuredTimeout)
    : DEFAULT_PROVIDER_TIMEOUT_MS;

  const base=preparedRequest?.baseImageMetadata || await loadSpaceBaseImageWithMetadata(spaceType);
  trace?.record?.('image','image.base_selected','completed',{metadata:{
    base_image_path:base.path,base_image_sha256:base.sha256,space_type:base.spaceType,
  }});
  const requestBody=preparedRequest?.request || buildQwenImageEditRequest(prompt,base.data,DEFAULT_IMAGE_EDIT_MODEL,spaceType,materialReferenceImages);
  const providerMetadata={provider:'qwen',model:requestBody.model,provider_region:'ap-southeast-1'};
  const body=JSON.stringify(requestBody);
  if (preparedRequest?.auditLatency) {
    trace?.record('image','latency.provider_payload','completed',{metadata:{image_bytes:Buffer.byteLength(body)}});
  }
  const admittedAttempt=await preparedRequest?.beforeProvider?.();
  let providerSpan=null;
  try {
    providerSpan=trace?.span('image','image.provider',{
      ...providerMetadata,request_count:1,
      requested_size:requestBody.parameters.size.replace('*','x'),
    },{attemptId:admittedAttempt ?? createGenerationId()});
  } catch {}
  const finishProvider=(method,metadata,errorCode)=>{
    try {
      const details={metadata:{...providerMetadata,usage_status:'unknown',...metadata}};
      if (method==='fail') providerSpan?.fail(errorCode,details);
      else providerSpan?.complete(details);
    } catch {}
    if (admittedAttempt) {
      const {provider_request_id:requestId,...usage}=metadata;
      const knownRejection=['QWEN_AUTH_FAILED','QWEN_ACCESS_DENIED','QWEN_MODEL_UNAVAILABLE'].includes(errorCode);
      const status=method==='complete' ? 'completed' : knownRejection || errorCode==='QWEN_MISSING_IMAGE' ? 'failed' : 'unknown';
      return {status,requestId,usage,hasResponse:Number.isInteger(usage.http_status),errorCode};
    }
  };

  let response;
  try {
    response=await fetch(QWEN_IMAGE_API_URL,{
      method:'POST',
      headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},
      body,
      cache:'no-store',
      signal:AbortSignal.timeout(providerTimeoutMs),
    });
  } catch(cause) {
    const timedOut=cause?.name==='TimeoutError' || cause?.name==='AbortError';
    const error=new Error(timedOut?'Qwen image generation timed out.':'Qwen image request failed.');
    error.code=timedOut?'QWEN_TIMEOUT':'QWEN_REQUEST_FAILED';
    error.providerOutcome=finishProvider('fail',{},error.code);
    throw error;
  }

  let payload;
  try {
    payload=await response.json();
  } catch {
    const error=new Error('Qwen returned an unreadable response.');
    error.code='QWEN_MALFORMED_RESPONSE';
    error.providerOutcome=finishProvider('fail',{http_status:response.status},error.code);
    throw error;
  }

  if (!response.ok) {
    const error=new Error('Qwen image request failed.');
    if (response.status===401) error.code='QWEN_AUTH_FAILED';
    else if (response.status===403) error.code='QWEN_ACCESS_DENIED';
    else if (response.status===404) error.code='QWEN_MODEL_UNAVAILABLE';
    else error.code='QWEN_REQUEST_FAILED';
    error.status=response.status;
    error.providerCode=typeof payload?.code==='string'?payload.code:null;
    error.requestId=typeof payload?.request_id==='string'?payload.request_id:null;
    error.providerOutcome=finishProvider('fail',{http_status:response.status,provider_request_id:error.requestId,
      ...providerUsageMetadata(payload)},error.code);
    throw error;
  }

  const content=payload?.output?.choices?.[0]?.message?.content;
  const images=Array.isArray(content) ? content.filter(item=>typeof item?.image==='string') : [];
  const imageUrl=images[0]?.image;
  if (!imageUrl) {
    const error=new Error('Qwen completed without returning an image URL.');
    error.code='QWEN_MISSING_IMAGE';
    error.providerOutcome=finishProvider('fail',{http_status:response.status,provider_request_id:payload?.request_id,
      ...providerUsageMetadata(payload)},error.code);
    throw error;
  }

  const providerOutcome=finishProvider('complete',{
    http_status:response.status,
    provider_request_id:payload?.request_id,image_count:images.length,
    ...providerUsageMetadata(payload),
  });
  return {imageUrl,requestId:payload.request_id,...(providerOutcome && {providerOutcome}),
    baseImageMetadata:{path:base.path,sha256:base.sha256,spaceType:base.spaceType}};
}
