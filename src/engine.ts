// Run engine: a clock-driven state machine. No UI, no YouTube; both are injected so it can be tested.
// The UI calls tick() about every 100 ms. All timing accumulates only while not paused.
import { pickRun, replacement, type Rng } from './pick.ts';
import type { Song } from './types.ts';

export const COUNTDOWN_S = 5;
export const FADE_S = 3;
export const GAP_MS = 3000;
export const CUE_TIMEOUT_MS = 10000;
const MAX_REPLACEMENTS = 8;

export interface PlayerPort {
  cue(videoId: string, start: number): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setVolume(v: number): void;
  getTime(): number;
}

export type PlayerState = 'unstarted' | 'ended' | 'playing' | 'paused' | 'buffering' | 'cued';
export type Phase = 'idle' | 'cueing' | 'countdown' | 'playing' | 'done' | 'stopped' | 'error';

export interface EngineView {
  phase: Phase;
  paused: boolean;
  index: number; // 0-based
  total: number;
  song: Song | null;
  run: Song[];
  countdown: number; // seconds left, valid in 'countdown'
  elapsed: number; // seconds of music played, valid in 'playing'
  duration: number;
  between: boolean; // true while waiting in the gap before dance 2 and 3
}

interface Deps {
  beep(freq: number, ms: number): void;
  now(): number;
  rng?: Rng;
}

export class Engine {
  private phase: Phase = 'idle';
  private paused = false;
  private pool: Song[] = [];
  private run: Song[] = [];
  private duration = 90;
  private idx = 0;
  private phaseMs = 0;
  private lastTick = 0;
  private cued = false;
  private armed = false;
  private played = 0;
  private count = COUNTDOWN_S;
  private vol = 100;
  private replacements = 0;

  private port: PlayerPort;
  private deps: Deps;

  constructor(port: PlayerPort, deps: Deps) {
    this.port = port;
    this.deps = deps;
  }

  start(pool: Song[], duration: number) {
    this.pool = pool;
    this.duration = duration;
    this.run = pickRun(pool, duration, this.deps.rng);
    this.replacements = 0;
    this.begin(0);
  }

  replay() {
    if (!this.run.length) return;
    this.replacements = 0;
    this.begin(0);
  }

  pause() {
    if (this.paused || !this.isActive()) return;
    this.paused = true;
    if (this.phase === 'countdown' || this.phase === 'playing') this.port.pause();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.phase === 'countdown' || this.phase === 'playing') this.port.play();
  }

  // Back to the home screen.
  reset() {
    if (this.isActive()) this.port.pause();
    this.phase = 'idle';
    this.paused = false;
    this.run = [];
    this.idx = 0;
    this.played = 0;
  }

  stop() {
    if (!this.isActive()) return;
    this.paused = false;
    this.phase = 'stopped';
    this.port.pause();
  }

  onPlayerState(s: PlayerState) {
    if (s === 'cued' && this.phase === 'cueing') this.cued = true;
  }

  onPlayerError() {
    if (this.isActive()) this.replaceCurrent();
  }

  tick() {
    const t = this.deps.now();
    const dt = this.lastTick ? t - this.lastTick : 0;
    this.lastTick = t;
    if (this.paused) return;
    switch (this.phase) {
      case 'cueing': return this.tickCueing(dt);
      case 'countdown': return this.tickCountdown(dt);
      case 'playing': return this.tickPlaying(dt);
    }
  }

  view(): EngineView {
    return {
      phase: this.phase,
      paused: this.paused,
      index: this.idx,
      total: this.run.length,
      song: this.run[this.idx] ?? null,
      run: this.run,
      countdown: this.count,
      elapsed: this.played,
      duration: this.duration,
      between: this.phase === 'cueing' && this.idx > 0,
    };
  }

  private isActive() {
    return this.phase === 'cueing' || this.phase === 'countdown' || this.phase === 'playing';
  }

  private begin(i: number) {
    if (!this.run.length) { this.phase = 'error'; return; }
    const song = this.run[i];
    this.idx = i;
    this.phase = 'cueing';
    this.paused = false;
    this.phaseMs = 0;
    this.cued = false;
    this.armed = false;
    this.played = 0;
    this.count = COUNTDOWN_S;
    this.vol = 100;
    this.lastTick = this.deps.now();
    this.port.setVolume(100);
    this.port.cue(song.videoId, song.start); // preloads during the gap
  }

  private replaceCurrent() {
    const alt = ++this.replacements <= MAX_REPLACEMENTS
      ? replacement(this.pool, this.run, this.idx, this.duration, this.deps.rng)
      : null;
    if (!alt) { this.phase = 'error'; this.port.pause(); return; }
    this.run = this.run.map((s, i) => (i === this.idx ? alt : s));
    this.begin(this.idx);
  }

  private tickCueing(dt: number) {
    this.phaseMs += dt;
    const minMs = this.idx > 0 ? GAP_MS : 0;
    if (this.cued && this.phaseMs >= minMs) return this.enterCountdown();
    if (!this.cued && this.phaseMs > CUE_TIMEOUT_MS) this.replaceCurrent();
  }

  // Start playing muted at the beginning of the countdown so the stream is buffered at GO.
  private enterCountdown() {
    this.phase = 'countdown';
    this.phaseMs = 0;
    this.count = COUNTDOWN_S;
    this.vol = 0;
    this.port.setVolume(0);
    this.port.play();
    this.deps.beep(660, 150);
  }

  private tickCountdown(dt: number) {
    this.phaseMs += dt;
    const left = Math.max(0, COUNTDOWN_S - Math.floor(this.phaseMs / 1000));
    if (left < this.count && left > 0) this.deps.beep(660, 150);
    this.count = left;
    if (this.phaseMs >= COUNTDOWN_S * 1000) this.go();
  }

  private go() {
    this.deps.beep(1320, 400);
    this.port.seek(this.run[this.idx].start);
    this.phase = 'playing';
    this.phaseMs = 0;
    this.armed = false;
    this.played = 0;
  }

  private tickPlaying(dt: number) {
    this.phaseMs += dt;
    const song = this.run[this.idx];
    const time = this.port.getTime();
    if (!this.armed) {
      // After the seek, getTime() can still report the old position for a moment; wait for the real start.
      if (Math.abs(time - song.start) < 1.5 || this.phaseMs > 4000) {
        this.armed = true;
        this.setVol(100);
      } else return;
    }
    this.played = Math.max(0, time - song.start);
    const left = this.duration - this.played;
    this.setVol(left < FADE_S ? Math.max(0, Math.round((left / FADE_S) * 100)) : 100);
    if (left <= 0) {
      this.port.pause();
      if (this.idx + 1 < this.run.length) this.begin(this.idx + 1);
      else this.phase = 'done';
    }
  }

  private setVol(v: number) {
    if (v !== this.vol) { this.vol = v; this.port.setVolume(v); }
  }
}
