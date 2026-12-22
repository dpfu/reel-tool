import { bind, clock, label, locale, t } from './i18n.js';
import { playPassage, searchRanges, stopPreview } from './passage.js';
import { createStills, assignStills } from './stills.js';
import { editTable } from './editor.js';

function wordCount(count) {
  bind($('word-count'), () => t(count === 1 ? 'oneWord' : 'words', { count }));
}

function jump(time) {
  return () => t('jump', { time: clock(time) });
}

// Unknown or mixed speech must not inherit the language of the controls.
function speechLanguage(row) {
  if (result.language === 'de' || result.language === 'en') return result.language;
  const segments = result.segments.filter(s => s.start < row.end && s.end > row.start);
  const code = segments[0]?.language;
  return /^[a-z]{2,3}$/.test(code || '') && segments.every(s => s.language === code) ? code : '';
}

// Use the aligned words across model chunk boundaries in every view.
function passages(words) {
  const rows = [];
  let row;
  words.forEach((word, i) => {
    const prev = words[i - 1];
    if (!row || /[.!?…][»”’"')]*$/u.test(prev.text) || word.start - prev.end >= 1.15 || i - row.first >= 32) {
      row = { first: i, start: word.start, end: word.end, words: [] };
      rows.push(row);
    }
    row.words.push(word);
    row.end = Math.max(row.end, word.end);
  });
  return rows;
}

function paragraphs(rows) {
  const groups = [];
  let count = 0;
  let previous;
  for (const row of rows) {
    if (!previous || count >= 40 || row.start - previous.end >= 1.15) {
      groups.push([]);
      count = 0;
    }
    groups.at(-1).push(row);
    count += row.words.length;
    previous = row;
  }
  return groups;
}

const headers = ['start', 'end', 'transcript'];
const sentence = row => row.words.map(word => word.text).join(' ');

function makeTable(rows, addTime, addText, addPlay) {
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  if (addPlay) {
    const th = document.createElement('th');
    th.scope = 'col';
    bind(th, 'playback', 'aria-label');
    head.append(th);
  }
  for (const label of headers) {
    const th = document.createElement('th');
    th.scope = 'col';
    bind(th, label);
    head.append(th);
  }
  const body = table.createTBody();
  for (const [i, row] of rows.entries()) {
    const tr = body.insertRow();
    if (addPlay) {
      const cell = tr.insertCell();
      cell.className = 'play-cell';
      addPlay(cell, row, i);
    }
    for (const time of [row.start, row.end]) {
      const td = tr.insertCell();
      td.className = 'time';
      addTime(td, time);
    }
    const speech = tr.insertCell();
    speech.lang = speechLanguage(row);
    addText(speech, row, i);
  }
  return table;
}

const $ = id => document.getElementById(id);
const views = {
  text: { copy: 'copyText', save: 'saveText', copied: 'copiedText' },
  table: { copy: 'copyTable', save: 'saveTable', copied: 'copiedTable' },
  json: { copy: 'copyJson', save: 'saveJson', copied: 'copiedJson' }
};
let result, rows, groups, view, buttons = [], hits = [], hit = -1, active = -1;
let selected = -1;
let editing = false, edited = false, readDrafts;
let copyRevision = 0;
let onCommit;
const video = $('video');
const stills = createStills(video, clock, () => {
  const table = $('transcript').querySelector('table');
  if (table) {
    table.querySelectorAll('.still-cell,.still-pause,.still-head').forEach(el => el.remove());
    table.classList.remove('with-stills');
    for (const word of buttons) {
      if (word.classList.contains('has-still')) {
        word.classList.remove('has-still');
        bind(word, jump(result.words[Number(word.dataset.index)].start), 'title');
      }
    }
    addStills(table, rows, true);
  } else render('table');
  copyRevision++;
  onCommit?.(currentRecord(), edited);
}, picture => {
  stopPreview();
  video.pause();
  video.currentTime = picture.time + .000001;
  if (picture.index !== undefined && buttons[picture.index]) {
    selectWord(picture.index);
    stills.selectAt(picture.word.start, picture.time + .000001);
  }
});
const mediaDuration = () => Number.isFinite(video.duration) ? video.duration : result.source.duration;
export function showStillControls() {
  stills.enable(!!result && !$('result').hidden && view === 'table' && !editing);
}

export function clearResult() {
  stopPreview();
  stills.clear();
  selected = -1;
  editing = edited = false;
  readDrafts = null;
  onCommit = null;
  result = null;
  rows = groups = buttons = hits = [];
  hit = active = -1;
  $('result').hidden = true;
  $('transcript').replaceChildren();
  $('search').value = '';
  bind($('copy-status'), '');
  copyRevision++;
}

export function showResult(data, save, wasEdited, file) {
  clearResult();
  result = data;
  stills.setFile(file);
  onCommit = save;
  edited = wasEdited;
  rows = data.passages ? data.passages.map(p => ({ first: p.firstWord, start: p.start, end: p.end,
    words: data.words.slice(p.firstWord, p.firstWord + p.wordCount) })) : passages(data.words);
  stills.useRows(rows, Array.isArray(data.stills) ? data.stills : [], mediaDuration(), data.stillWordTimes || {}, data.stillCrops || {});
  groups = edited ? rows.map(row => [row]) : paragraphs(rows);
  $('result').hidden = false;
  wordCount(data.words.length);
  render('table');
}

function rowPlay(cell, getRow, i) {
  const b = document.createElement('button');
  b.className = 'row-play';
  b.dataset.row = i + 1;
  label(b, () => t('playRow', { number: i + 1 }));
  b.setAttribute('aria-pressed', 'false');
  b.disabled = getRow().end <= getRow().start;
  b.onclick = () => {
    const row = getRow();
    if (!editing) selectWord(row.first);
    playPassage(row, b);
  };
  cell.append(b);
}

export function currentRecord() {
  const passages = rows.map(row => ({ start: row.start, end: row.end, text: sentence(row),
    firstWord: row.first, wordCount: row.words.length }));
  return { ...result, passages, stills: stills.times(), stillWordTimes: stills.wordTimes(), stillCrops: stills.crops() };
}

function jsonText() { return JSON.stringify(currentRecord(), null, 2); }

export function acceptOpenEdits() {
  if (!editing) return true;
  if (finishEdit(true) === false) return false;
  render('table');
  return true;
}

function finishEdit(apply) {
  const { passages: drafts, firstWord } = readDrafts();
  if (apply && stills.times().length > 1) {
    let first = 0;
    const projected = drafts.map(row => {
      const passage = { ...row, first };
      first += row.words.length;
      return passage;
    });
    if (assignStills(projected, stills.times(), mediaDuration(), stills.wordTimes()).size < stills.times().length &&
        !confirm(t('merge'))) return false;
  }
  editing = false;
  readDrafts = null;
  if (!apply) return;
  const count = drafts.reduce((sum, row) => sum + row.words.length, 0);
  selected = Math.min(firstWord, count-1);
  if (rows.length === drafts.length && rows.every((r,i) =>
    r.words.length === drafts[i].words.length && r.words.every((w,j) => w === drafts[i].words[j]))) return;
  edited = true;
  hit = -1;
  let first = 0;
  rows = drafts.map(({ start, end, words }) => {
    const row = { first, start, end, words };
    first += words.length;
    return row;
  });
  stills.useRows(rows, stills.times(), mediaDuration());
  groups = rows.map(row => [row]);
  const words = rows.flatMap(row => row.words);
  // Keep the original inference windows and their raw model output available.
  const segments = result.segments.map(segment => ({ ...segment, words: [] }));
  let chunk = 0;
  for (const word of words) {
    while (chunk+1 < segments.length && (word.start+word.end)/2 >= segments[chunk].end) chunk++;
    segments[chunk]?.words.push(word);
  }
  for (const segment of segments) segment.text = sentence(segment);
  result = { ...result, text: rows.map(sentence).join('\n'), words, segments };
  wordCount(words.length);
  onCommit?.(currentRecord(), true);
}

function wordNodes(parent, row) {
  const passage = parent.closest('tr') || parent;
  passage.classList.add('passage');
  passage.dataset.first = row.first;
  row.words.forEach((word, offset) => {
    if (offset) parent.append(' ');
    const b = document.createElement('button');
    b.className = 'word';
    b.textContent = word.text;
    b.dataset.index = row.first + offset;
    b.tabIndex = row.first + offset === Math.max(0, selected) ? 0 : -1;
    bind(b, jump(word.start), 'title');
    buttons.push(b);
    parent.append(b);
  });
}

function render(next) {
  stopPreview();
  view = next;
  copyRevision++;
  buttons = [];
  active = -1;
  showStillControls();
  const root = $('transcript');
  root.replaceChildren();
  root.scrollTop = 0;
  bind($('copy-status'), '');
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === view);
  bind($('copy'), views[view].copy);
  bind($('save'), views[view].save);
  $('edit').hidden = view !== 'table';
  bind($('edit'), editing ? 'done' : 'edit');
  $('edit').setAttribute('aria-pressed', String(editing));
  $('discard').hidden = $('edit-hint').hidden = !editing;
  $('word-count').hidden = editing;
  $('result').querySelector('.export-bar').hidden = editing;
  $('searchbar').hidden = editing || view === 'json' || !result.words.length;
  $('passage-tools').hidden = $('searchbar').hidden;
  $('listen').hidden = view !== 'text';
  if (editing) {
    readDrafts = editTable({ rows, duration: result.source.duration, root, makeTable, addPlay: rowPlay, clock,
      initialRow: rows.indexOf(selectedRow()) });
    return;
  }
  if (view === 'json') {
    const pre = document.createElement('pre');
    pre.textContent = jsonText();
    root.append(pre);
  } else if (!result.words.length && !(view === 'table' && stills.times().length)) {
    const notice = document.createElement('p');
    bind(notice, edited ? 'emptyTranscript' : 'noSpeech');
    root.append(notice);
  } else if (view === 'table') {
    const table = makeTable(rows, (cell, time) => {
      const b = document.createElement('button');
      b.className = 'timestamp';
      bind(b, () => clock(time));
      bind(b, jump(time), 'title');
      b.onclick = () => {
        stopPreview();
        const first = Number(cell.closest('tr').dataset.first);
        selectWord(first);
        video.currentTime = time;
      };
      cell.append(b);
    }, wordNodes, (cell, row, i) => rowPlay(cell, () => row, i));
    addStills(table, rows, true);
    root.append(table);
  } else {
    for (const group of groups) {
      const p = document.createElement('p');
      group.forEach((row, i) => {
        if (i) p.append(' ');
        const span = document.createElement('span');
        span.lang = speechLanguage(row);
        wordNodes(span, row);
        p.append(span);
      });
      root.append(p);
    }
  }
  updatePosition();
  find(true);
  showSelection();
  reveal(buttons[selected] || buttons[active]);
}

function highlight(index) {
  if (active === index) return;
  if (buttons[active]) {
    buttons[active].classList.remove('active');
    buttons[active].removeAttribute('aria-current');
  }
  active = index;
  if (buttons[index]) {
    buttons[index].classList.add('active');
    buttons[index].setAttribute('aria-current', 'true');
  }
}

export function updatePosition() {
  const time = video.currentTime;
  $('position').textContent = clock(time);
  if (!buttons.length) return;
  const words = result.words;
  if (selected >= 0 && words[selected] && stills.selectedAt(time) === words[selected].start) {
    highlight(selected);
    return;
  }
  let lo = 0, hi = words.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (words[mid].start <= time) lo = mid + 1;
    else hi = mid;
  }
  highlight(lo && time < words[lo - 1].end ? lo - 1 : -1);
}

function selectedRow() {
  return rows.findLast(row => row.first <= selected);
}

function showSelection() {
  const row = selectedRow();
  $('transcript').querySelector('.passage.selected')?.classList.remove('selected');
  buttons[selected]?.closest('.passage')?.classList.add('selected');
  $('passage-actions').hidden = !row;
  $('passage-hint').hidden = !!row;
  bind($('passage-time'), row ? () => clock(row.start) + ' – ' + clock(row.end) : '');
  bind($('passage-status'), '');
}

function selectWord(index) {
  selected = index;
  copyRevision++;
  const last = $('transcript').querySelector('.word[tabindex="0"]');
  if (last) last.tabIndex = -1;
  buttons[index].tabIndex = 0;
  showSelection();
}

function reveal(button) {
  if (!button) return;
  const panel = $('transcript').getBoundingClientRect();
  const rect = button.getBoundingClientRect();
  if (rect.top < panel.top + 32 || rect.bottom > panel.bottom) {
    $('transcript').scrollTop += rect.top - panel.top - panel.height / 3;
  }
}

function choose(index, focus) {
  const button = buttons[index];
  if (!button) return;
  stopPreview();
  selectWord(index);
  stills.selectAt(result.words[index].start);
  video.currentTime = result.words[index].start;
  highlight(index);
  if (focus) button.focus({ preventScroll: true });
  reveal(button);
}

function find(keepHit = false) {
  const q = $('search').value.trim();
  hits = searchRanges(result.words, q);
  if (!keepHit || hit >= hits.length) hit = -1;
  const matched = new Set();
  for (const { first, last } of hits) {
    for (let i = first; i <= last; i++) matched.add(i);
  }
  buttons.forEach((b, i) => b.classList.toggle('match', matched.has(i)));
  bind($('matches'), () => hit >= 0 ? (hit + 1) + ' / ' + hits.length :
    q ? t(hits.length === 1 ? 'oneMatch' : 'matches', { count: hits.length }) : '');
  $('search-nav').hidden = !hits.length;
}

function step(direction) {
  if (!hits.length) return;
  if (hit < 0) hit = direction > 0 ? 0 : hits.length - 1;
  else hit = (hit + direction + hits.length) % hits.length;
  choose(hits[hit].first, false);
  $('matches').textContent = (hit + 1) + ' / ' + hits.length;
}

// Insert a frame-only pause as a separate timed row. It never becomes an ASR word.
function addStills(table, shown, interactive, exportedFrames, includeGaps = true) {
  const pictures = stills.images();
  if (!pictures.size) return;
  const body = table.tBodies[0], speech = Array.from(body.rows);
  const gaps = includeGaps ? Array.from(pictures.values()).filter(p => !p.word).sort((a,b) => a.start-b.start) : [];
  if (!gaps.length && !shown.some(row => pictures.has('row-' + row.first))) return;
  table.classList.add('with-stills');
  const th = document.createElement('th'); th.scope = 'col'; th.className = 'still-head'; bind(th, 'frame'); table.tHead.rows[0].append(th);
  const fill = (cell, p) => {
    cell.className = 'still-cell';
    if (!p) return;
    if (interactive) { stills.frameCell(cell, p); return; }
    const img = document.createElement('img');
    img.src = exportedFrames.get(p.time);
    img.width = stills.imageWidth();
    const note = p.crop ? t('cropTime', { time: clock(p.time) }) : clock(p.time);
    img.alt = note;
    const label = document.createElement('small');
    label.textContent = note;
    cell.append(img, document.createElement('br'), label);
  };
  shown.forEach((row,i) => {
    const p = pictures.get('row-' + row.first);
    if (p && interactive) {
      buttons[p.index].classList.add('has-still');
      bind(buttons[p.index], () => t(p.crop ? 'jumpCrop' : 'jumpFrame',
        { word: clock(p.word.start), time: clock(p.time) }), 'title');
    }
    fill(speech[i].insertCell(),p);
  });
  for (const p of gaps) {
    const tr = document.createElement('tr'); tr.className = 'still-pause';
    if (interactive) {tr.insertCell().className = 'play-cell';}
    for (const t of [p.start,p.end]) {
      const cell = tr.insertCell(); cell.className = 'time'; bind(cell, () => clock(t));
    }
    bind(tr.insertCell(), 'gap');
    fill(tr.insertCell(),p);
    const after = shown.findIndex(row => row.start >= p.end);
    body.insertBefore(tr,after < 0 ? null : speech[after]);
  }
}

async function tableOutput(shown, includeGaps = true) {
  const pictures = stills.images();
  const wanted = [...pictures.values()].filter(p => p.row ? shown.includes(p.row) : includeGaps);
  const frames = new Map(await Promise.all(wanted.map(async p => [p.time,(await stills.read(p)).src])));
  const table = makeTable(shown, (c, t) => { c.textContent = clock(t); }, (c, row) => {
    const shot = pictures.get('row-'+row.first);
    row.words.forEach((w,i) => {
      if (i) c.append(' ');
      if (shot?.index === row.first+i) { const u=document.createElement('u'); u.textContent=w.text; c.append(u); }
      else c.append(w.text);
    });
  });
  addStills(table, shown, false, frames, includeGaps);
  table.lang = locale;
  table.style.borderCollapse = 'collapse';
  table.setAttribute('cellspacing', '0');
  for (const cell of table.querySelectorAll('td, th')) cell.setAttribute('valign', 'top');
  table.setAttribute('border', '1');
  table.setAttribute('cellpadding', '5');
  return {
    html: table.outerHTML,
    plain: [headers.map(key => t(key)), ...shown.map(r => [clock(r.start), clock(r.end), sentence(r).replace(/\s+/g, ' ')])].map(r => r.join('\t')).join('\n'),
    ext: 'html', type: 'text/html'
  };
}

function output() {
  if (view === 'json') return { plain: jsonText(), ext: 'json', type: 'application/json' };
  if (view === 'text') return { plain: groups.map(group => group.map(sentence).join(' ')).join(edited ? '\n' : '\n\n'), ext: 'txt', type: 'text/plain' };
  return tableOutput(rows);
}

function copyViaEvent(data) {
  let copied = false;
  const handler = event => {
    if (!event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', data.plain);
    if (data.html) event.clipboardData.setData('text/html', data.html);
    copied = true;
  };
  document.addEventListener('copy', handler);
  try { return document.execCommand('copy') && copied; }
  finally { document.removeEventListener('copy', handler); }
}

async function copy(data, label, status) {
  const revision = ++copyRevision;
  let ok = false;
  try {
    data = await data;
    if (revision !== copyRevision) return;
  } catch { bind(status, 'noFrame'); return; }
  try {
    if (data.html) {
      const item = {};
      for (const [type, content] of [['text/html', data.html], ['text/plain', data.plain]]) item[type] = new Blob([content], { type });
      await navigator.clipboard.write([new ClipboardItem(item)]);
    } else await navigator.clipboard.writeText(data.plain);
    ok = true;
  } catch {
    if (revision !== copyRevision) return;
    try { ok = copyViaEvent(data); } catch { /* Saving is still available. */ }
  }
  if (revision === copyRevision) bind(status, ok ? label : 'clipboard');
}

$('copy').onclick = () => copy(output(), views[view].copied, $('copy-status'));
$('copy-passage').onclick = () => {
  const row = selectedRow();
  if (row) copy(tableOutput([row], false), 'copiedPassage', $('passage-status'));
};
$('listen').onclick = () => {
  const row = selectedRow();
  if (row) playPassage(row);
};

$('save').onclick = async () => {
  const revision = copyRevision;
  let data;
  try { data = await output(); } catch { bind($('copy-status'), 'noFrame'); return; }
  if (revision !== copyRevision) return;
  const content = data.html ? '<!doctype html><html lang="' + locale + '"><head><meta charset="utf-8"><title>' + t('transcript') + '</title></head><body>' + data.html + '</body></html>' : data.plain;
  const url = URL.createObjectURL(new Blob([content], { type: data.type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = (result.source.name.replace(/\.[^.]+$/, '') || 'Video') + '-' + t('transcript') + '.' + data.ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

$('edit').onclick = () => {
  if (editing) { if (finishEdit(true) === false) return; }
  else editing = true;
  render('table');
};
$('discard').onclick = () => { finishEdit(false); render('table'); $('edit').focus(); };
for (const tab of document.querySelectorAll('[data-view]')) tab.onclick = () => {
  if (view === tab.dataset.view) return;
  if (editing && finishEdit(true) === false) return;
  render(tab.dataset.view);
};
$('transcript').onclick = e => { if (e.target.matches('.word')) choose(Number(e.target.dataset.index), true); };
$('transcript').onkeydown = e => {
  if (!e.target.matches('.word') || !['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
  e.preventDefault();
  choose(Math.max(0, Math.min(buttons.length - 1, Number(e.target.dataset.index) + (e.key === 'ArrowRight' ? 1 : -1))), true);
};
$('search').oninput = () => find();
$('search').onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
  if (e.key === 'Escape') {
    e.preventDefault();
    $('search').value = '';
    find();
    (buttons[selected] || buttons[0])?.focus({ preventScroll: true });
  }
};
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || $('result').hidden || $('searchbar').hidden) return;
  if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  e.preventDefault();
  $('search').focus();
  $('search').select();
});
$('previous').onclick = () => step(-1);
$('next').onclick = () => step(1);
