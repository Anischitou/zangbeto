"""Combine matching browser checkpoints into two labelled H.264 review videos."""
import argparse
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont


FONT = Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
BG = '#1a130e'
GOLD = '#ffe0a3'
CAPTURES = [
    ('course-et-gestes', [(1, -3, 25, 'Foulée et appuis'),
                         (3, -8, 20, 'Impulsion et réception'),
                         (4, -7, 18, 'Glissade sous la branche')]),
    ('poursuite-et-ravin', [(2, -6, 24, 'Poursuite et profondeur du décor'),
                            (6, -14, 18, 'Approche et franchissement du ravin')]),
]


def checkpoints(directory):
    frames = sorted(directory.glob('[0-9][0-9][0-9].jpg'))
    same = {frame.read_bytes(): i for i, frame in enumerate(frames)}
    anchors = {i: same[(directory / f'repere-{i}.jpg').read_bytes()] for i in (1, 2, 3, 4, 5, 6)}
    return frames, anchors


def labeled(left, right, label):
    width, height = left.size
    assert right.size == left.size
    frame = Image.new('RGB', (width*2 + 36, height + 116), BG)
    draw = ImageDraw.Draw(frame)
    draw.text((12, 12), label, fill=GOLD, font=ImageFont.truetype(str(FONT), 24))
    draw.text((12, 55), 'V0.12', fill='white', font=ImageFont.truetype(str(FONT), 18))
    draw.text((width+24, 55), 'V0.13', fill='white', font=ImageFont.truetype(str(FONT), 18))
    frame.paste(left, (12, 82))
    frame.paste(right, (width+24, 82))
    draw.text((12, height+89), 'BENIN RUN  ·  Navigateur mobile  ·  1 image relevée toutes les 100 ms de jeu',
              fill=GOLD, font=ImageFont.truetype(str(FONT), 14))
    return frame


def pair(versions, anchor, offset, label):
    images = []
    for frames, anchors in versions:
        index = min(len(frames)-1, max(0, anchors[anchor]+offset))
        with Image.open(frames[index]) as frame:
            images.append(frame.convert('RGB'))
    return labeled(*images, label)


def make_movie(versions, segments, file):
    first = pair(versions, segments[0][0], segments[0][1], segments[0][-1])
    with subprocess.Popen([
        'ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pixel_format', 'rgb24',
        '-video_size', f'{first.width}x{first.height}', '-framerate', '10', '-i', '-',
        '-vf', 'fps=30', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(file),
    ], stdin=subprocess.PIPE) as pipe:
        for anchor, offset, count, title in segments:
            for i in range(count):
                pipe.stdin.write(pair(versions, anchor, offset+i, title).tobytes())
        pipe.stdin.close()
        assert pipe.wait() == 0


def run(directory, output):
    versions = [checkpoints(directory / v) for v in ('v012', 'v013')]
    output.mkdir(parents=True, exist_ok=True)
    for name, segments in CAPTURES:
        make_movie(versions, segments, output / (name + '.mp4'))
    for anchor, label, name in [
        (1, 'Foulée sur la latérite', 'comparatif-course'),
        (4, 'Glissade sous la branche', 'comparatif-glissade'),
        (6, 'Franchissement du ravin', 'comparatif-ravin'),
    ]:
        pair(versions, anchor, 0, label).save(output / (name + '.jpg'), quality=92)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('capture_frames', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    run(args.capture_frames, args.output)
