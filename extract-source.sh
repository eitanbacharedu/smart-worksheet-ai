#!/usr/bin/env sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$ROOT"
unzip -o Smart_Worksheet_AI_3.1.zip
SRC="$ROOT/Smart_Worksheet_AI_3.0"
[ -d "$SRC" ] || { echo "Archive source folder not found: $SRC" >&2; exit 1; }
cp -R "$SRC"/. "$ROOT"/
rm -rf "$SRC"
echo "Extracted Smart Worksheet AI 3.1 into repository root."
