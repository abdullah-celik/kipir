#!/usr/bin/env bash
# Sets up the Kıpır fetch service in ~/kipir-fetch without sudo:
# a private Python (via uv), yt-dlp, and the Deno runtime yt-dlp uses
# for YouTube. Starts it, restarts it at boot (crontab), and exposes it
# privately over HTTPS with `tailscale serve` (tailnet only).
set -euo pipefail

APP="$HOME/kipir-fetch"
mkdir -p "$APP/videos"
cp "$(dirname "$0")/server.py" "$APP/server.py"

export PATH="$HOME/.local/bin:$HOME/.deno/bin:$PATH"

if ! command -v uv >/dev/null; then
  echo "== installing uv (Python manager, user-only)"
  curl -LsSf https://astral.sh/uv/install.sh | sh
fi

echo "== Python 3.12 + yt-dlp in $APP/.venv"
uv venv --python 3.12 "$APP/.venv"
uv pip install --python "$APP/.venv/bin/python" --upgrade "yt-dlp[default]"

if ! command -v deno >/dev/null; then
  echo "== installing Deno (JavaScript runtime yt-dlp needs for YouTube)"
  curl -fsSL https://deno.land/install.sh | sh -s -- -y --no-modify-path
fi

cat > "$APP/run.sh" <<EOF
#!/usr/bin/env bash
export PATH="$HOME/.local/bin:$HOME/.deno/bin:\$PATH"
export KIPIR_YTDLP="$APP/.venv/bin/yt-dlp"
cd "$APP"
exec "$APP/.venv/bin/python" "$APP/server.py" >>"$APP/server.log" 2>&1
EOF
chmod +x "$APP/run.sh"

# Weekly yt-dlp update (YouTube changes often) + start at boot.
( crontab -l 2>/dev/null | grep -v kipir-fetch || true
  echo "@reboot sleep 20 && $APP/run.sh # kipir-fetch"
  echo "17 4 * * 1 $HOME/.local/bin/uv pip install -q --python $APP/.venv/bin/python --upgrade 'yt-dlp[default]' # kipir-fetch"
) | crontab -

echo "== (re)starting the service"
pkill -f "$APP/server.py" 2>/dev/null || true
pkill -f "http.server 8787" 2>/dev/null || true   # temporary test page, if still running
rm -rf "$HOME/kipir-test"
nohup "$APP/run.sh" >/dev/null 2>&1 &
sleep 2

echo "== exposing it on the tailnet over HTTPS"
tailscale serve --bg 8787

curl -s http://127.0.0.1:8787/health && echo
echo "Done. Private URL: https://$(tailscale status --json | "$APP/.venv/bin/python" -c 'import sys,json;print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')"
