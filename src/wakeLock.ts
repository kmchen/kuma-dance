// Keep the screen on during a run (Screen Wake Lock API). Silently does nothing where unsupported.
let lock: WakeLockSentinel | null = null;
let wanted = false;

async function acquire() {
  try { lock = (await navigator.wakeLock?.request('screen')) ?? null; } catch { lock = null; }
}

export function keepAwake(on: boolean) {
  wanted = on;
  if (on) void acquire();
  else { void lock?.release(); lock = null; }
}

// The browser drops the lock when the tab is hidden; take it back when the tab returns.
document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') void acquire();
});
