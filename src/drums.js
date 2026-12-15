// Two kits: recorded hits (samples/, see its README) and a synthesised one, which also covers
// for the recordings until they have loaded.

// Each file holds 12 equal slots: 4 different accents, 4 normal hits, 4 soft hits.
const SLOT_SECONDS = { kick: 0.5, snare: 0.45, stick: 0.25 };
const GAIN = { kick: 1, snare: 1, stick: 1.1 };
const VARIATIONS = 4;
const files = Object.keys(SLOT_SECONDS).map(async (name) => {
  const response = await fetch(`samples/${name}.flac`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return [name, await response.arrayBuffer()];
});
for (const file of files) file.catch((err) => console.warn('Drum sample not loaded:', err.message));

export class Drums {
  constructor(ctx) {
    this.ctx = ctx;
    this.kit = 'acoustic';
    this.kickRing = 15; // 0 = very tight, 100 = as recorded
    this.samples = {};
    this.last = {};
    for (const file of files) {
      file.then(async ([name, bytes]) => { this.samples[name] = await ctx.decodeAudioData(bytes.slice(0)); }).catch(() => {});
    }
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    this.master.connect(limiter).connect(ctx.destination);
    this.kickBus = ctx.createGain();
    this.snareBus = ctx.createGain();
    this.kickBus.connect(this.master);
    this.snareBus.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  #envelope(bus, t, peak, decay) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    g.connect(bus);
    return g;
  }

  #tone(bus, t, type, from, to, sweep, peak, decay) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + sweep);
    osc.connect(this.#envelope(bus, t, peak, decay));
    osc.start(t);
    osc.stop(t + decay);
  }

  // Plays a recorded hit, never the same one twice running. Returns false if it is not available.
  #sample(name, bus, t, level) {
    const buffer = this.kit === 'acoustic' && this.samples[name];
    if (!buffer) return false;
    const layer = level > 0.9 ? 0 : level > 0.5 ? 1 : 2;
    const key = name + layer;
    const previous = this.last[key] ?? 0;
    const pick = (previous + 1 + Math.floor(Math.random() * (VARIATIONS - 1))) % VARIATIONS;
    this.last[key] = pick;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer;
    gain.gain.setValueAtTime(level * GAIN[name], t);
    if (name === 'kick') {
      // The drum rings on at about 83 Hz. Keep the hit, then fade the ring.
      if (this.kickRing < 100) gain.gain.setTargetAtTime(0, t + 0.02, 0.025 * 2 ** (this.kickRing / 25));
      const beater = this.ctx.createBiquadFilter(); // a little more click, so a short kick still cuts through
      beater.type = 'peaking';
      beater.frequency.value = 2800;
      beater.Q.value = 0.8;
      beater.gain.value = 6;
      src.connect(beater).connect(gain).connect(bus);
    } else {
      src.connect(gain).connect(bus);
    }
    src.start(t, (layer * VARIATIONS + pick) * SLOT_SECONDS[name], SLOT_SECONDS[name]);
    return true;
  }

  // Stick click for counting in.
  click(t, level) {
    this.#tone(this.master, t, 'square', 1900, 1500, 0.02, level * 0.35, 0.05);
  }

  kick(t, level) {
    if (this.#sample('kick', this.kickBus, t, level)) return;
    this.#tone(this.kickBus, t, 'sine', 150, 50, 0.08, level, 0.35);
    this.#tone(this.kickBus, t, 'triangle', 900, 200, 0.02, level * 0.25, 0.03); // beater click, audible on small speakers
  }

  // stick: cross-stick, the soft wooden click used in quieter styles.
  snare(t, level, stick = false) {
    if (this.#sample(stick ? 'stick' : 'snare', this.snareBus, t, level)) return;
    this.#tone(this.snareBus, t, 'triangle', 230, 180, 0.05, level * 0.45, 0.12);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1400;
    src.connect(filter).connect(this.#envelope(this.snareBus, t, level * 0.5, 0.1 + 0.1 * level));
    src.start(t);
    src.stop(t + 0.25);
  }
}
