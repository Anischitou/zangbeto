import { Vector3 } from "../v012/vendor/three.js";

export function createFootContact(model, contacts) {
  const supports = ["Left", "Right"].map((side, i) => ({
    range: contacts[i ? "R_" : "L_"],
    thigh: model.getObjectByName(side + "UpLeg"),
    shin: model.getObjectByName(side + "Leg"),
    foot: model.getObjectByName(side + "Foot"),
    anchor: null,
    released: false,
  }));
  const hip = new Vector3(),
    knee = new Vector3(),
    foot = new Vector3();
  const target = new Vector3(),
    axis = new Vector3(),
    pole = new Vector3();
  const bent = new Vector3(),
    a = new Vector3(),
    b = new Vector3();
  const twist = supports[0].foot.quaternion.clone();
  const parent = twist.clone(),
    preserve = twist.clone(),
    correction = twist.clone();
  const get = (bone, into) => bone.getWorldPosition(into);

  function pointBone(bone, before, after) {
    bone.getWorldQuaternion(twist);
    bone.parent.getWorldQuaternion(parent).invert();
    correction.setFromUnitVectors(before.normalize(), after.normalize());
    bone.quaternion.copy(parent.multiply(correction).multiply(twist));
    bone.updateMatrixWorld(true);
  }

  function push(state, phase, active) {
    model.updateMatrixWorld(true);
    for (const leg of supports) {
      const [start, end] = leg.range;
      if (!active || phase < start || phase > end) {
        leg.anchor = null;
        leg.released = false;
        continue;
      }
      if (leg.released) continue;
      get(leg.foot, foot);
      if (!leg.anchor)
        leg.anchor = [foot.x + state.originX, foot.z - state.dist];
      target.set(
        leg.anchor[0] - state.originX,
        foot.y,
        leg.anchor[1] + state.dist,
      );
      const delta = foot.distanceTo(target);
      // An intentional lane change can pass outside the planted stance.
      // Release that step rather than twisting the knee past its reach.
      if (delta > 0.43) {
        leg.released = true;
        continue;
      }
      if (delta < 0.001) continue;
      const tail = Math.max(0, Math.min(1, (end - phase) / 0.025));
      target.lerp(foot, 1 - tail * tail * (3 - 2 * tail));
      get(leg.thigh, hip);
      get(leg.shin, knee);
      const thighLength = hip.distanceTo(knee),
        shinLength = knee.distanceTo(foot);
      axis.copy(target).sub(hip);
      const length = Math.max(
        0.04,
        Math.min(thighLength + shinLength - 0.003, axis.length()),
      );
      axis.normalize();
      target.copy(hip).addScaledVector(axis, length);
      pole.copy(knee).sub(hip);
      pole.addScaledVector(axis, -pole.dot(axis)).normalize();
      const along =
        (thighLength ** 2 + length ** 2 - shinLength ** 2) / (2 * length);
      bent
        .copy(hip)
        .addScaledVector(axis, along)
        .addScaledVector(
          pole,
          Math.sqrt(Math.max(0, thighLength ** 2 - along ** 2)),
        );

      leg.foot.getWorldQuaternion(preserve);
      pointBone(leg.thigh, a.copy(knee).sub(hip), b.copy(bent).sub(hip));
      get(leg.shin, knee);
      get(leg.foot, foot);
      pointBone(leg.shin, a.copy(foot).sub(knee), b.copy(target).sub(knee));
      leg.foot.parent.getWorldQuaternion(parent).invert();
      leg.foot.quaternion.copy(parent.multiply(preserve));
      leg.foot.updateMatrixWorld(true);
    }
  }
  return push;
}
