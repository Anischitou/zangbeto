import { LANE_SPACING, JUMP_TIME, SLIDE_TIME } from './track.js';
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
} from './vendor/three.js';

export const STRIDE = 2.262;
const FOCAL = 1.62;
const PITCH = Math.atan2(0.20791, 0.97815);
const CLIP_URL = new URL('./assets/mere.glb', import.meta.url);

export async function createHero(canvas, gl) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const model = await loader.loadAsync(CLIP_URL.href);
  const stage = new Scene();
  const runner = new Group();
  runner.add(model.scene);
  stage.add(runner);

  // Match the forest's directional light without flattening the wax texture.
  stage.add(new HemisphereLight(0xffe8be, 0xc08e73, 1.55));
  const sun = new DirectionalLight(0xffe1b0, 2.05);
  sun.position.set(-3, 7, -4);
  stage.add(sun);
  const bounce = new DirectionalLight(0xfdf5e3, 0.42);
  bounce.position.set(4, 2, 5);
  stage.add(bounce);

  const camera = new PerspectiveCamera((2 * Math.atan(1 / FOCAL) * 180) / Math.PI, 1, 0.202 / 2.002, 101);
  const renderer = new WebGLRenderer({ canvas, context: gl });
  renderer.autoClear = false;
  renderer.outputColorSpace = SRGBColorSpace;
  const mixer = new AnimationMixer(model.scene);
  const actions = Object.fromEntries(
    model.animations.map((clip) => {
      const action = mixer.clipAction(clip);
      action.setLoop(LoopOnce, 1);
      // Sample the authored timeline from game distance and action progress.
      action.paused = true;
      action.play();
      return [clip.name, action];
    }),
  );

  let triangles = 0,
    bones = 0,
    parts = 0;
  model.scene.traverse((node) => {
    if (node.isBone) bones++;
    if (!node.isSkinnedMesh) return;
    if (!node.skeleton.bones.length) throw new Error('Armature de la mère illisible');
    parts++;
    triangles += node.geometry.index.count / 3;
    node.frustumCulled = false;
  });
  if (!bones || !parts || !actions.course || !actions.saut || !actions.glissade) {
    throw new Error('Le GLB de la mère doit contenir le squelette et les trois clips');
  }
  const diagnostics = { triangles, parts, bones, clips: Object.keys(actions).sort() };
  let actionKind = 'course',
    actionBlend = 0;

  function resize(width, height) {
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function sample(state) {
    actionKind = state.jump > 0 ? 'saut' : state.slide > 0 ? 'glissade' : 'course';
    const progress = state.jump > 0 ? 1 - state.jump / JUMP_TIME : state.slide > 0 ? 1 - state.slide / SLIDE_TIME : 0;
    const ease = (value) => {
      const ratio = Math.min(1, Math.max(0, value));
      return ratio * ratio * (3 - 2 * ratio);
    };
    actionBlend = actionKind === 'course' ? 0 : ease(progress / 0.14) * ease((1 - progress) / 0.18);
    const run = actions.course;
    run.time = ((state.dist % STRIDE) / STRIDE) * run.getClip().duration;
    run.setEffectiveWeight(1 - actionBlend);
    for (const kind of ['saut', 'glissade']) {
      const action = actions[kind];
      action.time = progress * action.getClip().duration;
      action.setEffectiveWeight(kind === actionKind ? actionBlend : 0);
    }
    mixer.update(0);
  }

  function draw(state) {
    sample(state);
    runner.position.x = state.px;
    runner.rotation.y = -Math.max(-0.18, Math.min(0.18, (state.lane * LANE_SPACING - state.px) * 0.15));
    const cameraY = 2.68 + state.camLift;
    camera.position.set(state.camTrack, cameraY, 4.65);
    camera.lookAt(state.camTrack, cameraY - Math.sin(PITCH), 4.65 - Math.cos(PITCH));
    renderer.resetState();
    renderer.render(stage, camera);
    renderer.resetState();
  }

  return { resize, draw, diagnostics, animation: () => ({ clip: actionKind, blend: actionBlend }) };
}
