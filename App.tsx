// Latin heat simulator (web). UI only: timing lives in src/engine.ts, YouTube in src/ytPlayer.ts.
import { useEffect, useRef, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { beep, unlockAudio } from './src/beep';
import { Engine, type EngineView } from './src/engine';
import { loadSongs } from './src/songs';
import { DANCE_NAME, fmtTime } from './src/strings';
import type { Song } from './src/types';
import { keepAwake } from './src/wakeLock';
import { createYtPlayer } from './src/ytPlayer';

const DURATIONS = Array.from({ length: 9 }, (_, i) => 30 + i * 15); // 0:30 .. 2:30
const STORE = 'kuma.duration';
const readDuration = () => {
  try {
    const n = Number(localStorage.getItem(STORE));
    return DURATIONS.includes(n) ? n : 90;
  } catch { return 90; }
};
const isActive = (v: EngineView | null) => !!v && ['cueing', 'countdown', 'playing'].includes(v.phase);

export default function App() {
  const engine = useRef<Engine | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<EngineView | null>(null);
  const [duration, setDuration] = useState(readDuration);
  const [bgWarn, setBgWarn] = useState(false);
  const activeRef = useRef(false);
  activeRef.current = isActive(view);

  useEffect(() => { void loadSongs().then(setSongs); }, []);

  useEffect(() => {
    const host = document.getElementById('yt-host');
    if (!host) return;
    let dead = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    createYtPlayer(host, { width: 320, height: 200 }, {
      state: (s) => engine.current?.onPlayerState(s),
      error: () => engine.current?.onPlayerError(),
    }).then((p) => {
      if (dead) return p.destroy();
      const e = new Engine(p, { beep, now: Date.now });
      engine.current = e;
      timer = setInterval(() => { e.tick(); setView(e.view()); }, 100);
      setReady(true);
    });
    return () => { dead = true; clearInterval(timer); };
  }, []);

  const active = isActive(view);
  useEffect(() => { keepAwake(active); }, [active]);

  useEffect(() => {
    const onHide = () => { if (document.hidden && activeRef.current) setBgWarn(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  const start = () => {
    unlockAudio(); // inside the tap, so the browser allows the countdown beeps
    setBgWarn(false);
    engine.current?.start(songs, duration);
    setView(engine.current!.view());
  };
  const act = (f: (e: Engine) => void) => { f(engine.current!); setView(engine.current!.view()); };
  const pickDuration = (d: number) => {
    setDuration(d);
    try { localStorage.setItem(STORE, String(d)); } catch { /* optional */ }
  };

  const phase = view?.phase ?? 'idle';
  const home = phase === 'idle';
  const finished = phase === 'done' || phase === 'stopped' || phase === 'error';

  return (
    <SafeAreaView style={s.root}>
      <View style={s.page}>
        {home ? (
          <Home songs={songs} ready={ready} duration={duration} onPick={pickDuration} onStart={start} />
        ) : (
          <Run view={view!} />
        )}

        {!home && (
          <View style={s.row}>
            {active && (
              <>
                <Btn label={view!.paused ? '继续' : '暂停'} onPress={() => act((e) => (view!.paused ? e.resume() : e.pause()))} />
                <Btn label="停止" danger onPress={() => act((e) => e.stop())} />
              </>
            )}
            {finished && (
              <>
                {phase !== 'error' && <Btn label="重新开始" primary onPress={() => act((e) => e.replay())} />}
                <Btn label="返回" onPress={() => act((e) => e.reset())} />
              </>
            )}
          </View>
        )}

        {bgWarn && active && <Text style={s.warn}>页面曾被切到后台,计时可能不准。请保持此页面在前台。</Text>}

        {/* The embedded YouTube player must stay visible (YouTube policy), so it sits below the controls. */}
        <View style={s.playerCard}>
          <View nativeID="yt-host" style={s.host} />
        </View>
        {!!view?.song && phase === 'playing' && <Text style={s.muted}>{view.song.title}</Text>}
      </View>
    </SafeAreaView>
  );
}

function Home(p: { songs: Song[]; ready: boolean; duration: number; onPick: (d: number) => void; onStart: () => void }) {
  const dances = [...new Set(p.songs.map((x) => x.dance))].map((d) => DANCE_NAME[d]).join('、');
  return (
    <View style={s.section}>
      <Text style={s.title}>拉丁舞比赛模拟</Text>
      <Text style={s.sub}>随机三支舞,依次播放,模拟真实比赛</Text>
      <Text style={s.label}>每支舞的时长</Text>
      <View style={s.chips}>
        {DURATIONS.map((d) => (
          <Pressable key={d} onPress={() => p.onPick(d)} style={[s.chip, d === p.duration && s.chipOn]}>
            <Text style={[s.chipText, d === p.duration && s.chipTextOn]}>{fmtTime(d)}</Text>
          </Pressable>
        ))}
      </View>
      <Btn label={p.ready && p.songs.length ? '开始比赛' : '加载中…'} primary big disabled={!p.ready || !p.songs.length} onPress={p.onStart} />
      <Text style={s.muted}>曲库 {p.songs.length} 首{dances ? `(${dances})` : ''}。比赛期间请保持屏幕常亮,并停留在此页面。</Text>
    </View>
  );
}

function Run({ view }: { view: EngineView }) {
  const { phase, song, index, total } = view;
  const name = song ? DANCE_NAME[song.dance] : '';
  return (
    <View style={s.section}>
      <Text style={s.sub}>{phase === 'error' ? '' : `第 ${Math.min(index + 1, total)} / ${total} 支`}</Text>
      <Text style={s.dance}>{phase === 'error' ? '无法播放' : name}</Text>
      {phase === 'cueing' && <Text style={s.status}>{view.between ? '稍作休息,下一支舞即将开始' : '准备中…'}</Text>}
      {phase === 'countdown' && <Text style={s.count}>{view.countdown || 'GO'}</Text>}
      {phase === 'playing' && (
        <>
          <Text style={s.time}>{fmtTime(view.elapsed)}</Text>
          <Text style={s.sub}>/ {fmtTime(view.duration)}</Text>
          <View style={s.bar}><View style={[s.barFill, { width: `${Math.min(100, (view.elapsed / view.duration) * 100)}%` }]} /></View>
        </>
      )}
      {phase === 'done' && <Text style={s.status}>比赛结束</Text>}
      {phase === 'stopped' && <Text style={s.status}>已停止</Text>}
      {phase === 'error' && <Text style={s.status}>没有可播放的曲目,请稍后重试。</Text>}
      {view.paused && <Text style={s.paused}>已暂停</Text>}
    </View>
  );
}

function Btn(p: { label: string; onPress: () => void; primary?: boolean; danger?: boolean; big?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={p.disabled}
      onPress={p.onPress}
      style={[s.btn, p.primary && s.btnPrimary, p.danger && s.btnDanger, p.big && s.btnBig, p.disabled && s.btnOff]}
    >
      <Text style={[s.btnText, p.primary && { color: '#1a0f14' }]}>{p.label}</Text>
    </Pressable>
  );
}

const BG = '#14121a', CARD = '#211e2b', TEXT = '#f4f1f7', MUTED = '#a29cb0', ACCENT = '#ff5c8a';
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  page: { width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 24, gap: 16 },
  section: { alignItems: 'center', gap: 12, minHeight: 300, justifyContent: 'center' },
  title: { color: TEXT, fontSize: 30, fontWeight: '800' },
  sub: { color: MUTED, fontSize: 16, textAlign: 'center' },
  label: { color: TEXT, fontSize: 15, marginTop: 8, alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch' },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: CARD, minWidth: 64, alignItems: 'center' },
  chipOn: { backgroundColor: ACCENT },
  chipText: { color: TEXT, fontSize: 16, fontVariant: ['tabular-nums'] },
  chipTextOn: { color: '#1a0f14', fontWeight: '700' },
  dance: { color: TEXT, fontSize: 56, fontWeight: '800' },
  status: { color: TEXT, fontSize: 20, textAlign: 'center' },
  count: { color: ACCENT, fontSize: 120, fontWeight: '800', lineHeight: 130 },
  time: { color: TEXT, fontSize: 72, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bar: { alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: CARD, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: ACCENT },
  paused: { color: ACCENT, fontSize: 20, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12, justifyContent: 'center' },
  btn: { paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12, backgroundColor: CARD, minWidth: 96, alignItems: 'center' },
  btnPrimary: { backgroundColor: ACCENT },
  btnDanger: { backgroundColor: '#3a2430' },
  btnBig: { alignSelf: 'stretch', paddingVertical: 18, marginTop: 8 },
  btnOff: { opacity: 0.5 },
  btnText: { color: TEXT, fontSize: 18, fontWeight: '700' },
  warn: { color: '#ffd166', textAlign: 'center', fontSize: 14 },
  muted: { color: MUTED, fontSize: 13, textAlign: 'center' },
  playerCard: { alignSelf: 'center', borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  host: { width: 320, height: 200 },
});
