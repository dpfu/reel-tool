import {locale} from './i18n.js';
const tr=(de,en)=>locale==='de'?de:en;
import {scan} from './scan.js';
import {tracks} from './tracks.js';

const hz=2;
const palette=['#116a69','#4056a0','#9c4920','#7e448d','#386338','#994057','#246286','#6a5423'];
const color=i=>i===-2?'#803953':palette[i%palette.length];
const pct=f=>(100*f)+'%';
const node=(tag,cls,text)=>{
 const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;
};
export function lettering({$,auto,notify,jump,download,time,video,currentFrame,editSpeech,record,acceptOpenEdits}){
 let clip,rows,duration,job,data,items=[],view=[],filter=-1,last='',cached=false,corrections={};
 let speech,peaks,instant=true;
 $('fullList').setAttribute('aria-pressed',String(!instant));$('atTime').setAttribute('aria-pressed',String(instant));
 const hidden=new Set();
 let folded=true;
 const fold=$('foldText');
 fold.onclick=()=>{folded=!folded;render()};
 const voiceStatus=$('soundStatus');

 const status=$('scanStatus'),progress=$('scanProgress'),recheck=$('rescan'),body=$('trackBody');
 const key=()=>'studio-ocr:'+clip.sha;
 const label=t=>time(t*clip.fps);
 const id=e=>JSON.stringify([e.start,e.end,e.text,e.voice?'speech':e.box]);
 const edited=e=>Object.hasOwn(corrections,id(e));
 const text=e=>edited(e)?corrections[id(e)]:e.text;
 const seek=t=>jump(Math.min(clip.total-1,Math.floor(t*clip.fps)));
 const overlay=$('bounds');
 function resize(){
  if(!video.videoWidth)return;
  const scale=Math.min(video.clientWidth/video.videoWidth,video.clientHeight/video.videoHeight);
  overlay.style.width=video.videoWidth*scale+'px';overlay.style.height=video.videoHeight*scale+'px';
 }
 new ResizeObserver(resize).observe(video);
 function reset(){
  job?.abort();job=null;clip=data=speech=peaks=null;items=[];view=[];filter=-1;corrections={};cached=false;
  last='';hidden.clear();overlay.replaceChildren();body.hidden=true;progress.hidden=true;
  $('textExport').disabled=true;$('hideSingles').checked=false;
  status.textContent=voiceStatus.textContent='';
 }
 function open(c,filmRows){
  rows=filmRows;resize();
  if(clip===c){render();return}
  reset();clip=c;duration=video.duration;
  try{
   data=JSON.parse(localStorage.getItem(key()));

   if(!auto)corrections=JSON.parse(localStorage.getItem(key()+':edits'))||{};
  }catch{notify('Lokaler Speicher nicht verfügbar.')}
  if(data?.samples){cached=true;summary()}else data=null;

  finish();
  if(!data&&clip.visual)start(false);
 }
 function summary(){
  const n=data.lanes.flat().length;
  status.textContent=tr('Schrift ','Text ')+n;
 }
 function transcript(data,edited){
  if(!clip||!data)return;
  speech={edited,entries:data.passages.map(p=>({start:p.start,end:p.end,at:p.start,text:p.text,words:data.words.slice(p.firstWord,p.firstWord+p.wordCount)}))};
  voiceStatus.textContent=tr('Sprache ','Speech ')+speech.entries.length+(edited?tr(' / korrigiert',' / edited'):'');
  finish();
 }
 function wave(values){peaks=values;if(clip)render()}
 function refresh(nextRows){if(clip){rows=nextRows;render()}}
 function saveResult(name,result){
  try{localStorage.setItem(name,JSON.stringify(result))}catch{notify('Speicher voll. Bitte JSON sichern.')}
 }
 async function start(force=true){
  const controller=job=new AbortController(),signal=controller.signal;
  const valid=()=>job===controller&&!signal.aborted;
  recheck.textContent=tr('Stopp','Stop');
  const work=[];
  if(force||!data)work.push((async()=>{
   status.textContent='Texterkennung startet …';progress.hidden=false;progress.removeAttribute('value');
   try{
    const samples=await scan({src:video.src,duration:Math.min(duration,clip.total/clip.fps),hz,signal,progress(i,n){
     if(!valid())return;
     progress.max=n;progress.value=i;status.textContent='OCR '+i+' / '+n;
    }});
    if(!valid())return;
    data={samples,lanes:tracks(samples,hz,Math.min(duration,clip.total/clip.fps))};cached=false;filter=-1;hidden.clear();
    saveResult(key(),data);summary();finish();
   }catch(err){
    if(job===controller)status.textContent=(signal.aborted?'Erkennung abgebrochen.':'Fehler / '+err.message)+(data?' Voriger Stand bleibt.':'');
   }finally{if(job===controller)progress.hidden=true}
  })());
  await Promise.allSettled(work);
  if(job===controller){job=null;recheck.textContent=data?tr('OCR neu','Redo OCR'):tr('OCR starten','Run OCR')}
 }
 function finish(){
  items=(data?.lanes||[]).flatMap((lane,i)=>lane.map(e=>({...e,lane:i})));
  for(const entry of speech?.entries||[])items.push({...entry,lane:-2,voice:true});
  items.sort((a,b)=>a.start-b.start||a.lane-b.lane);
  body.hidden=false;$('textExport').disabled=false;
  if(!job)recheck.textContent=tr('OCR neu','Redo OCR');
  render();
 }
 function render(){
  if(!clip)return;
  const container=$('lanes'),select=$('laneSelect'),entries=$('entries');
  select.replaceChildren(new Option(tr('Alle Schriftspuren','All text tracks'),'-1'));
  container.replaceChildren();entries.replaceChildren();last='';overlay.dataset.step='';
  const ruler=node('div','laneRow'),scale=node('div','scale');
  ruler.append(node('span','',tr('Zeit','Time')),scale);container.append(ruler);
  for(let i=0;i<=4;i++)scale.append(node('span','',duration<4?(duration*i/4).toFixed(2):label(duration*i/4).slice(0,5)));
  function scrub(el){
   const move=ev=>seek(Math.max(0,Math.min(1,(ev.clientX-el.getBoundingClientRect().left)/el.clientWidth))*duration);
   el.onpointerdown=ev=>{if(ev.button!==0)return;el.setPointerCapture(ev.pointerId);move(ev)};
   el.onpointermove=ev=>{if(el.hasPointerCapture(ev.pointerId))move(ev)};
  }
  scrub(scale);
  const makeLane=(name,i)=>{
   const line=node('div','laneRow'),bar=node('div','segments');
   line.style.setProperty('--color',color(i));line.append(node('span','',name),bar);container.append(line);
   bar.onclick=ev=>{if(ev.target===bar)seek((ev.clientX-bar.getBoundingClientRect().left)/bar.clientWidth*duration)};
   return bar;
  };
  const film=makeLane(tr('Bild','Image'),0);
  film.parentNode.hidden=!$('showFilm').checked;
  for(const [i,r] of rows.entries()){
   const b=node('button','shotTick',i+1);
   b.style.left=pct(r.a/clip.fps/duration);b.style.width=pct((r.b-r.a)/clip.fps/duration);
   b.title='Bildfolge / '+time(r.a);b.onclick=()=>jump(r.key);film.append(b);
  }
  if(peaks&&$('showWave').checked){
   const bar=makeLane(tr('Ton','Sound'),0),canvas=node('canvas','wave');
   canvas.width=peaks.length;canvas.height=68;
   const g=canvas.getContext('2d');g.fillStyle='#336879';
   peaks.forEach((v,i)=>{const h=Math.max(1,Math.min(68,Math.sqrt(v)*67));g.fillRect(i,(68-h)/2,1,h)});
   bar.append(canvas);scrub(bar);bar.classList.add('wavebar');
  }
  const points=record()?.stills||[];
  if(points.length&&$('showFilm').checked){
   const still=makeLane(tr('Standbild','Stills'),1);
   for(const at of points){
    const pin=node('button','pin','');pin.title=label(at);pin.setAttribute('aria-label',pin.title);
    pin.style.left=pct(at/duration);pin.onclick=()=>seek(at);still.append(pin);
   }
  }
  const lines={};
  if(speech?.entries.length&&$('showVoice').checked)lines[-2]=makeLane(tr('Sprache','Speech'),-2);
  const show=$('showText').checked;
  for(const el of [select,$('showBounds'),$('hideSingles')])el.disabled=!show;
  const lanes=data?.lanes||[];
  fold.hidden=!show||lanes.length<2;
  fold.setAttribute('aria-expanded',String(!folded));
  fold.textContent=folded?tr('Spuren öffnen','Expand tracks')+' ('+lanes.length+')':tr('Bündeln','Group tracks');
  const group=folded&&!fold.hidden?makeLane(tr('Schrift','Text'),0):null;
  if(group)scrub(group);
  for(const [i,lane] of lanes.entries()){
   select.add(new Option(tr('Schrift ','Text ')+(i+1),String(i)));
   if(!show||($('hideSingles').checked&&lane.every(e=>e.hits===1)))continue;
   if(group){lines[i]=group;continue}
   const bar=lines[i]=makeLane('',i),name=bar.previousElementSibling;
   const label=node('label','laneName'),box=node('input','');
   box.type='checkbox';box.checked=!hidden.has(i);
   box.setAttribute('aria-label','Schriftspur '+(i+1));
   label.append(box,'S'+(i+1));name.append(label);
   box.onchange=()=>{if(box.checked)hidden.delete(i);else hidden.add(i);render()};
   if(hidden.has(i))bar.classList.add('off');
  }
  select.value=String(filter);
  view=[];
  for(const e of items){
   const lane=e.lane;
   if(!lines[lane]||hidden.has(lane)||(!e.voice&&$('hideSingles').checked&&e.hits===1))continue;
   const compact=group&&lines[lane]===group;
   const button=compact?node('span','summaryTick'):node('button','event',text(e));
   if(compact)Object.assign(button.style,{
    top:pct(lane/lanes.length),height:pct(1/lanes.length),background:color(lane)
   });
   button.style.left=pct(e.start/duration);button.style.width=pct((e.end-e.start)/duration);
   button.title=label(e.start)+' – '+label(e.end)+' / '+text(e);
   lines[lane].append(button);
   const row=node('div',e.voice?'entry voice':'entry');
   row.style.setProperty('--color',color(lane));
   const stamp=node('button','stampButton');
   const badge=node('span','laneTag',e.voice?tr('Sprache','Speech'):'S'+(lane+1));
   stamp.append(badge,node('span','',label(e.start)+' – '+label(e.end)));
   const content=node('div','reading'),words=node('div','words',text(e));
   const source=node('small','',edited(e)?'Korrigiert':e.voice?(speech.edited?tr('Bearbeitet','Edited'):tr('Spracherkennung','Speech recognition')):e.hits===1?tr('Einzelbild','Single frame'):e.hits+tr(' Treffer',' samples'));
   content.append(words,source);
   row.append(stamp,content);
   if(e.voice||filter<0||filter===lane)entries.append(row);
   else button.classList.add('dim');
   const openEntry=()=>e.voice?jump(Math.min(clip.total-1,Math.ceil(e.start*clip.fps-1e-6))):seek(e.at);
   button.onclick=()=>{
    if(!e.voice&&filter>=0&&filter!==lane){filter=lane;render();view.find(v=>v.e===e)?.button.click();return}
    openEntry();entries.scrollTop=row.offsetTop-Math.max(0,(entries.clientHeight-row.offsetHeight)/2);
   };
   stamp.onclick=openEntry;
   if(!auto){
    const edit=node('button','link',e.voice?tr('Zum Text','Transcript'):tr('Ändern','Edit'));
    edit.onclick=()=>{
     if(e.voice){openEntry();editSpeech();return}
     const value=prompt('Wortlaut korrigieren. Die automatische Fassung bleibt im JSON erhalten.',text(e));
     if(value===null)return;
     if(value===e.text)delete corrections[id(e)];else corrections[id(e)]=value;
     try{localStorage.setItem(key()+':edits',JSON.stringify(corrections))}catch{notify('Korrektur nur für diese Sitzung. Bitte JSON sichern.')}
     words.textContent=button.textContent=value;button.title=label(e.start)+' – '+label(e.end)+' / '+value;
     source.textContent=edited(e)?'Korrigiert':e.voice?(speech.edited?tr('Bearbeitet','Edited'):tr('Spracherkennung','Speech recognition')):e.hits===1?tr('Einzelbild','Single frame'):e.hits+tr(' Treffer',' samples');
    };
    row.append(edit);
   }
   view.push({e,button,row});
  }
  entries.append(node('p','noText',''));
  update(currentFrame());
 }
 function update(f){
  if(!clip)return;
  const t=video.currentTime;
  $('lanes').style.setProperty('--at',pct(Math.min(1,t/duration)));
  const signature=t+'/'+filter+'/'+$('showBounds').checked;
  if(signature===last)return;
  last=signature;
  let visible=0;
  for(const {e,button,row} of view){
   const active=e.start<=t&&t<e.end;
   button.classList.toggle('active',active);row.classList.toggle('active',active);
   row.hidden=instant&&!active;if(!row.hidden&&row.isConnected)visible++;
  }
  $('entries').classList.toggle('now',instant);
  const empty=$('entries').querySelector('.noText');
  empty.hidden=visible>0;
  if(!visible)empty.textContent=!data&&!speech?tr('Noch keine Ergebnisse.','Waiting for results.'):instant?tr('An dieser Stelle ist kein Text aktiv.','No active text at this time.'):tr('Keine Einträge in den sichtbaren Spuren.','No entries on visible tracks.');
  const signatureBox=Math.floor(t*hz)+'/'+filter+'/'+$('showBounds').checked;
  if(overlay.dataset.step===signatureBox)return;
  overlay.dataset.step=signatureBox;
  overlay.replaceChildren();
  for(const {e} of view){
   if(e.voice||e.start>t||e.end<=t||!$('showBounds').checked||(filter!==-1&&filter!==e.lane))continue;
   const [at,x,y,r,b]=e.positions.reduce((a,b)=>Math.abs(a[0]-t)<Math.abs(b[0]-t)?a:b);
   const rect=node('div','box');rect.style.setProperty('--color',color(e.lane));
   Object.assign(rect.style,{top:pct(y),left:pct(x),width:pct(r-x),height:pct(b-y)});
   rect.append(node('span','','S'+(e.lane+1)));overlay.append(rect);
  }
 }
 for(const name of ['showFilm','showWave','showVoice','showText'])$(name).onchange=render;
 $('mute').onclick=()=>{
  video.muted=!video.muted;$('mute').setAttribute('aria-pressed',String(video.muted));
  $('mute').textContent=video.muted?tr('Ton an','Unmute'):tr('Ton aus','Mute');
 };
 for(const name of ['fullList','atTime'])$(name).onclick=()=>{
  instant=name==='atTime';

  $('fullList').setAttribute('aria-pressed',String(!instant));$('atTime').setAttribute('aria-pressed',String(instant));render();
 };
 $('laneSelect').onchange=e=>{filter=+e.target.value;hidden.delete(filter);render()};
 $('showBounds').onchange=()=>update(currentFrame());
 $('hideSingles').onchange=()=>{filter=-1;render()};
 recheck.onclick=()=>{if(job)job.abort();else start(true)};
 $('textExport').onclick=()=>{
  if(!acceptOpenEdits())return;
  const output={source:clip.source,sha256:clip.sha,duration,model:'PP-OCRv5 mobile / Latin',samplesPerSecond:hz,
   units:'seconds, end exclusive, boxes [left,top,right,bottom] relative to frame',automaticOnly:auto,
   transcript:record(),waveform:peaks,film:rows.map(r=>({start:r.a/clip.fps,end:r.b/clip.fps,keyTime:r.key/clip.fps,note:r.note})),
   speech:speech?{...speech,entries:speech.entries.map(e=>({...e,correction:edited({...e,voice:true})?text({...e,voice:true}):undefined}))}:null,
   lanes:(data?.lanes||[]).map((lane,i)=>({lane:i+1,events:lane.map(e=>({...e,correction:edited(e)?text(e):undefined}))})),samples:data?.samples||[]};
  download(new Blob([JSON.stringify(output,null,2)],{type:'application/json'}),clip.id+'-Spuren.json');
 };
 return {reset,open,update,transcript,wave,refresh};
}
