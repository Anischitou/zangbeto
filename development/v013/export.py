"""Export V0.13 with the Meshy hierarchy and per-action wax correctives."""
import argparse
from pathlib import Path
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
sys.path[:0] = [str(here),str(here.parent/"v012")]
from bind_meshy import create_rig, fit, original_armature, x_rotation  # noqa: E402
from export_mother import CONVERT, SCALE, animate, materials, mesh_for  # noqa: E402
from garment import bind_panel_weights, skin_correctives  # noqa: E402


def export():
    parser = argparse.ArgumentParser()
    for name in ("meshy","motion","glb","blend"):
        parser.add_argument(name,type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    names,parents,original = original_armature(args.meshy)
    source = np.load(args.motion)
    data,_ = fit(source,names,parents,original)
    # Rotate toes after release, outside the registered full-foot support.
    r = data["course_rotation"]
    phase = np.linspace(0,1,len(r))
    for i,side in enumerate(("Left","Right")):
        ending = source["contacts"][i,1]
        roll = -.16*np.sin(np.pi*np.clip((phase-ending)/.12,0,1))**2
        r[:,names.index(side+"ToeBase")] = r[:,names.index(side+"Foot")]@x_rotation(roll)
    bind_panel_weights(data)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 60
    scene.frame_start,scene.frame_end = 0,66
    rig = create_rig(names,parents,dict(zip(names,data["joints"]@CONVERT.T*SCALE)))
    rig.data.name = "Meshy · V0.13"
    rig["Capture"] = "CMU 111_24, frames 113–226"
    available = materials()
    fabric = {}
    for i,label in enumerate(data["parts"]):
        obj = mesh_for(data,i,str(label),rig,available)
        if i < 3:
            continue
        keys = [data[f"{i}_{k}"] for k in ("vertices","uv","normals","weights")]
        _,keep = np.unique(np.column_stack(keys).astype("f"),axis=0,return_index=True)
        obj.shape_key_add(name="Wax au repos")
        fabric[i] = obj, keys[0], keep
    for name, offsets in skin_correctives(data):
        for i, (obj, original, keep) in fabric.items():
            key = obj.shape_key_add(name=name)
            coordinates = (original+offsets[i])[keep]@CONVERT.T*SCALE
            key.data.foreach_set("co",coordinates.astype("f").ravel())
    animate(data,rig,names,data["parents"].tolist())
    scene.frame_set(0)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend),compress=True)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.ops.export_scene.gltf(filepath=str(args.glb),export_format="GLB",
        export_animation_mode="NLA_TRACKS",export_frame_range=False,export_force_sampling=True,
        export_morph=True,export_morph_normal=False,export_morph_tangent=False,
        export_all_influences=False,export_skins=True)


if __name__ == "__main__":
    export()
