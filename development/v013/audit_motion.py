"""Verify the retargeted motion before Blender export, in game metres and degrees."""
import argparse
import json
from pathlib import Path

import numpy as np

from motion import JUMP_HEIGHT, LANDING, SCALE, SIDES, STRIDE, TAKEOFF, air_height


def angle(a, b):
    cos = np.sum(a*b, axis=1) / np.linalg.norm(a, axis=1) / np.linalg.norm(b, axis=1)
    return np.rad2deg(np.arccos(np.clip(cos, -1, 1)))


def audit(data):
    names = data['names'].tolist()
    run, jump, slide = (data[key + '_position'] * SCALE for key in ('course', 'saut', 'glissade'))
    rot = data['course_rotation']
    t = np.linspace(0, 1, len(run))
    hips = names.index('pelvis')
    chest = names.index('chest')
    torso = run[:, chest] - run[:, hips]
    lean = np.rad2deg(np.arctan2(torso[:, 2], torso[:, 1]))
    axis = run[:, names.index('R_thigh')] - run[:, names.index('L_thigh')]
    yaw = np.rad2deg(np.arctan2(-axis[:, 2], axis[:, 0]))
    out = {'stride_m': STRIDE, 'torso_forward_deg': [lean.min(), lean.max()],
           'pelvis_yaw_deg': [yaw.min(), yaw.max()], 'legs': {}}
    for i, side in enumerate(SIDES):
        hip, knee, ankle, wrist = (names.index(side + name) for name in ('thigh', 'shin', 'foot', 'hand'))
        first, last = data['contacts'][i]
        supported = (t >= first) & (t <= last)
        sole = run[supported, ankle] + (rot[supported, ankle] @ data['anchors'][i]) * SCALE
        sole[:, 2] += t[supported] * STRIDE
        range_m = np.linalg.norm(np.ptp(sole, axis=0))
        knee_flexion = 180 - angle(run[:, hip]-run[:, knee], run[:, ankle]-run[:, knee])
        forward = slide[len(slide)//2, ankle, 2] - slide[len(slide)//2, hips, 2]
        assert range_m < .012 and knee_flexion.max() > 60 and forward > .65
        out['legs'][side] = {
            'support_patch_drift_m': range_m, 'knee_flexion_deg': [knee_flexion.min(), knee_flexion.max()],
            'wrist_fore_aft_m': np.ptp(run[:, wrist, 2]), 'slide_ankle_ahead_m': forward,
        }
    apex = air_height((TAKEOFF + LANDING)/2)
    assert abs(apex-JUMP_HEIGHT) < .0001 and air_height(0) == air_height(1) == 0
    out.update(jump_ballistic_apex_m=apex, jump_pelvis_max_m=jump[:, hips, 1].max(),
               slide_pelvis_min_m=slide[:, hips, 1].min())
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('npz', type=Path)
    args = parser.parse_args()
    out = audit(np.load(args.npz))
    print(json.dumps(out, indent=2))
