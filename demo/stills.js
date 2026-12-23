import { bind, t } from './i18n.js';
import {createCropEditor, normalizeCrop, cropPixels} from './crop.js';

// Use half-open word intervals. Rounding to microseconds removes differences
// such as 0.32 versus 0.32000000000000006 at chunk and frame boundaries.
const ticks = seconds => Math.round(seconds * 1e6);
export function locateStill(rows, time, duration) {
  const at = ticks(time);
  let before, after, inside;
  for (const row of rows) {
    for (const [offset, word] of row.words.entries()) {
      const start = ticks(word.start), end = ticks(word.end);
      const entry = {key: 'row-' + row.first, word, index: row.first + offset, row};
      if (start <= at && at < end && (!inside || start >= ticks(inside.word.start))) inside = entry;
      if (end <= at && (!before || end >= ticks(before.word.end))) before = entry;
      if (start > at && (!after || start < ticks(after.word.start))) after = entry;
    }
  }
  if (inside) return inside;
  const start = before?.word.end ?? 0, end = after?.word.start ?? duration;
  const gap = {key: 'gap-' + ticks(start) + '-' + ticks(end), start, end};
  if (!before && !after) return gap;
  // At equal distance prefer the upcoming word.
  const nearest = after && (!before || ticks(end) - at <= at - ticks(start)) ? after : before;
  return {...nearest, gap};
}

export function assignStills(rows, times, duration, wordTimes = {}, crops = {}) {
  const pictures = new Map(), oldGaps = [];
  for (const time of times) {
    if (!Number.isFinite(time) || time < 0 || time > duration) continue;
    const wordTime = wordTimes?.[time];
    const pinned = Number.isFinite(wordTime) && wordTime >= 0 && wordTime <= duration;
    const anchor = locateStill(rows, pinned ? wordTime : time, duration);
    const picture = {...anchor, time};
    if (!pinned && anchor.gap) oldGaps.push(picture);
    else pictures.set(anchor.key, picture);
  }
  // Old saves could hold a separate image between two words of the same
  // passage. Keep that image available if another one already owns the row.
  for (const picture of oldGaps.reverse()) {
    if (pictures.has(picture.key)) pictures.set(picture.gap.key, {...picture.gap, time:picture.time});
    else pictures.set(picture.key, picture);
  }
  // Associate crops only after resolving passage collisions, including old pauses.
  for (const picture of pictures.values()) {
    const area = normalizeCrop(crops?.[picture.time]);
    if (area) picture.crop = area;
  }
  return pictures;
}

function waitFor(element, event) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      for (const name of [event, 'error', 'abort']) element.removeEventListener(name, settle);
    };
    const settle = e => { cleanup(); e?.type === event ? resolve() : reject(new Error('Das Videobild ist nicht verfügbar.')); };
    const timer = setTimeout(settle, 6000);
    for (const name of [event, 'error', 'abort']) element.addEventListener(name, settle);
  });
}

// A separate decoder lets us rebuild images from local video while the player
// continues. Jobs share one decoder and are invalidated when the source changes.
class FrameReader {
  constructor(url, file) {
    this.timeline = this.openTimeline(file);
    this.video = document.createElement('video');
    this.video.muted = this.video.playsInline = true;
    this.video.preload = 'auto';
    this.queue = waitFor(this.video, 'loadeddata');
    this.queue.catch(() => {});
    this.video.src = url;
    this.cache = new Map();
  }
  async openTimeline(file) {
    // Paused Firefox videos can report the seek target as the displayed PTS.
    // Ask the container for the sample at that instant, including VFR media.
    try {
      const {Input, BlobSource, MP4, QTFF, WEBM, MATROSKA, EncodedPacketSink} =
        await import('./vendor/mediabunny/mediabunny.min.mjs');
      if (this.closed) return null;
      this.input = new Input({source:new BlobSource(file), formats:[MP4, QTFF, WEBM, MATROSKA]});
      const track = await this.input.getPrimaryVideoTrack();
      return track && new EncodedPacketSink(track);
    } catch { return null; } // Other playable formats can use native frame timing.
  }
  close() {
    this.closed = true;
    this.input?.dispose();
    this.video.removeAttribute('src');
    this.video.load();
    this.cache.clear();
  }
  async exactTime(time) {
    const timeline = await this.timeline;
    const packet = timeline && await timeline.getPacket(time + .0000001, {metadataOnly:true});
    return packet && Number.isFinite(packet.timestamp) ? Math.max(0, packet.timestamp) : null;
  }
  async decode(time, full, crop) {
    const v = this.video;
    if (this.closed || !v.videoWidth) throw new Error('Das Video ist nicht verfügbar.');
    // Seek a fraction into the requested instant to avoid binary rounding
    // sending an exact PTS to the preceding video sample.
    const exact = await this.exactTime(time);
    const seek = Math.min((exact ?? time) + .000001, v.duration);
    let stamp = exact ?? time;
    if (v.currentTime !== seek || this.lastTime == null) {
      let callback, settled;
      const frame = new Promise(resolve => {
        settled = resolve;
        if (exact === null && v.requestVideoFrameCallback) callback = v.requestVideoFrameCallback((_, meta) => resolve(meta.mediaTime));
        else resolve(null);
      });
      try {
        const ready = waitFor(v, 'seeked');
        v.currentTime = seek;
        await ready;
        const timer = setTimeout(() => settled(null), 120);
        const pts = await frame;
        clearTimeout(timer);
        if (Number.isFinite(pts)) stamp = pts;
        else if (exact === null && typeof VideoFrame === 'function') {
          const image = new VideoFrame(v);
          try { if (Number.isFinite(image.timestamp)) stamp = image.timestamp / 1e6; }
          finally { image.close(); }
        }
        this.lastTime = stamp;
      } finally { if (callback != null) v.cancelVideoFrameCallback(callback); }
    } else stamp = this.lastTime;
    if (this.closed) throw new Error('Video gewechselt.');
    // Sample the original video before resizing. No pixels outside the crop
    // are embedded in the transcript or its exported images.
    const {x, y, width, height} = cropPixels(crop, v.videoWidth, v.videoHeight);
    const scale = full ? 1 : Math.min(1, 960 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(v, x, y, width, height, 0, 0, canvas.width, canvas.height);
    return { time: stamp, src: canvas.toDataURL(full ? 'image/png' : 'image/jpeg', .88) };
  }
  read(time, crop, full = false) {
    const key = crop ? time + ':' + JSON.stringify(crop) : time;
    if (!full && this.cache.has(key)) return this.cache.get(key);
    const job = this.queue.then(() => this.decode(time, full, crop));
    this.queue = job.catch(() => {});
    if (!full) {
      this.cache.set(key, job);
      if (this.cache.size > 48) this.cache.delete(this.cache.keys().next().value);
      job.catch(() => this.cache.delete(key));
    }
    return job;
  }
}

const $ = id => document.getElementById(id);
export function createStills(video, clock, change, seek) {
  let file, rows = [], duration = 0, times = [], pictures = new Map(), reader, available = false;
  let wordTimes = {}, crops = {}, selection;
  let editorTime, draft, draftVersion = 0, capturing = false, displayed;
  const dialog = $('still-dialog'), range = $('still-at'), size = $('still-size');
  const cropEditor = createCropEditor(dialog);
  const message = text => bind($('still-status'), text);
  const caption = a => a.word ? t('quote', { word: a.word.text }) : t('gap');
  const anchor = time => locateStill(rows, time, duration);
  function selectAt(wordTime, position = wordTime) {
    selection = {wordTime, position};
  }
  const selectedAt = position => video.paused && selection && Math.abs(selection.position - position) < .002
    ? selection.wordTime : undefined;
  video.addEventListener('play', () => { selection = undefined; });
  const decoder = () => reader ||= new FrameReader(video.currentSrc || video.src, file);
  if (video.requestVideoFrameCallback) {
    const observe = (_, frame) => { displayed = frame.mediaTime; video.requestVideoFrameCallback(observe); };
    video.requestVideoFrameCallback(observe);
  }
  const position = () => Math.min(duration, !video.paused && !video.seeking && Number.isFinite(displayed) ? displayed : video.currentTime);
  function enable(show) {
    available = show;
    $('capture-still').hidden = !show || !video.videoWidth;
    $('still-size-label').hidden = !show || !video.videoWidth;
    refresh();
  }
  let resolvedAt, pausedTime;
  video.addEventListener('seeking', () => {
    displayed = resolvedAt = pausedTime = undefined;
    if (selectedAt(video.currentTime) === undefined) selection = undefined;
  });
  function refresh() {
    const capture = $('capture-still');
    if (!available) return;
    capture.hidden = $('still-size-label').hidden = !video.videoWidth;
    capture.disabled = capturing || video.seeking || video.readyState < 2;
    const at = position();
    if (video.paused && video.readyState >= 2 && !video.seeking && video.videoWidth && resolvedAt !== at) {
      resolvedAt = at; pausedTime = undefined;
      const source = decoder();
      source.exactTime(at).then(pts => {
        if (reader !== source || resolvedAt !== at) return;
        pausedTime = pts ?? at;
        refresh();
      }).catch(() => { if (reader === source && resolvedAt === at) { pausedTime = at; refresh(); } });
    }
    if (video.paused && resolvedAt === at && pausedTime === undefined) capture.disabled = true;
    const frameTime = video.paused && resolvedAt === at ? pausedTime ?? at : at;
    const target = anchor(selectedAt(at) ?? frameTime);
    bind(capture, pictures.has(target.key) ? 'replaceFrame' : 'capture');
  }
  for (const name of ['loadeddata','seeking','seeked','timeupdate','resize']) video.addEventListener(name, refresh);
  function useRows(next, stored, length, anchors = wordTimes, areas = crops) {
    rows = next; duration = length;
    pictures = assignStills(rows, stored, duration, anchors, areas);
    // Keep creation order for resolving collisions after a confirmed text edit.
    const keep = new Set(Array.from(pictures.values(), p => p.time));
    times = [...new Set(stored.filter(t => keep.has(t)))];
    crops = {};
    for (const {time, crop} of pictures.values()) if (crop) crops[time] = crop;
    wordTimes = Object.fromEntries(times.filter(t => Number.isFinite(anchors?.[t])).map(t => [t, anchors[t]]));
  }
  function commit(list, anchors = wordTimes, areas = crops) {
    useRows(rows, list, duration, anchors, areas);
    change();
  }
  function clear() {
    if (dialog.open) dialog.close();
    reader?.close(); reader = null; file = null;
    times = []; wordTimes = {}; crops = {}; selection = undefined; pictures.clear(); rows = []; duration = 0; displayed = resolvedAt = pausedTime = undefined; capturing = false;
    message(''); enable(false);
  }
  $('capture-still').onclick = async () => {
    if (!available || capturing || video.seeking || !video.videoWidth) return;
    capturing = true; refresh();
    const source = decoder(), time = position(), chosen = selectedAt(time);
    try {
      const frame = await source.read(time);
      if (source !== reader || !available) return;
      const a = anchor(chosen ?? frame.time), previous = pictures.get(a.key);
      commit([...times.filter(t => t !== previous?.time && t !== frame.time), frame.time],
        {...wordTimes, [frame.time]: a.word?.start});
      const capturedAt = frame.time;
      message(() => caption(a) + ' ' + clock(capturedAt));
      const target = Array.from($('transcript').querySelectorAll('[data-still]')).find(el => Number(el.dataset.still) === frame.time);
      if (target) {
        const panel = $('transcript'), box = target.getBoundingClientRect(), bounds = panel.getBoundingClientRect();
        if (box.top < bounds.top + 26 || box.bottom > bounds.bottom) panel.scrollTop += box.top - bounds.top - 32;
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const from = video.getBoundingClientRect(), to = target.getBoundingClientRect();
          const ghost = document.createElement('img'); ghost.className = 'still-flight'; ghost.src = frame.src; ghost.alt = '';
          document.body.append(ghost);
          const css = r => ({left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
          const animation = ghost.animate([css(from),css(to)],{duration:320,easing:'ease-out'});
          animation.onfinish = animation.oncancel = () => ghost.remove();
        }
      }
    } catch (e) { if (source === reader) message('noFrame'); }
    finally { if (source === reader) { capturing = false; refresh(); } }
  };
  const panel = $('transcript');
  function imageWidth() {
    const min = 76, max = Math.max(min, panel.clientWidth / 2);
    return Math.round(min + (max - min) * Number(size.value) / 100);
  }
  function displaySize() {
    const width = imageWidth();
    panel.style.setProperty('--still-width', width + 'px');
    bind(size, () => t('pixels', { width }), 'aria-valuetext');
  }
  new ResizeObserver(() => requestAnimationFrame(displaySize)).observe(panel);
  try {
    const stored = localStorage.getItem('reel-studio:still-size');
    if (stored !== null && Number.isFinite(Number(stored))) size.value = stored;
  } catch {}
  displaySize();
  size.oninput = displaySize;
  size.onchange = () => { displaySize(); try { localStorage.setItem('reel-studio:still-size', size.value); } catch {} };
  function frameCell(cell, pic) {
    cell.className = 'still-cell';
    if (!pic) return;
    const group = document.createElement('div'); group.className = 'still';
    const button = document.createElement('button'); button.className = 'still-image'; button.dataset.still = pic.time;
    bind(button, () => t(pic.crop ? 'showCrop' : 'showFrame',
      { caption: caption(pic), time: clock(pic.time) }), 'aria-label');
    const img = document.createElement('img'); img.alt = '';
    const bounds = cropPixels(pic.crop, video.videoWidth || 1, video.videoHeight || 1);
    img.width = bounds.width; img.height = bounds.height;
    button.append(img);
    const source = decoder();
    source.read(pic.time, pic.crop).then(frame => { if (source === reader) img.src = frame.src; })
      .catch(() => { if (source === reader) bind(img, 'noFrame', 'alt'); });
    button.onclick = () => seek(pic);
    const more = document.createElement('button'); more.className = 'still-more'; more.textContent = '⋯';
    bind(more, () => t('frameMenu', { time: clock(pic.time) }), 'aria-label'); more.setAttribute('aria-haspopup','dialog');
    bind(more, 'frameActions', 'title');
    more.onclick = () => open(pic.time);
    group.oncontextmenu = event => { event.preventDefault(); open(pic.time); };
    const note = document.createElement('div'); note.className = 'still-caption';
    if (pic.crop) {
      const label = document.createElement('span'); bind(label, 'cropped');
      note.append(label, ' ');
    }
    const stamp = document.createElement('span'); bind(stamp, () => clock(pic.time));
    note.append(stamp);
    group.append(button, more, note); cell.append(group);
  }
  function previewPassage(a, time) {
    $('crop-time').textContent = clock(time);
    $('crop-passage').textContent = a.row ? clock(a.row.start) + ' – ' + clock(a.row.end) : t('gap');
    const words = $('crop-words');
    words.lang = panel.querySelector(`[data-index="${a.index}"]`)?.closest('[lang]')?.lang || '';
    words.replaceChildren();
    for (const word of a.row?.words || []) {
      if (words.childNodes.length) words.append(' ');
      if (word !== a.word) words.append(word.text);
      else {
        const marker = document.createElement('u');
        marker.textContent = word.text;
        words.append(marker);
      }
    }
  }
  async function preview(time = Number(range.value)) {
    const version = ++draftVersion, source = decoder();
    draft = null;
    $('still-apply').disabled = $('still-download').disabled = true;
    try {
      const frame = await source.read(time);
      if (version !== draftVersion || source !== reader || !dialog.open) return;
      // Preserve the saved key and its word anchor when only the crop changes.
      draft = time === editorTime ? editorTime : frame.time;
      $('still-preview').src = frame.src;
      const a = draft === editorTime ? editingPicture() : anchor(draft), other = pictures.get(a.key);
      previewPassage(a, draft);
      const replace = other && other.time !== editorTime;
      $('still-draft').textContent = clock(draft) + ' ' + caption(a) +
        (replace ? ' / ' + t('replaces', { time: clock(other.time) }) : '');
      $('still-apply').textContent = t(replace ? 'replaceFrame' : 'apply');
      $('still-apply').disabled = $('still-download').disabled = false;
    } catch (e) { if (version === draftVersion) $('still-draft').textContent = t('noFrame'); }
  }
  const editingPicture = () => Array.from(pictures.values()).find(p => p.time === editorTime);
  let timer;
  function open(time) {
    video.pause(); editorTime = time; range.max = duration; range.value = time;
    $('still-preview').removeAttribute('src'); $('still-draft').textContent = clock(time);
    cropEditor.show(crops[time]);
    dialog.showModal(); preview(time);
  }
  range.oninput = () => {
    draft = null; draftVersion++; $('still-apply').disabled = $('still-download').disabled = true;
    clearTimeout(timer); timer = setTimeout(preview, 65);
  };
  dialog.addEventListener('close', () => { clearTimeout(timer); draftVersion++; draft = null; });
  $('still-cancel').onclick = () => dialog.close();
  $('still-apply').onclick = () => {
    if (draft === null) return;
    const time = draft, a = time === editorTime ? editingPicture() : anchor(time);
    dialog.close();
    const area = cropEditor.value();
    const areas = {...crops, [time]: area};
    if (time !== editorTime) {
      const target = pictures.get(a.key);
      commit([...times.filter(t => t !== editorTime && t !== target?.time && t !== time), time],
        {...wordTimes, [time]: a.word?.start}, areas);
    } else if (JSON.stringify(area) !== JSON.stringify(crops[time])) {
      commit(times, wordTimes, areas);
    }
    seek({...a, time}); message(() => t('frameAt', { time: clock(time) }));
  };
  $('still-remove').onclick = () => { dialog.close(); commit(times.filter(t => t !== editorTime)); message('removed'); };
  $('still-download').onclick = async () => {
    const source = decoder(), time = draft;
    if (time === null) return;
    try {
      const area = cropEditor.value();
      const frame = await source.read(time, area, true);
      if (source !== reader || !dialog.open) return;
      const a = document.createElement('a'); a.href = frame.src;
      a.download = $('filename').textContent.replace(/\.[^.]+$/,'')+'-'+clock(time).replace(/[:,.]/g,'-')+(area ? t('cropSuffix') : '')+'.png'; a.click();
    } catch (e) { if (source === reader) $('still-draft').textContent = t('noFrame'); }
  };
  return {
    setFile(source) { file = source; },
    clear, enable, useRows, frameCell, selectAt, selectedAt, imageWidth,
    wordTimes: () => ({...wordTimes}), images: () => pictures, times: () => [...times],
    crops: () => ({...crops}),
    read: picture => decoder().read(picture.time, picture.crop)
  };
}
