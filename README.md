# Kıpır

A browser dance game that tracks your body with any device's camera. Pose detection runs fully on-device using [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker); no video leaves your device.

See [PLAN.md](PLAN.md) for the full project plan and milestones.

## New: auto-create moves from YouTube (v0.7)

- Studio → **🤖 From a YouTube link** → paste a link → **Load video** → **🤖 Watch & create moves**
- The browser asks to share **this tab**; Kıpır crops the capture to the YouTube player and extracts the dancer's moves as the video plays (no download, no server, nothing uploaded)
- Works for everyone in **Chrome or Edge on a computer**; on phones use screen recording + "Choose video", or "Dance along & record myself"
- Skips ads/buffering (video time not moving) and frames taken while the page scrolls; follows the middle dancer in group videos
- Routines made this way are "personal use": saved on the device, not exportable

## Optional: home server auto-extraction (v0.6)

- Studio → **▶ YouTube dance-along** → **🤖 Let my home server watch it**: your own server (e.g. a Jetson on Tailscale) downloads the video, and the Studio extracts the dancer's moves automatically, with no dancing needed
- Works on phones; the server is private to your Tailscale devices. See [server/jetson-fetch/](server/jetson-fetch/README.md)
- Routines made this way are "personal use": saved on the device, not exportable

## New: YouTube dance-along (v0.5)

- In the Studio, tap **▶ YouTube dance-along**, paste a link, and dance along while your camera records **your** poses (optionally at 0.75× or 0.5× speed)
- Set the beat grid and save: the routine plays over that YouTube video in the game (official embedded player, `youtube-nocookie.com`), with the video as the clock
- In the game, the video is the main view with a "next moves" box; your camera stays in the corner; practice speed 1× / 0.75× / 0.5×
- Nothing is downloaded from YouTube; only your own poses are saved. Dance-along routines follow someone else's choreography, so they're meant for personal practice

## Status: M4 (Routine Studio)

- **Routine Studio** (`studio.html`, linked from ⚙ Settings): turn a dance video into a routine
  1. Choose a video file, or record yourself dancing to a generated backing track
  2. Extract poses (on-device, MediaPipe Full model, 15 fps)
     - Group videos: tap **Pick dancer** to choose who to follow (default: the one in the middle); they're tracked frame to frame
  3. Set the beat grid: BPM (tap tempo), first move, a move every 1/2/4 beats
  4. Review the moves (untick bad ones), with a live coach preview and motion timeline
  5. Save to this device (appears in the game menu as "Mine") or download JSON
- Routine JSON files in `src/routine/data/` are added to the game at build time
- Rights are recorded with each routine (license, author, link); only pose data is kept

### From M3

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
  game/     game session, high scores, playtest report
  studio/   Routine Studio: extraction, beat grid, move generation
  youtube/  YouTube IFrame player wrapper + game clock
studio.html  Routine Studio page
  ui/       theme + preferences
scripts/copy-wasm.mjs   copies MediaPipe WASM into public/ (runs before dev/build)
```

The pose model files are loaded at runtime from Google's MediaPipe model storage.
