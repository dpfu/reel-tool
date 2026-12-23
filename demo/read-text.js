// This worker accepts pixels only. No clip identifier, region hints or transcripts.
import * as ort from './vendor/ocr/ort.wasm.min.mjs';
const base=new URL('./vendor/ocr/',import.meta.url).href;
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=base;
const model=file=>ort.InferenceSession.create(base+file,{executionProviders:['wasm']});
const ready=Promise.all([model('det.ort'),model('inference.onnx'),fetch(base+'dict.json').then(r=>r.json())]);
const surface=new OffscreenCanvas(1,1);
const g=surface.getContext('2d',{alpha:false,willReadFrequently:true});
const W=448,H=800;
function pixels(bitmap,x,y,w,h,width,height,isDet){
 surface.width=width;surface.height=height;
 g.imageSmoothingQuality='high';
 g.drawImage(bitmap,x,y,w,h,0,0,width,height);
 const data=g.getImageData(0,0,width,height).data,n=width*height;
 const input=new Float32Array(3*n);
 for(let c=0;c<3;c++){
  const mean=isDet?[.485,.456,.406][c]:.5,std=isDet?[.229,.224,.225][c]:.5;
  for(let i=0;i<n;i++)input[c*n+i]=(data[i*4+2-c]/255-mean)/std;
 }
 return new ort.Tensor('float32',input,[1,3,height,width]);
}
async function run(session,tensor){
 const out=await session.run({[session.inputNames[0]]:tensor});
 return out[session.outputNames[0]];
}
// Connected regions of the shrunken text probability map, expanded to line height.
function regions({data,dims}){
 if(dims.at(-2)!==H||dims.at(-1)!==W)throw Error('Unerwartetes Detektorformat '+dims);
 const seen=new Uint8Array(data.length),queue=new Int32Array(data.length),boxes=[];
 for(let i=0;i<data.length;i++){
  if(data[i]<.30||seen[i])continue;
  let n=1,x0=W,y0=H,x1=0,y1=0,sum=0;
  seen[i]=1;queue[0]=i;
  for(let j=0;j<n;j++){
   const k=queue[j],x=k%W,y=k/W|0;
   x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);sum+=data[k];
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const t=k+dy*W+dx;
    if(x+dx>=0&&x+dx<W&&!seen[t]&&data[t]>=.30){seen[t]=1;queue[n++]=t}
   }
  }
  const h=y1-y0+1,w=x1-x0+1;
  if(n<15||w<6||h<3||h>w*1.35||sum/n<.53)continue;
  boxes.push({x0,y0,x1,y1,h,w});
 }
 const lines=[];
 for(const a of boxes.sort((a,b)=>a.x0-b.x0)){
  const prev=lines.find(b=>Math.abs(a.y0+a.y1-b.y0-b.y1)<Math.max(a.h,b.h)*.85&&a.x0-b.x1<4.5*Math.max(a.h,b.h)&&Math.max(a.h,b.h)<3*Math.min(a.h,b.h));
  if(prev){
   prev.x1=Math.max(prev.x1,a.x1);prev.y0=Math.min(prev.y0,a.y0);prev.y1=Math.max(prev.y1,a.y1);
   prev.h=prev.y1-prev.y0+1;prev.w=prev.x1-prev.x0+1;
  }else lines.push(a);
 }
 return lines.sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,30).map(({x0,x1,y0,y1,w,h})=>{
  const pad=.77*w*h/(w+h);
  return [Math.max(0,(x0-pad)/W),Math.max(0,(y0-pad*.86)/H),Math.min(1,(x1+1+pad)/W),Math.min(1,(y1+1+pad*.86)/H)];
 }).sort((a,b)=>a[1]-b[1]);
}
function decode({data,dims},dict){
 const size=dims.at(-1);
 if(size!==dict.length)throw Error('Zeichensatz '+size+' / '+dict.length);
 let prev=0,text='',score=0,n=0;
 for(let i=0;i<data.length;i+=size){
  let k=0;
  for(let j=1;j<size;j++)if(data[i+j]>data[i+k])k=j;
  if(k&&k!==prev){text+=dict[k];score+=data[i+k];n++}
  prev=k;
 }
 return {text:text.trim().replace(/\s+/g,' '),score:n?+(score/n).toFixed(3):0};
}
async function read(bitmap){
 const [det,rec,dict]=await ready;
 const w=bitmap.width,h=bitmap.height;
 const rects=regions(await run(det,pixels(bitmap,0,0,w,h,W,H,true)));
 const result=[];
 for(const box of rects){
  const [x,y,r,b]=box,cw=(r-x)*w,ch=(b-y)*h;
  const width=Math.max(32,Math.min(1152,Math.round(cw/ch*48)));
  const line=decode(await run(rec,pixels(bitmap,x*w,y*h,cw,ch,width,48,false)),dict);
  if(line.text.length>=2&&line.score>=.56&&/[\p{L}\p{N}]/u.test(line.text))
    result.push({...line,box:box.map(v=>+v.toFixed(5))});
 }
 return result;
}
ready.then(()=>postMessage({ready:true})).catch(e=>postMessage({error:String(e)}));
onmessage=async({data:bitmap})=>{
 try{postMessage({lines:await read(bitmap)})}
 catch(e){postMessage({error:String(e)})}
 finally{bitmap.close()}
};
