"""Stage the V0.13 game and its shared runtime dependencies for static hosting."""
import argparse
import json
from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parents[2]


def pack(directory, comparisons=None):
    directory.mkdir(exist_ok=True, parents=True)
    if any(directory.iterdir()):
        raise ValueError('Le dossier de destination doit être vide')
    shutil.copytree(ROOT / 'v013', directory / 'v013')
    shutil.copytree(ROOT / 'v012/vendor', directory / 'v012/vendor')
    shared = directory / 'v011'
    (shared / 'assets').mkdir(parents=True)
    shutil.copy2(ROOT / 'v011/assets.js', shared / 'assets.js')
    manifest = ROOT / 'v011/assets/scene.json'
    shutil.copy2(manifest, shared / 'assets/scene.json')
    for name in json.loads(manifest.read_text()):
        shutil.copy2(manifest.parent / (name + '.webp'), shared / 'assets')
    (directory / 'index.html').write_text(
        '<!doctype html>\n<html lang="fr"><meta charset="utf-8">\n'
        '<title>BENIN RUN V0.13</title>\n'
        '<meta http-equiv="refresh" content="0; url=./v013/index.html">\n'
        '<a href="./v013/index.html">Jouer à BENIN RUN V0.13</a></html>\n'
    )
    if comparisons:
        gallery = directory / 'comparatifs'
        gallery.mkdir()
        films = [('course-et-gestes', 'Foulée, saut et glissade', 'comparatif-glissade'),
                 ('poursuite-et-ravin', 'Poursuite, forêt et ravin', 'comparatif-ravin')]
        sections = []
        for name, title, poster in films:
            for source in (name + '.mp4', poster + '.jpg'):
                shutil.copy2(comparisons / source, gallery)
            sections.append(f'<section><h2>{title}</h2><video controls playsinline preload="metadata" '
                            f'poster="{poster}.jpg" src="{name}.mp4"></video></section>')
        (gallery / 'index.html').write_text(
            '<!doctype html><html lang="fr"><meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width,initial-scale=1">\n'
            '<title>Comparatifs · BENIN RUN V0.13</title>\n'
            '<style>body{margin:0 auto;padding:24px 14px 40px;max-width:850px;background:#1a130e;'
            'color:#fff1d3;font:16px system-ui,sans-serif}a{color:#ffe0a3}h1{font-size:1.65rem}'
            'h2{font-size:1.15rem}video{display:block;width:100%;border-radius:5px}'
            'section{margin:26px 0}</style>\n'
            '<main><a href="../v013/">Jouer à la V0.13</a><h1>BENIN RUN · V0.12 et V0.13</h1>'
            '<p>Captures en navigateur mobile aux mêmes repères de jeu. Chaque image représente 100 ms de jeu.</p>'
            + ''.join(sections) + '</main></html>\n', encoding='utf-8'
        )


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    parser.add_argument('--comparatifs', type=Path)
    args = parser.parse_args()
    pack(args.directory, args.comparatifs)
