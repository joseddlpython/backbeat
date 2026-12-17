import { TempoTracker, MIN_BPM, MAX_BPM } from './tempo.js';
import { GENRES } from './patterns.js';
import { Transport } from './transport.js';
import { Drums } from './drums.js';
import { KICKS, SNARES, kickById, snareById } from './sounds.js';
import { CountIn } from './count-in.js';

const $ = (id) => document.getElementById(id);
const saved = JSON.parse(localStorage.getItem('backbeat') || '{}');
if (!saved.version) delete saved.genre; // saved before Basic became the default
const settings = { version: 1, genre: 'basic', kick: 80, snare: 70, offset: 0, follow: false, auto: true, start: 'strum', bpm: 100, kit: 'acoustic', kickSound: 'full', snareSound: 'natural', ring: 15, input: '', ...saved };
if (settings.start === 'say') settings.start = 'type'; // Say tempo was removed
const MIN_TYPED = 40, MAX_TYPED = 220;
const save = () => localStorage.setItem('backbeat', JSON.stringify(settings));
const genreById = (id) => GENRES.find((g) => g.id === id) || GENRES[0];

let countIn = null; // set while waiting for a voice or tap count
let ctx, drums, tracker, source, stream, tap, wakeLock;
let state = 'idle'; // idle | listening | playing
let heard = null;   // latest steady { bpm, firstOnset, beatTime }
let recent = [];
let taps = [];
let peak = 0;
const transport = new Transport(genreById(settings.genre));

// How early drums must be scheduled so they land with the guitar.
const latency = () => {
  const mic = stream?.getAudioTracks()[0]?.getSettings().latency || 0;
  return mic + (ctx.baseLatency || 0) + (ctx.outputLatency || 0) + settings.offset / 1000;
};

// iPhones mute web audio on the silent switch unless the page says it is playing music.
// The microphone needs a different setting, so this switches as it opens and closes.
function audioSession(type) {
  if (navigator.audioSession) navigator.audioSession.type = type;
}

async function ensureAudio() {
  if (!ctx) {
    audioSession('playback');
    ctx = new AudioContext({ latencyHint: 'interactive' });
    ctx.resume(); // iPhones only allow this directly inside a tap, so before anything is awaited
    drums = new Drums(ctx);
    applySound();
    tracker = new TempoTracker(ctx.sampleRate);
    await ctx.audioWorklet.addModule('src/mic-worklet.js');
    setInterval(schedule, 25);
    setInterval(analyse, 400);
  }
  await ctx.resume();
}

async function openInput() {
  if (source) return;
  const demo = Number(new URLSearchParams(location.search).get('demo'));
  if (demo) {
    const { strummedGuitar } = await import('./demo.js');
    const { samples } = strummedGuitar({ sampleRate: ctx.sampleRate, seconds: 60, bpm: demo });
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
  } else {
    // Browser voice processing would smear guitar attacks, so it is all switched off.
    audioSession('play-and-record');
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    if (settings.input) audio.deviceId = { ideal: settings.input };
    stream = await navigator.mediaDevices.getUserMedia({ audio });
    source = ctx.createMediaStreamSource(stream);
    listInputs();
  }
  tap = new AudioWorkletNode(ctx, 'mic-tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
  tap.port.onmessage = ({ data }) => {
    for (const v of data.samples) peak = Math.max(peak, Math.abs(v));
    if (state === 'listening' && countIn) {
      const before = countIn.onsets.length;
      const count = countIn.process(data.samples, data.time);
      if (count) return playCount(count);
      if (countIn.onsets.length !== before) render();
    } else if (state === 'listening' || (state === 'playing' && settings.follow)) tracker.process(data.samples, data.time);
  };
  source.connect(tap);
}

function closeInput() {
  source?.disconnect();
  source?.stop?.();
  tap?.disconnect();
  stream?.getTracks().forEach((t) => t.stop());
  source = stream = tap = null;
  audioSession('playback');
}

async function listInputs() {
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  $('input').replaceChildren(new Option('Default microphone', ''), ...devices.filter((d) => d.deviceId && d.deviceId !== 'default').map((d) => new Option(d.label || 'Microphone', d.deviceId)));
  $('input').value = settings.input;
  if ($('input').selectedIndex < 0) $('input').value = '';
}

async function listen() {
  try {
    await ensureAudio();
    resetListening();
    await openInput();
    setState('listening');
    keepAwake();
  } catch (err) {
    closeInput();
    setState('idle');
    const denied = err.name === 'NotAllowedError';
    $('message').textContent = denied
      ? 'Microphone access is off. Allow it for this page in your browser, then press Listen. You can also tap the tempo.'
      : `Couldn't open the microphone (${err.message}). Check the input in Settings, or tap the tempo.`;
  }
}

function play(bpm, barTime) {
  transport.start(bpm, barTime, ctx.currentTime + latency() + 0.05);
  setState('playing');
}

function playHeard() {
  play(heard.bpm, tracker.findOne(heard, transport.genre.beats));
}

// The count says exactly where the 1 is, so start there even if it is only just ahead.
function playCount({ bpm, one }) {
  tracker.preferredBpm = bpm;
  transport.start(bpm, one, one - 0.001);
  setState('playing');
}

// A typed tempo needs no microphone. One bar of clicks shows where the 1 is.
async function startTyped() {
  const bpm = Math.round(Number($('typed').value));
  if (!(bpm >= MIN_TYPED && bpm <= MAX_TYPED)) {
    $('message').textContent = `Type a tempo from ${MIN_TYPED} to ${MAX_TYPED}.`;
    $('typed').focus();
    $('typed').select(); // typing again replaces the bad number
    return;
  }
  settings.bpm = bpm;
  save();
  $('typed').blur(); // so pedal keys reach the app again
  await ensureAudio();
  resetListening();
  tracker.preferredBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, bpm));
  const { beats } = transport.genre;
  const one = ctx.currentTime + latency() + 0.3 + (beats * 60) / bpm;
  transport.start(bpm, one, one - 0.001, beats);
  setState('playing');
  keepAwake();
  if (settings.follow) openInput().catch(() => {}); // the drums still play without it
}

async function keepAwake() {
  wakeLock = await navigator.wakeLock?.request('screen').catch(() => null);
}

function resetListening() {
  tracker.reset();
  recent = [];
  heard = null;
  countIn = settings.start === 'strum' || settings.start === 'type' ? null : new CountIn(ctx.sampleRate, settings.start, transport.genre.beats);
}

function stop() {
  transport.stop();
  closeInput();
  wakeLock?.release();
  wakeLock = null;
  setState('idle');
}

// One control for everything, so a foot pedal can run the whole thing.
function main() {
  if (state === 'idle') settings.start === 'type' ? startTyped() : listen();
  else if (state === 'playing') stop();
  else if (heard) playHeard();
  else stop();
}

function analyse() {
  $('level').style.transform = `scaleX(${Math.min(1, Math.sqrt(peak) * 1.2)})`;
  peak = 0;
  if (state === 'listening' && !countIn) {
    const r = tracker.estimate();
    if (!r || r.confidence < 0.25) { recent = []; heard = null; return render(); }
    recent = [...recent, r].slice(-4);
    const bpms = recent.map((x) => x.bpm);
    const steady = recent.length === 4 && Math.max(...bpms) / Math.min(...bpms) < 1.03;
    heard = steady ? r : null;
    if (steady && settings.auto) {
      playHeard();
    }
    render();
  } else if (state === 'playing' && settings.follow && source) {
    const r = tracker.estimate({ near: transport.bpm });
    if (r && r.confidence > 0.35) transport.follow(r.bpm, r.beatTime);
    render();
  }
}

function schedule() {
  if (state !== 'playing') return;
  const lag = latency();
  for (const e of transport.advance(ctx.currentTime + lag + 0.12)) {
    const t = Math.max(ctx.currentTime, e.time - lag);
    if (e.click) drums.click(t, e.beat === 0 ? 1 : 0.7);
    if (e.kick) drums.kick(t, e.kick);
    if (e.snare) drums.snare(t, e.snare, e.stick);
    if (e.beat !== null) setTimeout(() => {
      if (state !== 'playing') return;
      showBeat(e.beat);
      if (e.click || e.beat === 0) $('message').textContent = e.click ? 'Counting you in.' : playingMessage();
    }, (t - ctx.currentTime) * 1000);
  }
}

async function tapTempo() {
  await ensureAudio();
  const now = ctx.currentTime;
  if (taps.length && now - taps.at(-1) > 2) taps = [];
  taps = [...taps, now].slice(-8);
  if (taps.length < 4) {
    $('message').textContent = `Keep tapping: ${4 - taps.length} more`;
    return;
  }
  const bpm = (60 * (taps.length - 1)) / (now - taps[0]);
  if (bpm < MIN_BPM || bpm > MAX_BPM) { $('message').textContent = `Tap between ${MIN_BPM} and ${MAX_BPM} BPM.`; return; }
  tracker.preferredBpm = bpm;
  // Taps carry no microphone delay; shifting by the latency cancels it out of the schedule.
  const beatTime = now + latency();
  if (state === 'playing') {
    transport.bpm = bpm;
  } else {
    play(bpm, beatTime + (60 / bpm) * (transport.genre.beats - ((taps.length - 1) % transport.genre.beats)));
  }
  render();
}

function scaleTempo(ratio) {
  if (state !== 'playing') return;
  const bpm = transport.bpm * ratio;
  if (bpm < MIN_BPM / 1.5 || bpm > MAX_BPM * 1.2) return;
  transport.scaleTempo(ratio);
  tracker.preferredBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, bpm));
  render();
}

function markOne() {
  if (state === 'playing') transport.markOne(ctx.currentTime + latency());
}

function setState(next) {
  state = next;
  if (state !== 'playing') showBeat(-1);
  render();
}

function showBeat(beat) {
  const count = transport.genre.beats;
  if ($('beats').children.length !== count) $('beats').replaceChildren(...Array.from({ length: count }, () => document.createElement('i')));
  [...$('beats').children].forEach((el, i) => el.classList.toggle('on', i === beat));
}

const playingMessage = () => (transport.clicks ? 'Counting you in.' : settings.follow ? 'Following your tempo.' : 'Holding this tempo.');

const START = {
  strum: { idle: 'Press Listen, then start playing on beat 1.', waltz: 'Press Listen, then start playing on beat 1.' },
  voice: { idle: 'Press Listen and say "1 … 2 … 1, 2, 3, 4". Play on the next 1.', waltz: 'Press Listen and say "1, 2, 3, 1, 2, 3". Play on the next 1.' },
  type: { idle: 'Type the tempo and press Start. One bar of clicks counts you in.', waltz: 'Type the tempo and press Start. One bar of clicks counts you in.' },
  taps: { idle: 'Press Listen and knock 4 even beats on the guitar. Play on the next 1.', waltz: 'Press Listen and knock 6 even beats on the guitar. Play on the next 1.' },
};

function render() {
  const waltz = transport.genre.beats === 3;
  for (const b of $('start').children) b.setAttribute('aria-pressed', b.dataset.start === settings.start);
  document.body.dataset.state = state;
  const typing = state === 'idle' && settings.start === 'type';
  $('typed').hidden = !typing;
  $('bpm').hidden = typing;
  const guess = state === 'playing' ? transport.bpm : recent.at(-1)?.bpm;
  $('bpm').textContent = guess && state !== 'idle' ? Math.round(guess) : '--';
  $('main').textContent = state === 'idle' ? (settings.start === 'type' ? 'Start' : 'Listen') : state === 'playing' ? 'Stop' : heard ? 'Start drums' : 'Cancel';
  $('message').textContent = {
    idle: START[settings.start][waltz ? 'waltz' : 'idle'],
    listening: countIn ? (countIn.onsets.length ? `Counting: heard ${countIn.onsets.length}.` : 'Ready for your count.') : heard ? 'Got it. Start the drums when you are ready.' : recent.length ? 'Finding your tempo. Keep it steady.' : 'Listening. Start playing on beat 1.',
    playing: playingMessage(),
  }[state];
  for (const id of ['half', 'double', 'one']) $(id).disabled = state !== 'playing';
  for (const b of $('genres').children) b.setAttribute('aria-pressed', b.dataset.id === settings.genre);
  for (const [row, key] of [['kicks', 'kickSound'], ['snares', 'snareSound']]) {
    for (const b of $(row).children) {
      b.setAttribute('aria-pressed', b.dataset.id === settings[key]);
      b.disabled = settings.kit !== 'acoustic';
    }
  }
}

function applySound() {
  if (!drums) return;
  drums.kit = settings.kit;
  drums.kickSound = kickById(settings.kickSound);
  drums.snareSound = snareById(settings.snareSound);
  drums.kickRing = settings.ring;
  drums.kickBus.gain.value = (settings.kick / 100) ** 2 * 1.4;
  drums.snareBus.gain.value = (settings.snare / 100) ** 2 * 1.4;
}

$('genres').replaceChildren(...GENRES.map((g) => {
  const b = document.createElement('button');
  b.textContent = g.name;
  b.dataset.id = g.id;
  b.onclick = () => {
    settings.genre = g.id;
    save();
    transport.setGenre(g);
    if (state === 'listening') resetListening();
    if (state !== 'playing') showBeat(-1);
    render();
  };
  return b;
}));

// Buttons that choose a drum sound and play it.
function soundButtons(row, sounds, key, hit) {
  $(row).replaceChildren(...sounds.map((sound) => {
    const b = document.createElement('button');
    b.textContent = sound.name;
    b.dataset.id = sound.id;
    b.onclick = async () => {
      settings[key] = sound.id;
      save();
      applySound();
      render();
      if (state !== 'idle') return; // playing: the next hit uses it; listening: a hit would be heard as a count
      await ensureAudio();
      await drums.loaded;
      if (state !== 'idle') return;
      const t = Math.max(ctx.currentTime + 0.05, 0.5); // the limiter muffles anything in its first moments
      hit(t);
      hit(t + 0.6);
    };
    return b;
  }));
}
soundButtons('kicks', KICKS, 'kickSound', (t) => drums.kick(t, 1));
soundButtons('snares', SNARES, 'snareSound', (t) => drums.snare(t, 1));

for (const b of $('start').children) {
  b.onclick = () => {
    settings.start = b.dataset.start;
    save();
    if (state === 'listening') { stop(); if (settings.start !== 'type') listen(); }
    render();
  };
}

$('typed').value = settings.bpm;
$('typed').onfocus = () => $('typed').select();
$('typed').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); startTyped(); } };

$('main').onclick = main;
$('tap').onclick = tapTempo;
$('one').onclick = markOne;
$('half').onclick = () => scaleTempo(0.5);
$('double').onclick = () => scaleTempo(2);

for (const id of ['kick', 'snare', 'ring', 'offset']) {
  $(id).value = settings[id];
  $(id).oninput = () => {
    settings[id] = Number($(id).value);
    $('offsetValue').textContent = `${settings.offset} ms`;
    save();
    applySound();
  };
}
$('offsetValue').textContent = `${settings.offset} ms`;
for (const id of ['auto', 'follow']) {
  $(id).checked = settings[id];
  $(id).onchange = () => {
    settings[id] = $(id).checked;
    if (id === 'follow' && state === 'playing') tracker.reset();
    save();
    render();
  };
}
$('kit').value = settings.kit;
$('kit').onchange = () => {
  settings.kit = $('kit').value;
  save();
  applySound();
  render();
};
$('input').onchange = async () => {
  settings.input = $('input').value;
  save();
  if (state !== 'idle') { stop(); await listen(); }
};

// Bluetooth page-turner pedals send arrow or page keys.
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input, select')) return;
  const action = { ' ': main, ArrowRight: main, PageDown: main, ArrowLeft: markOne, PageUp: markOne, 1: markOne, t: tapTempo }[e.key];
  if (!action) return;
  e.preventDefault();
  action();
});

// A call or a locked screen pauses the sound and drops the wake lock; pick both up again on return.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || state === 'idle') return;
  ctx.resume();
  keepAwake();
});

// Offline copy for the published app. Skipped in development, where it would serve old code.
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  const updating = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('No offline copy:', err.message));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating && state === 'idle') location.reload();
  });
}

showBeat(-1);
render();
