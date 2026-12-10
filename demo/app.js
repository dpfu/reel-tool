import { decodeAudio } from './vendor/earshot/decode.js';
import { acceptOpenEdits, clock, clearResult, currentRecord, showResult, updatePosition } from './transcript.js';
import { openSlot, saveSlot } from './local-save.js';
import { stopPreview } from './passage.js';

const $ = id => document.getElementById(id);
const video = $('video');
const source = document.querySelector('.source');
let file, url, worker, engine, result, busy = false, revision = 0, selection = 0;
const maxBytes = 128 * 1024 * 1024;
let slot, checking = false, saveFailed = false;

const info = $('asr-info');
const infoKey = 'reel-tool:asr-info:v1';
let infoSeen = false;
try {
  infoSeen = localStorage.getItem(infoKey) === 'ok';
} catch { /* The dialog also works when browser storage is unavailable. */ }
const secure = window.isSecureContext;
$('landing').hidden = !secure;
$('local-start').hidden = secure;
if (secure && !infoSeen) info.showModal();
let infoTrigger;
$('about').onclick = () => {
  infoTrigger = $('about');
  info.returnValue = '';
  info.showModal();
};
info.addEventListener('close', () => {
  if (info.returnValue === 'ok') {
    try { localStorage.setItem(infoKey, 'ok'); } catch { /* Dismiss for this visit. */ }
  }
  (infoTrigger || $('browse')).focus({ preventScroll: true });
});

function storageStatus(text, error = false) {
  $('storage-status').textContent = text;
  $('storage-status').classList.toggle('error', error);
}

function saveResult(data, edited) {
  result = data;
  try {
    saveSlot(slot, data, edited);
    saveFailed = false;
    storageStatus('Lokal gesichert');
  } catch (error) {
    saveFailed = true;
    storageStatus((error.name === 'QuotaExceededError' ? 'Browserspeicher voll.' :
      error.name === 'Error' ? error.message : 'Lokales Sichern fehlgeschlagen.') + ' Bitte JSON speichern.', true);
  }
}

function endWorker() {
  worker?.terminate();
  worker = null;
  engine = null;
}

function controls(edit = false) {
  source.classList.toggle('has-result', !!result);
  $('run').hidden = !busy;
  $('form').hidden = busy || (!!result && !edit);
  $('result').hidden = !result || busy || edit;
  $('settings').hidden = !result || busy;
  $('settings').textContent = edit ? 'Zurück zum ASR-Transkript' : 'Sprache erneut erkennen';
  $('tool-title').textContent = result && !edit && !busy ? 'ASR-Transkript' : 'Sprache erkennen';
}

function limit() {
  if (file?.size > maxBytes) return 'Spracherkennung bis 128 MiB. Bitte einen kleineren Clip wählen.';
  if (Number.isFinite(video.duration) && video.duration > 120) return 'Spracherkennung bis zwei Minuten. Bitte einen kürzeren Clip wählen.';
  return '';
}

async function loadFile(next, language = 'de') {
  if (!next) return;
  selection++;
  if (!/^(video|audio)\//.test(next.type) && !/\.(mp4|mov|m4v|webm|mkv|mp3|wav|m4a|ogg|flac|aac)$/i.test(next.name)) {
    $(file ? 'media-message' : 'landing-message').textContent = 'Bitte eine Video- oder Audiodatei wählen.';
    return;
  }
  acceptOpenEdits();
  if (saveFailed && !confirm('Diese Fassung ist im Browser nicht gesichert. Video trotzdem wechseln?')) return;
  const run = ++revision;
  slot = null;
  saveFailed = false;
  storageStatus('');
  if (busy) endWorker();
  busy = false;
  result = null;
  video.pause();
  clearResult();
  const old = url;
  setLargePreview(false);
  file = next;
  url = URL.createObjectURL(next);
  video.src = url;
  if (old) URL.revokeObjectURL(old);
  $('position').textContent = clock(0);
  $('language').value = language;
  $('speed').value = '1';
  $('filename').textContent = next.name;
  $('filename').title = next.name;
  $('filemeta').textContent = fileSize();
  $('media-message').textContent = '';
  $('landing-message').textContent = '';
  $('run-message').textContent = next.size > maxBytes ? limit() : '';
  checking = next.size <= maxBytes;
  $('transcribe').disabled = true;
  $('landing').hidden = true;
  $('workspace').hidden = false;
  $('replace').hidden = false;
  controls();
  $('filename').focus();
  if (!checking) return;
  try {
    const opened = await openSlot(next);
    if (run !== revision) return;
    slot = opened;
    if (slot.invalid) $('run-message').textContent = 'Lokale Fassung unlesbar. Eine neue Erkennung ersetzt sie.';
    if (slot.saved) {
      result = slot.saved.result;
      result.source = { ...result.source, name: next.name };
      $('language').value = result.language === 'auto' ? '' : result.language;
      controls();
      showResult(result, saveResult, slot.saved.edited);
      storageStatus('Lokale Fassung geöffnet');
      slot.saved = null;
    }
  } catch {
    if (run === revision) $('run-message').textContent = 'Lokale Fassung nicht verfügbar. Ein neues Ergebnis lässt sich als Datei sichern.';
  } finally {
    if (run === revision) {
      checking = false;
      $('transcribe').disabled = !!limit();
      if (document.activeElement === $('filename') && result) {
        document.querySelector('[data-view="table"]').focus({ preventScroll: true });
      } else if (document.activeElement === $('filename') && !$('transcribe').disabled) {
        $('transcribe').focus({ preventScroll: true });
      }
    }
  }
}

function fileSize() {
  return (file.size / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB';
}

async function example(path, name, language) {
  const request = ++selection;
  $('landing-message').textContent = 'Beispiel wird geöffnet …';
  try {
    const response = await fetch('./assets/' + path);
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    if (request === selection) loadFile(new File([blob], name, { type: 'video/mp4' }), language);
  } catch {
    if (request === selection) $('landing-message').textContent = 'Beispiel fehlt. Bitte eine Datei auswählen.';
  }
}

function stopRun(message) {
  revision++;
  endWorker();
  busy = false;
  $('partial').textContent = '';
  controls();
  $('run-message').textContent = message;
  (result ? $('settings') : $('transcribe')).focus();
}

function onMessage(data) {
  switch (data.type) {
    case 'loading':
      $('status').textContent = 'Modell wird geladen …';
      break;
    case 'progress':
      if (data.total > 0) $('progress').value = 100 * data.got / data.total;
      break;
    case 'ready':
      engine = data.info;
      $('status').textContent = 'Sprache wird erkannt …';
      $('progress').removeAttribute('value');
      break;
    case 'partial':
      $('partial').textContent = data.text;
      break;
    case 'segment':
      $('progress').value = 100 * data.done / data.duration;
      break;
    case 'result': {
      const { segments, elapsed, duration } = data;
      const words = segments.flatMap(s => s.words || []);
      result = {
        schema: 'reel-tool/asr/v1', source: { name: file.name, size: file.size, duration },
        model: 'rjwittams/cohere-transcribe-2-nano-onnx-q4', mode: 'verbatim', language: $('language').value || 'auto',
        engine, elapsed, text: segments.map(s => s.text).join(' '), words, segments
      };
      busy = false;
      controls();
      showResult(result, saveResult);
      saveResult(currentRecord(), false);
      $('partial').textContent = '';
      document.querySelector('[data-view="table"]').focus({ preventScroll: true });
      window.dispatchEvent(new CustomEvent('reeltool:complete', { detail: { words: words.length, elapsed } }));
      break;
    }
    case 'error':
      console.error(data.message);
      stopRun('Spracherkennung fehlgeschlagen. ' + (data.message || '').split('\n')[0]);
      break;
  }
}

$('form').onsubmit = async event => {
  event.preventDefault();
  if (busy || checking || !file) return;
  const problem = limit();
  if (problem) { $('run-message').textContent = problem; return; }
  const run = ++revision;
  busy = true;
  controls();
  $('status').textContent = 'Audiospur wird gelesen …';
  $('partial').textContent = '';
  $('run-message').textContent = '';
  $('progress').removeAttribute('value');
  $('cancel').focus({ preventScroll: true });
  try {
    const audio = await decodeAudio(file);
    if (run !== revision) return;
    if (!audio.length || audio.length > 120 * 16000) { stopRun('Eine Audiospur mit höchstens zwei Minuten wird benötigt.'); return; }
    if (!worker) worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { if (run === revision && busy) onMessage(data); };
    worker.onerror = event => {
      if (run === revision && busy) stopRun('Spracherkennung fehlgeschlagen. ' + (event.message || 'Das lokale Modell konnte nicht starten.'));
    };
    $('status').textContent = engine ? 'Sprache wird erkannt …' : 'Modell wird geladen …';
    worker.postMessage({ audio, language: $('language').value }, [audio.buffer]);
  } catch (error) {
    if (run === revision) {
      console.error(error);
      stopRun('Die Audiospur konnte nicht verarbeitet werden. Bitte eine MP4 mit abspielbarer Audiospur wählen.');
    }
  }
};

$('settings').onclick = () => {
  const edit = $('form').hidden;
  if (edit) { acceptOpenEdits(); stopPreview(); }
  controls(edit);
  if (edit) $('language').focus();
};
$('cancel').onclick = () => stopRun('Spracherkennung abgebrochen.');
$('browse').onclick = $('replace').onclick = () => $('file').click();
$('file').onchange = () => { loadFile($('file').files[0]); $('file').value = ''; };
$('demo').onclick = () => example('demo.mp4', 'Fleurs.mp4', 'en');


for (const name of ['dragenter', 'dragover']) document.addEventListener(name, e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  if (info.open || !secure) { e.dataTransfer.dropEffect = 'none'; return; }
  e.dataTransfer.dropEffect = 'copy';
  document.body.classList.add('drag');
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
document.addEventListener('drop', e => {
  document.body.classList.remove('drag');
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  if (info.open || !secure) return;
  loadFile(e.dataTransfer.files[0]);
});

video.onloadedmetadata = () => {
  const duration = Number.isFinite(video.duration) ? clock(video.duration) + ' · ' : '';
  $('filemeta').textContent = duration + fileSize();
  const problem = limit();
  $('transcribe').disabled = checking || !!problem;
  if (problem) $('run-message').textContent = problem;
  video.playbackRate = Number($('speed').value);
};
video.onerror = () => { $('media-message').textContent = 'Der Browser kann dieses Medium nicht abspielen.'; };
video.ontimeupdate = video.onseeked = updatePosition;
$('back').onclick = () => { if (video.readyState) video.currentTime = Math.max(0, video.currentTime - 2); };
$('forward').onclick = () => { if (video.readyState) video.currentTime = Math.min(video.duration, video.currentTime + 2); };
$('speed').onchange = () => { video.playbackRate = Number($('speed').value); };
window.addEventListener('beforeunload', e => {
  acceptOpenEdits();
  if (saveFailed) { e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || !file || e.target.closest('input, select, button, textarea, video, a, summary')) return;
  e.preventDefault();
  toggleVideo();
});

function toggleVideo() {
  if (video.paused) video.play().catch(() => { $('media-message').textContent = 'Wiedergabe nicht möglich.'; });
  else video.pause();
}
$('toggle-play').onclick = toggleVideo;
for (const name of ['play', 'pause', 'emptied']) video.addEventListener(name, () => {
  const button = $('toggle-play');
  button.classList.toggle('playing', !video.paused);
  button.title = video.paused ? 'Video abspielen' : 'Video pausieren';
  button.setAttribute('aria-label', button.title);
});

function setLargePreview(large) {
  source.classList.toggle('large-preview', large);
  const button = $('toggle-size');
  button.setAttribute('aria-expanded', String(large));
  button.title = large ? 'Video verkleinern' : 'Video vergrößern';
  button.setAttribute('aria-label', button.title);
}
$('toggle-size').onclick = () => setLargePreview(!source.classList.contains('large-preview'));
