// Decor: designer hints from layout.decor (non-colliding) plus automatic set
// dressing (facade neon, holo screens, cranes, smoke stacks, train line).
// Decor conventions (matching the level designer's data):
//   billboard_face / neon_sign / banner : (x, y, z) = face center, w x h, faces yaw `rot`
//                                         (rot 0 = faces north/-z, -PI/2 = east, PI/2 = west, PI = south)
//   antenna / crane / tree              : (x, y, z) = base, h = height, w = width / jib length / crown
//   light                               : (x, y, z) = lamp head; pole runs down to the surface below
//   string_lights                       : (x, y, z) = center, w = length along yaw rot (rot 0 = along x), h = sag
//   pool_water                          : (x, z) center, w x d, y = water surface
//   fan                                 : (x, y, z) center, w = diameter, faces yaw rot
import * as THREE from '../../three.module.js';
import { C, NEON_COUNT } from './atlas.js';
import { F, rgb, mulc, geos, mtx, mtxSeg, rng, Batch } from './util.js';

const PI = Math.PI;
const dirOf = (rot) => [-Math.sin(rot || 0), -Math.cos(rot || 0)];     // facing direction (x, z)
const axisOf = (rot) => [Math.cos(rot || 0), -Math.sin(rot || 0)];     // right-hand axis along the face (x, z)
function tube(W, a, b, r, col, cell = C.darkmetal) { W.mesh(geos().cyl6, mtxSeg(a, b, r), col, cell); }

// quad facing yaw rot, centered at (x, y, z)
function faceCorners(x, y, z, w, h, rot, off = 0) {
  const [fx, fz] = dirOf(rot), [ax, az] = axisOf(rot);
  const cx = x + fx * off, cz = z + fz * off;
  return [
    [cx - ax * w / 2, y - h / 2, cz - az * w / 2], [cx + ax * w / 2, y - h / 2, cz + az * w / 2],
    [cx + ax * w / 2, y + h / 2, cz + az * w / 2], [cx - ax * w / 2, y + h / 2, cz - az * w / 2],
  ];
}

export function decor(K, d, i) {
  const fn = DECOR[d.kind];
  if (fn) fn(K, d, rng(9000 + i * 613));
}

const VARIANT_NEON = { cyan: 1, magenta: 0, amber: 2, red: 3, violet: 4, green: 5, blue: 6, pink: 7 };

const DECOR = {
  billboard_face(K, d, R) {
    const w = d.w || 4, h = d.h || 2;
    // a billboard solid already shows ads on this face: skip duplicates
    if (K.onBillboardSolid(d)) return;
    const c = faceCorners(d.x, d.y, d.z, w, h, d.rot, 0.03);
    const ad = (K.adIdx++) % 8;
    K.boardQuad(c[0], c[1], c[2], c[3], ad, (ad + 3) % 8, R(), d.variant === 'wall' ? 1.15 : 1);
    // thin frame + backing (flush, 4 cm)
    const fc = [0.16, 0.17, 0.19], fw = Math.min(0.2, h * 0.05);
    const [fx, fz] = dirOf(d.rot), [ax, az] = axisOf(d.rot);
    const pts = (u, v, o) => [d.x + ax * u + fx * o, d.y + v, d.z + az * u + fz * o];
    for (const [u0, v0, u1, v1] of [[-w / 2 - fw, h / 2, w / 2 + fw, h / 2 + fw], [-w / 2 - fw, -h / 2 - fw, w / 2 + fw, -h / 2], [-w / 2 - fw, -h / 2, -w / 2, h / 2], [w / 2, -h / 2, w / 2 + fw, h / 2]]) {
      const a = pts(u0, v0, 0.045), b = pts(u1, v0, 0.045), cc = pts(u1, v1, 0.045), dd = pts(u0, v1, 0.045);
      K.W.quad(a, b, cc, dd, [fx, 0, fz], [0, 0, 1, 1], fc, C.darkmetal);
    }
    if (K.T.night > 0.3) {
      const g = pts(-w / 2, h / 2 + fw, 0.05), g2 = pts(w / 2, h / 2 + fw, 0.05), g3 = pts(w / 2, h / 2 + fw + 0.06, 0.05), g4 = pts(-w / 2, h / 2 + fw + 0.06, 0.05);
      K.G.quad(g, g2, g3, g4, [fx, 0, fz], [0, 0, 1, 1], mulc(rgb(K.T.neon[ad % K.T.neon.length]), 1.5));
    }
  },

  neon_sign(K, d, R) {
    const w = d.w || 3, h = d.h || 1;
    const vertical = h > w * 1.3;
    const idx = VARIANT_NEON[d.variant] !== undefined ? VARIANT_NEON[d.variant] : (R() * 8) | 0;
    // dark backing panel (flush 6 cm)
    const back = faceCorners(d.x, d.y, d.z, w, h, d.rot, 0.02);
    const [fx, fz] = dirOf(d.rot);
    K.W.quad(back[0], back[1], back[2], back[3], [fx, 0, fz], [0, 0, 1, 1], [0.08, 0.08, 0.1], C.darkmetal);
    const c = faceCorners(d.x, d.y, d.z, w, h, d.rot, 0.06);
    K.neonQuad(c, vertical ? 'v' : 'h', idx % (vertical ? NEON_COUNT.v : NEON_COUNT.h), R(), K.T.night > 0.3 ? 1.6 : 1.0);
  },

  banner(K, d, R) {
    if ((d.w || 3) < 0.3) return; // pole-like banners would be non-colliding clutter at body height
    const w = d.w || 3, h = Math.max(0.25, d.h || 1);
    if (d.variant === 'hazard') {
      const c = faceCorners(d.x, d.y, d.z, w, h, d.rot, 0.03);
      const [fx, fz] = dirOf(d.rot);
      K.W.quad(c[0], c[1], c[2], c[3], [fx, 0, fz], [0, 0, w / 1.2, h / 1.2], [1, 1, 1], C.hazard);
      return;
    }
    if (h < 0.4) {
      // caution tape / hanging cable strip at a broken bridge
      const c = faceCorners(d.x, d.y, d.z, w, h, d.rot, 0);
      const [fx, fz] = dirOf(d.rot);
      K.W.quad(c[0], c[1], c[2], c[3], [fx, 0, fz], [0, 0, w / 0.6, 1], [1, 1, 1], C.hazard);
      K.W.quad(c[1], c[0], c[3], c[2], [-fx, 0, -fz], [0, 0, w / 0.6, 1], [1, 1, 1], C.hazard);
      return;
    }
    const c = faceCorners(d.x, d.y, d.z, w, h, d.rot, 0.03);
    K.boardQuad(c[0], c[1], c[2], c[3], (K.adIdx++) % 8, (K.adIdx + 2) % 8, R(), 0.8);
  },

  antenna(K, d, R) { K.antenna(d.x, d.y, d.z, d.h || 6, d.w || 0.3, d.variant || 'mast', R); },
  tree(K, d, R) { K.tree(d.x, d.y, d.z, d.h || 4, d.w || 2, R, d.variant); },
  crane(K, d, R) { K.crane(d.x, d.y, d.z, d.h || 40, d.w || 30, d.rot || 0, R); },

  pool_water(K, d) {
    const w = d.w || 4, dd = d.d || 4;
    K.WA.flat(d.x - w / 2, d.z - dd / 2, d.x + w / 2, d.z + dd / 2, d.y, [1, 1, 1]);
  },

  fan(K, d, R) {
    const r = (d.w || 1.5) / 2;
    const [fx, fz] = dirOf(d.rot);
    K.W.mesh(geos().torus, mtx(d.x, d.y, d.z, r, r, r * 3, 0, d.rot || 0, 0), [0.35, 0.36, 0.38], C.darkmetal);
    if (K.D.anim >= 1) K.fans.push({ x: d.x + fx * 0.05, y: d.y, z: d.z + fz * 0.05, r: r * 0.92, ax: 'h', rot: d.rot || 0, speed: 3 + R() * 2 });
  },

  // no poles on walkable roofs: lamps hang from a thin cable or sit on an arm to the nearest solid
  light(K, d, R) {
    const pc = [0.3, 0.31, 0.33];
    const night = K.T.night > 0.3;
    const lc = night ? [1.6, 1.45, 1.2] : [1.1, 1.05, 0.95];
    const v = d.variant || '';
    if (v === 'pool_glow') { K.blink.push([d.x, d.y, d.z, 0x7fffff, 0, 6, 0.45]); return; }
    if (v === 'beacon') {
      K.W.box(d.x - 0.15, d.y - 0.3, d.z - 0.15, d.x + 0.15, d.y, d.z + 0.15, { col: pc, cell: C.darkmetal });
      K.blink.push([d.x, d.y + 0.15, d.z, 0xff3020, 0.7, 3]);
      return;
    }
    const arm = K.nearestFace(d.x, d.y, d.z, 2.5);
    if (arm) tube(K.W, [d.x, d.y + 0.2, d.z], arm, 0.04, pc);
    else tube(K.W, [d.x, d.y + 0.3, d.z], [d.x, d.y + 3.5, d.z], 0.012, [0.15, 0.15, 0.16]);
    if (v === 'flood') {
      K.W.box(d.x - 0.35, d.y, d.z - 0.2, d.x + 0.35, d.y + 0.4, d.z + 0.2, { col: pc, cell: C.darkmetal });
      K.G.box(d.x - 0.3, d.y + 0.05, d.z - 0.22, d.x + 0.3, d.y + 0.35, d.z - 0.2, { col: lc, faces: F.NZ });
      K.G.box(d.x - 0.3, d.y + 0.05, d.z + 0.2, d.x + 0.3, d.y + 0.35, d.z + 0.22, { col: lc, faces: F.PZ });
    } else {
      K.W.mesh(geos().cone12, mtx(d.x, d.y + 0.2, d.z, 0.35, 0.3, 0.35), [0.25, 0.26, 0.28], C.darkmetal);
      K.G.box(d.x - 0.14, d.y, d.z - 0.14, d.x + 0.14, d.y + 0.08, d.z + 0.14, { col: lc });
    }
    K.blink.push([d.x, d.y + 0.05, d.z, night ? 0xffe0b0 : 0xfff4e0, 0, 2.0, night ? 0.6 : 0.18]);
  },

  string_lights(K, d, R) {
    const L = d.w || 10, sag = d.h || 0.6;
    let [ax, az] = axisOf(d.rot);
    // pick the orientation whose ends stay over something solid (layouts disagree on the rot convention)
    const over = (dx, dz) => K.groundAt(d.x + dx * L / 2, d.z + dz * L / 2, d.y) > K.killY && K.groundAt(d.x - dx * L / 2, d.z - dz * L / 2, d.y) > K.killY;
    if (!over(ax, az) && over(-az, ax)) [ax, az] = [-az, ax];
    // hang them high: the lowest bulb stays >= 3.6 m above the roof (out of the aim line)
    const gnd = K.groundAt(d.x, d.z, d.y);
    const lift = gnd > K.killY ? Math.max(0, gnd + 3.6 - (d.y - sag)) : 0;
    const n = Math.max(4, Math.round(L / 1.1));
    const cols = K.themeKey === 'neon' ? [0xffd080, 0x7ff7ff, 0xff7fd0, 0xfff0c0] : K.T.night > 0.3 ? [0xffc070, 0xffe0a0] : [0xa89870, 0x9a8060];
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = (t - 0.5) * L;
      const p = [d.x + ax * u, d.y + lift - sag * 4 * t * (1 - t), d.z + az * u];
      K.blink.push([p[0], p[1] - 0.06, p[2], cols[k % cols.length], 0, 0.45, K.T.night > 0.3 ? 0.38 : 0.2]);
      if (prev && K.D.props >= 1) tube(K.W, prev, p, 0.008, [0.15, 0.15, 0.15]);
      prev = p;
    }

  },
};

function W_pole(K, x, y0, z, y1, col, r = 0.06) { K.W.mesh(geos().cyl6, mtx(x, (y0 + y1) / 2, z, r, y1 - y0, r), col, C.darkmetal); }

// ------------------------------------------------------------ shared builders (attached to K by cityart)
export function installBuilders(K) {
  const G0 = geos();
  K.tree = (x, y, z, h, crown, R, variant) => {
    if (variant === 'palm') {
      const th = Math.max(h, 4.2);
      for (let k = 0; k < 4; k++) K.W.mesh(G0.cyl6, mtx(x + k * 0.05, y + th * (k + 0.5) / 4, z, 0.11 - k * 0.015, th / 4 + 0.05, 0.11 - k * 0.015, 0, 0, 0.03), [0.62, 0.5, 0.38], C.soil);
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * PI * 2 + R() * 0.4, L2 = 1.6 + R() * 0.6;
        K.W.mesh(G0.ico, mtx(x + 0.15 + Math.cos(a) * L2 * 0.5, y + th - 0.15 - 0.2 * R(), z + Math.sin(a) * L2 * 0.5, L2 * 0.55, 0.05, 0.28, 0, -a, -0.35), [0.85, 1.05, 0.7], C.foliage);
      }
      return;
    }
    const trunkH = Math.max(h * 0.6, 3.0);
    K.W.mesh(G0.cyl6, mtx(x, y + trunkH / 2, z, 0.1, trunkH, 0.1), [0.45, 0.34, 0.26], C.soil);
    const lc = K.themeKey === 'neon' ? [0.55, 0.85, 0.75] : K.themeKey === 'industrial' ? [0.8, 0.85, 0.6] : [0.95, 1.05, 0.8];
    const n = K.D.props >= 1 ? 5 : 3;
    for (let k = 0; k < n; k++) {
      const a = k / n * PI * 2 + R(), rr = crown * (0.35 + R() * 0.25);
      const px = x + Math.cos(a) * crown * 0.35 * (k ? 1 : 0), pz = z + Math.sin(a) * crown * 0.35 * (k ? 1 : 0);
      const py = y + trunkH + (k ? R() * 0.6 - 0.2 : 0.4);
      K.W.mesh(G0.ico1, mtx(px, Math.max(py, y + 3.0 + rr * 0.6), pz, rr, rr * 0.85, rr, R(), R()), mulc(lc, 0.85 + R() * 0.3), C.foliage, 0, 0, [2, 2]);
    }
  };
  K.antenna = (x, y, z, h, w, variant, R) => {
    const mc = [0.55, 0.57, 0.6];
    if (variant === 'whip') {
      K.W.mesh(G0.cyl6, mtx(x, y + h / 2, z, 0.03, h, 0.03), mc, C.darkmetal);
      K.W.box(x - 0.12, y, z - 0.12, x + 0.12, y + 0.25, z + 0.12, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
    } else if (w >= 0.45 && h > 8) {
      // three-sided lattice tower
      const r = w * 0.6, sec = 1.6;
      const pts = [0, 1, 2].map((k) => [x + Math.cos(k * 2.094) * r, z + Math.sin(k * 2.094) * r]);
      for (const p of pts) tube(K.W, [p[0], y, p[1]], [p[0], y + h, p[1]], 0.045, mc);
      if (K.D.props >= 1) for (let yy = y; yy < y + h - 0.1; yy += sec) for (let k = 0; k < 3; k++) {
        const a = pts[k], b = pts[(k + 1) % 3];
        tube(K.W, [a[0], yy, a[1]], [b[0], yy + sec, b[1]], 0.018, mc);
        tube(K.W, [a[0], yy + sec, a[1]], [b[0], yy + sec, b[1]], 0.018, mc);
      }
      // panels and dishes, all high above head height
      for (let k = 0; k < 3; k++) {
        const a = k * 2.094 + 1.047, px = x + Math.cos(a) * r * 1.1, pz = z + Math.sin(a) * r * 1.1;
        K.W.box(px - 0.12, y + h - 3.2, pz - 0.12, px + 0.12, y + h - 1.6, pz + 0.12, { col: [0.88, 0.88, 0.86], cell: C.panel });
      }
      if (K.D.anim >= 1) K.dishes.push({ x, y: y + h * 0.7, z, r: 0.9, speed: 0.35 + R() * 0.3, off: r * 1.4 });
      else K.W.mesh(G0.dish, mtx(x + r * 1.4, y + h * 0.7, z, 0.9, 0.9, 0.9, PI / 2, 0, 0), [0.9, 0.9, 0.9], C.white);
      K.W.mesh(G0.cyl6, mtx(x, y + h + 1.5, z, 0.04, 3, 0.04), mc, C.darkmetal);
      K.blink.push([x, y + h + 3.05, z, 0xff2a2a, 0.55, 1.6]);
      K.blink.push([x, y + h * 0.55, z, 0xff2a2a, 0.55, 1.2]);
    } else {
      // single pole with dish + panels above 3 m
      K.W.mesh(G0.cyl8, mtx(x, y + h / 2, z, w, h, w), mc, C.darkmetal);
      K.W.box(x - 0.1, y + h * 0.75, z - 0.45, x + 0.1, y + h * 0.75 + 1.2, z - 0.15, { col: [0.88, 0.88, 0.86], cell: C.panel });
      if (K.D.anim >= 1 && h > 5) K.dishes.push({ x, y: y + Math.max(3.2, h * 0.6), z, r: 0.55, speed: 0.4 + R() * 0.3, off: w + 0.35 });
      K.blink.push([x, y + h + 0.1, z, 0xff2a2a, 0.5, 1.3]);
    }
  };
  // tower crane: lattice mast (static, merged) + slewing jib (dynamic group)
  K.crane = (x, y, z, h, jib, rot, R) => {
    const yc = K.themeKey === 'construction' ? [0.98, 0.78, 0.12] : [0.92, 0.5, 0.15];
    const s = 2.0, hs = s / 2;
    const corners = [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]];
    if (K.D.props >= 1) {
      for (const [cx, cz] of corners) tube(K.FW, [x + cx, y, z + cz], [x + cx, y + h, z + cz], 0.09, yc, C.panel);
      for (let yy = y; yy < y + h - 0.1; yy += 2.5) for (let k = 0; k < 4; k++) {
        const a = corners[k], b = corners[(k + 1) % 4];
        tube(K.FW, [x + a[0], yy, z + a[1]], [x + b[0], yy + 2.5, z + b[1]], 0.04, yc, C.panel);
      }
    } else {
      K.FW.box(x - hs, y, z - hs, x + hs, y + h, z + hs, { col: yc, cell: C.grating, tw: 2, th: 2.5, faces: F.SIDES });
    }
    // slewing part
    const B = new Batch('world', 0);
    const L = jib, cl = jib * 0.32;
    B.box(-hs - 0.2, 0, -hs - 0.2, hs + 0.2, 1.2, hs + 0.2, { col: yc, cell: C.panel });
    B.box(-hs + 0.2, 1.2, -hs - 2.6, hs - 0.2, 3.4, -hs, { col: [0.9, 0.9, 0.88], cell: C.glasspanel, tw: 1.2, th: 1.1 });
    // jib (+x) and counter-jib (-x): triangular trusses approximated by chords + diagonals
    const chord = (a, b, r) => B.mesh(G0.cyl6, mtxSeg(a, b, r), yc, C.panel);
    chord([0, 1.2, -0.7], [L, 1.2, -0.7], 0.07); chord([0, 1.2, 0.7], [L, 1.2, 0.7], 0.07); chord([0, 2.6, 0], [L, 1.9, 0], 0.07);
    for (let a = 0; a < L - 1; a += 2.2) { chord([a, 1.2, -0.7], [a + 2.2, 2.6 - 0.7 * (a + 2.2) / L, 0], 0.035); chord([a, 1.2, 0.7], [a + 2.2, 2.6 - 0.7 * (a + 2.2) / L, 0], 0.035); }
    chord([0, 1.2, -0.6], [-cl, 1.2, -0.6], 0.08); chord([0, 1.2, 0.6], [-cl, 1.2, 0.6], 0.08);
    B.box(-cl, 0.2, -0.9, -cl + 2.6, 1.2, 0.9, { col: [0.62, 0.62, 0.6], cell: C.concrete });
    // apex + pendant lines
    chord([0, 1.2, 0], [0, 6.5, 0], 0.12);
    chord([0, 6.5, 0], [L * 0.7, 2.2, 0], 0.025); chord([0, 6.5, 0], [-cl, 1.3, 0], 0.025);
    // trolley, cable, hook block
    const tx = L * (0.45 + R() * 0.35), drop = 6 + R() * 10;
    B.box(tx - 0.5, 0.7, -0.6, tx + 0.5, 1.2, 0.6, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
    chord([tx, 0.7, 0], [tx, -drop, 0], 0.02);
    B.box(tx - 0.3, -drop - 0.6, -0.2, tx + 0.3, -drop, 0.2, { col: [0.95, 0.75, 0.1], cell: C.hazard, tw: 0.6, th: 0.6 });
    const meshes = B.build(K.worldMat);
    const g = new THREE.Group();
    for (const m of meshes) g.add(m);
    g.position.set(x, y + h, z); g.rotation.y = rot;
    g.userData.dynamic = true; g.userData.far = true;
    K.addFar(g);
    K.cranes.push({ g, speed: (R() < 0.5 ? -1 : 1) * (0.02 + R() * 0.03), base: rot, amp: 0.6 + R() * 0.9, ph: R() * 10 });
    K.disposeList.push(...meshes.map((m) => m.geometry));
    K.blink.push([x, y + h + 6.6, z, 0xff2a2a, 0.5, 1.8]);
    K.craneTips.push({ g, local: new THREE.Vector3(L, 1.4, 0) });
  };
}

// ------------------------------------------------------------ automatic set dressing
export function autoDecor(K, X, layout) {
  const { T, D } = K;
  const R = rng(31337);
  const night = T.night > 0.3;
  // facade neon + holo screens on playable buildings, below roof level and flush
  if (D.lvl >= 1) for (const f of K.facades) {
    const b = f.b;
    const sides = [['n', (b.x0 + b.x1) / 2, b.z0, b.x1 - b.x0, 0], ['s', (b.x0 + b.x1) / 2, b.z1, b.x1 - b.x0, PI], ['e', b.x1, (b.z0 + b.z1) / 2, b.z1 - b.z0, -PI / 2], ['w', b.x0, (b.z0 + b.z1) / 2, b.z1 - b.z0, PI / 2]];
    for (const [, x, z, len, rot] of sides) {
      const r = R();
      if (night && r < 0.35 && len > 6) {
        // vertical neon blade, 4..12 m below the roof edge
        const hh = 5 + R() * 3, y = b.h - 4 - hh / 2 - R() * 4;
        if (y - hh / 2 < f.podTop) continue;
        const [ax, az] = axisOf(rot);
        const u = (R() - 0.5) * (len - 3);
        DECOR.neon_sign(K, { x: x + ax * u, y, z: z + az * u, w: 1.3, h: hh, rot }, R);
      } else if (r < (night ? 0.55 : 0.25) && len > 10) {
        // giant facade screen far below the roof
        const sw = Math.min(len - 2, 8 + R() * 8), sh = sw * 0.5, y = b.h - 6 - sh / 2 - R() * 6;
        if (y - sh / 2 < f.podTop) continue;
        const c = faceCorners(x, y, z, sw, sh, rot, 0.06);
        const ad = (K.adIdx++) % 8;
        K.boardQuad(c[0], c[1], c[2], c[3], ad, (ad + 5) % 8, R(), night ? 1.2 : 0.9);
      }
    }
  }
  // filler roofs: billboards (night), cranes (construction / industrial), smoke stacks (industrial)
  const tops = K.fillerTops.slice().sort((a, b) => a.i - b.i);
  let cranes = 0, stacks = 0;
  const maxCr = K.themeKey === 'construction' ? 4 : K.themeKey === 'industrial' ? 2 : 0;
  for (const t of tops) {
    const w = t.x1 - t.x0, d = t.z1 - t.z0;
    const r = t.R();
    if (cranes < maxCr && r < 0.35 && w > 12 && d > 12) {
      cranes++;
      K.crane((t.x0 + t.x1) / 2, t.h, (t.z0 + t.z1) / 2, 18 + t.R() * 26, 26 + t.R() * 14, t.R() * PI * 2, t.R);
      continue;
    }
    if (K.themeKey === 'industrial' && stacks < 5 && r < 0.6) {
      stacks++;
      const sx = t.x0 + 3 + t.R() * (w - 6), sz = t.z0 + 3 + t.R() * (d - 6), sh = 14 + t.R() * 20, sr = 1.2 + t.R() * 0.8;
      K.FW.mesh(geos().cyl12, mtx(sx, t.h + sh / 2, sz, sr, sh, sr), [0.62, 0.42, 0.32], C.brick, 0, 0, [6, sh / 2]);
      K.FW.mesh(geos().cyl12, mtx(sx, t.h + sh - 0.6, sz, sr * 1.1, 1.2, sr * 1.1), [0.3, 0.3, 0.3], C.darkmetal);
      K.smoke.push([sx, t.h + sh, sz]);
      K.blink.push([sx, t.h + sh + 0.3, sz, 0xff2a2a, 0.45, 1.5]);
      continue;
    }
    if ((night || r > 0.7) && r < 0.85 && w > 10) {
      // rooftop billboard on a filler, facing the arena
      const cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2;
      const ax = K.center.x - cx, az = K.center.z - cz;
      const rot = Math.abs(ax) > Math.abs(az) ? (ax > 0 ? -PI / 2 : PI / 2) : (az > 0 ? PI : 0);
      const bw = Math.min(w, d) * 0.8, bh = bw * 0.45, by = t.h + 2.5 + bh / 2;
      const c = faceCorners(cx, by, cz, bw, bh, rot, 0);
      const ad = (K.adIdx++) % 8;
      K.boardQuad(c[0], c[1], c[2], c[3], ad, (ad + 1) % 8, t.R(), night ? 1.3 : 0.95);
      const bc = faceCorners(cx, by, cz, bw + 0.3, bh + 0.3, rot + PI, 0.05);
      K.FW.quad(bc[0], bc[1], bc[2], bc[3], [Math.sin(rot), 0, Math.cos(rot)], [0, 0, 1, 1], [0.18, 0.18, 0.2], C.darkmetal);
      for (const s of [-0.3, 0.3]) { const [axx, azz] = axisOf(rot); K.FW.box(cx + axx * bw * s - 0.15, t.h, cz + azz * bw * s - 0.15, cx + axx * bw * s + 0.15, by - bh / 2, cz + azz * bw * s + 0.15, { col: [0.25, 0.25, 0.27], cell: C.darkmetal }); }
    }
  }
  // tower cranes near the arena for construction maps (tall, all non-colliding parts high up)
}

// ------------------------------------------------------------ elevated train line (medium+)
export function makeTrain(K, bounds) {
  const { T } = K;
  const cx = (bounds.x0 + bounds.x1) / 2;
  const zLine = bounds.z0 - 52; // north of the arena, unreachable
  const yT = -22;
  const len = 900;
  // track (static, far group)
  K.FW.box(cx - len / 2, yT - 1.2, zLine - 2.2, cx + len / 2, yT - 0.2, zLine + 2.2, { col: [0.55, 0.56, 0.58], cell: C.concrete, tw: 3, th: 1 });
  K.FW.box(cx - len / 2, yT - 0.2, zLine - 1.6, cx + len / 2, yT, zLine - 1.3, { col: [0.4, 0.42, 0.45], cell: C.darkmetal });
  K.FW.box(cx - len / 2, yT - 0.2, zLine + 1.3, cx + len / 2, yT, zLine + 1.6, { col: [0.4, 0.42, 0.45], cell: C.darkmetal });
  for (let x = cx - len / 2; x < cx + len / 2; x += 28) K.FW.box(x - 0.8, -60, zLine - 0.8, x + 0.8, yT - 1.2, zLine + 0.8, { col: [0.5, 0.5, 0.52], cell: C.concwall, tw: 2, th: 2, faces: F.SIDES });
  if (T.night > 0.3) K.FG.box(cx - len / 2, yT - 1.0, zLine + 2.2, cx + len / 2, yT - 0.85, zLine + 2.25, { col: mulc(rgb(T.neon[0]), 1.4), faces: F.PZ });
  // train cars
  const B = new Batch('world', 0);
  const cars = 5, cl = 14, gap = 0.8;
  const body = K.themeKey === 'neon' ? [0.75, 0.78, 0.85] : [0.88, 0.88, 0.86];
  for (let k = 0; k < cars; k++) {
    const x0 = k * (cl + gap), x1 = x0 + cl;
    B.box(x0, 0.2, -1.4, x1, 3.2, 1.4, { col: body, cell: C.panel, tw: 2, th: 3 });
    B.box(x0 + 0.5, 1.4, -1.42, x1 - 0.5, 2.5, -1.401, { col: [1, 1, 1], cell: C.glasspanel, tw: 1.5, th: 1.1, mode: T.night > 0.3 ? 2 : 0, faces: F.NZ });
    B.box(x0 + 0.5, 1.4, 1.401, x1 - 0.5, 2.5, 1.42, { col: [1, 0.95, 0.8], cell: C.glasspanel, tw: 1.5, th: 1.1, mode: T.night > 0.3 ? 2 : 0, faces: F.PZ });
    B.box(x0, 0.6, -1.43, x1, 0.75, 1.43, { col: rgb(T.neon[1]), cell: C.white, mode: 2, faces: F.PZ | F.NZ });
  }
  const meshes = B.build(K.worldMat);
  const g = new THREE.Group();
  for (const m of meshes) g.add(m);
  g.position.set(cx - len / 2, yT, zLine);
  g.userData.dynamic = true; g.userData.far = true;
  K.addFar(g);
  K.disposeList.push(...meshes.map((m) => m.geometry));
  K.train = { g, x0: cx - len / 2 - 80, x1: cx + len / 2 + 80, speed: 24, len: cars * (cl + gap) };
}
