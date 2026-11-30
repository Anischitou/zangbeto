"""Measure the distance-synchronized foot lock and authored pose bounds."""
import argparse
import json
from pathlib import Path

import numpy as np

from recover_mother import Choreography, SCALE, STRIDE, cache, refine_joints, surface_fits


def extent(data, clip, frame):
    low, high = float('inf'), -float('inf')
    rotation = data[clip+'_rotation'][frame]
    positions = data[clip+'_position'][frame]
    for i in range(len(data['parts'])):
        rest = data[f'{i}_vertices']
        weights = data[f'{i}_weights']
        for start in range(0, len(rest), 4096):
            sl = slice(start, start+4096)
            shifted = rest[sl, None] - data['joints'][None]
            y = np.einsum('kj,nkj->nk', rotation[:, 1, :], shifted) + positions[:, 1]
            height = (y * weights[sl]).sum(1) * SCALE
            low, high = min(low, height.min()), max(high, height.max())
    return {'lowest_vertex_m': round(low, 4), 'highest_vertex_m': round(high, 4)}


def audit(path):
    data = np.load(path)
    parts = cache()
    fits = surface_fits(parts)
    joint = refine_joints(fits)
    generator = Choreography(joint, fits, parts[2]['frames'][0])
    running = data['course_position']
    d = np.linspace(0, STRIDE, len(running))
    drift = {}
    for side, (start, end) in generator.contacts.items():
        foot = side+'foot'
        stance = (d >= start) & (d <= end)
        travel = d[stance]
        recovered = running[stance, list(data['names']).index(foot)]
        original = np.array([generator.measured(foot, x) for x in travel])
        drift[side] = {}
        for version, centers in (('v011', original), ('v012', recovered)):
            ground = centers[:, [0, 2]]*SCALE + np.column_stack((np.zeros(len(travel)), travel))
            drift[side][version] = (1000*np.ptp(ground, axis=0)).round(1).tolist()
    assert max(max(side['v012']) for side in drift.values()) <= 3
    assert np.max(abs(running[0]-running[-1]))*SCALE < .01
    return {
        'stance_ankle_range_mm_x_z': drift,
        'jump_apex': extent(data, 'saut', 28),
        'slide_central_pose': extent(data, 'glissade', 32),
        'run_contact_pose': extent(data, 'course', 8),
    }


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('input', type=Path)
    print(json.dumps(audit(cli.parse_args().input), indent=2))
