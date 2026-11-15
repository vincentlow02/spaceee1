import 'server-only';
import { createSpaceDownloadResponse } from '@/lib/spaceImageDownload';
import { GENERATION_TRACE_HEADER, createBackendTrace, isGenerationId } from '@/features/exploration/generationTrace';
import { captureAppFailure } from '@/lib/monitoring/captureAppFailure';

export const runtime = 'nodejs';

export async function POST(request) {
  const generationId = request.headers.get(GENERATION_TRACE_HEADER);
  const trace = isGenerationId(generationId) ? createBackendTrace(generationId) : null;
  const span = trace?.span('image_download','image_download.server');
  try {
    const response = await createSpaceDownloadResponse(request);
    if (response.status >= 400) span?.fail('IMAGE_DOWNLOAD_REJECTED',{metadata:{http_status:response.status}});
    else span?.complete({metadata:{http_status:response.status}});
    if (response.status >= 500) {
      captureAppFailure(new Error('Generated image download failed.'),{
        area:'generation',
        operation:'image_download',
        code:response.status===504?'IMAGE_DOWNLOAD_TIMEOUT':'IMAGE_DOWNLOAD_FAILED',
      });
    }
    return response;
  } catch (error) {
    span?.fail('IMAGE_DOWNLOAD_FAILED');
    captureAppFailure(error,{area:'generation',operation:'image_download'});
    throw error;
  }
}
