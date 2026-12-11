import test from 'node:test';
import assert from 'node:assert/strict';
import { openSlot, saveSlot } from '../demo/local-save.js';

function setup() {
  const values = new Map();
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
}
const key = 'reel-tool:asr:v1:example';
const result = {schema:'reel-tool/asr/v1', source:{size:4,duration:1}, words:[], passages:[], segments:[]};

test('a deleted video cannot regain an ASR result from an older tab', () => {
  setup();
  const original = openSlot(key,4);
  localStorage.removeItem(key);
  assert.throws(() => saveSlot(original,result,false));
  const reopened = openSlot(key,4);
  assert.throws(() => saveSlot(original,result,false));
  saveSlot(reopened,result,true);
  assert.deepEqual(openSlot(key,4).saved.result,result);
});

test('existing transcripts reopen and a temporary video needs no storage reservation', () => {
  setup();
  const previous = JSON.stringify({version:1, edited:true, result});
  localStorage.setItem(key,previous);
  assert.equal(openSlot(key,4).previous,previous);
  assert.equal(openSlot(key,4).saved.edited,true);
  assert.equal(openSlot('temporary',4,false).previous,null);
  assert.equal(localStorage.getItem('temporary'),null);
});
