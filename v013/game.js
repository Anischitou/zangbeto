import { loadScene } from "../v011/assets.js";
import { createForest } from "./forest.js";
import { createHero } from "./hero.js";
import { createPerformanceMeter } from "./performance.js";
import {
  centerLine,
  damp,
  jumpHeight,
  LANE_SPACING,
  LOG_CLEARANCE,
  PIT_HALF,
} from "./track.js";

const E = (id) => document.getElementById(id);
const canvas = E("view");
const gl = canvas.getContext("webgl2", {
  alpha: true,
  antialias: false,
  premultipliedAlpha: false,
});
const meter = createPerformanceMeter(E("fps"));
const through = [
  ["basket", 13.8, -1],
  ["log", 19, 0],
  ["branch", 32, 0],
  ["pit", 43.5, 0],
  ["rock", 59, 1],
  ["log", 68, -1],
  ["branch", 79, 0],
  ["pit", 93.5, 0],
];
const scale = 0.01;
let running = null,
  phase = "menu",
  frame = 0,
  last = 0,
  generation = 0;
let motion,
  forest,
  stage,
  loaded = false,
  best = 0,
  start = null;
let lastHud = [-1, -1, -1];
try {
  best = +localStorage.getItem("benin_v2_best") || 0;
} catch {}

function hazard(k, z, l) {
  return { k, z, l, wide: k === "pit" || k === "branch" };
}

function trail(z, l, count, step = 1.8) {
  return Array.from({ length: count }, (_, i) => ({
    z: z + i * step,
    l,
    k: "coin",
  }));
}

function firstObjects() {
  return [
    ...through.map(([k, z, l]) => hazard(k, z, l)),
    ...trail(5, 0, 5, 2),
    ...trail(17, 1, 4),
    { k: "power", z: 25, l: 1 },
    ...trail(34, 0, 4, 1.4),
    ...trail(48, -1, 5),
    ...trail(63, 0, 4),
    ...trail(82, 1, 5),
    ...trail(98, 0, 5),
    { k: "royal", z: 52, l: 1 },
    hazard("zangbeto_01_face", 57, -1),
  ];
}

function row(run) {
  const kinds = ["basket", "rock", "log", "branch", "pit", "zangbeto_01_face"];
  const pick = (Math.imul(1664525, run.sequence++) + 1013904223) >>> 0;
  const k = kinds[(pick >>> 7) % kinds.length],
    l = ((pick >>> 18) % 3) - 1;
  const entry = hazard(k, run.next, l);
  if (entry.wide) entry.l = 0;
  const safe = k === "pit" ? l : ((l + 2) % 3) - 1;
  const rewards = trail(run.next + 4, safe, 5);
  if (pick % 8 === 0) rewards[2].k = "gold";
  run.objects.push(entry, ...rewards);
  if (run.sequence % 5 === 2)
    run.objects.push({ z: run.next + 13, l: safe, k: "power" });
  run.next += 17 + (pick % 5);
}

function notice(message, seconds = 2.3) {
  E("notice").textContent = message;
  running.notice = seconds;
}

function begin() {
  if (!loaded) return;
  running = {
    id: ++generation,
    dist: 0,
    time: 0,
    score: 0,
    coins: 0,
    lane: 0,
    px: 0,
    vx: 0,
    jump: 0,
    slide: 0,
    slideSide: 1,
    buffered: null,
    shield: 0,
    stumble: 0,
    hit: 0,
    notice: 0,
    objects: firstObjects(),
    next: 114,
    sequence: 1,
    camX: 0,
    camVX: 0,
    camLook: 0,
    lookVX: 0,
    camLift: 0,
    lean: 0,
    yaw: 0,
    guardZ: -2.55,
    guardTrack: -1.02,
    guardFlank: -1,
    guardVX: 0,
    guardSpeed: 4.83,
    guardY: 0,
    guardYaw: 0,
    history: [[0, 0]],
    fall: 0,
    fallY: 0,
    speed: 5.05,
  };
  phase = "run";
  start = null;
  lastHud = [-1, -1, -1];
  E("menu").classList.add("hidden");
  E("overlay").classList.add("hidden");
  E("hud").classList.remove("hidden");
  E("controls").classList.remove("hidden");
  E("mission").classList.remove("hidden");
  E("fps").textContent = "FPS";
  notice(
    "Glisse pour esquiver · vers le haut pour sauter · vers le bas pour glisser",
    3.3,
  );
  snapshot();
  schedule();
}

function overlay(title, message, action) {
  E("overlay").classList.remove("hidden");
  E("controls").classList.add("hidden");
  E("title").textContent = title;
  E("msg").textContent = message;
  E("best").textContent = best;
  E("endcoins").textContent = running.coins;
  E("again").textContent = action;
}

function end(reason) {
  phase = "over";
  best = Math.max(best, running.score);
  try {
    localStorage.setItem("benin_v2_best", best);
  } catch {}
  overlay(
    "FIN DE COURSE",
    reason + " Distance : " + Math.floor(running.dist) + " m.",
    "REJOUER",
  );
}

function pause() {
  if (phase === "run") {
    phase = "pause";
    overlay("PAUSE", "Prête à reprendre la course ?", "REPRENDRE");
    snapshot();
  } else if (phase === "pause") {
    E("overlay").classList.add("hidden");
    E("controls").classList.remove("hidden");
    phase = "run";
    schedule();
  }
}

function action(name) {
  if (phase !== "run") return;
  const run = running;
  if (name === "left" || name === "right") {
    run.lane = Math.min(1, Math.max(-1, run.lane + (name === "left" ? -1 : 1)));
    return;
  }
  if (run.jump || run.slide) {
    if (run.jump + run.slide < 0.24) run.buffered = name;
    return;
  }
  if (name === "jump") run.jump = motion.jumpSeconds;
  if (name === "slide") {
    run.slide = motion.slideSeconds;
    run.slideSide = -run.guardFlank;
  }
}

function hitObstacle() {
  const run = running;
  if (run.shield) {
    run.shield = 0;
    notice("Protection utilisée");
    return;
  }
  if (run.stumble > 0) {
    run.hit = 1.16;
    run.stumble = 4.6;
    notice("Le gardien te rejoint !", 1.7);
  } else {
    run.hit = 0.63;
    run.stumble = 3.5;
    notice("Le gardien se rapproche", 1.65);
  }
}

function advanceGuard(run, dt) {
  if (run.dist - run.history.at(-1)[0] >= 0.17)
    run.history.push([run.dist, run.px]);
  while (run.history.length > 2 && run.history[1][0] < run.dist - 11)
    run.history.shift();
  const gap = run.dist - run.guardZ;
  const desired =
    run.hit > 0.72
      ? 0.45
      : run.stumble > 0
        ? 1.06
        : 2.55 + 0.86 * Math.sin(run.time * 0.77);
  const normalSpeed = Math.min(8.0, 5.05 + run.dist * 0.014);
  const pace =
    normalSpeed + Math.max(-2.35, Math.min(2.7, (gap - desired) * 1.62));
  run.guardSpeed += (pace - run.guardSpeed) * (1 - Math.exp(-dt * 3.8));
  run.guardZ += run.guardSpeed * dt;
  let track = run.history[0][1];
  for (const entry of run.history) {
    if (entry[0] > run.guardZ) break;
    track = entry[1];
  }
  if (Math.abs(run.px) > 0.78) run.guardFlank = run.px < 0 ? 1 : -1;
  const flank =
    run.guardFlank *
    (1.36 - 0.14 * (gap - 2) + 0.2 * Math.sin(run.guardZ * 0.26));
  const target = run.stumble
    ? track - 0.34
    : track * 0.26 + run.px * 0.74 + flank;
  [run.guardTrack, run.guardVX] = damp(
    run.guardTrack,
    run.guardVX,
    Math.max(-2.54, Math.min(2.54, target)),
    4.3,
    dt,
  );
  const overPit = run.objects.find(
    (o) => o.k === "pit" && Math.abs(o.z - run.guardZ) < 2.2,
  );
  const hop = overPit
    ? 0.86 * Math.cos(((oDistance(overPit, run.guardZ) / 2.2) * Math.PI) / 2)
    : 0;
  run.guardY = hop + 0.065 * Math.sin(run.guardZ * 4.1) ** 2;
  run.guardYaw =
    -(centerLine(run.guardZ + 1) - centerLine(run.guardZ)) -
    0.15 * Math.tanh(run.guardVX);
  if (
    run.dist - run.guardZ < 0.5 &&
    Math.abs(run.px - run.guardTrack) < 1.15 &&
    run.stumble
  ) {
    end("Le Zangbéto t’a rattrapée.");
  }
}

function oDistance(obstacle, z) {
  return obstacle.z - z;
}

function update(dt) {
  const run = running;
  if (phase === "fall") {
    run.fall += dt;
    run.fallY = -1.5 * run.fall - 5.8 * run.fall ** 2;
    run.camLift += (-0.58 - run.camLift) * (1 - Math.exp(-dt * 4.3));
    if (run.fall > 0.62) end("Tu es tombée dans le ravin.");
    return;
  }
  run.time += dt;
  const old = run.dist;
  run.speed =
    Math.min(8, 5.05 + run.dist * 0.014) *
    (run.hit ? 0.48 + 0.37 * Math.max(0, 1 - run.hit / 0.63) : 1);
  run.dist += run.speed * dt;
  [run.px, run.vx] = damp(run.px, run.vx, run.lane * LANE_SPACING, 13.0, dt);
  const tangent = centerLine(run.dist + 0.6) - centerLine(run.dist - 0.6);
  [run.camX, run.camVX] = damp(
    run.camX,
    run.camVX,
    run.px * 0.73 + run.vx * 0.047,
    6.9,
    dt,
  );
  [run.camLook, run.lookVX] = damp(
    run.camLook,
    run.lookVX,
    run.px * 0.57 + run.vx * 0.071,
    5.8,
    dt,
  );
  run.yaw +=
    (-Math.atan(tangent / 1.2 + (0.22 * run.vx) / run.speed) - run.yaw) *
    (1 - Math.exp(-dt * 10));
  run.lean +=
    (Math.tanh(run.vx * 0.12) * -0.18 - run.lean) * (1 - Math.exp(-dt * 11));
  run.jump = Math.max(0, run.jump - dt);
  run.slide = Math.max(0, run.slide - dt);
  if (run.buffered && !run.jump && !run.slide) {
    const next = run.buffered;
    run.buffered = null;
    action(next);
  }
  const air = run.jump
    ? jumpHeight(1 - run.jump / motion.jumpSeconds, motion)
    : 0;
  run.camLift +=
    (air * 0.19 - (run.slide ? 0.16 : 0) - run.camLift) *
    (1 - Math.exp(-dt * 5.3));
  run.hit = Math.max(0, run.hit - dt);
  run.stumble = Math.max(0, run.stumble - dt);
  run.shield = Math.max(0, run.shield - dt);
  if (run.notice > 0 && (run.notice -= dt) <= 0) E("notice").textContent = "";
  if (run.next - run.dist < 92) row(run);
  for (const item of run.objects) {
    const away = item.z - run.dist;
    if (item.wide && away > 0.5 && away < 9.5 && !item.warned) {
      item.warned = true;
      notice(
        item.k === "pit" ? "Ravin devant · saute" : "Branche basse · glisse",
        2,
      );
    }
    if (item.k === "pit") {
      if (Math.abs(away) <= PIT_HALF - 0.14 && air < 0.125) {
        phase = "fall";
        run.jump = run.slide = 0;
        notice("Ravin", 1);
        return;
      }
      continue;
    }
    if (item.done || away > 0.17) continue;
    item.done = true;
    if (Math.abs(run.px - item.l * LANE_SPACING) > 0.82 && !item.wide) continue;
    if (item.k === "coin" || item.k === "gold") {
      run.coins += item.k === "gold" ? 5 : 1;
      continue;
    }
    if (item.k === "power" || item.k === "royal") {
      run.shield = 7;
      notice("Protection royale · 7 s");
      continue;
    }
    const progress = 1 - run.slide / motion.slideSeconds;
    if (item.k === "log" && air > LOG_CLEARANCE) continue;
    if (item.k === "branch" && progress > 0.18 && progress < 0.86) continue;
    hitObstacle();
  }
  // Keep the last ravine until the pursuer is safely over it.
  if (Math.floor(old) !== Math.floor(run.dist))
    run.objects = run.objects.filter(
      (o) => o.z > run.dist - 10 && (!o.done || o.z > run.dist - 4.5),
    );
  run.score = Math.floor(run.dist * 3) + run.coins * 10;
  if (old < 300 && run.dist >= 300) notice("Mission accomplie !");
  advanceGuard(run, dt);
}

function snapshot() {
  const r = running;
  if (!r) return;
  const air = r.jump ? jumpHeight(1 - r.jump / motion.jumpSeconds, motion) : 0;
  const originX = centerLine(r.dist);
  window.beninState = {
    mode: phase,
    run: r.id,
    dist: r.dist,
    speed: r.speed,
    t: r.time,
    score: r.score,
    coins: r.coins,
    lane: r.lane,
    px: r.px,
    camTrack: r.camX,
    jump: r.jump,
    slide: r.slide,
    slideSide: r.slideSide,
    shield: r.shield,
    stumble: r.stumble,
    air,
    originX,
    camX: r.camX,
    camLook: r.camLook,
    camLift: r.camLift,
    runnerYaw: r.yaw,
    runnerLean: r.lean,
    fallY: r.fallY,
    guardGap: r.dist - r.guardZ,
    guardZ: r.guardZ,
    guardTravel: r.guardZ + 2.55,
    guardX: centerLine(r.guardZ) + r.guardTrack - originX,
    guardLane: r.guardTrack,
    guardY: r.guardY,
    guardYaw: r.guardYaw,
    objects: r.objects,
  };
  const mission = Math.min(300, Math.floor(r.dist));
  if (lastHud[0] !== r.score)
    E("score").textContent = r.score.toLocaleString("fr-FR");
  if (lastHud[1] !== r.coins) E("coins").textContent = r.coins;
  if (lastHud[2] !== mission)
    E("bar").firstElementChild.style.width = mission / 3 + "%";
  lastHud = [r.score, r.coins, mission];
}

function render() {
  const state = window.beninState;
  const density = meter.density();
  const width = Math.max(1, Math.round(canvas.clientWidth * density));
  const height = Math.max(1, Math.round(canvas.clientHeight * density));
  if (canvas.width !== width || canvas.height !== height)
    stage.resize(width, height);
  const viewProjection = stage.prepare(state);
  forest.draw(state, width, height, viewProjection);
  stage.draw(state);
  state.animation = stage.animation();
}

function schedule() {
  if (frame) return;
  last = 0;
  meter.reset(performance.now());
  frame = requestAnimationFrame(loop);
}

function loop(now) {
  frame = 0;
  if (phase !== "run" && phase !== "fall") return;
  const started = performance.now(),
    elapsed = last ? now - last : 0;
  last = now;
  for (
    let remaining = Math.min(0.145, elapsed / 1000);
    remaining > 0 && (phase === "run" || phase === "fall");

  ) {
    const dt = Math.min(scale, remaining);
    update(dt);
    remaining -= dt;
  }
  snapshot();
  try {
    render();
  } catch (error) {
    failure(error);
    return;
  }
  meter.add(now, elapsed, performance.now() - started);
  if (phase === "run" || phase === "fall") frame = requestAnimationFrame(loop);
}

E("play").onclick = E("altplay").onclick = begin;
E("pause").onclick = pause;
E("again").onclick = () => (phase === "pause" ? pause() : begin());
E("home").onclick = () => {
  phase = "menu";
  start = null;
  for (const id of ["overlay", "hud", "mission", "controls"])
    E(id).classList.add("hidden");
  E("menu").classList.remove("hidden");
  E("notice").textContent = "";
  snapshot();
};
document
  .querySelectorAll("[data-a]")
  .forEach((button) =>
    button.addEventListener("click", () => action(button.dataset.a)),
  );
canvas.onpointerdown = (event) => {
  if (!event.isPrimary) return;
  start = [event.clientX, event.clientY, event.pointerId];
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {}
};
canvas.onpointerup = (event) => {
  if (start?.[2] !== event.pointerId) return;
  const x = event.clientX - start[0],
    y = event.clientY - start[1];
  start = null;
  if (Math.max(Math.abs(x), Math.abs(y)) < 15) return;
  action(
    Math.abs(x) > Math.abs(y)
      ? x > 0
        ? "right"
        : "left"
      : y < 0
        ? "jump"
        : "slide",
  );
};
canvas.onlostpointercapture = (event) => {
  if (start?.[2] === event.pointerId) start = null;
};
canvas.onpointercancel = canvas.onlostpointercapture;
document.addEventListener("keydown", (event) => {
  const name = {
    ArrowRight: "right",
    ArrowLeft: "left",
    ArrowUp: "jump",
    ArrowDown: "slide",
    " ": "jump",
  }[event.key];
  if (name) {
    event.preventDefault();
    if (!event.repeat) action(name);
  }
  if (event.key === "Escape") pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && phase === "run") pause();
});

function failure(error) {
  loaded = false;
  cancelAnimationFrame(frame);
  frame = 0;
  E("home").click();
  E("play").disabled = E("altplay").disabled = true;
  E("loadState").textContent = error.message + " — recharge la page.";
  window.beninDiagnostics = { ready: false, error: error.message };
}
canvas.addEventListener("webglcontextlost", () =>
  failure(Error("Contexte WebGL perdu")),
);

async function loadMotion() {
  const response = await fetch(
    new URL("./assets/motion.json", import.meta.url),
  );
  if (!response.ok) throw Error("Données de mouvement indisponibles");
  return response.json();
}
async function init() {
  if (!gl) throw Error("WebGL 2 indisponible sur cet appareil");
  const [images, kinetics] = await Promise.all([loadScene(), loadMotion()]);
  motion = kinetics;
  forest = createForest(gl, images);
  stage = await createHero(canvas, gl, motion);
  const error = gl.getError();
  if (error !== gl.NO_ERROR)
    throw Error("Initialisation WebGL (" + error + ")");
  window.beninDiagnostics = {
    ...stage.diagnostics,
    ready: true,
    renderer: "WebGL 2 + Three.js",
    stride: motion.stride,
  };
  loaded = true;
  E("play").disabled = E("altplay").disabled = false;
  E("loadState").textContent = "Prêt à jouer";
}
init().catch(failure);
