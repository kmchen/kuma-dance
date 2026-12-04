import type { Dance } from './types.ts';

export interface ParsedSong {
  start: number;
  end: number;
  title: string;
}

const toSeconds = (ts: string) => ts.split(':').reduce((a, p) => a * 60 + Number(p), 0);

// Markdown form (copied from the rendered page): [00:03](https://...&t=3s) Title
const MD = /\[(\d{1,2}(?::\d{2}){1,2})\]\([^)]*?[?&]t=(\d+)s[^)]*\)\s*(.*)/;
// Plain form (what the YouTube Data API returns): 00:03 Title
const PLAIN = /^\s*(\d{1,2}(?::\d{2}){1,2})\s+(.+)$/;

export function parseDescription(description: string, videoDuration: number): ParsedSong[] {
  const found: { start: number; title: string }[] = [];
  for (const line of description.split(/\r?\n/)) {
    const md = MD.exec(line);
    if (md) {
      found.push({ start: Number(md[2]), title: md[3].trim() });
      continue;
    }
    const plain = PLAIN.exec(line);
    if (plain) found.push({ start: toSeconds(plain[1]), title: plain[2].trim() });
  }
  found.sort((a, b) => a.start - b.start);
  return found
    .map((f, i) => ({ ...f, end: i + 1 < found.length ? found[i + 1].start : videoDuration }))
    .filter((s) => s.title && s.end > s.start);
}

const KEYWORDS: [RegExp, Dance][] = [
  [/cha[\s-]?cha/i, 'chacha'],
  [/rumba/i, 'rumba'],
  [/jive/i, 'jive'],
  [/samba/i, 'samba'],
];

export function danceFromTitle(title: string): Dance | null {
  return KEYWORDS.find(([re]) => re.test(title))?.[1] ?? null;
}

// ISO 8601 duration from the YouTube API, e.g. PT1H0M12S
export function isoToSeconds(iso: string): number {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) throw new Error(`bad duration: ${iso}`);
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}
