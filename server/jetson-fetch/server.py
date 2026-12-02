#!/usr/bin/env python3
"""
Kıpır fetch service for a home server (e.g. a Jetson Nano on Tailscale).

Downloads a YouTube video with yt-dlp and serves it to the Routine Studio,
which extracts the poses in the browser. Files are deleted after an hour.

Meant to run privately: bind to localhost and expose it only to your own
devices with `tailscale serve` (never Funnel / the public internet).

Endpoints
  GET  /health                  -> {"ok": true, "ytdlp": "<version>"}
  POST /fetch  {"url": "..."}   -> {"id", "title", "duration", "uploader", "video"}
  GET  /video/<id>.mp4          -> the video (supports Range requests)
"""

import json
import os
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HOST = os.environ.get("KIPIR_HOST", "127.0.0.1")
PORT = int(os.environ.get("KIPIR_PORT", "8787"))
DATA = os.path.expanduser(os.environ.get("KIPIR_DATA", "~/kipir-fetch/videos"))
YTDLP = os.environ.get("KIPIR_YTDLP", "yt-dlp")
KEEP_SECONDS = int(os.environ.get("KIPIR_KEEP_SECONDS", "3600"))
MAX_DURATION = int(os.environ.get("KIPIR_MAX_DURATION", "900"))  # 15 minutes
ALLOWED_ORIGINS = {
    o.strip()
    for o in os.environ.get(
        "KIPIR_ORIGINS", "https://abdullah-celik.github.io,http://localhost:5173"
    ).split(",")
    if o.strip()
}

# Small, widely playable files are plenty for pose detection: H.264 MP4 up
# to 480p (iPhone-friendly), falling back to the classic 360p MP4 (itag 18).
FORMAT = (
    "bv*[height<=480][vcodec^=avc1]+ba[ext=m4a]/"
    "b[height<=480][ext=mp4][vcodec^=avc1]/18/b[height<=480]"
)

VIDEO_ID = re.compile(r"^[\w-]{11}$")
VIDEO_PATH = re.compile(r"^/video/([\w-]{11})\.mp4$")
download_lock = threading.Lock()

os.makedirs(DATA, exist_ok=True)


def youtube_id(url: str):
    """Extract the 11-char video id from common YouTube URL shapes, else None."""
    url = url.strip()
    if VIDEO_ID.match(url):
        return url
    try:
        u = urlparse(url)
    except ValueError:
        return None
    host = (u.hostname or "").lower()
    host = re.sub(r"^(www\.|m\.)", "", host)
    vid = None
    if host == "youtu.be":
        vid = u.path.lstrip("/")[:11]
    elif host in ("youtube.com", "music.youtube.com", "youtube-nocookie.com"):
        vid = (parse_qs(u.query).get("v") or [None])[0]
        m = re.match(r"^/(?:shorts|embed|live|v)/([\w-]{11})", u.path)
        if not vid and m:
            vid = m.group(1)
    if vid and VIDEO_ID.match(vid[:11]):
        return vid[:11]
    return None


def paths(vid: str):
    return os.path.join(DATA, vid + ".mp4"), os.path.join(DATA, vid + ".json")


def fetch(vid: str) -> dict:
    """Download (or reuse a recent download of) a video; return its metadata."""
    video, meta = paths(vid)
    if os.path.exists(video) and os.path.exists(meta):
        os.utime(video)  # keep it a little longer
        with open(meta) as f:
            return json.load(f)
    with download_lock:  # one download at a time on a small board
        cmd = [
            YTDLP,
            "--no-playlist",
            "--no-progress",
            "--match-filter", "duration <= %d & !is_live" % MAX_DURATION,
            "--max-filesize", "400M",
            "-f", FORMAT,
            "--merge-output-format", "mp4",
            "-o", video,
            "-j", "--no-simulate",
            "https://www.youtube.com/watch?v=" + vid,
        ]
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=900)
        if proc.returncode != 0 or not os.path.exists(video):
            err = proc.stderr.decode("utf-8", "replace").strip().splitlines()
            raise RuntimeError(err[-1] if err else "download failed")
        info = json.loads(proc.stdout.decode("utf-8", "replace").strip().splitlines()[-1])
        out = {
            "id": vid,
            "title": info.get("title") or vid,
            "duration": info.get("duration"),
            "uploader": info.get("uploader") or info.get("channel") or "",
            "video": "/video/%s.mp4" % vid,
        }
        with open(meta, "w") as f:
            json.dump(out, f)
        return out


def cleanup_loop():
    while True:
        now = time.time()
        for name in os.listdir(DATA):
            p = os.path.join(DATA, name)
            try:
                if now - os.path.getmtime(p) > KEEP_SECONDS:
                    os.remove(p)
            except OSError:
                pass
        time.sleep(600)


def ytdlp_version() -> str:
    try:
        return subprocess.run([YTDLP, "--version"], stdout=subprocess.PIPE, timeout=30).stdout.decode().strip()
    except Exception:  # noqa: BLE001
        return "missing"


class Handler(BaseHTTPRequestHandler):
    server_version = "kipir-fetch/1"

    # ----- CORS (the Studio runs on GitHub Pages) -----
    def cors(self):
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")
            self.send_header("Access-Control-Expose-Headers", "Content-Length, Content-Range")
            # Chrome's Private Network Access: a public site calling a 100.x address.
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def send_json(self, code: int, body: dict):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {"ok": True, "ytdlp": ytdlp_version()})
        m = VIDEO_PATH.match(self.path.split("?")[0])
        if m:
            return self.send_video(m.group(1))
        self.send_json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/fetch":
            return self.send_json(404, {"error": "not found"})
        try:
            length = min(int(self.headers.get("Content-Length") or 0), 4096)
            body = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self.send_json(400, {"error": "bad request"})
        vid = youtube_id(str(body.get("url", "")))
        if not vid:
            return self.send_json(400, {"error": "not a YouTube link"})
        try:
            return self.send_json(200, fetch(vid))
        except subprocess.TimeoutExpired:
            return self.send_json(504, {"error": "download took too long"})
        except Exception as e:  # noqa: BLE001
            return self.send_json(502, {"error": str(e)[:300]})

    def send_video(self, vid: str):
        video, _ = paths(vid)
        if not os.path.exists(video):
            return self.send_json(404, {"error": "expired, fetch it again"})
        size = os.path.getsize(video)
        start, end = 0, size - 1
        rng = self.headers.get("Range")
        m = re.match(r"bytes=(\d*)-(\d*)$", rng or "")
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                end = int(m.group(2)) if m.group(2) else size - 1
            else:  # suffix range: last N bytes
                start = max(0, size - int(m.group(2)))
            end = min(end, size - 1)
            if start > end:
                self.send_response(416)
                self.cors()
                self.send_header("Content-Range", "bytes */%d" % size)
                self.end_headers()
                return
            self.send_response(206)
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        else:
            self.send_response(200)
        self.cors()
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Cache-Control", "private, max-age=3600")
        self.end_headers()
        with open(video, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(256 * 1024, left))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    return
                left -= len(chunk)

    def log_message(self, fmt, *args):  # quieter logs, no client addresses
        sys.stderr.write("%s %s\n" % (time.strftime("%H:%M:%S"), fmt % args))


if __name__ == "__main__":
    threading.Thread(target=cleanup_loop, daemon=True).start()
    print("kipir-fetch on http://%s:%d (data: %s)" % (HOST, PORT, DATA), flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
