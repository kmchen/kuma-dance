import type { Dance } from './types.ts';

export const DANCE_NAME: Record<Dance, string> = {
  chacha: '恰恰',
  rumba: '伦巴',
  jive: '牛仔',
  samba: '桑巴',
};

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
