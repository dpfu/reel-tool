// The Cache API and OPFS may be absent on HTTP. IndexedDB can keep model
// blobs there; the transcript itself continues to live in localStorage.
let database;

async function modelDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('reel-tool-models', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
    });
  }
  return database;
}

export async function readModel(url, hash) {
  try {
    const db = await modelDatabase();
    const entry = await new Promise((resolve, reject) => {
      const request = db.transaction('files').objectStore('files').get(url);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (entry?.hash === hash) return new Uint8Array(await entry.blob.arrayBuffer());
  } catch { /* Storage can be disabled or cleared between visits. */ }
  return null;
}

export async function writeModel(url, hash, bytes) {
  try {
    const db = await modelDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore('files').put({ hash, blob: new Blob([bytes]) }, url);
    });
  } catch { /* Quota is optional; the current recognition can continue. */ }
}
