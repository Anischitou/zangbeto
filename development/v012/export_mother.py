"""Build and export the editable armature with Blender 4.3 in background mode."""
import argparse
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector


ROOT = Path(__file__).resolve().parents[2]
SCALE = 2.15
# Cache XYZ -> Blender XYZ -> glTF XYZ: (x, y, z) -> (x, z, y) -> (x, y, -z).
CONVERT = np.eye(3)[[0, 2, 1]]
CLIPS = ('course', 'saut', 'glissade')


def materials():
    image = bpy.data.images.load(str(ROOT / 'v011/assets/mere.jpg'))
    image.pack()
    wax = bpy.data.materials.new('Peau et wax d’origine')
    wax.use_nodes = True
    wax.diffuse_color = (0.55, 0.27, 0.13, 1)
    shader = wax.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Metallic'].default_value = 0
    shader.inputs['Roughness'].default_value = .89
    shader.inputs['Specular IOR Level'].default_value = .22
    texture = wax.node_tree.nodes.new('ShaderNodeTexImage')
    texture.image = image
    wax.node_tree.links.new(texture.outputs['Color'], shader.inputs['Base Color'])
    lining = bpy.data.materials.new('Doublure brune')
    lining.use_nodes = True
    lining.diffuse_color = (.126, .028, .009, 1)
    shader = lining.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = lining.diffuse_color
    shader.inputs['Roughness'].default_value = .96
    return wax, lining


def armature(names, parents, joints):
    rig_data = bpy.data.armatures.new('Armature de la mère')
    rig = bpy.data.objects.new('Mère', rig_data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.show_in_front = True
    bpy.ops.object.mode_set(mode='EDIT')
    tips = {
        'pelvis': 'spine', 'spine': 'chest', 'chest': 'head',
        'L_upperarm': 'L_forearm', 'L_forearm': 'L_hand',
        'R_upperarm': 'R_forearm', 'R_forearm': 'R_hand',
        'L_thigh': 'L_shin', 'L_shin': 'L_foot',
        'R_thigh': 'R_shin', 'R_shin': 'R_foot',
        'L_wrap': 'L_hem', 'R_wrap': 'R_hem',
    }
    for index, name in enumerate(names):
        bone = rig_data.edit_bones.new(name)
        bone.head = Vector(joints[index])
        tip = tips.get(name)
        if tip:
            bone.tail = Vector(joints[names.index(tip)])
        else:
            direction = {
                'foot': (0, .11, -.038), 'hand': (0, .075, -.018),
                'hem': (0, .020, -.14), 'head': (0, 0, .16),
            }[name.split('_')[-1]]
            bone.tail = bone.head + SCALE * Vector(direction)
        if parents[index] >= 0:
            bone.parent = rig_data.edit_bones[names[parents[index]]]
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def mesh_for(data, part, label, rig, available):
    prefix = str(part) + '_'
    positions = data[prefix+'vertices']
    faces = data[prefix+'faces']
    uv = data[prefix+'uv']
    normals = data[prefix+'normals']
    weights = data[prefix+'weights']
    # Weld only identical position/UV/normal/weight vertices so mesh seams
    # remain authored. Reversed facing accounts for the handedness change.
    combined = np.column_stack((positions, uv, normals, weights)).astype('f')
    _, keep, index = np.unique(combined, axis=0, return_index=True, return_inverse=True)
    faces = index[faces[:, ::-1]]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata(positions[keep] @ CONVERT.T * SCALE, [], faces)
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
    normals = normals[keep] @ CONVERT.T
    mesh.normals_split_custom_set_from_vertices(normals.tolist())
    uv = uv[keep].copy()
    uv[:, 1] = 1 - uv[:, 1]
    mesh.uv_layers.new(name='Wax').data.foreach_set('uv', uv[faces.ravel()].ravel())
    obj = bpy.data.objects.new(label, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    mesh.materials.append(available[part == 3])
    for i, name in enumerate(data['names'].tolist()):
        active = np.flatnonzero(weights[keep, i] > .0005)
        if len(active):
            group = obj.vertex_groups.new(name=name)
            for vertex in active:
                group.add([int(vertex)], float(weights[keep[vertex], i]), 'REPLACE')
    modifier = obj.modifiers.new('Déformation par armature', 'ARMATURE')
    modifier.object = rig
    return obj


def animate(data, rig, names, parents):
    rig.animation_data_create()
    # Pose orientation = recovered world rotation times the bind orientation.
    # Convert to parent-local channels so the GLB stores a genuine hierarchy.
    bind = [rig.data.bones[name].matrix_local.to_quaternion() for name in names]
    local = [bind[parent].inverted() @ bind[i] if parent >= 0 else bind[i]
             for i, parent in enumerate(parents)]
    for clip in CLIPS:
        action = bpy.data.actions.new(clip)
        rig.animation_data.action = action
        previous = [Quaternion() for _ in names]
        rotation = data[clip+'_rotation']
        translation = data[clip+'_position']
        for frame, matrix in enumerate(rotation):
            world = [Matrix(CONVERT @ value @ CONVERT.T).to_quaternion() @ bind[i]
                     for i, value in enumerate(matrix)]
            for i, name in enumerate(names):
                bone = rig.pose.bones[name]
                bone.rotation_mode = 'QUATERNION'
                relative = world[parents[i]].inverted() @ world[i] if parents[i] >= 0 else world[i]
                q = local[i].inverted() @ relative
                q.make_compatible(previous[i])
                previous[i] = q.copy()
                bone.rotation_quaternion = q
                bone.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)
            location = (translation[frame, 0] - data['joints'][0]) @ CONVERT.T * SCALE
            pelvis = rig.pose.bones[names[0]]
            pelvis.location = bind[0].inverted() @ Vector(location)
            pelvis.keyframe_insert(data_path='location', frame=frame, group=names[0])
        for channel in action.fcurves:
            for key in channel.keyframe_points:
                key.interpolation = 'LINEAR'
        rig.animation_data.action = None
        action.use_fake_user = True
        track = rig.animation_data.nla_tracks.new()
        track.name = clip
        track.strips.new(clip, 0, action)
        track.mute = True
    rig.animation_data.nla_tracks[0].mute = False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('glb', type=Path)
    parser.add_argument('--blend', type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    data = np.load(args.source)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 60
    scene.frame_start, scene.frame_end = 0, 63
    names, parents = data['names'].tolist(), data['parents'].tolist()
    rig = armature(names, parents, data['joints'] @ CONVERT.T * SCALE)
    available = materials()
    animate(data, rig, names, parents)
    for part, label in enumerate(data['parts']):
        mesh_for(data, part, str(label), rig, available)
    rig['Provenance'] = 'Maillage, UV et texture originaux V0.11, armature reconstruite du cache V0.11'
    rig['Course'] = 'CMU 35_17 (cache) et CMU 111_24 (bassin, torse et bras)'
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    if args.blend:
        scene.frame_set(0)
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend), compress=True)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.ops.export_scene.gltf(
        filepath=str(args.glb), export_format='GLB', export_yup=True,
        export_animation_mode='NLA_TRACKS', export_animations=True,
        export_frame_range=False, export_force_sampling=True,
        export_all_influences=False, export_skins=True,
    )


if __name__ == '__main__':
    main()
