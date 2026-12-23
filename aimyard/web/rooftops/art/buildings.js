// Buildings of the rooftop city: playable towers (from the layout), their roofs,
// roof-edge trims, parapets and stairs, plus the non-playable "filler" city blocks
// that surround the arena out to the skyline ring.
import { C, FACADE } from './atlas.js';
import { F, rgb, mixc, mulc, rng, geos, mtx } from './util.js';

const ROOF_CELL = { flat: 'membrane', gravel: 'gravel', deck: 'deck', garden: 'grass', pool: 'tiles', helipad: 'asphalt', steel: 'steel', unfinished: 'unfinished' };
const ROOF_TILE = { flat: 3, gravel: 2, deck: 2.4, garden: 2.5, pool: 1.6, helipad: 3, steel: 1.6, unfinished: 3 };
const STYLE_FALLBACK = 'office';
// designer facade names -> facade style of the atlas (+ tint multiplier)
const FACADE_ALIAS = { sawtooth: ['industrial', 1.05], brick: ['industrial', 1], waterworks: ['office', 0.92], silo: ['parking', 1.05], refinery: ['tower', 1.15],
  concrete: ['office', 0.85], mill: ['industrial', 0.85], shed: ['construction', 0.95], curtain: ['glass', 1], panel: ['tower', 1] };

// shades used everywhere
export function palette(T) {
  return {
    cap: rgb(T.cap), parapet: rgb(T.parapet), roof: rgb(T.roofTint), trim: rgb(T.trim), trimDay: rgb(T.trimDay),
    dark: [0.22, 0.23, 0.25], steel: [0.62, 0.65, 0.68], white: [1, 1, 1],
  };
}

// ------------------------------------------------------------ playable building
export function building(K, b, idx) {
  const { W, G, T, D } = K;
  const P = K.pal;
  const al = FACADE_ALIAS[b.facade];
  const st = al ? al[0] : FACADE[b.facade] ? b.facade : (FACADE[b.style] ? b.style : STYLE_FALLBACK);
  const fm = FACADE[st];
  const R = rng(1000 + idx * 7919);
  let tint = mulc(rgb(T.tint[st] || T.tint.office), al ? al[1] : 1);
  if (b.accent !== undefined) tint = mixc(tint, rgb(b.accent), 0.22);
  tint = mulc(tint, 0.92 + R() * 0.16);
  const seed = R();
  const { x0, z0, x1, z1, h } = b;
  const base = b.base !== undefined ? b.base : -60;
  const lipH = 0.45, top = h - lipH;
  const night = T.night;
  // --- podium (street level shops), below the kill plane
  const podTop = Math.min(base + 6, top);
  if (podTop > base) {
    W.box(x0, base, z0, x1, base + 4.6, z1, { col: night > 0.3 ? [1, 1, 1] : [0.7, 0.7, 0.72], cell: C.shopfront, tw: 5, th: 4.6, ay: base, mode: night > 0.3 ? 2 : 0, faces: F.SIDES, fit: true });
    W.box(x0 - 0.3, base + 4.6, z0 - 0.3, x1 + 0.3, podTop, z1 + 0.3, { col: mulc(tint, 0.55), cell: C.darkmetal, tw: 3, th: 1.4, faces: F.SIDES | F.NY });
  }
  // --- main facade: one quad per side (windows come from the atlas tiles)
  W.box(x0, podTop, z0, x1, top, z1, { col: tint, cell: C[fm.cell], tw: fm.tw, th: fm.fh, ay: h, fit: true, mode: 1, seed, faces: F.SIDES,
    seeds: [seed, (seed + 0.37) % 1, (seed + 0.61) % 1, (seed + 0.83) % 1] });
  // --- roof-edge lip: light band all around, slightly proud of the wall
  const e = 0.05;
  W.box(x0 - e, top, z0 - e, x1 + e, h, z1 + e, { col: P.cap, cell: C.stone, tw: 1.5, th: 1.5, faces: F.SIDES });
  W.box(x0 - e - 0.04, top - 0.14, z0 - e - 0.04, x1 + e + 0.04, top, z1 + e + 0.04, { col: mulc(P.cap, 0.75), cell: C.stone, tw: 1.5, th: 1.5, faces: F.SIDES | F.NY });
  // glowing line under the lip (night) / painted band (day)
  if (night > 0.3) G.box(x0 - e - 0.012, top + 0.12, z0 - e - 0.012, x1 + e + 0.012, top + 0.2, z1 + e + 0.012, { col: mulc(P.trim, 1.6), faces: F.SIDES });
  // --- roof surface
  const rk = ROOF_CELL[b.roof] ? b.roof : 'flat';
  const rt = ROOF_TILE[rk];
  const roofCol = rk === 'garden' ? [1, 1, 1] : rk === 'deck' ? mulc(P.roof, 1.0) : rk === 'helipad' ? [0.95, 0.95, 0.95] : P.roof;
  const wetMode = T.wet > 0.05 && rk !== 'garden' ? 3 : 0;
  W.flat(x0, z0, x1, z1, h, roofCol, C[ROOF_CELL[rk]], rt, rt, wetMode, seed);
  roofDetails(K, b, rk, R);
  // --- facade extras (only above the kill plane region, cheaper below)
  if (D.facadeExtras > 0) facadeExtras(K, b, st, tint, R, podTop, top);
  // --- night accents: vertical light strips on the corners, facade neon signs
  if (night > 0.3 && D.facadeExtras > 0 && R() < 0.75) {
    const c = rgb(T.neon[(idx + 1) % T.neon.length]);
    const y0 = Math.max(podTop, K.killY - 30), y1 = top - 0.8;
    const s = 0.07;
    for (const [cx, cz, dx, dz] of [[x0, z0, -1, -1], [x1, z0, 1, -1], [x1, z1, 1, 1], [x0, z1, -1, 1]]) {
      if (R() < 0.5) continue;
      G.box(cx + (dx < 0 ? -s : 0), y0, cz + (dz < 0 ? -s : 0), cx + (dx > 0 ? s : 0), y1, cz + (dz > 0 ? s : 0), { col: mulc(c, 1.5), faces: F.SIDES });
    }
  }
  K.facades.push({ b, top, podTop, tint, R });
}

// flush roof markings and furniture (never above 3 cm: walkable surface)
function roofDetails(K, b, rk, R) {
  const { W, T } = K;
  const P = K.pal;
  const { x0, z0, x1, z1, h } = b;
  const w = x1 - x0, d = z1 - z0;
  const open = b.open || [];
  const hasPar = (b.parapet || 0) > 0;
  // painted edge warning stripe on edges you can run off (no parapet)
  const sw = 0.28, y = h + 0.006;
  const edgeCol = T.night > 0.3 ? mulc(P.trim, 0.9) : P.trimDay;
  const edges = hasPar ? open : ['n', 's', 'e', 'w'];
  const ecell = T.trimDay === 0xffd020 || T.particles === 'embers' ? C.hazard : C.white;
  const ecol = ecell === C.hazard ? [1, 1, 1] : edgeCol;
  for (const eg of edges) {
    if (eg === 'n') W.flat(x0, z0, x1, z0 + sw, y, ecol, ecell, 0.6, 0.6);
    if (eg === 's') W.flat(x0, z1 - sw, x1, z1, y, ecol, ecell, 0.6, 0.6);
    if (eg === 'w') W.flat(x0, z0, x0 + sw, z1, y, ecol, ecell, 0.6, 0.6);
    if (eg === 'e') W.flat(x1 - sw, z0, x1, z1, y, ecol, ecell, 0.6, 0.6);
  }
  if (T.night > 0.3 && edges.length) {
    // thin emissive line right at the drop
    for (const eg of edges) {
      const g = 0.05, yy = h + 0.008;
      if (eg === 'n') K.G.flat(x0, z0, x1, z0 + g, yy, mulc(P.trim, 1.4));
      if (eg === 's') K.G.flat(x0, z1 - g, x1, z1, yy, mulc(P.trim, 1.4));
      if (eg === 'w') K.G.flat(x0, z0, x0 + g, z1, yy, mulc(P.trim, 1.4));
      if (eg === 'e') K.G.flat(x1 - g, z0, x1, z1, yy, mulc(P.trim, 1.4));
    }
  }
  // inner border band (roof membrane upstand look)
  if (rk === 'gravel' || rk === 'flat' || rk === 'unfinished') {
    const bw = 0.6, yb = h + 0.003, cc = mulc(P.roof, 1.06);
    const i0 = hasPar ? (b.parapetT || 0.3) : sw;
    W.flat(x0 + i0, z0 + i0, x1 - i0, z0 + i0 + bw, yb, cc, C.concrete, 2, 2);
    W.flat(x0 + i0, z1 - i0 - bw, x1 - i0, z1 - i0, yb, cc, C.concrete, 2, 2);
    W.flat(x0 + i0, z0 + i0 + bw, x0 + i0 + bw, z1 - i0 - bw, yb, cc, C.concrete, 2, 2);
    W.flat(x1 - i0 - bw, z0 + i0 + bw, x1 - i0, z1 - i0 - bw, yb, cc, C.concrete, 2, 2);
  }
  if (rk === 'garden') {
    // stone paths crossing the lawn
    const pc = [0.86, 0.82, 0.74], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    W.flat(x0 + 0.4, cz - 0.7, x1 - 0.4, cz + 0.7, h + 0.004, pc, C.tiles, 1.4, 1.4);
    W.flat(cx - 0.7, z0 + 0.4, cx + 0.7, z1 - 0.4, h + 0.005, pc, C.tiles, 1.4, 1.4);
  }
  if (rk === 'helipad') {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.min(w, d) * 0.42;
    const G0 = geos();
    const ring = T.night > 0.3 ? mulc(P.trim, 1.2) : [0.95, 0.85, 0.2];
    W.mesh(G0.ring, mtx(cx, h + 0.008, cz, r, 1, r), ring, C.white);
    const hw = r * 0.5, hh = r * 0.62, bar = r * 0.13, hc = [0.96, 0.96, 0.96];
    W.flat(cx - hw, cz - hh, cx - hw + bar, cz + hh, h + 0.009, hc, C.white);
    W.flat(cx + hw - bar, cz - hh, cx + hw, cz + hh, h + 0.009, hc, C.white);
    W.flat(cx - hw + bar, cz - bar / 2, cx + hw - bar, cz + bar / 2, h + 0.009, hc, C.white);
    if (T.night > 0.3) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; K.blink.push([cx + Math.cos(a) * r * 1.12, h + 0.12, cz + Math.sin(a) * r * 1.12, 0x9fffb0, 0, 0.5, 0.6]); }
  }
  // drains / hatches
  if (w > 6 && d > 6 && rk !== 'garden' && rk !== 'helipad') {
    for (let i = 0; i < 2; i++) {
      const hx = x0 + 1.5 + R() * (w - 3), hz = z0 + 1.5 + R() * (d - 3);
      W.flat(hx - 0.25, hz - 0.25, hx + 0.25, hz + 0.25, h + 0.007, [0.5, 0.52, 0.55], C.grating, 0.5, 0.5);
    }
  }
}

// ledges, piers, fins, pipes, balconies. Above the kill plane every protrusion stays
// <= 0.15 m (no fake landing spots); below it anything goes.
function facadeExtras(K, b, st, tint, R, podTop, top) {
  const { W, D } = K;
  const { x0, z0, x1, z1, h } = b;
  const fm = FACADE[st];
  const kill = K.killY;
  const ledgeCol = mulc(tint, 1.12);
  const deep = (y) => (y < kill - 2 ? 0.35 : 0.12);
  // horizontal ledges every 2 floors near the top, every 4 floors further down
  const yl = [];
  for (let y = h - fm.fh * 2; y > podTop + 2; y -= fm.fh * (y > kill - 10 ? 2 : 4)) yl.push(y);
  if (D.facadeExtras < 2) yl.length = Math.min(yl.length, 4);
  for (const y of yl) {
    if (y > top - 2.2) continue;
    const e = deep(y), t = y < kill - 2 ? 0.35 : 0.2;
    W.box(x0 - e, y - t, z0 - e, x1 + e, y, z1 + e, { col: ledgeCol, cell: C.stone, tw: 2, th: 2, faces: F.SIDES | F.NY | (e > 0.2 ? F.PY : 0) });
  }
  // corner piers
  if (st === 'office' || st === 'hotel' || st === 'residential' || st === 'industrial') {
    const pw = 0.6, e = 0.1, pc = mulc(tint, st === 'industrial' ? 0.85 : 1.08);
    for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      W.box(cx - (cx === x0 ? e : pw - e), podTop, cz - (cz === z0 ? e : pw - e), cx + (cx === x1 ? e : pw - e), top, cz + (cz === z1 ? e : pw - e), { col: pc, cell: st === 'industrial' ? C.brick : C.stone, tw: 1.2, th: 1.2, faces: F.SIDES });
    }
  }
  // vertical fins on glass / tower styles
  if ((st === 'glass' || st === 'tower' || st === 'greenhouse') && D.facadeExtras >= 1) {
    const fc = st === 'tower' ? [0.55, 0.58, 0.64] : [0.75, 0.8, 0.86];
    const fd = 0.13, fwid = 0.08, every = st === 'tower' ? 2 : 3;
    const y0 = Math.max(podTop, kill - 25);
    const run = (len, place) => {
      const n = Math.max(1, Math.round(len / fm.tw));
      const step = len / n;
      for (let i = every; i < n; i += every) place(i * step);
    };
    run(x1 - x0, (u) => { W.box(x0 + u - fwid / 2, y0, z1, x0 + u + fwid / 2, top, z1 + fd, { col: fc, cell: C.panel, faces: F.PZ | F.PX | F.NX }); W.box(x0 + u - fwid / 2, y0, z0 - fd, x0 + u + fwid / 2, top, z0, { col: fc, cell: C.panel, faces: F.NZ | F.PX | F.NX }); });
    run(z1 - z0, (u) => { W.box(x1, y0, z0 + u - fwid / 2, x1 + fd, top, z0 + u + fwid / 2, { col: fc, cell: C.panel, faces: F.PX | F.PZ | F.NZ }); W.box(x0 - fd, y0, z0 + u - fwid / 2, x0, top, z0 + u + fwid / 2, { col: fc, cell: C.panel, faces: F.NX | F.PZ | F.NZ }); });
  }
  // exterior pipes on industrial / construction / parking
  if ((st === 'industrial' || st === 'construction' || st === 'parking') && D.facadeExtras >= 1) {
    const G0 = geos();
    const n = 1 + (R() * 2 | 0);
    for (let i = 0; i < n; i++) {
      const side = (R() * 4) | 0, r = 0.07, off = 0.08;
      const t = 0.2 + R() * 0.6, y0 = Math.max(podTop, kill - 30), y1 = top - 0.3;
      let px, pz;
      if (side === 0) { px = x0 + (x1 - x0) * t; pz = z1 + off; } else if (side === 1) { px = x0 + (x1 - x0) * t; pz = z0 - off; } else if (side === 2) { px = x1 + off; pz = z0 + (z1 - z0) * t; } else { px = x0 - off; pz = z0 + (z1 - z0) * t; }
      const pc = R() < 0.5 ? [0.55, 0.5, 0.45] : [0.72, 0.6, 0.3];
      W.mesh(G0.cyl8o, mtx(px, (y0 + y1) / 2, pz, r, y1 - y0, r), pc, C.rust, 0, 0, [1, (y1 - y0) / 2]);
      for (let y = y0 + 1; y < y1; y += 3) W.box(px - 0.1, y, pz - 0.1, px + 0.1, y + 0.08, pz + 0.1, { col: [0.3, 0.3, 0.32], cell: C.darkmetal });
    }
  }
  // deep balconies / canopies far below the kill plane
  if (st === 'residential' && D.facadeExtras >= 2) {
    const n = Math.max(1, Math.round((x1 - x0) / fm.tw)), step = (x1 - x0) / n;
    for (let y = kill - 6; y > podTop + 3; y -= fm.fh * 2) {
      for (let i = 0; i < n; i += 2) {
        const u0 = x0 + i * step + 0.3, u1 = u0 + step - 0.6;
        W.box(u0, y - 0.18, z1, u1, y, z1 + 1.0, { col: mulc(tint, 1.1), cell: C.stone, faces: F.ALL & ~F.NZ });
        W.box(u0, y, z1 + 0.92, u1, y + 1.0, z1 + 1.0, { col: [0.3, 0.32, 0.35], cell: C.grating, tw: 0.6, th: 1, faces: F.PZ | F.NZ });
      }
    }
  }
}

// ------------------------------------------------------------ parapets (collider boxes on the roof edges)
export function parapet(K, p, bIdx) {
  const { W, G, T } = K;
  const P = K.pal;
  const { x0, y0, z0, x1, y1, z1 } = p;
  const capT = 0.07, o = 0.03;
  W.box(x0, y0, z0, x1, y1 - capT, z1, { col: P.parapet, cell: C.concwall, tw: 1.6, th: 1.6, faces: F.SIDES });
  W.box(x0 - o, y1 - capT, z0 - o, x1 + o, y1, z1 + o, { col: P.cap, cell: C.stone, tw: 1.2, th: 1.2, faces: F.SIDES | F.PY | F.NY, colTop: mulc(P.cap, 1.05) });
  if (T.night > 0.3) {
    // glowing line on the outer face, just under the cap
    const e = p.edge, gy0 = y1 - capT - 0.06, gy1 = y1 - capT - 0.02, s = 0.012;
    if (e === 'n') G.box(x0, gy0, z0 - s, x1, gy1, z0, { col: mulc(P.trim, 1.5), faces: F.NZ });
    if (e === 's') G.box(x0, gy0, z1, x1, gy1, z1 + s, { col: mulc(P.trim, 1.5), faces: F.PZ });
    if (e === 'w') G.box(x0 - s, gy0, z0, x0, gy1, z1, { col: mulc(P.trim, 1.5), faces: F.NX });
    if (e === 'e') G.box(x1, gy0, z0, x1 + s, gy1, z1, { col: mulc(P.trim, 1.5), faces: F.PX });
  }
}

// ------------------------------------------------------------ stairs (from expanded.stairs; steps are colliders)
export function stairs(K, s) {
  const { W, G, T } = K;
  const P = K.pal;
  const n = s.steps.length;
  const ax = s.rise[1], pos = s.rise[0] === '+';
  const a0 = ax === 'x' ? s.x0 : s.z0, a1 = ax === 'x' ? s.x1 : s.z1, span = a1 - a0;
  const base = s.steps[0].y0;
  const tread = mulc(P.roof, 1.05), side = mulc(P.parapet, 1.1);
  for (let i = 0; i < n; i++) {
    const top = s.steps[i].y1;
    // this step's own footprint along the axis
    const f0 = pos ? a0 + span * i / n : a1 - span * (i + 1) / n;
    const f1 = pos ? a0 + span * (i + 1) / n : a1 - span * i / n;
    const last = i === n - 1;
    let faces = F.PY | (ax === 'x' ? (F.PZ | F.NZ) : (F.PX | F.NX));
    faces |= ax === 'x' ? (pos ? F.NX : F.PX) : (pos ? F.NZ : F.PZ); // riser
    if (last) faces |= ax === 'x' ? (pos ? F.PX : F.NX) : (pos ? F.PZ : F.NZ);
    const bx = ax === 'x' ? [f0, base, s.z0, f1, top, s.z1] : [s.x0, base, f0, s.x1, top, f1];
    W.box(bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], { col: side, cell: C.concwall, tw: 1.5, th: 1.5, top: C.steel, colTop: tread, ttw: 1.2 });
    // nosing stripe on the front edge of each tread
    const nw = 0.06, ny = top + 0.004, nc = T.night > 0.3 ? mulc(P.trim, 1.3) : P.trimDay;
    const B = T.night > 0.3 ? G : W;
    const cell = T.night > 0.3 ? undefined : C.white;
    if (ax === 'x') { const fx = pos ? f0 : f1 - nw; B.flat(fx, s.z0, fx + nw, s.z1, ny, nc, cell); }
    else { const fz = pos ? f0 : f1 - nw; B.flat(s.x0, fz, s.x1, fz + nw, ny, nc, cell); }
  }
}

// ------------------------------------------------------------ filler city blocks (not reachable)
// Aligned with the 56 m street grid of the ground shader. Lots closer than
// `margin` to the playable area are skipped so nothing looks reachable.
export function fillers(K, bounds, blockers) {
  const { T, D } = K;
  const R = rng(4242 + (K.seed | 0));
  const cx = (bounds.x0 + bounds.x1) / 2, cz = (bounds.z0 + bounds.z1) / 2;
  const halfX = (bounds.x1 - bounds.x0) / 2, halfZ = (bounds.z1 - bounds.z0) / 2;
  const margin = 26;
  const ringR = D.fillerRing;
  const lots = [];
  const B = 56;
  const gx0 = Math.floor((cx - halfX - ringR) / B), gx1 = Math.floor((cx + halfX + ringR) / B);
  const gz0 = Math.floor((cz - halfZ - ringR) / B), gz1 = Math.floor((cz + halfZ + ringR) / B);
  for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
    const bx0 = gx * B + 10, bz0 = gz * B + 10, bx1 = gx * B + B, bz1 = gz * B + B;
    // split the block into 1-4 lots
    const sx = R() < 0.55 ? 2 : 1, sz = R() < 0.55 ? 2 : 1;
    for (let i = 0; i < sx; i++) for (let j = 0; j < sz; j++) {
      const gap = 3;
      const lx0 = bx0 + (bx1 - bx0) * i / sx + (i ? gap / 2 : 0), lx1 = bx0 + (bx1 - bx0) * (i + 1) / sx - (i < sx - 1 ? gap / 2 : 0);
      const lz0 = bz0 + (bz1 - bz0) * j / sz + (j ? gap / 2 : 0), lz1 = bz0 + (bz1 - bz0) * (j + 1) / sz - (j < sz - 1 ? gap / 2 : 0);
      const mx = (lx0 + lx1) / 2, mz = (lz0 + lz1) / 2;
      // distance from the playable rectangle
      const dx = Math.max(bounds.x0 - lx1, lx0 - bounds.x1, 0), dz = Math.max(bounds.z0 - lz1, lz0 - bounds.z1, 0);
      const dist = Math.hypot(dx, dz);
      if (dist < margin || dist > ringR) continue;
      let blocked = false;
      for (const b of blockers) if (lx0 < b.x1 + margin && lx1 > b.x0 - margin && lz0 < b.z1 + margin && lz1 > b.z0 - margin) { blocked = true; break; }
      if (blocked) continue;
      lots.push({ x0: lx0 + 1 + R() * 2, z0: lz0 + 1 + R() * 2, x1: lx1 - 1 - R() * 2, z1: lz1 - 1 - R() * 2, dist, mx, mz });
    }
  }
  // closest lots first, keep the budget
  lots.sort((a, b) => a.dist - b.dist + (R() - 0.5) * 30);
  const keep = lots.slice(0, D.fillers);
  const styles = { neon: ['glass', 'tower', 'office', 'residential', 'hotel', 'glass', 'tower'], industrial: ['industrial', 'industrial', 'office', 'parking', 'tower', 'residential'], gardens: ['glass', 'residential', 'hotel', 'office', 'greenhouse', 'glass'], construction: ['construction', 'office', 'glass', 'construction', 'residential', 'parking'] }[K.themeKey] || ['office', 'glass', 'tower'];
  const out = [];
  for (const L of keep) {
    const near = L.dist < 70;
    let top;
    const r = R();
    if (near) top = -26 + R() * 34 + (r < 0.25 ? 30 + R() * 40 : 0);
    else top = -10 + Math.pow(R(), 1.5) * 120 + (r < 0.15 ? 60 : 0);
    const st = styles[(R() * styles.length) | 0];
    out.push({ ...L, h: top, style: st });
  }
  return out;
}

export function fillerBuilding(K, f, i) {
  const { FW, T, D } = K;
  const P = K.pal;
  const fm = FACADE[f.style];
  const R = rng(7777 + i * 131);
  const tint = mulc(rgb(T.tint[f.style] || T.tint.office), 0.85 + R() * 0.25);
  const seed = R();
  const { x0, z0, x1, z1, h } = f;
  const base = -60;
  FW.box(x0, base, z0, x1, base + 4.6, z1, { col: T.night > 0.3 ? [1, 1, 1] : [0.7, 0.7, 0.72], cell: C.shopfront, tw: 5, th: 4.6, ay: base, mode: T.night > 0.3 ? 2 : 0, faces: F.SIDES, fit: true });
  // setback tower: optional narrower upper part for tall fillers
  const tall = h > 30 && R() < 0.6;
  const midH = tall ? base + (h - base) * (0.55 + R() * 0.2) : h;
  FW.box(x0, base + 4.6, z0, x1, midH - 0.6, z1, { col: tint, cell: C[fm.cell], tw: fm.tw, th: fm.fh, ay: midH, fit: true, mode: 1, seed, faces: F.SIDES, seeds: [seed, (seed + 0.37) % 1, (seed + 0.61) % 1, (seed + 0.83) % 1] });
  FW.box(x0 - 0.15, midH - 0.6, z0 - 0.15, x1 + 0.15, midH, z1 + 0.15, { col: P.cap, cell: C.stone, faces: F.SIDES | F.PY | F.NY, top: C.membrane, colTop: mulc(P.roof, 0.85) });
  let rx0 = x0, rz0 = z0, rx1 = x1, rz1 = z1, rh = midH;
  if (tall) {
    const ins = Math.min(x1 - x0, z1 - z0) * (0.15 + R() * 0.15);
    rx0 = x0 + ins; rz0 = z0 + ins; rx1 = x1 - ins; rz1 = z1 - ins; rh = h;
    const st2 = R() < 0.5 ? 'glass' : f.style, fm2 = FACADE[st2];
    FW.box(rx0, midH, rz0, rx1, h - 0.6, rz1, { col: mulc(rgb(T.tint[st2] || T.tint.glass), 0.9), cell: C[fm2.cell], tw: fm2.tw, th: fm2.fh, ay: h, fit: true, mode: 1, seed: (seed + 0.5) % 1, faces: F.SIDES });
    FW.box(rx0 - 0.15, h - 0.6, rz0 - 0.15, rx1 + 0.15, h, rz1 + 0.15, { col: P.cap, cell: C.stone, faces: F.SIDES | F.PY | F.NY, top: C.membrane, colTop: mulc(P.roof, 0.85) });
  }
  // night: crown light line + corner strips
  if (T.night > 0.3) {
    const c = rgb(T.neon[i % T.neon.length]);
    K.FG.box(rx0 - 0.18, rh - 0.42, rz0 - 0.18, rx1 + 0.18, rh - 0.3, rz1 + 0.18, { col: mulc(c, 1.4), faces: F.SIDES });
    if (R() < 0.4) for (const [cx, cz] of [[rx0, rz0], [rx1, rz1]]) K.FG.box(cx - 0.1, Math.max(base + 6, rh - 70), cz - 0.1, cx + 0.1, rh - 0.6, cz + 0.1, { col: mulc(c, 1.3), faces: F.SIDES });
  }
  // rooftop silhouettes: water tank, boxes, antenna with aviation light
  const w = rx1 - rx0, d = rz1 - rz0;
  const G0 = geos();
  const nB = 1 + (R() * 3 | 0);
  for (let k = 0; k < nB; k++) {
    const bw = 2 + R() * Math.min(6, w * 0.3), bd = 2 + R() * Math.min(6, d * 0.3), bh = 1.2 + R() * 3;
    const bx = rx0 + 1 + R() * Math.max(0.1, w - bw - 2), bz = rz0 + 1 + R() * Math.max(0.1, d - bd - 2);
    FW.box(bx, rh, bz, bx + bw, rh + bh, bz + bd, { col: [0.7, 0.72, 0.74], cell: R() < 0.5 ? C.louvre : C.panel, tw: 1.5, th: 1.5, faces: F.NOBOT });
  }
  if (R() < 0.45) {
    const tr = 1.4 + R() * 1.2, tx = rx0 + tr + 1 + R() * Math.max(0.1, w - 2 * tr - 2), tz = rz0 + tr + 1 + R() * Math.max(0.1, d - 2 * tr - 2);
    FW.mesh(G0.cyl12, mtx(tx, rh + 3 + 1.6, tz, tr, 3.2, tr), [0.55, 0.42, 0.32], C.container, 0, 0, [3, 1]);
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) FW.box(tx + lx * tr * 0.6 - 0.1, rh, tz + lz * tr * 0.6 - 0.1, tx + lx * tr * 0.6 + 0.1, rh + 3, tz + lz * tr * 0.6 + 0.1, { col: [0.3, 0.3, 0.3], cell: C.darkmetal });
  }
  if (h > 10 || R() < 0.3) {
    const ah = 6 + R() * 18, ax = (rx0 + rx1) / 2 + (R() - 0.5) * w * 0.4, az = (rz0 + rz1) / 2 + (R() - 0.5) * d * 0.4;
    FW.mesh(G0.cyl6, mtx(ax, rh + ah / 2, az, 0.12, ah, 0.12), [0.5, 0.52, 0.55], C.darkmetal);
    K.blink.push([ax, rh + ah + 0.2, az, 0xff3030, 0.5 + R() * 0.4, 1.4]);
  }
  K.fillerTops.push({ x0: rx0, z0: rz0, x1: rx1, z1: rz1, h: rh, R, i, x0b: x0, z0b: z0, x1b: x1, z1b: z1, midH });
}
