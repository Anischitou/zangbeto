#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 3 ]; then
  printf 'Usage: %s DOSSIER_DE_TRAVAIL DOSSIER_NODE_MODULES FICHIER_MESHY\n' "$0" >&2
  exit 2
fi

build_dir=$(realpath -m "$1")
modules=$(realpath "$2")
meshy=$(realpath "$3")
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo"
mkdir -p "$build_dir"
export PYTHONDONTWRITEBYTECODE=1

python3 development/v012/recover_mother.py "$build_dir/cache.npz"
python3 development/v013/motion.py "$build_dir/cache.npz" "$build_dir/mother.npz" "$build_dir"
blender -b -t 2 --factory-startup --python-exit-code 1 \
  --python development/v013/export.py -- "$meshy" "$build_dir/mother.npz" \
  "$build_dir/mere-full.glb" "$build_dir/mere-v013.blend"
transform="$modules/.bin/gltf-transform"
"$transform" simplify "$build_dir/mere-full.glb" "$build_dir/mere-lite.glb" \
  --ratio .38 --error .0035 --lock-border true
"$transform" webp "$build_dir/mere-lite.glb" "$build_dir/mere-webp.glb" \
  --formats jpeg --quality 94 --effort 85
"$transform" meshopt "$build_dir/mere-webp.glb" "$build_dir/mere.glb" \
  --level high --quantization-volume scene
