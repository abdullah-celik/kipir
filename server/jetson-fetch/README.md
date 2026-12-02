# Kıpır home fetch service

A tiny private service for your own home server (built for a Jetson Nano, works on
any Linux box). It downloads a YouTube video with `yt-dlp` and streams it to the
Routine Studio, which extracts the dancer's poses in the browser. Videos are
deleted after an hour; routines made this way stay on your device.

> ⚠️ Downloading from YouTube is against YouTube's Terms of Service. Keep this
> private (Tailscale `serve`, never `funnel`), for personal practice only.

## Setup (no sudo)

Requires Tailscale on the server with HTTPS certificates enabled in the admin console,
and `ffmpeg` installed.

```bash
scp server.py setup.sh user@server:~/kipir-fetch-src/
ssh user@server 'bash ~/kipir-fetch-src/setup.sh'
```

`setup.sh` installs (in your home folder only) Python 3.12 via `uv`, `yt-dlp[default]`
and Deno, starts the service on `127.0.0.1:8787`, adds it to `crontab` (start at boot,
weekly yt-dlp update) and runs `tailscale serve --bg 8787`.

Then in the Studio: **▶ YouTube dance-along → Home server** → enter
`https://<server>.<tailnet>.ts.net` → **Check**.

## API

| Method | Path | |
|---|---|---|
| GET | `/health` | `{"ok": true, "ytdlp": "<version>"}` |
| POST | `/fetch` `{"url": "<youtube link>"}` | downloads (≤480p MP4, ≤15 min) → `{id, title, duration, uploader, video}` |
| GET | `/video/<id>.mp4` | the file, with HTTP Range support |

CORS allows only the origins in `KIPIR_ORIGINS` (default: the GitHub Pages site and
`http://localhost:5173`). Other settings: `KIPIR_PORT`, `KIPIR_DATA`, `KIPIR_KEEP_SECONDS`,
`KIPIR_MAX_DURATION`.

## Operations

```bash
tail -f ~/kipir-fetch/server.log                                  # logs
pkill -f kipir-fetch/server.py; nohup ~/kipir-fetch/run.sh &      # restart
tailscale serve --https=443 off                                   # stop exposing it
```
