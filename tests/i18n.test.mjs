import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import de from '../demo/locales/de.js';
import en from '../demo/locales/en.js';
import { chooseLanguage, t, clock, fileSize } from '../demo/i18n.js';

test('a language link overrides a saved choice, then browser preferences and English apply', () => {
  assert.equal(chooseLanguage('en', 'de', ['de-AT']), 'en');
  assert.equal(chooseLanguage('de', 'en', ['en-US']), 'de');
  assert.equal(chooseLanguage('invalid', 'en', ['de-DE']), 'en');
  assert.equal(chooseLanguage(null, null, ['fr', 'de-AT', 'en']), 'de');
  assert.equal(chooseLanguage(null, null, ['en-GB', 'de']), 'en');
  assert.equal(chooseLanguage(null, 'it', ['it']), 'en');
  assert.equal(chooseLanguage(null, null, []), 'en');
});

test('both catalogs contain every message and use identical placeholders', () => {
  assert.deepEqual(Object.keys(de).sort(), Object.keys(en).sort());
  const placeholders = text => (text.match(/\{\w+\}/g) || []).sort();
  for (const key of Object.keys(en)) {
    assert.ok(de[key].trim() && en[key].trim(), key);
    assert.deepEqual(placeholders(de[key]), placeholders(en[key]), key);
  }
  const html = readFileSync(new URL('../demo/index.html', import.meta.url), 'utf8');
  for (const [, bindings] of html.matchAll(/data-i18n="([^"]+)"/g)) {
    for (const binding of bindings.split(' ')) assert.ok(Object.hasOwn(en, binding.split(':')[0]), binding);
  }
});

test('formatting preserves user text and rounds across minute boundaries', () => {
  assert.equal(t('deleteFile', { name: '$&{name}.mp4' }), 'Delete $&{name}.mp4');
  assert.equal(clock(59.999), '01:00.00');
  assert.equal(fileSize(1520000), '1.5 MB');
});
