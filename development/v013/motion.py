"""Retarget a full CMU gait to the established mother and author the two actions."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

import numpy as np
from scipy.spatial.transform import Rotation

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v012"))
from recover_mother import (  # noqa: E402
    DISTANCES, SCALE, SIDES, Choreography, cache, mix_rotation,
    refine_joints, smooth, surface_fits, unit,
)


ROOT = Path(__file__).resolve().parents[2]
STRIDE = 2.85
JUMP_SECONDS = 1.1
SLIDE_SECONDS = 1.05
JUMP_HEIGHT = 1.02
TAKEOFF, LANDING = .145, .85
FIRST, LAST = 113, 226


def bvh(path):
    hierarchy, motion = path.read_text().split("MOTION", 1)
    stack, offsets, channels, bones = [], [], [], []
    for line in hierarchy.splitlines():
        words = line.split()
        if not words:
            continue
        if words[0] in ("ROOT", "JOINT", "End"):
            pending = words[1] if words[0] != "End" else None
        elif words[0] == "{":
            index = None if pending is None else len(bones)
            if index is not None:
                bones.append((pending, stack[-1] if stack else None))
            stack.append(index)
        elif words[0] == "}":
            stack.pop()
        elif words[0] == "OFFSET" and stack[-1] is not None:
            offsets.append(np.array(words[1:], dtype=float))
        elif words[0] == "CHANNELS":
            channels.append(words[2:])
    frames = np.loadtxt(motion.splitlines()[3:])
    joints, orientations, cursor = {}, [], 0
    for i, (name, parent) in enumerate(bones):
        axes = channels[i]
        count = len(axes)
        sequence = "".join(a[0] for a in axes[-3:])
        rot = Rotation.from_euler(sequence, frames[:, cursor+count-3:cursor+count], degrees=True)
        if parent is None:
            joints[name] = frames[:, cursor:cursor+3].copy()
            orientations.append(rot)
        else:
            joints[name] = joints[bones[parent][0]] + orientations[parent].apply(offsets[i])
            orientations.append(orientations[parent] * rot)
        cursor += count
    return joints


class Mocap:
    def __init__(self, path):
        positions = bvh(path)
        root = positions["Hips"][FIRST:LAST+1].copy()
        forward = unit((root[-1]-root[0]) * [1, 0, 1])
        right = np.cross([0, 1, 0], forward)
        if (positions["RightUpLeg"][FIRST]-positions["LeftUpLeg"][FIRST]) @ right < 0:
            right *= -1
        axes = np.column_stack((right, [0, 1, 0], forward))
        travel = (root-root[0]) @ forward
        self.phase = travel/travel[-1]
        self.travel = float(travel[-1])
        crop = slice(FIRST, LAST+1)
        self.curves = {}
        for name, points in positions.items():
            signal = (points[crop] - root) @ axes
            self.curves[name] = signal - self.phase[:, None]*(signal[-1]-signal[0])
        vertical = root[:,1] - self.phase*(root[-1,1]-root[0,1])
        sideways = (root-root[0]) @ right
        self.root = np.column_stack((sideways-sideways.mean(), vertical-vertical.mean()))
        self.contacts = {}
        for s, name in zip(SIDES, ("Left", "Right")):
            toes = positions[name+"ToeBase"]
            speed = np.linalg.norm((toes[FIRST+1:LAST+2]-toes[FIRST-1:LAST])[:, [0,2]], axis=1)/2
            low = toes[crop,1] < np.quantile(toes[crop,1], .42) + .23
            on = (speed < .045) & low
            indexes = np.flatnonzero(on)
            spans = np.split(indexes, np.flatnonzero(np.diff(indexes) > 1)+1)
            # Phase zero is near left touchdown. Retain the longest
            # measured interval per side and leave takeoff/playback room.
            contact = max(spans, key=len)
            self.contacts[s] = (float(self.phase[contact[0]]), float(self.phase[contact[-1]]))
        self.observed_contacts = self.contacts.copy()
        # Shorten the two measured supports for the faster game cadence.
        # The overlap in the recording is replaced by two brief flight phases.
        self.contacts = {side: (entry + .022, entry + .365)
                         for side,(entry,_) in self.observed_contacts.items()}
        left = self.curves["LeftUpLeg"]
        right = self.curves["RightUpLeg"]
        self.pelvis_yaw = self.transverse(left, right)
        self.chest_yaw = self.transverse(self.curves["LeftArm"],self.curves["RightArm"])

    @staticmethod
    def transverse(left, right):
        v = right-left
        angles = np.unwrap(np.arctan2(-v[:,2], v[:,0]))
        return angles-angles.mean()

    def vector(self, name, phase):
        return np.array([np.interp(phase, self.phase, axis) for axis in self.curves[name].T])

    def signal(self, values, phase):
        return float(np.interp(phase,self.phase,values))


def air_height(phase):
    flight = np.clip((phase-TAKEOFF)/(LANDING-TAKEOFF),0,1)
    return float(4 * JUMP_HEIGHT * flight * (1-flight))


def bell(lo, peak, hi, phase):
    return smooth(lo, peak, phase) * (1-smooth(peak, hi, phase))


class Retarget(Choreography):
    def __init__(self, joint, fits, legs, mocap):
        super().__init__(joint, fits, legs)
        self.capture = mocap
        name = ("Left", "Right")
        self.sole_anchor = {}
        self.foot_pitch = {}
        self.limb_lengths = {}
        for side, source in zip(SIDES, name):
            points = self.flat[side].apply(self.sole[side])
            patch = self.sole[side][points[:,1] <= np.quantile(points[:,1], .19)]
            self.sole_anchor[side] = patch.mean(0)
            toe = mocap.curves[source+"ToeBase"]-mocap.curves[source+"Foot"]
            angle = np.unwrap(np.arctan2(-toe[:,1],toe[:,2]))
            first,last = mocap.contacts[side]
            self.foot_pitch[side] = angle-mocap.signal(angle,(first+last)/2)
            j = self.joint
            self.limb_lengths[side] = np.linalg.norm(j[side+"thigh"]-j[side+"shin"]) + np.linalg.norm(j[side+"shin"]-j[side+"foot"])

    def sampled(self, phase, clip):
        p = 0 if phase == 1 else phase
        d = p * DISTANCES[-1]
        rot = {name: signal(d) for name,signal in self.motion.items()}
        cap = self.capture
        hip = np.array([.010 + .009*cap.signal(cap.root[:,0],p), .546 + .080*cap.signal(cap.root[:,1],p), .021])
        hip[1] = np.clip(hip[1],.505,.584)
        ap = cap.signal(cap.pelvis_yaw,p)
        ac = cap.signal(cap.chest_yaw,p)
        rot["pelvis"] = Rotation.from_euler("yxz", [np.clip(ap*.79,-.18,.18),.05,.026*np.sin(2*np.pi*p)])
        rot["spine"] = Rotation.from_euler("yx", [ac*.58, .119+.020*np.cos(4*np.pi*p)])
        rot["chest"] = Rotation.from_euler("yx", [ac*.91,.083+.027*np.sin(4*np.pi*p)])
        rot["head"] = Rotation.from_euler("yx", [ac*.27,-.036])
        action = 0.
        lift = 0.
        if clip == "saut":
            action = smooth(.02,.25,phase)*(1-smooth(.83,1,phase))
            lift = air_height(phase)/SCALE
            coil = .052*bell(0,.115,.24,phase)+.047*bell(.80,.90,1,phase)
            hip = hip*(1-action)+np.array([.008,.566,.034])*action
            hip[1] += lift-coil
            self.torso(rot,action,(7,15,16,-8))
        elif clip == "glissade":
            action = smooth(.025,.25,phase)*(1-smooth(.68,1,phase))
            hip = hip*(1-action)+np.array([.009,.171,-.171])*action
            self.torso(rot,action,(-17,-39,-46,5))

        ankles, hands, knees, elbows, lock = {}, {}, {}, {}, {}
        for i,(side,src) in enumerate(zip(SIDES,("Left","Right"))):
            sign = 2*i-1
            sample = lambda joint: cap.vector(src+joint,p)
            measured = sample("Foot")
            knee = sample("Leg")-sample("UpLeg")
            first,last = cap.contacts[side]
            stance = smooth(first-.069,first,p)*(1-smooth(last,last+.066,p))
            # Full-foot support uses an invariant patch. Toe/heel pitch
            # is restored on approach and when peeling away from the ground.
            roll = np.clip(cap.signal(self.foot_pitch[side],p)*.86,-.54,.64)
            foot = side+"foot"
            rot[foot] = Rotation.from_euler("x",roll*(1-stance)) * self.flat[side]
            offset = rot[foot].apply(self.sole_anchor[side])
            support_distance = (last-first)*STRIDE/SCALE
            anchor_z = support_distance*.50 + .026
            locked = np.array([sign*.062-offset[0], self.height_for_floor(side,rot[foot]),
                               anchor_z - (p-first)*STRIDE/SCALE-offset[2]])
            floor = self.height_for_floor(side,rot[foot])
            swing_boost = .043*(1-stance)*max(0, np.sin(2*np.pi*(p-last)))
            ankle = np.array([sign*.064 + np.clip(measured[0]*.025-sign*.066,-.018,.018),
                              max(floor, hip[1] + measured[1]*.038+.006+swing_boost),
                              measured[2]*.048])
            ankle = ankle*(1-stance)+locked*stance
            wrist = sample("Hand")-sample("Arm")
            shoulder = sample("ForeArm")-sample("Arm")
            armZ = np.clip(wrist[2]*.077,-.29,.25)
            hand = np.array([sign*(.145+.023*np.clip(abs(wrist[0])*.14,0,1)),.661+max(0,armZ)*.42,.117+armZ])
            if clip == "saut":
                tuck = bell(.13,.57,.87,phase)
                ankle_goal = np.array([sign*.067, .099 + (.162 + .077*i)*tuck,
                                       .152 + .105*i - .066*tuck])
                ankle = ankle*(1-action)+ankle_goal*action
                ankle[1] += lift
                angle = -.18*bell(.47,.77,.92,phase)+.32*bell(.07,.22,.42,phase)
                rot[foot] = mix_rotation(rot[foot],Rotation.from_euler("x",angle)*self.flat[side],action)
                hand_goal = np.array([sign*.188,.70+.25*bell(.03,.32,.59,phase)-.085*i,.266-.115*i])
                hand = hand*(1-action)+hand_goal*action
                hand[1] += lift
            elif clip == "glissade":
                # Both legs lead. One folds slightly for balance and to
                # protect the fabric opening during the entry and exit.
                flat = Rotation.from_euler("x",-.055)*self.flat[side]
                ankle_goal = np.array([sign*.080,self.height_for_floor(side,flat), .302+.060*i])
                ankle = ankle*(1-action)+ankle_goal*action
                rot[foot] = mix_rotation(rot[foot],flat,action)
                hand = hand*(1-action)+np.array([sign*.170,.228+.046*i,-.14+.079*i])*action
            ankles[side], hands[side] = ankle,hand
            knees[side], elbows[side] = knee,shoulder
            lock[side] = stance

        # Preserve reach for the planted foot as the measured pelvis rises
        # and falls. Only the pelvis drops, the contact stays at world level.
        for side in SIDES:
            if clip != "course":
                break
            socket = rot["pelvis"].apply(self.joint[side+"thigh"]-self.joint["pelvis"])
            horizontal = (ankles[side]-hip-socket)[[0,2]]
            maximum = self.limb_lengths[side]-.007
            y_limit = ankles[side][1] - socket[1] + np.sqrt(max(.035, maximum**2-horizontal@horizontal))
            hip[1] = min(hip[1], y_limit+.11*(1-lock[side]))

        pos = {"pelvis":hip}
        for name in ("spine","chest","head"):
            pos[name] = self.place(rot,pos,name)
        for i,side in enumerate(SIDES):
            sign = 2*i-1
            leg_pole = unit(knees[side])* .78+np.array([sign*.17,0,1])
            self.limb(rot,pos,(side+"thigh",side+"shin",side+"foot"),ankles[side],leg_pole)
            arm_pole = unit(elbows[side])* .35+np.array([sign*.32,-.64,-.43])
            if clip == "glissade":
                arm_pole += np.array([sign*.30, .26, -.16])*action
            self.limb(rot,pos,(side+"upperarm",side+"forearm",side+"hand"),hands[side],arm_pole)
            wrist = side+"hand"
            rot[wrist] = mix_rotation(rot[wrist], rot[side+"forearm"], .18+action*.22)
            # Hip tie stays sewn to the pelvis. Independent skirt panels
            # compensate for the shin in a different amount during swings.
            wrap, hem = side+"wrap",side+"hem"
            rot[wrap] = mix_rotation(rot["pelvis"],rot[side+"thigh"], .67+.23*action)
            pos[wrap] = self.place(rot,pos,wrap)
            lag = .024*np.sin(4*np.pi*p-.78+i*np.pi)*(1-action*.74)
            rot[hem] = Rotation.from_euler("x",lag)*mix_rotation(rot[wrap],rot[side+"shin"], .24+action*.10)
            pos[hem] = self.place(rot,pos,hem)
        return rot,pos


def build(source, output, data_dir):
    base = np.load(source)
    joint = dict(zip(base["names"],base["joints"]))
    parts = cache()
    fits = surface_fits(parts)
    mocap = Mocap(ROOT / "development/motion/CMU_111_24_run.bvh")
    rig = Retarget(joint,fits,parts[2]["frames"][0],mocap)
    payload = {name:base[name] for name in base.files if not name.endswith(("_rotation","_position"))}
    order = base["names"]
    for clip,frames in (("course",60),("saut",66),("glissade",63)):
        poses = [rig.sampled(phase,clip) for phase in np.linspace(0,1,frames+1)]
        payload[clip+"_rotation"] = np.array([[r[name].as_matrix() for name in order] for r,_ in poses])
        payload[clip+"_position"] = np.array([[q[name] for name in order] for _,q in poses])
    payload["contacts"] = np.array([mocap.contacts[s] for s in SIDES])
    payload["anchors"] = np.array([rig.sole_anchor[s] for s in SIDES])
    np.savez_compressed(output,**payload)
    data = {
        "stride":STRIDE, "jumpSeconds":JUMP_SECONDS, "slideSeconds":SLIDE_SECONDS,
        "jumpHeight":JUMP_HEIGHT, "takeoff":TAKEOFF, "landing":LANDING,
        "contacts":{s:[round(a,5) for a in mocap.contacts[s]] for s in SIDES},
        "sourceFrames":[FIRST,LAST],
        "sourceContacts":mocap.observed_contacts,
    }
    (data_dir/"motion.json").write_text(json.dumps(data,indent=2)+"\n")
    print(json.dumps(data,indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("data_dir",type=Path)
    args = parser.parse_args()
    build(args.source,args.output,args.data_dir)
