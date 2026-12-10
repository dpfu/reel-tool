// Independent of Web Crypto so saved work uses the same keys on HTTP.
importScripts('./vendor/js-sha256/sha256.js');

self.onmessage = ({ data: file }) => {
  const sha = self.sha256.create();
  const reader = new FileReaderSync();
  const chunkSize = 2 * 1024 * 1024;
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    sha.update(reader.readAsArrayBuffer(file.slice(offset, offset + chunkSize)));
  }
  self.postMessage(sha.hex());
};
