import { createFootContact } from "./foot-contact.js";
import { centerLine } from "./track.js";
import {
  AnimationMixer,
  DirectionalLight,
  GLTFLoader,
  Group,
  HemisphereLight,
  LoopOnce,
  MeshoptDecoder,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "../v012/vendor/three.js";

const asset = (name) => new URL("./assets/" + name, import.meta.url).href;
const ease = (value) => {
  const u = Math.max(0, Math.min(1, value));
  return u * u * (3 - 2 * u);
};

function clothTracks(model) {
  const tracks = [];
  model.traverse((mesh) => {
    if (!mesh.morphTargetDictionary) return;
    const groups = {};
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
      const match = /^(course|saut|glissade)_(\d{4})$/.exec(name);
      if (!match) continue;
      (groups[match[1]] ??= []).push([Number(match[2]) / 1000, index]);
    }
    for (const keys of Object.values(groups)) keys.sort((a, b) => a[0] - b[0]);
    tracks.push([groups, mesh.morphTargetInfluences]);
  });
  return tracks;
}

function setClothTrack(values, keys, u, weight, wrap) {
  if (!weight || !keys?.length) return;
  const next = keys.findIndex(([phase]) => phase > u);
  if (next === 0) {
    values[keys[0][1]] = weight;
    return;
  }
  const prev = next === -1 ? keys.at(-1) : keys[next - 1];
  if (next === -1 && !wrap) {
    values[prev[1]] = weight;
    return;
  }
  const last = next === -1 ? [1, keys[0][1]] : keys[next];
  const blend = (u - prev[0]) / (last[0] - prev[0]);
  values[prev[1]] = weight * (1 - blend);
  values[last[1]] = weight * blend;
}

export async function createHero(canvas, gl, motion) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [model, guardian] = await Promise.all([
    loader.loadAsync(asset("mere.glb")),
    loader.loadAsync(asset("zangbeto.glb")),
  ]);
  const stage = new Scene();
  const runner = new Group();
  const pursuer = new Group();
  runner.add(model.scene);
  pursuer.add(guardian.scene);
  pursuer.scale.setScalar(0.71);
  stage.add(runner, pursuer);

  stage.add(new HemisphereLight(0xfff1d0, 0xbda18b, 1.65));
  const sun = new DirectionalLight(0xffe6b0, 2.45);
  sun.position.set(-3.3, 6, -5);
  stage.add(sun);
  const fill = new DirectionalLight(0xf3efe3, 0.58);
  fill.position.set(3.4, 2.6, 6);
  stage.add(fill);

  const camera = new PerspectiveCamera(53, 1, 0.13, 107);
  const viewProjection = camera.projectionMatrix.clone();
  const renderer = new WebGLRenderer({ canvas, context: gl });
  renderer.autoClear = false;
  renderer.outputColorSpace = SRGBColorSpace;
  const mixer = new AnimationMixer(model.scene);
  const actions = Object.fromEntries(
    model.animations.map((clip) => {
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
      action.paused = true;
      action.play();
      return [clip.name, action];
    }),
  );
  if (!actions.course || !actions.saut || !actions.glissade)
    throw Error("Clips de la mère manquants");
  const raffia = guardian.animations.find((clip) => clip.name === "Raphia");
  if (!raffia) throw Error("Animation du Zangbéto manquante");
  const guardianMixer = new AnimationMixer(guardian.scene);
  guardianMixer.clipAction(raffia).play();
  const cloth = clothTracks(model.scene);
  const pin = createFootContact(model.scene, motion.contacts);
  const diagnostics = {
    triangles: 0,
    bones: 0,
    parts: 0,
    guardianTriangles: 0,
    clips: Object.keys(actions),
    clothPoses: Object.values(cloth[0]?.[0] || {}).reduce(
      (n, keys) => n + keys.length,
      0,
    ),
    guardianClip: raffia.name,
  };
  model.scene.traverse((node) => {
    if (node.isBone) diagnostics.bones++;
    if (!node.isSkinnedMesh) return;
    diagnostics.parts++;
    diagnostics.triangles += node.geometry.index.count / 3;
    node.frustumCulled = false;
  });
  guardian.scene.traverse((node) => {
    if (node.isMesh)
      diagnostics.guardianTriangles += node.geometry.index.count / 3;
  });
  let lastAction = "course",
    lastBlend = 0,
    lastPhase = 0;
  let lastRun = -1;

  function resize(width, height) {
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function prepare(state) {
    const slide = state.slide
      ? ease((motion.slideSeconds - state.slide) / 0.22) *
        ease(state.slide / 0.3)
      : 0;
    const swing = state.slideSide * slide * 1.56;
    camera.position.set(
      state.camX + swing,
      3.24 + state.camLift - 0.26 * slide,
      6.25,
    );
    const direction = centerLine(state.dist + 8) - state.originX;
    camera.lookAt(
      state.camLook + direction * 0.44 - 0.61 * swing,
      1.28 + state.camLift * 0.31,
      -4.25,
    );
    camera.updateMatrixWorld(true);
    viewProjection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    return viewProjection.elements;
  }

  function sample(state) {
    lastAction =
      state.jump > 0 ? "saut" : state.slide > 0 ? "glissade" : "course";
    const progress =
      state.jump > 0
        ? 1 - state.jump / motion.jumpSeconds
        : state.slide > 0
          ? 1 - state.slide / motion.slideSeconds
          : 0;
    lastBlend =
      lastAction === "course"
        ? 0
        : ease(progress / 0.105) * ease((1 - progress) / 0.17);
    lastPhase = (state.dist % motion.stride) / motion.stride;
    actions.course.time = lastPhase * actions.course.getClip().duration;
    actions.course.setEffectiveWeight(1 - lastBlend);
    for (const kind of ["saut", "glissade"]) {
      actions[kind].time = progress * actions[kind].getClip().duration;
      actions[kind].setEffectiveWeight(kind === lastAction ? lastBlend : 0);
    }
    mixer.update(0);
    for (const [groups, values] of cloth) {
      values.fill(0);
      setClothTrack(values, groups.course, lastPhase, 1 - lastBlend, true);
      if (lastBlend)
        setClothTrack(values, groups[lastAction], progress, lastBlend, false);
    }
  }

  function draw(state) {
    if (lastRun !== state.run) {
      pin(state, 0, false);
      lastRun = state.run;
    }
    runner.position.set(state.px, state.fallY, 0);
    runner.rotation.set(0, state.runnerYaw, state.runnerLean);
    sample(state);
    runner.updateMatrixWorld(true);
    pin(state, lastPhase, lastAction === "course" && state.mode === "run");
    pursuer.visible = state.guardGap <= 6.6;
    pursuer.position.set(state.guardX, state.guardY, state.guardGap);
    pursuer.rotation.set(
      0.025 * Math.sin(state.guardZ * 2),
      state.guardYaw,
      0.037 * Math.sin(state.guardZ * 2.1),
    );
    guardianMixer.setTime(state.guardTravel / 4.3);
    renderer.resetState();
    renderer.render(stage, camera);
    renderer.resetState();
  }

  return {
    resize,
    prepare,
    draw,
    diagnostics,
    animation: () => ({ clip: lastAction, blend: lastBlend, phase: lastPhase }),
  };
}
