// Rooftop map layouts (gameplay data). Owned by the level designer. See ROOFTOPS.md.
//
// Each layout is plain data (buildings, collider solids, decor hints, pads,
// pickups, spawns, nav graph). A few small helpers at the top keep the data
// readable: building/solid shorthands, gap helpers that place the bot's
// takeoff/landing nodes from the building rectangles, and an automatic
// "walk" linker that connects nav nodes standing on the same roof when the
// straight line between them is free of props and jump pads. The exported
// LAYOUTS objects are in the exact format described in ROOFTOPS.md
// (nav.nodes = [[x,y,z]...], nav.links = [[a,b,type]...]; nav.names is an
// extra debug list of node names).
//
// Distances follow the ROOFTOPS.md movement table (measured with the real
// physics) and were verified with an automated traversal test that runs every
// jump / dash / pad / drop / walk link with the real player physics.
//
// 'proto' is a small hidden test layout used to validate the pipeline.

const PI = Math.PI;
const PR = 0.45;          // body radius used for walk-link clearance (player is 0.42)
const PH = 1.75;          // body height
const STEP = 0.56;        // step-up height

// ---------------------------------------------------------------- helpers
// building: id, rect, roof height, style, roof type, options (parapet, open edges, ...)
function bld(id, x0, z0, x1, z1, h, style, roof, o) {
  return { id, x0, z0, x1, z1, h, style, roof, parapet: 0.35, parapetT: 0.3, ...o };
}
// collider box sitting on a surface at height y (h = box height)
function box(kind, x0, z0, x1, z1, y, h, o) { return { kind, x0, y0: y, z0, x1, y1: y + h, z1, ...o }; }
// spawn facing toward (tx, tz)
function sp(x, y, z, tx = 0, tz = 0) { return [x, y, z, +Math.atan2(-(tx - x), -(tz - z)).toFixed(3)]; }
// yaw that faces a world direction
const FACE = { n: 0, s: PI, e: -PI / 2, w: PI / 2 };
// jump pad. Pads are 1.2 m: the bot only switches to "pad flight" when it gets within 0.8 m of the
// pad center on the ground, so a pad bigger than ~1.2 m launches it early and it steers back onto it.
function pad(x, y, z, vel, to, o) { return { x, y, z, w: 1.2, d: 1.2, vel, to, ...o }; }

// stairs (expanded by rooftops.js into 0.4 m steps) + optional side railings (1 m, per step) so nobody
// strafes off a stair bridge that spans a gap
function stairs(id, x0, z0, x1, z1, y0, y1, rise, rails) {
  const out = [{ kind: 'stairs', id, x0, z0, x1, z1, y0, y1, rise }];
  if (!rails) return out;
  const n = Math.max(1, Math.ceil((y1 - y0) / 0.4 - 1e-6)), ax = rise[1], pos = rise[0] === '+', T = 0.12;
  const a0 = ax === 'x' ? x0 : z0, a1 = ax === 'x' ? x1 : z1, span = a1 - a0;
  for (let i = 0; i < n; i++) {
    const top = y0 + (y1 - y0) * (i + 1) / n;
    const lo = pos ? a0 + span * i / n : a1 - span * (i + 1) / n, hi = pos ? a0 + span * (i + 1) / n : a1 - span * i / n;
    for (const side of [0, 1]) {
      if (ax === 'z') out.push({ kind: 'railing', x0: side ? x1 - T : x0, x1: side ? x1 : x0 + T, z0: lo, z1: hi, y0: top, y1: top + 1 });
      else out.push({ kind: 'railing', z0: side ? z1 - T : z0, z1: side ? z1 : z0 + T, x0: lo, x1: hi, y0: top, y1: top + 1 });
    }
  }
  return out;
}
// railings (1 m high, 0.12 thick) along both long sides of a walkway rect at surface height y
function rails(x0, z0, x1, z1, y, alongX) {
  const T = 0.12;
  return alongX ? [{ kind: 'railing', x0, x1, z0, z1: z0 + T, y0: y, y1: y + 1 }, { kind: 'railing', x0, x1, z0: z1 - T, z1, y0: y, y1: y + 1 }]
    : [{ kind: 'railing', z0, z1, x0, x1: x0 + T, y0: y, y1: y + 1 }, { kind: 'railing', z0, z1, x0: x1 - T, x1, y0: y, y1: y + 1 }];
}

function rectOf(o) { return { x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1 }; }

// Build a layout: resolves named nav nodes, gap helpers, pad links and the
// automatic walk links, and returns the plain layout object.
function make(def) {
  const B = {};
  for (const b of def.buildings) B[b.id] = b;
  // walkable surfaces: building roofs + solids tagged with `surf`
  const SURF = {};
  for (const b of def.buildings) SURF[b.id] = { ...rectOf(b), y: b.h };
  for (const s of def.solids) if (s.surf) SURF[s.surf] = { ...rectOf(s), y: s.y1 };
  const surfY = (k) => { if (!SURF[k]) throw new Error('layout ' + def.name + ': unknown surface ' + k); return SURF[k].y; };

  const nodes = [], names = [], idx = {}, links = [];
  const node = (name, p) => {
    if (idx[name] !== undefined) return idx[name];
    idx[name] = nodes.length; names.push(name); nodes.push(p.map((v) => Math.round(v * 100) / 100));
    return idx[name];
  };
  const N = (k) => { if (idx[k] === undefined) throw new Error('layout ' + def.name + ': unknown nav node ' + k); return idx[k]; };
  const resolve = (v) => (typeof v[2] === 'string' ? [v[0], surfY(v[2]), v[1]] : v);
  const nv = def.nav || {};
  for (const k in nv.nodes || {}) node(k, resolve(nv.nodes[k]));

  const extra = [];   // player-only links (gaps the current bot cannot make): nav.playerOnly
  const link = (a, b, type, po) => { const L = po ? extra : links; if (!L.some((l) => l[0] === a && l[1] === b)) L.push([a, b, type]); };

  // gap helper: [surfA, surfB, t (coordinate along the shared edge), typeAB, typeBA, opts]
  // creates takeoff nodes 0.4 m inside each edge and landing nodes `land` m inside the other roof
  for (const g of nv.gaps || []) {
    const [ka, kb, t, ab, ba, o = {}] = g;
    const A = SURF[ka], Bs = SURF[kb];
    if (!A || !Bs) throw new Error('gap: unknown surface ' + ka + '/' + kb);
    const land = o.land !== undefined ? o.land : 2.2;
    // takeoff inset: 0.4 m inside an open edge, or 0.45 m inside the inner face of a parapet
    const side = A.x1 <= Bs.x0 ? ['e', 'w'] : Bs.x1 <= A.x0 ? ['w', 'e'] : A.z1 <= Bs.z0 ? ['s', 'n'] : ['n', 's'];
    const insOf = (k, e) => { const b = B[k]; if (o.inset !== undefined) return o.inset; return b && b.parapet > 0 && !(b.open || []).includes(e) ? (b.parapetT || 0.3) + 0.45 : 0.4; };
    const insA = insOf(ka, side[0]), insB = insOf(kb, side[1]);
    let pa, la, pb, lb;    // takeoff on A, landing on A, takeoff on B, landing on B
    if (A.x1 <= Bs.x0) { pa = [A.x1 - insA, A.y, t]; lb = [Bs.x0 + land, Bs.y, t]; pb = [Bs.x0 + insB, Bs.y, t]; la = [A.x1 - land, A.y, t]; }
    else if (Bs.x1 <= A.x0) { pa = [A.x0 + insA, A.y, t]; lb = [Bs.x1 - land, Bs.y, t]; pb = [Bs.x1 - insB, Bs.y, t]; la = [A.x0 + land, A.y, t]; }
    else if (A.z1 <= Bs.z0) { pa = [t, A.y, A.z1 - insA]; lb = [t, Bs.y, Bs.z0 + land]; pb = [t, Bs.y, Bs.z0 + insB]; la = [t, A.y, A.z1 - land]; }
    else if (Bs.z1 <= A.z0) { pa = [t, A.y, A.z0 + insA]; lb = [t, Bs.y, Bs.z1 - land]; pb = [t, Bs.y, Bs.z1 - insB]; la = [t, A.y, A.z0 + land]; }
    else throw new Error('gap: surfaces overlap ' + ka + '/' + kb);
    const tag = ka + '>' + kb + '@' + t;
    if (ab) link(node(tag, pa), node(tag + 'L', lb), ab, o.playerOnly);
    if (ba) { const tg2 = kb + '>' + ka + '@' + t; link(node(tg2, pb), node(tg2 + 'L', la), ba, o.playerOnly); }
  }
  // pads: { ..., to: nodeName | [x, z, surf] }
  (def.pads || []).forEach((p, i) => {
    if (!p.to) return;
    // the pad node floats 0.4 m above the pad so the bot's nearest-node search (which penalizes
    // nodes above the bot) does not start a path on a pad it is merely standing next to
    const a = node('pad' + i, [p.x, p.y + 0.4, p.z]);
    const b = typeof p.to === 'string' ? N(p.to) : node('pad' + i + 'L', resolve(p.to));
    link(a, b, 'pad');
  });
  // explicit links: 'a-b' walk both ways, 'a=b:type' both ways, 'a>b:type' one way
  for (const s of nv.links || []) {
    const m = /^([^=>\-:]+)(-|=|>)([^:]+)(?::(\w+))?$/.exec(s);
    if (!m) throw new Error('bad link ' + s);
    const a = N(m[1]), b = N(m[3]), type = m[4] || 'walk';
    link(a, b, type);
    if (m[2] !== '>') link(b, a, type);
  }
  // automatic walk links between nodes on the same surface with a clear straight line
  const obst = [];
  for (const b of def.buildings) obst.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y0: b.base !== undefined ? b.base : -60, y1: b.h });
  for (const s of def.solids) if (!s.noCollide) obst.push(s);
  const pads = (def.pads || []).map((p, i) => ({ i, x0: p.x - (p.w || 2.2) / 2, x1: p.x + (p.w || 2.2) / 2, z0: p.z - (p.d || 2.2) / 2, z1: p.z + (p.d || 2.2) / 2, y: p.y }));
  const onSurf = (p) => Object.keys(SURF).filter((k) => {
    const s = SURF[k];
    return Math.abs(p[1] - s.y) < 0.05 && p[0] > s.x0 + 0.1 && p[0] < s.x1 - 0.1 && p[2] > s.z0 + 0.1 && p[2] < s.z1 - 0.1;
  });
  const clear = (p, q, ia, ib) => {
    const L = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(2, Math.ceil(L / 0.25)), y = Math.min(p[1], q[1]);
    for (let i = 0; i <= n; i++) {
      const x = p[0] + (q[0] - p[0]) * i / n, z = p[2] + (q[2] - p[2]) * i / n;
      for (const o of obst) {
        if (o.y1 <= y + STEP || o.y0 >= y + PH) continue;
        if (x + PR > o.x0 && x - PR < o.x1 && z + PR > o.z0 && z - PR < o.z1) return false;
      }
      for (const pd of pads) {
        if (Math.abs(pd.y - y) > 0.1 || names[ia] === 'pad' + pd.i || names[ib] === 'pad' + pd.i) continue;
        if (x + 0.5 > pd.x0 && x - 0.5 < pd.x1 && z + 0.5 > pd.z0 && z - 0.5 < pd.z1) return false;
      }
    }
    return true;
  };
  if (nv.autoWalk !== false) {
    const surfs = nodes.map((p, i) => onSurf(/^pad\d+$/.test(names[i]) ? Object.assign([p[0], p[1] - 0.4, p[2]]) : p));
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      if (!surfs[i].some((k) => surfs[j].includes(k))) continue;
      if ((nv.noWalk || []).some(([a, b]) => (names[i] === a && names[j] === b) || (names[i] === b && names[j] === a))) continue;
      if (!clear(nodes[i], nodes[j], i, j)) continue;
      // a pad launches whoever steps on it: walk links only lead onto a pad, never away from it
      const pi = /^pad\d+$/.test(names[i]), pj = /^pad\d+$/.test(names[j]);
      if (pi && pj) continue;
      if (!pi) link(i, j, 'walk');
      if (!pj) link(j, i, 'walk');
    }
  }
  const out = { ...def, nav: { nodes, links, names, playerOnly: extra } };
  for (const p of out.pads || []) delete p.to;
  return out;
}

// ======================================================================
// NEON DISTRICT
// Night downtown. Two spawn blocks (west office / east hotel) face a broad
// central plaza tower whose glowing spire carries the mega health. Three
// ways across: the high north route (glass towers + skybridges into the
// billboard tower and its suspended walkway down onto the spire), the
// center (dash gaps onto the plaza, pads onto the spire) and the low south
// route (quick hops over small shops onto the parking deck).
// ======================================================================
const neon = make({
  name: 'Neon District', desc: 'Night downtown: glass towers, skybridges and a neon spire over the plaza.', theme: 'neon',
  killY: -12, sky: 0x0b0f1e, fogNear: 70, fogFar: 280, fogColor: 0x1a1430,
  buildings: [
    // west block
    bld('W1', -52, -11, -38, 11, 1, 'office', 'gravel', { parapet: 0.4, open: ['e', 's'], accent: 0x22f0ff }),
    bld('W2', -34, -8, -16, 6, 2, 'residential', 'deck', { open: ['w', 'e', 's'] }),
    bld('W3', -49, -34, -35, -17, 5, 'glass', 'helipad', { open: ['e', 's'], accent: 0x22f0ff }),
    bld('W4', -47, 15, -31, 33, 0, 'hotel', 'deck', { open: ['n', 'e'], accent: 0xff2bd6 }),
    bld('W5', -27, 16, -18, 27, 1, 'residential', 'flat', { open: ['w', 'e'] }),
    // center
    bld('C', -11, -11, 11, 11, 2, 'tower', 'deck', { open: ['n', 's', 'w', 'e'], accent: 0x7ff7ff }),
    bld('C2', -4, -4, 4, 4, 6, 'tower', 'helipad', { base: 2, open: ['n', 'e', 'w'], accent: 0xff2bd6 }),
    bld('N1', -12, -33, 12, -20.5, 5, 'office', 'flat', { open: ['w', 'e', 's'], accent: 0xffd23a }),
    bld('S1', -14, 19, 14, 33, 0, 'parking', 'flat', { parapet: 0.45, open: ['n', 'w', 'e'] }),
    // east block
    bld('E1', 37, -12, 52, 10, 1, 'hotel', 'gravel', { parapet: 0.4, open: ['w', 's'], accent: 0xff2bd6 }),
    bld('E2', 15.5, -6, 33, 9, 2, 'office', 'flat', { open: ['w', 'e'] }),
    bld('E3', 34, -35, 47, -18, 5, 'office', 'steel', { open: ['w', 's'], accent: 0xffd23a }),
    bld('E4', 31, 13, 48, 31, 0, 'glass', 'deck', { open: ['n', 'w'], accent: 0x22f0ff }),
    bld('E5', 17, 17, 27, 28, 1, 'residential', 'gravel', { open: ['w', 'e'] }),
  ],
  solids: [
    // W1 spawn office: roof access hut, ac units, back billboard
    box('stairhouse', -51.6, -3, -47.5, 2, 1, 3),
    box('ac', -44.5, 2.5, -42, 5, 1, 1.4), box('ac', -41.3, 2.7, -39.5, 4.5, 1, 1.2),
    box('billboard', -51.9, 4, -51.3, 10.6, 1, 6, { variant: 'neon' }),
    // W2 residential: water tank, skylight, vent
    box('watertower', -32.5, -7, -29.5, -4, 2, 3.4),
    box('skylight', -24.5, 0.5, -21, 3.5, 2, 0.8), box('vent', -28.5, 1.5, -26.9, 3.2, 2, 1.3),
    // W3 glass tower: raised helipad deck (stairs), ac, vent
    box('platform', -48.6, -33.6, -41.5, -26.5, 5, 2.8, { surf: 'W3H', variant: 'helipad' }),
    { kind: 'stairs', id: 'w3stairs', x0: -41.5, z0: -30, x1: -37.5, z1: -28, y0: 5, y1: 7.8, rise: '-x' },
    box('ac', -40.5, -22.5, -38, -20, 5, 1.3), box('vent', -46, -24, -44.4, -22.4, 5, 1.1),
    // W4 hotel deck: rooftop bar + planters
    box('kiosk', -45, 24, -40.5, 29, 0, 2.6, { variant: 'bar' }), box('planter', -37, 21, -35.4, 25, 0, 0.9),
    box('planter', -37, 28, -35.4, 32, 0, 0.9),
    // W5 small block
    box('ac', -25.5, 23.5, -23, 26, 1, 1.3),
    // center plaza: low cover around the spire
    box('planter', -9.5, -9.5, -7.2, -7.8, 2, 0.9), box('planter', 7.2, 7.8, 9.5, 9.5, 2, 0.9),
    box('kiosk', 6.8, -9.6, 9.6, -7.4, 2, 2.3, { variant: 'neon' }), box('kiosk', -9.6, 7.4, -6.8, 9.6, 2, 2.3, { variant: 'neon' }),
    box('skylight', 3, 6.5, 6, 8.5, 2, 0.7),
    // suspended walkway: billboard tower -> spire top (3 m over the plaza)
    { kind: 'stairs', id: 'walk', x0: -1.5, z0: -20.5, x1: 1.5, z1: -4, y0: 5, y1: 6, rise: '+z' },
    ...rails(-1.5, -20.5, 1.5, -11, 5.333, false),
    // stair bridge: plaza south edge -> parking deck
    ...stairs('sbridge', -2.5, 11, 2.5, 19, 0, 2, '-z', true),
    // N1 billboard tower: giant billboard on the north edge, ac + vents
    box('billboard', -10, -33, 10, -32.3, 5, 6.5, { variant: 'huge' }),
    box('ac', -10, -25.5, -7.5, -23, 5, 1.4), box('vent', 6.5, -26, 8.3, -24.2, 5, 1.2),
    // skybridges at y = 5 (the east one is broken: 8.5 m expert dash gap)
    box('bridge', -35, -29.5, -12, -26.5, 4.4, 0.6, { surf: 'BW' }), ...rails(-35, -29.5, -12, -26.5, 5, true),
    box('bridge', 12, -28, 16.5, -25, 4.4, 0.6, { surf: 'BE2', variant: 'broken' }), ...rails(12, -28, 16.5, -25, 5, true),
    box('bridge', 25, -28, 34, -25, 4.4, 0.6, { surf: 'BE1', variant: 'broken' }), ...rails(25, -28, 34, -25, 5, true),
    // S1 parking deck: elevator hut, barriers, back billboards
    box('stairhouse', -3, 28, 3, 32, 0, 3),
    box('crate', -10, 24, -7, 25, 0, 1.0, { variant: 'barrier' }), box('crate', 7, 24, 10, 25, 0, 1.0, { variant: 'barrier' }),
    box('billboard', -12, 32.4, -4, 33, 0, 5.5, { variant: 'neon' }), box('billboard', 4, 32.4, 12, 33, 0, 5.5, { variant: 'neon' }),
    // E1 hotel spawn: water tower, ac pair, tank cluster
    box('watertower', 47.5, -10.5, 50.5, -7.5, 1, 4.2), box('ac', 43.5, 2.5, 46, 5, 1, 1.4), box('ac', 46.2, 2.5, 48.2, 4.5, 1, 1.2),
    box('tank', 49.2, 5.5, 51.5, 9.5, 1, 1.8),
    // E2 office: skylight strip, ac
    box('skylight', 20, -4.5, 30, -2.5, 2, 0.8), box('ac', 28, 5, 30.5, 7.5, 2, 1.4),
    // E3 comm office: antenna deck (stairs), ac
    box('platform', 41, -34.5, 46.5, -29, 5, 3.2, { surf: 'E3H', variant: 'antenna_deck' }),
    { kind: 'stairs', id: 'e3stairs', x0: 37, z0: -33, x1: 41, z1: -31, y0: 5, y1: 8.2, rise: '+x' },
    box('antenna_base', 44.6, -34.2, 46.2, -32.6, 8.2, 2.4),
    box('ac', 37, -22.5, 39.5, -20, 5, 1.3),
    // E4 glass deck: planters + lounge kiosk
    box('planter', 35, 20, 36.6, 26, 0, 0.9), box('kiosk', 42, 23, 46, 27.5, 0, 2.6, { variant: 'lounge' }),
    // E5 small block: vent stack
    box('vent', 20.5, 24.5, 22.5, 26.5, 1, 2.4),
  ],
  decor: [
    { kind: 'billboard_face', x: 0, y: 8.25, z: -32.3, w: 20, h: 6.5, rot: 0, variant: 'huge' },
    { kind: 'billboard_face', x: -51.3, y: 4, z: 7.3, w: 6.6, h: 6, rot: -PI / 2, variant: 'neon' },
    { kind: 'billboard_face', x: -8, y: 2.75, z: 32.4, w: 8, h: 5.5, rot: 0, variant: 'neon' },
    { kind: 'billboard_face', x: 8, y: 2.75, z: 32.4, w: 8, h: 5.5, rot: 0, variant: 'neon' },
    { kind: 'billboard_face', x: -16, y: -6, z: -1, w: 10, h: 7, rot: -PI / 2, variant: 'wall' },
    { kind: 'billboard_face', x: 15.5, y: -6, z: 1.5, w: 10, h: 7, rot: PI / 2, variant: 'wall' },
    { kind: 'neon_sign', x: -35, y: 0, z: -25.5, w: 6, h: 2.4, rot: -PI / 2, variant: 'cyan' },
    { kind: 'neon_sign', x: 34, y: 0, z: -26.5, w: 6, h: 2.4, rot: PI / 2, variant: 'amber' },
    { kind: 'neon_sign', x: -4, y: 3.2, z: 0, w: 4, h: 1.6, rot: PI / 2, variant: 'magenta' },
    { kind: 'neon_sign', x: 4, y: 3.2, z: 0, w: 4, h: 1.6, rot: -PI / 2, variant: 'magenta' },
    { kind: 'antenna', x: 45.4, y: 10.6, z: -33.4, w: 0.5, h: 14, d: 0.5, variant: 'mast' },
    { kind: 'antenna', x: -45, y: 7.8, z: -30, w: 0.3, h: 5, d: 0.3, variant: 'whip' },
    { kind: 'banner', x: 20.5, y: 5, z: -26.5, w: 7, h: 0.1, rot: 0, variant: 'broken_bridge_cables' },
    { kind: 'string_lights', x: 0, y: 4.2, z: 23, w: 26, rot: 0 },
    { kind: 'string_lights', x: -39, y: 3, z: 24, w: 14, rot: PI / 2 },
    { kind: 'light', x: -50, y: 4.6, z: -9.5, variant: 'flood' },
    { kind: 'light', x: 50, y: 4.6, z: -10.5, variant: 'flood' },
  ],
  pads: [
    { x: -46, y: 1, z: -8.4, w: 1.2, d: 1.2, vel: [0, 16, -12], to: [-46, -20.5, 'W3'] },
    { x: 44.5, y: 1, z: -9.4, w: 1.2, d: 1.2, vel: [0, 16, -12], to: [44.5, -21, 'E3'] },
    { x: -7.5, y: 2, z: 0, w: 1.2, d: 1.2, vel: [8, 16, 0], to: [-1.6, 0, 'C2'], color: 0xff2bd6 },
    { x: 7.5, y: 2, z: 0, w: 1.2, d: 1.2, vel: [-8, 16, 0], to: [1.6, 0, 'C2'], color: 0xff2bd6 },
  ],
  pickups: [
    { kind: 'mega', x: 0, y: 6, z: 0 },
    { kind: 'health', x: -25.5, y: 2, z: -3 }, { kind: 'health', x: 24.5, y: 2, z: 3 },
    { kind: 'health', x: -7, y: 0, z: 29 }, { kind: 'health', x: -5, y: 5, z: -27 },
  ],
  spawns: [
    sp(-48, 1, 7.5), sp(-44, 1, -5), sp(-46, 5, -19.5), sp(-40, 0, 20), sp(-22.5, 1, 20.5),
    sp(47, 1, -3), sp(43, 1, 7.5), sp(43, 5, -19.5), sp(39, 0, 18.5), sp(6, 0, 28), sp(5, 5, -28),
  ],
  nav: {
    nodes: {
      w1a: [-45.5, -4.5, 'W1'], w1c: [-46, 7, 'W1'], w1d: [-40, -6, 'W1'],
      w2a: [-25.5, -3, 'W2'], w2b: [-22, 4.5, 'W2'],
      w3a: [-42, -24, 'W3'], bw0: [-36, -28, 'W3'], w3s0: [-36.8, 5, -29], w3h: [-44, 7.8, -29], w3hd: [-42.7, -27.7, 'W3H'],
      bwm: [-23.5, 5, -28],
      n1a: [-5, -27, 'N1'], n1b: [5, -28, 'N1'], bw1: [-11, -28, 'N1'], be1: [11, -26.5, 'N1'], wk0: [0, 5, -22],
      be2e: [14.2, 5, -26.5], be1e: [29.5, 5, -26.5],
      e3a: [40, -25, 'E3'], be0: [35, -26.5, 'E3'], e3s0: [36.3, 5, -32], e3h: [43.5, 8.2, -31.2], e3hd: [43.5, -30.2, 'E3H'],
      wkm: [0, 5.67, -12.25], wk1: [0, 6, -2.8],
      ca: [-5.5, -7.5, 'C'], cb: [5.5, -6, 'C'], cc: [-5.5, 6.5, 'C'], cd: [5.5, 4.8, 'C'], sb0: [0, 2, 9.6],
      cw: [-6, -2.6, 'C'], ce: [6, 2.6, 'C'], cs1: [2.4, 6, 'C'], cs2: [-2.6, 6, 'C'],
      c2w: [-2.8, -2.4, 'C2'], c2e: [2.8, 2.4, 'C2'], c2s1: [2.4, 2.8, 'C2'], c2s2: [-2.4, 2.8, 'C2'],
      sbm: [0, 1.2, 15.0], sb1: [0, 0, 20.6],
      w4a: [-39, 20, 'W4'], w4b: [-33, 27, 'W4'], w5a: [-22.5, 21, 'W5'],
      s1a: [-6, 22, 'S1'], s1b: [6, 22, 'S1'], s1c: [-8, 28.5, 'S1'], s1d: [8, 28.5, 'S1'],
      e5a: [22, 21, 'E5'], e4a: [39, 20, 'E4'],
      e1a: [44, -2, 'E1'], e1b: [41, 6, 'E1'], e2a: [24.5, 3, 'E2'], e2b: [21, -0.5, 'E2'],
    },
    gaps: [
      ['W1', 'W2', -1, 'jump', 'jump'],
      ['W1', 'W4', -41.5, 'jump', 'jump'],
      ['W4', 'W5', 21, 'jump', 'jump'],
      ['W5', 'S1', 22.5, 'jump', 'jump'],
      ['S1', 'E5', 22.5, 'jump', 'jump'],
      ['E5', 'E4', 22, 'jump', 'jump'],
      ['E1', 'E4', 42, 'jump', 'jump'],
      ['E1', 'E2', 1, 'jump', 'jump'],
      ['W2', 'C', -3, 'jump', 'jump'],
      ['E2', 'C', 3, 'jump', 'jump'],
      ['N1', 'C', -5, 'dash', null],
      ['N1', 'C', 5, 'dash', null],
      ['W3', 'W1', -41, 'jump', null],
      ['E3', 'E1', 39.5, 'jump', null],
      ['W2', 'W4', -32.5, 'dash', null],
      ['BE2', 'BE1', -26.5, 'dash', 'dash', { playerOnly: true }],   // broken skybridge: expert gap
    ],
    links: [
      'bw0-bwm', 'bwm-bw1', 'be1-be2e', 'be1e-be0',
      'wk0-wkm', 'wkm-wk1', 'sb0-sbm', 'sbm-sb1',
      'w3s0-w3h', 'e3s0-e3h',
      'w3hd>w3a:drop', 'e3hd>e3a:drop',
      'c2w>cw:drop', 'c2e>ce:drop', 'c2s1>cs1:drop', 'c2s2>cs2:drop',
    ],
  },
});

// ======================================================================
// INDUSTRIAL HEIGHTS
// Hazy factory district. A sunken crane yard (containers for cover) sits
// between a ring of factory roofs. A 62 m steel catwalk crosses high over the
// yard from the east water-works to the west mill; its central platform holds
// the mega (pads from the yard). Halves: south foundry side / north refinery
// side. Routes: west ring (foundry - silo shed - catwalk stairs - mill), east
// ring (mirror), and the center (yard via stairs/dash drops, or the catwalk).
// ======================================================================
const industrial = make({
  name: 'Industrial Heights', desc: 'Factory roofs ringing a crane yard, crossed by a high steel catwalk.', theme: 'industrial',
  killY: -12, sky: 0x8a7a68, fogNear: 60, fogFar: 240, fogColor: 0x9a8670,
  buildings: [
    bld('Y', -15, -11, 15, 11, 0, 'industrial', 'steel', { parapet: 0.45, open: ['n', 's'], accent: 0xffb020 }),
    // south (foundry side)
    bld('S1', -30, 20.5, -5, 36, 3, 'industrial', 'steel', { parapet: 0.4, open: ['n', 'e', 'w'], facade: 'sawtooth' }),
    bld('S2', -1, 19, 22, 37, 4, 'industrial', 'gravel', { open: ['w', 'n', 'e'], facade: 'brick' }),
    bld('S3', 30.5, -2, 46, 24, 4, 'industrial', 'steel', { open: ['w', 'n'], facade: 'waterworks' }),
    bld('SW', -46, 8, -34.5, 28, 3, 'industrial', 'flat', { open: ['e', 'n'], facade: 'silo' }),
    // north (refinery side)
    bld('N1', 5, -37, 31, -20.5, 3, 'industrial', 'gravel', { parapet: 0.4, open: ['s', 'w', 'e'], facade: 'refinery' }),
    bld('N2', -23, -36, 1, -19, 4, 'industrial', 'steel', { open: ['e', 's', 'w'], facade: 'concrete' }),
    bld('N3', -47, -25, -31.5, 2, 4, 'industrial', 'steel', { open: ['e', 's'], facade: 'mill' }),
    bld('NE', 34.5, -26, 47, -8, 3, 'industrial', 'flat', { open: ['w', 's'], facade: 'shed' }),
  ],
  solids: [
    // high catwalk across the yard + central mega platform (y = 4)
    box('walkway', -31.5, -1, 30.5, 1, 3.6, 0.4, { surf: 'CW', variant: 'catwalk' }),
    box('platform', -2.5, -2.5, 2.5, 2.5, 3.6, 0.4, { surf: 'CP', variant: 'grate' }),
    // yard: containers and crates
    box('container', -12.5, -6, -10, 0, 0, 2.6, { variant: 'blue' }), box('container', 10, 0, 12.5, 6, 0, 2.6, { variant: 'rust' }),
    box('crate', -6, -4.6, -3.4, -3.2, 0, 1.2), box('crate', 3.4, 3.2, 6, 4.6, 0, 1.2),
    box('crate', -14.6, 2, -13.2, 4.4, 0, 1.0, { variant: 'barrier' }), box('crate', 13.2, -4.4, 14.6, -2, 0, 1.0, { variant: 'barrier' }),
    // stairs yard <-> foundry / refinery
    ...stairs('ys', -13, 11, -10, 20.5, 0, 3, '+z', true),
    ...stairs('yn', 10, -20.5, 13, -11, 0, 3, '-z', true),
    // catwalk stairs on the outer ring
    ...stairs('cws', -42.2, 2, -40.2, 8, 3, 4, '-z', true),
    ...stairs('cwn', 40.2, -8, 42.2, -2, 3, 4, '+z', true),
    // catwalk handrails where it hangs over the void (open over the yard so you can drop in)
    ...rails(-31.5, -1, -15, 1, 4, true), ...rails(15, -1, 30.5, 1, 4, true),
    // S1 foundry: saw-tooth skylight rows, machine, vent stack
    box('skylight', -27, 24, -20, 25.4, 3, 1.0, { variant: 'sawtooth' }), box('skylight', -27, 29.5, -20, 30.9, 3, 1.0, { variant: 'sawtooth' }),
    box('machine', -16, 24, -13, 27, 3, 1.5), box('vent', -9, 32, -7.5, 33.5, 3, 4, { variant: 'stack' }),
    // S2 press hall: tower crane base, ac, low pipe run
    box('machine', 14, 30, 17, 33, 4, 10, { variant: 'crane_base' }), box('ac', 3, 25, 6, 28, 4, 1.4),
    box('pipe', 2, 34, 12, 34.6, 4, 0.5),
    // S3 water works: water tower deck (stairs), vent
    box('platform', 38, 8, 45, 15, 4, 4, { surf: 'WTD', variant: 'tower_deck' }),
    { kind: 'stairs', id: 'wts', x0: 35, z0: 10, x1: 38, z1: 12, y0: 4, y1: 8, rise: '+x' },
    box('watertower', 39.8, 9.8, 43.2, 13.2, 8, 4), box('vent', 32.5, 5, 34.5, 7, 4, 2.2), box('ac', 43, 18, 45.5, 20.5, 4, 1.3),
    // SW silo shed: tank, crate
    box('tank', -45.5, 12, -42.5, 15.5, 3, 2.5), box('crate', -38, 18, -36.5, 19.5, 3, 1.2),
    // N1 refinery: tank, pipe rack, skylight
    box('tank', 20, -34, 24, -30, 3, 3), box('pipe', 8, -26, 18, -25.4, 3, 0.5), box('skylight', 14, -31, 19, -29.6, 3, 1.0),
    // N2: crane base, container, vent fan
    box('machine', -17, -33, -14, -30, 4, 10, { variant: 'crane_base' }), box('container', -6, -34, -3.6, -28, 4, 2.6, { variant: 'green' }),
    box('vent', -20.5, -26, -18.5, -24, 4, 1.4, { variant: 'fan' }),
    // N3 mill: raised steel perch (stairs) with chimney, container
    box('platform', -45.5, -23.5, -39.5, -17.5, 4, 3.6, { surf: 'N3P', variant: 'steel_deck' }),
    { kind: 'stairs', id: 'n3s', x0: -39.5, z0: -21.5, x1: -36, z1: -19.5, y0: 4, y1: 7.6, rise: '-x' },
    box('vent', -45.2, -23.2, -43.2, -21.2, 7.6, 6, { variant: 'chimney' }), box('container', -35, -10, -32.6, -4, 4, 2.6, { variant: 'rust' }),
    // NE shed: machine
    box('machine', 40, -22, 43, -19, 3, 1.6),
  ],
  decor: [
    { kind: 'crane', x: 15.5, y: 14, z: 31.5, w: 36, h: 1.6, rot: 2.4, variant: 'tower_jib' },
    { kind: 'crane', x: -15.5, y: 14, z: -31.5, w: 32, h: 1.6, rot: -0.7, variant: 'tower_jib' },
    { kind: 'light', x: 0, y: 7, z: 0, variant: 'hook_lamp' },
    { kind: 'light', x: -44.2, y: 13.6, z: -22.2, variant: 'beacon' },
    { kind: 'fan', x: -19.5, y: 5.4, z: -25, w: 1.8, variant: 'vent' },
    { kind: 'billboard_face', x: 30.5, y: -3, z: 12, w: 14, h: 6, rot: -PI / 2, variant: 'industrial' },
    { kind: 'billboard_face', x: -31.5, y: -3, z: -12, w: 14, h: 6, rot: PI / 2, variant: 'industrial' },
    { kind: 'banner', x: 18, y: 1.5, z: -20.5, w: 10, h: 2, rot: PI, variant: 'hazard' },
    { kind: 'string_lights', x: 0, y: 5.8, z: 0, w: 60, rot: PI / 2, variant: 'catwalk_lamps' },
  ],
  pads: [
    pad(0, 0, 7, [0, 16, -7], [0, 0.9, 'CP'], { color: 0xffb020 }),
    pad(0, 0, -7, [0, 16, 7], [0, -0.9, 'CP'], { color: 0xffb020 }),
  ],
  pickups: [
    { kind: 'mega', x: 0, y: 4, z: 0 },
    { kind: 'health', x: -10, y: 3, z: 28 }, { kind: 'health', x: 10, y: 3, z: -28 },
    { kind: 'health', x: 5, y: 0, z: 8.5 }, { kind: 'health', x: -5, y: 0, z: -8.5 },
  ],
  spawns: [
    sp(-24, 3, 27.5), sp(-12, 3, 33), sp(10, 4, 29), sp(-40, 3, 22), sp(38, 4, 3),
    sp(24, 3, -25), sp(12, 3, -33), sp(-10, 4, -24), sp(38, 3, -16), sp(-38, 4, -6),
  ],
  nav: {
    nodes: {
      y1: [-9, -7.5, 'Y'], y2: [9, 7.5, 'Y'], y3: [-8, 6, 'Y'], y4: [8, -6, 'Y'], y5: [-2.5, 0, 'Y'], y6: [2.5, 0, 'Y'],
      ys0: [-11.5, 9.8, 'Y'], ysm: [-11.5, 1.875, 16.3], ys1: [-11.5, 21.6, 'S1'],
      yn0: [11.5, -9.8, 'Y'], ynm: [11.5, 1.875, -16.3], yn1: [11.5, -21.6, 'N1'],
      cww: [-30, 0, 'CW'], cw1: [-8, 0, 'CW'], cp: [0, 0, 'CP'], cw2: [8, 0, 'CW'], cwe: [29, 0, 'CW'],
      n3e: [-33, 0, 'N3'], s3w: [32, 0, 'S3'],
      s1a: [-24, 27.5, 'S1'], s1b: [-12, 30, 'S1'], s2a: [10, 27, 'S2'], s2b: [3, 31, 'S2'],
      s3a: [38, 3, 'S3'], s3b: [37, 19, 'S3'], s3n: [41.2, -0.8, 'S3'], s3st: [34.3, 4, 11], wtd: [38.9, 8, 11], wtdc: [38.9, 14.2, 'WTD'], wtdS: [41.5, 13.8, 'WTD'], s3c: [41.5, 18.5, 'S3'],
      swa: [-40, 18, 'SW'], sws: [-41.2, 9, 'SW'],
      n1a: [24, -25, 'N1'], n1b: [12, -31, 'N1'], n2a: [-10, -24, 'N2'], n2b: [-3, -24, 'N2'],
      n3a: [-38, -6, 'N3'], n3s: [-41.2, 0.8, 'N3'], n3st: [-35.3, 4, -20.5], n3p: [-40.6, 7.6, -20.5], n3pd: [-42.5, -18.7, 'N3P'], n3c: [-42.5, -13.5, 'N3'],
      nea: [40, -16, 'NE'], nes: [41.2, -9, 'NE'],
    },
    gaps: [
      ['S1', 'S2', 28, 'jump', 'jump'],
      ['S1', 'SW', 24, 'jump', 'jump'],
      ['S1', 'Y', -6.5, 'dash', null],
      ['S2', 'Y', 8, 'jump', null],
      ['N1', 'N2', -28, 'jump', 'jump'],
      ['N1', 'NE', -23, 'jump', 'jump'],
      ['N1', 'Y', 6.5, 'dash', null],
      ['N2', 'Y', -8, 'jump', null],
      ['S2', 'S3', 21.5, 'dash', 'dash', { playerOnly: true }],    // expert 8.5 m
      ['N2', 'N3', -22, 'dash', 'dash', { playerOnly: true }],    // expert 8.5 m
    ],
    links: [
      'ys0-ysm', 'ysm-ys1', 'yn0-ynm', 'ynm-yn1',
      'cww-n3e', 'cwe-s3w', 'sws-n3s', 'nes-s3n',
      's3st-wtd', 'n3st-n3p', 'wtdS>s3c:drop', 'n3pd>n3c:drop',
      'cw1>y3:drop', 'cw2>y4:drop',
    ],
  },
});

// ======================================================================
// SKYLINE GARDENS
// Golden-hour garden roofs. The centerpiece is a hotel pool terrace: a sunken
// pool (falling in is safe, 1.2 m deep, steps out) with the mega on a small
// island, a dive tower on the west deck, and garden stair-walkways rising onto
// the terrace. Two tall glass towers (pads) give long, risky dives onto the
// terrace corners. Halves: south garden quarter / north grove quarter.
// Routes: west (garden walkway - atrium - pad - glass tower), center (pool
// terrace), east (grove walkway - greenhouse atrium - pad - glass tower).
// ======================================================================
const gardens = make({
  name: 'Skyline Gardens', desc: 'Golden-hour roof gardens around a hotel pool terrace and two glass towers.', theme: 'gardens',
  killY: -12, sky: 0xf2b77a, fogNear: 90, fogFar: 320, fogColor: 0xf0c49a,
  buildings: [
    // center: pool hotel (roof = pool floor 2.8; the deck at 4.0 is built from solids)
    bld('P', -14, -12, 14, 12, 2.8, 'hotel', 'pool', { parapet: 0, accent: 0x3ad0e0 }),
    // south garden quarter
    bld('SG1', -34, 18, -12, 36, 2, 'residential', 'garden', { open: ['n', 'e'] }),
    bld('SG2', -8, 18, 16, 38, 3, 'greenhouse', 'garden', { open: ['w', 'n', 'e'] }),
    bld('SG3', 25, 8, 38, 26, 7, 'glass', 'deck', { open: ['w', 'n'], accent: 0xffe2a0 }),
    bld('EG', 30, -10, 42, 4, 4, 'greenhouse', 'garden', { open: ['n', 's'] }),
    // north grove quarter
    bld('NG1', 12, -36, 34, -18, 2, 'residential', 'garden', { open: ['s', 'w'] }),
    bld('NG2', -16, -38, 8, -18, 3, 'office', 'deck', { open: ['e', 's', 'w'] }),
    bld('NG3', -38, -26, -25, -8, 7, 'glass', 'deck', { open: ['e', 's'], accent: 0xa0e8ff }),
    bld('WG', -42, -4, -30, 10, 4, 'residential', 'garden', { open: ['n', 's'] }),
  ],
  solids: [
    // pool terrace deck (y = 4.0) around the 14 x 10 basin, island in the middle, dive tower, pool steps
    box('platform', -14, -12, 14, -5, 2.8, 1.2, { surf: 'PN', variant: 'pool_deck' }),
    box('platform', -14, 5, 14, 12, 2.8, 1.2, { surf: 'PS', variant: 'pool_deck' }),
    box('platform', -14, -12, -7, 12, 2.8, 1.2, { surf: 'PW', variant: 'pool_deck' }),
    box('platform', 7, -12, 14, 12, 2.8, 1.2, { surf: 'PE', variant: 'pool_deck' }),
    box('pool_edge', -1.6, -1.6, 1.6, 1.6, 2.8, 1.2, { surf: 'ISL', variant: 'island' }),
    ...stairs('pst1', 4.4, 3.2, 7, 5, 2.8, 4, '+x'),
    ...stairs('pst2', -7, -5, -4.4, -3.2, 2.8, 4, '-x'),
    box('platform', -12, -3, -9, 0, 4, 2.4, { surf: 'DIV', variant: 'dive_tower' }),
    ...stairs('divst', -12, -5.5, -9, -3, 4, 6.4, '+z'),
    box('crate', 4, -11.6, 7.5, -10.6, 4, 0.45, { variant: 'lounger' }), box('crate', 4, -9.9, 7.5, -8.9, 4, 0.45, { variant: 'lounger' }),
    box('planter', 12.2, 2.2, 13.8, 3.8, 4, 0.9, { variant: 'palm' }), box('kiosk', -6.5, 8.6, -2.5, 11.6, 4, 2.4, { variant: 'pool_bar' }),
    // garden walkways (stairs with rails) onto the terrace and to the atriums
    ...stairs('wkSP', -14, 12, -11, 18, 2, 4, '-z', true),
    ...stairs('wkNP', 11, -18, 14, -12, 2, 4, '+z', true),
    ...stairs('wkSW', -33, 10, -30, 18, 2, 4, '-z', true),
    ...stairs('wkNE', 30, -18, 33, -10, 2, 4, '+z', true),
    // SG1 garden: tree planters, hedge, shed
    box('planter', -33, 24.5, -31.2, 26.3, 2, 0.9, { variant: 'tree' }), box('planter', -24, 30.5, -22.2, 32.3, 2, 0.9, { variant: 'tree' }),
    box('planter', -17.5, 23, -15.7, 24.8, 2, 0.9, { variant: 'tree' }), box('planter', -28, 27, -20, 27.8, 2, 0.9, { variant: 'hedge' }),
    box('kiosk', -33.5, 32, -29.5, 35.5, 2, 2.5, { variant: 'shed' }),
    // SG2 greenhouse roof
    box('greenhouse', 1, 27, 11, 33, 3, 3.2), box('planter', -5, 24, -3.4, 30, 3, 0.9, { variant: 'hedge' }), box('ac', 12, 33.5, 14.5, 36, 3, 1.3),
    // SG3 glass tower: glass pyramid skylight, ac
    box('skylight', 28, 14, 32.5, 18.5, 7, 1.2, { variant: 'pyramid' }), box('ac', 35, 22.5, 37.5, 25, 7, 1.3),
    // EG greenhouse atrium roof
    box('greenhouse', 36, -8, 41, -2, 4, 3), box('planter', 40, 1.5, 41.6, 3.1, 4, 0.9, { variant: 'tree' }),
    // NG1 grove: trees, gazebo
    box('planter', 30.2, -32, 32, -30.2, 2, 0.9, { variant: 'tree' }), box('planter', 22.2, -24.3, 24, -22.5, 2, 0.9, { variant: 'tree' }),
    box('planter', 15.7, -30.8, 17.5, -29, 2, 0.9, { variant: 'tree' }), box('kiosk', 24, -35, 28, -31.8, 2, 2.6, { variant: 'gazebo' }),
    // NG2: glass pavilion, planters
    box('greenhouse', -12, -33, -4, -27, 3, 3.2, { variant: 'pavilion' }), box('planter', 2, -30, 3.6, -24, 3, 0.9, { variant: 'hedge' }),
    // NG3 glass tower: water feature tank, ac
    box('tank', -36, -24, -32.5, -20.5, 7, 1.4, { variant: 'fountain' }), box('ac', -29, -14, -26.5, -11.5, 7, 1.3),
    // WG atrium: glass dome, planter
    box('greenhouse', -40.5, 1, -35, 7, 4, 3, { variant: 'dome' }), box('planter', -41.5, 8, -39.9, 9.6, 4, 0.9, { variant: 'tree' }),
  ],
  decor: [
    { kind: 'pool_water', x: 0, y: 3.75, z: 0, w: 14, h: 0.1, d: 10 },
    { kind: 'tree', x: -32.1, y: 2.9, z: 25.4, h: 4.5 }, { kind: 'tree', x: -23.1, y: 2.9, z: 31.4, h: 5 },
    { kind: 'tree', x: -16.6, y: 2.9, z: 23.9, h: 4 }, { kind: 'tree', x: 40.8, y: 4.9, z: 2.3, h: 4 },
    { kind: 'tree', x: 31.1, y: 2.9, z: -31.1, h: 5 }, { kind: 'tree', x: 23.1, y: 2.9, z: -23.4, h: 4.5 },
    { kind: 'tree', x: 16.6, y: 2.9, z: -29.9, h: 4 }, { kind: 'tree', x: -40.7, y: 4.9, z: 8.8, h: 4 },
    { kind: 'tree', x: 13, y: 4.9, z: 3, h: 5, variant: 'palm' },
    { kind: 'string_lights', x: -23, y: 5, z: 27.4, w: 20, rot: 0 },
    { kind: 'string_lights', x: 0, y: 7.5, z: 0, w: 28, rot: PI / 2, variant: 'pool' },
    { kind: 'banner', x: -10.5, y: 7.4, z: -1.5, w: 0.1, h: 3, rot: 0, variant: 'dive_board' },
    { kind: 'billboard_face', x: 25, y: -2, z: 17, w: 12, h: 7, rot: -PI / 2, variant: 'garden' },
    { kind: 'billboard_face', x: -25, y: -2, z: -17, w: 12, h: 7, rot: PI / 2, variant: 'garden' },
    { kind: 'light', x: 0, y: 4.2, z: 0, variant: 'pool_glow' },
  ],
  pads: [
    pad(14.5, 3, 24, [14, 16, 0], [28.5, 23.5, 'SG3'], { color: 0xffd060 }),
    pad(-14.5, 3, -24, [-14, 16, 0], [-28.5, -23.5, 'NG3'], { color: 0xffd060 }),
    pad(34, 4, 2.6, [0, 15, 9], [34, 11.5, 'SG3'], { color: 0xffd060 }),
    pad(-34, 4, -2.6, [0, 15, -9], [-34, -11.5, 'NG3'], { color: 0xffd060 }),
  ],
  pickups: [
    { kind: 'mega', x: 0, y: 4, z: 0 },
    { kind: 'health', x: -20, y: 2, z: 33 }, { kind: 'health', x: 20, y: 2, z: -33 },
    { kind: 'health', x: 10, y: 4, z: -8 }, { kind: 'health', x: -10, y: 4, z: 6 },
  ],
  spawns: [
    sp(-26, 2, 34), sp(-18, 2, 20.5), sp(6, 3, 36), sp(31, 7, 22), sp(34.5, 4, -7.5),
    sp(26, 2, -20.5), sp(18, 2, -34), sp(-6, 3, -36), sp(-31, 7, -22), sp(-36, 4, 8.5),
  ],
  nav: {
    nodes: {
      pn1: [-9.5, -9, 'PN'], pn2: [9.5, -8, 'PN'], ps1: [-9, 9.5, 'PS'], ps2: [9.5, 6, 'PS'], pw: [-8.2, 4, 'PW'], pe: [8.2, -1, 'PE'],
      isl: [0, 0, 'ISL'],
      b1: [-3.6, 2.8, 3.5], b2: [3.6, 2.8, -3.5], b3: [-4, 2.8, -1.8], b4: [4, 2.8, 1.8],
      bst: [3.6, 2.8, 4.1], bsu: [7.8, 4, 4.1], bst2: [-3.6, 2.8, -4.1], bsu2: [-7.8, 4, -4.1],
      dv0: [-10.5, 4, -6.3], dv1: [-10.5, 6.4, -2.2],
      sp0: [-12.5, 2, 19], spm: [-12.5, 3.2, 15], sp1: [-12.5, 4, 10.8],
      np0: [12.5, 2, -19], npm: [12.5, 3.2, -15], np1: [12.5, 4, -10.8],
      sw0: [-31.5, 2, 19], swm: [-31.5, 3.2, 14], sw1: [-31.5, 4, 9],
      ne0: [31.5, 2, -19], nem: [31.5, 3.2, -14], ne1: [31.5, 4, -9],
      sg1a: [-26, 25.5, 'SG1'], sg1b: [-19, 33, 'SG1'], sg1c: [-15, 20.5, 'SG1'],
      sg2a: [-6.5, 34, 'SG2'], sg2b: [8, 23, 'SG2'], sg2c: [-6, 22, 'SG2'],
      sg3a: [31, 22, 'SG3'], sg3b: [35, 15, 'SG3'],
      ega: [37.5, 0, 'EG'], egb: [34.5, -9, 'EG'], egc: [33.5, -5, 'EG'],
      ng1a: [26, -21, 'NG1'], ng1b: [19, -34, 'NG1'], ng1c: [15, -20.5, 'NG1'],
      ng2a: [2, -34, 'NG2'], ng2b: [-8, -23, 'NG2'],
      ng3a: [-31, -22, 'NG3'], ng3b: [-35, -15, 'NG3'],
      wga: [-37, -2, 'WG'], wgb: [-36, 9.2, 'WG'], wgc: [-33, 3.5, 'WG'],
    },
    gaps: [
      ['SG1', 'SG2', 28, 'jump', 'jump'],
      ['NG1', 'NG2', -28, 'jump', 'jump'],
      ['PS', 'SG2', 4, 'jump', null],
      ['PN', 'NG2', -4, 'jump', null],
      ['SG3', 'SG2', 22, 'jump', null],
      ['NG3', 'NG2', -22, 'jump', null],
      ['SG3', 'EG', 33, 'jump', null, { land: 5 }],
      ['NG3', 'WG', -33, 'jump', null, { land: 5 }],
      ['PW', 'ISL', 0.9, 'jump', 'jump', { land: 1.2 }],
      ['ISL', 'PE', -0.4, 'jump', 'jump', { land: 1.2 }],
      ['DIV', 'ISL', -0.8, 'jump', null, { land: 1.2 }],
      ['NG3', 'PW', -10, 'dash', null, { playerOnly: true }],   // expert: 11 m dive onto the terrace corner
      ['SG3', 'PE', 10, 'dash', null, { playerOnly: true }],    // expert
    ],
    links: [
      'sp0-spm', 'spm-sp1', 'np0-npm', 'npm-np1', 'sw0-swm', 'swm-sw1', 'ne0-nem', 'nem-ne1',
      'bst-bsu', 'bst2-bsu2', 'dv0-dv1',
    ],
  },
});

// ======================================================================
// SKELETON YARD
// A building site at dusk. Two unfinished towers (west: concrete frame,
// east: steel frame) face each other across a foundation podium. Each tower is
// a stack of exposed floor slabs (ground 1 m, 3.5, 6, 9.5, 12.5) linked by
// scaffold stairs. A precast slab hangs from the crane over the podium at 6 m
// and carries the mega: pads from the podium, a 1 m wide girder from the west
// tower's 6 m floor, and a broken east girder (expert 8.5 m dash over the void).
// Outer routes: north rebar yard / south site offices, with scaffold stairs.
// The gameplay skeleton is 180-degree symmetric; props and the tower tops differ.
// ======================================================================
const R180 = (o) => ({ ...o, x0: -o.x1, x1: -o.x0, z0: -o.z1, z1: -o.z0 });
const RISE = { '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z' };
const ren = (k) => k.replace(/^W/, 'E').replace(/^N$/, 'S').replace(/^NE$/, 'SW').replace(/^C$/, 'C');
const conSkeleton = {
  // west half; the east half is generated by a 180-degree rotation
  buildings: [
    bld('WT', -42, -14, -20, 14, 1, 'construction', 'unfinished', { parapet: 0, facade: 'concrete_frame' }),
    bld('N', -30, -36, 14, -19, 0, 'construction', 'gravel', { open: ['s', 'e'], facade: 'rebar_yard' }),
    bld('NE', 18, -34, 34, -19.5, 1, 'industrial', 'steel', { open: ['w', 's'], facade: 'site_hut' }),
  ],
  slabs: [
    box('platform', -42, -14, -28, 5, 3.1, 0.4, { surf: 'WL1', variant: 'slab' }),
    box('platform', -42, -3, -28, 14, 5.6, 0.4, { surf: 'WL2', variant: 'slab' }),
    box('platform', -42, -14, -34, -3, 9.1, 0.4, { surf: 'WL3', variant: 'slab' }),
    box('platform', -42, 7, -36, 14, 12.1, 0.4, { surf: 'WL4', variant: 'slab' }),
    // columns under the slab edges
    box('girder', -28.5, -14, -28, -13.5, 1, 2.1, { variant: 'column' }), box('girder', -28.5, 4.5, -28, 5, 1, 2.1, { variant: 'column' }),
    box('girder', -28.5, 13.5, -28, 14, 1, 4.6, { variant: 'column' }), box('girder', -34.5, -3.5, -34, -3, 3.5, 5.6, { variant: 'column' }),
    box('girder', -36.5, 13.5, -36, 14, 6, 6.1, { variant: 'column' }),
    // lift core rising past the top slab (tall silhouette at the tower's podium corner)
    box('wall', -24, 10.5, -20.5, 14, 1, 15, { variant: 'lift_core' }),
    // scaffold stairs: ground -> L1 -> L2 -> L3 -> L4
    ...stairs('Ws1', -28, -12, -25, -4, 1, 3.5, '-z'),
    ...stairs('Ws2', -42, -11, -39.5, -3, 3.5, 6, '+z'),
    ...stairs('Ws3', -37, -3, -34.5, 6, 6, 9.5, '-z'),
    ...stairs('Ws4', -42, -3, -40, 7, 9.5, 12.5, '+z', true),
    // temporary bridge ground floor -> podium, scaffold stairs from the rebar yard
    ...stairs('Wtb', -20, 5, -12, 7.5, 1, 2, '+x', true),
    ...stairs('Wsc', -27, -19, -24, -14, 0, 1, '+z', true),
  ],
  nodes: {
    wta: [-23, -9, 'WT'], wtb: [-23, 8.6, 'WT'], wtc: [-24.5, 0, 'WT'], wtd: [-35, 0, 'WT'], wte: [-33, -11, 'WT'],
    s1b: [-26.5, 1, -3.2], s1m: [-26.5, 3.5, -11.4], s1t: [-29.5, -11.4, 'WL1'],
    s2b: [-40.75, -12.6, 'WL1'], wl1b: [-37.5, -12.6, 'WL1'], s2t: [-40.75, -2.2, 'WL2'],
    s3b: [-35.75, 6.8, 'WL2'], s3t: [-35.75, -3.8, 'WL3'],
    s4b: [-41, -3.8, 'WL3'], s4t: [-41, 7.8, 'WL4'],
    wl1a: [-35, -8, 'WL1'], wl1d: [-29.2, 0, 'WL1'], wl2a: [-32, 10, 'WL2'], wl2b: [-39, 8, 'WL2'], wl2d: [-29.2, 10, 'WL2'],
    wl3a: [-38, -9, 'WL3'], wl3d: [-38.5, -4.2, 'WL3'], wl4a: [-38.5, 11, 'WL4'], wl4d: [-37.2, 10.5, 'WL4'],
    wl1l: [-32, 0.5, 'WL1'], wl3l: [-38.5, 2.8, 'WL2'], wl4l: [-33, 10.5, 'WL2'], wl2l: [-25.5, 9.5, 'WT'],
    gw0: [-28.6, 0, 'WL2'], gw1: [-15, 6, 0], gw3: [-8, 6, 0], ca: [-8, -6, 'C'], cc: [-8, 4.2, 'C'],
    tb0: [-21, 1, 6.25], tbm: [-16, 1.667, 6.25], tb1: [-11, 2, 6.25],
    nsb: [-25.5, 0, -19.8], nsm: [-25.5, 0.333, -18.2], nst: [-25.5, 1, -13.2],
    na: [-12, -27, 'N'], nb: [4, -26, 'N'], nc: [-22, -24, 'N'], nea: [26, -27, 'NE'],
  },
  gaps: [
    ['C', 'WT', -6, 'dash', null],
    ['WT', 'N', -22, 'jump', null],
    ['C', 'N', -8, 'dash', null],
    ['WT', 'SW', -27, 'jump', 'jump'],
    ['N', 'NE', -27, 'jump', 'jump'],
  ],
  links: ['s1b-s1m', 's1m-s1t', 's2b-s2t', 's3b-s3t', 's4b-s4t', 'gw0-gw1', 'tb0-tbm', 'tbm-tb1', 'nsb-nsm', 'nsm-nst',
    'wl1d>wtc:drop', 'wl2d>wl2l:drop', 'wl3d>wl3l:drop', 'wl4d>wl4l:drop', 'gw3>cc:drop'],
};
function conBuild() {
  const rotN = (v) => (typeof v[2] === 'string' ? [-v[0], -v[1], ren(v[2])] : [-v[0], v[1], -v[2]]);
  const B = [...conSkeleton.buildings];
  for (const b of conSkeleton.buildings) B.push({ ...R180(b), id: ren(b.id), open: (b.open || []).map((e) => ({ n: 's', s: 'n', e: 'w', w: 'e' })[e]) });
  const S = [...conSkeleton.slabs];
  for (const s of conSkeleton.slabs) {
    const r = R180(s);
    if (s.surf) r.surf = ren(s.surf);
    if (s.kind === 'stairs') { r.rise = RISE[s.rise]; r.id = 'E' + s.id.slice(1); }
    S.push(r);
  }
  const nodes = {};
  for (const k in conSkeleton.nodes) { nodes[k] = conSkeleton.nodes[k]; if (!/^gw/.test(k)) nodes['e_' + k] = rotN(conSkeleton.nodes[k]); }
  const gaps = [];
  for (const g of conSkeleton.gaps) {
    gaps.push(g);
    const r = [ren(g[0]), ren(g[1]), -g[2], g[3], g[4], g[5]];
    if (!(g[0] === 'WT' && g[1] === 'SW') && !(g[0] === 'N' && g[1] === 'NE')) gaps.push(r);
  }
  // rotated partners of the outer-ring hops
  gaps.push(['ET', 'NE', 27, 'jump', 'jump'], ['S', 'SW', 27, 'jump', 'jump']);
  const links = [];
  for (const l of conSkeleton.links) { links.push(l); if (!/gw/.test(l)) links.push(l.replace(/([a-z0-9]+)/g, 'e_$1').replace(/:e_(\w+)$/, ':$1')); }
  return { B, S, nodes, gaps, links };
}
const CON = conBuild();
const construction = make({
  name: 'Skeleton Yard', desc: 'Two unfinished towers, bare slabs and girders around a crane-hung slab.', theme: 'construction',
  killY: -12, sky: 0x3a3550, fogNear: 70, fogFar: 260, fogColor: 0x5a4a60,
  buildings: [
    ...CON.B,
    bld('C', -12, -10, 12, 10, 2, 'construction', 'unfinished', { parapet: 0, facade: 'foundation' }),
  ],
  solids: [
    ...CON.S,
    // the crane-hung precast slab (mega) and the two girders
    box('platform', -3, -3, 3, 3, 5.6, 0.4, { surf: 'HS', variant: 'hanging_slab' }),
    box('girder', -28, -0.5, -3, 0.5, 5.6, 0.4, { surf: 'GW', variant: 'beam' }),
    box('girder', 3, -0.5, 11.5, 0.5, 5.6, 0.4, { surf: 'GE1', variant: 'beam' }),
    box('girder', 20, -0.5, 28, 0.5, 5.6, 0.4, { surf: 'GE2', variant: 'beam_broken' }),
    // podium: formwork, rebar cages, cement bags
    box('crate', -11.6, 1.2, -10.6, 3.8, 2, 1.1, { variant: 'formwork' }), box('crate', 10.6, -3.8, 11.6, -1.2, 2, 1.1, { variant: 'formwork' }),
    box('scaffold', -4.5, 6, -1.5, 8.5, 2, 2.2), box('scaffold', 1.5, -8.5, 4.5, -6, 2, 2.2),
    // west tower props (concrete frame)
    box('machine', -38, 7, -35.5, 9.5, 1, 1.6, { variant: 'cement_mixer' }), box('crate', -33, -6, -31.5, -4.5, 1, 1.0, { variant: 'pallet' }),
    box('crate', -33.5, -13.6, -32, -12.1, 3.5, 1.0, { variant: 'wheelbarrow' }), box('crate', -32, 11.5, -30.5, 13, 6, 1.0, { variant: 'bricks' }),
    box('tank', -41.6, -13.6, -39.4, -11.4, 9.5, 2, { variant: 'water' }), box('machine', -39, 12.4, -37.5, 13.6, 12.5, 1.2, { variant: 'generator' }),
    // east tower props (steel frame)
    box('container', 23.5, 2, 26, 8, 1, 2.6, { variant: 'tools' }), box('crate', 31.5, 4.5, 33, 6, 1, 1.0, { variant: 'drywall' }),
    box('crate', 32, 12.1, 33.5, 13.6, 3.5, 1.0, { variant: 'drywall' }), box('machine', 31, -13.6, 33, -12, 6, 1.4, { variant: 'welder' }),
    box('antenna_base', 39.4, 11.4, 41.6, 13.6, 9.5, 1.6, { variant: 'hoist' }), box('machine', 37.5, -13.6, 39, -12.4, 12.5, 1.2, { variant: 'crane_cab' }),
    // north rebar yard / south site offices
    box('container', -20, -34, -14, -31.6, 0, 2.6, { variant: 'office' }), box('container', -8, -34, -2, -31.6, 0, 2.6, { variant: 'office' }),
    box('machine', 6, -33, 8.5, -30.5, 0, 14, { variant: 'crane_base' }), box('kiosk', -28.5, -34.5, -27, -33, 0, 2.4, { variant: 'porta' }),
    box('crate', -16, -24, -12, -23, 0, 0.9, { variant: 'rebar' }),
    box('container', 14, 31.6, 20, 34, 0, 2.6, { variant: 'office' }), box('machine', -8.5, 30.5, -6, 33, 0, 14, { variant: 'crane_base' }),
    box('crate', 12, 23, 16, 24, 0, 0.9, { variant: 'pipes' }), box('crate', 0, 32.5, 4, 34, 0, 1.2, { variant: 'pallet' }),
    box('scaffold', 22, -31, 26, -29.4, 1, 2.2), box('machine', -30, 24, -27.5, 26.5, 1, 3, { variant: 'hoist' }),
  ],
  decor: [
    { kind: 'crane', x: 7.25, y: 16, z: -31.75, w: 44, h: 2, rot: 2.1, variant: 'tower_jib' },
    { kind: 'crane', x: -7.25, y: 16, z: 31.75, w: 40, h: 2, rot: -1.0, variant: 'tower_jib' },
    { kind: 'banner', x: 0, y: 11, z: 0, w: 0.1, h: 5, variant: 'hook_cables' },
    { kind: 'light', x: -42, y: 13, z: 14, variant: 'work_lamp' }, { kind: 'light', x: 42, y: 13, z: -14, variant: 'work_lamp' },
    { kind: 'banner', x: -20, y: -1, z: 0, w: 0.1, h: 3, d: 20, rot: PI / 2, variant: 'safety_net' },
    { kind: 'banner', x: 20, y: -1, z: 0, w: 0.1, h: 3, d: 20, rot: -PI / 2, variant: 'safety_net' },
    { kind: 'billboard_face', x: -12, y: -4, z: -4, w: 10, h: 5, rot: -PI / 2, variant: 'construction' },
    { kind: 'string_lights', x: 0, y: 4.5, z: -27, w: 26, rot: 0, variant: 'work_lights' },
  ],
  pads: [
    pad(0, 2, -8.5, [0, 16, 7], [0, -0.8, 'HS'], { color: 0xffa23a }),
    pad(0, 2, 8.5, [0, 16, -7], [0, 0.8, 'HS'], { color: 0xffa23a }),
    pad(-4, 0, -20.8, [0, 15, 12.5], [-4, -5.5, 'C'], { color: 0xffa23a }),
    pad(4, 0, 20.8, [0, 15, -12.5], [4, 5.5, 'C'], { color: 0xffa23a }),
  ],
  pickups: [
    { kind: 'mega', x: 0, y: 6, z: 0 },
    { kind: 'health', x: -25, y: 1, z: -8 }, { kind: 'health', x: 25, y: 1, z: 8 },
    { kind: 'health', x: -4, y: 0, z: -27 }, { kind: 'health', x: 4, y: 0, z: 27 },
  ],
  spawns: [
    sp(-23, 1, -11), sp(-36, 1, 3), sp(-33, 3.5, -8), sp(-12, 0, -26), sp(-26, 1, 30),
    sp(23, 1, 11), sp(36, 1, -3), sp(33, 3.5, 8), sp(12, 0, 26), sp(29, 1, -27),
  ],
  nav: {
    nodes: {
      ...CON.nodes,
      hs: [0, 0, 'HS'], hsd1: [1.8, 1.8, 'HS'], hsd2: [-1.8, -1.8, 'HS'], cs: [6, 2, 2.5], cn: [-6, 2, -2.5],
      ge1: [10.8, 0, 'GE1'], ge2: [20.7, 0, 'GE2'], ge2b: [27.4, 0, 'GE2'],
      egw0: [28.6, 0, 'EL2'], ge1m: [8, 0, 'GE1'],
    },
    gaps: [
      ...CON.gaps,
      ['GE1', 'GE2', 0, 'dash', 'dash', { playerOnly: true }],    // broken east girder: expert 8.5 m dash on a 1 m beam
    ],
    links: [...CON.links, 'gw1-gw3', 'gw3-hs', 'hsd1>cs:drop', 'hsd2>cn:drop', 'hs-ge1', 'ge2b-egw0', 'ge2-ge2b', 'ge1m>e_ca:drop'],
  },
});

// ======================================================================
export const LAYOUTS = {
  proto: {
    name: 'Proto Roofs', desc: 'pipeline test', hidden: true, theme: 'neon', killY: -12,
    sky: 0x141826, fogNear: 50, fogFar: 220,
    // three equal-height roofs: A -5 m- B -6.5 m- C (jump, dash)
    buildings: [
      { id: 'A', x0: -20, z0: -8, x1: -6, z1: 8, h: 0, style: 'office', parapet: 0.35, open: ['e'] },
      { id: 'B', x0: -1, z0: -8, x1: 14, z1: 8, h: 0, style: 'glass', parapet: 0.35, open: ['w', 'e'] },
      { id: 'C', x0: 20.5, z0: -10, x1: 40, z1: 10, h: 0, style: 'industrial', parapet: 0.35, open: ['w'] },
    ],
    solids: [
      { kind: 'ac', x0: -16, y0: 0, z0: -4, x1: -13, y1: 1.4, z1: -1.5 },
      { kind: 'stairs', id: 'st1', x0: 6, z0: 2, x1: 10, z1: 5, y0: 0, y1: 2.4, rise: '+x' },
      { kind: 'platform', x0: 10, y0: 2, z0: 1, x1: 14, y1: 2.4, z1: 6 },
    ],
    pads: [], pickups: [{ kind: 'health', x: 30, y: 0, z: 0 }],
    spawns: [[-14, 0, 0, -Math.PI / 2], [32, 0, 0, Math.PI / 2]],
    nav: {
      nodes: [[-14, 0, 0], [-6.4, 0, 0], [1.2, 0, 0], [13.6, 0, 0], [21.2, 0, 0], [32, 0, 0], [-0.6, 0, 0]],
      links: [[0, 1, 'walk'], [1, 0, 'walk'], [1, 2, 'jump'], [6, 1, 'jump'], [2, 6, 'walk'], [6, 2, 'walk'], [2, 3, 'walk'], [3, 2, 'walk'],
        [3, 4, 'dash'], [4, 3, 'dash'], [4, 5, 'walk'], [5, 4, 'walk']],
    },
  },
  neon,
  industrial,
  gardens,
  construction,
};
