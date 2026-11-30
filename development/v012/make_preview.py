"""Copy only the files used by the V0.12 static preview into an empty directory."""
import argparse
import json
from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parents[2]


def pack(directory):
    directory.mkdir(exist_ok=True, parents=True)
    if any(directory.iterdir()):
        raise ValueError('Le dossier de destination doit être vide')
    shutil.copytree(ROOT / 'v012', directory / 'v012')
    shared = directory / 'v011'
    (shared / 'assets').mkdir(parents=True)
    shutil.copy2(ROOT / 'v011/assets.js', shared / 'assets.js')
    manifest = ROOT / 'v011/assets/scene.json'
    shutil.copy2(manifest, shared / 'assets/scene.json')
    for name in json.loads(manifest.read_text()):
        shutil.copy2(manifest.parent / (name + '.webp'), shared / 'assets')
    (directory / 'index.html').write_text(
        '<!doctype html>\n<html lang="fr"><meta charset="utf-8">\n'
        '<title>BENIN RUN V0.12</title>\n'
        '<meta http-equiv="refresh" content="0; url=./v012/index.html">\n'
        '<a href="./v012/index.html">Jouer à BENIN RUN V0.12</a></html>\n'
    )


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    pack(parser.parse_args().directory)
