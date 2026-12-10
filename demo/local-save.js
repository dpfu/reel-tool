async function fileHash(file) {
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  const worker = new Worker(new URL('./file-fingerprint.js', import.meta.url));
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
  }
}

// The key identifies the exact media without retaining any audio or video.
export async function openSlot(file) {
  const hash = await fileHash(file);
  const key = 'reel-tool:asr:v1:' + hash;
  const previous = localStorage.getItem(key);
  const slot = { key, previous, saved: null };
  if (previous === null) return slot;
  try {
    slot.saved = readRecord(previous, file.size);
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
  if (localStorage.getItem(slot.key) !== slot.previous) throw new Error('Eine andere Fassung ist bereits gespeichert.');
  const next = JSON.stringify({ version: 1, edited, result });
  localStorage.setItem(slot.key, next);
  slot.previous = next;
}
