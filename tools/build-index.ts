// Builds src/data/songs.json from video descriptions.
// Source per video: the YouTube Data API when YT_API_KEY is set, else tools/descriptions/<id>.json
// ({title, description, durationSec}). Run: node tools/build-index.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { danceFromTitle, isoToSeconds, parseDescription } from '../src/parse.ts';
import type { Dance, Song } from '../src/types.ts';

// dance overrides the title keyword; single = a one-song video (whole video is the song)
interface VideoEntry { id: string; dance?: Dance; single?: boolean }
interface Source { title: string; description: string; durationSec: number; durationAssumed?: boolean }

const videos: VideoEntry[] = JSON.parse(readFileSync('tools/videos.json', 'utf8'));
const key = process.env.YT_API_KEY;

async function fromApi(id: string): Promise<Source> {
  const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${id}&key=${key}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`YouTube API ${res.status} for ${id}`);
  const item = (await res.json()).items?.[0];
  if (!item) throw new Error(`video not found: ${id}`);
  return { title: item.snippet.title, description: item.snippet.description, durationSec: isoToSeconds(item.contentDetails.duration) };
}

function fromFile(id: string): Source | null {
  const path = `tools/descriptions/${id}.json`;
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

const songs: Song[] = [];
const problems: string[] = [];
for (const v of videos) {
  const src = key ? await fromApi(v.id) : fromFile(v.id);
  if (!src) { problems.push(`${v.id}: skipped, set YT_API_KEY or add tools/descriptions/${v.id}.json`); continue; }
  const dance = v.dance ?? danceFromTitle(src.title);
  if (!dance) { problems.push(`${v.id}: cannot tell the dance from "${src.title}" (add "dance" in tools/videos.json)`); continue; }
  const parsed = v.single
    ? [{ start: 0, end: src.durationSec, title: src.title }]
    : parseDescription(src.description, src.durationSec);
  if (!parsed.length) problems.push(`${v.id}: no timestamps found`);
  if (src.durationAssumed) problems.push(`${v.id}: video length is assumed (${src.durationSec}s), last song end may be wrong`);
  for (const p of parsed) songs.push({ videoId: v.id, start: p.start, end: p.end, dance, title: p.title });
}

writeFileSync('src/data/songs.json', JSON.stringify(songs, null, 1) + '\n');
console.log(`wrote ${songs.length} songs from ${videos.length} videos`);
for (const p of problems) console.warn('WARN', p);
// Also publish next to the web app so the hosted copy can be updated without a rebuild.
writeFileSync('public/songs.json', JSON.stringify(songs) + '\n');
