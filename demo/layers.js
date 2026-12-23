import {ImageSegmenter,InteractiveSegmenter,FilesetResolver} from './vendor/vision_bundle.mjs';

const make=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const ctx=c=>c.getContext('2d',{willReadFrequently:true});
const copy=img=>{const out=make(img.width,img.height);ctx(out).drawImage(img,0,0);return out};
const blob=c=>new Promise(r=>c.toBlob(r));
const models={};
let wasm;
async function predict(src,point){
 const type=point?'magic':'person';
 wasm ||= FilesetResolver.forVisionTasks(new URL('./vendor/wasm',import.meta.url).href);
 const api=point?InteractiveSegmenter:ImageSegmenter;
 models[type] ||= api.createFromOptions(await wasm,{baseOptions:{modelAssetPath:new URL('./models/'+type+'.tflite',import.meta.url).href},outputConfidenceMasks:true});
 const model=await models[type];
 const r=point?model.segment(src,{keypoint:point}):model.segment(src);
 try{
  const m=r.confidenceMasks[0],probs=m.getAsFloat32Array();
  const out=make(m.width,m.height),g=ctx(out),pixels=g.createImageData(m.width,m.height);
  // Restrict a click to the connected object. The person model may detect several people.
  if(point){
   const w=m.width,h=m.height;
   const hit=Math.floor(point.y*h)*w+Math.floor(point.x*w);
   const queue=new Int32Array(probs.length);let head=0,tail=0;
   function add(j){
     if(probs[j]>.51&&!pixels.data[4*j+3]){pixels.data[4*j+3]=255;queue[tail++]=j}
   }
   add(hit);
   while(head<tail){
    const j=queue[head++];
    if(j%w)add(j-1);if(j%w<w-1)add(j+1);
    if(j>=w)add(j-w);if(j<w*(h-1))add(j+w);
   }
  }else for(let i=0;i<probs.length;i++)pixels.data[4*i+3]=probs[i]>.51?255:0;
  g.putImageData(pixels,0,0);
  return out;
 }finally{r.close()}
}
const db=new Promise((resolve,reject)=>{
 const req=indexedDB.open('studio-masks',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('masks');
 req.onsuccess=()=>resolve(req.result);
 req.onerror=()=>reject(req.error);
}).catch(()=>null);
async function store(key,items){
 const database=await db;if(!database)throw Error('Kein Browser-Speicher');
 const saved=await Promise.all(items.map(async x=>({name:x.name,origin:x.origin,data:await (await blob(x.mask)).arrayBuffer()})));
 await new Promise((ok,fail)=>{
   const tx=database.transaction('masks','readwrite');
   tx.oncomplete=ok;tx.onabort=fail;
   tx.objectStore('masks').put(saved,key);
 });
}
async function retrieve(key){
 const database=await db;if(!database)return;
 const items=await new Promise((ok,bad)=>{
  const req=database.transaction('masks').objectStore('masks').get(key);
  req.onsuccess=()=>ok(req.result);req.onerror=()=>bad(req.error);
 });
 if(items)return Promise.all(items.map(async x=>{
  const bmp=await createImageBitmap(new Blob([x.data],{type:"image/png"}));const mask=copy(bmp);bmp.close();
  return {name:x.name,origin:x.origin,mask};
 }));
}
function masked(src,mask){
 const out=copy(src),g=ctx(out);g.globalCompositeOperation='destination-in';g.drawImage(mask,0,0);g.globalCompositeOperation='source-over';return out;
}
function exclude(canvas,mask){
 const g=ctx(canvas);g.globalCompositeOperation='destination-out';g.drawImage(mask,0,0);g.globalCompositeOperation='source-over';
}
const tips={
 magic:'Klicke links auf ein Objekt. Ein neuer Klick ersetzt die Auswahl. Mit dem Pinsel kannst du sie korrigieren.',
 rect:'Ziehe links ein Rechteck um ein Detail. Es ersetzt die bisherige Auswahl.',
 paint:'Male links über fehlende Bereiche. Die Pinselgröße bezieht sich auf das Videobild.',
 erase:'Fahre links über Bereiche, die du aus der Auswahl entfernen möchtest.'
};
export function tools({auto,$,icons,notify,png,time,go,jump,selected}){
 let session='',gen=0,request=0,src,items=[],parts=[],draft,undo=[],drawing,mode='magic',edit=-1,origin,solo=-1,hidden=new Set(),busy=false;
 let saves=Promise.resolve();
 const work=$('work'),preview=$('preview'),figure=$('figure'),field=$('layerName');
 function setMode(name){
  mode=name;
  document.querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.mode===mode)));
  $('tip').textContent=tips[mode];$('ring').hidden=true;
 }
 function paint(){
   const g=ctx(work);g.drawImage(src,0,0);
   const overlay=copy(draft),o=ctx(overlay);o.globalCompositeOperation='source-in';o.fillStyle='rgba(20,224,193,.43)';o.fillRect(0,0,src.width,src.height);
   g.drawImage(overlay,0,0);
   const h=ctx(preview);h.clearRect(0,0,src.width,src.height);h.drawImage(masked(src,draft),0,0);
 }
 function refresh(){
  paint();
  const a=ctx(draft).getImageData(0,0,src.width,src.height).data;
  let n=0;for(let i=3;i<a.length;i+=4)n+=a[i]>127;
  $('percent').textContent=(n*400/a.length).toLocaleString('de',{maximumFractionDigits:1})+' % der Fläche';
  $('png').disabled=$('accept').disabled=$('clear').disabled=n===0||busy;
  $('undoMask').disabled=!undo.length||busy;
  $('accept').innerHTML=(edit>=0?'Ebene aktualisieren':'In Canvas übernehmen')+' '+icons.ArrowRight;
 }
 function begin(mask,name,kind,idx=-1){
  draft=copy(mask);edit=idx;origin=kind;undo=[];field.value=name;setMode('magic');refresh();
 }
 function record(){
  undo.push({mask:copy(draft),name:field.value,origin,edit});
  if(undo.length>12)undo.shift();
 }
 async function pick(type,point){
   if(busy||!src)return;
   const n=++request;busy=true;refresh();$('tip').textContent='Maske wird lokal berechnet …';
   try{
    const result=await predict(src,point);
    if(n!==request)return;
    record();draft=copy(result);
    if(type==='person'){
     const idx=items.findIndex(i=>i.origin===type);
     edit=idx;field.value=idx>=0?items[idx].name:'Person';
    }else{
     if(edit>=0&&items[edit].origin!=='magic')edit=-1;
     if(edit<0)field.value='Objekt';
    }
    origin=type;
    $('tip').textContent=type==='magic'?'Automatische Maske. Prüfe die Kontur. Ein neuer Klick ersetzt die Auswahl.':'Vorschlag geladen. Prüfe die Kontur und korrigiere sie bei Bedarf.';
   }catch(error){if(n===request)$('tip').textContent='Modell nicht verfügbar. Nutze das Rechteck oder den Pinsel.';console.warn(error)}
   finally{if(n===request){busy=false;refresh();if($('accept').disabled)$('tip').textContent='Kein Objekt an diesem Punkt. Klicke weiter in die Fläche oder versuche es mit dem Rechteck.'}}
 }
 const storageId=c=>(c.url?'local:':'')+c.sha;
 function remember(){
  if(auto)return;
  const {c,frame}=selected(),key=session,values=items.slice();
  if(key!==storageId(c)+':'+frame)return;
  const listing='studio-frames:'+storageId(c);
  saves=saves.then(async()=>{
   await store(key,values);
   const set=new Set(JSON.parse(localStorage.getItem(listing)||'[]'));set.add(frame);
   localStorage.setItem(listing,JSON.stringify([...set]));marks();
  }).catch(()=>notify('Ebenen nur in dieser Sitzung verfügbar. PNG sichern.'));
 }
 function marks(){
  if(auto)return;
  const {c}=selected(),root=$('marks');root.replaceChildren();
  let frames=[];try{frames=JSON.parse(localStorage.getItem('studio-frames:'+storageId(c))||'[]')}catch{}
  root.hidden=!frames.length;
  if(frames.length)root.append('Bearbeitete Bilder');
  for(const f of frames.sort((a,b)=>a-b)){
   const b=document.createElement('button');b.textContent=time(f);b.onclick=()=>{jump(f);go('canvas')};root.append(b);
  }
 }
 function layers(){
  const residual=copy(src),cut=[];
  for(let i=items.length-1;i>=0;i--){
   const item=items[i];cut.unshift({...item,img:masked(residual,item.mask)});exclude(residual,item.mask);
  }
  parts=[{name:'Restfläche',origin:'rest',img:residual},...cut];
  solo=-1;hidden.clear();list();render();
 }
 const labels={person:'Personenmodell',magic:'Objektmaske',rect:'Rechteck',manual:'Manuell',rest:'Übrige sichtbare Pixel'};
 function list(){
  const root=$('layers');root.replaceChildren();
  parts.forEach(({name,img,origin},i)=>{
   const box=document.createElement('div');box.className='layer'+(i===solo?' sel':'')+(hidden.has(i)?' off':'');
   const button=(html,title,fn)=>{
    const b=document.createElement('button');b.title=title;b.setAttribute('aria-label',title);b.innerHTML=html;b.onclick=fn;box.append(b);return b;
   };
   const show=button('',name+' einzeln anzeigen',()=>{solo=solo===i?-1:i;list();render()});show.className='name';
   const mini=make(72,128);ctx(mini).drawImage(img,0,0,72,128);mini.className='checker';
   const desc=document.createElement('span');desc.textContent=name;
   const why=document.createElement('small');why.textContent=labels[origin]||'Manuell';desc.append(why);show.append(mini,desc);
   button(hidden.has(i)?icons.EyeOff:icons.Eye,name+' ein-/ausblenden',()=>{solo=-1;if(hidden.has(i))hidden.delete(i);else hidden.add(i);list();render()});
   button(icons.Download,name+' als PNG',()=>png(img,name));
   if(i&&!auto){
    button(icons.Pencil,name+' bearbeiten',()=>{begin(items[i-1].mask,name,origin,i-1);go('mask')});
    button(icons.Trash2,name+' entfernen',()=>{
      if(!confirm('Ebene „'+name+'“ entfernen?'))return;
      items.splice(i-1,1);remember();layers();begin(make(src.width,src.height),'Objekt','manual');
    });
   }
   root.append(box);
  });
 }
 function render(){
  if(!src||!parts.length||!figure.clientWidth)return;
  const w=figure.width=figure.clientWidth*2,h=figure.height=figure.clientHeight*2;
  const g=ctx(figure);
  g.fillStyle='#283036';g.fillRect(0,0,w,h);
  const stack=solo<0?parts.filter((p,i)=>!hidden.has(i)):[parts[solo]];
  const amount=solo<0?Number($('spread').value)/100:0;
  const flat=amount===0||stack.length<2;
  $('viewLabel').textContent=solo>=0?'Einzeln / '+parts[solo].name:stack.length+' von '+parts.length+' Ebenen';
  const unit=Math.min(1,w/1070);
  const pad=26*unit, font=Math.round(28*unit);
  function frame(img,x,y,width,height,shear,title,bg){
   g.save();g.translate(x,y);g.transform(1,shear,0,1,0,0);
   if(bg){g.shadowColor='#080c1080';g.shadowBlur=22;g.fillStyle='#46525b';g.fillRect(0,0,width,height);g.shadowBlur=0}
   g.drawImage(img,0,0,width,height);g.strokeStyle='#c9e8ed85';g.lineWidth=2;g.strokeRect(0,0,width,height);g.restore();
   if(title){g.fillStyle='#ecf4f3';g.font='500 '+font+'px Plex, sans-serif';g.textAlign='center';g.fillText(title,x+width/2,y+height+Math.abs(shear)*width+43*unit,width+14)}
  }
  if(flat){
    const dh=Math.min(h-100*unit,w*.42*16/9),dw=dh*9/16,top=(h-dh-50*unit)/2;
    frame(src,w*.25-dw/2,top,dw,dh,0,'Original',true);
    const out=make(src.width,src.height);
    for(const el of stack)ctx(out).drawImage(el.img,0,0);
    frame(out,w*.75-dw/2,top,dw,dh,0,solo<0?'Zusammengeführt':parts[solo].name,true);
  }else{
    const count=stack.length;
    const dh=Math.min((h-100*unit)/1.12,(w-2*pad)/(.61+.45*(1+(count-1)*.92*amount)));
    const ref=dh*9/16,dw=ref*.79,step=dw*.92*amount;
    const x0=(w-ref-dw-(count-1)*step-56*unit)/2,y=(h-dh-105*unit)/2;
    frame(src,x0,y+dw*.11,ref,dh,0,'Original',true);
    const base=x0+ref+56*unit;
    stack.forEach(({img,name},i)=>{
      const x=base+i*step;
      g.save();g.translate(x,y);g.transform(1,.22,0,1,0,0);g.fillStyle='#e3f6ff10';g.fillRect(0,0,dw,dh);g.restore();
      frame(img,x,y,dw,dh,.22,'',false);
      if(amount>.44){
       g.fillStyle='#b9e8df';g.font='550 '+font+'px Plex, sans-serif';g.textAlign='center';
       g.fillText(name,x+dw/2,y+dh+.22*dw+48*unit,step-6);
      }
    });
  }
 }
 $('spread').oninput=()=>{solo=-1;list();render()};
 $('flat').onclick=()=>{$('spread').value=0;$('spread').oninput()};
 $('explode').onclick=()=>{$('spread').value=100;$('spread').oninput()};
 $('all').onclick=()=>{solo=-1;hidden.clear();list();render()};
 $('new').onclick=()=>{begin(make(src.width,src.height),'Objekt','manual');go('mask')};
 $('saveFigure').onclick=()=>png(figure,'Canvas');
 new ResizeObserver(render).observe(figure.parentElement);
 $('accept').onclick=()=>{
  if(busy||!src)return;
  const item={mask:copy(draft),name:field.value.trim()||'Objekt',origin};
  if(edit<0){items.push(item);edit=items.length-1}else items[edit]=item;
  remember();layers();refresh();go('canvas');
 };
 $('png').onclick=()=>png(preview,field.value||'Freistellung');
 $('undoMask').onclick=()=>{
  const entry=undo.pop();if(!entry)return;
  draft=entry.mask;edit=entry.edit;origin=entry.origin;field.value=entry.name;refresh();
 };
 $('clear').onclick=()=>{record();draft=make(src.width,src.height);origin='manual';field.value='Objekt';edit=-1;refresh()};
 $('brush').oninput=()=>$('brushSize').textContent=$('brush').value+' px';$('brush').oninput();
 $('person').onclick=()=>pick('person');
 for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>setMode(b.dataset.mode);
 function xy(e){
  const r=work.getBoundingClientRect();return [(e.clientX-r.left)*work.width/r.width,(e.clientY-r.top)*work.height/r.height];
 }
 function stroke(x,y){
  const g=ctx(draft);g.save();
  if(mode==='rect'){
    g.clearRect(0,0,draft.width,draft.height);g.fillRect(drawing.x,drawing.y,x-drawing.x,y-drawing.y);
  }else{
    g.globalCompositeOperation=mode==='erase'?'destination-out':'source-over';
    g.lineWidth=Number($('brush').value);g.lineCap='round';g.beginPath();g.moveTo(drawing.x,drawing.y);g.lineTo(x+.001,y);g.stroke();drawing={x,y};
  }
  g.restore();paint();
 }
 work.onpointerdown=e=>{
  if(auto||busy||!src||!e.isPrimary||e.button!==0)return;
  const [x,y]=xy(e);
  if(mode==='magic'){pick('magic',{x:x/work.width,y:y/work.height});return}
  record();
  if(mode==='rect'){origin='rect';edit=-1;field.value='Ausschnitt'}
  work.setPointerCapture(e.pointerId);drawing={x,y};stroke(x,y);
 };
 work.onpointermove=e=>{
   if(!src||!e.isPrimary)return;
   const [x,y]=xy(e),ring=$('ring');ring.hidden=!['paint','erase'].includes(mode);
   ring.style.left=100*x/work.width+'%';ring.style.top=100*y/work.height+'%';
   ring.style.width=ring.style.height=$('brush').value*work.clientWidth/work.width+'px';
   if(drawing)stroke(x,y);
 };
 work.onpointerleave=()=>$('ring').hidden=true;
 work.onpointerup=work.onpointercancel=()=>{if(drawing){drawing=null;refresh()}};
 function enable(ok){
  for(const e of document.querySelectorAll('#mask .grid button,#mask [data-mode],#canvas #new,#saveFigure'))e.disabled=!ok;
  for(const e of [$('accept'),$('png'),$('undoMask'),$('clear')])e.disabled=!ok;
 }
 async function load(tab,original,c,frame){
  marks();
  const id=storageId(c)+':'+frame;
  for(const node of document.querySelectorAll('#mask .inside,#canvas .inside'))node.inert=false;
  if(session===id){if(tab==='canvas')render();return}
  const run=++gen;request++;session=id;busy=true;enable(false);src=null;parts=[];items=[];drawing=null;
  $('layers').textContent='Ebenen werden vorbereitet …';$('tip').textContent='Maske wird lokal berechnet …';
  $('figTitle').textContent=c.name+' / '+time(frame);$('coords').textContent=time(frame);
  ctx(figure).clearRect(0,0,figure.width,figure.height);$('viewLabel').textContent='';
  for(const el of [work,preview]){el.width=original.width;el.height=original.height}
  ctx(work).drawImage(original,0,0);
  await saves;
  let restored=auto?null:await retrieve(id).catch(()=>null);
  if(run!==gen)return;
  if(!restored){
   restored=[];
   try{
    const mask=await predict(original);
    const a=ctx(mask).getImageData(0,0,mask.width,mask.height).data;
    let n=0;for(let i=3;i<a.length;i+=4)n+=a[i]>127;
    if(n>mask.width*mask.height*.012)restored.push({mask,name:'Person',origin:'person'});
   }catch(err){console.warn(err);notify('Personenmodell nicht verfügbar. Manuelle Auswahl möglich.')}
  }
  if(run!==gen)return;
  src=original;items=restored;busy=false;enable(true);layers();
  const preferred=Math.max(0,items.findIndex(i=>i.origin==='person'));
  if(items.length)begin(items[preferred].mask,items[preferred].name,items[preferred].origin,preferred);
  else begin(make(src.width,src.height),'Objekt','manual');
  if(auto)$('tip').textContent=items.length?'Automatische Personenmaske für dieses Einzelbild. Schrift und Objekte können in der Maske bleiben.':'Keine automatische Personenmaske für dieses Einzelbild.';
  else if(items[preferred]?.origin==='person')$('tip').textContent='Personenmaske. Klicke für eine neue Auswahl links auf ein Objekt oder korrigiere die Maske mit dem Pinsel.';
 }
 function wait(){
  for(const node of document.querySelectorAll('#mask .inside,#canvas .inside'))node.inert=true;
 }
 return {load,marks,wait};
}
