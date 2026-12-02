# Dance Just

A browser dance game that tracks your body with any device's camera. Pose detection runs fully on-device using [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker); no video leaves your device.

See [PLAN.md](PLAN.md) for the full project plan and milestones.

## Status: M0 (setup)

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
  ui/       theme + preferences
scripts/copy-wasm.mjs   copies MediaPipe WASM into public/ (runs before dev/build)
```

The pose model files are loaded at runtime from Google's MediaPipe model storage.
