// Tempo and beat detection for strummed or picked guitar. No browser APIs, so it runs in Node tests.
//
// audio -> spectral flux (how much new energy appears every ~11 ms)
//       -> autocorrelation, for a rough tempo
//       -> pulse-train fit, for the exact tempo and where the beats fall

import { chordChange } from './chords.js';
import { makeFFT } from './fft.js';

const FRAME = 1024;
const HOP = 512;
const WINDOW_SECONDS = 8;
const HISTORY_SECONDS = 30;
const DECIMATE = 4; // audio kept for chord listening runs at a quarter of the sample rate
export const MIN_BPM = 60;
export const MAX_BPM = 180;

const at = (arr, x) => {
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= arr.length) return 0;
  return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
};

export class TempoTracker {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.fps = sampleRate / HOP;
    this.fft = makeFFT(FRAME);
    this.lowRate = sampleRate / DECIMATE;
    this.hann = Float32Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));
    this.preferredBpm = 100; // breaks ties between e.g. 70 and 140
    this.reset();
  }

  reset() {
    this.buffer = new Float32Array(FRAME);
    this.filled = 0;
    this.prev = null;
    this.flux = [];
    this.loudness = [];        // RMS of each frame, alongside flux
    this.low = new Float32Array(Math.ceil(HISTORY_SECONDS * this.lowRate));
    this.lowCount = 0;
    this.lowSum = 0;
    this.lowPhase = 0;
    this.lowZeroTime = null;
    this.frameZeroTime = null; // time of flux[0]
    this.firstOnset = null;    // seconds; assumed to be beat 1
  }

  // samples: mono Float32Array. time: when its first sample was captured, in seconds.
  process(samples, time) {
    this.lowZeroTime ??= time;
    for (let i = 0; i < samples.length; i++) {
      this.lowSum += samples[i];
      if (++this.lowPhase === DECIMATE) {
        this.low[this.lowCount++ % this.low.length] = this.lowSum / DECIMATE;
        this.lowSum = this.lowPhase = 0;
      }
      this.buffer[this.filled++] = samples[i];
      if (this.filled === FRAME) {
        // Flux peaks when a new attack sits about three quarters through the frame.
        const frameTime = time + (i - FRAME * 0.25) / this.sampleRate;
        this.#analyse(frameTime);
        this.buffer.copyWithin(0, HOP);
        this.filled = FRAME - HOP;
      }
    }
  }

  #analyse(frameTime) {
    const re = new Float32Array(FRAME), im = new Float32Array(FRAME);
    for (let i = 0; i < FRAME; i++) re[i] = this.buffer[i] * this.hann[i];
    this.fft(re, im);
    const bins = FRAME / 2, mags = new Float32Array(bins);
    let flux = 0;
    for (let k = 1; k < bins; k++) {
      mags[k] = Math.log1p((100 * Math.hypot(re[k], im[k])) / (FRAME / 4));
      if (this.prev) flux += Math.max(0, mags[k] - this.prev[k]);
    }
    this.prev = mags;
    if (this.frameZeroTime === null) this.frameZeroTime = frameTime;
    this.flux.push(flux);
    let energy = 0;
    for (const v of this.buffer) energy += v * v;
    this.loudness.push(Math.sqrt(energy / FRAME));
    const extra = this.flux.length - Math.ceil(HISTORY_SECONDS * this.fps);
    if (extra > 0) {
      this.flux.splice(0, extra);
      this.loudness.splice(0, extra);
      this.frameZeroTime += extra / this.fps;
    }
  }

  // Frames where a strum starts. A strum rings on; clicks, knocks and squeaks die away or stay quiet.
  #findStrums() {
    let max = 0;
    for (const v of this.flux) if (v > max) max = v;
    if (max < 2) return []; // silence or faint room noise
    // A knock on the body can ring for 0.15 s; a chord is still sounding after that.
    const from = Math.round(0.18 * this.fps), to = Math.round(0.28 * this.fps);
    const strums = [];
    for (let i = 1; i + to < this.flux.length; i++) {
      const v = this.flux[i];
      if (v < 0.2 * max || v < this.flux[i - 1] || v <= this.flux[i + 1]) continue;
      let ring = 0;
      for (let j = i + from; j <= i + to; j++) ring += this.loudness[j];
      strums.push({ frame: i, ring: ring / (to - from + 1) });
    }
    if (!strums.length) return [];
    const typical = strums.map((s) => s.ring).sort((a, b) => a - b)[Math.floor(strums.length * 0.7)];
    return strums.filter((s) => s.ring > 0.25 * typical).map((s) => s.frame);
  }

  // Many players open the bar with a soft bass note and strum on 2. That note is too quiet to find
  // blind, but once the tempo is known we can look for it exactly one beat before the first strum.
  #lookBack(frame, period) {
    let max = 0;
    for (const v of this.flux) if (v > max) max = v;
    const average = (a, b) => {
      let sum = 0;
      for (let i = a; i <= b; i++) sum += this.loudness[i];
      return sum / (b - a + 1);
    };
    const from = Math.round(0.06 * this.fps), to = Math.round(0.15 * this.fps);
    const strumRing = average(frame + from, frame + to);
    for (let tries = 0; tries < 3; tries++) {
      const centre = frame - period, slack = period * 0.15;
      const lo = Math.max(8, Math.round(centre - slack)), hi = Math.round(centre + slack);
      let peak = -1;
      for (let i = lo; i <= hi; i++) if (peak < 0 || this.flux[i] > this.flux[peak]) peak = i;
      if (peak < 0 || this.flux[peak] < 0.03 * max) break;
      const ring = average(peak + from, peak + to), before = average(peak - 8, peak - 3);
      if (ring < 0.03 * strumRing || ring < 2 * before) break;
      frame = peak;
    }
    return frame;
  }

  // Audio between two times, from the ring buffer. Null if not (or no longer) available.
  #audio(from, to) {
    const a = Math.round((from - this.lowZeroTime) * this.lowRate), b = Math.round((to - this.lowZeroTime) * this.lowRate);
    if (a < 0 || a < this.lowCount - this.low.length || b > this.lowCount) return null;
    return Float32Array.from({ length: b - a }, (_, i) => this.low[(a + i) % this.low.length]);
  }

  // Finds a beat 1, given an estimate and the beats in a bar. Every half-beat position in the bar is a
  // candidate, because at half time the tempo fit can settle on 2 and 4 instead of 1 and 3.
  // Evidence: chords change on it, playing began on it, and it carries the pulse.
  findOne({ bpm, beatTime }, beatsPerBar) {
    const strums = this.#findStrums();
    const half = 30 / bpm, slots = beatsPerBar * 2;
    if (!strums.length) return beatTime;
    const period = (60 * this.fps) / bpm;
    let first = this.#lookBack(strums[0], period);
    if (first === strums[0] && bpm < 90) first = this.#lookBack(first, period / 2);
    const firstTime = this.frameZeroTime + first / this.fps;

    const change = new Array(slots).fill(0), count = new Array(slots).fill(0), pulse = [0, 0];
    const slotOf = (k) => ((k % slots) + slots) % slots;
    const firstSlot = Math.round((firstTime - beatTime) / half);
    for (let k = firstSlot; k <= 0; k++) {
      const t = beatTime + k * half;
      const centre = Math.round((t - this.frameZeroTime) * this.fps);
      for (let i = centre - 2; i <= centre + 2; i++) pulse[slotOf(k) % 2] += this.flux[i] || 0;
      if (k <= firstSlot) continue;
      const before = this.#audio(t - 0.32, t - 0.02), after = this.#audio(t + 0.03, t + 0.33);
      if (!before || !after) continue;
      change[slotOf(k)] += chordChange(before, after, this.lowRate);
      count[slotOf(k)]++;
    }
    let best = { score: -Infinity };
    for (let s = 0; s < slots; s++) {
      let score = count[s] ? change[s] / count[s] : 0;
      if (s === slotOf(firstSlot)) score += 0.5; // outweighs a chord change heard late, on a strum after a soft bass note
      score += 0.5 * (pulse[s % 2] / (pulse[0] + pulse[1] || 1));
      if (score > best.score) best = { score, s };
    }
    return beatTime + (best.s - slots) * half;
  }

  // Returns { bpm, beatTime, confidence, firstOnset } or null when there is not enough to go on.
  // near: only consider tempos within 6% of this one (used to follow a player once drums are running).
  estimate({ near = null } = {}) {
    const strums = this.#findStrums();
    if (!strums.length) return null;
    const first = strums[0];

    const from = Math.max(first - 2, this.flux.length - Math.round(WINDOW_SECONDS * this.fps), 0);
    const n = this.flux.length - from;
    if (n < 4 * this.fps) return null;

    // Remove the local average so only attacks stand out.
    const env = new Float32Array(n), radius = Math.round(0.25 * this.fps);
    for (let i = 0; i < n; i++) {
      let sum = 0, count = 0;
      for (let j = Math.max(0, i - radius); j <= Math.min(n - 1, i + radius); j++) { sum += this.flux[from + j]; count++; }
      env[i] = Math.max(0, this.flux[from + i] - sum / count);
    }

    const mean = env.reduce((a, b) => a + b, 0) / n;
    const maxLag = Math.min(n >> 1, Math.ceil((4 * 60 * this.fps) / MIN_BPM));
    const ac = new Float32Array(maxLag + 2);
    for (let lag = 0; lag < ac.length; lag++) {
      let sum = 0;
      for (let i = lag; i < n; i++) sum += (env[i] - mean) * (env[i - lag] - mean);
      ac[lag] = sum / (n - lag);
    }
    if (ac[0] <= 0) return null;

    const strengthAt = (bpm) => {
      const period = (60 * this.fps) / bpm;
      let sum = 0, weight = 0;
      for (let k = 1; k <= 4 && k * period < maxLag; k++) {
        const w = k === 4 ? 3 : 1; // music repeats most strongly a whole bar later
        sum += w * at(ac, k * period);
        weight += w;
      }
      return weight ? sum / weight / ac[0] : 0;
    };
    const strongest = (lo, hi) => {
      let top = { strength: -Infinity };
      for (let bpm = lo; bpm <= hi; bpm += 0.25) {
        const strength = strengthAt(bpm);
        if (strength > top.strength) top = { bpm, strength };
      }
      return top;
    };

    // Strength alone decides which pulse it is. Typical-tempo preference only chooses between
    // half, normal and double time; letting it do more causes 2/3-speed errors on syncopated strums.
    let best = near
      ? strongest(Math.max(MIN_BPM, near * 0.94), Math.min(MAX_BPM, near * 1.06))
      : strongest(MIN_BPM, MAX_BPM);
    if (!near) {
      const score = (c) => c.strength * Math.exp(-0.5 * (Math.log2(c.bpm / this.preferredBpm) / 0.45) ** 2);
      for (const ratio of [0.5, 2]) {
        const centre = best.bpm * ratio;
        if (centre < MIN_BPM || centre > MAX_BPM) continue;
        const other = strongest(Math.max(MIN_BPM, centre * 0.98), Math.min(MAX_BPM, centre * 1.02));
        if (score(other) > score(best)) best = other;
      }
    }
    if (!(best.strength > 0)) return null;

    // Slide a pulse train over the attacks to pin down exact tempo and phase together.
    let fit = { score: -Infinity };
    for (let bpm = best.bpm * 0.98; bpm <= best.bpm * 1.02; bpm += 0.1) {
      const period = (60 * this.fps) / bpm;
      for (let phase = 0; phase < period; phase += 0.5) {
        let sum = 0, count = 0;
        for (let x = n - 2 - phase; x >= 1; x -= period) {
          sum += at(env, x) + 0.5 * (at(env, x - 1) + at(env, x + 1));
          count++;
        }
        if (sum / count > fit.score) fit = { score: sum / count, bpm, x: n - 2 - phase };
      }
    }

    // Beat 1 is the first strum that falls on a beat, which also skips an off-beat pickup strum.
    // Once the start has scrolled out of history, keep the answer found earlier.
    if (this.firstOnset === null || this.flux.length < HISTORY_SECONDS * this.fps - 1) {
      const period = (60 * this.fps) / fit.bpm;
      const onBeat = strums.find((frame) => {
        const beats = (frame - from - fit.x) / period;
        return Math.abs(beats - Math.round(beats)) < 0.2;
      });
      this.firstOnset = this.frameZeroTime + this.#lookBack(onBeat ?? first, period) / this.fps;
    }
    return {
      bpm: fit.bpm,
      beatTime: this.frameZeroTime + (from + fit.x) / this.fps,
      confidence: Math.max(0, Math.min(1, best.strength)),
      firstOnset: this.firstOnset,
    };
  }
}
