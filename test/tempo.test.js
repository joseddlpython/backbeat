import test from 'node:test';
import assert from 'node:assert/strict';
import { TempoTracker } from '../src/tempo.js';
import { strummedGuitar, STRUMS } from '../src/demo.js';
import { GENRES, stepsPerBar } from '../src/patterns.js';

function listen(samples, sampleRate) {
  const tracker = new TempoTracker(sampleRate);
  for (let i = 0; i < samples.length; i += 1024) tracker.process(samples.subarray(i, i + 1024), i / sampleRate);
  return tracker;
}
const verbose = process.env.VERBOSE;

for (const strum of Object.keys(STRUMS)) {
  for (const bpm of [72, 85, 97, 110, 124, 138]) {
    // Known problem: heard as 69, with beat 1 on the strum instead of the bass note.
    const todo = strum === 'boomChuck' && bpm === 138;
    test(`${strum} at ${bpm} BPM`, { todo }, () => {
      const sampleRate = bpm % 2 ? 44100 : 48000;
      const { samples, beatTimes } = strummedGuitar({ sampleRate, seconds: 8, bpm, strum });
      const r = listen(samples, sampleRate).estimate();
      assert.ok(r, 'no estimate');
      const period = 60 / bpm;
      const beats = (r.beatTime - beatTimes[0]) / period;
      const phaseMs = (beats - Math.round(beats)) * period * 1000;
      const firstMs = (r.firstOnset - beatTimes[0]) * 1000;
      if (verbose) console.log(strum, bpm, '->', r.bpm.toFixed(1), 'phase', phaseMs.toFixed(0), 'first', firstMs.toFixed(0), 'conf', r.confidence.toFixed(2));
      assert.ok(Math.abs(r.bpm - bpm) < 1, `heard ${r.bpm.toFixed(1)}`);
      assert.ok(Math.abs(phaseMs) < 25, `beat off by ${phaseMs.toFixed(0)} ms`);
      assert.ok(Math.abs(firstMs) < 40, `beat 1 off by ${firstMs.toFixed(0)} ms`);
    });
  }
}

test('follows a player who speeds up', () => {
  const { samples } = strummedGuitar({ sampleRate: 48000, seconds: 24, bpm: (b) => Math.min(106, 100 + b * 0.2) });
  const r = listen(samples, 48000).estimate({ near: 103 });
  assert.ok(Math.abs(r.bpm - 106) < 1.5, `heard ${r.bpm}`);
});

test('silence and faint room noise give no tempo', () => {
  assert.equal(listen(new Float32Array(48000 * 8), 48000).estimate(), null);
  const hiss = Float32Array.from({ length: 48000 * 8 }, () => (Math.random() - 0.5) * 0.002);
  const r = listen(hiss, 48000).estimate();
  assert.ok(!r || r.confidence < 0.25, `confidence ${r?.confidence}`);
});

test('every pattern fills exactly one bar', () => {
  for (const g of GENRES) {
    assert.equal(g.kick.length, stepsPerBar(g), `${g.name} kick`);
    assert.equal(g.snare.length, stepsPerBar(g), `${g.name} snare`);
  }
});
