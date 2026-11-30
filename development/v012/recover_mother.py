"""Recover a deform rig from the original V0.11 vertex cache.

Uses NumPy and SciPy. Coordinates in this stage are the original runner's
X-right, Y-up, Z-forward units. Blender converts and scales on export.
"""
import argparse
import gzip
import json
import re
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation, Slerp


ROOT = Path(__file__).resolve().parents[2]
STRIDE = 2.262
SCALE = 2.15
DISTANCES = np.array([0, .09, .214, .311, .451, .563, .675, .823, .933,
                      1.038, 1.108, 1.181, 1.305, 1.411, 1.547, 1.666,
                      1.781, 1.941, 2.067, 2.177, STRIDE])
# Anatomical landmarks in the shipping mesh's first pose. The final joint
# positions are refined against tracked surface points across the stride.
BIND = {
    'pelvis': (None, [.004, .598, -.009]),
    'spine': ('pelvis', [.012, .702, .044]),
    'chest': ('spine', [.022, .801, .050]),
    'head': ('chest', [.024, .972, .073]),
    'L_upperarm': ('chest', [-.082, .886, .046]),
    'L_forearm': ('L_upperarm', [-.104, .691, -.003]),
    'L_hand': ('L_forearm', [-.037, .709, .153]),
    'R_upperarm': ('chest', [.116, .884, .029]),
    'R_forearm': ('R_upperarm', [.100, .778, -.136]),
    'R_hand': ('R_forearm', [.134, .696, -.011]),
    'L_thigh': ('pelvis', [-.061, .563, -.008]),
    'L_shin': ('L_thigh', [-.069, .333, -.144]),
    'L_foot': ('L_shin', [-.077, .197, -.327]),
    'R_thigh': ('pelvis', [.063, .559, .002]),
    'R_shin': ('R_thigh', [.058, .292, .093]),
    'R_foot': ('R_shin', [.058, .082, .083]),
    'L_wrap': ('pelvis', [-.059, .576, -.016]),
    'L_hem': ('L_wrap', [-.065, .405, -.078]),
    'R_wrap': ('pelvis', [.059, .557, -.010]),
    'R_hem': ('R_wrap', [.060, .382, .041]),
}
SIDES = ('L_', 'R_')
PARTS = ('Torse et tête', 'Avant-bras', 'Jambes et sandales',
         'Doublure', 'Pagne wax', 'Ourlet')
IDENTITY = Rotation.identity()


def cache():
    source = (ROOT / 'v011/engine.js').read_text()
    descriptor = json.loads(re.search(r'const BODY_DESC=(\[.*?\]);', source)[1])
    data = gzip.decompress((ROOT / 'v011/assets/course.bin.gz').read_bytes())
    parts = []
    for desc in descriptor:
        n = desc['n']
        frames = np.frombuffer(data, '<i2', n * 60, desc['frames']).reshape(20, n, 3)
        parts.append({
            'frames': frames.cumsum(axis=0, dtype=np.int16).astype(float) / 20000,
            'faces': np.frombuffer(data, '<u2', desc['indexCount'], desc['indices']).reshape(-1, 3),
            'uv': np.frombuffer(data, '<u2', n * 2, desc['uv']).reshape(-1, 2) / 65535,
            'normals': np.frombuffer(data, 'i1', n * 3, desc['normals']).reshape(-1, 3) / 127,
        })
    return parts


def smooth(lo, hi, value):
    f = np.clip((value - lo) / (hi - lo), 0, 1)
    return f * f * (3 - 2 * f)


def fit_rigid(points, robust=False):
    """Rigid per-frame Procrustes fit to the same surface vertices."""
    weights = np.ones(points.shape[1])
    for _ in range(5 if robust else 1):
        center = np.average(points, axis=1, weights=weights)
        q = points - center[:, None, :]
        u, _, vh = np.linalg.svd(q.transpose(0, 2, 1) @ (q[0] * weights[:, None]))
        u[np.linalg.det(u @ vh) < 0, :, -1] *= -1
        matrix = u @ vh
        offsets = center - matrix @ center[0]
        residual = np.linalg.norm(q - q[0] @ matrix.transpose(0, 2, 1), axis=-1).mean(0)
        weights = 1 / (1 + (residual / max(np.median(residual) * .55, .00012)) ** 3)
    return matrix, offsets


def surface_fits(parts):
    def fit(part, predicate, robust=False):
        frames = parts[part]['frames']
        selected = frames[:, predicate(*frames[0].T)][:, ::3]
        if selected.shape[1] < 20:
            raise ValueError('Not enough cache vertices to estimate a bone')
        return fit_rigid(selected, robust)

    return {
        'pelvis': fit(4, lambda x, y, z: (y > .665) & (y < .730), True),
        'spine': fit(0, lambda x, y, z: (abs(x - .013) < .058) & (y > .726) & (y < .778)),
        'chest': fit(0, lambda x, y, z: (abs(x - .014) < .066) & (y > .806) & (y < .923), True),
        'head': fit(0, lambda x, y, z: y > 1.005),
        'L_upperarm': fit(0, lambda x, y, z: (x < -.071) & (y < .854) & (y > .747), True),
        'R_upperarm': fit(0, lambda x, y, z: (x > .085) & (y < .872) & (z < -.024), True),
        'L_forearm': fit(1, lambda x, y, z: (x < -.045) & (z > .016) & (z < .105), True),
        'R_forearm': fit(1, lambda x, y, z: (x > .09) & (z < -.035) & (z > -.105), True),
        'L_hand': fit(1, lambda x, y, z: z > .136),
        'R_hand': fit(1, lambda x, y, z: (x > .086) & (z > .018)),
        'L_thigh': fit(3, lambda x, y, z: (x < -.036) & (y > .40) & (y < .52), True),
        'R_thigh': fit(3, lambda x, y, z: (x > .037) & (y > .325) & (y < .44), True),
        'L_shin': fit(2, lambda x, y, z: (x < 0) & (y > .19) & (z > -.285) & (z < -.18), True),
        'R_shin': fit(2, lambda x, y, z: (x > 0) & (y > .125) & (y < .225)),
        'L_foot': fit(2, lambda x, y, z: (x < 0) & (z < -.29) & (y < .18), True),
        'R_foot': fit(2, lambda x, y, z: (x > 0) & (z > .099) & (y < .07)),
    }


def refine_joints(fits):
    points = {}
    for bone, (parent, point) in BIND.items():
        prior = np.asarray(point)
        if bone not in fits or parent not in fits:
            points[bone] = prior
            continue
        rotation, translation = fits[bone]
        parent_rotation, parent_translation = fits[parent]
        a = (parent_rotation - rotation).reshape(-1, 3)
        b = (translation - parent_translation).ravel()
        estimate = np.linalg.lstsq(np.vstack((a, 2.2 * np.eye(3))), np.r_[b, 2.2 * prior], rcond=None)[0]
        points[bone] = prior + np.clip(estimate - prior, -.036, .036)
    return points


def projection(vertices, start, end):
    edge = end - start
    return ((vertices - start) @ edge) / (edge @ edge)


def segment_distance(vertices, start, end):
    f = np.clip(projection(vertices, start, end), 0, 1)
    return np.linalg.norm(vertices - start - f[:, None] * (end - start), axis=1)


def weight_priors(part, vertices, joint):
    x, y, z = vertices.T
    w = {name: np.zeros(len(vertices)) for name in BIND}
    if part == 0:
        w['head'] = smooth(.932, 1.018, y)
        w['chest'] = (1 - w['head']) * smooth(.760, .844, y)
        w['spine'] = 1 - w['head'] - w['chest']
        for s, sign in zip(SIDES, (-1, 1)):
            d = segment_distance(vertices, joint[s+'upperarm'], joint[s+'forearm'])
            membership = smooth(.060, .094, sign * (x - .018)) * (1 - smooth(.034, .065, d))
            along = projection(vertices, joint[s+'upperarm'], joint[s+'forearm'])
            influence = membership * smooth(.03, .40, along)
            w[s+'upperarm'] = influence * (1 - smooth(.74, 1.10, along))
            w[s+'forearm'] = influence - w[s+'upperarm']
            for name in ('spine', 'chest', 'head'):
                w[name] *= 1 - influence
    elif part == 1:
        left = 1 - smooth(.052, .080, x)
        for s, membership in zip(SIDES, (left, 1 - left)):
            along = projection(vertices, joint[s+'forearm'], joint[s+'hand'])
            w[s+'upperarm'] = membership * (1 - smooth(-.21, .19, along))
            w[s+'hand'] = membership * smooth(.65, 1.14, along)
            w[s+'forearm'] = membership - w[s+'hand'] - w[s+'upperarm']
    elif part == 2:
        for s, membership in zip(SIDES, (x < 0, x >= 0)):
            along = projection(vertices, joint[s+'shin'], joint[s+'foot'])
            w[s+'thigh'] = membership * (1 - smooth(-.14, .20, along))
            w[s+'foot'] = membership * smooth(.65, 1.05, along)
            w[s+'shin'] = membership - w[s+'thigh'] - w[s+'foot']
    else:
        waist = smooth(.48, .666, y)
        # Both layers use the same continuous split through the center seam.
        left = 1 - smooth(-.050, .056, x)
        w['pelvis'] = waist
        for s, membership in zip(SIDES, (left, 1 - left)):
            if part == 3:
                lower = 1 - smooth(.28, .365, y)
                w[s+'thigh'] = (1 - waist) * membership * (1 - .35 * lower)
                w[s+'shin'] = (1 - waist) * membership * .35 * lower
            else:
                lower = 1 - smooth(.31, .48, y)
                w[s+'wrap'] = (1 - waist) * membership * (1 - lower)
                w[s+'hem'] = (1 - waist) * membership * lower
    return np.column_stack(list(w.values()))


def project_simplex(values):
    ordered = -np.sort(-values, axis=1)
    offset = (np.cumsum(ordered, axis=1) - 1) / np.arange(1, values.shape[1] + 1)
    return np.maximum(0, values - offset.max(1)[:, None])


def estimate_weights(part_index, frames, joint, fits):
    rest = frames[0]
    prior = weight_priors(part_index, rest, joint)
    if part_index >= 3:
        return prior
    # Keep the anatomical envelope and fit its weights to observed motion
    # on seam/transition vertices. Head, hands and feet remain rigid away
    # from the joints.
    result = prior.copy()
    names = list(BIND)
    samples = np.arange(1, 20, 2)
    for mask_at in range(0, len(rest), 4096):
        sl = slice(mask_at, mask_at + 4096)
        p = prior[sl]
        ids = np.argsort(p, axis=1)[:, -4:]
        base = np.take_along_axis(p, ids, 1)
        local = rest[sl]
        target = frames[samples, sl, :]
        traces = np.zeros((len(local), 10, 3, 4))
        for k in range(4):
            for i in np.unique(ids[:, k]):
                mask = ids[:, k] == i
                if names[i] not in fits or not np.any(base[mask, k] > 0):
                    continue
                matrix, offset = fits[names[i]]
                prediction = local[mask] @ matrix[samples].transpose(0, 2, 1) + offset[samples, None, :]
                traces[mask, :, :, k] = (prediction - target[:, mask]).transpose(1, 0, 2)
        traces = traces.reshape(len(local), -1, 4)
        gram = traces.transpose(0, 2, 1) @ traces + .010 * np.eye(4)
        step = 1 / np.maximum(np.abs(gram).sum(axis=2).max(axis=1), .010)
        weights = base.copy()
        for _ in range(18):
            cost = (gram @ weights[:, :, None])[:, :, 0] - .010 * base
            weights = project_simplex(np.where(base > .0001, weights - step[:, None] * cost, -100))
        result[sl] = 0
        np.put_along_axis(result[sl], ids, weights, axis=1)
    return result


def cmu_signals():
    """Retarget body signals from one measured CMU 111_24 stride."""
    hierarchy, motion = (ROOT / 'development/motion/CMU_111_24_run.bvh').read_text().split('MOTION')
    stack, joints, offsets, channels = [], [], [], []
    for line in hierarchy.splitlines():
        words = line.split()
        if not words:
            continue
        if words[0] in ('ROOT', 'JOINT', 'End'):
            pending = words[1] if words[0] != 'End' else None
        elif words[0] == '{':
            index = None if pending is None else len(joints)
            if index is not None:
                joints.append((pending, stack[-1] if stack else None))
            stack.append(index)
        elif words[0] == '}':
            stack.pop()
        elif words[0] == 'OFFSET' and stack[-1] is not None:
            offsets.append(list(map(float, words[1:])))
        elif words[0] == 'CHANNELS':
            channels.append(int(words[1]))
    frames = np.loadtxt(motion.splitlines()[3:])[283:406]
    positions, rotations, cursor = {}, [], 0
    for i, (name, parent) in enumerate(joints):
        count = channels[i]
        local = Rotation.from_euler('ZYX', frames[:, cursor+count-3:cursor+count], degrees=True)
        if parent is None:
            positions[name] = frames[:, cursor:cursor+3]
            rotations.append(local)
        else:
            positions[name] = positions[joints[parent][0]] + rotations[parent].apply(np.array(offsets[i]))
            rotations.append(rotations[parent] * local)
        cursor += count
    hips = positions['Hips']
    delta = hips[-1] - hips[0]
    delta[1] = 0
    forward = delta / np.linalg.norm(delta)
    spine = positions['Spine1'] - hips
    torso_yaw = (positions['RightArm'] - positions['LeftArm']) @ forward
    wrist = [(positions[s+'Hand'] - positions[s+'Arm']) @ forward for s in ('Right', 'Left')]
    curves = np.column_stack((hips[:, 1], spine @ forward, torso_yaw, *wrist))
    # Remove endpoint drift so the measured signals wrap without a pop.
    phase = np.linspace(0, 1, len(curves))[:, None]
    curves -= phase * (curves[-1] - curves[0])
    curves -= curves.mean(0)
    return curves / np.maximum(np.abs(curves).max(0), .001)


def unit(v):
    return v / max(np.linalg.norm(v), 1e-8)


def align(a, b):
    a, b = unit(a), unit(b)
    cross = np.cross(a, b)
    sin = np.linalg.norm(cross)
    cos = np.clip(a @ b, -1, 1)
    if sin < 1e-7:
        if cos > 0:
            return IDENTITY
        axis = np.array([1., 0, 0]) if abs(a[0]) < .9 else np.array([0., 1., 0.])
        return Rotation.from_rotvec(np.pi * unit(np.cross(a, axis)))
    return Rotation.from_rotvec(cross / sin * np.arctan2(sin, cos))


def mix_rotation(from_rot, to_rot, amount):
    return from_rot * Rotation.from_rotvec((from_rot.inv() * to_rot).as_rotvec() * amount)


def solve_chain(root, target, upper, lower, pole):
    axis = unit(target - root)
    span = np.clip(np.linalg.norm(target - root), abs(upper-lower) + .010, upper+lower-.003)
    projected = (span**2 + upper**2 - lower**2) / (2 * span)
    height = np.sqrt(max(upper**2 - projected**2, 0))
    bend = unit(pole - axis * (pole @ axis))
    return root + axis * projected + bend * height, root + axis * span


class Choreography:
    def __init__(self, joint, fits, leg_vertices):
        self.joint = joint
        self.motion = {name: Slerp(DISTANCES, Rotation.from_matrix(np.concatenate((r, r[:1]))))
                       for name, (r, _) in fits.items()}
        self.travel = {name: np.vstack(((r @ joint[name]) + t, joint[name]))
                       for name, (r, t) in fits.items()}
        self.cmu = cmu_signals()
        self.sole = {}
        for s, sign in zip(SIDES, (-1, 1)):
            x, y, z = leg_vertices.T
            mask = (x * sign > 0) & ((z < -.29) & (y < .18) if sign < 0 else y < .070)
            self.sole[s] = leg_vertices[mask] - joint[s+'foot']
        self.flat = {'L_': self.motion['L_foot'](DISTANCES[14]),
                     'R_': self.motion['R_foot'](DISTANCES[3])}
        self.contacts = {'L_': (DISTANCES[11], DISTANCES[16]),
                         'R_': (DISTANCES[1], DISTANCES[6])}

    def measured(self, name, d):
        return np.array([np.interp(d, DISTANCES, axis) for axis in self.travel[name].T])

    def height_for_floor(self, s, rotation):
        return .002 - rotation.apply(self.sole[s])[:, 1].min()

    def place(self, rotations, positions, name):
        parent = BIND[name][0]
        return positions[parent] + rotations[parent].apply(self.joint[name] - self.joint[parent])

    def limb(self, rotations, positions, names, target, pole):
        a, b, c = names
        root = self.place(rotations, positions, a)
        ab, bc = self.joint[b] - self.joint[a], self.joint[c] - self.joint[b]
        elbow, end = solve_chain(root, target, np.linalg.norm(ab), np.linalg.norm(bc), pole)
        for bone, baseline, goal in ((a, ab, elbow-root), (b, bc, end-elbow)):
            guess = rotations[bone]
            rotations[bone] = align(guess.apply(baseline), goal) * guess
        positions.update({a: root, b: elbow, c: end})

    def pose(self, phase, action='course'):
        d = phase * STRIDE
        rotations = {name: signal(d) for name, signal in self.motion.items()}
        measured_hips = self.measured('pelvis', d)
        hip = measured_hips.copy()
        hip[0] *= .62
        hip[1] -= .027
        hip[2] *= .55
        signals = [np.interp(phase, np.linspace(0, 1, len(self.cmu)), column)
                   for column in self.cmu.T]
        hip[1] += .013 * signals[0]
        rotations['spine'] = Rotation.from_euler('x', .045 + .035 * signals[1]) * rotations['spine']
        rotations['chest'] = Rotation.from_euler('yx', [.058 * signals[2], .065]) * rotations['chest']
        action_weight = 0.
        air = 0.
        if action == 'saut':
            action_weight = smooth(0, .21, phase) * (1 - smooth(.74, 1, phase))
            air = 1.030 * np.sin(np.pi * phase) / SCALE
            hip = (1-action_weight)*hip + action_weight*np.array([.002, .562, .018])
            hip[1] += air - .025 * np.sin(2 * np.pi * phase)**2
            self.torso(rotations, action_weight, (6, 17, 18, -5))
        elif action == 'glissade':
            action_weight = smooth(0, .23, phase) * (1 - smooth(.70, 1, phase))
            hip = (1-action_weight)*hip + action_weight*np.array([.004, .227, -.138])
            self.torso(rotations, action_weight, (21, 43, 51, 9))
        positions = {'pelvis': hip}
        for name in ('spine', 'chest', 'head'):
            positions[name] = self.place(rotations, positions, name)
        for i, s in enumerate(SIDES):
            sign = (-1, 1)[i]
            foot = s+'foot'
            ankle = self.measured(foot, d)
            start, stop = self.contacts[s]
            stance = smooth(start-.11, start, d) * (1 - smooth(stop, stop+.11, d))
            anchor = self.measured(foot, start)
            lock = np.array([anchor[0], self.height_for_floor(s, rotations[foot]),
                             anchor[2] - (d-start)/SCALE])
            ankle = (1-stance)*ankle + stance*lock
            ankle[1] = max(ankle[1], self.height_for_floor(s, rotations[foot]))
            hand = self.measured(s+'hand', d) + np.array([0, -.020, .065 * signals[3+i]])
            if action == 'saut':
                # Takeoff, then alternate knee tuck and reach, followed by
                # landing. Arm paths counterbalance the tucked leg.
                foot_goal = np.array([sign*.084, .20 + .060*i, .093 - .16*i])
                ankle = (1-action_weight)*ankle + action_weight*foot_goal
                ankle[1] += air
                rotations[foot] = mix_rotation(rotations[foot], self.flat[s], action_weight)
                hand_goal = np.array([sign*.165, .85 - .064*i, .275 - .095*i])
                hand = (1-action_weight)*hand + action_weight*hand_goal
                hand[1] += air
            elif action == 'glissade':
                ankle_goal = np.array([sign*.106, self.height_for_floor(s, self.flat[s]),
                                       .272 - .236*i])
                ankle = (1-action_weight)*ankle + action_weight*ankle_goal
                rotations[foot] = mix_rotation(rotations[foot], self.flat[s], action_weight)
                hand = (1-action_weight)*hand + action_weight*np.array([sign*.181, .292 + .07*i, .231])
            knee = self.measured(s+'shin', d)
            hip_socket = self.place(rotations, positions, s+'thigh')
            leg_pole = .33 * unit(knee - hip_socket) + np.array([sign*.12, 0, 1])
            self.limb(rotations, positions, (s+'thigh', s+'shin', foot), ankle, leg_pole)
            shoulder = self.place(rotations, positions, s+'upperarm')
            elbow = self.measured(s+'forearm', d) + np.array([0, air, 0])
            arm_pole = unit(elbow - shoulder) + np.array([sign*.3, -.65, -.22])
            if action == 'glissade':
                arm_pole += np.array([sign*.40, -.5, 0])*action_weight
            self.limb(rotations, positions, (s+'upperarm', s+'forearm', s+'hand'), hand, arm_pole)
            wrist = s+'hand'
            rotations[wrist] = mix_rotation(rotations[wrist], rotations[s+'forearm'], .16*action_weight)
            self.cloth(rotations, positions, s, phase, action_weight)
        return rotations, positions

    @staticmethod
    def torso(rotations, amount, degrees):
        for bone, angle in zip(('pelvis', 'spine', 'chest', 'head'), degrees):
            rotations[bone] = mix_rotation(rotations[bone],
                                           Rotation.from_euler('x', angle, degrees=True), amount)

    def cloth(self, rotations, positions, s, phase, action_weight):
        wrap, hem = s+'wrap', s+'hem'
        # The sewn waist follows the pelvis. The separate panels follow
        # the thigh with damped motion, and roll off at the hem.
        rotations[wrap] = mix_rotation(rotations['pelvis'], rotations[s+'thigh'], .81 + .15*action_weight)
        positions[wrap] = self.place(rotations, positions, wrap)
        ripple = .038 * np.sin(4*np.pi*phase + (.8 if s == 'L_' else 2.8)) * (1-.7*action_weight)
        rotations[hem] = (Rotation.from_euler('x', ripple) *
                          mix_rotation(rotations[wrap], rotations[s+'shin'], .20))
        positions[hem] = self.place(rotations, positions, hem)


def build(output):
    parts = cache()
    fits = surface_fits(parts)
    joint = refine_joints(fits)
    animation = Choreography(joint, fits, parts[2]['frames'][0])
    payload = {}
    names = list(BIND)
    for i, part in enumerate(parts):
        for key in ('faces', 'normals', 'uv'):
            payload[f'{i}_{key}'] = part[key]
        payload[f'{i}_vertices'] = part['frames'][0]
        payload[f'{i}_weights'] = estimate_weights(i, part['frames'], joint, fits)
    payload['joints'] = np.stack([joint[name] for name in names])
    payload['names'] = np.array(names)
    payload['parents'] = np.array([names.index(p) if p else -1 for p, _ in BIND.values()])
    payload['parts'] = np.array(PARTS)
    for clip, frames in (('course', 60), ('saut', 57), ('glissade', 63)):
        poses = [animation.pose(phase, clip) for phase in np.linspace(0, 1, frames+1)]
        payload[clip+'_rotation'] = np.array([[rot[name].as_matrix() for name in names] for rot, _ in poses])
        payload[clip+'_position'] = np.array([[pos[name] for name in names] for _, pos in poses])
    np.savez_compressed(output, **payload)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('output', type=Path)
    build(parser.parse_args().output)
