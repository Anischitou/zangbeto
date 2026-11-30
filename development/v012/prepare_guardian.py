"""Inspect any project GLB, or stage a locally supplied guardian in Blender."""
import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector


def inspect(filepath):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(filepath))
    display_objects = {bone.custom_shape for obj in bpy.context.scene.objects
                       if obj.type == 'ARMATURE' for bone in obj.pose.bones if bone.custom_shape}
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH'
              and not obj.hide_render and obj not in display_objects]
    if not meshes:
        raise ValueError('Le modèle ne contient aucun maillage')
    corners = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    low = Vector(map(min, zip(*corners)))
    high = Vector(map(max, zip(*corners)))
    images = [{'name': image.name, 'pixels': list(image.size)} for image in bpy.data.images
              if image.source in {'FILE', 'GENERATED'} and image.size[0]]
    rigs = [obj for obj in bpy.context.scene.objects if obj.type == 'ARMATURE']
    skeletons = [{'name': rig.name,
                  'bones': [{'name': bone.name, 'parent': bone.parent.name if bone.parent else None}
                            for bone in rig.data.bones]} for rig in rigs]
    clips = [{'name': action.name, 'frames': list(action.frame_range)} for action in bpy.data.actions]
    skinned = sum(any(mod.type == 'ARMATURE' and mod.object is not None for mod in obj.modifiers)
                  for obj in meshes)
    report = {'source_bytes': filepath.stat().st_size, 'bounds': [list(low), list(high)],
              'vertices': sum(len(obj.data.vertices) for obj in meshes),
              'triangles': sum(len(p.vertices)-2 for obj in meshes for p in obj.data.polygons),
              'materials': [material.name for material in bpy.data.materials], 'images': images,
              'skin_mesh_count': skinned, 'skeletons': skeletons, 'clips': clips}
    return low, high, report


def stage(low, high, output):
    if high.z-low.z < .001:
        raise ValueError('Dimensions insuffisantes pour régler l’échelle')
    roots = [obj for obj in bpy.context.scene.objects if obj.parent is None]
    anchor = bpy.data.objects.new('Gardien raffia', None)
    bpy.context.collection.objects.link(anchor)
    for root in roots:
        world = root.matrix_world.copy()
        root.parent = anchor
        root.matrix_world = world
    scale = 2.18 / (high.z-low.z)
    midpoint = (low + high) * .5
    anchor.scale = (scale,) * 3
    anchor.location = -scale * Vector((midpoint.x, midpoint.y, low.z))
    for material in bpy.data.materials:
        if not material.use_nodes:
            continue
        for node in material.node_tree.nodes:
            if node.type != 'BSDF_PRINCIPLED':
                continue
            for name, value in [('Metallic', 0.), ('Roughness', .88), ('Coat Weight', 0.)]:
                socket = node.inputs[name]
                for link in list(socket.links):
                    material.node_tree.links.remove(link)
                socket.default_value = value
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB')


def animate_rafia(low, high, output):
    """Keyframe two small tangential offsets on the skirt below the cap."""
    height = high.z - low.z
    if height < .001:
        raise ValueError('Dimensions insuffisantes pour animer le raphia')
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start, scene.frame_end = 0, 36
    for obj in scene.objects:
        if obj.type != 'MESH' or obj.hide_render:
            continue
        if obj.data.shape_keys:
            raise ValueError('Préparer les fibres sur le maillage statique simplifié')
        base = obj.shape_key_add(name='Raphia au repos')
        vertices = np.empty((len(base.data), 3), dtype='f')
        base.data.foreach_get('co', vertices.ravel())
        world_matrix = np.array(obj.matrix_world)
        linear = world_matrix[:3, :3]
        world = vertices @ linear.T + world_matrix[:3, 3]
        elevation = (world[:, 2] - low.z) / height
        azimuth = np.arctan2(world[:, 1] - .5*(low.y+high.y), world[:, 0] - .5*(low.x+high.x))
        # The support and decorated cap stay still.
        envelope = np.clip((elevation-.04)/.18, 0, 1) * np.clip((.78-elevation)/.19, 0, 1)
        direction = np.column_stack((-np.sin(azimuth), np.cos(azimuth), np.zeros(len(world))))
        local_axis = direction @ np.linalg.inv(linear).T
        for i, shift in enumerate((0, 1.7)):
            key = obj.shape_key_add(name='Souffle ' + str(i+1))
            amount = height * .012 * envelope * np.sin(azimuth*6 + elevation*8 + shift)
            key.data.foreach_set('co', (vertices + local_axis*amount[:, None]).astype('f').ravel())
            for frame, value in zip((0, 9, 18, 27, 36), ((0, 1, 0, 0, 0), (0, 0, 0, 1, 0))[i]):
                key.value = value
                key.keyframe_insert(data_path='value', frame=frame)
        obj.data.shape_keys.animation_data.action.name = 'Raphia'
    scene.frame_set(0)
    bpy.ops.export_scene.gltf(
        filepath=str(output), export_format='GLB', export_animations=True,
        export_morph=True, export_morph_normal=False, export_morph_tangent=False,
        export_animation_mode='ACTIONS', export_frame_range=False,
    )


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('raw', type=Path)
    output = cli.add_mutually_exclusive_group()
    output.add_argument('--staged', type=Path)
    output.add_argument('--animated', type=Path)
    args = cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    low, high, info = inspect(args.raw)
    print(json.dumps(info, ensure_ascii=False, indent=2))
    if args.staged:
        stage(low, high, args.staged)
    if args.animated:
        animate_rafia(low, high, args.animated)
