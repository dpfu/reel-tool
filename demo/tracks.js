// Spatial grouping and temporal linking. Coordinates are fractions of the frame.
const mid=(b,i)=>(b[i]+b[i+2])/2;
const height=b=>b[3]-b[1];
function blocks(lines){
 const groups=[];
 for(const line of lines){
  const b=line.box;
  const group=groups.find(g=>{
   const a=g.at(-1).box,h=Math.min(height(a),height(b));
   return b[1]-a[3]<h*.55&&mid(b,1)-mid(a,1)>h*.5&&
     Math.max(height(a),height(b))<h*1.65&&Math.min(Math.abs(a[0]-b[0]),Math.abs(a[2]-b[2]),Math.abs(mid(a,0)-mid(b,0)))<.072;
  });
  if(group)group.push(line);else groups.push([line]);
 }
 return groups.map(g=>({
  text:g.map(l=>l.text).join('\n'),
  box:[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...g.map(l=>l.box[i]))),
  score:+(g.reduce((n,l)=>n+l.score,0)/g.length).toFixed(3)
 }));
}
function distance(s,t){
 const a=s.toLowerCase().replace(/[^\p{L}\d]/gu,''),b=t.toLowerCase().replace(/[^\p{L}\d]/gu,'');
 if(a===b)return 0;
 if(Math.abs(a.length-b.length)>.26*Math.max(a.length,b.length))return 1;
 const d=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  let prev=d[0];d[0]=i;
  for(let j=1;j<=b.length;j++){
   const old=d[j];
   d[j]=Math.min(d[j]+1,d[j-1]+1,prev+(a[i-1]!==b[j-1]));prev=old;
  }
 }
 return d[b.length]/Math.max(a.length,b.length,1);
}
export function tracks(samples,hz,duration){
 const spans=[];
 for(const [i,sample] of samples.entries()){
  for(const block of blocks(sample.lines)){
   let found=null,best=.27;
   for(let j=spans.length-1;j>=0;j--){
    const span=spans[j],prev=span.readings.at(-1);
    if(i-prev.i>2||prev.i===i||Math.abs(mid(prev.box,1)-mid(block.box,1))>.038||Math.abs(mid(prev.box,0)-mid(block.box,0))>.12)continue;
    const cost=distance(prev.text,block.text)+.04*(i-prev.i-1);
    if(cost<best){best=cost;found=span}
   }
   if(!found){found={readings:[]};spans.push(found)}
   found.readings.push({...block,i,at:sample.at});
  }
 }
 const events=[];
 for(const {readings:r} of spans){
  const votes=new Map();
  for(const a of r)votes.set(a.text,(votes.get(a.text)||0)+1);
  const rank=a=>votes.get(a.text)+a.score;
  const best=r.reduce((a,b)=>rank(b)>rank(a)?b:a);
  if(r.length===1&&best.score<.88)continue;
  const {text,box,score,at}=best;
  events.push({start:r[0].i/hz,end:Math.min(duration,(r.at(-1).i+1)/hz),text,box,score,at,hits:r.length,
    positions:r.map(a=>[a.at,...a.box])});
 }
 // Match successive, non-overlapping events by their position, never by a template.
 const lanes=[];
 for(const e of events){
  const y=mid(e.box,1),x=mid(e.box,0);
  let choose=null,best=.085;
  for(const l of lanes){
   const cost=Math.abs(l.y-y)+.15*Math.abs(l.x-x);
   if(cost<best&&l.entries.at(-1).end<=e.start){choose=l;best=cost}
  }
  if(!choose){choose={x,y,entries:[]};lanes.push(choose)}
  choose.entries.push(e);
 }
 return lanes.sort((a,b)=>a.y-b.y||a.x-b.x).map(l=>l.entries);
}
