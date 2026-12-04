import { type Dance, type Song, songLength } from './types.ts';

export type Rng = () => number;
const choice = <T>(xs: T[], rng: Rng): T => xs[Math.floor(rng() * xs.length)];
const same = (a: Song, b: Song) => a.videoId === b.videoId && a.start === b.start;

// Songs long enough for the chosen duration. Short songs are never picked (A7).
export const eligible = (songs: Song[], duration: number) => songs.filter((s) => songLength(s) >= duration);

// 3 random dances (repeats allowed), then a random eligible song per dance, avoiding repeated songs.
export function pickRun(songs: Song[], duration: number, rng: Rng = Math.random, count = 3): Song[] {
  const pool = eligible(songs, duration);
  const dances = [...new Set(pool.map((s) => s.dance))] as Dance[];
  if (!dances.length) return [];
  const run: Song[] = [];
  for (let i = 0; i < count; i++) {
    const dance = choice(dances, rng);
    const fresh = pool.filter((s) => s.dance === dance && !run.some((r) => same(r, s)));
    run.push(choice(fresh.length ? fresh : pool.filter((s) => s.dance === dance), rng));
  }
  return run;
}

// Replacement for a song that failed to play: same dance, not already in the run.
export function replacement(songs: Song[], run: Song[], index: number, duration: number, rng: Rng = Math.random): Song | null {
  const bad = run[index];
  const fresh = eligible(songs, duration).filter((s) => s.dance === bad.dance && !run.some((r) => same(r, s)));
  return fresh.length ? choice(fresh, rng) : null;
}
