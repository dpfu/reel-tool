import test from 'node:test';
import assert from 'node:assert/strict';
import { assignStills, locateStill } from '../demo/stills.js';

const row = (first, ...intervals) => ({first, words: intervals.map(([start,end]) => ({start,end}))});
const left = row(0, [.04,.18], [.18,.31]);
const right = row(2, [.32,.45]);
const rows = [left,right];

test('the frame PTS, including an exact word boundary, selects the word', () => {
  assert.equal(locateStill(rows,.16,1).index,0);
  assert.equal(locateStill(rows,.18,1).index,1);
  assert.equal(locateStill(rows,.32,1).index,2);
  assert.equal(locateStill([row(0,[.1+.2,.4])],.3,1).index,0);
});

test('gaps before, between and after words have their own anchor', () => {
  for (const [t,start,end] of [[0,0,.04],[.31,.31,.32],[.45,.45,1]]) {
    const gap = locateStill(rows,t,1);
    assert.deepEqual([gap.index,gap.start,gap.end],[undefined,start,end]);
  }
});

test('one frame per passage or pause; a split or a merge remaps by time', () => {
  const times = [.16,.24,.315,.4];
  assert.deepEqual([...assignStills(rows,times,1).values()].map(p => p.time),[.24,.315,.4]);
  const split = [row(0,[.04,.18]),row(1,[.18,.31]),right];
  assert.equal(assignStills(split,times,1).size,4);
  const merged = [row(0,[.04,.18],[.18,.31],[.32,.45])];
  assert.equal(assignStills(merged,times,1).get('row-0').time,.4);
});
