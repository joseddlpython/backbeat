// How different two moments of guitar are in harmony: 0 = same chord, towards 1 = different chord.
import { makeFFT } from './fft.js';

const SIZE = 8192;
const fft = makeFFT(SIZE);

// Energy in each of the 12 note names, ignoring octave.
function notes(audio, rate) {
  const re = new Float32Array(SIZE), im = new Float32Array(SIZE), n = Math.min(audio.length, SIZE);
  for (let i = 0; i < n; i++) re[i] = audio[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  const out = new Float32Array(12);
  for (let midi = 40; midi < 84; midi++) {
    const freq = 440 * 2 ** ((midi - 69) / 12);
    let peak = 0;
    for (let k = Math.ceil((freq * 0.975 * SIZE) / rate); k <= (freq * 1.025 * SIZE) / rate; k++) peak = Math.max(peak, Math.hypot(re[k], im[k]));
    out[midi % 12] += peak;
  }
  return out;
}

export function chordChange(before, after, rate) {
  const a = notes(before, rate), b = notes(after, rate);
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < 12; i++) { dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; }
  // Near-silence beforehand is the player starting, not a chord change.
  if (aa < 1e-3 * bb || bb < 1e-3 * aa) return 0;
  return 1 - dot / Math.sqrt(aa * bb);
}
