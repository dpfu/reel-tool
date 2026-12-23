// Inputs are frame-to-frame colour differences computed by local-file.js.
export function suggest({fps,total,diff}){
 const peaks=[];
 for(let i=3;i<total-3;i++){
  const local=diff.slice(Math.max(0,i-7),i+8).sort((a,b)=>a-b);
  if(diff[i]<Math.max(11,local[Math.floor(local.length/2)]*2.35+4))continue;
  const last=peaks.at(-1);
  if(last!=null&&i-last<fps*.26){
    if(diff[i]>diff[last])peaks[peaks.length-1]=i;
  }else peaks.push(i);
 }
 const bounds=[0,...peaks,total];
 return bounds.slice(0,-1).map((a,i)=>{
   const b=bounds[i+1],center=(a+b-1)/2;
   let key=Math.floor(center),least=Infinity;
   for(let f=Math.ceil(a+.23*(b-a));f<b-.18*(b-a);f++){
     const cost=diff[f]+(diff[f+1]||0)+6*Math.abs(f-center)/(b-a);
     if(cost<least){key=f;least=cost}
   }
   return {a,b,key,note:''};
 });
}
