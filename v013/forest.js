import {
  centerLine,
  roadWidth,
  LANE_SPACING as L,
  PIT_HALF,
  SHOULDER,
} from "./track.js";
// Textured WebGL forest. Static vegetation is uploaded once per segment;
// procedural road, collectibles, shadows and guardians share the Z buffer
// with the Three.js skinned character.
const vertexShader = `
attribute vec3 pos;
attribute vec2 uv;
varying vec2 tex;
varying float depth;
varying vec3 world;
uniform mat4 viewProjection;
uniform highp float originX, travel;
uniform float fixedGeometry;
void main() {
  vec3 p = pos;
  if (fixedGeometry > .5) {
    p.x += 1.65*sin(p.z*.036) + .63*sin(p.z*.079) - originX;
    p.z -= travel;
  }
  gl_Position = viewProjection * vec4(p.x,p.y,-p.z,1.);
  tex = uv;
  depth = gl_Position.w;
  world = p;
}`;

const fragmentShader = `
precision mediump float;
varying vec2 tex;
varying float depth;
varying vec3 world;
uniform sampler2D image;
uniform float groundLight, barkLight, foliageLight, redEarth, cliff, shell;
uniform highp float originX, travel;
uniform float opacity, fog, shaft;
void main() {
  if (shaft > .5) {
    float crossfade = 1. - smoothstep(0., .50, abs(tex.x-.50));
    float end = smoothstep(0., .30, tex.y) * (1. - smoothstep(.48, 1., tex.y));
    gl_FragColor = vec4(1., .76, .42, crossfade * end * opacity);
    return;
  }
  vec2 uv = redEarth > .5 ? vec2(tex.x * 3.35, tex.y) : tex;
  vec4 a = texture2D(image, uv);
  if (a.a < .125) discard;
  float x = world.x + originX;
  float z = world.z + travel;
  float mottle = sin(x * 1.18 + z * .66) * sin(z * .92 - x * .53);
  float dapple = smoothstep(-.58,.82,mottle);
  vec3 color = a.rgb;
  if (groundLight > .5) {
    float rut = .93 + .075 * sin(x * 1.58 + z * .09);
    float light = (.71 + .36*dapple) * rut;
    color *= light * mix(vec3(.99,.98,1.0),vec3(1.14,1.02,.91),redEarth);
    if (redEarth > .5) {
      float shoulder = smoothstep(.397,.50,abs(tex.x-.50) + .013*sin(z*1.4));
      color = mix(color, color*vec3(.43,.57,.60), shoulder);
    }
  }
  if (foliageLight > .5) color *= (.80 + .25*dapple + .13*clamp(world.y/9.,0.,1.));
  if (barkLight > .5) color *= (.70 + .37 * max(0.,cos(tex.x*4.6 + .84)));
  if (cliff > .5) {
    float rock = .94 + .15*sin(tex.y*12.2+sin(x*2.4)*.55);
    color = mix(vec3(.060,.035,.025),color*vec3(1.03,.77,.63)*rock,
      exp(min(0.,world.y)*.55));
  }
  if (shell > .5) {
    float shine = exp(-38.*(tex.x-.25)*(tex.x-.25)) * exp(-10.*(tex.y-.61)*(tex.y-.61));
    color = color*(.75+.24*sin(tex.x*6.283+.58)) + shine*vec3(.35,.23,.11);
  }
  float haze = fog * .78 * smoothstep(12.,96.,depth);
  vec3 fogColor = mix(vec3(.24,.27,.18),vec3(.52,.48,.29),clamp(world.y*.08+.32,0.,1.));
  gl_FragColor = vec4(mix(color,fogColor,haze),a.a*opacity);
}`;

const CHUNK = 20;
const rand = (n) => (((Math.sin(n * 127.1 + 17) * 43758.5453) % 1) + 1) % 1;
const layer = [
  "bark3",
  "leaf3",
  "crown0",
  "crown1",
  "crown2",
  "plantA",
  "plantB",
  "plantC",
  "carving3",
  "redCloth",
  "dryA",
  "dryB",
  "dryC",
];

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader));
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
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program));
  const position = gl.getAttribLocation(program, "pos");
  const uv = gl.getAttribLocation(program, "uv");
  const scratch = gl.createBuffer();
  const vao = gl.createVertexArray();
  const shells = new Map();
  let dist = 0,
    t = 0,
    originX = 0,
    objects = [],
    batches = {};
  for (const name of [
    "viewProjection",
    "originX",
    "cliff",
    "shell",
    "image",
    "opacity",
    "fog",
    "groundLight",
    "redEarth",
    "barkLight",
    "foliageLight",
    "travel",
    "fixedGeometry",
    "shaft",
  ]) {
    U[name] = gl.getUniformLocation(program, name);
  }

  function bind(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 20, 12);
  }

  for (const [name, image] of images) {
    if (name === "menu" || name === "forest") {
      const target = document.getElementById(name === "menu" ? "menu" : "back");
      target.style.backgroundImage = "url(" + image.src + ")";
    } else {
      textures[name] = uploadTexture(
        image,
        [
          "laterite",
          "humus",
          "bark3",
          "pitwall",
          "rockStone",
          "logBark",
        ].includes(name),
      );
    }
  }
  Object.assign(document.getElementById("back").style, {
    backgroundSize: "auto 54%",
    backgroundPosition: "center top",
    backgroundRepeat: "no-repeat",
    backgroundColor: "#383e24",
    filter: "brightness(.86) saturate(.91)",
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
    gl.uniform1f(U.cliff, key === "pitwall" || key === "pit" ? 1 : 0);
    gl.uniform1f(U.shell, key.startsWith("shell") ? 1 : 0);
    gl.uniform1f(U.groundLight, key === "laterite" || key === "humus" ? 1 : 0);
    gl.uniform1f(U.redEarth, key === "laterite" ? 1 : 0);
    gl.uniform1f(
      U.barkLight,
      ["bark3", "logBark", "basketWeave", "basketLid", "rockStone"].includes(
        key,
      )
        ? 1
        : 0,
    );
    gl.uniform1f(
      U.foliageLight,
      key.startsWith("crown") || key.startsWith("plant") || key === "leaf3"
        ? 1
        : 0,
    );
  }
  function flush(key, opacity = 1, fog = 1) {
    if (!batches[key]?.length) return;
    material(key, opacity, fog);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array(batches[key]),
      gl.DYNAMIC_DRAW,
    );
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
  function sprite(key, x, y, z, width, height, angle = 0) {
    const dx = (Math.cos(angle) * width) / 2,
      dz = (Math.sin(angle) * width) / 2;
    queueQuad(
      key,
      [x - dx, y, z - dz],
      [x + dx, y, z + dz],
      [x + dx, y + height, z + dz],
      [x - dx, y + height, z - dz],
    );
  }
  function uploadTexture(image, repeat = false) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_S,
      repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE,
    );
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_T,
      repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE,
    );
    if (repeat) gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  const center = (z) => centerLine(dist + z) - originX;
  const halfWidth = (z) => roadWidth(dist + z);
  const pitEdge = (o, side, x) =>
    o.z -
    dist +
    side * PIT_HALF +
    0.12 * Math.sin(x * 7.3 + o.z * 0.37) +
    0.064 * Math.sin(x * 19.1 + side * 1.7);
  function roadPoint(fraction, z, key, pit, side) {
    const edge = pit ? pitEdge(pit, side, fraction) : z;
    const x = fraction * halfWidth(edge);
    const dirt = key === "laterite";
    return [
      center(edge) + x,
      dirt ? 0 : -0.055,
      edge,
      dirt ? (fraction + 1) * 0.5 : x * 0.3,
      (dist + edge) * (dirt ? 0.48 : 0.3),
    ];
  }
  function ribbon(key, x0, x1, z0, z1, front = null, back = null) {
    face(
      key,
      roadPoint(x0, z0, key, front, 1),
      roadPoint(x1, z0, key, front, 1),
      roadPoint(x1, z1, key, back, -1),
      roadPoint(x0, z1, key, back, -1),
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
        k === "logBark" ? j / n : (j / n) * 1.4 + seed * 0.17,
        k === "logBark" ? t : o[1] * 0.32 + n * 0.008,
      ];
    }
    for (let i = 0; i < n; i++)
      face(k, p(0, i), p(0, i + 1), p(1, i + 1), p(1, i));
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
    pushTri("leaf3", p, l, ridge);
    pushTri("leaf3", p, ridge, r);
    pushTri("leaf3", l, q, ridge);
    pushTri("leaf3", ridge, q, r);
  }
  function plant(x, z, n, scale) {
    for (let j = 0; j < 10; j++) {
      let a = (j * Math.PI) / 5 + rand(n) * 5,
        len = scale * (0.62 + rand(n + j) * 0.82);
      leaf(
        x,
        0.08,
        z,
        a,
        len,
        len * (0.32 + rand(n + j * 4) * 0.48),
        0.35 + rand(n + j * 4) * 0.98,
      );
    }
  }
  function canopy(x, y, z, size, seed) {
    let k = "crown" + Math.floor(rand(seed + 7) * 3);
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
      tube(
        "bark3",
        pts[i],
        pts[i + 1],
        r * [1.7, 1, 0.67][i],
        r * [1, 0.67, 0.19][i],
        n,
        14,
      );
    for (let j = 0; j < 5; j++) {
      let a = j * 1.256 + rand(n) * 3,
        inner =
          Math.sign(x) *
          Math.max(
            SHOULDER + 0.1,
            Math.abs(x + Math.cos(a) * r * 3.7) *
              Math.sign((x + Math.cos(a) * r * 3.7) * x),
          ),
        root = [inner, 0.02, z + Math.sin(a) * r * 3.7];
      tube("bark3", [x, 0.52, z], root, r * 0.56, r * 0.045, n + j, 9);
    }
    for (let j = 0; j < 5; j++) {
      let a = j * 1.256 + rand(n + 6),
        len = 1.3 + rand(n + j * 8) * 1.6,
        ex = x + Math.cos(a) * len,
        ez = z + Math.sin(a) * len,
        ey = h * (0.69 + rand(n + j) * 0.25);
      tube("bark3", pts[2], [ex, ey, ez], r * 0.37, 0.035, n + j, 9);
      canopy(ex, ey, ez, 2.55 + rand(n + j * 9) * 1.8, n * 11 + j);
    }
    canopy(pts[3][0], h, z, 4.5, n + 44);
  }
  function guard3(x, z, w, h, variant, seed) {
    let primary = variant ? "fiberPurple" : "fiberRed",
      keys = ["fiberGold", primary, "fiberDark"];
    // Textured, closed 3D raffia skirt with a wider irregular hem; thin free fibres move around it.
    lathe(
      "raffia" + variant,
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
    flush("raffia" + variant);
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
          fall = Math.max(
            0.008,
            h * (0.35 - tier * 0.108) + (rand(q + 13) - 0.5) * h * 0.17,
          ),
          ww = w * (0.0035 + rand(q + 15) * 0.006),
          bend = w * 0.035 * Math.sin(t * 7 + j * 0.43 + tier),
          k =
            rand(q + 9) < 0.39 + tier * 0.14
              ? "fiberGold"
              : rand(q + 17) < 0.87
                ? primary
                : "fiberDark";
        let topP = [x + cy * rt, top, z + sy * rt],
          mid = [
            x + Math.cos(a + twist) * (rt + rb) * 0.55,
            (top + fall) * 0.5,
            z + Math.sin(a + twist) * (rt + rb) * 0.55,
          ],
          bottom = [
            x + Math.cos(a + twist) * (rb + bend),
            fall,
            z + Math.sin(a + twist) * (rb + bend),
          ];
        let wx = -sy * ww,
          wz = cy * ww;
        let v = (p, sg, u, v) => [p[0] + wx * sg, p[1], p[2] + wz * sg, u, v];
        face(
          k,
          v(topP, -0.5, 0, 0),
          v(topP, 0.5, 1, 0),
          v(mid, 0.55, 1, 0.55),
          v(mid, -0.55, 0, 0.55),
        );
        pushTri(
          k,
          v(mid, -0.55, 0, 0.55),
          v(mid, 0.55, 1, 0.55),
          v(bottom, 0, 0.5, 1),
        );
      }
    }
    for (let k of keys) flush(k);
    lathe(
      "cap" + variant,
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
    flush("cap" + variant);
    for (let j = 0; j < (z > 26 ? 18 : 42); j++) {
      let a = j * 2.39996,
        r = w * (0.05 + rand(j + 15) * 0.12);
      tube(
        "fiberGold",
        [x, h * 0.94, z],
        [
          x + Math.cos(a) * r,
          h * (1.04 + rand(j + 8) * 0.13),
          z + Math.sin(a) * r,
        ],
        w * 0.009,
        0.001,
        j,
        4,
      );
    }
    flush("fiberGold");
  }

  function orientedLog(x, z, y, len, r, angle, seed) {
    let dx = Math.cos(angle),
      dz = Math.sin(angle),
      a = [x - (dx * len) / 2, y, z - (dz * len) / 2],
      b = [x + (dx * len) / 2, y + 0.07, z + (dz * len) / 2];
    const middle = [x + 0.09, y + 0.025, z - 0.09];
    tube("logBark", a, middle, r * 0.96, r * 1.1, seed, 15);
    tube("logBark", middle, b, r * 1.1, r * 0.88, seed + 0.3, 15);
    tube(
      "bark3",
      [x - 0.37, y + 0.14, z],
      [x - 0.49, y + 0.36, z - 0.18],
      0.093,
      0.046,
      seed + 5,
      8,
    );
    tube(
      "bark3",
      [x + 0.51, y + 0.08, z + 0.1],
      [x + 0.68, y + 0.26, z + 0.21],
      0.078,
      0.037,
      seed + 11,
      8,
    );
    flush("bark3");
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
        pushTri("endGrain", [...p, 0.5, 0.5], v(q), v(q + Math.PI / 9));
      }
    }
    flush("logBark");
    flush("endGrain");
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
      for (let j = 0; j < n; j++)
        face(k, v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i + 1, j));
  }
  function basket3(x, z) {
    lathe(
      "basketWeave",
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
      "basketLid",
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
    flush("basketWeave");
    flush("basketLid");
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
        y =
          levels[i][0] +
          (i > 0 && i < 4 ? (rand(seed + i * 8 + (j % n)) - 0.5) * 0.16 : 0);
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r * 0.69, j / n, i / 4];
    };
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < n; j++) {
        let a = v(i, j),
          b = v(i, j + 1),
          c = v(i + 1, j + 1),
          d = v(i + 1, j);
        face("rockStone", a, b, c, d);
      }
    flush("rockStone");
  }
  function shellGeometry(near) {
    if (shells.has(near)) return shells.get(near);
    const n = near ? 15 : 8,
      m = near ? 7 : 5;
    const body = [],
      slit = [];
    const quad = (target, a, b, c, d) =>
      target.push(...a, ...b, ...c, ...a, ...c, ...d);
    const point = (i, j) => {
      const th = (i / m) * Math.PI,
        radial = Math.sin(th),
        az = (j / n) * 2 * Math.PI;
      const shape = radial * (0.92 + 0.08 * Math.cos(th));
      const y = 0.141 * shape * Math.sin(az);
      return [
        0.145 * shape * Math.cos(az),
        y,
        0.298 * Math.cos(th),
        j / n,
        0.5 + y / 0.35,
      ];
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i < m; i++)
        quad(
          body,
          point(i, j),
          point(i + 1, j),
          point(i + 1, j + 1),
          point(i, j + 1),
        );
    for (let i = 0; i < 9; i++) {
      const a = -0.211 + i * 0.045,
        b = a + 0.045;
      const w = 0.012 + 0.004 * Math.sin(i * 2.0);
      const lip = (z) => 0.145 * Math.sqrt(1 - (z / 0.3) ** 2) + 0.002;
      quad(
        slit,
        [-w, lip(a), a, 0, 0],
        [w, lip(a), a, 1, 0],
        [w, lip(b), b, 1, 1],
        [-w, lip(b), b, 0, 1],
      );
    }
    const geometry = [body, slit];
    shells.set(near, geometry);
    return geometry;
  }

  function shell3(x, y, z, rare, spin) {
    const c = Math.cos(spin),
      s = Math.sin(spin),
      incline = 0.43;
    const geometry = shellGeometry(z < 24);
    for (const [index, key] of [
      rare ? "shellGold" : "shellIvory",
      "slotDark",
    ].entries()) {
      const data = geometry[index],
        target = (batches[key] ??= []);
      for (let i = 0; i < data.length; i += 5) {
        const px = data[i],
          h = data[i + 1],
          pz = data[i + 2];
        const rz = pz * 0.9 - h * incline;
        target.push(
          x + px * c - rz * s,
          y + h * 0.9 + pz * incline,
          z + px * s + rz * c,
          data[i + 3],
          data[i + 4],
        );
      }
    }
  }
  function relic3(x, y, z) {
    let w = 0.46,
      h = 0.7,
      th = 0.1;
    face(
      "power",
      [x - w / 2, y, z - th, 0, 1],
      [x + w / 2, y, z - th, 1, 1],
      [x + w / 2, y + h, z - th, 1, 0],
      [x - w / 2, y + h, z - th, 0, 0],
    );
    face(
      "power",
      [x + w / 2, y, z + th, 0, 1],
      [x - w / 2, y, z + th, 1, 1],
      [x - w / 2, y + h, z + th, 1, 0],
      [x + w / 2, y + h, z + th, 0, 0],
    );
    for (let a of [-1, 1])
      face(
        "royalBack",
        [x + (a * w) / 2, y, z - th, 0, 1],
        [x + (a * w) / 2, y, z + th, 1, 1],
        [x + (a * w) / 2, y + h, z + th, 1, 0],
        [x + (a * w) / 2, y + h, z - th, 0, 0],
      );
    flush("power");
    flush("royalBack");
  }
  function branch3(x, z, seed) {
    for (let side of [-1, 1]) {
      let x0 = x + side * 3.35;
      tube(
        "bark3",
        [x0, 0, z],
        [x0 - side * 0.27, 1.17, z + 0.16],
        0.25,
        0.21,
        seed + side,
        13,
      );
      tube(
        "bark3",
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
    for (let j = 0; j < 3; j++)
      tube("logBark", p[j], p[j + 1], 0.19, 0.18, seed + j, 14);
    for (let k = 0; k < 3; k++) {
      let xx = x - 1.9 + k * 1.9,
        yy = 1.52,
        zz = z - 0.18;
      face(
        "fiberRed",
        [xx - 0.08, yy + 0.12, zz, 0, 0],
        [xx + 0.08, yy + 0.12, zz, 1, 0],
        [xx + 0.1, yy - 0.34, zz + 0.03, 1, 1],
        [xx - 0.065, yy - 0.32, zz, 0, 1],
      );
    }
    flush("bark3");
    flush("logBark");
    flush("fiberRed");
  }

  function pitAt(z, margin = 0) {
    return objects.find(
      (o) => o.k === "pit" && Math.abs(o.z - dist - z) < PIT_HALF + margin,
    );
  }

  function pit3(o) {
    const base = o.z - dist;
    const height = [0, -0.26, -0.68, -1.2, -2.03, -2.96, -4.12];
    const N = 19;
    function point(i, j, side) {
      const x = (j / N) * 2 - 1,
        depth = -height[i];
      const lip = pitEdge(o, side, x);
      const relief = i
        ? side * depth * 0.17 +
          Math.sin(x * 27.0 + i * 0.9 + o.z) * Math.min(depth * 0.32, 0.25) +
          0.14 * Math.sin(x * 10.3 + o.z * 0.8)
        : 0;
      const z = lip + relief;
      return [
        center(z) + x * (halfWidth(z) + depth * 0.12),
        height[i],
        z,
        x * 1.62 + i * 0.07,
        depth * 0.77,
      ];
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < N; j++)
        for (let i = 0; i < height.length - 1; i++)
          face(
            "pitwall",
            point(i, j, side),
            point(i, j + 1, side),
            point(i + 1, j + 1, side),
            point(i + 1, j, side),
          );
    }
    for (const edge of [0, N]) {
      for (let i = 0; i < height.length - 1; i++)
        face(
          "pitwall",
          point(i, edge, -1),
          point(i, edge, 1),
          point(i + 1, edge, 1),
          point(i + 1, edge, -1),
        );
    }
    flush("pitwall");
    ground(
      "pit",
      center(base),
      base - 2.22,
      2 * (halfWidth(base) + 0.62),
      4.44,
      -4.105,
    );
    for (let i = 0; i < 5; i++) {
      const x = center(base) + (-0.88 + i * 0.44) * halfWidth(base),
        bank = pitEdge(o, -1, i / 2 - 0.99);
      const n = rand(o.z + i * 13);
      tube(
        "bark3",
        [x, -0.21, bank - 0.1],
        [x + (0.22 - n) * 0.81, -0.57 - n * 0.49, bank + 0.23],
        0.043 + n * 0.036,
        0.018,
        o.z + i,
        6,
      );
    }
    flush("bark3");
  }

  function makeChunk(id) {
    batches = {};
    const roots = [];
    const clearing = rand(id * 21 + 490) > 0.73;
    const count = clearing ? 3 : 4;
    for (const sign of [-1, 1])
      for (let cell = 0; cell < count; cell++) {
        const q = id * 239 + cell * 17 + (sign > 0 ? 47 : 0);
        const z = id * CHUNK + ((cell + 0.2 + rand(q) * 0.6) * CHUNK) / count;
        const size = 0.78 + rand(q + 8) * 0.57;
        const x = sign * (5.05 + rand(q + 19) * 2.84);
        const radius = (0.29 + rand(q + 7) * 0.4) * size;
        roots.push({ x, z, radius });
        tree3(x, z, q, size);
        if (rand(q + 27) > 0.5)
          tree3(
            sign * (8.9 + rand(q + 4) * 3.2),
            z + 2.1,
            q + 31,
            0.85 + rand(q) * 0.58,
          );
        const tufts = clearing ? 1 : 2;
        for (let i = 0; i < tufts; i++) {
          const n = q + 70 + i * 13;
          const size = 0.64 + rand(n + 3) * 0.85;
          const distance = SHOULDER + 0.18 + 1.53 * size;
          plant(
            sign * (distance + rand(n + 8) * 0.78),
            z + i * 1.9 - 0.63,
            n,
            size,
          );
          const width = 1.52 + rand(n + 11) * 1.83;
          const frond = ["plantA", "plantB", "plantC"][
            Math.floor(rand(n + 15) * 3)
          ];
          sprite(
            frond,
            sign * (SHOULDER + 0.18 + width * 0.52 + rand(n + 12) * 1.24),
            0.02,
            z + 1.25 * i,
            width,
            1.21 + rand(n + 27) * 1.54,
            (rand(n + 41) - 0.5) * 1.34,
          );
        }
        if (rand(q + 1) > 0.87)
          sprite(
            rand(q + 5) > 0.5 ? "carving3" : "redCloth",
            x,
            1.3,
            z - 0.53,
            0.94,
            1.51,
          );
      }
    const meshes = [];
    for (const name of layer) {
      const vertices = batches[name];
      if (!vertices?.length) continue;
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(vertices),
        gl.STATIC_DRAW,
      );
      meshes.push({ name, buffer, count: vertices.length / 5 });
    }
    batches = {};
    return { roots, meshes };
  }

  function visibleChunks() {
    const start = Math.floor((dist - 8) / CHUNK);
    const end = Math.floor((dist + 78) / CHUNK);
    for (const [id, chunk] of chunks) {
      if (id >= start && id <= end) continue;
      for (const mesh of chunk.meshes) gl.deleteBuffer(mesh.buffer);
      chunks.delete(id);
    }
    const ordered = [];
    for (let id = start; id <= end; id++) {
      if (!chunks.has(id)) chunks.set(id, makeChunk(id));
      ordered.push(chunks.get(id));
    }
    return ordered;
  }

  function castShadows(visible) {
    for (const chunk of visible)
      for (const root of chunk.roots) {
        const z = root.z - dist;
        if (z < -7 || z > 34 || pitAt(z, 2.7)) continue;
        const x = root.x + center(z);
        const direction = root.x < 0 ? 1 : -0.35;
        const length = 2.7 + root.radius * 4.4,
          width = 0.47 + root.radius * 0.78;
        const a = [x - width * 0.45, 0.013, z - width],
          b = [x + width, 0.013, z + 0.15];
        const c = [x + direction * length + width, 0.013, z - 2.9 + width];
        const d = [
          x + direction * length - width,
          0.013,
          z - 2.9 - width * 0.7,
        ];
        queueQuad("shadow3d", a, b, c, d);
      }
    flush("shadow3d", 0.48, 0);
  }

  function drawRoad() {
    const pits = objects.filter((o) => o.k === "pit");
    for (let cell = 45; cell >= -5; cell--) {
      const z = cell * 2 - (dist % 2);
      ribbon("humus", -4, -1, z, z + 2);
      ribbon("humus", 1, 4, z, z + 2);
      const cuts = [
        [z, null],
        [z + 2, null],
      ];
      for (const pit of pits) {
        const base = pit.z - dist;
        for (const sign of [-1, 1]) {
          const lip = base + sign * PIT_HALF;
          if (lip > z && lip < z + 2) cuts.push([lip, pit]);
        }
      }
      cuts.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < cuts.length - 1; i++) {
        const [a, front] = cuts[i],
          [b, back] = cuts[i + 1];
        if (pitAt((a + b) / 2)) continue;
        const columns = front || back ? 19 : 1;
        for (let k = 0; k < columns; k++)
          ribbon(
            "laterite",
            -1 + (2 * k) / columns,
            -1 + (2 * (k + 1)) / columns,
            a,
            b,
            front,
            back,
          );
      }
    }
    flush("humus");
    flush("laterite");

    for (let cell = 16; cell >= -3; cell--) {
      const zStart = cell * 3 - (dist % 3);
      const seed = (Math.floor(dist / 3) + cell) * 19;
      for (let j = 0; j < 7; j++) {
        const q = seed + j,
          z = zStart + rand(q + 41) * 2.9;
        if (pitAt(z, 0.26)) continue;
        const x =
          center(z) + (rand(q + 6) < 0.5 ? -1 : 1) * (0.4 + rand(q + 3) * 3.15);
        const angle = rand(q + 15) * 6.28,
          w = 0.1 + rand(q + 7) * 0.12,
          len = 0.19 + rand(q + 5) * 0.16;
        const dx = (Math.cos(angle) * len) / 2,
          dz = (Math.sin(angle) * len) / 2;
        const wx = (-Math.sin(angle) * w) / 2,
          wz = (Math.cos(angle) * w) / 2;
        const key = ["dryA", "dryB", "dryC"][Math.floor(rand(q + 20) * 3)];
        face(
          key,
          [x - dx - wx, 0.012, z - dz - wz, 0, 0],
          [x - dx + wx, 0.012, z - dz + wz, 1, 0],
          [x + dx + wx, 0.018, z + dz + wz, 1, 1],
          [x + dx - wx, 0.018, z + dz - wz, 0, 1],
        );
      }
    }
    flush("dryA");
    flush("dryB");
    flush("dryC");
  }

  function drawDecor() {
    let sorted = objects.slice().sort((a, b) => b.z - a.z);
    for (let o of sorted) {
      let z = o.z - dist;
      if (
        z <
          (o.k === "pit"
            ? -5
            : ["coin", "gold", "power"].includes(o.k)
              ? -0.15
              : -3.5) ||
        z > 79
      )
        continue;
      let xx = center(z) + o.l * L;
      switch (o.k) {
        case "coin":
        case "gold":
          if (z > 45 || o.done) break;
          shell3(
            xx,
            0.83 + Math.sin(t * 4 + z) * 0.05,
            z,
            o.k === "gold",
            t * 2.6 + o.z * 0.15,
          );
          break;
        case "power":
        case "royal":
          relic3(xx, 0.65, z);
          break;
        case "log":
          ground("shadow3d", xx, z - 0.55, 2.1, 1.1, 0.015);
          orientedLog(xx, z, 0.245, 1.88, 0.254, 0.25 + 0.19 * rand(o.z), o.z);
          break;
        case "branch":
          branch3(center(z), z, o.z);
          break;
        case "pit":
          pit3(o);
          break;
        case "rock":
          ground("shadow3d", xx, z - 0.55, 1.7, 1.15, 0.015);
          rock3(xx, z, o.z);
          break;
        case "basket":
          ground("shadow3d", xx, z - 0.43, 1.1, 0.95, 0.015);
          basket3(xx, z);
          break;
        default:
          guard3(xx, z, 1.55, 2.18, 1, o.z);
      }
    }
    for (const key of ["shellIvory", "shellGold", "slotDark"]) flush(key);
  }

  function drawShafts() {
    // Two translucent volumes behind the character, lit from the same side
    // as the directional shadow field and occluded by foreground geometry.
    gl.depthMask(false);
    for (const [x, z, opacity] of [
      [-1.3, Math.floor(dist / 29) * 29 + 19 - dist, 0.093],
      [1.7, Math.floor(dist / 37) * 37 + 37 - dist, 0.1],
    ]) {
      const a = [x + 3.7, 11, z],
        b = [x + 6.0, 11, z];
      const c = [x - 2.4, 0.2, z - 4],
        d = [x - 5.4, 0.2, z - 4];
      material("shadow3d", opacity, 0, 1);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([
          ...a,
          0,
          0,
          ...b,
          1,
          0,
          ...c,
          1,
          1,
          ...a,
          0,
          0,
          ...c,
          1,
          1,
          ...d,
          0,
          1,
        ]),
        gl.DYNAMIC_DRAW,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.depthMask(true);
  }

  function draw(state, width, height, viewProjection) {
    ({ dist, t, objects, originX } = state);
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
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(U.image, 0);
    gl.uniformMatrix4fv(U.viewProjection, false, viewProjection);
    gl.uniform1f(U.travel, dist);
    gl.uniform1f(U.originX, originX);
    const visible = visibleChunks();
    bind(scratch);
    gl.uniform1f(U.fixedGeometry, 0);
    drawRoad();
    gl.uniform1f(U.fixedGeometry, 1);
    for (const chunk of visible)
      for (const mesh of chunk.meshes) {
        bind(mesh.buffer);
        material(mesh.name);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      }
    gl.uniform1f(U.fixedGeometry, 0);
    bind(scratch);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.depthMask(false);
    castShadows(visible);
    if (!pitAt(0, 0.45))
      ground(
        "shadow3d",
        state.px + 0.11,
        -0.61,
        1.04 + state.air * 0.48,
        1.35 + state.air * 0.31,
        0.021,
        0.86 - state.air * 0.43,
      );
    if (state.guardGap < 6.6 && !pitAt(-state.guardGap, 0.44))
      ground(
        "shadow3d",
        state.guardX,
        -state.guardGap - 0.63,
        1.7,
        1.55,
        0.018,
        0.86,
      );
    gl.depthMask(true);
    drawDecor();
    drawShafts();
    gl.bindVertexArray(null);
  }
  return { draw };
}
