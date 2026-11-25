import {displaySession} from '@/lib/supabase/exhibitionSession';
import {parseExhibitionState} from '@/features/exhibition/sessionState';
import {readSavedExhibitionResult} from '@/features/exhibition/resultState';
import {LATENCY_AUDIT_HEADER} from '@/features/exploration/latencyAudit';
import {readExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {guardedCurrentGeneration,guardianDeploymentEnabled} from '@/lib/supabase/exhibitionGuardian';
import {INITIAL_EXHIBITION_STATE} from '@/features/exhibition/sessionState';

export const runtime='nodejs';
export async function GET(request) {
  const audit=request?.headers.get(LATENCY_AUDIT_HEADER)==='1';
  const startedAt=audit ? performance.now() : null;
  try {
    const {db,session,topic}=await displaySession();
    let state=parseExhibitionState(session.state);
    if (guardianDeploymentEnabled() && state.generationId &&
        !await guardedCurrentGeneration(db,session,state.generationId)) state=INITIAL_EXHIBITION_STATE;
    const preview=state.generationId ? await readExhibitionPreview(db,session,state.generationId) : null;
    let resultExpiresAt=null;
    if (!preview && state.generationId && state.generationStatus!=='preview_ready') {
      const saved=await readSavedExhibitionResult(db,session.owner_id,state.generationId);
      if (saved) {
        state={...state,stage:'result',generationStatus:'success'};
      }
    }
    return Response.json({state,preview,revision:session.revision,topic,resultExpiresAt,
      ...(audit && (preview || state.stage==='result') && {latencyLookupMs:Math.round(performance.now()-startedAt)})},{
      headers:{'Cache-Control':'no-store'},
    });
  } catch(error) {
    const unpaired=error?.message==='PAIRING_REQUIRED';
    return Response.json({error:unpaired?'Display is not paired.':'Display is temporarily unavailable.'},{
      status:unpaired?401:503,headers:{'Cache-Control':'no-store'},
    });
  }
}
