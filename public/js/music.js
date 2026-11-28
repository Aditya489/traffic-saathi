// Demo music player. Plays an original tune generated in the browser that
// matches the song's mood (calm or upbeat) - never the real recording.
// It ducks automatically: almost silent while the driver talks, quieter while
// Saathi speaks, back up afterwards.
import { onState, getState } from './voice.js';

const player = {
  ctx: null, master: null, timer: null, step: 0, track: null, playing: false, level: 'normal',

  start(track) {
    this.stopSound();
    this.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    this.ctx.resume?.();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(this.ctx.destination);
    this.track = track;
    this.playing = true;
    this.step = 0;
    const tick = track.mood === 'upbeat' ? 300 : 2400;
    this.timer = setInterval(() => this.beat(), tick);
    this.beat();
    this.duck();
    emit();
  },

  // Raag-flavoured: Yaman-like chords for calm songs, a bouncy Bilawal arpeggio for upbeat ones.
  beat() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.track?.mood !== 'upbeat') {
      const chords = [[220, 277.18, 329.63], [196, 246.94, 293.66], [174.61, 220, 261.63], [196, 246.94, 311.13]];
      const chord = chords[this.step++ % chords.length];
      chord.forEach((f, i) => this.note(f, t + i * 0.09, 3.2, 'sine', 0.16));
      this.note(chord[0] / 2, t, 3.2, 'triangle', 0.1);
    } else {
      const scale = [261.63, 293.66, 329.63, 392, 440, 523.25];
      const pattern = [0, 2, 4, 5, 4, 2, 3, 1];
      this.note(scale[pattern[this.step % pattern.length]], t, 0.26, 'triangle', 0.2);
      if (this.step % 4 === 0) this.kick(t);
      if (this.step % 8 === 0) this.note(130.81, t, 1.2, 'sine', 0.16);
      this.step++;
    }
  },

  note(freq, when, dur, type, vol) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + Math.min(0.4, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.master);
    o.start(when);
    o.stop(when + dur + 0.05);
  },

  kick(when) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(140, when);
    o.frequency.exponentialRampToValueAtTime(45, when + 0.15);
    g.gain.setValueAtTime(0.45, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    o.connect(g).connect(this.master);
    o.start(when);
    o.stop(when + 0.25);
  },

  duck() {
    if (!this.master) return;
    const s = getState();
    const base = this.level === 'low' ? 0.22 : this.level === 'high' ? 0.75 : 0.5;
    const target = !this.playing ? 0.0001 : s === 'listening' ? 0.03 : s === 'speaking' ? 0.1 : base;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  },

  pause() { this.playing = false; this.duck(); emit(); },
  resume() { if (this.track) { this.playing = true; this.ctx?.resume?.(); this.duck(); emit(); } },
  volume(level) { this.level = level; this.duck(); emit(); },

  stopSound() {
    clearInterval(this.timer);
    this.timer = null;
    if (this.master) {
      const m = this.master;
      m.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      setTimeout(() => m.disconnect(), 700);
      this.master = null;
    }
  },

  stop() {
    this.stopSound();
    this.track = null;
    this.playing = false;
    emit();
  },
};

const subs = new Set();
function emit() { subs.forEach((fn) => fn({ track: player.track, playing: player.playing, level: player.level })); }
export function onMusic(fn) { subs.add(fn); return () => subs.delete(fn); }

onState(() => player.duck());

/** Applies a music action from the server: play / pause / resume / volume / stop. */
export function musicAction(m) {
  if (!m) return;
  if (m.action === 'play' && m.track) player.start(m.track);
  else if (m.action === 'pause') player.pause();
  else if (m.action === 'resume') player.resume();
  else if (m.action === 'volume') player.volume(m.level);
  else if (m.action === 'stop') player.stop();
}

export const musicState = () => ({ track: player.track, playing: player.playing, level: player.level });
