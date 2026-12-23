// Keep the recent list lightweight. Reading it never loads a media blob.
import { openSlot, transcriptPrefix } from './local-save.js';

let database;
function connect() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('reel-studio-library', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('recent', { keyPath: 'key' });
        request.result.createObjectStore('media');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
    }).catch(error => { database = null; throw error; });
  }
  return database;
}

async function transaction(stores, mode, run) {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let value;
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(tx.error || new Error('Lokaler Speicherzugriff fehlgeschlagen.'));
    run(tx, result => { value = result; });
  });
}

export async function rememberReel(key, file) {
  const bytes=await file.arrayBuffer();
  return transaction(['recent', 'media'], 'readwrite', (tx, done) => {
    const recent = tx.objectStore('recent');
    const read = recent.get(key);
    read.onsuccess = () => {
      if (read.result?.deleting) localStorage.removeItem(key);
      if (!read.result || read.result.deleting) tx.objectStore('media').put(bytes, key);
      recent.put({key, name:file.name, type:file.type, size:file.size, modified:file.lastModified, opened:Date.now()});
      done(readTranscript(key, file.size));
    };
  });
}

// Transcript storage may be unavailable even when media storage works.
function readTranscript(key, size) {
  try { return openSlot(key, size); } catch { return null; }
}

export function reopenReel(key) {
  return transaction(['recent', 'media'], 'readwrite', (tx, done) => {
    const recent = tx.objectStore('recent');
    const getInfo = recent.get(key);
    getInfo.onsuccess = () => {
      const entry = getInfo.result;
      if (!entry || entry.deleting) return;
      const getBlob = tx.objectStore('media').get(key);
      getBlob.onsuccess = () => {
        if (!getBlob.result) return;
        const file = new File([getBlob.result], entry.name, {type:entry.type, lastModified:entry.modified});
        recent.put({...entry, opened:Date.now()});
        done({file, slot:readTranscript(key, entry.size)});
      };
    };
  });
}

// A committed deletion can be resumed after a tab closes between the two
// storage APIs. A newly imported copy has a new slot and no deletion flag.
function finishRemoval(key) {
  return transaction(['recent'], 'readwrite', tx => {
    const recent = tx.objectStore('recent');
    const read = recent.get(key);
    read.onsuccess = () => {
      if (!read.result?.deleting) return;
      localStorage.removeItem(key);
      recent.delete(key);
    };
  });
}

export async function removeReel(key) {
  await transaction(['recent', 'media'], 'readwrite', tx => {
    const recent = tx.objectStore('recent');
    const read = recent.get(key);
    read.onsuccess = () => {
      if (read.result) recent.put({...read.result, deleting:true});
      else localStorage.removeItem(key); // Transcript from a pre-library version.
      tx.objectStore('media').delete(key);
    };
  });
  await finishRemoval(key);
  await clearAnalysis(key);
}

export async function recentReels() {
  const entries = await transaction(['recent'], 'readonly', (tx, done) => {
    const read = tx.objectStore('recent').getAll();
    read.onsuccess = () => done(read.result);
  });
  const result = new Map();
  for (const entry of entries) {
    if (entry.deleting) {
      try { await finishRemoval(entry.key); continue; }
      catch { /* Keep this entry available for a retry alongside the other reels. */ }
    }
    result.set(entry.key, entry);
  }
  // Existing versions saved only ASR results. Offer to reconnect their file.
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(transcriptPrefix) || result.has(key)) continue;
      try {
        const source = JSON.parse(localStorage.getItem(key))?.result?.source;
        if (typeof source?.name === 'string') result.set(key, {key, name:source.name, size:source.size, missing:true});
      } catch { /* Leave an unreadable record alone. */ }
    }
  } catch { /* The media list itself is still usable. */ }
  return [...result.values()].sort((a,b) => (b.opened || 0) - (a.opened || 0) || a.name.localeCompare(b.name));
}

async function clearAnalysis(key) {
  const sha=key.slice(transcriptPrefix.length);
  for(const name of ['studio-ocr:'+sha,'studio-ocr:'+sha+':edits','studio-story:'+sha,'studio-frames:local:'+sha])localStorage.removeItem(name);
  await new Promise((ok,bad)=>{
    const req=indexedDB.open('studio-masks',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('masks');
    req.onerror=()=>bad(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('masks','readwrite'),prefix='local:'+sha+':';
      tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>{db.close();bad(tx.error)};
      tx.objectStore('masks').delete(IDBKeyRange.bound(prefix,prefix+'~'));
    };
  });
}
