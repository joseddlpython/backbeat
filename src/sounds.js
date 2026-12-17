// Bass drum and snare sounds. Each shapes the recorded hit and may add a "body" note and noise to it.
// No browser APIs, so Node can check the numbers.
//
// hold, fade: seconds the recording stays full, then how fast it fades (time constant).
// hit: how much of the recording is used (1 if left out).
// cut: removes low end from the recording, in Hz, so it does not fight the body note.
// eq: [type, Hz, Q, dB] filters on the recording.
// body: a note that drops from `from` to `to` Hz over `drop` seconds (time constant), then fades.
// noise: hiss above `from` Hz and below `to` Hz, like snare wires or a brush; `rise` is how fast it swells.
// gain: evens out loudness between the sounds.
export const KICKS = [
  { id: 'natural', name: 'Natural', hold: 0.02, fade: 0.038, eq: [['peaking', 2800, 0.8, 6]], gain: 1 },
  { id: 'tight', name: 'Tight', hold: 0.015, fade: 0.014, cut: 90, eq: [['peaking', 350, 1, -5], ['peaking', 3000, 0.8, 17]],
    body: { from: 130, to: 62, drop: 0.016, level: 0.8, hold: 0.032, fade: 0.017 }, gain: 0.75 },
  { id: 'full', name: 'Full', hold: 0.02, fade: 0.03, cut: 70, eq: [['peaking', 350, 1, -4], ['peaking', 2800, 0.8, 14]],
    body: { from: 120, to: 56, drop: 0.022, level: 0.8, hold: 0.07, fade: 0.04 }, gain: 0.68 },
  { id: 'punchy', name: 'Punchy', hold: 0.015, fade: 0.02, cut: 80, eq: [['peaking', 400, 1, -6], ['peaking', 3500, 0.7, 21]],
    body: { from: 190, to: 68, drop: 0.018, level: 0.8, hold: 0.05, fade: 0.03 }, gain: 0.78 },
  { id: 'deep', name: 'Deep', hold: 0.015, fade: 0.03, cut: 80, eq: [['peaking', 2500, 0.8, 10]],
    body: { from: 95, to: 48, drop: 0.03, level: 0.9, hold: 0.1, fade: 0.065 }, gain: 0.75 },
];

export const SNARES = [
  { id: 'natural', name: 'Natural', hold: 0.45, fade: 0.1, eq: [], gain: 1 },
  { id: 'tight', name: 'Tight', hold: 0.02, fade: 0.018, eq: [['peaking', 545, 3, -6], ['highshelf', 3000, 0.7, 7]], gain: 1.15 },
  { id: 'crisp', name: 'Crisp', hold: 0.03, fade: 0.04, cut: 150, eq: [['peaking', 545, 2, -8], ['highshelf', 2500, 0.7, 10]],
    noise: { from: 3000, to: 12000, level: 0.35, rise: 0.001, hold: 0.02, fade: 0.04 }, gain: 0.78 },
  { id: 'fat', name: 'Fat', hold: 0.04, fade: 0.05, eq: [['peaking', 545, 2, -8], ['highshelf', 3000, 0.7, 5]],
    body: { from: 240, to: 165, drop: 0.015, level: 0.5, hold: 0.04, fade: 0.04 },
    noise: { from: 1200, to: 7000, level: 0.25, rise: 0.002, hold: 0.04, fade: 0.05 }, gain: 0.7 },
  { id: 'brushed', name: 'Brushed', hit: 0.25, hold: 0.02, fade: 0.03, eq: [['lowpass', 2500, 0.7, 0]],
    noise: { from: 900, to: 6000, level: 0.5, rise: 0.012, hold: 0.03, fade: 0.045 }, gain: 0.85 },
];

const pick = (list, id) => list.find((sound) => sound.id === id) || list[0];
export const kickById = (id) => pick(KICKS, id);
export const snareById = (id) => pick(SNARES, id);

// ring: 0 = very tight, 15 = as designed, 100 = long.
export const ringScale = (ring) => 2 ** ((ring - 15) / 25);
