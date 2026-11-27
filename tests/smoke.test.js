import { test } from 'node:test';
import assert from 'node:assert';
import { loadDomain } from './helpers.js';

test('Domain loads in a vm context and has a version', () => {
  const Domain = loadDomain();
  assert.strictEqual(typeof Domain.version, 'string');
});
