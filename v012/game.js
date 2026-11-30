import { LANE_SPACING as L, JUMP_TIME, SLIDE_TIME, JUMP_HEIGHT } from './track.js';
import { loadScene } from '../v011/assets.js';
import { createForest } from './forest.js';
import { createHero, STRIDE } from './hero.js';

const E = (id) => document.getElementById(id);
const canvas = E('view');
const status = E('loadState');
const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false });
const materialSource = 'glb-skinned';
let frame = 0,
  ready = false,
  hero,
  forest;

async function init() {
  if (!gl) throw new Error('WebGL 2 indisponible sur cet appareil');
  const [scene, loadedHero] = await Promise.all([loadScene(), createHero(canvas, gl)]);
  if (gl.isContextLost()) return;
  hero = loadedHero;
  forest = createForest(gl, scene);
  const error = gl.getError();
  if (error !== gl.NO_ERROR) throw new Error('Initialisation WebGL (code ' + error + ')');
  ready = true;
  E('play').disabled = E('altplay').disabled = false;
  status.textContent = 'Personnage 3D prêt';
  window.beninDiagnostics = {
    ready,
    ...hero.diagnostics,
    renderer: 'WebGL 2 + Three.js',
  };
}

function showFailure(error) {
  ready = false;
  cancelAnimationFrame(frame);
  frame = 0;
  E('home').click();
  E('play').disabled = E('altplay').disabled = true;
  status.textContent = error.message + ' — recharge la page.';
  window.beninDiagnostics = { ready, error: error.message };
}

canvas.addEventListener('webglcontextlost', () => {
  showFailure(new Error('Le contexte WebGL a été perdu'));
});

function render() {
  const density = Math.min(1.35, devicePixelRatio || 1);
  const width = Math.max(1, Math.round(canvas.clientWidth * density));
  const height = Math.max(1, Math.round(canvas.clientHeight * density));
  if (canvas.width !== width || canvas.height !== height) hero.resize(width, height);
  const state = { dist, t, px, lane, jump, slide, camTrack, camLift, objects, stumble };
  forest.draw(state, width, height);
  hero.draw(state);
  window.beninState.animation = hero.animation();
}

let camTrack = 0,
  camLift = 0;
let mode = 'menu',
  dist = 0,
  score = 0,
  coins = 0,
  best = 0,
  lane = 0,
  px = 0,
  jump = 0,
  slide = 0,
  shield = 0,
  stumble = 0,
  objects = [],
  next = 0,
  t = 0,
  last = 0,
  nt = 0;
try {
  best = +localStorage.getItem('benin_v2_best') || 0;
} catch {}
function rand(n) {
  return (((Math.sin(n * 127.1 + 17) * 43758.5453) % 1) + 1) % 1;
}
function row(z, index) {
  let k = ['basket', 'rock', 'log', 'branch', 'pit', 'zangbeto_01_face'][Math.floor(rand(index * 7) * 6)],
    l = Math.floor(rand(index * 9 + 3) * 3) - 1,
    wide = k === 'branch' || k === 'pit';
  objects.push({ z, l: wide ? 0 : l, k, wide });
  let safe = wide ? l : [-1, 0, 1].filter((q) => q !== l)[Math.floor(rand(index * 5 + 7) * 2)];
  for (let i = 0; i < 5; i++)
    objects.push({ z: z + 4 + i * 1.6, l: safe, k: rand(index * 13 + i) < 0.12 ? 'gold' : 'coin' });
  if (index % 5 === 2) objects.push({ z: z + 13, l: safe, k: 'power' });
}
let sequence = 0;
function begin() {
  if (!ready) return;
  mode = 'run';
  dist = score = coins = t = 0;
  lane = px = jump = slide = shield = stumble = nt = camTrack = camLift = 0;
  objects = [];
  sequence = 1;
  for (let i = 0; i < 5; i++) objects.push({ z: 5 + i * 2, l: 0, k: 'coin' });
  objects.push(
    { z: 14, l: -1, k: 'basket' },
    { z: 19, l: 0, k: 'log' },
    { z: 24, l: 1, k: 'power' },
    { z: 32, l: 1, k: 'zangbeto_01_face' },
  );
  for (let i = 0; i < 4; i++) objects.push({ z: 16 + i * 1.7, l: 1, k: 'coin' });
  for (let i = 0; i < 5; i++) objects.push({ z: 27 + i * 1.6, l: -1, k: 'coin' });
  for (let z = 41; z < 100; z += 17) row(z, sequence++);
  next = 109;
  E('menu').classList.add('hidden');
  E('overlay').classList.add('hidden');
  E('hud').classList.remove('hidden');
  E('controls').classList.remove('hidden');
  E('mission').classList.remove('hidden');
  E('notice').textContent = 'Glisse pour esquiver · ↑ saut · ↓ glissade';
  nt = 3;
  hud();
  scheduleFrame();
}
function hud() {
  window.beninState = {
    mode,
    dist,
    score,
    coins,
    lane,
    px,
    jump,
    slide,
    stumble,
    shield,
    materialSource,
    stride: STRIDE,
    camTrack,
    camLift,
  };
  E('score').textContent = score.toLocaleString('fr-FR');
  E('coins').textContent = coins;
  E('bar').firstElementChild.style.width = Math.min(100, dist / 3) + '%';
}
function warnHazard() {
  const hazard = objects.find(
    (object) => object.wide && !object.warned && object.z > dist && object.z - dist < 8,
  );
  if (!hazard) return;
  hazard.warned = true;
  notify(
    hazard.k === 'pit'
      ? 'Ravin devant · glisse vers le haut pour sauter'
      : 'Branche basse · glisse vers le bas',
  );
}
function notify(s) {
  E('notice').textContent = s;
  nt = 2.5;
}
function end(reason = 'Le Zangbéto t’a rattrapée.') {
  mode = 'over';
  hud();
  best = Math.max(best, score);
  try {
    localStorage.setItem('benin_v2_best', best);
  } catch {}
  E('overlay').classList.remove('hidden');
  E('controls').classList.add('hidden');
  E('title').textContent = 'FIN DE COURSE';
  E('msg').textContent = reason + ' Distance : ' + Math.floor(dist) + ' m.';
  E('best').textContent = best;
  E('endcoins').textContent = coins;
  E('again').textContent = 'REJOUER';
}
function pause() {
  if (mode === 'run') {
    mode = 'pause';
    hud();
    E('overlay').classList.remove('hidden');
    E('controls').classList.add('hidden');
    E('title').textContent = 'PAUSE';
    E('msg').textContent = 'Prête à reprendre la course ?';
    E('best').textContent = best;
    E('endcoins').textContent = coins;
    E('again').textContent = 'REPRENDRE';
  } else if (mode === 'pause') {
    mode = 'run';
    hud();
    E('overlay').classList.add('hidden');
    E('controls').classList.remove('hidden');
    scheduleFrame();
  }
}
function act(a) {
  if (mode !== 'run') return;
  if (a === 'left') lane = Math.max(-1, lane - 1);
  if (a === 'right') lane = Math.min(1, lane + 1);
  if (a === 'jump' && jump === 0 && slide === 0) jump = JUMP_TIME;
  if (a === 'slide' && slide === 0 && jump === 0) slide = SLIDE_TIME;
}
function update(dt) {
  if (mode !== 'run') return;
  t += dt;
  let v = Math.min(6.1, 3.35 + dist * 0.008),
    dz = v * dt;
  dist += dz;
  px += (lane * L - px) * (1 - Math.exp(-dt * 11));
  camTrack += (px * 0.86 - camTrack) * (1 - Math.exp(-dt * 18));
  jump = Math.max(0, jump - dt);
  slide = Math.max(0, slide - dt);
  camLift += ((jump ? Math.sin((Math.PI * jump) / JUMP_TIME) * 0.16 : 0) - camLift) * (1 - Math.exp(-dt * 8));
  stumble = Math.max(0, stumble - dt);
  shield = Math.max(0, shield - dt);
  if (nt > 0 && (nt -= dt) <= 0) E('notice').textContent = '';
  warnHazard();
  if (next - dist < 95) {
    row(next, sequence++);
    next += Math.max(14, 19 - dist * 0.005);
  }
  for (let o of objects) {
    if (o.k === 'pit') {
      if (o.done || dist < o.z - 1.03) continue;
      if (dist > o.z + 1.03) {
        o.done = true;
        continue;
      }
      let py = jump > 0 ? Math.sin((Math.PI * jump) / JUMP_TIME) * JUMP_HEIGHT : 0;
      if (py < 0.13) {
        end('Tu es tombée dans le ravin.');
        return;
      }
      continue;
    }
    if (o.done || o.z > dist + 0.15) continue;
    o.done = true;
    if (Math.abs(px - o.l * L) > 0.85 && !o.wide) continue;
    if (o.k === 'coin' || o.k === 'gold') {
      coins += o.k === 'gold' ? 5 : 1;
      continue;
    }
    if (o.k === 'power') {
      shield = 8;
      notify('Protection royale · 8 s');
      continue;
    }
    let air = jump > 0 && Math.sin((Math.PI * jump) / JUMP_TIME) > 0.34;
    let ok = o.k === 'log' || o.k === 'pit' ? air : o.k === 'branch' ? slide > 0 : false;
    if (!ok) {
      if (shield > 0) {
        shield = 0;
        notify('Protection utilisée');
      } else if (o.k === 'pit' || stumble > 0) {
        end();
        return;
      } else {
        stumble = 5;
        notify('Attention ! Le Zangbéto se rapproche');
      }
    }
  }
  objects = objects.filter((o) =>
    ['coin', 'gold', 'power'].includes(o.k) ? !o.done && o.z > dist - 1 : o.z > dist - 5,
  );
  score = Math.floor(dist * 3) + coins * 10;
  if (dist >= 300 && dist - dz < 300) notify('Mission accomplie !');
  hud();
}
E('play').onclick = E('altplay').onclick = begin;
E('pause').onclick = pause;
E('again').onclick = () => (mode === 'pause' ? pause() : begin());
E('home').onclick = () => {
  mode = 'menu';
  E('overlay').classList.add('hidden');
  E('hud').classList.add('hidden');
  E('mission').classList.add('hidden');
  E('controls').classList.add('hidden');
  E('menu').classList.remove('hidden');
  E('notice').textContent = '';
  hud();
};
document.querySelectorAll('[data-a]').forEach(
  (b) =>
    (b.onpointerdown = (e) => {
      e.preventDefault();
      act(b.dataset.a);
    }),
);
let start = null;
canvas.onpointerdown = (e) => {
  if (!e.isPrimary) return;
  start = [e.clientX, e.clientY, e.pointerId];
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {}
};
canvas.onpointerup = (e) => {
  if (start?.[2] !== e.pointerId) return;
  let x = e.clientX - start[0],
    y = e.clientY - start[1];
  start = null;
  if (Math.max(Math.abs(x), Math.abs(y)) < 15) return;
  act(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y < 0 ? 'jump' : 'slide');
};
canvas.onlostpointercapture = (e) => {
  if (start?.[2] === e.pointerId) start = null;
};
addEventListener('keydown', (e) => {
  let a = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'jump', ArrowDown: 'slide', ' ': 'jump' }[e.key];
  if (a) {
    e.preventDefault();
    act(a);
  }
  if (e.key === 'Escape') pause();
});
function scheduleFrame() {
  if (frame) return;
  last = 0;
  frame = requestAnimationFrame(loop);
}

function loop(now) {
  frame = 0;
  if (!ready || mode !== 'run') return;
  let dt = last ? Math.min(0.12, Math.max(0, (now - last) / 1000)) : 0;
  last = now;
  while (dt > 0) {
    const step = Math.min(0.02, dt);
    update(step);
    dt -= step;
  }
  try {
    render();
  } catch (error) {
    showFailure(error);
    return;
  }
  if (mode === 'run') frame = requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'run') pause();
});

init().catch(showFailure);
