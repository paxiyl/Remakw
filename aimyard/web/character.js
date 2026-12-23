// The opponent's body: an original armored runner, built and animated in code.
//
// Look: the undersuit is one smooth skin (joints bend, nothing pokes through) and the
// armor is made of plates that follow the body surface. Everything is one skeleton and
// one draw call per material (armor, suit, lights, flames), about 7k triangles.
//
// Motion: legs and arms are solved with inverse kinematics. While a foot is on the
// ground it stays where it is in the world, in any direction of movement; both hands
// hold the gun, which really points where the bot aims. Springs add weight: landings,
// stops, recoil and hits overshoot a little and settle.
//
// Bones keep the names other modules use (hips, spine, chest, neck, armL/R, elbowL/R,
// legL/R, kneeL/R, ankleL/R, jetL/R). Forward is -Z, the model root stands on the floor.
import * as THREE from './three.module.js';

const PI = Math.PI, TAU = PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (x) => 1 - (1 - x) * (1 - x);
const smooth = (x) => x * x * (3 - 2 * x);
const wrap = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };

// lengths: thigh, shin, upper arm, forearm
const L1 = 0.43, L2 = 0.42, A1 = 0.29, A2 = 0.27;
const HIP_Y = 0.94, FOOT_Y = 0.05;

// ------------------------------------------------------------------ geometry helpers
// A ring is [y, rx, rz, cx, cz, power, boneA, boneB, blend]: a rounded cross-section
// (superellipse: power 2 = ellipse, higher = boxier). Angle 0 looks forward (-Z), +90° is +X.
function ringPoint(r, ang, h, out) {
  const s = Math.sin(ang), c = Math.cos(ang), e = 2 / (r[5] || 2);
  out[0] = (r[3] || 0) + Math.sign(s) * Math.pow(Math.abs(s), e) * (r[1] + h);
  out[1] = r[0];
  out[2] = (r[4] || 0) - Math.sign(c) * Math.pow(Math.abs(c), e) * (r[2] + h);
  return out;
}
function ringAt(rings, y) { // interpolated ring at height y (rings go upward)
  let i = 0; while (i < rings.length - 2 && rings[i + 1][0] < y) i++;
  const a = rings[i], b = rings[i + 1], t = clamp01((y - a[0]) / (b[0] - a[0]));
  const o = [y]; for (let k = 1; k < 5; k++) o[k] = mix(a[k] || 0, b[k] || 0, t);
  o[5] = mix(a[5] || 2, b[5] || 2, t); return o;
}
class Part { // growing mesh: positions, shade (vertex color), bones
  constructor() { this.p = []; this.n = []; this.c = []; this.si = []; this.sw = []; }
  add(geo, bones, shade) { // geo: BufferGeometry in model space. bones(i) -> [a, b, t]; shade(i) -> 0..1.3
    const g = geo.index ? geo.toNonIndexed() : geo, idx = geo.index ? geo.index.array : null;
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length / 3; i++) {
      const k = idx ? idx[i] : i, b = bones(k), s = shade ? shade(k) : 1;
      this.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); this.n.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); this.c.push(s, s, s);
      this.si.push(b[0], b[1], 0, 0); this.sw.push(1 - b[2], b[2], 0, 0);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.computeBoundingSphere(); return g;
  }
}
const _m = new THREE.Matrix4(), _q0 = new THREE.Quaternion(), _e0 = new THREE.Euler(), _s0 = new THREE.Vector3(), _p0 = new THREE.Vector3();
const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(_p0.set(x, y, z), _q0.setFromEuler(_e0.set(rx, ry, rz)), _s0.set(sx, sy, sz));

// closed tube through the rings, with rounded ends
function tube(part, rings, seg, bone, mtx, shade) {
  const pos = [], idx = [], bn = [], sh = [], o = [0, 0, 0], n = rings.length;
  rings.forEach((r, j) => { for (let i = 0; i < seg; i++) { ringPoint(r, i / seg * TAU, 0, o); pos.push(o[0], o[1], o[2]); bn.push(r[6] === undefined ? [bone, bone, 0] : [r[6], r[7], r[8]]); sh.push(shade ? shade(j / (n - 1), i / seg * TAU) : 1); } });
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
  for (const [j, up] of [[0, false], [n - 1, true]]) {
    const r = rings[j], k = pos.length / 3; pos.push(r[3] || 0, r[0], r[4] || 0); bn.push(bn[j * seg]); sh.push(sh[j * seg]);
    for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; if (up) idx.push(b, a, k); else idx.push(a, b, k); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (mtx) g.applyMatrix4(mtx);
  part.add(g, (i) => bn[i], (i) => sh[i]);
}
// armor plate: a patch of a body surface, lifted by h, with crisp sides.
// range(v) -> [angle0, angle1] for v = 0 (bottom) .. 1 (top); yAt(u, v) may bend the rows
function plate(part, rings, y0, y1, range, h, bone, { nu = 6, nv = 3, bend = 0, shade = 1, mtx = null, crown = 0 } = {}) {
  const o = [0, 0, 0], top = [], low = [], idx = [], sh = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const v = j / nv, u = i / nu, [a0, a1] = range(v), y = mix(y0, y1, v) + bend * (1 - (2 * u - 1) ** 2) * (1 - 2 * v), r = ringAt(rings, y), ang = mix(a0, a1, u);
    const edge = i === 0 || i === nu || j === 0 || j === nv;
    ringPoint(r, ang, h + crown * (1 - (2 * u - 1) ** 2), o); top.push(...o); ringPoint(r, ang, -0.006, o); low.push(...o);
    sh.push((edge ? 1.1 : 0.97) * shade);
  }
  const W = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (mtx) g.applyMatrix4(mtx);
  const b = [bone, bone, 0]; part.add(g, () => b, (i) => sh[i]);
  // sides, seen from outside: walk the border counter-clockwise
  const rim = []; for (let i = 0; i < nu; i++) rim.push(i); for (let j = 0; j < nv; j++) rim.push(j * W + nu); for (let i = nu; i > 0; i--) rim.push(nv * W + i); for (let j = nv; j > 0; j--) rim.push(j * W);
  const sp = []; const v3 = (arr, k) => sp.push(arr[k * 3], arr[k * 3 + 1], arr[k * 3 + 2]);
  rim.forEach((k, i) => { const k2 = rim[(i + 1) % rim.length]; v3(low, k); v3(top, k); v3(low, k2); v3(low, k2); v3(top, k); v3(top, k2); });
  const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); s.computeVertexNormals();
  if (mtx) s.applyMatrix4(mtx);
  part.add(s, () => b, () => 0.62 * shade);
}
// box with rounded edges, centered, long axis = Y before mtx
function rbox(part, w, h, d, bone, mtx, { shade = 1, taper = 1, seg = 12, pow = 5 } = {}) {
  const b = Math.min(w, h, d) * 0.16, H = h / 2, ring = (y, k, i) => [y, w / 2 * k - i, d / 2 * k - i, 0, 0, pow];
  tube(part, [ring(-H, 1, b), ring(-H + b, 1, 0), ring(H - b, taper, 0), ring(H, taper, b)], seg, bone, mtx, () => shade);
}
const prim = (part, geo, mtx, bone, shade = 1) => { geo.applyMatrix4(mtx); const b = [bone, bone, 0]; part.add(geo, () => b, () => shade); geo.dispose(); };

// ------------------------------------------------------------------ the figure
let shared = null; // geometry is the same for every figure: built once
function buildGeometry(I) { // I: bone name -> index
  const armor = new Part(), suit = new Part(), accent = new Part(), flame = new Part();
  const cyl = (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s);
  const D = 0.4; // secondary plates: same paint, darker
  const rib = (v) => 0.86 + 0.14 * Math.abs(Math.sin(v * 40)); // woven suit

  // ---- torso and neck: one skin over hips, spine, chest, neck
  const H = I.hips, S = I.spine, C = I.chest, N = I.neck;
  const torso = [
    [0.80, 0.055, 0.06, 0, 0.005, 2, H, H, 0], [0.84, 0.115, 0.095, 0, 0.005, 2.3, H, H, 0], [0.90, 0.158, 0.118, 0, 0.008, 2.4, H, H, 0], [0.97, 0.160, 0.115, 0, 0.004, 2.4, H, S, 0.15],
    [1.04, 0.142, 0.104, 0, 0, 2.3, H, S, 0.6], [1.11, 0.137, 0.101, 0, -0.002, 2.3, S, C, 0.1], [1.19, 0.150, 0.107, 0, -0.002, 2.4, S, C, 0.5], [1.28, 0.176, 0.120, 0, 0, 2.5, C, C, 0],
    [1.37, 0.197, 0.126, 0, 0.004, 2.5, C, C, 0], [1.44, 0.190, 0.112, 0, 0.012, 2.4, C, C, 0], [1.49, 0.135, 0.088, 0, 0.016, 2.2, C, C, 0], [1.53, 0.078, 0.076, 0, 0.012, 2, C, N, 0.4], [1.60, 0.062, 0.066, 0, 0.004, 2, N, N, 0], [1.65, 0.06, 0.064, 0, 0, 2, N, N, 0],
  ];
  tube(suit, torso, 20, C, null, rib);
  for (const s of [-1, 1]) {
    const R = (a, b) => (s > 0 ? [a, b] : [-b, -a]); // mirrored angle range, always increasing
    // chest: two plates with a slanted inner line, lower ribs, collar
    plate(armor, torso, 1.27, 1.455, (v) => R(0.05 + 0.03 * v, 1.12 + 0.3 * v - 0.55 * v * v), 0.026, C, { nu: 7, nv: 5, crown: 0.01 });
    plate(accent, torso, 1.262, 1.268, () => R(0.1, 0.95), 0.03, C, { nu: 5, nv: 1 });
    plate(armor, torso, 1.17, 1.25, (v) => R(0.5 - 0.1 * v, 1.25), 0.014, S, { nu: 4, nv: 2, shade: D });
    plate(armor, torso, 1.455, 1.515, (v) => R(0.35 + 0.2 * v, 2.5), 0.022, C, { nu: 9, nv: 2, shade: 0.92 });
    // back: shoulder blades
    plate(armor, torso, 1.24, 1.44, (v) => R(2.0 - 0.2 * v, 3.0), 0.02, C, { nu: 5, nv: 3, shade: D });
    // belt halves and hip guards that hang over the thighs
    plate(armor, torso, 0.965, 1.02, () => R(0.16, 2.95), 0.018, H, { nu: 12, nv: 1, shade: D });
    const F = s < 0 ? I.flapL : I.flapR;
    plate(armor, torso, 0.80, 0.955, (v) => R(0.95 - 0.1 * v, 2.05 + 0.1 * v), 0.034, F, { nu: 6, nv: 3 });
    plate(accent, torso, 0.835, 0.93, () => R(1.46, 1.54), 0.038, F, { nu: 1, nv: 2 });
  }
  for (let k = 0; k < 3; k++) plate(armor, torso, 1.045 + k * 0.042, 1.08 + k * 0.042, () => [-0.42, 0.42], 0.013 + k * 0.002, S, { nu: 4, nv: 1, shade: D });
  rbox(armor, 0.075, 0.06, 0.03, H, at(0, 0.99, -0.13)); rbox(accent, 0.04, 0.02, 0.012, H, at(0, 0.99, -0.147), { seg: 8 });
  plate(armor, torso, 0.835, 0.95, (v) => [-0.12 - 0.3 * v, 0.12 + 0.3 * v], 0.018, H, { nu: 4, nv: 2, shade: D });
  // core light between the chest plates
  prim(accent, cyl(0.02, 0.02, 0.014, 6), at(0, 1.315, -0.147, PI / 2 + 0.05), C); prim(armor, cyl(0.03, 0.034, 0.012, 6), at(0, 1.315, -0.141, PI / 2 + 0.05), C, 0.7);

  // ---- head: helmet shell, wide dark visor with a bright line, jaw, crest, ear pods
  const head = [
    [1.575, 0.052, 0.062, 0, -0.016, 2.2], [1.60, 0.082, 0.102, 0, -0.018, 2.3], [1.645, 0.100, 0.124, 0, -0.012, 2.4], [1.70, 0.107, 0.131, 0, -0.002, 2.3],
    [1.75, 0.103, 0.126, 0, 0.004, 2.2], [1.79, 0.084, 0.106, 0, 0.008, 2.1], [1.815, 0.055, 0.072, 0, 0.010, 2], [1.826, 0.02, 0.028, 0, 0.012, 2],
  ];
  tube(armor, head, 20, N, null, (v, a) => (v < 0.15 ? 0.7 : 1));
  plate(suit, head, 1.655, 1.748, (v) => [-1.42 + 0.1 * v, 1.42 - 0.1 * v], 0.007, N, { nu: 14, nv: 3, shade: 0.75, bend: -0.006 });
  plate(accent, head, 1.688, 1.722, (v) => [-1.22 - 0.06 * v, 1.22 + 0.06 * v], 0.011, N, { nu: 14, nv: 1, bend: -0.004 });
  plate(armor, head, 1.755, 1.79, (v) => [-1.0 + 0.3 * v, 1.0 - 0.3 * v], 0.012, N, { nu: 8, nv: 2 });               // brow
  plate(armor, head, 1.59, 1.645, (v) => [-0.55 - 0.25 * v, 0.55 + 0.25 * v], 0.013, N, { nu: 6, nv: 2, shade: D }); // jaw guard
  for (const s of [-1, 0, 1]) rbox(suit, 0.011, 0.034, 0.012, N, at(s * 0.026, 1.614, -0.137 + 0.004 * Math.abs(s)), { seg: 6, shade: 0.6 });
  rbox(armor, 0.026, 0.2, 0.035, N, at(0, 1.806, 0.03, PI / 2 - 0.2), { taper: 0.6 });
  rbox(accent, 0.009, 0.13, 0.02, N, at(0, 1.822, 0.035, PI / 2 - 0.2), { seg: 6 });
  for (const s of [-1, 1]) { prim(armor, cyl(0.036, 0.042, 0.028, 12), at(s * 0.112, 1.695, 0.012, 0, 0, -s * PI / 2), N, 0.85); prim(accent, cyl(0.016, 0.016, 0.01, 8), at(s * 0.128, 1.695, 0.012, 0, 0, PI / 2), N); rbox(armor, 0.012, 0.085, 0.02, N, at(s * 0.125, 1.76, 0.035, -0.35), { taper: 0.5, seg: 8 }); }

  // ---- thruster pack
  const K = I.pack;
  tube(armor, [[1.215, 0.09, 0.035, 0, 0.175, 4], [1.235, 0.115, 0.05, 0, 0.175, 4], [1.42, 0.125, 0.052, 0, 0.172, 4], [1.47, 0.105, 0.04, 0, 0.165, 4], [1.482, 0.08, 0.025, 0, 0.16, 4]], 16, K, null, (v) => 0.8 + 0.2 * v);
  rbox(suit, 0.1, 0.15, 0.02, K, at(0, 1.35, 0.222)); for (const y of [1.3, 1.35, 1.4]) rbox(accent, 0.07, 0.008, 0.008, K, at(0, y, 0.234), { seg: 6 });
  for (const s of [-1, 1]) {
    prim(suit, cyl(0.032, 0.05, 0.075, 12), at(s * 0.08, 1.2, 0.2), K, 0.8); prim(armor, cyl(0.041, 0.043, 0.022, 12), at(s * 0.08, 1.222, 0.2), K);
    prim(accent, cyl(0.03, 0.03, 0.01, 10), at(s * 0.08, 1.163, 0.2), K);
    rbox(armor, 0.02, 0.17, 0.05, K, at(s * 0.145, 1.4, 0.19, -0.25, 0, -s * 0.35), { taper: 0.5 }); rbox(accent, 0.007, 0.11, 0.012, K, at(s * 0.158, 1.41, 0.21, -0.25, 0, -s * 0.35), { seg: 6 });
    const J = s < 0 ? I.jetL : I.jetR, cone = (r, h) => new THREE.ConeGeometry(r, h, 10, 1, true);
    prim(flame, cone(0.042, 0.34), at(s * 0.08, 0.99, 0.2, PI), J); prim(flame, cone(0.02, 0.2), at(s * 0.08, 1.06, 0.2, PI), J);
  }

  // ---- arms (bind pose: hanging straight down)
  for (const s of [-1, 1]) {
    const A = s < 0 ? I.armL : I.armR, E = s < 0 ? I.elbowL : I.elbowR, W = s < 0 ? I.handL : I.handR, x = s * 0.255;
    const arm = [
      [0.845, 0.027, 0.031, x, 0, 2.3, E, W, 0.5], [0.89, 0.034, 0.038, x, 0, 2.2, E, E, 0], [0.98, 0.043, 0.047, x, 0.002, 2, E, E, 0], [1.05, 0.045, 0.049, x, 0.003, 2, E, E, 0], [1.095, 0.041, 0.043, x, 0.002, 2, A, E, 0.75], [1.12, 0.040, 0.042, x, 0, 2, A, E, 0.5],
      [1.15, 0.041, 0.043, x, 0, 2, A, E, 0.2], [1.22, 0.049, 0.052, x, 0, 2, A, A, 0], [1.31, 0.055, 0.058, x, 0, 2, A, A, 0], [1.38, 0.060, 0.062, x, 0, 2, C, A, 0.75], [1.43, 0.052, 0.056, x - s * 0.012, 0.004, 2, C, A, 0.4], [1.462, 0.025, 0.03, x - s * 0.03, 0.006, 2, C, A, 0.2],
    ];
    tube(suit, arm, 12, A, null, rib);
    const R = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    plate(armor, arm, 1.205, 1.305, (v) => R(0.35, 2.7), 0.012, A, { nu: 7, nv: 2, shade: D });
    plate(accent, arm, 1.222, 1.29, () => R(1.5, 1.64), 0.016, A, { nu: 1, nv: 1 });
    // bracer
    plate(armor, arm, 0.89, 1.065, (v) => R(-0.25 - 0.3 * v, 2.9), 0.014, E, { nu: 10, nv: 4 });
    plate(accent, arm, 0.92, 1.03, () => R(1.45, 1.6), 0.018, E, { nu: 1, nv: 1 });
    plate(armor, arm, 1.075, 1.15, (v) => R(2.4, 3.9), 0.016, E, { nu: 5, nv: 2, shade: 0.85 }); // elbow cap
    // pauldron: a dome over the shoulder in two layers
    const dome = (k, y) => [[y - 0.115, 0.070 * k, 0.078 * k, x + s * 0.026, 0, 2.6], [y - 0.075, 0.082 * k, 0.092 * k, x + s * 0.018, 0, 2.6], [y - 0.02, 0.080 * k, 0.09 * k, x + s * 0.008, 0, 2.5], [y + 0.025, 0.056 * k, 0.066 * k, x - s * 0.002, 0, 2.3], [y + 0.042, 0.02 * k, 0.024 * k, x - s * 0.006, 0, 2]];
    tube(armor, dome(1, 1.45), 16, A, null, (v) => (v < 0.05 ? 0.6 : 1));
    plate(armor, dome(1.0, 1.45), 1.31, 1.39, (v) => R(0.35 - 0.1 * v, 2.8 + 0.1 * v), 0.016, A, { nu: 8, nv: 2, shade: D });
    plate(accent, dome(1.0, 1.45), 1.394, 1.402, () => R(0.5, 2.65), 0.008, A, { nu: 8, nv: 1 });
    // hand: palm, wrapped fingers and thumb, sized for the gun grips
    rbox(suit, 0.05, 0.075, 0.062, W, at(x, 0.815, 0), { shade: 0.9 }); rbox(armor, 0.02, 0.055, 0.058, W, at(x + s * 0.025, 0.82, 0), { seg: 8, shade: 0.9 });
    for (let f = 0; f < 4; f++) rbox(suit, 0.045, 0.017, 0.017, W, at(x - s * 0.012, 0.774 + 0.004 * Math.abs(f - 1.5), -0.027 + f * 0.018, 0, 0, s * 0.5), { seg: 6, shade: 0.8 });
    rbox(suit, 0.018, 0.05, 0.02, W, at(x - s * 0.03, 0.81, -0.03, 0.3, 0, s * 0.35), { seg: 6, shade: 0.8 });
  }

  // ---- legs
  for (const s of [-1, 1]) {
    const T = s < 0 ? I.legL : I.legR, Q = s < 0 ? I.kneeL : I.kneeR, A = s < 0 ? I.ankleL : I.ankleR, x = s * 0.11, o = s * 0.008;
    const leg = [
      [0.055, 0.036, 0.042, x, 0.006, 2, Q, A, 0.6], [0.12, 0.037, 0.043, x, 0.008, 2, Q, Q, 0], [0.22, 0.050, 0.058, x, 0.014, 2, Q, Q, 0], [0.33, 0.058, 0.066, x, 0.014, 2, Q, Q, 0], [0.42, 0.054, 0.058, x, 0.004, 2, T, Q, 0.8], [0.47, 0.055, 0.058, x, 0, 2, T, Q, 0.5],
      [0.52, 0.058, 0.063, x, 0, 2, T, Q, 0.2], [0.62, 0.072, 0.080, x + o, 0, 2.1, T, T, 0], [0.75, 0.086, 0.095, x + o, 0, 2.2, T, T, 0], [0.85, 0.090, 0.100, x, 0.002, 2.2, H, T, 0.8], [0.92, 0.078, 0.090, x - o, 0.004, 2.2, H, T, 0.45], [0.96, 0.045, 0.055, x - o, 0.004, 2, H, T, 0.2],
    ];
    tube(suit, leg, 14, T, null, rib);
    const R = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    plate(armor, leg, 0.575, 0.80, (v) => R(-0.55 - 0.15 * v, 1.75 + 0.2 * v), 0.016, T, { nu: 9, nv: 4, crown: 0.006 });
    plate(accent, leg, 0.62, 0.76, () => R(1.18, 1.28), 0.021, T, { nu: 1, nv: 2 });
    plate(armor, leg, 0.60, 0.72, () => R(2.3, 3.7), 0.012, T, { nu: 5, nv: 2, shade: D });
    // knee cap, shin guard with a ridge, calf guard
    plate(armor, leg, 0.415, 0.53, (v) => [-0.95 + 0.25 * Math.abs(2 * v - 1), 0.95 - 0.25 * Math.abs(2 * v - 1)], 0.024, Q, { nu: 6, nv: 4, crown: 0.012, shade: D });
    plate(armor, leg, 0.125, 0.395, (v) => [-0.85 - 0.55 * v, 0.85 + 0.55 * v], 0.015, Q, { nu: 8, nv: 5, crown: 0.02 });
    plate(accent, leg, 0.385, 0.392, () => [-1.0, 1.0], 0.02, Q, { nu: 6, nv: 1 });
    plate(armor, leg, 0.19, 0.36, () => [2.25, 4.03], 0.013, Q, { nu: 6, nv: 3, shade: D });
    // boot: a loft from the toe to the heel, sole, ankle collar
    const boot = at(x, 0, 0, PI / 2); // tube axis Y -> +Z
    tube(armor, [[-0.215, 0.026, 0.018, 0, -0.022, 2.6], [-0.2, 0.042, 0.027, 0, -0.028, 2.8], [-0.14, 0.052, 0.036, 0, -0.034, 2.8], [-0.07, 0.050, 0.046, 0, -0.044, 2.6], [-0.01, 0.047, 0.058, 0, -0.055, 2.5], [0.05, 0.046, 0.054, 0, -0.052, 2.5], [0.085, 0.036, 0.04, 0, -0.045, 2.4]].map((r) => [r[0], r[1], r[2], 0, r[4], r[5]]), 14, A, boot, () => 0.95);
    tube(suit, [[-0.222, 0.026, 0.008, 0, -0.004, 3], [-0.2, 0.046, 0.011, 0, -0.004, 3], [-0.12, 0.056, 0.012, 0, -0.005, 3], [-0.03, 0.047, 0.012, 0, -0.005, 3], [0.05, 0.05, 0.012, 0, -0.005, 3], [0.092, 0.036, 0.01, 0, -0.005, 3]], 12, A, boot, () => 0.6);
    prim(armor, cyl(0.05, 0.056, 0.05, 12), at(x, 0.115, 0.004), A, 0.85); rbox(accent, 0.05, 0.007, 0.007, A, at(x, 0.05, -0.198, 0.5), { seg: 6 });
  }

  // ---- guns: origin at the grip, barrel along -Z. Bind pose = I.gunPos
  const gp = I.gunPos, G = (x, y, z, ...r) => at(gp[0] + x, gp[1] + y, gp[2] + z, ...r), ZL = -PI / 2; // rbox long axis Y -> -Z
  { // beam carbine: short, open coil around a glowing core
    const B = I.gunBeam;
    rbox(suit, 0.036, 0.1, 0.045, B, G(0, -0.045, 0.012, 0.3), { shade: 0.8 });
    rbox(armor, 0.052, 0.27, 0.075, B, G(0, 0.045, -0.03, ZL), { taper: 0.9 }); rbox(suit, 0.04, 0.16, 0.05, B, G(0, 0.035, 0.15, ZL), { shade: 0.8 }); rbox(armor, 0.046, 0.04, 0.09, B, G(0, 0.025, 0.225, ZL));
    prim(accent, cyl(0.014, 0.014, 0.24, 8), G(0, 0.05, -0.27, PI / 2), B);
    for (let k = 0; k < 4; k++) prim(suit, new THREE.TorusGeometry(0.03, 0.0075, 5, 12), G(0, 0.05, -0.19 - k * 0.055), B, 0.9);
    for (const a of [0, 1, 2]) rbox(armor, 0.012, 0.24, 0.02, B, G(Math.sin(a * TAU / 3) * 0.036, 0.05 + Math.cos(a * TAU / 3) * 0.036, -0.27, ZL, 0, 0), { seg: 6 });
    prim(armor, cyl(0.03, 0.038, 0.045, 10), G(0, 0.05, -0.395, ZL), B); prim(accent, cyl(0.018, 0.018, 0.01, 8), G(0, 0.05, -0.42, PI / 2), B);
    rbox(suit, 0.032, 0.085, 0.04, B, G(0, -0.01, -0.25, -0.15), { shade: 0.8 }); rbox(armor, 0.018, 0.1, 0.022, B, G(0, 0.096, -0.02, ZL)); rbox(accent, 0.008, 0.05, 0.012, B, G(0.027, 0.05, -0.04, ZL), { seg: 6 }); rbox(accent, 0.008, 0.05, 0.012, B, G(-0.027, 0.05, -0.04, ZL), { seg: 6 });
  }
  { // rail rifle: long, two parallel rails with light between them
    const B = I.gunRail;
    rbox(suit, 0.036, 0.1, 0.045, B, G(0, -0.045, 0.012, 0.3), { shade: 0.8 });
    rbox(armor, 0.056, 0.3, 0.09, B, G(0, 0.045, -0.06, ZL), { taper: 0.85 }); rbox(suit, 0.036, 0.15, 0.05, B, G(0, 0.04, 0.14, ZL), { shade: 0.8 }); rbox(armor, 0.044, 0.05, 0.12, B, G(0, 0.02, 0.225, ZL));
    for (const y of [0.022, 0.078]) rbox(armor, 0.026, 0.5, 0.022, B, G(0, y, -0.42, ZL), { taper: 0.8 });
    rbox(accent, 0.01, 0.46, 0.022, B, G(0, 0.05, -0.42, ZL), { seg: 8 }); for (let k = 0; k < 4; k++) rbox(suit, 0.036, 0.022, 0.082, B, G(0, 0.05, -0.27 - k * 0.12, ZL), { seg: 8, shade: 0.85 });
    prim(suit, cyl(0.022, 0.022, 0.14, 10), G(0, 0.122, -0.05, PI / 2), B, 0.8); prim(accent, cyl(0.017, 0.017, 0.006, 10), G(0, 0.122, -0.122, PI / 2), B); rbox(armor, 0.016, 0.05, 0.03, B, G(0, 0.1, -0.05, ZL));
    rbox(suit, 0.034, 0.1, 0.045, B, G(0, -0.012, -0.27, -0.1), { shade: 0.8 });
  }
  return { armor: armor.build(), suit: suit.build(), accent: accent.build(), flame: flame.build() };
}

// soft light along the silhouette: keeps the figure readable in front of dark and busy walls
function rim(mat, k) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      `float rimF = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));\noutgoingLight += diffuse * rimF * rimF * rimF * ${k.toFixed(2)};\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rim' + k;
  return mat;
}

const GUN_BIND = [0.12, 1.3, -0.3];
export function makeModel() {
  const g = new THREE.Group(); g.rotation.order = 'YXZ'; // yaw first, then the death fall tips it over
  const bones = [], names = {};
  const joint = (name, parent, x, y, z) => { const j = new THREE.Bone(); j.position.set(x, y, z); parent.add(j); names[name] = bones.length; bones.push(j); return j; };
  const hips = joint('hips', g, 0, HIP_Y, 0), spine = joint('spine', hips, 0, 0.1, 0), chest = joint('chest', spine, 0, 0.22, 0), neck = joint('neck', chest, 0, 0.3, 0);
  const pack = joint('pack', chest, 0, 0.1, 0.17), jetL = joint('jetL', pack, -0.08, -0.2, 0.03), jetR = joint('jetR', pack, 0.08, -0.2, 0.03);
  const armL = joint('armL', chest, -0.255, 0.15, 0), elbowL = joint('elbowL', armL, 0, -A1, 0), handL = joint('handL', elbowL, 0, -A2, 0);
  const armR = joint('armR', chest, 0.255, 0.15, 0), elbowR = joint('elbowR', armR, 0, -A1, 0), handR = joint('handR', elbowR, 0, -A2, 0);
  const legL = joint('legL', hips, -0.11, -0.04, 0), kneeL = joint('kneeL', legL, 0, -L1, 0), ankleL = joint('ankleL', kneeL, 0, -L2, 0);
  const legR = joint('legR', hips, 0.11, -0.04, 0), kneeR = joint('kneeR', legR, 0, -L1, 0), ankleR = joint('ankleR', kneeR, 0, -L2, 0);
  const flapL = joint('flapL', hips, -0.15, 0.02, 0), flapR = joint('flapR', hips, 0.15, 0.02, 0);
  const gun = new THREE.Group(); gun.position.set(GUN_BIND[0], GUN_BIND[1] - 1.26, GUN_BIND[2]); chest.add(gun);
  const gunBeam = joint('gunBeam', gun, 0, 0, 0), gunRail = joint('gunRail', gun, 0, 0, 0);
  g.updateMatrixWorld(true);
  names.gunPos = GUN_BIND;
  if (!shared) shared = buildGeometry(names);
  const mats = {
    armor: rim(new THREE.MeshLambertMaterial({ color: 0xd9dde2, vertexColors: true }), 0.55),
    suit: rim(new THREE.MeshLambertMaterial({ color: 0x2b2f35, vertexColors: true }), 1.6),
    accent: new THREE.MeshBasicMaterial({ color: 0xffa23a }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffb468, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  };
  const skeleton = new THREE.Skeleton(bones);
  for (const k of ['armor', 'suit', 'accent', 'flame']) {
    const mesh = new THREE.SkinnedMesh(shared[k].clone(), mats[k]);
    mesh.frustumCulled = false; // posed by bones: the bind-pose bounds don't follow the animation
    if (k === 'flame') { mesh.renderOrder = 6; mesh.userData.noXray = true; mesh.userData.flame = true; }
    mesh.bind(skeleton); g.add(mesh);
  }
  const m = {
    g, hips, spine, chest, neck, pack, jetL, jetR, legL, legR, kneeL, kneeR, ankleL, ankleR, armL, armR, elbowL, elbowR, handL, handR, flapL, flapR, gun, gunBeam, gunRail, bones,
    phase: 0, air: 0, dash: 0, twist: 0, land: 0, flinch: 0, recoil: 0, jet: 0, t: Math.random() * 10,
    wasGround: true, lastVy: 0, dead: -1, wpn: undefined, spr: {}, vf: 0, vr: 0,
  };
  // world position of the muzzle (tracers start here)
  m.muzzle = (out) => { gun.updateWorldMatrix(true, false); return gun.localToWorld(out.set(0, 0.05, mix(-0.43, -0.68, m.wpn > 0.5 ? 1 : 0))); };
  return m;
}

// ------------------------------------------------------------------ inverse kinematics
const _d = new THREE.Vector3(), _e = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _f = new THREE.Vector3(), _mm = new THREE.Matrix4();
// two bones: upper starts at S, the end of lower should reach T, the middle joint points to
// `pole`. sign +1: bends like an elbow, -1: like a knee. All in the parent's space.
function ik(upper, lower, S, T, a, b, pole, sign) {
  _d.copy(T).sub(S); const len = clamp(_d.length(), 0.12, (a + b) * 0.998); _d.normalize();
  const along = (a * a - b * b + len * len) / (2 * len), h = Math.sqrt(Math.max(0, a * a - along * along));
  _e.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_e.lengthSq() < 1e-6) _e.set(0, 0, -1); _e.normalize();
  _y.copy(_d).multiplyScalar(along).addScaledVector(_e, h).normalize();                 // direction of the upper bone
  _f.copy(_d).multiplyScalar(len).addScaledVector(_y, -a).normalize();                   // direction of the lower bone
  const c = clamp(_f.dot(_y), -1, 1);
  _z.copy(_f).addScaledVector(_y, -c); if (_z.lengthSq() < 1e-8) _z.copy(_e).negate(); _z.normalize().multiplyScalar(-sign);
  _y.negate(); _x.crossVectors(_y, _z);
  upper.quaternion.setFromRotationMatrix(_mm.makeBasis(_x, _y, _z));
  lower.rotation.set(sign * Math.acos(c), 0, 0);
}
// damped spring, stable at any frame rate. Returns the value
function spring(m, key, target, freq, damp, dt) {
  const s = m.spr[key] || (m.spr[key] = { x: target, v: 0 }), w = freq * TAU;
  for (let left = Math.min(dt, 0.1); left > 1e-6;) { const h = Math.min(left, 0.008); s.v += (w * w * (target - s.x) - 2 * damp * w * s.v) * h; s.x += s.v * h; left -= h; }
  return s.x;
}
const kick = (m, key, v) => { const s = m.spr[key]; if (s) s.v += v; };

const _S = new THREE.Vector3(), _T = new THREE.Vector3(), _P = new THREE.Vector3(), _qh = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _eu = new THREE.Euler(0, 0, 0, 'YXZ');
const _cp = new THREE.Vector3(), _gp = new THREE.Vector3(), _gq = new THREE.Quaternion(), _handQ = [new THREE.Quaternion(), new THREE.Quaternion()], _v = new THREE.Vector3();

// foot target (root space) -> leg pose. pitch: toes up (+) or down (-); yaw: where the toes point
function setLeg(m, side, x, y, z, pitch, yaw) {
  const leg = side < 0 ? m.legL : m.legR, knee = side < 0 ? m.kneeL : m.kneeR, ankle = side < 0 ? m.ankleL : m.ankleR;
  _qi.copy(m.hips.quaternion).invert();
  _T.set(x, y, z).sub(m.hips.position).applyQuaternion(_qi);
  _P.set(-Math.sin(yaw) + side * 0.12, 0.15, -Math.cos(yaw)).applyQuaternion(_qi); // the knee looks where the toes look
  ik(leg, knee, leg.position, _T, L1, L2, _P, -1);
  _qf.setFromEuler(_eu.set(pitch, yaw, 0));
  ankle.quaternion.copy(m.hips.quaternion).multiply(leg.quaternion).multiply(knee.quaternion).invert().multiply(_qf);
}
function setArm(m, side, target, handQ, pole) {
  const arm = side < 0 ? m.armL : m.armR, el = side < 0 ? m.elbowL : m.elbowR, hand = side < 0 ? m.handL : m.handR;
  ik(arm, el, arm.position, target, A1, A2, pole, 1);
  hand.quaternion.copy(arm.quaternion).multiply(el.quaternion).invert().multiply(handQ);
}

// ------------------------------------------------------------------ animation
// deps: { MAXSPEED, sfx, targetOf(bot) -> position the bot looks at, scale(bot) }
export function createAnimator({ MAXSPEED, sfx, targetOf, scale }) {
  // one foot of the walk / run cycle. p: 0..1 through the step, 0..duty on the ground.
  // Writes x (along the movement), lift and pitch into out
  function footPath(p, duty, stride, lift, out) {
    if (p < duty) { const t = p / duty; out[0] = stride * (0.5 - t); out[1] = 0; out[2] = t < 0.25 ? 0.25 * (1 - t * 4) : t > 0.6 ? -0.75 * ((t - 0.6) / 0.4) ** 1.5 : 0; if (t > 0.6) out[1] = 0.075 * ((t - 0.6) / 0.4) ** 1.5; return; }
    const t = (p - duty) / (1 - duty), s = smooth(t);
    out[0] = stride * (s - 0.5); out[1] = lift * Math.sin(PI * Math.pow(t, 0.8)) + 0.075 * (1 - t) ** 2; out[2] = mix(-0.75, 0.25, smooth(clamp01(t * 1.25)));
  }
  const fL = [0, 0, 0], fR = [0, 0, 0];

  function update(dt, bot) {
    const m = bot.model; m.t += dt;
    m.g.position.copy(bot.rpos);
    if (bot.hitbox) bot.hitbox.rotation.y = -bot.yaw;
    if (!bot.alive) { if (m.dead >= 0) death(m, dt, bot); return; }
    m.snap = null; m.g.rotation.set(0, bot.yaw, 0);
    if (bot.hitbox && !bot.hitbox.visible) bot.hitbox.visible = true;
    const k = (r) => 1 - Math.exp(-dt * r);

    // ---- state
    m.spawn = Math.min(1, (m.spawn === undefined ? 1 : m.spawn) + dt * 2.4);
    const sp0 = 1 - easeOut(m.spawn), bk = scale(bot);
    m.g.scale.set((1 + 0.12 * sp0) * bk, (1 - 0.1 * sp0) * bk, (1 + 0.12 * sp0) * bk);
    const sy = Math.sin(bot.yaw), cy = Math.cos(bot.yaw), ground = bot.onGround, vy = bot.vel.y;
    const fwd = -bot.vel.x * sy - bot.vel.z * cy, right = bot.vel.x * cy - bot.vel.z * sy, sp = Math.hypot(fwd, right);
    const accF = (fwd - m.vf) / Math.max(dt, 1e-3), accR = (right - m.vr) / Math.max(dt, 1e-3); m.vf = fwd; m.vr = right;
    m.af = mix(m.af || 0, clamp(accF, -90, 90), k(14)); m.ar = mix(m.ar || 0, clamp(accR, -90, 90), k(14));
    if (ground && !m.wasGround) {
      m.land = clamp01((-m.lastVy - 2) / 10);
      if (m.land > 0.05 || m.airT > 0.3) sfx.botLand(bot.rpos, m.land);
      kick(m, 'squash', -(1.2 + 3.2 * m.land));
    }
    if (!ground && m.wasGround && vy > 3) kick(m, 'squash', 2.2);
    m.wasGround = ground; m.lastVy = vy;
    m.airT = ground ? 0 : (m.airT || 0) + dt;
    m.land = Math.max(0, m.land - dt * 4);
    m.air += ((ground ? 0 : 1) - m.air) * k(ground ? 22 : 11);
    if (m.dash > 0.29 && !m.dashSnd) { m.dashSnd = true; sfx.botJet(bot.rpos); }
    m.dash = Math.max(0, m.dash - dt); if (m.dash < 0.2) m.dashSnd = false;
    m.flinch = Math.max(0, m.flinch - dt * 5);
    if (m.recoil > (m.lastRec || 0) + 0.2) kick(m, 'rec', 9);
    m.recoil = Math.max(0, m.recoil - dt * 6); m.lastRec = m.recoil;
    const rec = spring(m, 'rec', 0, 5.5, 0.55, dt), squash = spring(m, 'squash', 0, 3.4, 0.5, dt);
    const a = m.air, d = Math.min(1, m.dash * 4), amt = ground ? Math.min(1, sp / MAXSPEED) : 0;
    const moving = m.moving = mix(m.moving || 0, ground && sp > 0.7 ? 1 : 0, k(12));

    // ---- lower body direction: hips turn toward the movement, up to a natural limit
    const back = fwd < -0.35 * sp - 0.2 ? -1 : 1;
    let twist = sp > 0.7 ? clamp(-Math.atan2(right * back, Math.max(0.001, fwd * back)), -0.95, 0.95) * 0.75 * (1 - a * 0.5) : 0;
    // standing: the feet stay planted while the upper body turns, then step to catch up
    if (m.footYaw === undefined || sp > 0.9 || !ground) { m.footYaw = bot.yaw + m.twist; m.shuf = 0; } else {
      const off = wrap(bot.yaw - m.footYaw);
      if (Math.abs(off) > 0.5 && !(m.shuf > 0)) { m.shuf = 1; m.shufFoot = off > 0 ? 1 : -1; m.shufFrom = m.footYaw; }
      if (m.shuf > 0) { m.shuf = Math.max(0, m.shuf - dt * 3.4); m.footYaw = m.shufFrom + wrap(bot.yaw - m.shufFrom) * smooth(1 - m.shuf); }
      if (Math.abs(off) > 1.2) m.footYaw = bot.yaw - Math.sign(off) * 1.2;
    }
    if (sp <= 0.9 && ground) twist = wrap(m.footYaw - bot.yaw) * 0.6;
    m.twist += (twist - m.twist) * k(11);

    // ---- gait. Cadence and ground contact follow the speed so that a planted foot stands still
    const T = mix(0.62, 0.43, amt), duty = clamp(0.80 / Math.max(0.8, sp * T), 0.2, 0.62), stride = Math.min(0.84, sp * T * duty);
    if (ground && sp > 0.4) m.phase += dt / T; else if (!ground) m.phase += dt * 0.25;
    const ph = m.phase - Math.floor(m.phase), dx = sp > 0.1 ? right / sp : 0, dz = sp > 0.1 ? -fwd / sp : -1;
    m.dx = mix(m.dx || 0, dx, k(16)); m.dz = mix(m.dz === undefined ? -1 : m.dz, dz, k(16));
    const step = Math.floor(m.phase * 2); if (ground && amt > 0.25 && step !== m.stepN) sfx.botStep(bot.rpos, 0.5 + 0.5 * amt); m.stepN = step;
    footPath(ph, duty, stride, 0.10 + 0.24 * amt, fL); footPath((ph + 0.5) % 1, duty, stride, 0.10 + 0.24 * amt, fR);

    // ---- hips: height, bob, sway
    const bob = Math.cos((ph * 2 - duty) * TAU); // lowest in the middle of a contact
    const rise = clamp01(vy / 6), fall = clamp01(-vy / 8);
    m.hips.position.set(0.018 * Math.sin((ph - duty / 2) * TAU + PI / 2) * moving,
      HIP_Y - 0.045 - 0.035 * amt - 0.028 * amt * bob + clamp(squash, -0.3, 0.06) * (1 - 0.6 * a) - 0.30 * sp0 + 0.03 * a - 0.05 * d - 0.02 * (m.shuf > 0 ? Math.sin(PI * m.shuf) : 0) + 0.004 * Math.sin(m.t * 1.9) * (1 - amt), 0);
    const swing = Math.sin((ph - duty / 2) * TAU) * amt; // + = left leg behind
    // lean: into the acceleration first, then a steady share of the speed; a dash throws the body forward
    const pitchL = spring(m, 'lean', -clamp(fwd * 0.026 + m.af * 0.0032, -0.22, 0.4) - 0.45 * d + 0.1 * a * fall - 0.10 * a * rise, 3.2, 0.72, dt);
    const rollL = spring(m, 'roll', clamp(-right * 0.013 - m.ar * 0.0028, -0.26, 0.26) * (1 - 0.5 * a), 3.0, 0.65, dt);
    m.lean = pitchL; m.roll = rollL;
    const fs = m.flinchSide || 0, fl = m.flinch * m.flinch, fh = m.flinchHead ? fl : 0;
    m.taunt = Math.max(0, (m.taunt || 0) - dt);
    const tw = m.taunt > 0 && ground && !bot.beamOn ? smooth(clamp01(Math.min(m.taunt * 4, (1.6 - m.taunt) * 5))) : 0;
    m.hips.rotation.set(pitchL * 0.35, m.twist + 0.13 * swing, rollL * 0.45 + 0.05 * swing, 'YXZ');

    // ---- legs
    const st = 0.125, fy = wrap(m.footYaw - bot.yaw), cf = Math.cos(fy), sf = Math.sin(fy);
    for (const s of [-1, 1]) {
      const f = s < 0 ? fL : fR, sideways = Math.abs(m.dx), w = st * mix(1, 0.75, amt * (1 - sideways));
      // walking: along the movement, feet slightly apart
      const f0 = f[0] - 0.07 * amt; // contact a little behind the hips: running, not braking
      let x = s * w + m.dx * f0, z = m.dz * f0, y = f[1], pit = f[2] * (0.4 + 0.6 * amt) * (m.dz <= 0.2 ? 1 : -0.35) * (1 - 0.6 * sideways), yw = m.twist * 0.95 + s * -0.06;
      // standing: a staggered shooting stance, turned by the planted yaw
      const zs = s < 0 ? -0.13 : 0.12, xs = s * (st + 0.02), lift = m.shuf > 0 && s === m.shufFoot * (m.shuf > 0.5 ? -1 : 1) ? 0.07 * Math.sin(PI * ((m.shuf * 2) % 1)) : 0;
      x = mix(xs * cf + zs * sf, x, moving); z = mix(-xs * sf + zs * cf, z, moving); y = mix(lift, y, moving); pit = mix(0, pit, moving); yw = mix(fy + (s < 0 ? 0.05 : -0.45), yw, moving);
      if (a > 0.001) {
        // air: one knee drives up on the way up, both legs reach for the floor on the way down; steering bends them back
        const lead = s < 0 ? 1 : 0, sc = Math.sin(m.airT * 5 + (s < 0 ? 0 : PI)) * clamp01((m.airT - 0.5) * 2);
        const ay = mix(0.16 + 0.24 * lead + 0.05 * sc, 0.03 + 0.09 * lead, fall), az = mix(lead ? -0.26 : 0.30, lead ? -0.20 : 0.10, fall) + 0.12 * sc;
        x = mix(x, s * 0.13 - m.dx * 0.06 * Math.min(1, sp / 8), a); y = mix(y, ay, a); z = mix(z, az, a); pit = mix(pit, mix(-0.7, -0.15, fall), a); yw = mix(yw, m.twist * 0.8 - s * 0.08, a);
      }
      if (d > 0.001) { x = mix(x, s * 0.1 - m.dx * (s < 0 ? 0.35 : 0.5), d); z = mix(z, -m.dz * (s < 0 ? 0.35 : 0.55) + 0.05, d); y = mix(y, s < 0 ? 0.2 : 0.32, d); pit = mix(pit, -0.9, d); }
      setLeg(m, s, x, FOOT_Y + Math.max(0, y), z, pit, yw);
      // hip guards swing with the thigh
      const flap = s < 0 ? m.flapL : m.flapR, thigh = z * -0.9; flap.rotation.set(spring(m, s < 0 ? 'fl' : 'fr', clamp(thigh, -0.5, 0.7), 4, 0.4, dt) * 0.55, 0, s * (0.05 + 0.12 * Math.max(0, thigh)));
    }

    // ---- torso: undo the hip twist, turn the left shoulder forward behind the gun
    const wantRail = bot.weapon === 'rail' ? 1 : 0;
    m.wpn = m.wpn === undefined ? wantRail : m.wpn;
    if (m.lastW !== bot.weapon) { if (m.lastW !== undefined) m.swap = 1; m.lastW = bot.weapon; }
    m.swap = Math.max(0, (m.swap || 0) - dt * 3.4); if (m.swap < 0.5) m.wpn = wantRail;
    m.rk = mix(m.rk === undefined ? wantRail : m.rk, wantRail, k(9));
    const W = m.rk, sw = Math.sin(PI * m.swap), breath = Math.sin(m.t * 1.9) * 0.018 * (1 - amt);
    const trem = bot.beamOn ? Math.sin(m.t * 71) * 0.5 + Math.sin(m.t * 113) * 0.5 : 0;
    let pitch = bot.aimPitch;
    if (pitch === undefined) { const t = targetOf(bot); pitch = Math.atan2(t.y + 1.1 - (bot.rpos.y + 1.45), Math.hypot(t.x - bot.rpos.x, t.z - bot.rpos.z) || 1); }
    pitch = clamp(pitch, -1.1, 1.1);
    const blade = -0.42 - 0.12 * W + 0.25 * tw, un = -m.twist - 0.13 * swing;
    m.spine.rotation.set(pitchL * 0.35 + pitch * 0.12 + 0.18 * fl * (1 - Math.abs(fs)), un * 0.5 + blade * 0.4 + fs * 0.25 * fl, -rollL * 0.1 - fs * 0.16 * fl - 0.03 * swing, 'YXZ');
    m.chest.rotation.set(pitchL * 0.3 + pitch * 0.16 + breath + 0.09 * rec + 0.3 * fl * (1 - Math.abs(fs)), un * 0.5 + blade * 0.6 - 0.05 * swing + fs * 0.35 * fl, -rollL * 0.15 - fs * 0.1 * fl, 'YXZ');
    m.pack.rotation.set(0.05 * squash, 0, 0);

    // chest in root space: hips * spine * chest
    _qc.copy(m.hips.quaternion);
    _cp.copy(m.spine.position).applyQuaternion(_qc).add(m.hips.position); _qc.multiply(m.spine.quaternion);
    _cp.add(_v.copy(m.chest.position).applyQuaternion(_qc)); _qc.multiply(m.chest.quaternion);
    _qi.copy(_qc).invert();

    // ---- gun: held in the aim direction, whatever the body does. Rail: shouldered, beam: under the arm
    const gx = mix(0.17, 0.12, W), gy = mix(0.015, 0.115, W), gz = mix(-0.25, -0.235, W), cP = Math.cos(pitch), sP = Math.sin(pitch), low = Math.max(sw, sp0, tw * 0.8);
    const kz = gz + 0.05 * rec + 0.012 * trem * 0.3, yy = gy - 0.10;
    _gp.set(gx + 0.004 * trem, 0.10 + yy * cP - kz * sP * 1 - 0.20 * low, yy * sP + kz * cP + 0.05 * low); // pitches around the shoulder
    _gp.y += 0.010 * bob * amt; _gp.x += 0.008 * swing;
    _gq.setFromEuler(_eu.set(pitch + 0.16 * rec - 0.75 * low + 0.006 * trem, 0.10 * sw, -0.05 * (1 - W) - 0.35 * sw + rollL * 0.3));
    m.gun.position.copy(_gp).add(_v.set(0, _cp.y, 0)).add(_v.set(_cp.x, 0, _cp.z * 0.6)).sub(_cp).applyQuaternion(_qi); m.gun.quaternion.copy(_qi).multiply(_gq);
    m.gunBeam.scale.setScalar(m.wpn > 0.5 ? 0.0001 : 1); m.gunRail.scale.setScalar(m.wpn > 0.5 ? 1 : 0.0001);

    // ---- hands on the gun (chest space)
    const gq = m.gun.quaternion, gpos = m.gun.position;
    _handQ[1].copy(gq).multiply(_q1.setFromEuler(_eu.set(1.35, 0, 0))); // fist around the grip: forearm comes from behind
    _T.set(0.0, -0.045, 0.02).applyQuaternion(gq).add(gpos); _T.add(_v.set(0.0, -0.01, 0.045).applyQuaternion(gq));
    _P.set(0.55, -0.9 + 0.35 * W, 0.45);
    setArm(m, 1, _T, _handQ[1], _P);
    _handQ[0].copy(gq).multiply(_q1.setFromEuler(_eu.set(1.75, -0.35, 0.35)));
    _T.set(-0.012, -0.045, mix(-0.225, -0.24, W)).applyQuaternion(gq).add(gpos); _T.add(_v.set(-0.02, -0.012, 0.05).applyQuaternion(gq));
    if (tw > 0) { // the free hand punches the air twice
      const pump = Math.abs(Math.sin(m.taunt * 9)); _v.set(-0.33, 0.42 + 0.22 * pump, -0.10).applyQuaternion(_qi); _T.lerp(_v, tw);
      _handQ[0].slerp(_q1.copy(_qi).multiply(_qf.setFromEuler(_eu.set(PI, 0, 0))), tw);
    }
    if (sw > 0) { _v.set(-0.16, -0.12, -0.26); _T.lerp(_v, sw * 0.7); } // reaches for the other gun
    _P.set(-0.75, -0.8, 0.1);
    setArm(m, -1, _T, _handQ[0], _P);

    // ---- head: looks at the target, steadier than the body; cheek on the stock with the rail
    _q1.setFromEuler(_eu.set(pitch * 0.85 - 0.04 - 0.45 * fl * (1 - Math.abs(fs)) * 0.4 - 0.55 * fh + 0.2 * tw + 0.03 * squash, -0.04 * W + fs * 0.3 * fl, -0.13 * W * (1 - sw) + rollL * 0.25));
    m.neck.quaternion.copy(_qi).multiply(_q1);
    m.neck.position.set(0.012 * W, 0.275 - 0.008 * W, -0.012 * W);

    // ---- thruster flames: flare on the dash, burn while airborne
    m.jet += ((d > 0 ? 1.8 : a > 0.5 ? 0.45 + 0.4 * rise : 0) - m.jet) * k(14);
    const fk = 0.92 + 0.08 * Math.sin(m.t * 47) + 0.07 * Math.sin(m.t * 83), jl = Math.max(0.001, m.jet * fk), jw = Math.max(0.001, m.jet < 0.02 ? 0.001 : 0.55 + 0.45 * Math.min(1, m.jet));
    m.jetL.scale.set(jw, jl, jw); m.jetR.scale.set(jw, jl * (0.95 + 0.1 * Math.sin(m.t * 61)), jw);
  }

  // Death. 0: knees buckle, falls onto the back (headshot: the head snaps back first);
  // 1: drops to the knees, folds over, falls face down; 2: hit from the side, spins and
  // falls sideways. The first moments blend out of the pose the bot was in.
  function death(m, dt, bot) {
    if (!m.snap) { m.snap = m.bones.map((b) => b.quaternion.clone()); m.snapY = m.hips.position.y; }
    m.dead += dt;
    const d = m.dead, side = m.deathSide || 1, R = (b, x, y, z) => b.rotation.set(x, y, z, 'XYZ');
    R(m.hips, 0, 0, 0); m.hips.position.x = 0; m.neck.position.set(0, 0.275, 0);
    m.jetL.scale.setScalar(0.001); m.jetR.scale.setScalar(0.001);
    let hy, impact;
    if (m.deathType === 1) {
      const b = clamp01(d / 0.28), f = clamp01((d - 0.3) / 0.45), fe = f * f; impact = clamp01((d - 0.75) / 0.25);
      m.g.rotation.set(-1.48 * fe, bot.yaw, 0); hy = HIP_Y - 0.42 * easeOut(b) + 0.2 * fe;
      R(m.legL, 1.3 * b - 1.0 * f, 0, -0.12); R(m.legR, 1.0 * b - 0.8 * f, 0, 0.12); R(m.kneeL, -2.0 * b * (1 - 0.7 * f), 0, 0); R(m.kneeR, -1.8 * b * (1 - 0.7 * f), 0, 0);
      R(m.ankleL, 0.7 * b * (1 - f) - 0.8 * f, 0, 0); R(m.ankleR, 0.7 * b * (1 - f) - 0.8 * f, 0, 0);
      R(m.spine, -0.5 * b * (1 - 0.8 * f), 0.1 * side, 0); R(m.chest, -0.35 * b * (1 - 0.9 * f), 0, 0);
      R(m.armR, 0.5 * b + 0.9 * f, 0, 0.2 + 0.5 * f); R(m.armL, 0.4 * b + 1.3 * f, 0, -0.25 - 0.6 * f); R(m.elbowR, 0.9 - 0.4 * f, 0, 0); R(m.elbowL, 1.0 - 0.3 * f, 0, 0);
      R(m.neck, -0.45 * b * (1 - 0.5 * f), 0.7 * f * side, 0);
    } else if (m.deathType === 2) {
      const s = easeOut(clamp01(d / 0.55)), f = clamp01((d - 0.12) / 0.5), fe = f * f; impact = clamp01((d - 0.62) / 0.25);
      m.g.rotation.set(0, bot.yaw + side * 1.9 * s, -side * 1.48 * fe); hy = HIP_Y - 0.12 * s + 0.05 * fe;
      R(m.legL, 0.2 + 0.4 * s, 0, -(side > 0 ? 0.28 : 0.06) * f); R(m.legR, -0.2 + 0.6 * s, 0, (side > 0 ? 0.06 : 0.28) * f); R(m.kneeL, -0.5 * s, 0, 0); R(m.kneeR, -0.9 * s, 0, 0);
      R(m.ankleL, -0.2 * s, 0, 0); R(m.ankleR, -0.2 * s, 0, 0);
      R(m.spine, 0.15 * s, -side * 0.5 * s, -side * 0.3 * f); R(m.chest, 0.1, -side * 0.3 * s, 0);
      R(m.armR, 0.6 + 1.2 * f, 0, 0.4 + (side < 0 ? 1.0 : 0.3) * f); R(m.armL, 0.5 + 1.0 * f, 0, -0.4 - (side > 0 ? 1.0 : 0.3) * f); R(m.elbowR, 0.4, 0, 0); R(m.elbowL, 0.6, 0, 0);
      R(m.neck, 0.2, -side * 0.3, -side * 0.35 * f);
    } else {
      const b = clamp01(d / 0.22), f = clamp01((d - 0.1) / 0.5), fe = f * f, hs = m.deathHead ? clamp01(d / 0.08) * (1 - 0.5 * f) : 0; impact = clamp01((d - 0.6) / 0.25);
      m.g.rotation.set(1.46 * fe, bot.yaw, 0); hy = HIP_Y - 0.22 * b + 0.1 * fe;
      R(m.legL, 0.55 * b * (1 - 0.75 * f) + 0.12 * f, 0, -0.14 * f); R(m.legR, 0.35 * b * (1 - 0.6 * f) + 0.45 * f, 0, 0.2 * f); R(m.kneeL, -1.1 * b * (1 - 0.8 * f), 0, 0); R(m.kneeR, -0.9 * b * (1 - 0.2 * f), 0, 0);
      R(m.ankleL, 0.4 * b - 0.6 * f, 0, 0); R(m.ankleR, 0.4 * b - 0.5 * f, 0, 0);
      R(m.spine, 0.3 * b - 0.2 * f - 0.25 * hs, 0, 0); R(m.chest, 0.25 * b - 0.2 * hs, 0, 0);
      R(m.armR, 1.2 * (1 - f) + 0.2 * f, 0, 0.3 + 0.9 * f); R(m.armL, 0.9 * (1 - f) + 0.4 * f, 0, -0.4 - 1.0 * f); R(m.elbowR, 0.3 + 0.3 * f, 0, 0); R(m.elbowL, 0.5, 0, 0);
      R(m.neck, 0.35 * f - 0.75 * hs, 0.3 * f * side, 0);
    }
    hy += 0.03 * Math.sin(PI * impact) * (1 - impact); // the body settles after hitting the floor
    R(m.handL, 0.2, 0, 0); R(m.handR, 0.2, 0, 0); R(m.flapL, 0.1, 0, -0.1); R(m.flapR, 0.1, 0, 0.1);
    const bl = smooth(clamp01(d / 0.14)); m.hips.position.y = mix(m.snapY, hy, bl); m.hips.position.z = 0;
    if (bl < 1) m.bones.forEach((b, i) => { if (b !== m.gunBeam && b !== m.gunRail) { _q1.copy(b.quaternion); b.quaternion.copy(m.snap[i]).slerp(_q1, bl); } });
    // the gun stays in the right hand
    _q1.copy(m.armR.quaternion).multiply(m.elbowR.quaternion);
    _v.set(0, -A1, 0).applyQuaternion(m.armR.quaternion).add(m.armR.position).add(_T.set(0, -A2 - 0.05, 0).applyQuaternion(_q1));
    _gq.copy(_q1).multiply(m.handR.quaternion).multiply(_qf.setFromEuler(_eu.set(-1.35, 0, 0)));
    m.gun.quaternion.slerp(_gq, bl); m.gun.position.lerp(_v, bl);
    if (bot.hitbox) bot.hitbox.visible = false;
    if (d > 1.15) m.g.visible = false;
  }
  return update;
}
