"""Inspect any project GLB, or stage a locally supplied guardian in Blender."""
import argparse
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def inspect(filepath):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(filepath))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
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


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('raw', type=Path)
    cli.add_argument('--staged', type=Path)
    args = cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    low, high, info = inspect(args.raw)
    print(json.dumps(info, ensure_ascii=False, indent=2))
    if args.staged:
        stage(low, high, args.staged)
