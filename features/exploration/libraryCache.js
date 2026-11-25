'use client';

// Private images stay in this tab. Never put them in an HTTP or persistent disk cache.
export const LIBRARY_PAGE_WINDOW=8;
const MAX_IMAGES=24;
const MAX_IMAGE_BYTES=48*1024*1024;
const MAX_IMAGE_REQUESTS=4;
const REVALIDATE_AFTER_MS=60_000;

export function createLibraryCache() {
  let owner=null,revision=0,lastValidated=0,activeDownloads=0;
  const pages=new Map(),queries=new Map(),images=new Map(),downloads=new Map(),listeners=new Set();
  const waiting=new Set();
  let imageBytes=0;
  function drain() {
    while (activeDownloads<MAX_IMAGE_REQUESTS && waiting.size) {
      const task=waiting.values().next().value;
      waiting.delete(task);
      task();
    }
  }
  function schedule(load,signal) {
    return new Promise((resolve,reject)=>{
      function cancelled() {if (waiting.delete(start)) reject(signal.reason);}
      function start() {
        signal.removeEventListener('abort',cancelled);
        if (signal.aborted) {reject(signal.reason);return;}
        activeDownloads++;
        Promise.resolve().then(()=>load(AbortSignal.any([signal,AbortSignal.timeout(15_000)])))
          .then(resolve,reject).finally(()=>{activeDownloads--;drain();});
      }
      signal.addEventListener('abort',cancelled,{once:true});
      waiting.add(start);
      drain();
    });
  }
  const discardImage=key=>{
    const entry=images.get(key);
    if (!entry) return;
    images.delete(key);
    imageBytes-=entry.size;
    entry.cached=false;
    if (!entry.users) URL.revokeObjectURL(entry.url);
  };
  function setOwner(next) {
    if (owner===next) return;
    owner=next;
    lastValidated=0;
    pages.clear();
    queries.clear();
    for (const request of downloads.values()) request.controller.abort();
    downloads.clear();
    for (const key of images.keys()) discardImage(key);
  }
  return {
    setOwner,
    subscribe(listener) {listeners.add(listener);return ()=>listeners.delete(listener);},
    revision:()=>revision,
    revalidateOnResume(id,now=Date.now()) {
      if (id!==owner || !pages.size || now-lastValidated<REVALIDATE_AFTER_MS) return;
      lastValidated=now;
      this.invalidate(id);
    },
    invalidate(id,removedSpace) {
      if (id!==owner) return;
      revision++;
      queries.clear();
      if (removedSpace) {
        for (const entry of pages.values()) {
          entry.value={...entry.value,spaces:entry.value.spaces.filter(space=>space.id!==removedSpace.id)};
        }
        downloads.get(removedSpace.thumbnail)?.controller.abort();
        downloads.delete(removedSpace.thumbnail);
        discardImage(removedSpace.thumbnail);
      }
      listeners.forEach(listener=>listener());
    },
    page(id,key) {return id===owner ? pages.get(key) : undefined;},
    loadPage(id,key,load) {
      if (id!==owner) return Promise.reject(new Error('Library account changed.'));
      if (pages.get(key)?.revision===revision) return Promise.resolve(pages.get(key).value);
      if (queries.has(key)) return queries.get(key);
      const requestedRevision=revision;
      const request=Promise.resolve().then(load).then(value=>{
        if (owner===id && revision===requestedRevision && queries.get(key)===request) {
          pages.delete(key);
          pages.set(key,{revision,value});
          lastValidated=Date.now();
          if (pages.size>LIBRARY_PAGE_WINDOW) pages.delete(pages.keys().next().value);
        }
        return value;
      }).finally(()=>{if (queries.get(key)===request) queries.delete(key);});
      queries.set(key,request);
      return request;
    },
    image(id,key) {
      if (id!==owner) return undefined;
      const entry=images.get(key);
      if (entry) {images.delete(key);images.set(key,entry);}
      return entry;
    },
    loadImage(id,key,load,signal) {
      if (owner!==id) return Promise.resolve(undefined);
      if (signal?.aborted) return Promise.reject(signal.reason);
      const existing=this.image(id,key);
      if (existing) return Promise.resolve(existing);
      let request=downloads.get(key);
      if (!request || request.controller.signal.aborted) {
        const controller=new AbortController();
        request={controller,users:0,promise:null};
        const active=request;
        active.promise=schedule(load,controller.signal).then(blob=>{
          if (controller.signal.aborted || owner!==id || downloads.get(key)!==active || !blob ||
              blob.size>MAX_IMAGE_BYTES) return;
          const entry={url:URL.createObjectURL(blob),size:blob.size,users:0,cached:true};
          while (images.size>=MAX_IMAGES || imageBytes+blob.size>MAX_IMAGE_BYTES) discardImage(images.keys().next().value);
          images.set(key,entry);
          imageBytes+=entry.size;
          return entry;
        }).finally(()=>{if (downloads.get(key)===active) downloads.delete(key);});
        downloads.set(key,active);
      }
      request.users++;
      const abort=()=>{if (--request.users===0) request.controller.abort();};
      signal?.addEventListener('abort',abort,{once:true});
      return request.promise.finally(()=>signal?.removeEventListener('abort',abort));
    },
    retain(entry) {
      entry.users++;
      return ()=>{if (--entry.users===0 && !entry.cached) URL.revokeObjectURL(entry.url);};
    },
  };
}

export const exhibitionLibraryCache=createLibraryCache();
