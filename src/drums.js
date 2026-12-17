// Two kits: recorded hits (samples/, see its README) and a synthesised one, which also covers
// for the recordings until they have loaded. Both drums come in several sounds: see sounds.js.
import { SNARES, kickById, snareById, ringScale } from './sounds.js';

// Each file holds 12 equal slots: 4 different accents, 4 normal hits, 4 soft hits.
const SLOT_SECONDS = { kick: 0.5, snare: 0.45, stick: 0.25 };
const GAIN = { kick: 1, snare: 1, stick: 1.1 };
const VARIATIONS = 4;
const recordings = SNARES.map((sound) => sound.recording).filter(Boolean); // laid out like the snare
const files = [...Object.keys(SLOT_SECONDS), ...recordings].map(async (name) => {
  const response = await fetch(`samples/${name}.flac`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return [name, await response.arrayBuffer()];
});
for (const file of files) file.catch((err) => console.warn('Drum sample not loaded:', err.message));

export class Drums {
  constructor(ctx) {
    this.ctx = ctx;
    this.kit = 'acoustic';
    this.kickSound = kickById('full');
    this.snareSound = snareById('natural');
    this.kickRing = 15; // 0 = very tight, 15 = as designed, 100 = long
    this.samples = {};
    this.last = {};
    this.loaded = Promise.all(files.map((file) => file
      .then(async ([name, bytes]) => { this.samples[name] = await ctx.decodeAudioData(bytes.slice(0)); })
      .catch(() => {})));
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    // Fast and hard, so it only catches peaks that would distort and leaves the punch alone.
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;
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
    const chosen = name === 'snare' && this.samples[this.snareSound.recording];
    const buffer = this.kit === 'acoustic' && (chosen || this.samples[name]);
    if (!buffer) return false;
    const layer = level > 0.9 ? 0 : level > 0.5 ? 1 : 2;
    const key = name + layer;
    const previous = this.last[key] ?? 0;
    const pick = (previous + 1 + Math.floor(Math.random() * (VARIATIONS - 1))) % VARIATIONS;
    this.last[key] = pick;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer;
    gain.gain.setValueAtTime(level * GAIN[name], t);
    src.connect(gain);
    if (name === 'kick') this.#shape(gain, bus, t, level, this.kickSound, ringScale(this.kickRing));
    else if (name === 'snare') this.#shape(gain, bus, t, level, this.snareSound, 1);
    else gain.connect(bus);
    src.start(t, (layer * VARIATIONS + pick) * SLOT_SECONDS[name], SLOT_SECONDS[name]);
    return true;
  }

  // Keeps the attack of the recorded hit, fades its ring, and adds the body note and noise of the chosen sound.
  #shape(recording, bus, t, level, { hit = 1, hold, fade, cut, eq, body, noise, gain }, ring) {
    const out = this.ctx.createGain();
    out.gain.value = gain;
    out.connect(bus);
    recording.gain.setTargetAtTime(0, t + hold, fade * ring);
    const trim = this.ctx.createGain();
    trim.gain.value = hit;
    const filters = cut ? [['highpass', cut, 0.7, 0], ...eq] : eq;
    this.#filtered(recording.connect(trim), filters).connect(out);
    if (body) {
      const osc = this.ctx.createOscillator();
      osc.frequency.setValueAtTime(body.from, t);
      osc.frequency.setTargetAtTime(body.to, t, body.drop);
      this.#layer(osc, osc, out, t, level, { rise: 0.002, ...body, fade: body.fade * Math.sqrt(ring) }); // stretches less, or it turns to mud
    }
    if (noise) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      this.#layer(src, this.#filtered(src, [['highpass', noise.from, 0.7, 0], ['lowpass', noise.to, 0.7, 0]]), out, t, level, noise);
    }
  }

  #filtered(node, filters) {
    for (const [type, frequency, q, db] of filters) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      filter.gain.value = db;
      node = node.connect(filter);
    }
    return node;
  }

  #layer(source, node, out, t, level, sound) {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level * sound.level, t + sound.rise);
    env.gain.setTargetAtTime(0, t + sound.hold, sound.fade);
    node.connect(env).connect(out);
    source.start(t);
    source.stop(t + sound.hold + sound.fade * 8);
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
