// Decides when each drum step plays. Times are when the beat should be HEARD; the caller subtracts latency.
import { stepsPerBar, level } from './patterns.js';

export class Transport {
  constructor(genre) {
    this.genre = genre;
    this.pending = null;
    this.running = false;
  }

  // barTime: the time of any beat 1. Playback begins at the first bar line after `now`.
  // clicks: how many count-in clicks to play on the beats just before that bar line.
  start(bpm, barTime, now, clicks = 0) {
    this.bpm = bpm;
    this.clicks = clicks;
    if (this.pending) { this.genre = this.pending; this.pending = null; }
    const bar = (60 / bpm) * this.genre.beats;
    this.nextTime = barTime + Math.ceil((now - barTime) / bar) * bar;
    this.step = 0;
    this.running = true;
  }

  stop() { this.running = false; }

  // Genre changes wait for the bar line, so a change mid-bar never stumbles.
  setGenre(genre) {
    if (this.running) this.pending = genre;
    else this.genre = genre;
  }

  // Returns every step due before `until`.
  advance(until) {
    const events = [];
    while (this.running && this.clicks > 0) {
      const time = this.nextTime - (this.clicks * 60) / this.bpm;
      if (time >= until) return events;
      events.push({ time, beat: this.genre.beats - this.clicks, click: true, kick: 0, snare: 0 });
      this.clicks--;
    }
    while (this.running && this.nextTime < until) {
      if (this.step === 0 && this.pending) { this.genre = this.pending; this.pending = null; }
      const { genre, step } = this;
      events.push({
        time: this.nextTime,
        beat: step % genre.stepsPerBeat === 0 ? step / genre.stepsPerBeat : null,
        kick: level(genre, 'kick', step),
        snare: level(genre, 'snare', step),
        stick: Boolean(genre.stick),
      });
      this.step = (step + 1) % stepsPerBar(genre);
      this.nextTime += 60 / this.bpm / genre.stepsPerBeat;
    }
    return events;
  }

  // Time of a beat near the playhead, for comparing with the player.
  beatReference() {
    return this.nextTime - ((this.step % this.genre.stepsPerBeat) * 60) / this.bpm / this.genre.stepsPerBeat;
  }

  // Ease toward the player instead of jumping.
  follow(bpm, beatTime) {
    const period = 60 / this.bpm;
    const beats = (beatTime - this.beatReference()) / period;
    const error = (beats - Math.round(beats)) * period;
    this.bpm += 0.2 * (bpm - this.bpm);
    this.nextTime += Math.max(-0.015, Math.min(0.015, 0.15 * error));
  }

  // The player says "beat 1 is at time t": renumber beats without moving them.
  markOne(t) {
    const { beats, stepsPerBeat } = this.genre;
    const ahead = Math.round((this.beatReference() - t) / (60 / this.bpm));
    this.step = (((ahead % beats) + beats) % beats) * stepsPerBeat + (this.step % stepsPerBeat);
  }

  // Half or double time, keeping beat 1 where it is. Beat 2 of the slow count is beat 3 of the fast one.
  scaleTempo(ratio) {
    const { beats, stepsPerBeat } = this.genre;
    const midBeat = this.step % stepsPerBeat !== 0;
    let beat = Math.ceil(this.step / stepsPerBeat);
    let time = midBeat ? this.beatReference() + 60 / this.bpm : this.nextTime;
    if (ratio < 1 && beat % 2) { beat++; time += 60 / this.bpm; } // the slow count has no such beat
    this.bpm *= ratio;
    this.nextTime = time;
    this.step = ((beat * ratio) % beats) * stepsPerBeat;
  }
}
