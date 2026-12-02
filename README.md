# Kıpır

A browser dance game that tracks your body with any device's camera. Pose detection runs fully on-device using [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker); no video leaves your device.

See [PLAN.md](PLAN.md) for the full project plan and milestones.

## Status: M3 (menu, routines, high scores)

- Phone-first layout: the coach is the big view, your camera is a small box (tap it or ⇄ to swap)
- Your own pose is drawn as a "ghost" over the coach, so you can compare at a glance
- Routine menu with 3 routines: Neon Warm-up (easy), Halay (medium, folk theme, davul + zurna-style music), Neon Groove (hard)
- Best score per routine and difficulty, saved on the device

### From M2

- ⚙ Settings: difficulty (Easy/Normal/Hard), timing offset, limb colour feedback, debug info, theme, model
- Results screen measures your timing and suggests an offset; "Copy playtest report" for testers
- See [PLAYTEST.md](PLAYTEST.md) for how to run the playtest

### From M1

- One routine, *Neon Warm-up* (112 BPM, 68 moves), with music generated in the browser (no licensing)
- Animated skeleton coach with a strip previewing the next moves
- Scoring by limb angles: PERFECT / GREAT / OK / MISS, combo, score, 0–5 stars
- Countdown, progress bar, results screen (2-player shows the winner)

### From M0

- Camera + live neon skeleton overlay (mirrored)
- 1 or 2 players in the same frame (P1 = left, P2 = right)
- "Whole body in view" check
- Themes: `neon` and `folk-neon`
- English + Turkish UI
- Lite/Full model switch, GPU with CPU fallback, FPS counter

## Develop

```bash
npm install
npm run dev
```

`npm run dev` serves on your local network too (`--host`). Phones need **HTTPS** for camera access, so test on a phone either with the deployed GitHub Pages site or through an HTTPS tunnel.

## Deploy

Pushing to `main` builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
One-time setup: in the repo, go to **Settings → Pages → Source: GitHub Actions**.

## Project layout

```
src/
  camera/   getUserMedia wrapper
  pose/     MediaPipe tracker, landmark helpers, One Euro smoothing
  render/   canvas drawing (mirrored video, skeletons)
  i18n/     en.json / tr.json + tiny t() helper
  routine/  routine format, key poses, routines/
  audio/    song synthesizer + player (audio clock = game clock)
  scoring/  angle matching + judge
  game/     game session
  ui/       theme + preferences
scripts/copy-wasm.mjs   copies MediaPipe WASM into public/ (runs before dev/build)
```

The pose model files are loaded at runtime from Google's MediaPipe model storage.
