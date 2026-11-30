#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf 'Usage: %s DOSSIER_DE_TRAVAIL DOSSIER_NODE_MODULES [FICHIER_MESHY]\n' "$0" >&2
  exit 2
fi

build_dir=$(realpath -m "$1")
modules=$(realpath "$2")
meshy=${3:-}
if [ -n "$meshy" ]; then meshy=$(realpath "$meshy"); fi
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo"
mkdir -p "$build_dir"
export PYTHONDONTWRITEBYTECODE=1

python3 development/v012/recover_mother.py "$build_dir/mother.npz"
if [ -n "$meshy" ]; then
  blender -b -t 2 --factory-startup --python-exit-code 1 \
    --python development/v012/bind_meshy.py -- "$meshy" "$build_dir/mother.npz" \
    "$build_dir/mother-full.glb" --blend "$build_dir/mere.blend"
else
  blender -b -t 2 --factory-startup --python-exit-code 1 \
    --python development/v012/export_mother.py -- "$build_dir/mother.npz" \
    "$build_dir/mother-full.glb" --blend "$build_dir/mere.blend"
fi
transform="$modules/.bin/gltf-transform"
"$transform" simplify "$build_dir/mother-full.glb" "$build_dir/mother-lite.glb" \
  --ratio .38 --error .0035 --lock-border true
"$transform" webp "$build_dir/mother-lite.glb" "$build_dir/mother-webp.glb" \
  --formats jpeg --quality 94 --effort 85
"$transform" meshopt "$build_dir/mother-webp.glb" "$build_dir/mere.glb" \
  --level high --quantization-volume scene
python3 development/v012/audit_motion.py "$build_dir/mother.npz"
