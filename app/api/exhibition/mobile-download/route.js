import {ownerSession} from '@/lib/supabase/exhibitionSession';
import {createSupabaseServiceClient} from '@/lib/supabase/generationJobs';
import {findOwnerExhibitionSession,readExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {createExhibitionDownloadToken,EXHIBITION_DOWNLOAD_TTL_MS,readExhibitionDownloadToken} from '@/lib/exhibitionDownloadToken';
import {exhibitionPreviewResponse} from '@/lib/exhibitionPreviewResponse';
import {isSameOrigin} from '@/features/exhibition/sessionSecurity';
import {parseExhibitionState} from '@/features/exhibition/sessionState';
import {IMAGE_LIMIT,IMAGE_TYPES,isUuid} from '@/features/exploration/cloudContract';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {guardedCurrentGeneration,requireControllerDevice} from '@/lib/supabase/exhibitionGuardian';
import {JsonRequestError,readJsonRequest} from '@/features/exploration/readJsonRequest';

export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};

async function readSavedResult(db,ownerId,generationId) {
  const {data,error}=await db.from('space_generations').select('id,space_id,storage_path,snapshot,spaces!inner(owner_id)')
    .eq('id',generationId).eq('spaces.owner_id',ownerId).maybeSingle();
  if (error) throw new Error('SAVED_RESULT_LOOKUP_FAILED');
  if (!data || data.id!==generationId || data.spaces?.owner_id!==ownerId || !isUuid(data.space_id) ||
      data.storage_path!==`${ownerId}/${data.space_id}/${generationId}` || !Array.isArray(data.snapshot?.materials)) return null;
  const materials=[...data.snapshot.materials].sort((a,b)=>a?.position-b?.position);
  if (materials.some((material,index)=>material?.position!==index+1)) return null;
  try {
    return {...parseExhibitionState({stage:'result',generationStatus:'success',generationId,
      spaceType:data.snapshot.spaceType,materialIds:materials.map(material=>material.materialId)}),storagePath:data.storage_path};
  } catch {return null;}
}

async function savedImageResponse(db,result) {
  const {data,error}=await db.storage.from('space-images').download(result.storagePath);
  if (error || !data) return new Response(null,{status:503,headers});
  if (!IMAGE_TYPES.includes(data.type) || !data.size || data.size>IMAGE_LIMIT) return new Response(null,{status:502,headers});
  return new Response(data,{headers:{...headers,'Content-Length':String(data.size)}});
}

export async function POST(request) {
  if (!isSameOrigin(request)) return Response.json({error:'Invalid request.'},{status:403,headers});
  try {
    const {generationId,saved=false}=await readJsonRequest(request,2048);
    if (!isGenerationId(generationId) || typeof saved!=='boolean') return Response.json({error:'Invalid request.'},{status:400,headers});
    const {ownerId,db}=await ownerSession();
    await requireControllerDevice(db,ownerId);
    const session=await findOwnerExhibitionSession(db,ownerId);
    if (!await guardedCurrentGeneration(db,session,generationId)) {
      return Response.json({error:'Result unavailable.'},{status:410,headers});
    }
    const result=session && (saved ? await readSavedResult(db,ownerId,generationId) : await readExhibitionPreview(db,session,generationId));
    if (!result) return Response.json({error:'Result unavailable.'},{status:410,headers});
    const token=createExhibitionDownloadToken(result,session,{saved});
    // The checked browser origin is also the address reachable by the visitor's phone.
    const url=new URL('/souvenir',request.headers.get('origin'));
    url.searchParams.set('token',token);
    const lifetime=saved ? EXHIBITION_DOWNLOAD_TTL_MS : Math.min(result.expiresAt-Date.now(),EXHIBITION_DOWNLOAD_TTL_MS);
    const expiresIn=Math.max(0,Math.floor(lifetime/1000));
    return Response.json({url:url.href,expiresIn},{headers});
  } catch(error) {
    if (error instanceof JsonRequestError) return Response.json({error:'Invalid request.'},{status:error.status,headers});
    if (['OWNER_REQUIRED','SESSION_UNAVAILABLE','CONTROLLER_REQUIRED'].includes(error?.message)) {
      return Response.json({error:'Owner authentication required.'},{status:401,headers});
    }
    return Response.json({error:'Download unavailable.'},{status:503,headers});
  }
}

export async function GET(request) {
  const params=new URL(request.url).searchParams;
  const data=readExhibitionDownloadToken(params.get('token'));
  if (!data) return new Response(null,{status:410,headers});
  try {
    const db=createSupabaseServiceClient();
    const session=await findOwnerExhibitionSession(db,data.ownerId);
    if (!session || session.session_id!==data.sessionId) return new Response(null,{status:410,headers});
    const saved=data.source==='saved';
    const result=saved ? await readSavedResult(db,data.ownerId,data.generationId)
      : await readExhibitionPreview(db,session,data.generationId,{includeProvider:true});
    if (!result) return new Response(null,{status:410,headers});
    const response=saved ? await savedImageResponse(db,result) : await exhibitionPreviewResponse(request,result);
    if (!response.ok) return response;
    const type=response.headers.get('Content-Type');
    const extension=type==='image/jpeg'?'jpg':type==='image/webp'?'webp':'png';
    const downloadHeaders=new Headers(response.headers);
    const inline=params.get('view')==='inline';
    downloadHeaders.set('Content-Disposition',`${inline?'inline':'attachment'}; filename="spaceee-space.${extension}"`);
    if (inline) {
      downloadHeaders.set('X-Spaceee-Space-Type',result.spaceType);
      downloadHeaders.set('X-Spaceee-Material-Ids',result.materialIds.join(','));
    }
    return new Response(response.body,{status:200,headers:downloadHeaders});
  } catch {return new Response(null,{status:503,headers});}
}
