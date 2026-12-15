import test from 'node:test';
import assert from 'node:assert/strict';
import { CountIn } from '../src/count-in.js';

const RATE = 48000;

function room(seconds, level = 0.002) {
  return Float32Array.from({ length: seconds * RATE }, () => (Math.random() - 0.5) * 2 * level);
}
// A knock on a guitar body: low thump plus a little contact noise.
function knock(out, time, gain = 0.4) {
  for (let i = 0, s = Math.round(time * RATE); i < 0.3 * RATE && s + i < out.length; i++) {
    const x = i / RATE;
    out[s + i] += gain * (Math.sin(2 * Math.PI * 110 * x) * Math.exp(-x * 28) + 0.4 * (Math.random() - 0.5) * Math.exp(-x * 200));
  }
}
// A vowel-like voiced sound with a soft start.
function word(out, time, length = 0.22, gain = 0.2) {
  for (let i = 0, s = Math.round((time - 0.02) * RATE); i < length * RATE && s + i < out.length; i++) {
    const x = i / RATE, shape = Math.min(1, x / 0.04) * Math.min(1, (length - x) / 0.05);
    for (let h = 1; h <= 10; h++) out[s + i] += (gain * shape * Math.sin(2 * Math.PI * 130 * h * x)) / (1 + Math.abs(h - 4));
  }
}
function run(samples, mode, beats = 4) {
  const c = new CountIn(RATE, mode, beats);
  for (let i = 0; i < samples.length; i += 1024) {
    const r = c.process(samples.subarray(i, i + 1024), i / RATE);
    if (r) return { ...r, heardAt: (i + 1024) / RATE };
  }
  return null;
}
function check(r, bpm, one) {
  assert.ok(r, 'count not recognised');
  assert.ok(Math.abs(r.bpm / bpm - 1) < 0.04, `heard ${r.bpm.toFixed(1)}`);
  assert.ok(Math.abs(r.one - one) < 0.05, `1 off by ${((r.one - one) * 1000).toFixed(0)} ms`);
  assert.ok(r.heardAt < one, 'recognised too late to start on the 1');
}
const wobble = [0.01, -0.015, 0.02, -0.01, 0.015, -0.02];

for (const bpm of [66, 90, 120, 149, 172]) {
  const beat = 60 / bpm;
  test(`voice: 1 . 2 . 1 2 3 4 at ${bpm}`, () => {
    const s = room(1 + 9 * beat);
    [0, 2, 4, 5, 6, 7].forEach((b, i) => word(s, 1 + b * beat + wobble[i], Math.min(0.22, beat * 0.6)));
    check(run(s, 'voice'), bpm, 1 + 8 * beat);
  });
  test(`voice: 1 2 1 2 3 4 evenly at ${bpm}`, () => {
    const s = room(1 + 7 * beat);
    for (let b = 0; b < 6; b++) word(s, 1 + b * beat + wobble[b], Math.min(0.22, beat * 0.6));
    check(run(s, 'voice'), bpm, 1 + 6 * beat);
  });
  test(`taps: four knocks at ${bpm}`, () => {
    const s = room(1 + 5 * beat);
    for (let b = 0; b < 4; b++) knock(s, 1 + b * beat + wobble[b], b % 2 ? 0.25 : 0.4);
    check(run(s, 'taps'), bpm, 1 + 4 * beat);
  });
}

test('taps: the slow count works too', () => {
  const s = room(6);
  [0, 2, 4, 5, 6, 7].forEach((b) => knock(s, 1 + b * 0.5));
  check(run(s, 'taps'), 120, 5);
});

test('taps: a bump before the count is ignored', () => {
  const s = room(5);
  knock(s, 0.3, 0.8);
  for (let b = 0; b < 4; b++) knock(s, 1.6 + b * 0.5);
  check(run(s, 'taps'), 120, 3.6);
});

test('waltz takes two bars of three', () => {
  const s = room(5);
  for (let b = 0; b < 6; b++) knock(s, 1 + b * 0.5);
  check(run(s, 'taps', 3), 120, 4);
});

test('uneven sounds and silence do not start the drums', () => {
  const s = room(8);
  for (const t of [0.5, 0.8, 1.6, 1.9, 3.1, 3.5, 4.4, 5.6, 5.9, 6.8]) { knock(s, t); word(s, t); }
  assert.equal(run(s, 'taps'), null);
  assert.equal(run(s, 'voice'), null);
  assert.equal(run(room(8), 'taps'), null);
  assert.equal(run(room(8), 'voice'), null);
});
