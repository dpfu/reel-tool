// Sample the browser's video decoder independently of playback and the film strip.
export async function scan({src,duration,signal,progress,hz=2}){
 const video=document.createElement('video');
 video.muted=true;video.preload='auto';video.playsInline=true;
 const worker=new Worker(new URL('./read-text.js',import.meta.url),{type:'module'});
 let fail;
 const interrupt=()=>fail?.(new DOMException('Abgebrochen','AbortError'));
 signal.addEventListener('abort',interrupt);
 const wait=(target,evt)=>{
  signal.throwIfAborted();
  return new Promise((ok,bad)=>{
   const timeout=setTimeout(()=>reject(Error('Zeitüberschreitung beim Lesen.')),60000);
   const clear=()=>{clearTimeout(timeout);target['on'+evt]=target.onerror=null;fail=null};
   const reject=e=>{clear();bad(e)};
   fail=reject;
   target.onerror=e=>reject(Error(e.message||'Video oder OCR-Modell nicht verfügbar.'));
   target['on'+evt]=e=>{
    if(e.data?.error)return reject(Error(e.data.error));
    clear();ok(e.data);
   };
  });
 };
 try{
  const loaded=wait(worker,'message');await loaded;
  const start=wait(video,'loadeddata');video.src=src;await start;
  const samples=[],count=Math.ceil(duration*hz);
  for(let i=0;i<count;i++){
   const at=(i/hz+Math.min(duration,(i+1)/hz))/2;
   const seek=wait(video,'seeked');video.currentTime=at;await seek;
   const frame=await createImageBitmap(video);
   if(signal.aborted){frame.close();signal.throwIfAborted()}
   const result=wait(worker,'message');
   worker.postMessage(frame,[frame]);
   const {lines}=await result;
   samples.push({at,lines});progress(i+1,count);
  }
  return samples;
 }finally{
  worker.terminate();signal.removeEventListener('abort',interrupt);
  video.removeAttribute('src');video.load();
 }
}
