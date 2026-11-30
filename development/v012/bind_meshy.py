"""Fit the original Meshy hierarchy to the corrected in-game mother mesh.

The current mesh and its UV are retained. The original Meshy GLB supplies
the names, hierarchy, and relative proportions for the extra armature
joints. Its raw skin weights are not transferred between the two meshes.
"""
import argparse
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_mother import CLIPS, CONVERT, SCALE, animate, materials, mesh_for  # noqa: E402


SIDES = (('Left', 'L_'), ('Right', 'R_'))
ORIGINAL = {
    'Hips': 'pelvis', 'Spine02': 'spine', 'Spine': 'chest', 'Head': 'head',
    **{side+label: prefix+cache for side, prefix in SIDES for label, cache in (
        ('Arm', 'upperarm'), ('ForeArm', 'forearm'), ('Hand', 'hand'),
        ('UpLeg', 'thigh'), ('Leg', 'shin'), ('Foot', 'foot'),
        ('Wax', 'wrap'), ('WaxHem', 'hem'),
    )},
}
INSERTS = {'Spine01': 'Spine', 'neck': 'Head',
           'LeftShoulder': 'LeftArm', 'RightShoulder': 'RightArm'}


def original_armature(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    rig, = [obj for obj in bpy.context.scene.objects if obj.type == 'ARMATURE']
    bones = rig.data.bones
    names = [bone.name for bone in bones]
    parents = {bone.name: bone.parent.name if bone.parent else None for bone in bones}
    points = {name: np.array(rig.matrix_world @ bones[name].head_local) for name in names}
    expected = (set(ORIGINAL) - {name for name in ORIGINAL if 'Wax' in name})
    expected.update(INSERTS)
    expected.update({'head_end', 'headfront', 'LeftToeBase', 'RightToeBase'})
    if expected != set(names):
        raise ValueError('Hiérarchie Meshy différente de celle du fichier original')
    for side, _ in SIDES:
        names.extend([side+'Wax', side+'WaxHem'])
        parents.update({side+'Wax': 'Hips', side+'WaxHem': side+'Wax'})
    return names, parents, points


def distance(points, a, b):
    return np.linalg.norm(points[a]-points[b])


def smooth(lo, hi, value):
    t = np.clip((value-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)


def x_rotation(angles):
    out = np.zeros((len(angles),3,3))
    cos, sin = np.cos(angles), np.sin(angles)
    out[:,0,0] = 1
    out[:,1,1] = out[:,2,2] = cos
    out[:,1,2], out[:,2,1] = -sin, sin
    return out


def fit(source, names, parents, original):
    index = {name: i for i,name in enumerate(names)}
    cache = {name: i for i,name in enumerate(source['names'])}
    target = {name: source[name] for name in source.files if not name.endswith(('_rotation', '_position'))}
    joints = {name: source['joints'][cache[old]] for name,old in ORIGINAL.items()}
    for name,successor in INSERTS.items():
        parent = parents[name]
        previous = distance(original,parent,name)
        fraction = previous/(previous + distance(original,name,successor))
        joints[name] = joints[parent] + fraction*(joints[successor]-joints[parent])
    factor = distance(joints,'Spine','Head')/distance(original,'Spine','Head')
    joints['head_end'] = joints['Head'] + [0, distance(original,'Head','head_end')*factor, 0]
    joints['headfront'] = joints['Head'] + [0, 0, distance(original,'Head','headfront')*factor]
    toe_data = {}
    sole = source['2_vertices']
    old_weights = source['2_weights']
    for side,prefix in SIDES:
        foot,toe,shin = [side+suffix for suffix in ('Foot','ToeBase','Leg')]
        # Use each actual Meshy forefoot/shin ratio, with the direction
        # recovered from the corresponding sandal in the game's bind pose.
        ratio = distance(original,foot,toe)/distance(original,shin,foot)
        weights = old_weights[:,cache[prefix+'foot']]
        points = sole[weights > .82]
        axis = -points[:,1] if side == 'Left' else points[:,2]
        tip = points[axis >= np.quantile(axis,.94)].mean(0)
        direction = tip-joints[foot]
        direction /= np.linalg.norm(direction)
        joints[toe] = joints[foot] + direction*distance(joints,shin,foot)*ratio
        along = (sole-joints[toe]) @ direction
        toe_data[side] = (ratio, direction, smooth(.003,.046,along)*.87)
    target['joints'] = np.stack([joints[name] for name in names])
    target['names'] = np.array(names)
    target['parents'] = np.array([index[parent] if (parent := parents[n]) else -1 for n in names])
    for i in range(len(source['parts'])):
        data = source[f'{i}_weights']
        out = np.zeros((len(data),len(names)))
        for name,old in ORIGINAL.items():
            out[:,index[name]] = data[:,cache[old]]
        if i == 2:
            for side,_ in SIDES:
                foot,toe = (index[side+suffix] for suffix in ('Foot','ToeBase'))
                transferred = out[:,foot]*toe_data[side][2]
                out[:,foot] -= transferred
                out[:,toe] += transferred
        target[f'{i}_weights'] = out

    for clip in CLIPS:
        source_r = source[clip+'_rotation']
        source_p = source[clip+'_position']
        frames = len(source_r)
        phase = np.linspace(0,1,frames)
        rotations = {name: source_r[:,cache[old]] for name,old in ORIGINAL.items()}
        positions = {name: source_p[:,cache[old]] for name,old in ORIGINAL.items()}
        for name in names:
            if name in rotations:
                continue
            parent = parents[name]
            rotations[name] = rotations[parent]
            positions[name] = positions[parent] + rotations[parent] @ (joints[name]-joints[parent])
        for side,_ in SIDES:
            foot,toe = side+'Foot',side+'ToeBase'
            if clip == 'course':
                d = phase*2.262
                end = 1.781 if side == 'Left' else .675
                lift = smooth(end-.21,end-.045,d)*(1-smooth(end+.08,end+.23,d))
                angle = -math.radians(10) * lift
            else:
                angle = -math.radians(4 if clip == 'saut' else 2)*np.sin(np.pi*phase)**2
            rotations[toe] = rotations[foot] @ x_rotation(angle)
        target[clip+'_rotation'] = np.stack([rotations[name] for name in names],axis=1)
        target[clip+'_position'] = np.stack([positions[name] for name in names],axis=1)
    return target, toe_data


def create_rig(names, parents, points):
    rig = bpy.data.objects.new('Mère · hiérarchie Meshy', bpy.data.armatures.new('Meshy · liaison V0.12'))
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    children = {'Hips': 'Spine02', 'Spine02': 'Spine01', 'Spine01': 'Spine', 'Spine': 'neck',
                'neck': 'Head', 'Head': 'head_end'}
    for side,_ in SIDES:
        children.update({side+a: side+b for a,b in (
            ('Shoulder','Arm'),('Arm','ForeArm'),('ForeArm','Hand'),
            ('UpLeg','Leg'),('Leg','Foot'),('Foot','ToeBase'),('Wax','WaxHem'),
        )})
    for name in names:
        bone = rig.data.edit_bones.new(name)
        bone.head = Vector(points[name])
        if successor := children.get(name):
            bone.tail = Vector(points[successor])
        else:
            bone.tail = bone.head + Vector((0,.10,0))
        if parent := parents[name]:
            bone.parent = rig.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.show_in_front = True
    return rig


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('meshy', type=Path)
    parser.add_argument('source', type=Path)
    parser.add_argument('glb', type=Path)
    parser.add_argument('--blend', type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    names,parents,original = original_armature(args.meshy)
    data, toes = fit(np.load(args.source),names,parents,original)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 60
    scene.frame_start, scene.frame_end = 0, 63
    rig = create_rig(names, parents, dict(zip(names,data['joints'] @ CONVERT.T * SCALE)))
    available = materials()
    for i,label in enumerate(data['parts']):
        mesh_for(data,i,str(label),rig,available)
    animate(data,rig,names,data['parents'].tolist())
    rig['Source armature'] = args.meshy.name
    rig['Maillage'] = 'Surfaces, UV et texture du personnage V0.11'
    rig['Référence avant-pied'] = ', '.join(f'{side}: {value[0]:.4f}' for side,value in toes.items())
    scene.frame_set(0)
    if args.blend:
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend), compress=True)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.ops.export_scene.gltf(filepath=str(args.glb),export_format='GLB',
        export_animation_mode='NLA_TRACKS',export_frame_range=False,export_force_sampling=True,
        export_all_influences=False,export_skins=True)


if __name__ == '__main__':
    main()
