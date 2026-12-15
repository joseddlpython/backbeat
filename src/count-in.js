// Hears a spoken or tapped count and says when the next beat 1 falls.
// It follows the rhythm of the count, not the words, so any language works.
import { MIN_BPM, MAX_BPM } from './tempo.js';

const HOP_SECONDS = 0.005;

// Which beats the sounds of a count fall on, and the beat the drums enter on.
const SLOW_THEN_FAST = { at: [0, 2, 4, 5, 6, 7], enter: 8 }; // "1 . 2 . 1 2 3 4"
const SIX_EVEN = { at: [0, 1, 2, 3, 4, 5], enter: 6 };       // "1 2 1 2 3 4", or "1 2 3 1 2 3" in a waltz
const FOUR_EVEN = { at: [0, 1, 2, 3], enter: 4 };

export function countPatterns(mode, beatsPerBar) {
  if (beatsPerBar === 3) return [SIX_EVEN];
  return mode === 'voice' ? [SLOW_THEN_FAST, SIX_EVEN] : [FOUR_EVEN];
}

// Second-order filter (RBJ cookbook), type 'high' or 'low'.
function filter(type, freq, rate) {
  const w = (2 * Math.PI * freq) / rate, c = Math.cos(w), alpha = Math.sin(w) / Math.SQRT2, a0 = 1 + alpha;
  const b1 = (type === 'low' ? 1 - c : -(1 + c)) / a0, b0 = Math.abs(b1) / 2;
  const a1 = (-2 * c) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

export class CountIn {
  constructor(sampleRate, mode, beatsPerBar) {
    this.mode = mode;
    this.patterns = countPatterns(mode, beatsPerBar);
    this.sampleRate = sampleRate;
    this.hop = Math.round(HOP_SECONDS * sampleRate);
    // Voice: keep the vowel, which is where a spoken beat is felt, and drop the hiss of "t", "th" and "f".
    this.filters = mode === 'voice'
      ? [filter('high', 250, sampleRate), filter('low', 2000, sampleRate), filter('low', 2000, sampleRate)]
      : [filter('high', 80, sampleRate)];
    this.smooth = mode === 'voice' ? 0.35 : 1;
    this.onsets = [];
    this.sum = this.n = this.env = 0;
    this.floor = 0.001;
    this.loudest = 0;
    this.valley = Infinity;
    this.rise = null;
  }

  // Returns { bpm, one } when a count completes, otherwise null.
  process(samples, time) {
    let result = null;
    for (let i = 0; i < samples.length; i++) {
      let v = samples[i];
      for (const f of this.filters) v = f(v);
      this.sum += v * v;
      if (++this.n < this.hop) continue;
      this.env += this.smooth * (Math.sqrt(this.sum / this.n) - this.env);
      this.sum = this.n = 0;
      const onset = this.#step(time + i / this.sampleRate);
      if (onset !== null) {
        this.onsets = [...this.onsets, onset].slice(-16);
        result = this.#match() || result;
      }
    }
    return result;
  }

  // Tracks rises in loudness. Returns the time of a new sound once its peak is known.
  #step(now) {
    const { env } = this;
    this.floor = env < this.floor ? env : Math.min(this.floor * 1.002, 0.02);
    this.loudest *= 0.9993; // forgets a loud bump over a few seconds
    const threshold = Math.max(0.002, 4 * this.floor, 0.2 * this.loudest);
    if (!this.rise) {
      this.valley = Math.min(this.valley, env);
      if (env > threshold && env > 2 * this.valley) this.rise = { start: now, peak: env, curve: [[now, env]] };
      return null;
    }
    const { rise } = this;
    if (!rise.done) {
      rise.curve.push([now, env]);
      rise.peak = Math.max(rise.peak, env);
      if (env > 0.85 * rise.peak && now - rise.start < 0.12) return null;
      rise.done = true;
      this.loudest = Math.max(this.loudest, rise.peak);
      const half = this.valley + 0.4 * (rise.peak - this.valley);
      return rise.curve.find(([, e]) => e >= half)[0];
    }
    // Wait for the sound to die down before listening for the next one.
    rise.peak = Math.max(rise.peak, env);
    const gap = this.mode === 'voice' ? 0.5 : 0.35;
    if (env < gap * rise.peak && now - rise.start > 0.1) { this.rise = null; this.valley = env; }
    return null;
  }

  // Does the latest sound complete a count?
  #match() {
    const last = this.onsets.at(-1);
    for (const { at, enter } of this.patterns) {
      const final = at.at(-1);
      // Each earlier sound is tried as the first of the count, which fixes a trial tempo.
      for (let first = this.onsets.length - at.length; first >= 0; first--) {
        const beat = (last - this.onsets[first]) / final;
        if (60 / beat > MAX_BPM * 1.03) continue;
        if (60 / beat < MIN_BPM * 0.97) break;
        const fit = this.#fit(this.onsets.slice(first), at, beat);
        if (fit) return { bpm: 60 / fit.beat, one: fit.start + enter * fit.beat };
      }
    }
    return null;
  }

  #fit(sounds, at, beat) {
    const used = new Set(), times = [];
    for (const position of at) {
      const target = sounds[0] + position * beat;
      let best = 0;
      sounds.forEach((t, i) => { if (Math.abs(t - target) < Math.abs(sounds[best] - target)) best = i; });
      if (used.has(best) || Math.abs(sounds[best] - target) > 0.2 * beat) return null;
      used.add(best);
      times.push(sounds[best]);
    }
    // Extra sounds are allowed only as a second syllable, such as "u-no".
    const isSyllable = (t) => times.some((x) => t > x && t - x < Math.min(0.6 * beat, 0.35));
    if (this.mode === 'voice' ? sounds.some((t, i) => !used.has(i) && !isSyllable(t)) : sounds.length > at.length) return null;

    // Straight-line fit through every sound, so one early or late word hardly matters.
    const n = at.length, mx = at.reduce((a, b) => a + b) / n, my = times.reduce((a, b) => a + b) / n;
    let top = 0, bottom = 0;
    at.forEach((x, i) => { top += (x - mx) * (times[i] - my); bottom += (x - mx) ** 2; });
    const slope = top / bottom, start = my - slope * mx;
    const limit = (this.mode === 'voice' ? 0.17 : 0.12) * slope;
    if (at.some((x, i) => Math.abs(times[i] - start - x * slope) > limit)) return null;
    return { beat: slope, start };
  }
}
