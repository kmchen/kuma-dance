import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine, type PlayerPort } from './engine.ts';
import { eligible, pickRun } from './pick.ts';
import { danceFromTitle, isoToSeconds, parseDescription } from './parse.ts';
import type { Song } from './types.ts';

const MD = `[00:03](https://www.youtube.com/watch?v=zM6TQJod5XI&t=3s) E O Zumba E
[04:40](https://www.youtube.com/watch?v=zM6TQJod5XI&t=280s) Sambando
[07:17](https://www.youtube.com/watch?v=zM6TQJod5XI&t=437s) Hielo Y Fuego
[34:16](https://www.youtube.com/watch?v=zM6TQJod5XI&t=2056s) Mata Hari
[36:10](https://www.youtube.com/watch?v=zM6TQJod5XI&t=2170s&pp=0gcJCWMAwfN6Pr3D) Sambanera `;

test('parse markdown description, last song ends at video length', () => {
  const s = parseDescription(MD, 3600);
  assert.equal(s.length, 5);
  assert.deepEqual(s[1], { start: 280, end: 437, title: 'Sambando' });
  assert.equal(s[3].end - s[3].start, 114); // Mata Hari 1:54
  assert.deepEqual(s[4], { start: 2170, end: 3600, title: 'Sambanera' });
});

test('parse plain description (API form), ignores non-timestamp lines', () => {
  const s = parseDescription('Great mix!\n0:03 One\n4:40 Two\nsubscribe', 400);
  assert.deepEqual(s.map((x) => [x.start, x.end, x.title]), [[3, 280, 'One'], [280, 400, 'Two']]);
});

test('dance from title and ISO duration', () => {
  assert.equal(danceFromTitle('[1 HOUR] NON-STOP SAMBA MUSIC MIX'), 'samba');
  assert.equal(danceFromTitle('Cha-Cha-Cha mix'), 'chacha');
  assert.equal(danceFromTitle('Waltz'), null);
  assert.equal(isoToSeconds('PT1H0M12S'), 3612);
});

const mk = (dance: Song['dance'], start: number, len: number): Song => ({ videoId: 'v', start, end: start + len, dance, title: `${dance}${start}` });
const SONGS = [mk('samba', 0, 100), mk('samba', 200, 100), mk('samba', 400, 50), mk('rumba', 600, 100), mk('rumba', 800, 100), mk('jive', 1000, 30)];

test('pickRun never picks songs shorter than the duration', () => {
  for (let i = 0; i < 200; i++) {
    const run = pickRun(SONGS, 90);
    assert.equal(run.length, 3);
    assert.ok(run.every((s) => s.end - s.start >= 90));
    assert.ok(run.every((s) => s.dance !== 'jive'));
  }
  assert.equal(eligible(SONGS, 90).length, 4);
  assert.deepEqual(pickRun(SONGS, 500), []);
});

// Fake player + clock: time advances only while playing.
function setup(duration = 10, songs = SONGS) {
  let clock = 1000;
  const calls: string[] = [];
  const beeps: number[] = [];
  let pos = 0, playing = false, vol = 100, failNextCue = false;
  const port: PlayerPort = {
    cue: (_id, start) => { calls.push(`cue ${start}`); pos = start; playing = false; if (!failNextCue) queueMicrotask(() => engine.onPlayerState('cued')); else { failNextCue = false; queueMicrotask(() => engine.onPlayerError()); } },
    play: () => { calls.push('play'); playing = true; },
    pause: () => { calls.push('pause'); playing = false; },
    seek: (s) => { calls.push(`seek ${s}`); pos = s; },
    setVolume: (v) => { vol = v; },
    getTime: () => pos,
  };
  const engine: Engine = new Engine(port, { beep: (f) => beeps.push(f), now: () => clock, rng: () => 0 });
  const step = async (ms: number) => {
    for (let t = 0; t < ms; t += 100) {
      clock += 100;
      if (playing) pos += 0.1;
      engine.tick();
      await Promise.resolve();
    }
  };
  return { engine, step, calls, beeps, vol: () => vol, failNextCue: () => { failNextCue = true; } };
}

test('full run: 3 dances, countdown beeps, fade to 0, ends done', async () => {
  const { engine, step, beeps, calls, vol } = setup(10);
  engine.start(SONGS, 10);
  await step(200);
  assert.equal(engine.view().phase, 'countdown');
  await step(5200);
  assert.equal(engine.view().phase, 'playing');
  assert.ok(beeps.includes(1320));
  await step(8000); // 8 s into a 10 s song: fading (last 3 s)
  assert.ok(vol() < 100 && vol() > 0, `vol ${vol()}`);
  await step(2500);
  assert.equal(engine.view().index, 1);
  assert.equal(engine.view().between, true);
  await step(60000);
  assert.equal(engine.view().phase, 'done');
  assert.equal(calls.filter((c) => c.startsWith('cue')).length, 3);
  assert.equal(beeps.filter((f) => f === 1320).length, 3);
  assert.equal(beeps.filter((f) => f === 660).length, 15); // 5 per dance
});

test('pause freezes elapsed; resume continues; stop ends', async () => {
  const { engine, step } = setup(10);
  engine.start(SONGS, 10);
  await step(5400);
  engine.pause();
  const frozen = engine.view().elapsed;
  await step(5000);
  assert.equal(engine.view().elapsed, frozen);
  engine.resume();
  await step(2000);
  assert.ok(engine.view().elapsed > frozen + 1);
  engine.stop();
  assert.equal(engine.view().phase, 'stopped');
});

test('replay restarts the same 3 songs', async () => {
  const { engine, step } = setup(10);
  engine.start(SONGS, 10);
  const first = engine.view().run.map((s) => s.title);
  await step(80000);
  assert.equal(engine.view().phase, 'done');
  engine.replay();
  assert.equal(engine.view().phase, 'cueing');
  assert.deepEqual(engine.view().run.map((s) => s.title), first);
});

test('unplayable song is replaced by another of the same dance', async () => {
  const { engine, step, failNextCue } = setup(10, [...SONGS, mk('samba', 1200, 100), mk('samba', 1400, 100)]);
  failNextCue();
  engine.start([...SONGS, mk('samba', 1200, 100), mk('samba', 1400, 100)], 10);
  const firstDance = engine.view().song!.dance;
  const firstTitle = engine.view().song!.title;
  await step(300);
  assert.equal(engine.view().song!.dance, firstDance);
  assert.notEqual(engine.view().song!.title, firstTitle);
  assert.equal(engine.view().phase, 'countdown');
});

test('no eligible songs gives error phase', () => {
  const { engine } = setup(10);
  engine.start(SONGS, 999);
  assert.equal(engine.view().phase, 'error');
});
