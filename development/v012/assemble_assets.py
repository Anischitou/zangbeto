"""Reassemble the original assets, checking every SHA-256 from the handoff."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import struct
import tempfile


def basename(name):
    if not name or Path(name).name != name:
        raise ValueError(f'Nom de fichier inattendu {name!r}')
    return name


def assemble(manifest, parts, destination):
    destination.mkdir(parents=True, exist_ok=True)
    inventory = json.loads(manifest.read_text())
    for entry in inventory:
        output = destination / basename(entry['output'])
        if output.exists():
            raise FileExistsError(output)
        with tempfile.TemporaryDirectory(dir=destination) as temporary:
            stage = Path(temporary) / output.name
            with stage.open('wb') as target:
                for part in entry['parts']:
                    source = parts / basename(part['name'])
                    with source.open('rb') as stream:
                        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
                        if source.stat().st_size != part['size'] or digest != part['sha256']:
                            raise ValueError(f'Fragment corrompu {source.name}')
                        stream.seek(0)
                        shutil.copyfileobj(stream, target)
            with stage.open('rb') as stream:
                magic, version, internal_length = struct.unpack('<4sII', stream.read(12))
                stream.seek(0)
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            if (magic, version, internal_length, stage.stat().st_size, digest) != (
                    b'glTF', 2, entry['size'], entry['size'], entry['sha256']):
                raise ValueError(f'GLB corrompu {output.name}')
            stage.rename(output)
        print(f'{output.name}  {entry["size"]} octets  SHA-256 {digest}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('manifest', type=Path)
    parser.add_argument('parts', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    assemble(args.manifest, args.parts, args.destination)
