# Latin Heat Simulator: v1 Implementation Plan

> **Scope change (web only):** No Play Store, so no $25 developer fee, no 12-tester closed test, no EAS Build, no Expo Go. v1 ships as an Expo web app (static export, hosted free on GitHub Pages) that can be installed as a PWA on Android. Playback uses the YouTube IFrame API directly (`src/ytPlayer.ts`), not `react-native-youtube-iframe` (no web support). `expo-keep-awake` becomes the browser Wake Lock API. Phase 5 becomes `npx expo export -p web` plus a GitHub Pages deploy. Native Android/iOS can return later without a rewrite.

## Goal
Free Android app (Expo, React Native, TypeScript, Chinese UI). The user picks a duration (up to 2:30). A run of 3 random dances (cha-cha, rumba, jive, samba) plays. Each dance has a countdown, then a song from its real start, then a fade-out at the chosen time, then a gap, then the next dance automatically. Pause, stop and replay are supported. Audio comes only through the official YouTube IFrame embed.

## Decisions carried from the interview
- Official embed only. The player must stay visible (YouTube requires a minimum size of about 200x200), so we show a small player and do not hide it. "No video" means no video UI of our own.
- Index parsed from video descriptions, hosted as static JSON, bundled copy as fallback.
- Countdown is a local sound plus an on-screen number. No accounts, ads or payments.
- Foreground only, screen kept awake. Ads in the embed are accepted for v1.
- Stack: Expo with TypeScript. Use `expo-audio` for the countdown sound (`expo-av` was removed in SDK 55), `expo-keep-awake`, and `react-native-youtube-iframe`. Pin versions with `npx expo install` and check compatibility at scaffold time.

## Phase 0: Prerequisites (you, in parallel, start now)
1. Create the Google Play developer account (one-time fee). A new personal account needs a closed test with at least 12 opted-in testers for 14 continuous days before production access (Google Play Console help). Start recruiting testers early. Budget about 3 weeks for the first release.
2. Create the GitHub Pages repo for the privacy policy and the hosted `songs.json`.
3. Get a YouTube Data API key later. Keep it in a local `.env`, never in chat or in the app.

## Phase 1: Timing prototype (go/no-go gate)
Minimal Expo screen that plays one video from a given second, fades volume to 0 and stops at exactly N seconds, then loads a second video during a countdown.
Measure on your physical phone:
- start offset accuracy after `seekTo`/`loadVideoById`
- fade-out end error
- load delay when switching videos (cue first, then play after the countdown)
- how often ads interrupt
Exit criteria: end error under about 1 second, and the gap is predictable. If this fails, we revisit the audio layer before building more.

## Phase 2: Index pipeline (offline Node script, `tools/build-index`)
1. Input: list of video IDs plus optional overrides (`{videoId: dance}`).
2. Fetch description and duration via the YouTube Data API (`videos.list`, `snippet` and `contentDetails`).
3. Parse lines like `[00:03](https://...&t=3s) Title` with a regex on the `t=(\d+)s` parameter and the trailing text. Trim whitespace, ignore extra params such as `pp=`.
4. Each song's end is the next song's start. The last song ends at the video duration.
5. The dance type comes from the title keywords (SAMBA, CHA CHA, RUMBA, JIVE) unless overridden. Flag videos it can't classify.
6. Output `songs.json`: `{videoId, start, end, dance, title}`. A report lists unparsed videos and lines.
7. Unit tests: parser on the sample description (16 songs, "Mata Hari" is 114 s), last-song end, malformed lines.
8. Publish `songs.json` to GitHub Pages and copy it into the app as the bundled fallback.

## Phase 3: Run engine (pure TypeScript, no UI)
- `pickRun(songs, duration, rng)`: choose 3 dances at random (repeats allowed unless you object), then a random song per dance with `end - start >= duration`.
- `replacement` logic: when a song fails to play (error callback), pick another song of the same dance and continue.
- State machine: `idle → countdown → playing → fading → gap → countdown … → finished`, plus `paused` and `stopped`. Replay restarts the same 3 songs.
- Timing is driven by the player's current time polled about every 250 ms, not by a long `setTimeout`, so pause and seek stay consistent. The fade ramps `setVolume` over roughly the last 3 seconds, ending at exactly the duration.
- Preload: `cueVideoById(id, start)` during the previous gap, then `playVideo()` when the countdown ends.
- Unit tests for `pickRun` and the state machine with a fake clock and fake player.

## Phase 4: App UI (Chinese)
- Home: duration picker (up to 2:30), Start button.
- Run screen: dance name, countdown or elapsed timer, small embedded player, pause, stop and replay controls, progress for dance 1/2/3 of 3.
- Settings: none in v1. Keep the screen awake during a run, with a notice that the app must stay in the foreground.
- Error states: no network (use the bundled index, but playback still needs a network), embed blocked, all songs of a dance failing.

## Phase 5: Release
- Test a full run on your phone: 3 dances without touching the screen, plus pause, stop and replay.
- Privacy policy page on GitHub Pages. The store text must not claim downloads or offline use.
- EAS Build for an Android App Bundle, then Play Console internal test, then closed test (12 testers, 14 days), then a production request.
- Basic crash reporting is optional. Skip for v1 unless you want it.

## Definition of done for v1
A user picks a duration and taps Start. A run of 3 random dances plays on a real Android phone with countdown, correct song start, fade-out at the chosen time and a gap, with no manual steps. Pause, stop and replay work. The app is live in at least the Play closed test.

## Assumptions to confirm during build
Replay uses the same 3 songs. The gap is 5 to 10 seconds. Dances may repeat in a run. Fade length is about 3 seconds.

## Risks
Ads can interrupt a run. Playback stops if the screen locks or a call comes in. Timing precision is unproven until Phase 1. Play review might question an app built on one channel. The 12 tester rule adds weeks. The app depends on one channel's videos staying embeddable.
