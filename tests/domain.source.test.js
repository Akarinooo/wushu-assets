import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared', 'domain.js');

test('domain.js uses only syntax Apps Script V8 and a classic script allow', () => {
  const src = readFileSync(file, 'utf8');
  const guard = src.indexOf("if (typeof module !== 'undefined'");
  assert.ok(guard > 0, 'module.exports guard present');
  const body = src.slice(0, guard);
  for (const banned of ['?.', '??', 'structuredClone', 'import ', 'require(', 'export ', '.at(', 'Object.hasOwn',
    'Date.now(', 'Math.random(', 'document.', 'window.', 'flatMap(', 'Object.fromEntries', 'replaceAll(']) {
    assert.equal(body.includes(banned), false, `domain.js must not contain "${banned}"`);
  }
  assert.ok(body.startsWith('var Domain = (function () {'), 'classic script wrapper');
  assert.match(body, /'use strict';/);
});
