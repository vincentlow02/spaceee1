import {verifiedGuest} from '@/lib/supabase/server';
import {createMobileDownload} from '@/features/exploration/mobileDownload';

export const runtime='nodejs';

export async function POST(request) {
  const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  try {
    const {generationId}=await request.json();
    const {supabase}=await verifiedGuest();
    const url=await createMobileDownload(supabase,generationId,process.env.NEXT_PUBLIC_SUPABASE_URL);
    return Response.json({url,expiresIn:300},{headers});
  } catch {
    return Response.json({error:'Download unavailable.'},{status:503,headers});
  }
}
