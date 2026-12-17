import test from 'node:test';
import assert from 'node:assert/strict';
import { KICKS, SNARES, kickById, snareById, ringScale } from '../src/sounds.js';

test('an unknown drum sound falls back to one that exists', () => {
  assert.equal(kickById('gone'), KICKS[0]);
  assert.equal(snareById('gone'), SNARES[0]);
  for (const k of KICKS) assert.equal(kickById(k.id), k);
  for (const s of SNARES) assert.equal(snareById(s.id), s);
});

test('the default ring leaves each bass drum as designed', () => {
  assert.equal(ringScale(15), 1);
  assert.ok(ringScale(0) < 1 && ringScale(100) > 1);
});
