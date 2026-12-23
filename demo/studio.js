import {clock,locale} from './i18n.js';
import {lettering} from './lettering.js';
import {tools} from './layers.js';
import icons from './vendor/icons.js';
import {suggest} from './sequence.js';
import {inspect} from './local-file.js';
import {decodeAudio} from './vendor/earshot/decode.js';

const $=id=>document.getElementById(id);
const tr=(de,en)=>locale==='de'?de:en;
const names={mix:['Vergleich','Compare'],tool:['Transkript','Transcript'],story:['Filmstreifen','Filmstrip'],canvas:['Canvas','Canvas'],mask:['Freistellen','Cutout']};
const panels=[...document.querySelectorAll('[data-panel]')];
const n2=n=>String(n).padStart(2,'0');
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const download=(blob,name)=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
let toast;
function notify(msg){clearTimeout(toast);$('toast').hidden=false;$('toast').textContent=msg;toast=setTimeout(()=>$('toast').hidden=true,4200)}
function once(el,event){
 return new Promise((ok,bad)=>{el['on'+event]=ok;el.onerror=bad});
}
export function studio({video,acceptOpenEdits,stopPreview}){
 let clip,media,rows=[],panel='mix',version=0,controller,active=-1,history=[],data,edited=false,audio,statusName,preview,reader,thumbnails,ready=false;
 const frame=()=>clip?Math.min(clip.total-1,Math.max(0,Math.floor(video.currentTime*clip.fps+1e-5))):0;
 const time=f=>clock(f/clip.fps);
 const visual=()=>panel==='mask'||panel==='canvas';
 const key=()=>'studio-story:'+clip.sha;
 const index=()=>rows.findIndex(r=>r.a<=frame()&&r.b>frame());
 const record=()=>data;
 const png=(canvas,name)=>canvas.toBlob(b=>download(b,clip.id+'-'+frame()+'-'+name+'.png'));
 const timeline=lettering({$,auto:false,notify,jump,download,time,video,currentFrame:frame,editSpeech:()=>go('tool'),record,acceptOpenEdits});
 const layers=tools({$,auto:false,icons,notify,png,time,go,jump,selected:()=>({c:clip,frame:frame()})});
 for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icons[el.dataset.icon];
 for(const el of document.querySelectorAll('[data-go]'))el.onclick=()=>go(el.dataset.go);
 for(const el of document.querySelectorAll('.visualStep')){
  el.innerHTML='<button>‹</button><span></span><button>›</button>';
  el.firstChild.onclick=()=>jump(rows[index()-1].key);el.lastChild.onclick=()=>jump(rows[index()+1].key);
 }
 function labels(){
  for(const b of panels)b.textContent=tr(...names[b.dataset.panel]);
  document.querySelector('.boardTitle h2').textContent=tr('Zeitachse','Timeline');
  for(const [id,de,en] of [['showFilm','Bild','Image'],['showWave','Ton','Sound'],['showVoice','Sprache','Speech'],['showText','Schrift','Text'],['hideSingles','Mehrfach','Repeated'],['showBounds','Rahmen','Boxes']])$(id).nextSibling.nodeValue=tr(de,en);
  for(const [id,de,en] of [['fullList','Verlauf','All'],['atTime','Jetzt','Now'],['setKey','Schlüsselbild setzen','Set keyframe'],['split','Teilen','Split'],['join','Verbinden','Merge'],['undo','Zurück','Undo'],['snapshot','Standbild als PNG','Save frame as PNG'],['storyExport','Bildfolge als HTML','Filmstrip as HTML']])$(id).textContent=tr(de,en);
  $('textExport').lastChild.nodeValue=tr('Spuren','Tracks');
  $('note').placeholder=tr('Beobachtung zur Sequenz','Observation for this shot');
  $('mute').textContent=video.muted?tr('Ton an','Unmute'):tr('Ton aus','Mute');
  if(ready){
   timeline.refresh(rows);sync(true);
   if(data)timeline.transcript(data,edited);
   if(panel==='story')strip();
  }
 }
 labels();window.addEventListener('studio-locale',labels);
 function clear(){
  controller?.abort();version++;timeline.reset();ready=false;
  clip=null;data=audio=null;statusName='';edited=false;history=[];active=-1;rows=[];thumbnails=new Map();
  if(preview){preview.removeAttribute('src');preview.load();preview=null}
  $('strip').replaceChildren();$('lanes').replaceChildren();$('entries').replaceChildren();$('marks').replaceChildren();
  $('headTime').textContent='';$('scrub').value=0;
  $('soundStatus').textContent='';$('scanStatus').textContent=tr('Öffne Video …','Opening video …');
  $('rescan').disabled=true;
  panels.forEach(b=>b.disabled=true);
  go('mix');
 }
 async function open(file,url,slot,record,wasEdited,allow){
  const gen=version;
  controller=new AbortController();
  const sha=slot?.split(':').pop()||crypto.randomUUID();
  media=url;data=record;edited=wasEdited;
  try{
   if(video.readyState<1)await new Promise((ok,bad)=>{
    const ac=controller.signal;
    if(video.error)return bad();
    video.addEventListener('loadedmetadata',ok,{once:true,signal:ac});video.addEventListener('error',bad,{once:true,signal:ac});ac.addEventListener('abort',bad,{once:true});
   });
   if(gen!==version)return;
   const duration=video.duration;
   if(!Number.isFinite(duration)||duration<=0)throw Error();
   const canRead=allow&&video.videoWidth>0;
   let info;
   if(canRead){
    try{
     info=await inspect(file,controller.signal,n=>{if(gen===version)$('scanStatus').textContent=tr('Bild ','Frame ')+n});
    }catch{
     if(gen!==version)return;
     // Keep the original transcript and timestamp-based OCR available for other formats.
    }
   }
   if(gen!==version)return;
   const fps=info?.fps||30,total=info?.total||Math.ceil(duration*fps);
   clip={sha,id:'studio-'+sha.slice(0,10),fps,total,source:file.name,name:file.name,file,url,visual:canRead,exact:!!info};
   rows=info?suggest(info):[{a:0,b:total,key:0,note:''}];
   try{
    const saved=JSON.parse(localStorage.getItem(key()));
    if(saved?.total===total&&saved.fps===fps&&saved.rows.length)rows=saved.rows;
   }catch{}
   ready=true;$('scrub').max=total-1;$('rescan').disabled=!canRead;
   for(const b of panels)b.disabled=!info&&['canvas','mask','story'].includes(b.dataset.panel);
   timeline.open(clip,rows);
   if(!canRead)$('scanStatus').textContent=tr('Ohne Bildanalyse','No image analysis');
   if(!info&&canRead)notify(tr('Zeitbasierte Vorschau. Filmstreifen und Canvas benötigen eine 9:16-MP4 mit konstanter Bildrate.','Timed preview. Filmstrip and Canvas require a 9:16 MP4 with constant frame rate.'));
   if(data)timeline.transcript(data,edited);else if(statusName)status(statusName);
   if(audio)wave();else if(data)decodeAudio(file).then(a=>{if(gen===version)receiveAudio(a)}).catch(()=>{});
   if(info)layers.marks();
   if(gen===version)sync(true);
  }catch{if(gen===version){$('scanStatus').textContent=tr('Keine Zeitachse verfügbar.','Timeline unavailable.');panels[1].disabled=false;go('tool')}}
 }
 function receiveAudio(a){
  // The ASR worker takes ownership of the input buffer immediately after this call.
  audio=a.slice();if(ready)wave();
 }
 function wave(){
  const step=video.duration*16000/960,values=[];
  for(let i=0;i<960;i++){
   let max=0;for(let k=Math.floor(i*step);k<Math.min(audio.length,Math.floor((i+1)*step));k++)max=Math.max(max,Math.abs(audio[k]));
   values.push(+max.toFixed(3));
  }
  audio=null;timeline.wave(values);
 }
 function status(name){
  statusName=name;
  $('soundStatus').textContent=name==='running'?tr('Sprache läuft …','Reading speech …'):tr('Sprache gestoppt','Speech stopped');
 }
 function speech(value,changed){
  data=value;edited=changed;
  if(ready)timeline.transcript(data,edited);
 }
 function go(next){
  if(panel==='tool'&&next!=='tool'&&!acceptOpenEdits())return;
  if(visual()||['canvas','mask'].includes(next)){stopPreview();video.pause()}
  panel=next;
  for(const b of panels)b.setAttribute('aria-pressed',String(b.dataset.panel===next));
  for(const name of Object.keys(names))$(name).hidden=name!==panel;
  $('visual').hidden=!visual();$('marks').hidden=!visual()||!$('marks').childElementCount;
  $('bounds').hidden=visual();
  document.body.dataset.panel=panel;
  if(!ready)return;
  if(next==='story')strip();
  if(visual())draw();
  sync(true);
 }
 for(const button of panels)button.onclick=()=>go(button.dataset.panel);
 function jump(n){
  if(!ready)return;
  stopPreview();video.pause();
  const f=Math.min(clip.total-1,Math.max(0,n));
  video.currentTime=Math.min(video.duration,f/clip.fps+.00001);
  sync();if(visual())draw();
 }
 function sync(force=false){
  if(!ready)return;
  const f=frame(),i=index();
  $('headTime').textContent=clock(video.currentTime)+' / '+clock(video.duration);$('scrub').value=f;timeline.update(f);
  if(i<0)return;
  if(panel==='story'){
   $('setKey').disabled=rows[i].key===f;$('split').disabled=f<=rows[i].a||f>=rows[i].b-1;
   $('join').disabled=i===rows.length-1;
   if(i!==active||force){
    active=i;
    $('noteLabel').textContent=tr('Sequenz ','Shot ')+n2(i+1)+' / '+time(rows[i].a)+' – '+time(rows[i].b);
    $('note').value=rows[i].note;
    const strip=$('strip');
    [...strip.children].forEach((el,k)=>el.classList.toggle('selected',k===i));
    const b=strip.children[i];
    if(b&&(b.offsetLeft+b.offsetWidth>strip.scrollLeft+strip.clientWidth||b.offsetLeft<strip.scrollLeft))strip.scrollLeft=b.offsetLeft-10;
   }
  }
 }
 video.addEventListener('seeked',()=>{sync();if(visual())draw()});
 video.addEventListener('timeupdate',()=>sync());
 video.addEventListener('play',()=>{if(visual())go('mix');function tick(){if(!video.paused){sync();requestAnimationFrame(tick)}}tick()});
 $('scrub').oninput=e=>jump(+e.target.value);
 $('earlier').onclick=()=>jump(frame()-1);$('later').onclick=()=>jump(frame()+1);
 document.addEventListener('keydown',e=>{
  if(!ready||e.defaultPrevented||e.metaKey||e.altKey||e.ctrlKey||document.querySelector('dialog[open]')||e.target.closest('input,textarea,button,select,[contenteditable],video'))return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();jump(frame()+(e.key==='ArrowLeft'?-1:1))}
 });
 function image(el,w=el.videoWidth,h=el.videoHeight){
  const a=document.createElement('canvas');a.width=w;a.height=h;a.getContext('2d').drawImage(el,0,0,w,h);return a;
 }
 function draw(){
  if(!visual()||!ready||!clip.exact)return;
  if(video.seeking||video.readyState<2){layers.wait();return}
  for(const el of document.querySelectorAll('.visualStep')){
   el.querySelector('span').textContent=time(frame());
   el.firstChild.disabled=index()===0;el.lastChild.disabled=index()===rows.length-1;
  }
  layers.load(panel,image(video),clip,frame()).catch(()=>notify(tr('Bild konnte nicht geladen werden.','Frame could not be loaded.')));
 }
 function sample(f){
  if(thumbnails.has(f))return thumbnails.get(f);
  if(!preview){
   preview=document.createElement('video');preview.muted=true;preview.preload='auto';
   reader=once(preview,'loadeddata');preview.src=media;
  }
  const gen=version,el=preview,t=(f+.2)/clip.fps;
  const job=reader.then(async()=>{
   if(gen!==version)return;
   if(Math.abs(el.currentTime-t)>.00001){const done=once(el,'seeked');el.currentTime=t;await done}
   if(gen===version)return image(el,198,352).toDataURL('image/jpeg',.9);
  });
  reader=job.catch(()=>{});thumbnails.set(f,job);return job;
 }
 function strip(){
  const holder=$('strip');holder.replaceChildren();
  $('shotsCount').textContent=rows.length+tr(' Sequenzen',' shots');$('undo').disabled=!history.length;
  rows.forEach((r,i)=>{
   const b=document.createElement('button');const img=new Image();img.alt=n2(i+1);
   b.append(img,time(r.key));b.onclick=()=>jump(r.key);holder.append(b);
   sample(r.key).then(src=>{if(src)img.src=src}).catch(()=>{});
  });
  sync(true);
 }
 function save(){
  try{localStorage.setItem(key(),JSON.stringify({total:clip.total,fps:clip.fps,rows}))}catch{notify(tr('Lokales Speichern fehlgeschlagen.','Unable to save locally.'))}
 }
 function change(fn){
  video.pause();history.push(structuredClone(rows));if(history.length>50)history.shift();fn(rows[index()],frame());save();strip();timeline.refresh(rows);
 }
 $('setKey').onclick=()=>change((r,f)=>r.key=f);
 $('split').onclick=()=>change((r,f)=>{rows.splice(index()+1,0,{a:f,b:r.b,key:f,note:''});r.b=f;if(r.key>=f)r.key=Math.floor((r.a+r.b-1)/2)});
 $('join').onclick=()=>change(r=>{const after=rows.splice(index()+1,1)[0];r.b=after.b;r.note=[r.note,after.note].filter(Boolean).join('\n')});
 $('undo').onclick=()=>{if(history.length){rows=history.pop();save();strip();timeline.refresh(rows)}};
 $('note').oninput=e=>{rows[index()].note=e.target.value;save()};
 $('note').onfocus=()=>video.pause();
 $('snapshot').onclick=()=>png(image(video),'Frame');
 $('backFilm').onclick=()=>go('story');
 $('storyExport').onclick=async()=>{
  const gen=version,shots=structuredClone(rows),urls=await Promise.all(shots.map(s=>sample(s.key)));
  if(gen!==version)return;
  const html='<meta charset=utf-8><title>Reel Tool</title><style>body{font:16px system-ui}td{padding:10px;vertical-align:top;white-space:pre-wrap}</style><h2>'+escape(clip.name)+'</h2><table>'+shots.map((s,i)=>'<tr><td>'+time(s.a)+' – '+time(s.b)+'</td><td><img width="145" src="'+urls[i]+'"><br>'+time(s.key)+'</td><td>'+escape(s.note)+'</td></tr>').join('')+'</table>';
  download(new Blob([html],{type:'text/html'}),clip.id+'-Film.html');
 };
 return {open,clear,status,speech,audio:receiveAudio};
}
