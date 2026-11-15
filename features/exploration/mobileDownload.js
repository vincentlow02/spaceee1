import {isUuid} from './cloudContract.js';

// Resolve through the caller's authenticated RLS context; never accept a storage path from the browser.
export async function createMobileDownload(supabase, generationId, storageOrigin) {
  if (!isUuid(generationId) || !supabase?.from || !supabase?.storage) throw new Error('DOWNLOAD_UNAVAILABLE');
  const {data,error}=await supabase.from('space_generations').select('storage_path').eq('id',generationId).single();
  if (error || typeof data?.storage_path !== 'string' || !data.storage_path) throw new Error('DOWNLOAD_UNAVAILABLE');
  const result=await supabase.storage.from('space-images').createSignedUrl(data.storage_path,300,{download:'spaceee-space'});
  if (result.error || !result.data?.signedUrl) throw new Error('DOWNLOAD_UNAVAILABLE');
  const url=new URL(result.data.signedUrl);
  const origin=new URL(storageOrigin);
  if (url.protocol!=='https:' || url.origin!==origin.origin || url.username || url.password) throw new Error('DOWNLOAD_UNAVAILABLE');
  return url.href;
}
