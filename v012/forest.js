import { LANE_SPACING as L, JUMP_TIME, JUMP_HEIGHT } from './track.js';
// Textured WebGL forest. Static vegetation is uploaded once per segment;
// procedural road, collectibles, shadows and guardians share the Z buffer
// with the Three.js skinned character.
const vertexShader = `
attribute vec3 pos;
attribute vec2 uv;
varying vec2 tex;
varying float depth;
varying vec3 world;
uniform float aspect, camX, camLift, travel, fixedGeometry;
void main() {
  vec3 w = pos;
  if (fixedGeometry > .5) {
    w.z -= travel;
    float ahead = max(w.z, 0.);
    w.x += 1.4 * (sin(pos.z * .038) - sin(travel * .038)) * ahead / (ahead + 5.);
  }
  vec3 p = w - vec3(camX, 2.68 + camLift, -4.65);
  float cy = p.y * .97815 + p.z * .20791;
  float cz = -p.y * .20791 + p.z * .97815;
  gl_Position = vec4(p.x * 1.62 / aspect, cy * 1.62, cz * 1.002 - .202, cz);
  tex = uv;
  depth = cz;
  world = w;
}`;

const fragmentShader = `
precision highp float;
varying vec2 tex;
varying float depth;
varying vec3 world;
uniform sampler2D image;
uniform float groundLight, barkLight, foliageLight, redEarth;
uniform float travel, opacity, fog, shaft;
uniform vec3 trunks[8];
void main() {
  vec4 a = texture2D(image, tex);
  if (a.a < .12 && shaft < .5) discard;
  float z = world.z + travel;
  float dapple = sin(world.x * 1.7 + z * .63) * sin(z * 1.35 - world.x * .38)
    + .52 * sin(z * .46 + world.x * 2.8) + .26 * cos(z * 3.3 + world.x * .91);
  float underCanopy = smoothstep(-.65, 1.1, dapple);
  float beam = smoothstep(.23, .76, .50 + .50 * sin(z * .18 + world.x * .40));
  vec3 color = a.rgb;
  if (groundLight > .5) {
    float shadow = 0.;
    for (int i = 0; i < 8; i++) {
      vec2 delta = world.xz - trunks[i].xy;
      float along = dot(delta, vec2(.90, -.4359));
      float across = abs(dot(delta, vec2(.4359, .90)));
      float spread = trunks[i].z * 1.45 + .075 * max(0., along);
      float falloff = smoothstep(-.35, .2, along) * (1. - smoothstep(2.0, 8., along));
      shadow = max(shadow, falloff * (1. - smoothstep(spread * .45, spread, across)));
    }
    float roadEdge = smoothstep(1.85, 4.25, abs(world.x));
    float light = (.74 + .38 * underCanopy + .095 * beam) * (1. - .38 * shadow) * (1. - .15 * roadEdge);
    color *= light * mix(vec3(1.0), vec3(1.15, 1.01, .88), redEarth);
  }
  color *= mix(1., .69 + .34 * underCanopy + .13 * clamp(world.y/8., 0., 1.), foliageLight);
  color *= mix(1., .70 + .44 * max(0., cos(tex.x * 4.49 + 1.0)), barkLight);
  color += foliageLight * .026 * beam * vec3(.9, .70, .32);
  if (shaft > .5) {
    float crossfade = 1. - smoothstep(0., .50, abs(tex.x-.50));
    float end = smoothstep(0., .30, tex.y) * (1. - smoothstep(.48, 1., tex.y));
    gl_FragColor = vec4(.96, .75, .43, crossfade * end * opacity);
    return;
  }
  float haze = fog * .65 * smoothstep(12., 98., depth) * (1. - .19 * clamp(world.y/7.,0.,1.));
  vec3 atmosphere = mix(vec3(.27, .33, .20), vec3(.64, .58, .35), beam*.42 + .28);
  gl_FragColor = vec4(mix(color, atmosphere, haze), a.a*opacity);
}`;

const CHUNK = 20;
const rand = (n) => (((Math.sin(n * 127.1 + 17) * 43758.5453) % 1) + 1) % 1;
const layer = [
  'bark3',
  'leaf3',
  'crown0',
  'crown1',
  'crown2',
  'plantA',
  'plantB',
  'plantC',
  'carving3',
  'redCloth',
  'dryA',
  'dryB',
  'dryC',
];

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

export function createForest(gl, images) {
  const U = {};
  const textures = {};
  const chunks = new Map();
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexShader));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentShader));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const position = gl.getAttribLocation(program, 'pos');
  const uv = gl.getAttribLocation(program, 'uv');
  const scratch = gl.createBuffer();
  const vao = gl.createVertexArray();
  const shadowUniform = new Float32Array(24);
  let dist = 0,
    t = 0,
    objects = [],
    batches = {};
  for (const name of [
    'aspect',
    'camX',
    'camLift',
    'image',
    'opacity',
    'fog',
    'groundLight',
    'redEarth',
    'barkLight',
    'foliageLight',
    'travel',
    'fixedGeometry',
    'trunks',
    'shaft',
  ]) {
    U[name] = gl.getUniformLocation(program, name === 'trunks' ? 'trunks[0]' : name);
  }

  function bind(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 20, 12);
  }

  for (const [name, image] of images) {
    if (name === 'menu' || name === 'forest') {
      const target = document.getElementById(name === 'menu' ? 'menu' : 'back');
      target.style.backgroundImage = 'url(' + image.src + ')';
    } else {
      textures[name] = uploadTexture(image, ['laterite', 'humus', 'bark3'].includes(name));
    }
  }
  Object.assign(document.getElementById('back').style, {
    backgroundSize: 'auto 54%',
    backgroundPosition: 'center top',
    backgroundRepeat: 'no-repeat',
    backgroundColor: '#41472c',
    filter: 'brightness(.94) saturate(.92)',
  });

  function pushTri(key, a, b, c) {
    (batches[key] ??= []).push(...a, ...b, ...c);
  }
  function face(key, a, b, c, d) {
    pushTri(key, a, b, c);
    pushTri(key, a, c, d);
  }
  function material(key, opacity = 1, fog = 1, shaft = 0) {
    gl.bindTexture(gl.TEXTURE_2D, textures[key]);
    gl.uniform1f(U.opacity, opacity);
    gl.uniform1f(U.fog, fog);
    gl.uniform1f(U.shaft, shaft);
    gl.uniform1f(U.groundLight, key === 'laterite' || key === 'humus' ? 1 : 0);
    gl.uniform1f(U.redEarth, key === 'laterite' ? 1 : 0);
    gl.uniform1f(
      U.barkLight,
      ['bark3', 'logBark', 'basketWeave', 'basketLid', 'rockStone'].includes(key) ? 1 : 0,
    );
    gl.uniform1f(
      U.foliageLight,
      key.startsWith('crown') || key.startsWith('plant') || key === 'leaf3' ? 1 : 0,
    );
  }
  function flush(key, opacity = 1, fog = 1) {
    if (!batches[key]?.length) return;
    material(key, opacity, fog);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(batches[key]), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, batches[key].length / 5);
    batches[key].length = 0;
  }
  function queueQuad(key, a, b, c, d) {
    face(key, [...a, 0, 1], [...b, 1, 1], [...c, 1, 0], [...d, 0, 0]);
  }
  function ground(key, x, z, width, length, y = 0, opacity = 1) {
    queueQuad(
      key,
      [x - width / 2, y, z],
      [x + width / 2, y, z],
      [x + width / 2, y, z + length],
      [x - width / 2, y, z + length],
    );
    flush(key, opacity);
  }
  function sprite(key, x, y, z, width, height) {
    queueQuad(
      key,
      [x - width / 2, y, z],
      [x + width / 2, y, z],
      [x + width / 2, y + height, z],
      [x - width / 2, y + height, z],
    );
  }
  function uploadTexture(image, repeat = false) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (repeat) gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  function center(z) {
    return (
      (1.4 * (Math.sin((dist + z) * 0.038) - Math.sin(dist * 0.038)) * Math.max(0, z)) / (Math.max(0, z) + 5)
    );
  }
  function halfWidth(z) {
    return 3.22 + 0.24 * Math.sin((dist + z) * 0.17) + 0.12 * Math.sin((dist + z) * 0.47);
  }
  function ribbon(k, x0, x1, z0, z1, y = 0) {
    let w0 = halfWidth(z0),
      w1 = halfWidth(z1),
      a = center(z0),
      b = center(z1),
      l0 = x0 * w0,
      l1 = x1 * w0,
      r0 = x0 * w1,
      r1 = x1 * w1;
    let sc = k === 'laterite' ? 0.48 : 0.29;
    face(
      k,
      [a + l0, y, z0, l0 * sc, (dist + z0) * sc],
      [a + l1, y, z0, l1 * sc, (dist + z0) * sc],
      [b + r1, y, z1, r1 * sc, (dist + z1) * sc],
      [b + r0, y, z1, r0 * sc, (dist + z1) * sc],
    );
  }
  // Cylindrical trunks, branches and roots with real world-space depth. Foliage is alpha-cut geometry.
  function tube(k, a, b, r0, r1, seed, n = 9) {
    let dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      ll = Math.hypot(dx, dy, dz);
    if (ll < 0.01) return;
    let ux = dz,
      uz = -dx,
      ul = Math.hypot(ux, uz);
    if (ul < 0.0001) {
      ux = 1;
      uz = 0;
      ul = 1;
    }
    ux /= ul;
    uz /= ul;
    let vx = (dy * uz) / ll,
      vy = (dz * ux - dx * uz) / ll,
      vz = (-dy * ux) / ll;
    function p(t, j) {
      let q = (j / n) * Math.PI * 2,
        rr = (t ? r1 : r0) * (1 + 0.1 * Math.sin(q * 3 + seed)),
        o = t ? b : a;
      return [
        o[0] + rr * (ux * Math.cos(q) + vx * Math.sin(q)),
        o[1] + rr * vy * Math.sin(q),
        o[2] + rr * (uz * Math.cos(q) + vz * Math.sin(q)),
        k === 'logBark' ? j / n : (j / n) * 1.4 + seed * 0.17,
        k === 'logBark' ? t : o[1] * 0.32 + n * 0.008,
      ];
    }
    for (let i = 0; i < n; i++) face(k, p(0, i), p(0, i + 1), p(1, i + 1), p(1, i));
  }
  function leaf(x, y, z, a, len, w, tilt) {
    let dx = Math.cos(a),
      dz = Math.sin(a),
      wx = (-dz * w) / 2,
      wz = (dx * w) / 2;
    let mid = [x + dx * len * 0.48, y + tilt * 0.55, z + dz * len * 0.48],
      end = [x + dx * len, y + tilt - 0.12, z + dz * len];
    let p = [x, y, z, 0.5, 1],
      l = [mid[0] + wx, mid[1], mid[2] + wz, 0, 0.5],
      r = [mid[0] - wx, mid[1], mid[2] - wz, 1, 0.5],
      q = [end[0], end[1], end[2], 0.5, 0];
    let ridge = [mid[0], mid[1] + 0.1, mid[2], 0.5, 0.5];
    pushTri('leaf3', p, l, ridge);
    pushTri('leaf3', p, ridge, r);
    pushTri('leaf3', l, q, ridge);
    pushTri('leaf3', ridge, q, r);
  }
  function plant(x, z, n, scale) {
    for (let j = 0; j < 10; j++) {
      let a = (j * Math.PI) / 5 + rand(n) * 5,
        len = scale * (0.62 + rand(n + j) * 0.82);
      leaf(x, 0.08, z, a, len, len * (0.32 + rand(n + j * 4) * 0.48), 0.35 + rand(n + j * 4) * 0.98);
    }
  }
  function canopy(x, y, z, size, seed) {
    let k = 'crown' + Math.floor(rand(seed + 7) * 3);
    for (let i = 0; i < 3; i++) {
      let a = (i * Math.PI) / 3 + rand(seed) * 2,
        dx = Math.cos(a) * size * 0.5,
        dz = Math.sin(a) * size * 0.5,
        dy = size * (0.25 + rand(seed + i) * 0.13),
        tilt = (rand(seed + i * 3) - 0.5) * size * 0.3;
      face(
        k,
        [x - dx, y - dy, z - dz, 0, 1],
        [x + dx, y - dy + tilt, z + dz, 1, 1],
        [x + dx, y + dy + tilt, z + dz, 1, 0],
        [x - dx, y + dy, z - dz, 0, 0],
      );
    }
  }
  function tree3(x, z, n, scale = 1) {
    let h = (6.3 + rand(n + 2) * 4.8) * scale,
      r = (0.29 + rand(n + 7) * 0.4) * scale,
      lean = (rand(n + 9) - 0.5) * 1.2;
    let pts = [
      [x, 0, z],
      [x + lean * 0.13, h * 0.23, z + 0.09],
      [x + lean * 0.37, h * 0.5, z + 0.16],
      [x + lean, h, z + 0.28],
    ];
    for (let i = 0; i < 3; i++)
      tube('bark3', pts[i], pts[i + 1], r * [1.7, 1, 0.67][i], r * [1, 0.67, 0.19][i], n, 14);
    for (let j = 0; j < 5; j++) {
      let a = j * 1.256 + rand(n) * 3,
        root = [x + Math.cos(a) * r * 3.7, 0.02, z + Math.sin(a) * r * 3.7];
      tube('bark3', [x, 0.52, z], root, r * 0.56, r * 0.045, n + j, 9);
    }
    for (let j = 0; j < 5; j++) {
      let a = j * 1.256 + rand(n + 6),
        len = 1.3 + rand(n + j * 8) * 1.6,
        ex = x + Math.cos(a) * len,
        ez = z + Math.sin(a) * len,
        ey = h * (0.69 + rand(n + j) * 0.25);
      tube('bark3', pts[2], [ex, ey, ez], r * 0.37, 0.035, n + j, 9);
      canopy(ex, ey, ez, 2.55 + rand(n + j * 9) * 1.8, n * 11 + j);
    }
    canopy(pts[3][0], h, z, 4.5, n + 44);
  }
  function guard3(x, z, w, h, variant, seed) {
    let primary = variant ? 'fiberPurple' : 'fiberRed',
      keys = ['fiberGold', primary, 'fiberDark'];
    // Textured, closed 3D raffia skirt with a wider irregular hem; thin free fibres move around it.
    lathe(
      'raffia' + variant,
      x,
      0,
      z,
      [
        [h * 0.025, w * 0.47],
        [h * 0.16, w * 0.43],
        [h * 0.38, w * 0.34],
        [h * 0.6, w * 0.23],
        [h * 0.77, w * 0.13],
      ],
      40,
      seed,
    );
    flush('raffia' + variant);
    for (let tier = 0; tier < 4; tier++) {
      let count = z > 26 ? (tier === 3 ? 42 : 28) : tier === 3 ? 105 : 76,
        top = h * (0.77 - tier * 0.17),
        rt = w * (0.14 + tier * 0.09),
        rb = w * (0.28 + tier * 0.073);
      for (let j = 0; j < count; j++) {
        let q = j * 13 + tier * 149 + variant * 711,
          a = (j / count) * 6.283 + seed + rand(q) * 0.12,
          twist = (rand(q + 7) - 0.5) * 0.19,
          cy = Math.cos(a),
          sy = Math.sin(a),
          fall = Math.max(0.008, h * (0.35 - tier * 0.108) + (rand(q + 13) - 0.5) * h * 0.17),
          ww = w * (0.0035 + rand(q + 15) * 0.006),
          bend = w * 0.035 * Math.sin(t * 7 + j * 0.43 + tier),
          k = rand(q + 9) < 0.39 + tier * 0.14 ? 'fiberGold' : rand(q + 17) < 0.87 ? primary : 'fiberDark';
        let topP = [x + cy * rt, top, z + sy * rt],
          mid = [
            x + Math.cos(a + twist) * (rt + rb) * 0.55,
            (top + fall) * 0.5,
            z + Math.sin(a + twist) * (rt + rb) * 0.55,
          ],
          bottom = [x + Math.cos(a + twist) * (rb + bend), fall, z + Math.sin(a + twist) * (rb + bend)];
        let wx = -sy * ww,
          wz = cy * ww;
        let v = (p, sg, u, v) => [p[0] + wx * sg, p[1], p[2] + wz * sg, u, v];
        face(k, v(topP, -0.5, 0, 0), v(topP, 0.5, 1, 0), v(mid, 0.55, 1, 0.55), v(mid, -0.55, 0, 0.55));
        pushTri(k, v(mid, -0.55, 0, 0.55), v(mid, 0.55, 1, 0.55), v(bottom, 0, 0.5, 1));
      }
    }
    for (let k of keys) flush(k);
    lathe(
      'cap' + variant,
      x,
      0,
      z,
      [
        [h * 0.75, w * 0.175],
        [h * 0.78, w * 0.18],
        [h * 0.92, w * 0.132],
        [h * 0.94, w * 0.105],
      ],
      40,
      seed * 0.4,
    );
    flush('cap' + variant);
    for (let j = 0; j < (z > 26 ? 18 : 42); j++) {
      let a = j * 2.39996,
        r = w * (0.05 + rand(j + 15) * 0.12);
      tube(
        'fiberGold',
        [x, h * 0.94, z],
        [x + Math.cos(a) * r, h * (1.04 + rand(j + 8) * 0.13), z + Math.sin(a) * r],
        w * 0.009,
        0.001,
        j,
        4,
      );
    }
    flush('fiberGold');
  }

  function orientedLog(x, z, y, len, r, angle, seed) {
    let dx = Math.cos(angle),
      dz = Math.sin(angle),
      a = [x - (dx * len) / 2, y, z - (dz * len) / 2],
      b = [x + (dx * len) / 2, y + 0.07, z + (dz * len) / 2];
    tube('logBark', a, b, r, r * 0.88, seed, 18);
    for (let [p, rr] of [
      [a, r],
      [b, r * 0.88],
    ]) {
      for (let j = 0; j < 18; j++) {
        let q = (j * Math.PI) / 9,
          v = (t) => [
            p[0] - dz * rr * Math.cos(t),
            p[1] + rr * Math.sin(t),
            p[2] + dx * rr * Math.cos(t),
            0.5 + 0.5 * Math.cos(t),
            0.5 + 0.5 * Math.sin(t),
          ];
        pushTri('endGrain', [...p, 0.5, 0.5], v(q), v(q + Math.PI / 9));
      }
    }
    flush('logBark');
    flush('endGrain');
  }
  function lathe(k, x, y, z, profile, n = 20, rot = 0) {
    let v = (i, j) => {
      let a = (j / n) * Math.PI * 2 + rot,
        [h, r] = profile[i];
      return [
        x + r * Math.cos(a),
        y + h,
        z + r * Math.sin(a),
        j / n,
        1 - (h - profile[0][0]) / (profile.at(-1)[0] - profile[0][0] || 1),
      ];
    };
    for (let i = 0; i < profile.length - 1; i++)
      for (let j = 0; j < n; j++) face(k, v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i + 1, j));
  }
  function basket3(x, z) {
    lathe(
      'basketWeave',
      x,
      0,
      z,
      [
        [0, 0.05],
        [0.04, 0.33],
        [0.18, 0.45],
        [0.56, 0.48],
        [0.79, 0.38],
        [0.83, 0.35],
      ],
      24,
    );
    lathe(
      'basketLid',
      x,
      0.79,
      z,
      [
        [0, 0.35],
        [0.04, 0.44],
        [0.09, 0.43],
        [0.18, 0.18],
        [0.23, 0.09],
        [0.23, 0],
      ],
      24,
    );
    flush('basketWeave');
    flush('basketLid');
  }
  function rock3(x, z, seed) {
    let n = 11,
      levels = [
        [0, 0.52],
        [0.16, 0.78],
        [0.49, 0.64],
        [0.76, 0.33],
        [0.85, 0.02],
      ];
    let v = (i, j) => {
      let a = (j / n) * 6.283,
        r = levels[i][1] * (0.86 + 0.25 * rand(seed + i * 37 + (j % n) * 3)),
        y = levels[i][0] + (i > 0 && i < 4 ? (rand(seed + i * 8 + (j % n)) - 0.5) * 0.16 : 0);
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r * 0.69, j / n, i / 4];
    };
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < n; j++) {
        let a = v(i, j),
          b = v(i, j + 1),
          c = v(i + 1, j + 1),
          d = v(i + 1, j);
        face('rockStone', a, b, c, d);
      }
    flush('rockStone');
  }
  function shell3(x, y, z, rare, spin) {
    let k = rare ? 'shellGold' : 'shellIvory',
      n = z > 22 ? 10 : 18,
      m = z > 22 ? 5 : 8,
      c = Math.cos(spin),
      s = Math.sin(spin);
    function p(a, b, v, u) {
      return [x + a * c - b * s, y + v, z + a * s + b * c, u, 0.5 + v / 0.54];
    }
    function v(i, j) {
      let th = (i / m) * Math.PI,
        az = (j / n) * 2 * Math.PI,
        r = Math.sin(th);
      return p(0.16 * r * Math.cos(az), 0.105 * r * Math.sin(az), 0.245 * Math.cos(th), j / n);
    }
    for (let i = 0; i < m; i++)
      for (let j = 0; j < n; j++) face(k, v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1));
    flush(k);
    for (let i = 0; i < 8; i++) {
      let a = -0.19 + (i * 0.38) / 8,
        b = a + 0.38 / 8,
        w = 0.013 + 0.005 * Math.sin((i * Math.PI) / 8),
        za = 0.105 * Math.sqrt(1 - (a / 0.245) ** 2) + 0.002,
        zb = 0.105 * Math.sqrt(1 - (b / 0.245) ** 2) + 0.002;
      face('slotDark', p(-w, za, a, 0), p(w, za, a, 1), p(w, zb, b, 1), p(-w, zb, b, 0));
    }
    flush('slotDark');
  }
  function relic3(x, y, z) {
    let w = 0.46,
      h = 0.7,
      th = 0.1;
    face(
      'power',
      [x - w / 2, y, z - th, 0, 1],
      [x + w / 2, y, z - th, 1, 1],
      [x + w / 2, y + h, z - th, 1, 0],
      [x - w / 2, y + h, z - th, 0, 0],
    );
    face(
      'power',
      [x + w / 2, y, z + th, 0, 1],
      [x - w / 2, y, z + th, 1, 1],
      [x - w / 2, y + h, z + th, 1, 0],
      [x + w / 2, y + h, z + th, 0, 0],
    );
    for (let a of [-1, 1])
      face(
        'royalBack',
        [x + (a * w) / 2, y, z - th, 0, 1],
        [x + (a * w) / 2, y, z + th, 1, 1],
        [x + (a * w) / 2, y + h, z + th, 1, 0],
        [x + (a * w) / 2, y + h, z - th, 0, 0],
      );
    flush('power');
    flush('royalBack');
  }
  function branch3(x, z, seed) {
    for (let side of [-1, 1]) {
      let x0 = x + side * 3.35;
      tube('bark3', [x0, 0, z], [x0 - side * 0.27, 1.17, z + 0.16], 0.25, 0.21, seed + side, 13);
      tube(
        'bark3',
        [x0 - side * 0.27, 1.17, z + 0.16],
        [x0 - side * 0.9, 1.6, z + 0.1],
        0.21,
        0.17,
        seed + side,
        13,
      );
    }
    let p = [
      [x - 2.45, 1.6, z + 0.1],
      [x - 1.1, 1.71, z - 0.05],
      [x + 0.6, 1.64, z],
      [x + 2.45, 1.6, z + 0.1],
    ];
    for (let j = 0; j < 3; j++) tube('logBark', p[j], p[j + 1], 0.19, 0.18, seed + j, 14);
    for (let k = 0; k < 3; k++) {
      let xx = x - 1.9 + k * 1.9,
        yy = 1.52,
        zz = z - 0.18;
      face(
        'fiberRed',
        [xx - 0.08, yy + 0.12, zz, 0, 0],
        [xx + 0.08, yy + 0.12, zz, 1, 0],
        [xx + 0.1, yy - 0.34, zz + 0.03, 1, 1],
        [xx - 0.065, yy - 0.32, zz, 0, 1],
      );
    }
    flush('bark3');
    flush('logBark');
    flush('fiberRed');
  }

  function pitAt(z) {
    return objects.find((o) => o.k === 'pit' && Math.abs(o.z - dist - z) < 1.16);
  }
  function pit3(o) {
    let z = o.z - dist,
      a = z - 1.15,
      b = z + 1.15,
      x = center(z),
      w = halfWidth(z),
      y = -1.45;
    face('pitwall', [x - w, 0, a, 0, 0], [x + w, 0, a, 2, 0], [x + w, y, a, 2, 1], [x - w, y, a, 0, 1]);
    face('pitwall', [x - w, 0, b, 0, 0], [x + w, 0, b, 2, 0], [x + w, y, b, 2, 1], [x - w, y, b, 0, 1]);
    face('pitwall', [x - w, 0, a, 0, 0], [x - w, 0, b, 1, 0], [x - w, y, b, 1, 1], [x - w, y, a, 0, 1]);
    face('pitwall', [x + w, 0, a, 0, 0], [x + w, 0, b, 1, 0], [x + w, y, b, 1, 1], [x + w, y, a, 0, 1]);
    flush('pitwall');
    ground('pit', x, a, 2 * w, b - a, y + 0.02);
  }

  function makeChunk(id) {
    batches = {};
    const roots = [];
    for (let i = 0; i < 4; i++) {
      const cell = 4 * id + i;
      for (const sign of [-1, 1]) {
        const q = cell * 9 + (sign > 0 ? 3 : 0);
        const z = cell * 5 + rand(q + 9) * 2.3;
        const x = sign * (4.05 + rand(q) * 2.2);
        const scale = 0.82 + rand(q + 32) * 0.42;
        roots.push({ x, z, radius: (0.29 + rand(q + 7) * 0.4) * scale });
        tree3(x, z, q, scale);
        if (cell % 2 === 0) tree3(sign * (8.2 + rand(q + 13) * 3), z + 1.8, q + 71, 1.14);
        plant(sign * (3.65 + rand(q + 3) * 0.45), z - 0.8, q, 1.1 + rand(q + 8) * 0.65);
        plant(x + sign * 0.7, z + 1, q + 31, 1.4);
        const frond = ['plantA', 'plantB', 'plantC'][Math.floor(rand(q + 12) * 3)];
        sprite(
          frond,
          sign * (3.8 + rand(q + 3) * 0.4),
          0,
          z - 0.4,
          2.2 + rand(q) * 0.9,
          1.45 + rand(q + 2) * 0.9,
        );
        if (cell % 2 === 0) {
          sprite(frond, sign * (5.8 + rand(q) * 1.2), 0.45, z + 0.7, 3.0, 2.8);
          sprite('plantA', sign * (3.85 + rand(q + 11) * 0.35), 0, z + 1.65, 1.6, 1.1);
          plant(sign * (4.27 + rand(q + 7) * 0.5), z + 2, q + 83, 0.98);
        }
        const mark = (cell + (sign > 0 ? 3 : 0)) % 7;
        if (mark === 0) sprite('carving3', x, 1.25, z - 0.56, 0.88, 1.62);
        if (mark === 3) sprite('redCloth', x, 1.6, z - 0.56, 1.12, 1.55);
      }
    }
    const meshes = [];
    for (const name of layer) {
      const vertices = batches[name];
      if (!vertices?.length) continue;
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
      meshes.push({ name, buffer, count: vertices.length / 5 });
    }
    batches = {};
    return { roots, meshes };
  }

  function visibleChunks() {
    const start = Math.floor((dist - 8) / CHUNK);
    const end = Math.floor((dist + 87) / CHUNK);
    for (const [id, chunk] of chunks) {
      if (id >= start && id <= end) continue;
      for (const mesh of chunk.meshes) gl.deleteBuffer(mesh.buffer);
      chunks.delete(id);
    }
    const ordered = [];
    for (let id = end; id >= start; id--) {
      if (!chunks.has(id)) chunks.set(id, makeChunk(id));
      ordered.push(chunks.get(id));
    }
    return ordered;
  }

  function castShadows(visible) {
    const roots = visible
      .flatMap((chunk) => chunk.roots)
      .filter((root) => root.z > dist - 3)
      .sort((a, b) => a.z - b.z)
      .slice(0, 8);
    shadowUniform.fill(-1000);
    roots.forEach(({ x, z, radius }, index) => {
      shadowUniform.set([x + center(z - dist), z - dist, radius], index * 3);
    });
    gl.uniform3fv(U.trunks, shadowUniform);
  }

  function drawRoad() {
    const pits = objects.filter((object) => object.k === 'pit');
    for (let cell = 48; cell >= -4; cell--) {
      const z = cell * 2 - (dist % 2);
      ribbon('humus', -5, -1, z, z + 2, -0.045);
      ribbon('humus', 1, 5, z, z + 2, -0.045);
      const cuts = [z, z + 2];
      for (const pit of pits) {
        const middle = pit.z - dist;
        for (const edge of [middle - 1.15, middle + 1.15]) {
          if (edge > z && edge < z + 2) cuts.push(edge);
        }
      }
      cuts.sort((a, b) => a - b);
      for (let k = 0; k < cuts.length - 1; k++) {
        if (!pitAt((cuts[k] + cuts[k + 1]) / 2)) ribbon('laterite', -1, 1, cuts[k], cuts[k + 1]);
      }
    }
    flush('humus');
    flush('laterite');

    for (let cell = 16; cell >= -3; cell--) {
      const zStart = cell * 3 - (dist % 3);
      const seed = (Math.floor(dist / 3) + cell) * 19;
      for (let j = 0; j < 7; j++) {
        const q = seed + j,
          z = zStart + rand(q + 41) * 2.9;
        if (pitAt(z)) continue;
        const x = center(z) + (rand(q + 6) < 0.5 ? -1 : 1) * (0.4 + rand(q + 3) * 3.15);
        const angle = rand(q + 15) * 6.28,
          w = 0.1 + rand(q + 7) * 0.12,
          len = 0.19 + rand(q + 5) * 0.16;
        const dx = (Math.cos(angle) * len) / 2,
          dz = (Math.sin(angle) * len) / 2;
        const wx = (-Math.sin(angle) * w) / 2,
          wz = (Math.cos(angle) * w) / 2;
        const key = ['dryA', 'dryB', 'dryC'][Math.floor(rand(q + 20) * 3)];
        face(
          key,
          [x - dx - wx, 0.012, z - dz - wz, 0, 0],
          [x - dx + wx, 0.012, z - dz + wz, 1, 0],
          [x + dx + wx, 0.018, z + dz + wz, 1, 1],
          [x + dx - wx, 0.018, z + dz - wz, 0, 1],
        );
      }
    }
    flush('dryA');
    flush('dryB');
    flush('dryC');
  }

  function drawDecor() {
    let sorted = objects.slice().sort((a, b) => b.z - a.z);
    for (let o of sorted) {
      let z = o.z - dist;
      if (z < (o.k === 'pit' ? -5 : ['coin', 'gold', 'power'].includes(o.k) ? -0.15 : -3.5) || z > 79)
        continue;
      let xx = center(z) + o.l * L;
      switch (o.k) {
        case 'coin':
        case 'gold':
          if (z > 55) break;
          shell3(xx, 0.83 + Math.sin(t * 4 + z) * 0.05, z, o.k === 'gold', t * 2.6 + o.z * 0.15);
          break;
        case 'power':
          relic3(xx, 0.65, z);
          break;
        case 'log':
          ground('shadow3d', xx, z - 0.55, 2.1, 1.1, 0.015);
          orientedLog(xx, z, 0.27, 1.85, 0.27, 0.1, o.z);
          break;
        case 'branch':
          branch3(center(z), z, o.z);
          break;
        case 'pit':
          pit3(o);
          break;
        case 'rock':
          ground('shadow3d', xx, z - 0.55, 1.7, 1.15, 0.015);
          rock3(xx, z, o.z);
          break;
        case 'basket':
          ground('shadow3d', xx, z - 0.43, 1.1, 0.95, 0.015);
          basket3(xx, z);
          break;
        default:
          guard3(xx, z, 1.55, 2.18, 1, o.z);
      }
    }
  }

  function drawShafts() {
    // Two translucent volumes behind the character, lit from the same side
    // as the directional shadow field and occluded by foreground geometry.
    gl.depthMask(false);
    for (const [x, z, opacity] of [
      [-1.1, 25, 0.095],
      [3.2, 46, 0.13],
    ]) {
      const a = [x + 3.7, 11, z],
        b = [x + 6.0, 11, z];
      const c = [x - 2.4, 0.2, z - 4],
        d = [x - 5.4, 0.2, z - 4];
      material('shadow3d', opacity, 0, 1);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([...a, 0, 0, ...b, 1, 0, ...c, 1, 1, ...a, 0, 0, ...c, 1, 1, ...d, 0, 1]),
        gl.DYNAMIC_DRAW,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.depthMask(true);
  }

  function draw(state, width, height) {
    ({ dist, t, objects } = state);
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(position);
    gl.enableVertexAttribArray(uv);
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(U.image, 0);
    gl.uniform1f(U.aspect, width / height);
    gl.uniform1f(U.camX, state.camTrack);
    gl.uniform1f(U.camLift, state.camLift);
    gl.uniform1f(U.travel, dist);

    const visible = visibleChunks();
    castShadows(visible);
    bind(scratch);
    gl.uniform1f(U.fixedGeometry, 0);
    drawRoad();
    gl.uniform1f(U.fixedGeometry, 1);
    for (const chunk of visible) {
      for (const mesh of chunk.meshes) {
        bind(mesh.buffer);
        material(mesh.name);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      }
    }
    gl.uniform1f(U.fixedGeometry, 0);
    bind(scratch);
    drawDecor();
    drawShafts();
    const air = state.jump ? Math.sin((Math.PI * state.jump) / JUMP_TIME) * JUMP_HEIGHT : 0;
    if (dist < 20 || state.stumble > 0) {
      const retreat = state.stumble > 0 ? 0 : Math.max(0, (dist - 10) / 10);
      guard3(state.px - 0.9 - 0.38 * retreat, -1.1 - 2.6 * retreat, 1.1, 1.54, 0, 0);
    }
    gl.depthMask(false);
    ground(
      'shadow3d',
      state.px + 0.13 + air * 0.3,
      -0.65 - air * 0.12,
      1.16 + air * 0.52,
      1.54 + air * 0.3,
      0.027,
      1 - air * 0.45,
    );
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  return { draw };
}
