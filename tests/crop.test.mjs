import test from 'node:test';
import assert from 'node:assert/strict';
import { assignStills } from '../demo/stills.js';
import { normalizeCrop, cropPixels, adjustCrop } from '../demo/crop.js';

const whole = {left:0, top:0, right:1, bottom:1};
const detail = {left:.25, top:.5, right:.75, bottom:.875};

test('old saves, full frames and invalid areas are not marked as crops', () => {
  for (const area of [undefined, null, {}, whole, {...detail, top:NaN}, {...detail, left:-.1},
    {...detail, right:1.1}, {...detail, right:.1}, {...detail, bottom:.5}]) {
    assert.equal(normalizeCrop(area), undefined);
  }
  assert.deepEqual(normalizeCrop(JSON.parse(JSON.stringify(detail))),detail);
  assert.deepEqual(cropPixels(undefined,1080,1920), {x:0,y:0,width:1080,height:1920});
});

test('preview and original share relative edges including non-integer pixel boundaries', () => {
  assert.deepEqual(cropPixels(detail,1080,1920), {x:270,y:960,width:540,height:720});
  assert.deepEqual(cropPixels(detail,270,480), {x:68,y:240,width:135,height:180});
  assert.deepEqual(cropPixels({...whole,left:.999,top:.999},4,3), {x:3,y:2,width:1,height:1});
});

test('moving keeps the size, resizing stops at the frame and opposite corner', () => {
  assert.deepEqual(adjustCrop(detail,'move',-2,3), {left:0,top:.625,right:.5,bottom:1});
  assert.deepEqual(adjustCrop(detail,'move',2,-3), {left:.5,top:0,right:1,bottom:.375});
  assert.deepEqual(adjustCrop(whole,'nw',.25,.25), {left:.25,top:.25,right:1,bottom:1});
  assert.deepEqual(adjustCrop(detail,'se',1,1), {left:.25,top:.5,right:1,bottom:1});
  for (const edge of ['ne','sw','nw','se']) {
    assert(normalizeCrop(adjustCrop(detail,edge,2,-2)));
    assert(normalizeCrop(adjustCrop(detail,edge,-2,2)));
  }
});

test('crop belongs to the source frame, even when the pinned word starts later', () => {
  const words = [{start:0,end:.3},{start:.3,end:.6}];
  const rows = [{first:0,words}];
  const frames = [.1,.28], pins = {.1:0,.28:.3}, areas = {.28:detail};
  const merged = assignStills(rows, frames, 1, pins, areas);
  assert.equal(merged.size,1);
  assert.equal(merged.get('row-0').time,.28);
  assert.equal(merged.get('row-0').index,1);
  assert.deepEqual(merged.get('row-0').crop,detail);
  const split = assignStills(words.map((word, first) => ({first,words:[word]})), frames, 1, pins, areas);
  assert.equal(split.get('row-0').crop,undefined);
  assert.deepEqual(split.get('row-1').crop,detail);
  assert.equal(assignStills(rows,[.1],1,pins,areas).get('row-0').crop,undefined);
});
