import { bind, t } from './i18n.js';
import { stopPreview } from './passage.js';

const textOf = words => words.map(word => word.text).join(' ');
const splitSource = new WeakMap();

function draftRow(words, from, to) {
  return { words, base: words, text: textOf(words), from, to,
    start: words[0]?.start ?? from, end: words.length ? words.reduce((end, w) => Math.max(end, w.end), words[0].end) : from };
}

// Keep exact matches as anchors, including words between two spelling corrections.
function anchors(base, tokens) {
  const matches = [];
  let a = 0, b = base.length, c = tokens.length;
  while (a < b && a < c && base[a].text === tokens[a]) {
    matches.push([a, a]);
    a++;
  }
  while (b > a && c > a && base[b - 1].text === tokens[c - 1]) { b--; c--; }
  const width = c - a + 1;
  if ((b - a + 1) * width <= 250000) {
    const grid = new Uint32Array((b - a + 1) * width);
    const at = (i, j) => (i - a) * width + j - a;
    for (let i = b - 1; i >= a; i--) {
      for (let j = c - 1; j >= a; j--) {
        grid[at(i,j)] = base[i].text === tokens[j] ? 1 + grid[at(i+1,j+1)] : Math.max(grid[at(i+1,j)], grid[at(i,j+1)]);
      }
    }
    let i = a, j = a;
    while (i < b && j < c) {
      if (base[i].text === tokens[j]) { matches.push([i++, j++]); }
      else if (grid[at(i+1,j)] >= grid[at(i,j+1)]) i++;
      else j++;
    }
  }
  while (b < base.length) matches.push([b++, c++]);
  return matches;
}

function reword(row, text) {
  const tokens = text.match(/\S+/gu) || [];
  const base = row.base;
  const words = [];
  let old = 0, next = 0;
  for (const [i, j] of [...anchors(base, tokens), [base.length, tokens.length]]) {
    const count = j - next;
    if (count === i - old) {
      while (next < j) words.push({ ...base[old++], text: tokens[next++] });
    } else if (count) {
      const start = old < i ? base[old].start : (base[old-1]?.end ?? row.from);
      const end = Math.max(start, old < i ? base[i-1].end : (base[i]?.start ?? row.to));
      for (let k = 0; k < count; k++) {
        words.push({ text: tokens[next++], start: start + (end-start)*k/count,
          end: start + (end-start)*(k+1)/count, timeEstimated: true });
      }
    }
    if (i < base.length) words.push(base[i]);
    old = i + 1;
    next = j + 1;
  }
  return { ...row, text, words, start: words[0]?.start ?? row.from,
    end: words.length ? words.reduce((end, w) => Math.max(end, w.end), words[0].end) : row.from };
}

// The native caret counts UTF-16 offsets. Cutting in whitespace preserves both
// adjacent word intervals. A cut inside a word divides its existing interval.
function split(row, pos) {
  const left = [], right = [];
  let i = 0;
  for (const token of row.text.matchAll(/\S+/gu)) {
    const word = row.words[i++];
    const cut = pos - token.index;
    if (cut <= 0) right.push(word);
    else if (cut >= token[0].length) left.push(word);
    else {
      const boundary = word.start + (word.end - word.start) * cut / token[0].length;
      const a = { text: token[0].slice(0, cut), start: word.start, end: boundary, timeEstimated: true };
      const b = { text: token[0].slice(cut), start: boundary, end: word.end, timeEstimated: true };
      const source = splitSource.get(word) ?? word;
      splitSource.set(a, source);
      splitSource.set(b, source);
      left.push(a);
      right.push(b);
    }
  }
  return [draftRow(left, row.from, left.at(-1)?.end ?? right[0]?.start ?? row.from),
    draftRow(right, right[0]?.start ?? left.at(-1)?.end ?? row.from, row.to)];
}

function joinRows(left, right) {
  const a = left.words.at(-1), b = right.words[0];
  const source = splitSource.get(a);
  if (source && source === splitSource.get(b) && a.end === b.start) {
    const text = a.text + b.text;
    const joined = text === source.text ? source : { text, start: a.start, end: b.end, timeEstimated: true };
    if (joined !== source) splitSource.set(joined, source);
    return draftRow([...left.words.slice(0,-1), joined, ...right.words.slice(1)], left.from, right.to);
  }
  return draftRow([...left.words, ...right.words], left.from, right.to);
}

export function editTable({ rows, duration, root, makeTable, addPlay, clock, initialRow }) {
  // The spare time before/after a passage can anchor newly typed words.
  let drafts = rows.map((row, i) => {
    const from = i ? Math.min(row.start, (rows[i-1].end + row.start)/2) : 0;
    const to = i+1 < rows.length ? Math.max(row.end, (row.end + rows[i+1].start)/2) : duration;
    return draftRow(row.words, from, to);
  });
  if (!drafts.length) drafts = [draftRow([], 0, duration)];
  const undo = [], redo = [];
  let before, focused = Math.max(0, initialRow);
  const snapshot = (i, caret) => ({ drafts, i, caret });
  const remember = state => { undo.push(state); if (undo.length > 100) undo.shift(); redo.length = 0; };

  function redraw(i, caret) {
    stopPreview();
    const scroll = root.scrollTop;
    const table = makeTable(drafts, (cell, time) => { bind(cell, () => clock(time)); }, (cell, row, n) => {
      const field = document.createElement('textarea');
      field.className = 'row-editor';
      field.rows = 2;
      bind(field, () => t('editRow', { number: n + 1 }), 'aria-label');
      field.value = row.text;
      bindEditor(field, n);
      cell.append(field);
    }, (cell, row, n) => {
      addPlay(cell, () => drafts[n], n);
      cell.addEventListener('focusin', () => { focused = n; });
    });
    root.replaceChildren(table);
    const field = table.rows[i+1].querySelector('textarea');
    field.focus({ preventScroll: true });
    field.setSelectionRange(caret, caret);
    root.scrollTop = scroll;
    const bounds = root.getBoundingClientRect(), rect = field.getBoundingClientRect();
    if (rect.top < bounds.top + 32 || rect.bottom > bounds.bottom) root.scrollTop += rect.top - bounds.top - bounds.height / 3;
  }

  function replace(i, count, entries) {
    drafts = drafts.slice();
    drafts.splice(i, count, ...entries);
  }

  function structural(type, field, i) {
    const start = field.selectionStart, end = field.selectionEnd;
    if (type === 'insertLineBreak' || type === 'insertParagraph') {
      remember(snapshot(i, start));
      const row = start === end ? drafts[i] : reword(drafts[i], field.value.slice(0,start) + field.value.slice(end));
      replace(i, 1, split(row, start));
      redraw(i+1, 0);
      return true;
    }
    if (start !== end) return false;
    const back = type === 'deleteContentBackward' && start === 0 && i > 0;
    const forward = type === 'deleteContentForward' && start === field.value.length && i+1 < drafts.length;
    if (!back && !forward) return false;
    remember(snapshot(i, start));
    const n = back ? i-1 : i;
    const left = drafts[n], right = drafts[n+1];
    const joined = joinRows(left, right);
    replace(n, 2, [joined]);
    redraw(n, textOf(left.words).length);
    return true;
  }

  function history(from, to, i, caret) {
    if (!from.length) return;
    to.push(snapshot(i, caret));
    const entry = from.pop();
    drafts = entry.drafts;
    redraw(entry.i, entry.caret);
  }

  function bindEditor(field, i) {
    field.onfocus = () => { focused = i; };
    field.onkeydown = event => {
      if (event.isComposing || event.keyCode === 229) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && ['z','y'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        const forward = event.shiftKey || event.key.toLowerCase() === 'y';
        history(forward ? redo : undo, forward ? undo : redo, i, field.selectionStart);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const type = { Enter: 'insertLineBreak', Backspace: 'deleteContentBackward', Delete: 'deleteContentForward' }[event.key];
      if (type && structural(type, field, i)) event.preventDefault();
    };
    field.onbeforeinput = event => {
      if (event.isComposing) return;
      if (event.cancelable && structural(event.inputType, field, i)) { event.preventDefault(); return; }
      if (event.cancelable && ['historyUndo','historyRedo'].includes(event.inputType)) {
        event.preventDefault();
        const forward = event.inputType === 'historyRedo';
        history(forward ? redo : undo, forward ? undo : redo, i, field.selectionStart);
        return;
      }
      before = snapshot(i, field.selectionStart);
    };
    field.oninput = () => {
      stopPreview();
      remember(before?.drafts === drafts && before.i === i ? before : snapshot(i, field.selectionStart));
      before = null;
      const lines = field.value.split('\n');
      const row = reword(drafts[i], lines.join(' '));
      if (lines.length > 1) {
        const caretLines = field.value.slice(0,field.selectionStart).split('\n');
        // Slice from the end so each remaining caret offset uses the original text.
        const chunks = [];
        let rest = row;
        for (let n = lines.length-1; n > 0; n--) {
          const cut = lines.slice(0,n).join(' ').length;
          const [left, right] = split(rest, cut);
          chunks.unshift(right);
          rest = { ...left, text: row.text.slice(0,cut) };
        }
        chunks.unshift(rest);
        replace(i, 1, chunks);
        redraw(i + caretLines.length-1, caretLines.at(-1).length);
      } else {
        replace(i, 1, [row]);
        const tr = field.closest('tr');
        const times = tr.querySelectorAll('.time');
        bind(times[0], () => clock(row.start));
        bind(times[1], () => clock(row.end));
        tr.querySelector('.row-play').disabled = row.end <= row.start;
      }
    };
  }
  redraw(Math.max(0, initialRow), 0);
  return () => ({
    passages: drafts.filter(row => row.words.length),
    firstWord: drafts.slice(0, focused).reduce((sum, row) => sum + row.words.length, 0)
  });
}
