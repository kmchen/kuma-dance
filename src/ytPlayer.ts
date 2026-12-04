// Thin wrapper over the official YouTube IFrame Player API (web only).
// This is the "audio layer" interface; the rest of the app only talks to YtPlayer.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type YtState = 'unstarted' | 'ended' | 'playing' | 'paused' | 'buffering' | 'cued';

export interface YtPlayer {
  cue(videoId: string, start: number): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setVolume(v: number): void; // 0..100
  getTime(): number; // seconds, synchronous
  destroy(): void;
}

const STATES: Record<number, YtState> = {
  [-1]: 'unstarted', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'cued',
};

let apiPromise: Promise<any> | null = null;
function loadApi(): Promise<any> {
  if ((window as any).YT?.Player) return Promise.resolve((window as any).YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      (window as any).onYouTubeIframeAPIReady = () => resolve((window as any).YT);
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

export async function createYtPlayer(
  host: HTMLElement,
  size: { width: number; height: number },
  on: { state: (s: YtState) => void; error: (code: number) => void },
): Promise<YtPlayer> {
  const YT = await loadApi();
  const el = document.createElement('div');
  host.appendChild(el);
  const p: any = await new Promise((resolve) => {
    const player = new YT.Player(el, {
      width: size.width,
      height: size.height,
      playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1, fs: 0 },
      events: {
        onReady: () => resolve(player),
        onStateChange: (e: any) => on.state(STATES[e.data] ?? 'unstarted'),
        onError: (e: any) => on.error(e.data),
      },
    });
  });
  return {
    cue: (id, start) => p.cueVideoById({ videoId: id, startSeconds: start }),
    play: () => p.playVideo(),
    pause: () => p.pauseVideo(),
    seek: (s) => p.seekTo(s, true),
    setVolume: (v) => p.setVolume(v),
    getTime: () => p.getCurrentTime(),
    destroy: () => p.destroy(),
  };
}
