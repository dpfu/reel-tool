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

test('a frame between words belongs to the nearest word, including old timestamps', () => {
  const speech = [row(12,[5.33,5.51],[5.51,5.76],[5.86,5.99])];
  assert.equal(locateStill(speech,5.78,8).index,13);
  assert.equal(locateStill(speech,5.81,8).index,14);
  assert.equal(assignStills(speech,[5.833333],8).get('row-12').index,14);
  assert.equal(locateStill(rows,0,1).index,0);
  assert.equal(locateStill(rows,.99,1).index,2);
  assert.equal(locateStill([],0,1).key,'gap-0-1000000');
});

test('a chosen word owns the visible frame even when its PTS falls inside the previous word', () => {
  const pins = {0.16:.18};
  const frame = assignStills(rows,[.16],1,pins).get('row-0');
  assert.equal(frame.index,1);
  assert.equal(frame.time,.16);
  const split = [row(0,[.04,.18]),row(1,[.18,.31]),right];
  assert.equal(assignStills(split,[.16],1,pins).get('row-1').time,.16);
});

test('one frame per passage after edits; distinct images from older pause rows are preserved', () => {
  const times = [.16,.24,.315,.4];
  assert.deepEqual([...assignStills(rows,times,1).values()].map(p => p.time).sort(),[.24,.315,.4]);
  const split = [row(0,[.04,.18]),row(1,[.18,.31]),right];
  assert.equal(assignStills(split,times,1).size,4);
  const merged = [row(0,[.04,.18],[.18,.31],[.32,.45])];
  assert.equal(assignStills(merged,times,1).get('row-0').time,.4);
  assert.equal(assignStills(merged,[.24,.315],1,{0.24:.18,0.315:.32}).size,1);
});
