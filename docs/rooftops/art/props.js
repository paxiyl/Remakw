// Rooftop props: one renderer per collider `kind`. Every prop's silhouette fills its
// collision box; anything outside the box is either thin (legs, rails, poles),
// flush (< 3 cm), below the box, or high above head height.
import { C } from './atlas.js';
import { F, rgb, mulc, mixc, geos, mtx, mtxSeg, rng } from './util.js';

const PI = Math.PI;
const sz = (s) => [s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0];
const tintOf = (s, c) => (s.color !== undefined ? mixc(c, rgb(s.color), 0.6) : c);

// thin tube between two points (world batch)
function tube(W, a, b, r, col, cell = C.darkmetal, g) { W.mesh(g || geos().cyl6, mtxSeg(a, b, r), col, cell); }

// ------------------------------------------------------------ dispatcher
export function prop(K, s, i) {
  const fn = KINDS[s.kind] || KINDS.generic;
  fn(K, s, rng(5000 + i * 977));
}

const KINDS = {
  ac(K, s, R) {
    const { W, D } = K;
    const [w, h, d] = sz(s);
    const body = tintOf(s, K.themeKey === 'neon' ? [0.62, 0.66, 0.74] : [0.82, 0.83, 0.8]);
    // skid + body
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.14, s.z1, { col: [0.28, 0.29, 0.3], cell: C.darkmetal, faces: F.SIDES });
    W.box(s.x0, s.y0 + 0.14, s.z0, s.x1, s.y1, s.z1, { col: body, cell: C.panel, tw: 1.1, th: 1.1, faces: F.SIDES });
    // louvred side panels (flush)
    const inset = 0.12, e = 0.006;
    if (h > 0.6) {
      const lc = mulc(body, 0.95);
      W.box(s.x0 + inset, s.y0 + 0.3, s.z1, s.x1 - inset, s.y1 - 0.15, s.z1 + e, { col: lc, cell: C.louvre, tw: 0.8, th: 0.8, faces: F.PZ });
      W.box(s.x0 + inset, s.y0 + 0.3, s.z0 - e, s.x1 - inset, s.y1 - 0.15, s.z0, { col: lc, cell: C.louvre, tw: 0.8, th: 0.8, faces: F.NZ });
    }
    // top: fan grills
    const along = w >= d, L = along ? w : d, S = along ? d : w;
    const n = Math.max(1, Math.round(L / S));
    for (let k = 0; k < n; k++) {
      const a0 = (along ? s.x0 : s.z0) + L * k / n, a1 = a0 + L / n;
      const fs = Math.min(L / n, S);
      const ca = (a0 + a1) / 2, cb = along ? (s.z0 + s.z1) / 2 : (s.x0 + s.x1) / 2;
      const [qx0, qz0, qx1, qz1] = along ? [a0, s.z0, a1, s.z1] : [s.x0, a0, s.x1, a1];
      W.flat(qx0, qz0, qx1, qz1, s.y1, body, C.panel, 1.1, 1.1);
      const fx = along ? ca : cb, fz = along ? cb : ca;
      W.quad([fx - fs * 0.48, s.y1 + 0.004, fz + fs * 0.48], [fx + fs * 0.48, s.y1 + 0.004, fz + fs * 0.48], [fx + fs * 0.48, s.y1 + 0.004, fz - fs * 0.48], [fx - fs * 0.48, s.y1 + 0.004, fz - fs * 0.48], [0, 1, 0], [0, 0, 1, 1], [1, 1, 1], C.fan);
      if (D.anim >= 1) K.fans.push({ x: fx, y: s.y1 + 0.03, z: fz, r: fs * 0.4, ax: 'y', speed: 9 + R() * 5 });
    }
    // refrigerant pipes dropping to the roof
    if (D.props >= 2) {
      const px = s.x1 + 0.05, pz = s.z0 + 0.3;
      tube(W, [px, s.y0, pz], [px, s.y0 + h * 0.6, pz], 0.035, [0.75, 0.55, 0.35], C.rust);
    }
  },

  vent(K, s, R) {
    const { W } = K;
    const [w, h, d] = sz(s);
    if (s.variant === 'stack' || s.variant === 'chimney' || h > Math.max(w, d) * 1.8) {
      // round exhaust stack: square plinth + cylinder filling the box, dark rim, warning band
      const G0 = geos(), cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, r = Math.min(w, d) / 2 * 1.06;
      const brick = s.variant === 'chimney';
      W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + Math.min(0.8, h * 0.2), s.z1, { col: [0.45, 0.46, 0.48], cell: C.concwall, faces: F.SIDES | F.PY });
      W.mesh(G0.cyl16, mtx(cx, (s.y0 + s.y1) / 2, cz, r * 0.92, h, r * 0.92), brick ? [0.85, 0.75, 0.7] : [0.66, 0.6, 0.55], brick ? C.brick : C.rust, 0, 0, [4, h / 1.5]);
      W.mesh(G0.cyl16, mtx(cx, s.y1 - 0.25, cz, r, 0.5, r), [0.25, 0.25, 0.26], C.darkmetal);
      W.mesh(G0.cyl16, mtx(cx, s.y0 + h * 0.62, cz, r * 0.94, 0.4, r * 0.94), [1, 1, 1], C.hazard, 0, 0, [4, 1]);
      K.blink.push([cx, s.y1 + 0.2, cz, 0xff2a2a, 0.5, 1.2]);
      if (K.D.lvl >= 1) K.smoke.push([cx, s.y1, cz, 0.35]);
      return;
    }
    const c = tintOf(s, [0.7, 0.72, 0.74]);
    W.box(s.x0 + 0.04, s.y0, s.z0 + 0.04, s.x1 - 0.04, s.y1 - 0.18, s.z1 - 0.04, { col: c, cell: C.louvre, tw: 0.7, th: 0.7, faces: F.SIDES });
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.12, s.z1, { col: [0.35, 0.36, 0.38], cell: C.darkmetal, faces: F.SIDES });
    W.box(s.x0, s.y1 - 0.18, s.z0, s.x1, s.y1, s.z1, { col: mulc(c, 0.8), cell: C.panel, faces: F.SIDES | F.PY | F.NY });
    if (Math.min(w, d) > 0.9) {
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, r = Math.min(w, d) * 0.38;
      K.W.quad([cx - r, s.y1 + 0.004, cz + r], [cx + r, s.y1 + 0.004, cz + r], [cx + r, s.y1 + 0.004, cz - r], [cx - r, s.y1 + 0.004, cz - r], [0, 1, 0], [0, 0, 1, 1], [1, 1, 1], C.fan);
      if (K.D.anim >= 1) K.fans.push({ x: cx, y: s.y1 + 0.03, z: cz, r: r * 0.85, ax: 'y', speed: 4 + R() * 4 });
    }
  },

  watertower(K, s, R) {
    const { W, G, T } = K;
    const G0 = geos();
    const [w, h, d] = sz(s);
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, r = Math.min(w, d) / 2 * 1.04;
    const wood = K.themeKey === 'gardens' || K.themeKey === 'construction';
    const tc = tintOf(s, wood ? [0.62, 0.46, 0.32] : K.themeKey === 'neon' ? [0.45, 0.48, 0.58] : [0.6, 0.5, 0.42]);
    W.mesh(G0.cyl16, mtx(cx, (s.y0 + s.y1) / 2, cz, r, h, r), tc, wood ? C.container : C.corrug, 0, 0, [Math.round(r * 4), Math.max(1, h / 2)]);
    // square cradle at the base fills the box corners
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.2, s.z1, { col: [0.3, 0.3, 0.32], cell: C.darkmetal, faces: F.ALL });
    // steel hoops
    for (let k = 1; k <= 3; k++) W.mesh(G0.torus, mtx(cx, s.y0 + h * k / 4, cz, r * 1.01, r * 1.01, r * 1.01, PI / 2), [0.25, 0.25, 0.27], C.darkmetal);
    // flat roof with rim + hatch
    W.box(s.x0 + 0.05, s.y1 - 0.08, s.z0 + 0.05, s.x1 - 0.05, s.y1, s.z1 - 0.05, { col: mulc(tc, 0.8), cell: C.steel, faces: F.PY | F.SIDES, top: C.steel, colTop: [0.7, 0.72, 0.74] });
    // legs to whatever is below
    const g = K.groundAt(cx, cz, s.y0);
    if (s.y0 - g > 0.3) {
      const lo = r * 0.68;
      for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = cx + lx * lo, z = cz + lz * lo;
        W.box(x - 0.09, g, z - 0.09, x + 0.09, s.y0, z + 0.09, { col: [0.32, 0.32, 0.34], cell: C.darkmetal, faces: F.SIDES });
      }
      if (s.y0 - g > 1.2) {
        tube(W, [cx - lo, g + 0.3, cz - lo], [cx + lo, s.y0 - 0.1, cz - lo], 0.03, [0.32, 0.32, 0.34]);
        tube(W, [cx + lo, g + 0.3, cz + lo], [cx - lo, s.y0 - 0.1, cz + lo], 0.03, [0.32, 0.32, 0.34]);
      }
    }
    // ladder
    const lx = cx + r + 0.04;
    tube(W, [lx, s.y0, cz - 0.2], [lx, s.y1 + 0.6, cz - 0.2], 0.025, [0.5, 0.5, 0.52]);
    tube(W, [lx, s.y0, cz + 0.2], [lx, s.y1 + 0.6, cz + 0.2], 0.025, [0.5, 0.5, 0.52]);
    if (T.night > 0.3) G.box(cx - r * 0.72, s.y1 - 0.5, cz - r * 0.72 - 0.02, cx + r * 0.72, s.y1 - 0.42, cz - r * 0.72, { col: mulc(K.pal.trim, 1.2), faces: F.NZ });
  },

  billboard(K, s, R) {
    const { W, G, T } = K;
    const [w, h, d] = sz(s);
    const alongX = w >= d;
    const thick = alongX ? d : w;
    const fc = [0.2, 0.21, 0.23];
    // body + frame
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: fc, cell: C.darkmetal, faces: F.ALL });
    const fr = Math.min(0.18, h * 0.06);
    const ad = (K.adIdx++) % 8;
    const nb = Math.max(1, Math.round((alongX ? w : d) / h / 2));
    // ad faces on both big sides
    for (const sgn of [1, -1]) {
      for (let k = 0; k < nb; k++) {
        const a0 = (alongX ? s.x0 : s.z0) + fr + ((alongX ? w : d) - 2 * fr) * k / nb, a1 = a0 + ((alongX ? w : d) - 2 * fr) / nb - (k < nb - 1 ? 0.06 : 0);
        const y0 = s.y0 + fr, y1 = s.y1 - fr;
        const o = 0.012;
        if (alongX) {
          const z = sgn > 0 ? s.z1 + o : s.z0 - o;
          if (sgn > 0) K.boardQuad([a0, y0, z], [a1, y0, z], [a1, y1, z], [a0, y1, z], ad + k, ad + k + 3, R(), 1);
          else K.boardQuad([a1, y0, z], [a0, y0, z], [a0, y1, z], [a1, y1, z], ad + k + 5, ad + k + 1, R(), 1);
        } else {
          const x = sgn > 0 ? s.x1 + o : s.x0 - o;
          if (sgn > 0) K.boardQuad([x, y0, a1], [x, y0, a0], [x, y1, a0], [x, y1, a1], ad + k, ad + k + 3, R(), 1);
          else K.boardQuad([x, y0, a0], [x, y0, a1], [x, y1, a1], [x, y1, a0], ad + k + 5, ad + k + 1, R(), 1);
        }
      }
    }
    // supports below a raised board
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    const g = K.groundAt(cx, cz, s.y0);
    if (s.y0 - g > 0.3) {
      for (const t of [0.22, 0.78]) {
        const px = alongX ? s.x0 + w * t : cx, pz = alongX ? cz : s.z0 + d * t;
        const hw = Math.min(0.16, thick / 2);
        W.box(px - hw, g, pz - hw, px + hw, s.y0, pz + hw, { col: [0.3, 0.31, 0.33], cell: C.darkmetal, faces: F.SIDES });
      }
    }
    // top lamp bar (above the board: never at body height on a walkable roof)
    if (T.night > 0.2 || K.D.props >= 2) {
      const n = Math.max(2, Math.round((alongX ? w : d) / 3));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const px = alongX ? s.x0 + w * t : cx, pz = alongX ? cz : s.z0 + d * t;
        W.box(px - 0.04, s.y1, pz - 0.04, px + 0.04, s.y1 + 0.35, pz + 0.04, { col: fc, cell: C.darkmetal, faces: F.SIDES });
        G.box(px - 0.12, s.y1 + 0.35, pz - 0.06, px + 0.12, s.y1 + 0.42, pz + 0.06, { col: [1.1, 1.05, 0.95] });
      }
    }
  },

  skylight(K, s, R) {
    const { W, GL, G, T } = K;
    const [w, h, d] = sz(s);
    const curb = Math.min(0.25, h * 0.35);
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + curb, s.z1, { col: K.pal.parapet, cell: C.concwall, faces: F.SIDES });
    GL.box(s.x0 + 0.03, s.y0 + curb, s.z0 + 0.03, s.x1 - 0.03, s.y1 - 0.02, s.z1 - 0.03, { col: rgb(K.themeKey === 'gardens' ? 0x9fd8d0 : 0x7fa8d8), faces: F.SIDES | F.PY });
    const fc = [0.78, 0.8, 0.84];
    const t = 0.05;
    // frame: perimeter + grid
    W.box(s.x0, s.y1 - t, s.z0, s.x1, s.y1, s.z0 + t, { col: fc, cell: C.white }); W.box(s.x0, s.y1 - t, s.z1 - t, s.x1, s.y1, s.z1, { col: fc, cell: C.white });
    W.box(s.x0, s.y1 - t, s.z0, s.x0 + t, s.y1, s.z1, { col: fc, cell: C.white }); W.box(s.x1 - t, s.y1 - t, s.z0, s.x1, s.y1, s.z1, { col: fc, cell: C.white });
    const nx = Math.max(1, Math.round(w / 1.2)), nz = Math.max(1, Math.round(d / 1.2));
    for (let k = 1; k < nx; k++) { const x = s.x0 + w * k / nx; W.box(x - t / 2, s.y1 - t, s.z0, x + t / 2, s.y1, s.z1, { col: fc, cell: C.white, faces: F.PY | F.PX | F.NX }); W.box(x - t / 2, s.y0 + curb, s.z1 - t, x + t / 2, s.y1, s.z1, { col: fc, cell: C.white, faces: F.PZ }); W.box(x - t / 2, s.y0 + curb, s.z0, x + t / 2, s.y1, s.z0 + t, { col: fc, cell: C.white, faces: F.NZ }); }
    for (let k = 1; k < nz; k++) { const z = s.z0 + d * k / nz; W.box(s.x0, s.y1 - t, z - t / 2, s.x1, s.y1, z + t / 2, { col: fc, cell: C.white, faces: F.PY | F.PZ | F.NZ }); }
    for (const x of [s.x0, s.x1 - t]) for (const z of [s.z0, s.z1 - t]) W.box(x, s.y0 + curb, z, x + t, s.y1, z + t, { col: fc, cell: C.white, faces: F.SIDES });
    // interior light (seen through the glass)
    const lc = T.night > 0.3 ? [0.62, 0.5, 0.36] : [0.4, 0.44, 0.46];
    G.flat(s.x0 + 0.1, s.z0 + 0.1, s.x1 - 0.1, s.z1 - 0.1, s.y0 + curb + 0.01, lc);
  },

  bridge(K, s, R) { deck(K, s, R, false); },
  walkway(K, s, R) { deck(K, s, R, true); },

  platform(K, s, R) {
    const { W, T } = K;
    const [w, h, d] = sz(s);
    if (s.variant === 'pool_deck' || s.variant === 'dive_tower') {
      const dive = s.variant === 'dive_tower';
      W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: dive ? [0.92, 0.93, 0.94] : [0.95, 0.97, 0.98], cell: dive ? C.concrete : C.pooltile, tw: 0.8, th: 0.8, faces: F.SIDES, top: C.tiles, colTop: mulc(K.pal.roof, 1.0), ttw: 1.2 });
      W.flat(s.x0, s.z0, s.x1, s.z1, s.y1, mulc(K.pal.roof, 1.0), C.tiles, 1.2, 1.2);
      if (!dive) W.box(s.x0 - 0.005, s.y1 - 0.1, s.z0 - 0.005, s.x1 + 0.005, s.y1, s.z1 + 0.005, { col: [0.98, 0.98, 0.96], cell: C.stone, faces: F.SIDES });
      else W.box(s.x0 - 0.005, s.y1 - 0.25, s.z0 - 0.005, s.x1 + 0.005, s.y1 - 0.1, s.z1 + 0.005, { col: [0.2, 0.55, 0.75], cell: C.white, faces: F.SIDES });
      return;
    }
    const top = Math.min(0.3, h);
    const mc = tintOf(s, [0.42, 0.44, 0.47]);
    W.box(s.x0, s.y1 - top, s.z0, s.x1, s.y1, s.z1, { col: mc, cell: C.hazard, tw: 1.0, th: 0.3, ay: s.y1 - top, faces: F.SIDES | F.NY | F.PY, top: s.variant === 'helipad' ? C.asphalt : C.steel, colTop: s.variant === 'helipad' ? [0.95, 0.95, 0.95] : mulc(K.pal.roof, 1.05), ttw: 1.6, modeTop: T.wet > 0.05 ? 3 : 0 });
    if (s.variant === 'helipad') {
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, r = Math.min(w, d) * 0.4;
      W.mesh(geos().ring, mtx(cx, s.y1 + 0.008, cz, r, 1, r), T.night > 0.3 ? mulc(K.pal.trim, 1.1) : [0.95, 0.85, 0.2], C.white);
      const bar = r * 0.14, hw = r * 0.48, hh = r * 0.6;
      W.flat(cx - hw, cz - hh, cx - hw + bar, cz + hh, s.y1 + 0.009, [0.95, 0.95, 0.95], C.white);
      W.flat(cx + hw - bar, cz - hh, cx + hw, cz + hh, s.y1 + 0.009, [0.95, 0.95, 0.95], C.white);
      W.flat(cx - hw + bar, cz - bar / 2, cx + hw - bar, cz + bar / 2, s.y1 + 0.009, [0.95, 0.95, 0.95], C.white);
    }
    // body / legs below the deck
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    const g = K.groundAt(cx, cz, s.y0 + 0.01);
    if (h - top > 0.05) {
      if (h > 1.4) {
        // open frame look but still reading as solid: dark panelled sides with braces
        W.box(s.x0 + 0.05, s.y0, s.z0 + 0.05, s.x1 - 0.05, s.y1 - top, s.z1 - 0.05, { col: [0.3, 0.31, 0.34], cell: C.grating, tw: 1.2, th: 1.2, faces: F.SIDES });
        for (const [x, z] of [[s.x0, s.z0], [s.x1 - 0.2, s.z0], [s.x0, s.z1 - 0.2], [s.x1 - 0.2, s.z1 - 0.2]]) W.box(x, s.y0, z, x + 0.2, s.y1 - top, z + 0.2, { col: [0.5, 0.52, 0.55], cell: C.panel, faces: F.SIDES });
      } else W.box(s.x0, s.y0, s.z0, s.x1, s.y1 - top, s.z1, { col: [0.32, 0.33, 0.36], cell: C.darkmetal, faces: F.SIDES });
    }
    if (s.y0 - g > 0.3) {
      for (const [x, z] of [[s.x0 + 0.2, s.z0 + 0.2], [s.x1 - 0.2, s.z0 + 0.2], [s.x0 + 0.2, s.z1 - 0.2], [s.x1 - 0.2, s.z1 - 0.2]]) W.box(x - 0.1, g, z - 0.1, x + 0.1, s.y0, z + 0.1, { col: [0.32, 0.33, 0.36], cell: C.darkmetal, faces: F.SIDES });
    }
  },

  wall(K, s, R) {
    const { W, G, T } = K;
    const tk = K.themeKey;
    if (tk === 'gardens') {
      W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.35, s.z1, { col: [0.85, 0.82, 0.76], cell: C.stone, faces: F.SIDES });
      W.box(s.x0, s.y0 + 0.35, s.z0, s.x1, s.y1, s.z1, { col: [0.9, 1, 0.85], cell: C.foliage, tw: 1.2, th: 1.2, faces: F.SIDES | F.PY });
      return;
    }
    const wc = tintOf(s, tk === 'industrial' ? [1, 1, 1] : [0.88, 0.88, 0.9]);
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1 - 0.08, s.z1, { col: wc, cell: tk === 'industrial' ? C.brick : C.concwall, tw: 1.8, th: 1.8, faces: F.SIDES });
    W.box(s.x0 - 0.02, s.y1 - 0.08, s.z0 - 0.02, s.x1 + 0.02, s.y1, s.z1 + 0.02, { col: K.pal.cap, cell: C.stone, faces: F.SIDES | F.PY });
    if (tk === 'construction') W.box(s.x0 - 0.005, s.y0, s.z0 - 0.005, s.x1 + 0.005, s.y0 + 0.25, s.z1 + 0.005, { col: [1, 1, 1], cell: C.hazard, tw: 0.8, th: 0.25, ay: s.y0, faces: F.SIDES });
    if (T.night > 0.3) G.box(s.x0 - 0.01, s.y1 - 0.14, s.z0 - 0.01, s.x1 + 0.01, s.y1 - 0.1, s.z1 + 0.01, { col: mulc(K.pal.trim, 1.2), faces: F.SIDES });
  },

  crate(K, s, R) {
    const { W } = K;
    const [w, h, d] = sz(s);
    if (s.variant === 'barrier') {
      // concrete jersey barrier with hazard band
      W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: [0.82, 0.8, 0.76], cell: C.concrete, tw: 1.5, th: 1.5, faces: F.SIDES | F.PY });
      W.box(s.x0 - 0.005, s.y1 - 0.3, s.z0 - 0.005, s.x1 + 0.005, s.y1 - 0.12, s.z1 + 0.005, { col: [1, 1, 1], cell: C.hazard, tw: 0.6, th: 0.18, ay: s.y1 - 0.3, faces: F.SIDES });
      return;
    }
    if (s.variant === 'lounger') {
      W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + h * 0.55, s.z1, { col: [0.85, 0.86, 0.88], cell: C.panel, faces: F.SIDES });
      W.box(s.x0, s.y0 + h * 0.55, s.z0, s.x1, s.y1, s.z1, { col: [0.92, 0.85, 0.75], cell: C.deck, tw: 0.8, th: 0.8, faces: F.SIDES | F.PY, ttw: 0.8 });
      W.flat(s.x0 + 0.1, s.z0 + 0.08, s.x0 + (s.x1 - s.x0) * 0.7, s.z1 - 0.08, s.y1 + 0.004, [0.2, 0.62, 0.7], C.white);
      return;
    }
    const metal = K.themeKey === 'industrial' || K.themeKey === 'neon';
    const n = h > Math.max(w, d) * 1.3 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const y0 = s.y0 + h * k / n, y1 = s.y0 + h * (k + 1) / n;
      const c = tintOf(s, metal ? [0.55 + R() * 0.2, 0.6, 0.66] : [1, 1, 1]);
      W.box(s.x0, y0, s.z0, s.x1, y1, s.z1, { col: c, cell: metal ? C.panel : C.crate, tw: Math.max(w, d), th: y1 - y0, ay: y0, faces: F.SIDES | F.PY, ttw: Math.max(w, d), fit: true });
    }
  },

  tank(K, s, R) {
    const { W } = K;
    const G0 = geos();
    const [w, h, d] = sz(s);
    if (s.variant === 'fountain') {
      W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: [0.92, 0.9, 0.86], cell: C.stone, faces: F.SIDES, top: C.tiles });
      W.box(s.x0, s.y1 - 0.06, s.z0, s.x1, s.y1, s.z1, { col: [0.98, 0.97, 0.95], cell: C.stone, faces: F.SIDES });
      K.WA.flat(s.x0 + 0.25, s.z0 + 0.25, s.x1 - 0.25, s.z1 - 0.25, s.y1 + 0.005, [1, 1, 1]);
      W.box(s.x0, s.y1 - 0.02, s.z0, s.x1, s.y1 + 0.004, s.z0 + 0.25, { col: [0.98, 0.97, 0.95], cell: C.stone, faces: F.PY });
      W.box(s.x0, s.y1 - 0.02, s.z1 - 0.25, s.x1, s.y1 + 0.004, s.z1, { col: [0.98, 0.97, 0.95], cell: C.stone, faces: F.PY });
      W.box(s.x0, s.y1 - 0.02, s.z0 + 0.25, s.x0 + 0.25, s.y1 + 0.004, s.z1 - 0.25, { col: [0.98, 0.97, 0.95], cell: C.stone, faces: F.PY });
      W.box(s.x1 - 0.25, s.y1 - 0.02, s.z0 + 0.25, s.x1, s.y1 + 0.004, s.z1 - 0.25, { col: [0.98, 0.97, 0.95], cell: C.stone, faces: F.PY });
      return;
    }
    const tc = tintOf(s, K.themeKey === 'industrial' ? [0.75, 0.68, 0.55] : [0.86, 0.87, 0.88]);
    const L = Math.max(w, d);
    if (L > h * 1.4) {
      const alongX = w >= d, r = Math.min(alongX ? d : w, h) / 2 * 1.05;
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, cy = s.y1 - r / 1.05;
      W.mesh(G0.cyl16, mtx(cx, cy, cz, r, L - 0.1, r, alongX ? 0 : PI / 2, 0, alongX ? PI / 2 : 0), tc, C.panel, 0, 0, [3, 2]);
      // saddles fill the bottom of the box
      for (const t of [0.2, 0.8]) {
        const a = (alongX ? s.x0 : s.z0) + L * t;
        if (alongX) W.box(a - 0.15, s.y0, s.z0, a + 0.15, cy, s.z1, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
        else W.box(s.x0, s.y0, a - 0.15, s.x1, cy, a + 0.15, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
      }
      W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.12, s.z1, { col: [0.3, 0.3, 0.32], cell: C.darkmetal, faces: F.SIDES | F.PY });
    } else {
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, r = Math.min(w, d) / 2 * 1.04;
      W.mesh(G0.cyl16, mtx(cx, (s.y0 + s.y1) / 2, cz, r, h, r), tc, C.panel, 0, 0, [4, Math.max(1, h)]);
      W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.2, s.z1, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
      W.mesh(G0.torus, mtx(cx, s.y1 - 0.05, cz, r, r, r, PI / 2), [0.4, 0.4, 0.42], C.darkmetal);
      W.box(cx - r * 0.5, s.y0 + h * 0.4, cz + r * 0.88, cx + r * 0.5, s.y0 + h * 0.6, cz + r * 1.02, { col: [1, 1, 1], cell: C.hazard, tw: 0.6, th: 0.3, faces: F.PZ });
    }
  },

  greenhouse(K, s, R) {
    const { W, GL, G, T } = K;
    const [w, h, d] = sz(s);
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.35, s.z1, { col: [0.86, 0.84, 0.8], cell: C.stone, faces: F.SIDES });
    GL.box(s.x0 + 0.02, s.y0 + 0.35, s.z0 + 0.02, s.x1 - 0.02, s.y1, s.z1 - 0.02, { col: [0.7, 0.95, 0.85], faces: F.SIDES | F.PY });
    const fc = [0.95, 0.96, 0.96], t = 0.06;
    const nx = Math.max(1, Math.round(w / 1.0)), nz = Math.max(1, Math.round(d / 1.0));
    for (let k = 0; k <= nx; k++) { const x = Math.min(s.x1 - t, s.x0 + w * k / nx - (k ? t : 0)); for (const z of [s.z0, s.z1 - t]) W.box(x, s.y0 + 0.35, z, x + t, s.y1, z + t, { col: fc, cell: C.white, faces: F.SIDES }); W.box(x, s.y1 - t, s.z0, x + t, s.y1, s.z1, { col: fc, cell: C.white, faces: F.PY | F.PX | F.NX }); }
    for (let k = 1; k < nz; k++) { const z = s.z0 + d * k / nz; for (const x of [s.x0, s.x1 - t]) W.box(x, s.y0 + 0.35, z, x + t, s.y1, z + t, { col: fc, cell: C.white, faces: F.SIDES }); }
    for (const z of [s.z0, s.z1 - t]) W.box(s.x0, s.y0 + h * 0.55, z, s.x1, s.y0 + h * 0.55 + t, z + t, { col: fc, cell: C.white, faces: F.SIDES });
    // plants inside
    const G0 = geos();
    for (let k = 0; k < Math.min(10, Math.round(w * d / 2)); k++) {
      const px = s.x0 + 0.4 + R() * (w - 0.8), pz = s.z0 + 0.4 + R() * (d - 0.8), pr = 0.25 + R() * 0.3;
      W.mesh(G0.ico, mtx(px, s.y0 + 0.35 + pr * 0.8, pz, pr, pr * (1 + R()), pr), [0.8 + R() * 0.3, 1, 0.8], C.foliage);
    }
    if (T.night > 0.2) G.box(s.x0 + 0.2, s.y1 - 0.2, (s.z0 + s.z1) / 2 - 0.04, s.x1 - 0.2, s.y1 - 0.14, (s.z0 + s.z1) / 2 + 0.04, { col: [1.3, 0.6, 1.2] });
  },

  planter(K, s, R) {
    const { W, D } = K;
    const G0 = geos();
    const [w, h, d] = sz(s);
    const tk = K.themeKey;
    if (s.variant === 'hedge') {
      W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.3, s.z1, { col: [0.88, 0.85, 0.78], cell: C.stone, faces: F.SIDES });
      W.box(s.x0, s.y0 + 0.3, s.z0, s.x1, s.y1, s.z1, { col: tk === 'neon' ? [0.6, 0.85, 0.75] : [0.9, 1.05, 0.8], cell: C.foliage, tw: 1.0, th: 1.0, faces: F.SIDES | F.PY, ttw: 1.0 });
      return;
    }
    const wood = tk === 'gardens' || R() < 0.4;
    const pc = wood ? [0.85, 0.75, 0.62] : mulc(K.pal.cap, 0.9);
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: pc, cell: wood ? C.deck : C.stone, tw: 1.2, th: 1.2, faces: F.SIDES });
    const rim = 0.09;
    W.box(s.x0, s.y1 - 0.04, s.z0, s.x1, s.y1, s.z0 + rim, { col: mulc(pc, 1.1), cell: C.stone, faces: F.PY }); W.box(s.x0, s.y1 - 0.04, s.z1 - rim, s.x1, s.y1, s.z1, { col: mulc(pc, 1.1), cell: C.stone, faces: F.PY });
    W.box(s.x0, s.y1 - 0.04, s.z0 + rim, s.x0 + rim, s.y1, s.z1 - rim, { col: mulc(pc, 1.1), cell: C.stone, faces: F.PY }); W.box(s.x1 - rim, s.y1 - 0.04, s.z0 + rim, s.x1, s.y1, s.z1 - rim, { col: mulc(pc, 1.1), cell: C.stone, faces: F.PY });
    W.flat(s.x0 + rim, s.z0 + rim, s.x1 - rim, s.z1 - rim, s.y1 - 0.02, [1, 1, 1], C.soil, 1, 1);
    // low shrubs (<= 0.35 m above the rim)
    const n = Math.max(2, Math.round(w * d * 1.2));
    for (let k = 0; k < Math.min(n, D.props >= 1 ? 14 : 5); k++) {
      const px = s.x0 + rim + 0.2 + R() * (w - 2 * rim - 0.4), pz = s.z0 + rim + 0.2 + R() * (d - 2 * rim - 0.4), pr = 0.18 + R() * 0.2;
      const green = tk === 'neon' ? [0.6, 0.9, 0.8] : [0.85 + R() * 0.3, 1, 0.75 + R() * 0.2];
      W.mesh(G0.ico, mtx(px, s.y1 + pr * 0.4, pz, pr, Math.min(pr, 0.3), pr, R(), R()), green, C.foliage);
    }
    // a tree when the planter is big enough: thin trunk, canopy above 3 m
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    const wantTree = s.variant === 'tree' || s.variant === 'palm' || (!s.variant && Math.min(w, d) >= 1.4);
    if (wantTree && !K.hasDecorNear('tree', cx, cz, Math.max(w, d) / 2 + 0.5)) K.tree(cx, s.y1, cz, 4.2, 1.6 + R() * 0.8, R, s.variant === 'palm' ? 'palm' : '');
  },

  pool_edge(K, s, R) {
    const { W } = K;
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: [0.95, 0.96, 0.96], cell: C.pooltile, tw: 0.8, th: 0.8, faces: F.SIDES, top: C.tiles, colTop: [1, 0.98, 0.95], ttw: 1.2 });
    W.flat(s.x0, s.z0, s.x1, s.z1, s.y1, [1, 0.98, 0.95], C.tiles, 1.2, 1.2);
  },

  girder(K, s, R) {
    const { W } = K;
    const [w, h, d] = sz(s);
    const gc = tintOf(s, K.themeKey === 'construction' ? [0.92, 0.45, 0.16] : K.themeKey === 'industrial' ? [0.62, 0.38, 0.26] : [0.5, 0.52, 0.56]);
    const cell = K.themeKey === 'industrial' ? C.rust : C.panel;
    if (h >= Math.max(w, d)) {
      // column: H section
      const alongX = w >= d, f = 0.1;
      if (alongX) { W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z0 + f, { col: gc, cell }); W.box(s.x0, s.y0, s.z1 - f, s.x1, s.y1, s.z1, { col: gc, cell }); W.box((s.x0 + s.x1) / 2 - 0.05, s.y0, s.z0 + f, (s.x0 + s.x1) / 2 + 0.05, s.y1, s.z1 - f, { col: mulc(gc, 0.8), cell }); }
      else { W.box(s.x0, s.y0, s.z0, s.x0 + f, s.y1, s.z1, { col: gc, cell }); W.box(s.x1 - f, s.y0, s.z0, s.x1, s.y1, s.z1, { col: gc, cell }); W.box(s.x0 + f, s.y0, (s.z0 + s.z1) / 2 - 0.05, s.x1 - f, s.y1, (s.z0 + s.z1) / 2 + 0.05, { col: mulc(gc, 0.8), cell }); }
      return;
    }
    const fl = Math.min(0.12, h * 0.2);
    W.box(s.x0, s.y1 - fl, s.z0, s.x1, s.y1, s.z1, { col: gc, cell, tw: 1, th: 1 });
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + fl, s.z1, { col: gc, cell, tw: 1, th: 1 });
    const alongX = w >= d;
    const web = Math.max(0.08, (alongX ? d : w) * 0.22);
    if (alongX) W.box(s.x0, s.y0 + fl, (s.z0 + s.z1) / 2 - web / 2, s.x1, s.y1 - fl, (s.z0 + s.z1) / 2 + web / 2, { col: mulc(gc, 0.75), cell, faces: F.SIDES });
    else W.box((s.x0 + s.x1) / 2 - web / 2, s.y0 + fl, s.z0, (s.x0 + s.x1) / 2 + web / 2, s.y1 - fl, s.z1, { col: mulc(gc, 0.75), cell, faces: F.SIDES });
  },

  scaffold(K, s, R) {
    const { W, D } = K;
    const [w, h, d] = sz(s);
    const tc = [0.72, 0.74, 0.76];
    // walkable plank deck on top
    W.box(s.x0, s.y1 - 0.06, s.z0, s.x1, s.y1, s.z1, { col: [0.95, 0.9, 0.8], cell: C.deck, faces: F.ALL, ttw: 2 });
    W.box(s.x0 - 0.004, s.y1 - 0.2, s.z0 - 0.004, s.x1 + 0.004, s.y1 - 0.06, s.z1 + 0.004, { col: [1, 1, 1], cell: C.hazard, tw: 0.8, th: 0.14, ay: s.y1 - 0.2, faces: F.SIDES });
    // debris netting reads as a solid volume
    W.box(s.x0 + 0.03, s.y0, s.z0 + 0.03, s.x1 - 0.03, s.y1 - 0.2, s.z1 - 0.03, { col: K.themeKey === 'gardens' ? [0.55, 0.8, 0.6] : [1, 1, 1], cell: C.net, tw: 1.0, th: 1.0, faces: F.SIDES });
    if (D.props >= 1) {
      const nx = Math.max(1, Math.round(w / 2)), nz = Math.max(1, Math.round(d / 2));
      const r = 0.03, g = geos().cyl6;
      const posts = [];
      for (let i = 0; i <= nx; i++) { posts.push([s.x0 + w * i / nx, s.z0]); posts.push([s.x0 + w * i / nx, s.z1]); }
      for (let j = 1; j < nz; j++) { posts.push([s.x0, s.z0 + d * j / nz]); posts.push([s.x1, s.z0 + d * j / nz]); }
      for (const [x, z] of posts) tube(W, [x, s.y0, z], [x, s.y1, z], r, tc, C.darkmetal, g);
      for (let y = s.y0 + 1; y < s.y1 - 0.3; y += 1.6) {
        for (const z of [s.z0, s.z1]) tube(W, [s.x0, y, z], [s.x1, y, z], r, tc, C.darkmetal, g);
        for (const x of [s.x0, s.x1]) tube(W, [x, y, s.z0], [x, y, s.z1], r, tc, C.darkmetal, g);
      }
      tube(W, [s.x0, s.y0, s.z1], [s.x1, s.y1 - 0.2, s.z1], r, tc, C.darkmetal, g);
      tube(W, [s.x1, s.y0, s.z0], [s.x0, s.y1 - 0.2, s.z0], r, tc, C.darkmetal, g);
    }
  },

  container(K, s, R) {
    const { W } = K;
    const [w, h, d] = sz(s);
    const COLS = [[0.7, 0.22, 0.16], [0.16, 0.36, 0.6], [0.2, 0.5, 0.32], [0.88, 0.5, 0.14], [0.85, 0.85, 0.82], [0.45, 0.2, 0.45]];
    const c = tintOf(s, COLS[(R() * COLS.length) | 0]);
    const alongX = w >= d;
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: c, cell: C.container, tw: 2.4, th: h, ay: s.y0, faces: F.ALL, top: C.corrug, ttw: 2.4 });
    // door bars on one end
    const e = 0.02;
    for (let k = 1; k <= 4; k++) {
      if (alongX) { const z = s.z0 + d * k / 5; W.box(s.x1, s.y0 + 0.1, z - 0.025, s.x1 + e, s.y1 - 0.1, z + 0.025, { col: mulc(c, 0.7), cell: C.darkmetal, faces: F.PX }); }
      else { const x = s.x0 + w * k / 5; W.box(x - 0.025, s.y0 + 0.1, s.z1, x + 0.025, s.y1 - 0.1, s.z1 + e, { col: mulc(c, 0.7), cell: C.darkmetal, faces: F.PZ }); }
    }
    // corner castings
    for (const x of [s.x0, s.x1 - 0.18]) for (const z of [s.z0, s.z1 - 0.18]) for (const y of [s.y0, s.y1 - 0.14]) W.box(x - 0.005, y, z - 0.005, x + 0.185, y + 0.14, z + 0.185, { col: [0.25, 0.25, 0.26], cell: C.darkmetal, faces: F.SIDES });
  },

  kiosk(K, s, R) {
    const { W, G, T } = K;
    const [w, h, d] = sz(s);
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    const wc = tintOf(s, K.themeKey === 'gardens' ? [0.9, 0.86, 0.78] : [0.5, 0.52, 0.58]);
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1 - 0.45, s.z1, { col: wc, cell: C.panel, tw: 1.2, th: 1.2, faces: F.SIDES });
    // lit service windows on the two long sides
    const lit = T.night > 0.3 ? 2 : 0;
    const wy0 = s.y0 + 0.95, wy1 = s.y1 - 0.6, e = 0.008;
    if (wy1 > wy0) {
      if (w >= d) { W.box(s.x0 + 0.3, wy0, s.z1, s.x1 - 0.3, wy1, s.z1 + e, { col: [1, 1, 1], cell: C.shopfront, tw: 2, th: wy1 - wy0, ay: wy0, faces: F.PZ, mode: lit }); W.box(s.x0 + 0.3, wy0, s.z0 - e, s.x1 - 0.3, wy1, s.z0, { col: [1, 1, 1], cell: C.shopfront, tw: 2, th: wy1 - wy0, ay: wy0, faces: F.NZ, mode: lit }); }
      else { W.box(s.x1, wy0, s.z0 + 0.3, s.x1 + e, wy1, s.z1 - 0.3, { col: [1, 1, 1], cell: C.shopfront, tw: 2, th: wy1 - wy0, ay: wy0, faces: F.PX, mode: lit }); W.box(s.x0 - e, wy0, s.z0 + 0.3, s.x0, wy1, s.z1 - 0.3, { col: [1, 1, 1], cell: C.shopfront, tw: 2, th: wy1 - wy0, ay: wy0, faces: F.NX, mode: lit }); }
    }
    // striped awning band + roof slab
    const ac = rgb(T.neon[(R() * T.neon.length) | 0]);
    W.box(s.x0, s.y1 - 0.45, s.z0, s.x1, s.y1 - 0.12, s.z1, { col: mulc(ac, T.night > 0.3 ? 0.9 : 0.8), cell: C.panel, faces: F.SIDES, mode: T.night > 0.3 ? 2 : 0 });
    W.box(s.x0, s.y1 - 0.12, s.z0, s.x1, s.y1, s.z1, { col: K.pal.cap, cell: C.stone, faces: F.SIDES | F.PY, colTop: mulc(K.pal.roof, 1.0), top: C.membrane });
    if (T.night > 0.3) G.box(s.x0 - 0.01, s.y1 - 0.5, s.z0 - 0.01, s.x1 + 0.01, s.y1 - 0.46, s.z1 + 0.01, { col: mulc(ac, 1.6), faces: F.SIDES });
  },

  antenna_base(K, s, R) {
    const { W } = K;
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: [0.75, 0.75, 0.74], cell: C.concwall, tw: 1.2, th: 1.2, faces: F.SIDES, top: C.steel, colTop: mulc(K.pal.roof, 1.0) });
    W.box(s.x0 - 0.005, s.y0, s.z0 - 0.005, s.x1 + 0.005, s.y0 + 0.2, s.z1 + 0.005, { col: [1, 1, 1], cell: C.hazard, tw: 0.6, th: 0.2, ay: s.y0, faces: F.SIDES });
    W.flat(s.x0, s.z0, s.x1, s.z1, s.y1, mulc(K.pal.roof, 0.95), C.steel, 1, 1);
    // mast only if the designer did not place an antenna on it
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    if (!K.hasDecorNear('antenna', cx, cz, Math.max(s.x1 - s.x0, s.z1 - s.z0))) K.antenna(cx, s.y1, cz, 8, 0.12, 'mast', R);
  },

  stairhouse(K, s, R) {
    const { W, G, T } = K;
    const [w, h, d] = sz(s);
    const tk = K.themeKey;
    const wc = tintOf(s, tk === 'industrial' ? [1, 1, 1] : mulc(K.pal.parapet, 1.25));
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1 - 0.15, s.z1, { col: wc, cell: tk === 'industrial' ? C.brick : C.concwall, tw: 1.8, th: 1.8, faces: F.SIDES });
    W.box(s.x0 - 0.06, s.y1 - 0.15, s.z0 - 0.06, s.x1 + 0.06, s.y1, s.z1 + 0.06, { col: K.pal.cap, cell: C.stone, faces: F.SIDES | F.NY | F.PY, top: C.membrane, colTop: K.pal.roof });
    // door on the side facing the roof center
    const b = K.buildingAt((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
    const bx = b ? (b.x0 + b.x1) / 2 : 0, bz = b ? (b.z0 + b.z1) / 2 : 0;
    const dx = bx - (s.x0 + s.x1) / 2, dz = bz - (s.z0 + s.z1) / 2;
    const e = 0.012, dw = 1.0, dh = Math.min(2.15, h - 0.4);
    let lamp;
    if (Math.abs(dx) * d > Math.abs(dz) * w) {
      const x = dx > 0 ? s.x1 + e : s.x0 - e, zc = (s.z0 + s.z1) / 2;
      const q = dx > 0 ? [[x, s.y0, zc + dw / 2], [x, s.y0, zc - dw / 2], [x, s.y0 + dh, zc - dw / 2], [x, s.y0 + dh, zc + dw / 2]] : [[x, s.y0, zc - dw / 2], [x, s.y0, zc + dw / 2], [x, s.y0 + dh, zc + dw / 2], [x, s.y0 + dh, zc - dw / 2]];
      W.quad(q[0], q[1], q[2], q[3], [Math.sign(dx), 0, 0], [0.05, 0, 0.95, 1], [0.9, 0.9, 0.92], C.door);
      lamp = [x + Math.sign(dx) * 0.06, s.y0 + dh + 0.2, zc, 'x'];
    } else {
      const z = dz > 0 ? s.z1 + e : s.z0 - e, xc = (s.x0 + s.x1) / 2;
      const q = dz > 0 ? [[xc - dw / 2, s.y0, z], [xc + dw / 2, s.y0, z], [xc + dw / 2, s.y0 + dh, z], [xc - dw / 2, s.y0 + dh, z]] : [[xc + dw / 2, s.y0, z], [xc - dw / 2, s.y0, z], [xc - dw / 2, s.y0 + dh, z], [xc + dw / 2, s.y0 + dh, z]];
      W.quad(q[0], q[1], q[2], q[3], [0, 0, Math.sign(dz)], [0.05, 0, 0.95, 1], [0.9, 0.9, 0.92], C.door);
      lamp = [xc, s.y0 + dh + 0.2, z + Math.sign(dz) * 0.06, 'z'];
    }
    // lamp over the door (flush, 6 cm)
    const [lx, ly, lz, ax] = lamp;
    const lc = T.night > 0.3 ? [1.5, 1.3, 1.0] : [1.1, 1.05, 0.95];
    if (ax === 'x') G.box(lx - 0.05, ly, lz - 0.2, lx + 0.05, ly + 0.08, lz + 0.2, { col: lc }); else G.box(lx - 0.2, ly, lz - 0.05, lx + 0.2, ly + 0.08, lz + 0.05, { col: lc });
    // electrical box + conduit on a side wall
    W.box(s.x0 + 0.3, s.y0 + 0.9, s.z0 - 0.12, s.x0 + 0.8, s.y0 + 1.5, s.z0, { col: [0.6, 0.62, 0.6], cell: C.panel, faces: F.NZ | F.PX | F.NX | F.PY | F.NY });
  },

  pipe(K, s, R) {
    const { W } = K;
    const G0 = geos();
    const [w, h, d] = sz(s);
    const pc = tintOf(s, K.themeKey === 'industrial' ? [0.7, 0.55, 0.4] : [0.66, 0.68, 0.7]);
    const L = Math.max(w, h, d);
    if (h === L) {
      const r = Math.min(w, d) / 2 * 1.04;
      W.mesh(G0.cyl12, mtx((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2, r, h, r), pc, K.themeKey === 'industrial' ? C.rust : C.panel);
      return;
    }
    const alongX = w >= d, cross = alongX ? d : w;
    const n = Math.max(1, Math.round(cross / h));
    const r = Math.min(cross / n, h) / 2 * 1.04;
    for (let k = 0; k < n; k++) {
      const c = (alongX ? s.z0 : s.x0) + cross * (k + 0.5) / n;
      const y = s.y1 - r / 1.04;
      const col = k % 2 ? mulc(pc, 0.85) : (k === 1 ? [0.85, 0.7, 0.2] : pc);
      if (alongX) W.mesh(G0.cyl12, mtx((s.x0 + s.x1) / 2, y, c, r, w, r, 0, 0, PI / 2), col, C.rust, 0, 0, [1, w / 2]);
      else W.mesh(G0.cyl12, mtx(c, y, (s.z0 + s.z1) / 2, r, d, r, PI / 2), col, C.rust, 0, 0, [1, d / 2]);
    }
    // stands
    for (let a = 0.8; a < L - 0.4; a += 2.5) {
      if (alongX) W.box(s.x0 + a - 0.06, s.y0, s.z0, s.x0 + a + 0.06, s.y1 - r * 1.2, s.z1, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
      else W.box(s.x0, s.y0, s.z0 + a - 0.06, s.x1, s.y1 - r * 1.2, s.z0 + a + 0.06, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
    }
  },

  machine(K, s, R) {
    const { W, G, T } = K;
    const [w, h, d] = sz(s);
    if (s.variant === 'crane_base') {
      // tower-crane mast: yellow lattice look, corner chords, concrete footing
      const yc = K.themeKey === 'construction' ? [0.98, 0.78, 0.12] : [0.92, 0.55, 0.15];
      W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.6, s.z1, { col: [0.7, 0.7, 0.68], cell: C.concrete, faces: F.SIDES | F.PY });
      W.box(s.x0 + 0.12, s.y0 + 0.6, s.z0 + 0.12, s.x1 - 0.12, s.y1, s.z1 - 0.12, { col: mulc(yc, 0.8), cell: C.grating, tw: Math.min(w, d) * 0.5, th: 1.25, faces: F.SIDES | F.PY });
      for (const [x, z] of [[s.x0, s.z0], [s.x1 - 0.22, s.z0], [s.x0, s.z1 - 0.22], [s.x1 - 0.22, s.z1 - 0.22]]) W.box(x, s.y0 + 0.6, z, x + 0.22, s.y1, z + 0.22, { col: yc, cell: C.panel, faces: F.SIDES });
      for (let y = s.y0 + 0.6; y < s.y1 - 0.5; y += 2.5) {
        W.box(s.x0 - 0.005, y, s.z0 - 0.005, s.x1 + 0.005, y + 0.14, s.z1 + 0.005, { col: yc, cell: C.panel, faces: F.SIDES });
        for (const [a, b] of [[[s.x0, y, s.z0 - 0.01], [s.x1, y + 2.5, s.z0 - 0.01]], [[s.x1, y, s.z1 + 0.01], [s.x0, y + 2.5, s.z1 + 0.01]], [[s.x0 - 0.01, y, s.z1], [s.x0 - 0.01, y + 2.5, s.z0]], [[s.x1 + 0.01, y, s.z0], [s.x1 + 0.01, y + 2.5, s.z1]]]) tube(W, a, [b[0], Math.min(b[1], s.y1), b[2]], 0.05, yc, C.panel);
      }
      return;
    }
    const mc = tintOf(s, K.themeKey === 'industrial' ? [0.62, 0.66, 0.6] : [0.7, 0.74, 0.8]);
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.18, s.z1, { col: [1, 1, 1], cell: C.hazard, tw: 0.7, th: 0.18, ay: s.y0, faces: F.SIDES });
    W.box(s.x0, s.y0 + 0.18, s.z0, s.x1, s.y1, s.z1, { col: mc, cell: C.machine, tw: Math.min(1.6, Math.max(w, d)), th: Math.min(1.6, h), ay: s.y1, faces: F.SIDES, top: C.louvre, colTop: mulc(mc, 0.9) });
    if (T.night > 0.2) {
      G.box(s.x1, s.y1 - 0.35, s.z0 + 0.2, s.x1 + 0.01, s.y1 - 0.3, s.z0 + 0.32, { col: [0.3, 1.6, 0.6], faces: F.PX });
      G.box(s.x0 - 0.01, s.y1 - 0.35, s.z1 - 0.32, s.x0, s.y1 - 0.3, s.z1 - 0.2, { col: [1.6, 0.9, 0.2], faces: F.NX });
    }
  },

  generic(K, s, R) {
    const { W } = K;
    W.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { col: tintOf(s, mulc(K.pal.parapet, 1.3)), cell: C.concwall, tw: 1.5, th: 1.5, faces: F.ALL, top: C.concrete, colTop: K.pal.roof });
  },
  step() {}, // drawn by stairs()
  // collider railings (1 m): handrail + posts + a mesh / glass infill that reads as a solid barrier
  railing(K, s, R) {
    const { W, GL } = K;
    const [w, h, d] = sz(s);
    const alongX = w >= d;
    const rc = K.themeKey === 'construction' ? [0.95, 0.75, 0.15] : K.themeKey === 'industrial' ? [0.9, 0.62, 0.18] : [0.78, 0.8, 0.84];
    W.box(s.x0, s.y1 - 0.06, s.z0, s.x1, s.y1, s.z1, { col: rc, cell: C.panel, faces: F.ALL });
    W.box(s.x0, s.y0, s.z0, s.x1, s.y0 + 0.1, s.z1, { col: mulc(rc, 0.8), cell: C.panel, faces: F.SIDES | F.PY });
    const L = alongX ? w : d;
    for (const t of [0.03, ...(L > 1.6 ? [0.5] : []), 0.97]) {
      const a = (alongX ? s.x0 : s.z0) + L * t;
      if (alongX) W.box(a - 0.03, s.y0, s.z0 + 0.01, a + 0.03, s.y1 - 0.06, s.z1 - 0.01, { col: rc, cell: C.panel, faces: F.SIDES });
      else W.box(s.x0 + 0.01, s.y0, a - 0.03, s.x1 - 0.01, s.y1 - 0.06, a + 0.03, { col: rc, cell: C.panel, faces: F.SIDES });
    }
    if (K.themeKey === 'gardens' || K.themeKey === 'neon') GL.box(s.x0 + 0.04, s.y0 + 0.1, s.z0 + 0.04, s.x1 - 0.04, s.y1 - 0.06, s.z1 - 0.04, { col: [0.65, 0.85, 0.95], faces: alongX ? (F.PZ | F.NZ) : (F.PX | F.NX) });
    else W.box(s.x0 + 0.04, s.y0 + 0.1, s.z0 + 0.04, s.x1 - 0.04, s.y1 - 0.12, s.z1 - 0.04, { col: [0.55, 0.57, 0.6], cell: C.grating, tw: 0.5, th: 0.5, faces: alongX ? (F.PZ | F.NZ) : (F.PX | F.NX) });
  },
};

// bridge / walkway: deck on top, truss sides, light rails (visual only, < 1 m)
function deck(K, s, R, walkway) {
  const { W, G, GL, T, D } = K;
  const [w, h, d] = sz(s);
  const alongX = w >= d;
  const deckT = Math.min(0.22, h);
  const top = walkway ? C.grating : (K.themeKey === 'gardens' ? C.deck : C.steel);
  W.box(s.x0, s.y1 - deckT, s.z0, s.x1, s.y1, s.z1, { col: [0.36, 0.38, 0.42], cell: C.darkmetal, faces: F.ALL, top, colTop: mulc(K.pal.roof, walkway ? 1.1 : 1.0), ttw: walkway ? 1 : 1.6, modeTop: T.wet > 0.05 ? 3 : 0 });
  // edge stripes on the long sides
  const sc = T.night > 0.3 ? mulc(K.pal.trim, 1.3) : K.pal.trimDay, sw = 0.08, B = T.night > 0.3 ? G : W, cell = T.night > 0.3 ? undefined : C.white;
  if (alongX) { B.flat(s.x0, s.z0, s.x1, s.z0 + sw, s.y1 + 0.005, sc, cell); B.flat(s.x0, s.z1 - sw, s.x1, s.z1, s.y1 + 0.005, sc, cell); }
  else { B.flat(s.x0, s.z0, s.x0 + sw, s.z1, s.y1 + 0.005, sc, cell); B.flat(s.x1 - sw, s.z0, s.x1, s.z1, s.y1 + 0.005, sc, cell); }
  // truss below the deck (inside the collider box)
  const L = alongX ? w : d;
  const tc = K.themeKey === 'construction' ? [0.9, 0.45, 0.15] : [0.5, 0.52, 0.56];
  const yb = s.y0, yt = s.y1 - deckT;
  if (yt - yb > 0.15) {
    for (const side of [0, 1]) {
      const c = alongX ? (side ? s.z1 - 0.08 : s.z0) : (side ? s.x1 - 0.08 : s.x0);
      if (alongX) W.box(s.x0, yb, c, s.x1, yb + 0.12, c + 0.08, { col: tc, cell: C.panel }); else W.box(c, yb, s.z0, c + 0.08, yb + 0.12, s.z1, { col: tc, cell: C.panel });
      const n = Math.max(2, Math.round(L / Math.max(0.8, (yt - yb) * 1.6)));
      for (let k = 0; k < n; k++) {
        const a0 = (alongX ? s.x0 : s.z0) + L * k / n, a1 = a0 + L / n;
        const cc = c + 0.04;
        const p0 = alongX ? [a0, yb + 0.1, cc] : [cc, yb + 0.1, a0], p1 = alongX ? [a1, yt, cc] : [cc, yt, a1];
        tube(W, k % 2 ? [p1[0], yb + 0.1, p1[2]] : p0, k % 2 ? [p0[0], yt, p0[2]] : p1, 0.04, tc, C.panel);
      }
    }
  }
  // under-deck light strip (night)
  if (T.night > 0.3) {
    if (alongX) G.box(s.x0, s.y1 - deckT - 0.04, (s.z0 + s.z1) / 2 - 0.05, s.x1, s.y1 - deckT, (s.z0 + s.z1) / 2 + 0.05, { col: mulc(K.pal.trim, 1.5), faces: F.NY });
    else G.box((s.x0 + s.x1) / 2 - 0.05, s.y1 - deckT - 0.04, s.z0, (s.x0 + s.x1) / 2 + 0.05, s.y1 - deckT, s.z1, { col: mulc(K.pal.trim, 1.5), faces: F.NY });
  }
}
