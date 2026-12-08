#!/usr/bin/env bash
# Renders the README cover and Rewind GIF from a fresh demo build.
set -euo pipefail
cd "$(dirname "$0")/../.."
export WORK="${WORK:-$PWD/media/assets-work}" PORT="${PORT:-4181}"
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $PORT is already in use." >&2; exit 1; fi
rm -rf "$WORK" && mkdir -p "$WORK/stage"
npm run preview >/dev/null
cp dist/preview/game.html assets/fonts/*.woff2 scripts/video/stage.html "$WORK/stage/"
mkdir -p "$WORK/stage/assets"
python3 -m http.server "$PORT" --directory "$WORK/stage" >/dev/null 2>&1 &
SERVER=$!; trap 'kill $SERVER' EXIT; sleep 1
WORK="$WORK/stage" node scripts/video/assets.mjs
