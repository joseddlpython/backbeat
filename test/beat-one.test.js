import test from 'node:test';
import assert from 'node:assert/strict';
import { TempoTracker } from '../src/tempo.js';
import { strummedGuitar, STRUMS } from '../src/demo.js';

const RATE = 48000;

// Short decaying noise: a mouse click, a knock on the body, a string squeak.
function addNoise(samples, time, gain, decay) {
  const start = Math.floor(time * RATE);
  for (let i = 0; i < RATE * 0.3; i++) samples[start + i] += (Math.random() * 2 - 1) * gain * Math.exp((-i / RATE) * decay);
}
// Which beat of the bar (0 = correct) the app would call beat 1, as app.js works it out.
function beatOneError(samples, bpm, lead) {
  const t = new TempoTracker(RATE);
  for (let i = 0; i < samples.length; i += 1024) t.process(samples.subarray(i, i + 1024), i / RATE);
  const one = t.findOne(t.estimate(), 4);
  const beats = Math.round((one - lead) / (60 / bpm));
  return ((beats % 4) + 4) % 4;
}

const noises = { 'mouse click': [0.05, 400], 'loud mouse click': [0.2, 400], 'body knock': [0.15, 60], 'string squeak': [0.02, 25] };
for (const [name, [gain, decay]] of Object.entries(noises)) {
  for (const gap of [0.5, 0.9, 1.4, 2.1]) {
    test(`${name} ${gap}s before the first strum is not beat 1`, () => {
      const bpm = 92, lead = 2.5;
      const { samples } = strummedGuitar({ sampleRate: RATE, seconds: 9.5, bpm, lead });
      addNoise(samples, lead - gap, gain, decay);
      assert.equal(beatOneError(samples, bpm, lead), 0);
    });
  }
}

test('a gentle first strum still counts as beat 1', () => {
  const bpm = 92, lead = 1;
  const { samples } = strummedGuitar({ sampleRate: RATE, seconds: 8, bpm, lead });
  for (let i = 0; i < (lead + 0.6) * RATE; i++) samples[i] *= 0.45;
  assert.equal(beatOneError(samples, bpm, lead), 0);
});

test('an off-beat pickup strum before beat 1 is skipped', () => {
  const bpm = 92, lead = 1.5;
  const { samples } = strummedGuitar({ sampleRate: RATE, seconds: 8.5, bpm, lead });
  const shift = Math.round((30 / bpm) * RATE), start = Math.floor(lead * RATE);
  const strum = samples.slice(start, start + shift);
  for (let i = 0; i < shift; i++) samples[start - shift + i] += strum[i] * 0.6;
  assert.equal(beatOneError(samples, bpm, lead), 0);
});

for (const gain of [0.5, 0.3, 0.15]) {
  for (const bpm of [80, 95, 110]) {
    test(`soft thumbed bass note on 1 (${gain}), strum on 2, at ${bpm} BPM`, () => {
      STRUMS.softBass = [[0, gain, 1], [1, 1], [2, gain, 1], [3, 1]];
      const { samples } = strummedGuitar({ sampleRate: RATE, seconds: 9, bpm, lead: 1.2, strum: 'softBass', thumb: true });
      delete STRUMS.softBass;
      assert.equal(beatOneError(samples, bpm, 1.2), 0);
    });
  }
}

// Pattern taken from a real recording: 149 BPM heard as 75, with 2 and 4 hit harder than 1 and 3.
test('accented 2 and 4 at half-heard tempo do not become beat 1', () => {
  for (const lead of [1.2, 2.6]) {
    STRUMS.backbeat = [[0, 0.7], [1, 0.9], [2.5, 0.7], [3, 1], [3.5, 0.6]];
    const { samples } = strummedGuitar({ sampleRate: RATE, seconds: lead + 7, bpm: 149, lead, strum: 'backbeat', jitter: 0.015 });
    delete STRUMS.backbeat;
    assert.equal(beatOneError(samples, 149, lead), 0);
  }
});
