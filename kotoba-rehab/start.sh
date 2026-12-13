#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
PORT="${1:-8080}"
echo "「ことばの日記」を起動します..."
echo "ブラウザで http://localhost:${PORT} を開いてください（終了は Ctrl+C）"
python3 -m http.server "${PORT}"
