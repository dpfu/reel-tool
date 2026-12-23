import * as ort from './vendor/earshot/ort.js';
import { Transcriber, splitAudio } from './vendor/earshot/asr.js';

ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1)) : 1;
ort.env.wasm.proxy = false;
let model;
const send = (type, data = {}) => self.postMessage({ type, ...data });
self.onmessage = async ({ data }) => {
  try {
    if (!model) {
      const start = performance.now();
      send('loading');
      model = await Transcriber.load({
        base: new URL('./', self.location).href,
        // Pages shares the verified weights with Stable. Standalone builds use their own.
        dir: new URL(self.location.pathname.endsWith('/experimental/worker.js')
          ? '../models/q4/' : './models/q4/', self.location).href,
        device: 'wasm', decoderDevice: 'wasm', encoder: 'fp32',
        onProgress: (got, total) => send('progress', { got, total }),
      });
      send('ready', { info: { device: model.device, decoder: model.decoderDevice, threads: ort.env.wasm.numThreads,
        isolated: self.crossOriginIsolated, loadSeconds: (performance.now() - start) / 1000 } });
    }
    const start = performance.now();
    const segments = [];
    const audio = data.audio;
    for (const chunk of splitAudio(audio)) {
      // Include neighbouring speech, then give each word to one core interval by
      // its midpoint. Keep the model's <=35-second context limit.
      const coreStart = chunk.start / 16000;
      const coreEnd = (chunk.start + chunk.audio.length) / 16000;
      const padding = Math.min(16000, Math.max(0, Math.floor((35 * 16000 - chunk.audio.length) / 2)));
      const from = Math.max(0, chunk.start - padding);
      const to = Math.min(audio.length, chunk.start + chunk.audio.length + padding);
      const offset = from / 16000;
      let lastUpdate = 0;
      const raw = await model.transcribeChunk(audio.subarray(from, to), {
        language: data.language || null, mode: 'verbatim', timestamps: true,
        onToken: text => {
          if (performance.now() - lastUpdate > 150) { send('partial', { text }); lastUpdate = performance.now(); }
        },
      });
      if (raw.alignmentError) throw new Error('Wort-Alignment: ' + raw.alignmentError);
      if (raw.text && !raw.words?.length) throw new Error('Modell lieferte Text ohne Wortzeitstempel.');
      const absoluteWords = (raw.words || []).map(w => ({ ...w, start: w.start + offset, end: w.end + offset }));
      const ownedWords = absoluteWords.filter(w => (w.start + w.end) / 2 >= coreStart && (w.start + w.end) / 2 < coreEnd);
      const segment = { start: coreStart, end: coreEnd, text: ownedWords.map(w => w.text).join(' '),
        words: ownedWords, language: raw.language, timing: raw.timing,
        raw: { sourceStart: offset, sourceEnd: to / 16000, ...raw } };
      segments.push(segment);
      send('segment', { segment, done: segment.end, duration: audio.length / 16000 });
    }
    send('result', { segments, elapsed: (performance.now() - start) / 1000, duration: audio.length / 16000 });
  } catch (error) {
    send('error', { message: String(error.stack || error.message || error) });
  }
};
