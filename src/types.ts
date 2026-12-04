export type Dance = 'chacha' | 'rumba' | 'jive' | 'samba';
export const DANCES: Dance[] = ['chacha', 'rumba', 'jive', 'samba'];

export interface Song {
  videoId: string;
  start: number; // seconds into the video
  end: number; // seconds; next song's start, or the video length
  dance: Dance;
  title: string;
}

export const songLength = (s: Song) => s.end - s.start;
