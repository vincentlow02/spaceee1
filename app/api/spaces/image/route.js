import { serverSupabase, verifiedGuest } from '@/lib/supabase/server';
import { isUuid } from '@/features/exploration/cloudContract';

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const shared = params.get('shared');
  const version = params.get('version');
  const headers = {'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
  if (!isUuid(shared || version)) return new Response(null,{status:400,headers});
  try {
    const supabase = shared ? await serverSupabase() : (await verifiedGuest()).supabase;
    const result = shared
      ? await supabase.rpc('published_image_path',{target:shared})
      : await supabase.from('space_generations').select('storage_path').eq('id',version).single();
    const path = shared ? result.data : result.data?.storage_path;
    if (result.error || !path) return new Response(null,{status:404,headers});
    const {data,error} = await supabase.storage.from('space-images').download(path);
    if (error) return new Response(null,{status:404,headers});
    return new Response(data,{headers:{...headers,'Content-Type':data.type}});
  } catch {return new Response(null,{status:503,headers});}
}
