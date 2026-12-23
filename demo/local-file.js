import {BlobSource,MP4,Input,VideoSampleSink} from './vendor/mediabunny/mediabunny.min.mjs';

// Compare consecutive frames globally and in horizontal bands.
function difference(a,b){
 let total=0,max=0,last=0;
 for(let start=0;start<a.length;start+=a.length/8){
  let sum=0;
  for(let i=start;i<start+a.length/8;i+=4)
   sum+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
  total+=sum;max=Math.max(max,last+sum);last=sum;
 }
 return +(Math.max(total,2.35*max)/(a.length*.75)).toFixed(2);
}
export async function inspect(file,signal,progress){
 if(file.size>160*1024*1024)throw Error('Für diesen Prototyp bitte eine MP4 bis 160 MB wählen.');
 const input=new Input({source:new BlobSource(file),formats:[MP4]});
 try{
  const track=await input.getPrimaryVideoTrack();
  if(!track||!await track.canDecode())throw Error('Videocodec nicht lesbar. Bitte eine H.264-MP4 in Chrome versuchen.');
  const [w,h]=await Promise.all([track.getDisplayWidth(),track.getDisplayHeight()]);
  if(Math.abs(w/h-9/16)>.02)throw Error('Die Werkstatt unterstützt aktuell Hochformat 9:16.');
  const times=[],diff=[],context=new OffscreenCanvas(72,128).getContext('2d',{alpha:false,willReadFrequently:true});
  let prev;
  const sink=new VideoSampleSink(track);
  for await(const sample of sink.samples()){
   try{
    signal.throwIfAborted();
    if(sample.timestamp>180)throw Error('Bitte ein Reel bis drei Minuten wählen.');
    if(sample.timestamp<0)continue;
    sample.draw(context,0,0,72,128);
    const frame=context.getImageData(0,0,72,128).data;
    diff.push(prev?difference(frame,prev):0);prev=frame;
    times.push(sample.timestamp);
    if(times.length%50===0)progress(times.length);
   }finally{sample.close()}
  }
  const total=times.length;
  if(total<3||times.at(-1)<=times[0])throw Error('Keine vollständige Videospur gefunden.');
  const fps=+((total-1)/(times.at(-1)-times[0])).toFixed(4);
  if(times.some((t,i)=>Math.abs(t*fps-i)>.24))throw Error('Bitte eine MP4 mit konstanter Bildrate und Videoanfang bei 0 s wählen.');
  signal.throwIfAborted();
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
  return {id:'local-'+sha.slice(0,12),name:file.name,title:file.name,hint:'Eigene Datei',source:file.name,fps,total,sha,diff};
 }finally{input.dispose()}
}
