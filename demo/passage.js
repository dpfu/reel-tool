import { bind, label, t } from './i18n.js';
const video = document.getElementById('video');
const listen = document.getElementById('listen');
let preview;
let timer;

export function stopPreview(pause = true) {
  if (!preview) return;
  const { button } = preview;
  preview = null;
  clearTimeout(timer);
  if (button === listen) bind(listen, 'listen');
  button.setAttribute('aria-pressed', 'false');
  label(button, button === listen ? 'listenTip' : () => t('playRow', { number: button.dataset.row }));
  if (pause) video.pause();
}

function checkEnd() {
  clearTimeout(timer);
  if (!preview || video.seeking || video.paused) return;
  const remaining = preview.end - video.currentTime;
  if (remaining <= 0.006) {
    const end = preview.end;
    stopPreview();
    video.currentTime = end;
  } else {
    // Recalculate on seek, speed change and buffering instead of letting an
    // old wall-clock deadline end the passage early.
    timer = setTimeout(checkEnd, Math.max(20, remaining * 1000 / video.playbackRate));
  }
}

export async function playPassage(row, button = listen) {
  if (preview?.button === button) { stopPreview(); return; }
  stopPreview(false);
  if (row.end <= row.start) return;
  const run = { start: row.start, end: row.end, button };
  preview = run;
  if (button === listen) bind(listen, 'stop');
  button.setAttribute('aria-pressed', 'true');
  label(button, 'stopTip');
  video.currentTime = row.start;
  try {
    await video.play();
    if (preview === run) checkEnd();
  } catch {
    if (preview !== run) return;
    stopPreview();
    bind(document.getElementById('media-message'), 'playFailed');
  }
}

video.addEventListener('seeking', () => {
  if (preview && (video.currentTime < preview.start - .002 || video.currentTime > preview.end + .002)) stopPreview(false);
});
video.addEventListener('pause', () => { if (video.paused) stopPreview(false); });
for (const name of ['playing', 'ratechange', 'seeked', 'timeupdate']) video.addEventListener(name, checkEnd);

const normalize = text => text.normalize('NFC').toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

export function searchRanges(words, input) {
  const query = normalize(input);
  if (!query) return [];
  let text = '';
  const owners = [];
  words.forEach((word, i) => {
    const token = normalize(word.text);
    if (!token) return;
    if (text) { text += ' '; owners.push(i); }
    text += token;
    for (let k = 0; k < token.length; k++) owners.push(i);
  });
  const matches = [];
  for (let at = text.indexOf(query); at !== -1; at = text.indexOf(query, at + 1)) {
    const first = owners[at], last = owners[at + query.length - 1];
    const previous = matches.at(-1);
    if (previous?.first !== first || previous.last !== last) matches.push({ first, last });
  }
  return matches;
}
