#!/usr/bin/env bash
# Records the 90-second Wend video from the standalone demo.
# Needs: macOS `say`, ffmpeg, python3, and `npx playwright install chromium` once.
set -euo pipefail
cd "$(dirname "$0")/../.."
export WORK="${WORK:-$PWD/media/video-work}" PORT="${PORT:-4180}"
VOICE="${VOICE:-Ava (Premium)}"
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is already in use; a stale server would record the wrong build. Stop it or set PORT." >&2; exit 1
fi
rm -rf "$WORK" && mkdir -p "$WORK/stage" "$WORK/vo"
npm run preview >/dev/null
cp dist/preview/game.html assets/fonts/*.woff2 scripts/video/stage.html "$WORK/stage/"
cp scripts/video/lines.txt "$WORK/vo/lines.txt"
python3 -m http.server "$PORT" --directory "$WORK/stage" >/dev/null 2>&1 &
SERVER=$!; trap 'kill $SERVER' EXIT; sleep 1
node scripts/video/maps.mjs
i=0; : > "$WORK/vo/durations.txt"
while IFS= read -r line; do
  i=$((i+1))
  say -v "$VOICE" -r "${RATE:-180}" -o "$WORK/vo/l$i.aiff" "$line"
  ffmpeg -y -loglevel error -i "$WORK/vo/l$i.aiff" -ar 48000 -ac 1 "$WORK/vo/l$i.wav"
  echo "$i $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$WORK/vo/l$i.wav")" >> "$WORK/vo/durations.txt"
done < "$WORK/vo/lines.txt"
node scripts/video/direct.mjs
python3 scripts/video/assemble.py "${OUT:-$PWD/media/wend-video.mp4}"
