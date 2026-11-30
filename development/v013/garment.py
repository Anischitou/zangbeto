"""Bake skinned wax correctives from leg capsules, with sewn seams held in place."""
import numpy as np


SAMPLES = {
    "course": (0, .10, .20, .30, .40, .50, .60, .70, .80, .90),
    "saut": (.06,.15,.26,.42,.58,.72,.84,.93),
    "glissade": (.09,.18,.28,.48,.69,.81,.92),
}


def smooth(a, b, x):
    u = np.clip((x-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def skin_frame(data, part, rotation, translation):
    vertex = data[f"{part}_vertices"]
    weights = data[f"{part}_weights"]
    joints = data["joints"]
    linear = np.einsum("nb,bij->nij", weights, rotation)
    offsets = translation - (rotation @ joints[...,None]).squeeze(2)
    world = (linear @ vertex[...,None]).squeeze(2) + weights @ offsets
    return vertex,linear,world


def bind_panel_weights(data):
    names = data["names"].tolist()
    for part in (3, 4, 5):
        x, y, _ = data[f"{part}_vertices"].T
        weights = data[f"{part}_weights"]
        waist = smooth(.48, .666, y)
        left = 1 - smooth(-.050, .056, x)
        hem = 1 - smooth(.31, .48, y)
        weights.fill(0)
        weights[:, names.index("Hips")] = waist
        for side, blend in (("Left", left), ("Right", 1 - left)):
            panel = (1 - waist) * blend
            weights[:, names.index(side + "Wax")] = panel * (1 - hem)
            weights[:, names.index(side + "WaxHem")] = panel * hem


def skin_correctives(data):
    parts = (3, 4, 5)
    fabric = {"joints": data["joints"]}
    for key in ("vertices", "weights", "normals"):
        fabric[f"wax_{key}"] = np.concatenate([data[f"{i}_{key}"] for i in parts])
    vertex = fabric["wax_vertices"]
    lengths = [len(data[f"{i}_vertices"]) for i in parts]
    split_at = np.cumsum(lengths)[:-1]
    names = list(data["names"])
    indices = {name:names.index(name) for name in names}
    # The waist and knot remain held. The lower garment has clearance
    # against thigh and calf, even on the longer forward slide pose.
    loose = 1-smooth(.521,.692,vertex[:,1])
    rest = fabric["wax_normals"]
    _, groups, counts = np.unique(vertex, axis=0, return_inverse=True, return_counts=True)
    for clip, samples in SAMPLES.items():
        frames = data[clip+"_rotation"]
        for phase in samples:
            frame = round(phase*(len(frames)-1))
            rotation = frames[frame]
            pos = data[clip+"_position"][frame]
            _, linear, observed = skin_frame(fabric,"wax",rotation,pos)
            corrected = observed.copy()
            normal = (linear @ rest[...,None]).squeeze(2)
            for _ in range(3):
                for side in ("Left","Right"):
                    joints = [pos[indices[side+joint]] for joint in ("UpLeg","Leg","Foot")]
                    for start,end,begin_radius,end_radius in (
                        (joints[0],joints[1],.066,.052),
                        (joints[1],joints[2],.051,.031)
                    ):
                        axis = end-start
                        u = np.clip(((corrected-start)@axis)/(axis@axis),0,1)
                        outward = corrected - (start+u[:,None]*axis)
                        radius = begin_radius + u*(end_radius-begin_radius)
                        distance = np.linalg.norm(outward,axis=1)
                        penetration = np.clip(radius+.008-distance,0,.058)
                        direction = outward + normal*.013
                        direction /= np.maximum(1e-7,np.linalg.norm(direction,axis=1))[:,None]
                        corrected += direction * (penetration*loose*.78)[:,None]
            corrected[:,1] += np.maximum(0,.015-corrected[:,1])*loose
            change = corrected-observed
            # Stable pseudoinverse near opposed textile bones. Identical
            # positions are given the same correction across UV seams.
            gram = linear.transpose(0,2,1)@linear + .012*np.eye(3)
            local = np.linalg.solve(gram,linear.transpose(0,2,1)@change[...,None]).squeeze(2)
            average = np.zeros((len(counts),3))
            np.add.at(average,groups,local)
            local = (average/counts[:,None])[groups]
            yield f"{clip}_{round(phase*1000):04}", dict(zip(parts, np.split(local, split_at)))
