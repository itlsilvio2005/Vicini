import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latiSfumati } from '../src/lib/sfumaBordi.ts';

test('se ci sta tutto non sfuma niente', () => {
  assert.equal(latiSfumati(0, 300, 300), null);
  assert.equal(latiSfumati(0, 300, 301), null); // arrotondamento con lo zoom
});

test('sfuma solo il lato dove c’è altro da scorrere', () => {
  assert.equal(latiSfumati(0, 300, 800), 'dx');
  assert.equal(latiSfumati(200, 300, 800), 'sx dx');
  assert.equal(latiSfumati(500, 300, 800), 'sx');
  assert.equal(latiSfumati(499.5, 300, 800), 'sx');
});
