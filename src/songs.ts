import bundled from './data/songs.json';
import type { Song } from './types.ts';

// Hosted copy next to the app (public/songs.json); falls back to the copy bundled in the app.
export async function loadSongs(): Promise<Song[]> {
  try {
    const res = await fetch('songs.json', { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length) return data as Song[];
    }
  } catch { /* offline or not hosted: use the bundled copy */ }
  return bundled as Song[];
}
