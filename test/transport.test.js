import test from 'node:test';
import assert from 'node:assert/strict';
import { Transport } from '../src/transport.js';
import { GENRES } from '../src/patterns.js';

const genre = (id) => GENRES.find((g) => g.id === id);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test('drums enter on the next bar line', () => {
  const t = new Transport(genre('rock'));
  t.start(120, 1, 4.2); // bars every 2 s from 1.0
  const [first] = t.advance(6);
  near(first.time, 5);
  assert.equal(first.beat, 0);
  assert.equal(first.kick, 1);
});

test('genre change waits for the bar line', () => {
  const t = new Transport(genre('rock'));
  t.start(120, 0, 0);
  t.advance(1);
  t.setGenre(genre('waltz'));
  t.advance(1.9);
  assert.equal(t.genre.id, 'rock');
  t.advance(2.1);
  assert.equal(t.genre.id, 'waltz');
});

test('marking beat 1 renumbers without moving the beat', () => {
  const t = new Transport(genre('rock'));
  t.start(120, 0, 0);
  t.advance(1.1); // beats at 0, .5, 1.0; now call 1.0 beat 1
  t.markOne(1.03);
  const beats = t.advance(3.1).filter((e) => e.beat !== null);
  near(beats[0].time, 1.5);
  assert.deepEqual(beats.map((e) => e.beat), [1, 2, 3, 0]);
});

test('half time keeps the next beat in place', () => {
  const t = new Transport(genre('rock'));
  t.start(160, 0, 0);
  t.advance(0.4);
  const next = t.beatReference() + 60 / 160;
  t.scaleTempo(0.5);
  near(t.advance(5)[0].time, next);
  assert.equal(t.bpm, 80);
});

test('following closes a timing gap gradually', () => {
  const t = new Transport(genre('rock'));
  t.start(100, 0, 0);
  for (let now = 0; now < 20; now += 0.4) {
    t.advance(now);
    t.follow(102, 0.05 + Math.round(now / (60 / 102)) * (60 / 102));
  }
  assert.ok(Math.abs(t.bpm - 102) < 0.1);
  const beats = (t.beatReference() - 0.05) / (60 / 102);
  assert.ok(Math.abs(beats - Math.round(beats)) * 588 < 20);
});

test('double time keeps beat 1 on beat 1, whenever it is pressed', () => {
  for (const pressed of [0.1, 0.9, 1.7, 2.5, 3.3]) {
    const t = new Transport(genre('rock'));
    t.start(75, 0, 0); // bars every 3.2 s
    t.advance(pressed);
    t.scaleTempo(2);
    const one = t.advance(8).find((e) => e.beat === 0);
    near(one.time / 1.6, Math.round(one.time / 1.6));
  }
});

test('half time keeps beat 1 on a beat 1', () => {
  for (const pressed of [0.1, 0.5, 0.9, 1.3, 1.7]) {
    const t = new Transport(genre('rock'));
    t.start(150, 0, 0); // bars every 1.6 s
    t.advance(pressed);
    t.scaleTempo(0.5);
    const one = t.advance(8).find((e) => e.beat === 0);
    near(one.time / 1.6, Math.round(one.time / 1.6));
  }
});

test('a count-in clicks one bar, then the drums start on the 1', () => {
  const t = new Transport(genre('basic'));
  t.start(120, 5, 4.999, 4);
  const early = t.advance(3.2);
  assert.deepEqual(early.map((e) => e.time), [3]);
  const events = [...early, ...t.advance(5.6)].filter((e) => e.beat !== null);
  assert.deepEqual(events.map((e) => [e.time, e.beat, Boolean(e.click)]), [[3, 0, true], [3.5, 1, true], [4, 2, true], [4.5, 3, true], [5, 0, false], [5.5, 1, false]]);
});
