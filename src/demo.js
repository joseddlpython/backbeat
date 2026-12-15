// Simulated strummed guitar, so detection can be tested without a player or a microphone.
export const STRUMS = {
  quarters: [[0, 1], [1, 0.8], [2, 0.9], [3, 0.8]],
  eighths: [[0, 1], [0.5, 0.5], [1, 0.85], [1.5, 0.5], [2, 0.95], [2.5, 0.5], [3, 0.85], [3.5, 0.5]],
  folk: [[0, 1], [1, 0.85], [1.5, 0.55], [2.5, 0.6], [3, 0.8], [3.5, 0.5]], // D D-U -U D-U
  // A third value is how many strings are played, lowest first: 1 = a single bass note.
  boomChuck: [[0, 0.8, 1], [1, 1], [2, 0.8, 1], [3, 1]],
  carter: [[0, 0.7, 1], [1, 0.9], [1.5, 0.5], [2, 0.7, 1], [3, 0.9], [3.5, 0.5]],
  picked: [[0, 0.8, 1], [0.5, 0.5, -3], [1, 0.5, -2], [1.5, 0.5, -1], [2, 0.7, 2], [2.5, 0.5, -3], [3, 0.5, -2], [3.5, 0.5, -1]],
  lightFirst: [[0, 0.5, 3], [1, 1], [1.5, 0.5], [2, 0.5, 3], [3, 1], [3.5, 0.5]],
};
const CHORDS = [
  [98, 123.5, 146.8, 196, 246.9, 392],
  [130.8, 164.8, 196, 261.6, 329.6],
  [146.8, 220, 293.7, 370],
  [98, 123.5, 146.8, 196, 246.9, 392],
];

// bpm may be a number, or a function of the beat number for a player who drifts.
export function strummedGuitar({ sampleRate, seconds, bpm, strum = 'folk', lead = 0.7, jitter = 0.008, noise = 0.001, seed = 1, thumb = false }) {
  let state = seed;
  const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const out = new Float32Array(Math.floor(seconds * sampleRate));
  for (let i = 0; i < out.length; i++) out[i] = (random() - 0.5) * 2 * noise;
  const beatTimes = [];
  const tempo = typeof bpm === 'function' ? bpm : () => bpm;
  for (let beat = 0, t = lead; t < seconds; t += 60 / tempo(beat), beat++) {
    beatTimes.push(t);
    for (const [pos, gain, count] of STRUMS[strum]) {
      if (Math.floor(pos) !== beat % 4) continue;
      const start = t + (pos % 1) * (60 / tempo(beat)) + (random() - 0.5) * 2 * jitter;
      const chord = CHORDS[Math.floor(beat / 4) % 4];
      const strings = count < 0 ? [chord.at(count)] : count ? chord.slice(0, count) : pos % 1 ? [...chord].reverse().slice(0, 4) : chord;
      strings.forEach((freq, s) => {
        const first = Math.max(0, Math.floor((start + s * 0.004) * sampleRate));
        const last = Math.min(out.length, first + Math.floor(0.9 * sampleRate));
        for (let i = first; i < last; i++) {
          const x = (i - first) / sampleRate;
          let v = 0;
          for (let h = 1; h <= 6; h++) v += (Math.sin(2 * Math.PI * freq * h * x) / h) * Math.exp(-x * (2 + h * 1.5));
          if (count !== 1 || !thumb) v += (random() - 0.5) * Math.exp(-x * 250); // pick noise
          else v *= 1 - Math.exp(-x * 300); // thumb: softer, duller attack
          out[i] += v * gain * 0.05;
        }
      });
    }
  }
  return { samples: out, beatTimes };
}
