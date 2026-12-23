export const transcriptPrefix = 'reel-studio:asr:v1:';

export async function fileKey(file) {
  if (globalThis.crypto?.subtle && file.size <= 16 * 1024 * 1024) {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return transcriptPrefix + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  const worker = new Worker(new URL('./file-fingerprint.js', import.meta.url));
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = event => resolve(transcriptPrefix + event.data);
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
  }
}

// Reserve even an untranscribed reel so a stale tab cannot recreate its
// transcript after the user deletes it or imports the same bytes again.
export function openSlot(key, size, reserve = true) {
  let previous = localStorage.getItem(key);
  if (previous === null && reserve) {
    previous = 'pending:' + Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    localStorage.setItem(key, previous);
  }
  const slot = { key, previous, saved: null };
  if (previous === null || previous.startsWith('pending:')) return slot;
  try {
    slot.saved = readRecord(previous, size);
  } catch {
    // Preserve the damaged record until the user completes a fresh recognition.
    slot.invalid = true;
  }
  return slot;
}

function readRecord(previous, size) {
  const data = JSON.parse(previous);
  const result = data.result;
  if (data.version !== 1 || !['reel-tool/asr/v1', 'reeltool-demo/v1'].includes(result?.schema) || result.source?.size !== size ||
      !Number.isFinite(result.source.duration) || !Array.isArray(result.words) || !Array.isArray(result.segments) ||
      !Array.isArray(result.passages)) throw new Error('Ungültige lokale Fassung');
  let first = 0;
  for (const row of result.passages) {
    if (row.firstWord !== first || !Number.isSafeInteger(row.wordCount) || row.wordCount <= 0 ||
        !Number.isFinite(row.start) || !Number.isFinite(row.end) || row.end < row.start) throw new Error('Ungültige Passage');
    first += row.wordCount;
  }
  if (first !== result.words.length || result.words.some(w => typeof w?.text !== 'string' ||
      !Number.isFinite(w.start) || !Number.isFinite(w.end))) throw new Error('Ungültige Wortzeiten');
  return data;
}

export function saveSlot(slot, result, edited) {
  if (!slot) throw new Error('Browserspeicher nicht verfügbar.');
  if (localStorage.getItem(slot.key) !== slot.previous) {
    throw new DOMException('Transcript changed in another tab', 'SaveConflict');
  }
  const next = JSON.stringify({ version: 1, edited, result });
  localStorage.setItem(slot.key, next);
  slot.previous = next;
}
