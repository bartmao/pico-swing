#!/bin/bash
# Rebuilds assets/swing_dj.glb from the 动感秋千 blend: Blender export, then meshopt compression (8.6 MB -> ~1.4 MB).
set -e
cd "$(dirname "$0")"
SRC=${1:-"../../../../downloads/session-codex_app_server_pending_2efafcb7-20cf-4576-bbe8-5dc3ef85e827/downloads/动感秋千-原图中缝修正.blend"}
/Applications/Blender.app/Contents/MacOS/Blender -b "$SRC" -P export_dj_glb.py -- "$PWD/swing_dj_raw.glb" | grep -E '^(EQ|EXPORTED)'
# -kn/-km keep the named hook nodes and materials the game looks up
npx --yes gltfpack -i swing_dj_raw.glb -o swing_dj.glb -cc -kn -km
rm swing_dj_raw.glb
ls -la swing_dj.glb
