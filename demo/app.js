import {studio} from './studio.js';
import { bind, clock, fileSize, initLanguage, label, t } from './i18n.js';
import { decodeAudio } from './vendor/earshot/decode.js';
import { acceptOpenEdits, clearResult, currentRecord, showResult, showStillControls, updatePosition } from './transcript.js';
import { fileKey, openSlot, saveSlot } from './local-save.js';
import { stopPreview } from './passage.js';

import { rememberReel } from './recent-reels.js';
import { initLibrary } from './library.js';

initLanguage();
const $ = id => document.getElementById(id);
const video = $('video');
const source = document.querySelector('.source');
const hub=studio({video,acceptOpenEdits,stopPreview});
let corrected=false;
let file, url, worker, engine, result, busy = false, revision = 0;
const maxBytes = 128 * 1024 * 1024;
let slot, checking = false, saveFailed = false;

function storageStatus(text, error = false) {
  bind($('storage-status'), text);
  $('storage-status').classList.toggle('error', error);
}

function saveResult(data, edited) {
  result = data;corrected=edited;hub.speech(data,edited);
  try {
    saveSlot(slot, data, edited);
    saveFailed = false;
    storageStatus('saved');
  } catch (error) {
    saveFailed = true;
    storageStatus(error.name === 'QuotaExceededError' ? 'quota' :
      error.name === 'SaveConflict' ? 'conflict' : 'saveFailed', true);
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
  showStillControls();
  $('settings').hidden = !result || busy;
  bind($('settings'), edit ? 'backTranscript' : 'again');
  bind($('tool-title'), result && !edit && !busy ? 'transcript' : 'transcribe');
}

function limit() {
  if (file?.size > maxBytes) return 'tooLarge';
  if (Number.isFinite(video.duration) && video.duration > 120) return 'tooLong';
  return '';
}

let fileChoice = 0, pendingOpen = Promise.resolve();
function openFile(next, options) {
  pendingOpen = loadFile(next, options);
  return pendingOpen;
}

async function loadFile(next, {cached, expected} = {}) {
  if (!next) return;
  const choice = ++fileChoice;
  let key;
  if (expected) {
    try { key = await fileKey(next); } catch { bind($('landing-message'), 'readFailed'); return; }
    if (choice !== fileChoice) return;
    if (key !== expected.key) {
      bind($('landing-message'), () => t('original', { name: expected.name }));
      return;
    }
  }
  if (!/^(video|audio)\//.test(next.type) && !/\.(mp4|mov|m4v|webm|mkv|mp3|wav|m4a|ogg|flac|aac)$/i.test(next.name)) {
    bind($(file ? 'media-message' : 'landing-message'), 'chooseMedia');
    return;
  }
  if (!acceptOpenEdits()) return;
  if (saveFailed && !confirm(t('unsaved'))) return;
  const run = ++revision;
  slot = null;
  saveFailed = false;
  storageStatus('');
  if (busy) endWorker();
  busy = false;
  hub.clear();corrected=false;result = null;
  video.pause();
  clearResult();
  const old = url;
  setLargePreview(false);
  file = next;
  url = URL.createObjectURL(next);
  video.src = url;
  if (old) URL.revokeObjectURL(old);
  bind($('position'), () => clock(video.currentTime));
  $('language').value = '';
  $('speed').value = '1';
  $('filename').textContent = next.name;
  $('filename').title = next.name;
  bind($('filemeta'), () => fileSize(file.size));
  bind($('media-message'), '');
  bind($('landing-message'), '');
  bind($('run-message'), next.size > maxBytes ? limit() : '');
  checking = true;
  bind($('library-message'), '');
  $('transcribe').disabled = true;
  $('landing').hidden = true;
  $('workspace').hidden = false;
  $('replace').hidden = false;
  controls();
  $('filename').focus({preventScroll:true});
  $('filename').blur();
  try {
    let opened;
    if (cached) opened = cached.slot;
    else {
      key ??= await fileKey(next);
      if (run !== revision) return;
      try { opened = await rememberReel(key, next); }
      catch (error) {
        if (run !== revision) return;
        bind($('library-message'), error.name === 'QuotaExceededError'
          ? 'quotaVideo'
          : 'saveVideo');
        opened = openSlot(key, next.size, false);
      }
    }
    if (run !== revision) return;
    if (!opened) throw new Error();
    slot = opened;
    if (slot.invalid) bind($('run-message'), 'invalid');
    if (slot.saved) {
      result = slot.saved.result;corrected=slot.saved.edited;
      result.source = { ...result.source, name: next.name };
      $('language').value = result.language === 'auto' ? '' : result.language;
      controls();
      showResult(result, saveResult, slot.saved.edited, file);
      storageStatus('opened');
      slot.saved = null;
    }
  } catch {
    if (run === revision) bind($('run-message'), 'unavailable');
  } finally {
    if (run === revision) {
      checking = false;
      const allow=!limit()&&!slot?.invalid&&!!slot;
      hub.open(file,url,slot?.key,result,corrected,allow);
      if(allow&&!result)$('form').requestSubmit();
      $('transcribe').disabled = !!limit();
      if (document.activeElement === $('filename') && result) {
        document.querySelector('[data-view="table"]').focus({ preventScroll: true });
      } else if (document.activeElement === $('filename') && !$('transcribe').disabled) {
        $('transcribe').focus({ preventScroll: true });
      }
    }
  }
}

function stopRun(message) {
  revision++;
  endWorker();hub.status('stopped');
  busy = false;
  $('partial').textContent = '';
  controls();
  bind($('run-message'), message);
  (result ? $('settings') : $('transcribe')).focus();
}

function onMessage(data) {
  switch (data.type) {
    case 'loading':
      bind($('status'), 'loading');
      break;
    case 'progress':
      if (data.total > 0) $('progress').value = 100 * data.got / data.total;
      break;
    case 'ready':
      engine = data.info;
      bind($('status'), 'running');
      $('progress').removeAttribute('value');
      break;
    case 'partial':
      $('partial').textContent = data.text;
      break;
    case 'segment':
      $('progress').value = 100 * data.done / data.duration;
      break;
    case 'result': {
      const previous = result && currentRecord();
      const { segments, elapsed, duration } = data;
      const words = segments.flatMap(s => s.words || []);
      result = {
        schema: 'reel-tool/asr/v1', stills: previous?.stills ?? [], stillWordTimes: previous?.stillWordTimes ?? {},
        stillCrops: previous?.stillCrops ?? {}, source: { name: file.name, size: file.size, duration },
        model: 'rjwittams/cohere-transcribe-2-nano-onnx-q4', mode: 'verbatim', language: $('language').value || 'auto',
        engine, elapsed, text: segments.map(s => s.text).join(' '), words, segments
      };
      busy = false;
      controls();
      showResult(result, saveResult, false, file);
      saveResult(currentRecord(), false);
      $('partial').textContent = '';
      if(!$('tool').hidden)document.querySelector('[data-view="table"]').focus({ preventScroll: true });
      window.dispatchEvent(new CustomEvent('reeltool:complete', { detail: { words: words.length, elapsed } }));
      break;
    }
    case 'error':
      console.error(data.message);
      stopRun('failed');
      break;
  }
}

$('form').onsubmit = async event => {
  event.preventDefault();
  if (busy || checking || !file) return;
  const problem = limit();
  if (problem) { bind($('run-message'), problem); return; }
  if (corrected && !confirm(document.documentElement.lang==='de'?'Die neue Spracherkennung ersetzt deine korrigierte Fassung. Fortfahren?':'Replace your corrected transcript with a new recognition?')) return;
  const run = ++revision;
  busy = true;hub.status('running');
  $('partial').lang = $('language').value;
  controls();
  bind($('status'), 'decoding');
  $('partial').textContent = '';
  bind($('run-message'), '');
  $('progress').removeAttribute('value');
  $('cancel').focus({ preventScroll: true });
  try {
    const audio = await decodeAudio(file);
    if(run===revision)hub.audio(audio);
    if (run !== revision) return;
    if (!audio.length || audio.length > 120 * 16000) { stopRun('audioLength'); return; }
    if (!worker) worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { if (run === revision && busy) onMessage(data); };
    worker.onerror = () => {
      if (run === revision && busy) stopRun('modelFailed');
    };
    bind($('status'), engine ? 'running' : 'loading');
    worker.postMessage({ audio, language: $('language').value }, [audio.buffer]);
  } catch (error) {
    if (run === revision) {
      console.error(error);
      stopRun('audioFailed');
    }
  }
};

$('settings').onclick = () => {
  const edit = $('form').hidden;
  if (edit) { if (!acceptOpenEdits()) return; stopPreview(); }
  controls(edit);
  if (edit) $('language').focus();
};
$('cancel').onclick = () => stopRun('cancelled');
let expectedFile;
function browse(entry) {
  expectedFile = entry;
  $('file').click();
}
$('browse').onclick = () => browse();
$('file').onchange = () => {
  openFile($('file').files[0], {expected:expectedFile});
  expectedFile = undefined;
  $('file').value = '';
};
$('file').oncancel = () => { expectedFile = undefined; };
async function home() {
  await pendingOpen;
  if(acceptOpenEdits()){video.pause();location.assign(document.querySelector('.brand').href)}
}
$('replace').onclick = home;
document.querySelector('.brand').addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  home();
});
initLibrary(openFile, browse);

for (const name of ['dragenter', 'dragover']) document.addEventListener(name, e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  if (document.querySelector('dialog[open]')) { e.dataTransfer.dropEffect = 'none'; return; }
  e.dataTransfer.dropEffect = 'copy';
  document.body.classList.add('drag');
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
document.addEventListener('drop', e => {
  document.body.classList.remove('drag');
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  if (document.querySelector('dialog[open]')) return;
  openFile(e.dataTransfer.files[0]);
});

video.onloadedmetadata = () => {
  bind($('filemeta'), () => {
    const duration = Number.isFinite(video.duration) ? clock(video.duration) + ' / ' : '';
    return duration + fileSize(file.size);
  });
  const problem = limit();
  $('transcribe').disabled = checking || !!problem;
  if (problem) bind($('run-message'), problem);
  video.playbackRate = Number($('speed').value);
};
video.onerror = () => { bind($('media-message'), 'unsupported'); };
video.ontimeupdate = video.onseeked = updatePosition;
$('back').onclick = () => { if (video.readyState) video.currentTime = Math.max(0, video.currentTime - 2); };
$('forward').onclick = () => { if (video.readyState) video.currentTime = Math.min(video.duration, video.currentTime + 2); };
$('speed').onchange = () => { video.playbackRate = Number($('speed').value); };
window.addEventListener('beforeunload', e => {
  if (!acceptOpenEdits() || saveFailed) { e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('keydown', e => {
  if (e.target.isContentEditable)return;
  if (e.code !== 'Space' || document.querySelector('dialog[open]') || !file || e.target.closest('input, select, button, textarea, video, a, summary')) return;
  e.preventDefault();
  toggleVideo();
});

function toggleVideo() {
  if (video.paused) video.play().catch(() => { bind($('media-message'), 'playFailed'); });
  else video.pause();
}
$('toggle-play').onclick = toggleVideo;
for (const name of ['play', 'pause', 'emptied']) video.addEventListener(name, () => {
  const button = $('toggle-play');
  button.classList.toggle('playing', !video.paused);
  label(button, video.paused ? 'play' : 'pauseVideo');
});

function setLargePreview(large) {
  source.classList.toggle('large-preview', large);
  const button = $('toggle-size');
  button.setAttribute('aria-expanded', String(large));
  label(button, large ? 'shrink' : 'enlarge');
}
$('toggle-size').onclick = () => setLargePreview(!source.classList.contains('large-preview'));
