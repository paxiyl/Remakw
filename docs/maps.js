// maps module. See CONTRACT.md.
// Eight original duel arenas for Aimyard. Every layout and name here is an
// original design. Geometry is batched per colour into merged meshes so each
// map costs only a few dozen draw calls on mobile.

export function init(ctx) {
  const T = ctx.THREE, B = ctx.build, L = ctx.lights;
  const PI = Math.PI;

  // ---------------------------------------------------------------- shared geometry / materials
  const G = {
    box: new T.BoxGeometry(1, 1, 1),
    cyl6: new T.CylinderGeometry(1, 1, 1, 6),
    cyl8: new T.CylinderGeometry(1, 1, 1, 8),
    cyl10: new T.CylinderGeometry(1, 1, 1, 10),
    cyl12: new T.CylinderGeometry(1, 1, 1, 12),
    cyl16: new T.CylinderGeometry(1, 1, 1, 16),
    cone4: new T.ConeGeometry(1, 1, 4),
    cone5: new T.ConeGeometry(1, 1, 5),
    cone8: new T.ConeGeometry(1, 1, 8),
    cone12: new T.ConeGeometry(1, 1, 12),
    ico: new T.IcosahedronGeometry(1, 0),
    dode: new T.DodecahedronGeometry(1, 0),
    oct: new T.OctahedronGeometry(1, 0),
    sph: new T.SphereGeometry(1, 10, 7),
    dish: new T.CylinderGeometry(1, 0.18, 0.32, 12),
    torus: new T.TorusGeometry(1, 0.07, 4, 24),
  };
  // Colours are baked into vertex colours so a whole map shares ONE world
  // material (and one glow material): material switches are what cost most on
  // software/mobile GL. The world material comes from build.mat() so graphics.js
  // still receives it through materialCreated and can patch it.
  const WORLD_KEY = 0xfefdfc;
  const worldVC = () => {
    const m = B.mat(WORLD_KEY);
    if (!m.vertexColors) { m.vertexColors = true; m.color.setHex(0xffffff); m.needsUpdate = true; }
    return m;
  };
  const glowMat = new T.MeshBasicMaterial({ vertexColors: true });
  const glassCache = new Map();
  const glassMat = (c, op) => {
    const k = c + ':' + op;
    if (!glassCache.has(k)) glassCache.set(k, new T.MeshLambertMaterial({ color: c, transparent: true, opacity: op, depthWrite: false }));
    return glassCache.get(k);
  };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- lights (per-map mood, restored for other maps)
  let savedLight = null;
  function setLight(p) {
    if (!L || !L.hemi || !L.sun) return;
    if (!savedLight) {
      savedLight = {
        hs: L.hemi.color.getHex(), hg: L.hemi.groundColor.getHex(), hi: L.hemi.intensity,
        sc: L.sun.color.getHex(), si: L.sun.intensity, sp: L.sun.position.clone(),
      };
    }
    L.hemi.color.setHex(p.sky); L.hemi.groundColor.setHex(p.ground); L.hemi.intensity = p.hi;
    L.sun.color.setHex(p.sun); L.sun.intensity = p.si; L.sun.position.set(p.dir[0], p.dir[1], p.dir[2]);
  }
  function restoreLight() {
    if (!savedLight) return;
    const s = savedLight;
    L.hemi.color.setHex(s.hs); L.hemi.groundColor.setHex(s.hg); L.hemi.intensity = s.hi;
    L.sun.color.setHex(s.sc); L.sun.intensity = s.si; L.sun.position.copy(s.sp);
    savedLight = null;
  }

  // geometry created for the current map, disposed when another map is built
  // Far-away scenery lives in its own scene group (not the world group) so
  // that consumers that fit things to the world bounds (shadow frustum) stay tight.
  let liveGeos = [], farGroup = null;
  function cleanup() {
    for (const g of liveGeos) g.dispose();
    liveGeos = [];
    if (farGroup) { ctx.scene.remove(farGroup); farGroup = null; }
    restoreLight();
  }
  function addFar(obj) {
    if (!farGroup) { farGroup = new T.Group(); farGroup.name = 'mapsFarScenery'; ctx.scene.add(farGroup); }
    farGroup.add(obj);
  }

  // ---------------------------------------------------------------- build kit
  // Everything pushed through the kit is merged per material and 12 m cell at flush().
  // K.k (0..3) rotates every placement by k*90 degrees around the origin,
  // which makes symmetric layouts easy (K.sym).
  function makeKit() {
    const near = new Map(), far = new Map();
    let batches = near;
    const tE = new T.Euler(0, 0, 0, 'YXZ'), tQ = new T.Quaternion(), tP = new T.Vector3(), tS = new T.Vector3();
    const K = { k: 0, spawns: [] };
    const rot = (x, z) => {
      switch (K.k & 3) {
        case 1: return [-z, x];
        case 2: return [-x, -z];
        case 3: return [z, -x];
        default: return [x, z];
      }
    };
    const rbox = (x0, z0, x1, z1) => {
      const [a, b] = rot(x0, z0), [c, d] = rot(x1, z1);
      return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
    };
    function matFor(kind, c, op) {
      if (kind === 'b') return ['b', () => glowMat];
      if (kind === 'g') return ['g' + c + ':' + op, () => glassMat(c, op)];
      return ['l', worldVC];
    }
    const tC = new T.Color();
    function push(geo, kind, c, op, px, py, pz, sx, sy, sz, rx, ry, rz) {
      const [mkey, mk] = matFor(kind, c, op);
      // batch per material AND per 12 m cell, so three.js can still sort
      // front-to-back and frustum-cull (big overdraw savings on mobile GPUs)
      const big = Math.max(Math.abs(sx), Math.abs(sz)) > 24;
      const key = mkey + (big ? '|big' : '|' + Math.floor(px / 12) + ',' + Math.floor(pz / 12));
      tE.set(rx, ry, rz, 'YXZ'); tQ.setFromEuler(tE); tP.set(px, py, pz); tS.set(sx, sy, sz);
      const m = new T.Matrix4().compose(tP, tQ, tS);
      let b = batches.get(key);
      if (!b) batches.set(key, (b = { mk, kind, parts: [], nv: 0, ni: 0 }));
      tC.setHex(c === undefined ? 0xff00ff : c);
      b.parts.push([geo, m, tC.r, tC.g, tC.b]);
      b.nv += geo.attributes.position.count;
      b.ni += geo.index ? geo.index.count : geo.attributes.position.count;
    }
    K.solid = (x0, y0, z0, x1, y1, z1) => {
      [x0, z0, x1, z1] = rbox(x0, z0, x1, z1);
      B.addSolid(x0, y0, z0, x1, y1, z1);
    };
    K.rawBox = (kind, x0, y0, z0, x1, y1, z1, c, solid, op) => {
      [x0, z0, x1, z1] = rbox(x0, z0, x1, z1);
      push(G.box, kind, c, op, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, 0, 0);
      if (solid) B.addSolid(x0, y0, z0, x1, y1, z1);
    };
    K.box = (x0, y0, z0, x1, y1, z1, c, solid = true) => K.rawBox('l', x0, y0, z0, x1, y1, z1, c, solid);
    K.deco = (x0, y0, z0, x1, y1, z1, c) => K.rawBox('l', x0, y0, z0, x1, y1, z1, c, false);
    K.glow = (x0, y0, z0, x1, y1, z1, c) => K.rawBox('b', x0, y0, z0, x1, y1, z1, c, false);
    K.glass = (x0, y0, z0, x1, y1, z1, c, op = 0.25, solid = true) => K.rawBox('g', x0, y0, z0, x1, y1, z1, c, solid, op);
    // generic decorative mesh from the shared geometry set
    K.mesh = (g, x, y, z, sx, sy, sz, o = {}) => {
      const [X, Z] = rot(x, z);
      push(typeof g === 'string' ? G[g] : g, o.kind || 'l', o.c, o.op || 0.3, X, y, Z, sx, sy, sz,
        o.rx || 0, (o.ry || 0) - K.k * PI / 2, o.rz || 0);
    };
    // vertical cylinder standing on y0
    K.cyl = (x, y0, z, r, h, c, o = {}) => {
      K.mesh(o.seg ? 'cyl' + o.seg : 'cyl12', x, y0 + h / 2, z, r, h, r, { c, kind: o.kind, op: o.op });
      if (o.solid) K.solid(x - r * 0.82, y0, z - r * 0.82, x + r * 0.82, y0 + h, z + r * 0.82);
    };
    K.cone = (x, y0, z, r, h, c, o = {}) => K.mesh(o.seg ? 'cone' + o.seg : 'cone8', x, y0 + h / 2, z, r, h, r,
      { c, kind: o.kind, rx: o.rx, rz: o.rz, ry: o.ry });
    // stairs: low end at s0, high end at s1 along axis; a0..a1 across. Rise <= 0.5 per step.
    K.stairs = (axis, a0, a1, s0, s1, h0, h1, c, o = {}) => {
      const n = Math.max(1, Math.ceil((h1 - h0) / 0.5 - 1e-6));
      for (let i = 0; i < n; i++) {
        const t0 = s0 + (s1 - s0) * i / n, t1 = s0 + (s1 - s0) * (i + 1) / n;
        const lo = Math.min(t0, t1), hi = Math.max(t0, t1), top = h0 + (h1 - h0) * (i + 1) / n;
        const bot = o.thick ? top - o.thick : (o.base || 0);
        if (axis === 'z') K.box(a0, bot, lo, a1, top, hi, c); else K.box(lo, bot, a0, hi, top, a1, c);
      }
    };
    // jump pad whose ballistic arc lands a standing player on (tx,ty,tz),
    // with the apex `extra` metres above the higher end (gravity 25).
    K.pad = (x, y, z, tx, ty, tz, extra = 2, color) => {
      const dh = ty - y, apex = Math.max(dh, 0) + extra, vy = Math.sqrt(50 * apex);
      const t = (vy + Math.sqrt(Math.max(0, vy * vy - 50 * dh))) / 25;
      // aim a little short: a player who lets go of the stick slides ~v/6 m on landing
      const tt = t + 1 / 12;
      const [X, Z] = rot(x, z), [VX, VZ] = rot((tx - x) / tt, (tz - z) / tt);
      B.addJumpPad(X, y, Z, 2.2, 2.2, [+VX.toFixed(2), +vy.toFixed(2), +VZ.toFixed(2)], color);
    };
    K.pickup = (kind, x, y, z) => { const [X, Z] = rot(x, z); B.addPickup(kind, X, y, Z); };
    K.spawn = (x, y, z) => { const [X, Z] = rot(x, z); K.spawns.push([X, y, Z]); };
    K.sym = (n, fn) => { const st = 4 / n; for (let i = 0; i < n; i++) { K.k = i * st; fn(i); } K.k = 0; };
    K.light = setLight;
    // run fn with every mesh it creates routed to the far scenery group
    K.far = (fn) => { batches = far; try { fn(); } finally { batches = near; } };
    K.addFar = addFar;
    K.flush = () => {
      const nm = new T.Matrix3(), v = new T.Vector3();
      for (const [set, isFar] of [[near, false], [far, true]]) for (const b of set.values()) {
        const P = new Float32Array(b.nv * 3), N = new Float32Array(b.nv * 3), U = new Float32Array(b.nv * 2), C = new Float32Array(b.nv * 3);
        const I = b.nv > 65000 ? new Uint32Array(b.ni) : new Uint16Array(b.ni);
        let vo = 0, io = 0;
        for (const [g, m, cr, cg, cb] of b.parts) {
          const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
          nm.getNormalMatrix(m);
          for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(m);
            P[(vo + i) * 3] = v.x; P[(vo + i) * 3 + 1] = v.y; P[(vo + i) * 3 + 2] = v.z;
            v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
            N[(vo + i) * 3] = v.x; N[(vo + i) * 3 + 1] = v.y; N[(vo + i) * 3 + 2] = v.z;
            if (u) { U[(vo + i) * 2] = u.getX(i); U[(vo + i) * 2 + 1] = u.getY(i); }
            C[(vo + i) * 3] = cr; C[(vo + i) * 3 + 1] = cg; C[(vo + i) * 3 + 2] = cb;
          }
          if (g.index) for (let i = 0; i < g.index.count; i++) I[io++] = g.index.getX(i) + vo;
          else for (let i = 0; i < p.count; i++) I[io++] = vo + i;
          vo += p.count;
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(P, 3));
        geo.setAttribute('normal', new T.BufferAttribute(N, 3));
        geo.setAttribute('uv', new T.BufferAttribute(U, 2));
        if (b.kind !== 'g') geo.setAttribute('color', new T.BufferAttribute(C, 3));
        geo.setIndex(new T.BufferAttribute(I, 1));
        geo.computeBoundingSphere();
        liveGeos.push(geo);
        const mesh = new T.Mesh(geo, b.mk());
        if (b.kind === 'g') mesh.renderOrder = 2;
        if (isFar) addFar(mesh); else B.add(mesh);
      }
      near.clear(); far.clear();
      if (K.spawns.length) B.setSpawns(K.spawns);
    };
    return K;
  }

  // jagged boundary of rock / ice chunks. Inner faces sit between X and X+ja.
  function jag(K, r, X, Z, h0, h1, cols, th, ja, cap) {
    const piece = (x0, z0, x1, z1) => {
      const h = h0 + r() * (h1 - h0);
      K.box(x0, 0, z0, x1, h, z1, cols[Math.floor(r() * cols.length)]);
      if (cap) K.deco(x0 - 0.12, h, z0 - 0.12, x1 + 0.12, h + 0.35, z1 + 0.12, cap);
    };
    for (let x = -X - th; x < X + th - 0.01;) {
      const w = Math.min(3 + r() * 4, X + th - x);
      piece(x, -Z - th, x + w, -Z - r() * ja);
      piece(x, Z + r() * ja, x + w, Z + th);
      x += w;
    }
    for (let z = -Z; z < Z - 0.01;) {
      const w = Math.min(3 + r() * 4, Z - z);
      piece(-X - th, z, -X - r() * ja, z + w);
      piece(X + r() * ja, z, X + th, z + w);
      z += w;
    }
  }

  const MINE = new Set();
  function reg(id, info, fn) {
    MINE.add(id);
    ctx.addMap(id, info, () => {
      cleanup();
      const K = makeKit();
      fn(K);
      K.flush();
    });
  }
  ctx.on('mapBuilt', (e) => { if (!MINE.has(e.name)) cleanup(); });

  // ================================================================ 1. Sunscar Outpost
  reg('sunscar', { name: 'Sunscar Outpost', desc: 'Sun-bleached sandstone trading post in a canyon: mesa, adobe roof, watchtower.' }, (K) => {
    const SAND = 0xd8b57e, ROCK1 = 0xb97f4c, ROCK2 = 0xa86f42, ROCK3 = 0xc8925c, ADOBE = 0xdec08f, ADOBE2 = 0xc8a571,
      WOOD = 0x7a5233, DARK = 0x4a3020, TEAL = 0x2a8f8c, RED = 0xc8472e, CREAM = 0xf0e2c2, PAD = 0xffb347;
    K.light({ sky: 0xfff1d8, ground: 0x8a6a48, hi: 1.65, sun: 0xffe0aa, si: 1.3, dir: [0.6, 1, 0.25] });
    B.setSky(0xe4e3e0, 30, 125, 0xedd3a2); // neutral bg -> graphics' auto sky picks a blue zenith
    const r = rng(11);
    K.box(-38, -1, -30, 38, 0, 30, SAND);
    jag(K, r, 30, 22, 9, 15, [ROCK1, ROCK2, ROCK3], 6, 1.4, null);
    // distant mesas (decor)
    K.far(() => {
      K.deco(-140, -1.02, -140, 140, -0.02, 140, SAND);
      for (const [x, z, w, d, h] of [[-70, -62, 30, 20, 28], [40, -78, 26, 22, 34], [88, 8, 20, 30, 24], [-84, 36, 28, 24, 30], [22, 72, 34, 20, 26], [-20, -95, 24, 18, 40]]) {
        K.deco(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, ROCK2);
        K.deco(x - w / 2 - 1, h, z - d / 2 - 1, x + w / 2 + 1, h + 1.5, z + d / 2 + 1, ROCK3);
      }
    });
    // central mesa with striped canopy (mega)
    K.box(-6, 0, -4, 6, 2.5, 4, ADOBE2);
    K.deco(-6.1, 2.15, -4.1, 6.1, 2.5, 4.1, CREAM);
    K.stairs('x', -1.6, 1.6, -10, -6, 0, 2.5, ADOBE);
    K.stairs('x', -1.6, 1.6, 10, 6, 0, 2.5, ADOBE);
    K.box(-6, 2.5, -4, -1.8, 3.4, -3.5, ADOBE);
    K.box(1.8, 2.5, 3.5, 6, 3.4, 4, ADOBE);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.box(sx * 5.75 - 0.15, 2.5, sz * 3.75 - 0.15, sx * 5.75 + 0.15, 5.6, sz * 3.75 + 0.15, WOOD);
    for (let i = 0; i < 6; i++) K.deco(-6.3 + i * 2.1, 5.6, -4.3, -6.3 + (i + 1) * 2.1, 5.72, 4.3, i % 2 ? TEAL : CREAM);
    K.deco(-6.4, 5.72, -0.12, 6.4, 5.9, 0.12, WOOD);
    K.pickup('mega', 0, 2.5, 0);

    // west adobe house with roof access
    K.box(-31, 0, -9, -21, 4.5, 9, ADOBE);
    K.deco(-21.1, 4.0, -9.1, -20.9, 4.5, 9.1, CREAM);
    K.box(-21.4, 4.5, -9, -21, 5.3, -1.9, ADOBE2); K.box(-21.4, 4.5, 1.9, -21, 5.3, 9, ADOBE2);
    K.box(-31, 4.5, -9, -21.4, 5.3, -8.6, ADOBE2); K.box(-31, 4.5, 8.6, -21.4, 5.3, 9, ADOBE2);
    K.stairs('x', -1.8, 1.8, -14.5, -21, 0, 4.5, ADOBE2);
    for (const s of [-1, 1]) {
      K.deco(-21.0, 0, s * 5.5 - 1, -20.8, 2.6, s * 5.5 + 1, DARK);           // doorway
      K.deco(-21.0, 2.6, s * 5.5 - 1.2, -20.75, 2.8, s * 5.5 + 1.2, WOOD);   // lintel
      K.deco(-20.95, 1.4, s * 8.1 - 0.5, -20.85, 4.0, s * 8.1 + 0.5, s < 0 ? RED : TEAL); // banners
      for (let i = 0; i < 4; i++) K.deco(-21.3, 3.7, s * (2.6 + i * 1.6) - 0.1, -20.6, 3.9, s * (2.6 + i * 1.6) + 0.1, WOOD); // beam ends
    }
    for (const [x, z] of [[-29.5, -7.4], [-28.5, -7.6], [-29.4, 7.4]]) { K.cyl(x, 4.5, z, 0.45, 1.1, WOOD, { solid: true, seg: 8 }); K.cyl(x, 5.05, z, 0.47, 0.1, DARK, { seg: 8 }); }
    K.pickup('health', -27, 4.5, 0);
    K.pad(-12, 0, -12, -25, 4.5, -5, 2, PAD);

    // north-east watchtower
    K.box(19, 0, -20, 26, 6, -13, ADOBE);
    K.deco(18.9, 5.4, -20.1, 26.1, 6, -12.9, CREAM);
    K.stairs('z', 19, 21.6, -4, -13, 0, 6, ADOBE2);
    for (let x = 22; x < 26; x += 1.8) K.box(x, 6, -13.6, Math.min(x + 0.9, 26), 6.9, -13, ADOBE2);
    for (let x = 19; x < 26; x += 1.8) K.box(x, 6, -20, Math.min(x + 0.9, 26), 6.9, -19.4, ADOBE2);
    for (let z = -19.4; z < -13.6; z += 1.8) K.box(25.4, 6, z, 26, 6.9, z + 0.9, ADOBE2);
    K.deco(19.5, 6.9, -19.5, 19.7, 10.5, -19.3, WOOD);
    K.deco(19.7, 9.3, -19.45, 21.6, 10.4, -19.35, RED); // flag
    K.pad(14, 0, -8, 22.5, 6, -16.5, 2, PAD);

    // south-east rock shelves
    K.box(16, 0, 12, 31, 2.5, 23, ROCK2);
    K.stairs('z', 18, 21.5, 6.5, 12, 0, 2.5, ROCK3);
    K.box(24, 2.5, 15, 31, 5, 23, ROCK1);
    K.stairs('x', 17, 20.5, 19, 24, 2.5, 5, ROCK3, { base: 2.5 });
    K.pickup('health', 27.5, 5, 19);
    K.pad(11, 0, 17, 27, 5, 19.5, 1.8, PAD);

    // crates, boulders, a wagon
    const crate = (x, z, s = 1.2, y = 0) => {
      K.box(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, WOOD);
      K.deco(x - s / 2 - 0.02, y + s * 0.4, z - s / 2 - 0.02, x + s / 2 + 0.02, y + s * 0.6, z + s / 2 + 0.02, DARK);
    };
    crate(-12, 4); crate(-10.75, 4.2); crate(-11.4, 4.1, 1.1, 1.2);
    crate(11, -3); crate(12.2, -2.6, 1);
    crate(4, 14.5); crate(-4, -15); crate(-5.2, -14.6, 1); crate(-17, 16); crate(-15.9, 16.3, 1);
    const boulder = (x, z, s, c) => {
      K.mesh('dode', x, s * 0.55, z, s, s * 0.8, s * 0.9, { c, ry: x * 0.7 });
      K.solid(x - s * 0.7, 0, z - s * 0.7, x + s * 0.7, s * 1.2, z + s * 0.7);
    };
    boulder(9, -15, 1.5, ROCK1); boulder(-16, 7, 1.3, ROCK3); boulder(14, 6, 1.0, ROCK2); boulder(-3, 18, 1.2, ROCK1);
    K.deco(-17, 0.7, -17, -13, 1.5, -15, WOOD);
    K.deco(-17.1, 1.5, -17.05, -12.9, 2.0, -16.85, DARK); K.deco(-17.1, 1.5, -15.15, -12.9, 2.0, -14.95, DARK);
    for (const [x, z] of [[-16, -17.1], [-14, -17.1], [-16, -14.9], [-14, -14.9]]) K.mesh('cyl12', x, 0.6, z, 0.6, 0.12, 0.6, { c: DARK, rx: PI / 2 });
    K.solid(-17, 0, -17, -13, 1.5, -15);
    // sandstone spires along the walls (decor)
    for (const [x, z, h] of [[-28, -20, 5], [27, -21, 6], [-28, 20.5, 4], [6, -22.8, 7], [-10, 22.8, 6]]) K.cone(x, 0, z, 0.9, h, ROCK3, { seg: 5 });

    for (const s of [[-24, 0, 15], [-25, 4.5, 5], [-8, 0, -18], [3, 0, -18], [16, 0, 1], [22.5, 6, -17], [21, 2.5, 15], [4, 0, 18], [-6, 0, 10]]) K.spawn(...s);
  });

  // ================================================================ 2. Frostline Station
  reg('frostline', { name: 'Frostline Station', desc: 'Research outpost on a frozen ice shelf: orange lab, habitat tubes, ice terraces.' }, (K) => {
    const SNOW = 0xe7eff5, ICE1 = 0xaad9ee, ICE2 = 0x88c4df, ICE3 = 0x6cafd0, CAP = 0xf6fafc, ORANGE = 0xe2662c,
      METAL = 0x8d99a6, DARK = 0x3d4752, WHITE = 0xeff2f4, WARM = 0xffd38a, RED = 0xff3b30, CYAN = 0x9af4ff, PAD = 0x5fe8ff;
    K.light({ sky: 0xeaf4ff, ground: 0x8ea4b8, hi: 1.7, sun: 0xf4f8ff, si: 0.95, dir: [-0.3, 1, -0.6] });
    B.setSky(0xc8dbe9, 16, 85, 0xd3e3ee);
    const r = rng(23);
    K.box(-36, -1, -34, 36, 0, 34, SNOW);
    jag(K, r, 28, 26, 7, 12, [ICE1, ICE2, ICE3], 6, 1.5, CAP);
    // distant ice spires
    K.far(() => {
      K.deco(-140, -1.02, -140, 140, -0.02, 140, SNOW);
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * PI * 2 + r() * 0.3, d = 48 + r() * 30;
        K.cone(Math.cos(a) * d, 0, Math.sin(a) * d, 3 + r() * 4, 14 + r() * 20, i % 2 ? ICE2 : ICE1, { seg: 5 });
      }
    });

    // central research module (mega on the roof)
    K.box(-5, 0, -3, 5, 3.5, 3, ORANGE);
    K.deco(-5.06, 2.3, -3.06, 5.06, 2.7, 3.06, WHITE);
    for (const x of [-3, 0, 3]) { K.glow(x - 0.55, 1.1, -3.1, x + 0.55, 1.9, -3.02, WARM); K.glow(x - 0.55, 1.1, 3.02, x + 0.55, 1.9, 3.1, WARM); }
    K.glow(-5.1, 1.0, -0.6, -5.02, 2.0, 0.6, WARM); K.glow(5.02, 1.0, -0.6, 5.1, 2.0, 0.6, WARM);
    K.box(-5, 3.5, -3, -4.75, 4.3, 3, METAL); K.box(4.75, 3.5, -3, 5, 4.3, 3, METAL);
    K.stairs('z', -4.5, -1.5, -10, -3, 0, 3.5, METAL);
    K.stairs('z', 1.5, 4.5, 10, 3, 0, 3.5, METAL);
    K.cyl(3.6, 3.5, -1.9, 0.12, 1.3, DARK, { seg: 6 });
    K.mesh('dish', 3.6, 5.0, -1.9, 1.1, 1.1, 1.1, { c: WHITE, rx: -0.7 });
    K.cyl(-4.2, 4.3, 2.3, 0.06, 4.2, DARK, { seg: 6 });
    K.mesh('oct', -4.2, 8.6, 2.3, 0.16, 0.16, 0.16, { c: RED, kind: 'b' });
    K.pickup('mega', 0, 3.5, 0);

    K.sym(2, () => {
      // habitat tube
      const x = 18, z0 = -16, z1 = -4;
      K.mesh('cyl16', x, 1.9, (z0 + z1) / 2, 1.6, z1 - z0, 1.6, { c: WHITE, rx: PI / 2 });
      for (const z of [z0 + 1.2, (z0 + z1) / 2, z1 - 1.2]) K.mesh('cyl16', x, 1.9, z, 1.68, 0.5, 1.68, { c: ORANGE, rx: PI / 2 });
      K.glow(x - 0.6, 1.5, z1 - 0.02, x + 0.6, 2.3, z1 + 0.06, CYAN);
      K.glow(x - 0.6, 1.5, z0 - 0.06, x + 0.6, 2.3, z0 + 0.02, CYAN);
      for (const z of [z0 + 2, z1 - 2]) { K.deco(x - 1.3, 0, z - 0.15, x - 1.0, 0.8, z + 0.15, DARK); K.deco(x + 1.0, 0, z - 0.15, x + 1.3, 0.8, z + 0.15, DARK); }
      K.solid(x - 1.5, 0, z0, x + 1.5, 3.4, z1);

      // ice terraces
      K.box(-28, 0, -26, -14, 3, -16, ICE2);
      K.deco(-28, 3, -26, -14, 3.06, -16, CAP);
      K.stairs('z', -22, -18.5, -11, -16, 0, 3, ICE1);
      K.box(-28, 3, -26, -21, 5.5, -20, ICE1);
      K.deco(-28, 5.5, -26, -21, 5.56, -20, CAP);
      K.stairs('x', -24, -21, -15, -21, 3, 5.5, ICE3, { base: 3 });
      K.pickup('health', -25, 5.5, -23);
      K.pad(-10, 0, -12, -17, 3, -20, 1.8, PAD);
      K.pad(8, 0, -13, 1.6, 3.5, -1.2, 2, PAD);
      // icicles under the terrace lip
      for (let xx = -27; xx < -14.5; xx += 1.3) K.cone(xx, 2.1, -15.85, 0.18, 0.9, ICE1, { seg: 4, rx: PI });

      // cover: fuel drums, crates, ice crystals
      for (const [dx, dz] of [[0, 0], [0.95, -0.4], [0.3, 0.95]]) { K.cyl(10 + dx, 0, -21 + dz, 0.45, 1.15, ORANGE, { solid: true, seg: 8 }); K.cyl(10 + dx, 1.15, -21 + dz, 0.4, 0.05, DARK, { seg: 8 }); }
      K.box(-11, 0, -3, -9, 1.4, -1, METAL); K.deco(-11.03, 0.55, -3.03, -8.97, 0.8, -0.97, ORANGE);
      K.box(-10.5, 0, -1, -9, 1.0, 0.4, METAL);
      K.box(13, 0, 5, 14.6, 1.6, 6.6, METAL); K.deco(12.97, 0.7, 4.97, 14.63, 0.9, 6.63, ORANGE);
      const crystal = (cx, cz, h) => {
        K.cone(cx, 0, cz, 0.7, h, ICE1, { seg: 5 });
        K.cone(cx + 0.6, 0, cz + 0.3, 0.4, h * 0.6, ICE3, { seg: 5, rz: -0.3 });
        K.cone(cx - 0.5, 0, cz - 0.3, 0.35, h * 0.5, ICE2, { seg: 5, rz: 0.35 });
        K.solid(cx - 0.6, 0, cz - 0.6, cx + 0.6, h * 0.8, cz + 0.6);
      };
      crystal(-6, -18, 3.2); crystal(24, -6, 2.6); crystal(-14, 8, 2.8);
      // lamp posts
      for (const [lx, lz] of [[-8, -8], [22, 2]]) {
        K.cyl(lx, 0, lz, 0.09, 4.2, DARK, { seg: 6 });
        K.glow(lx - 0.3, 4.2, lz - 0.2, lx + 0.3, 4.45, lz + 0.2, WARM);
      }
      // snow drifts (decor)
      for (const [dx, dz, s] of [[-24, -8, 2.6], [8, -24, 3], [26, 10, 2.4], [-3, -22, 2]]) K.mesh('sph', dx, 0, dz, s, 0.45, s * 0.7, { c: CAP });

      K.spawn(0, 0, -14); K.spawn(-20, 0, 0); K.spawn(-17, 3, -18.5); K.spawn(24, 0, -20);
    });
  });

  // ================================================================ 3. Kilowatt Heights
  reg('kilowatt', { name: 'Kilowatt Heights', desc: 'Neon rooftop at night above a glowing city: machine room, skybridge, signs.' }, (K) => {
    const TAR = 0x33313f, CONC = 0x44425a, CONC2 = 0x4e4c64, METAL = 0x55556e, DARK = 0x1b1a26,
      PINK = 0xff2bd6, CYAN = 0x22f0ff, YEL = 0xffd23a, WIN = 0xffc46e, RED = 0xff3344, PAD = 0xff2bd6;
    K.light({ sky: 0x7b68b8, ground: 0x241a3a, hi: 1.25, sun: 0xa8b8ff, si: 0.55, dir: [0.4, 1, -0.5] });
    B.setSky(0x0b0820, 25, 150, 0x1d1238);
    const r = rng(37);
    const X = 30, Z = 22;
    K.box(-X - 1, -1, -Z - 1, X + 1, 0, Z + 1, TAR);
    // parapet + invisible safety walls
    K.box(-X - 1, 0, -Z - 1, X + 1, 1.1, -Z, CONC); K.box(-X - 1, 0, Z, X + 1, 1.1, Z + 1, CONC);
    K.box(-X - 1, 0, -Z, -X, 1.1, Z, CONC); K.box(X, 0, -Z, X + 1, 1.1, Z, CONC);
    K.solid(-X - 1, 1.1, -Z - 1, X + 1, 9, -Z); K.solid(-X - 1, 1.1, Z, X + 1, 9, Z + 1);
    K.solid(-X - 1, 1.1, -Z, -X, 9, Z); K.solid(X, 1.1, -Z, X + 1, 9, Z);
    K.glow(-X - 1, 1.1, -Z - 0.6, X + 1, 1.18, -Z - 0.4, PINK); K.glow(-X - 1, 1.1, Z + 0.4, X + 1, 1.18, Z + 0.6, PINK);
    K.glow(-X - 0.6, 1.1, -Z, -X - 0.4, 1.18, Z, CYAN); K.glow(X + 0.4, 1.1, -Z, X + 0.6, 1.18, Z, CYAN);
    K.far(() => {
    // our building's facade with window rows
    K.deco(-X - 1, -60, -Z - 1, X + 1, -1, Z + 1, DARK);
    for (let y = -4; y > -40; y -= 3.2) {
      K.glow(-X + 1, y, -Z - 1.06, X - 1, y + 1.1, -Z - 1.0, WIN); K.glow(-X + 1, y, Z + 1.0, X - 1, y + 1.1, Z + 1.06, WIN);
      K.glow(-X - 1.06, y, -Z + 1, -X - 1.0, y + 1.1, Z - 1, WIN); K.glow(X + 1.0, y, -Z + 1, X + 1.06, y + 1.1, Z - 1, WIN);
    }
    // skyline
    const bcols = [0x1c1a2c, 0x221f36, 0x17202e, 0x2a1f34], wcols = [WIN, CYAN, PINK, 0x9d7bff, WIN];
    for (let i = 0; i < 46; i++) {
      const a = i / 46 * PI * 2 + r() * 0.08, d = 52 + r() * 70;
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d, w = 8 + r() * 10, dd = 8 + r() * 10, top = -12 + r() * 50;
      K.deco(cx - w / 2, -70, cz - dd / 2, cx + w / 2, top, cz + dd / 2, bcols[i % 4]);
      const wc = wcols[Math.floor(r() * wcols.length)];
      const faceX = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
      for (let y = top - 3; y > top - 30 && y > -40; y -= 2.6 + r() * 2) {
        if (r() < 0.35) continue;
        if (faceX) { const fx = cx - Math.sign(cx) * (w / 2 + 0.05); K.glow(fx - 0.05, y, cz - dd / 2 + 1, fx + 0.05, y + 0.7, cz + dd / 2 - 1, wc); }
        else { const fz = cz - Math.sign(cz) * (dd / 2 + 0.05); K.glow(cx - w / 2 + 1, y, fz - 0.05, cx + w / 2 - 1, y + 0.7, fz + 0.05, wc); }
      }
      if (top > 15 && r() < 0.6) K.glow(cx - 0.3, top, cz - 0.3, cx + 0.3, top + 0.6, cz + 0.3, RED);
    }
    });

    // head house (mega on roof) with neon sign
    K.box(-6, 0, -4, 2, 3.2, 4, CONC2);
    K.glow(-6.05, 3.1, -4.05, 2.05, 3.2, 4.05, CYAN);
    K.stairs('z', -5.6, -3, 8.6, 4, 0, 3.2, METAL);
    K.deco(2.0, 0, -1, 2.1, 2.3, 1, DARK); K.glow(2.05, 2.3, -1.1, 2.12, 2.4, 1.1, YEL);
    K.box(-5, 3.2, -4, 1, 6.2, -3.6, DARK);
    K.glow(-5.1, 6.2, -3.95, 1.1, 6.35, -3.55, PINK); K.glow(-5.1, 3.2, -3.95, -4.95, 6.2, -3.55, PINK); K.glow(0.95, 3.2, -3.95, 1.1, 6.2, -3.55, PINK);
    for (let i = 0; i < 5; i++) K.glow(-4.4 + i * 1.1, 3.9 + (i % 2) * 0.5, -3.6, -3.8 + i * 1.1, 5.6 - (i % 2) * 0.5, -3.54, i % 2 ? CYAN : YEL);
    for (let i = 0; i < 5; i++) K.glow(-4.4 + i * 1.1, 3.9 + (i % 2) * 0.5, -4.06, -3.8 + i * 1.1, 5.6 - (i % 2) * 0.5, -4.0, i % 2 ? YEL : CYAN);
    K.pickup('mega', -2, 3.2, 1);

    // machine room + water tank (NE)
    K.box(16, 0, -20, 26, 4, -12, METAL);
    for (let x = 17; x < 25.5; x += 1.4) K.deco(x, 0.6, -12.06, x + 0.8, 3.2, -11.95, DARK);
    K.glow(16, 3.95, -12.1, 26, 4.05, -11.95, YEL);
    K.stairs('x', -17.6, -14.6, 10, 16, 0, 4, CONC);
    for (const [lx, lz] of [[20.9, -19.1], [24.1, -19.1], [20.9, -15.9], [24.1, -15.9]]) K.deco(lx - 0.15, 4, lz - 0.15, lx + 0.15, 6.1, lz + 0.15, DARK);
    K.cyl(22.5, 6, -17.5, 2.1, 3.6, 0x5a4a44, { seg: 12 });
    K.cone(22.5, 9.6, -17.5, 2.3, 1.2, 0x3a302e, { seg: 12 });
    K.solid(20.8, 6, -19.2, 24.2, 9.6, -15.8);
    K.pickup('health', 18, 4, -18);
    K.pad(12, 0, -7.5, 19.5, 4, -14.5, 2, PAD);

    // west raised wing
    K.box(-X, 0, -Z, -20, 2.4, -6, CONC);
    K.glow(-20.05, 2.3, -Z, -19.95, 2.42, -6, PINK);
    K.stairs('x', -12.5, -9.5, -15.5, -20, 0, 2.4, CONC2);
    K.box(-28, 2.4, -14, -24, 4.4, -10, METAL); K.mesh('cyl12', -26, 4.45, -12, 1.5, 0.1, 1.5, { c: DARK });
    K.glow(-27.6, 4.42, -12.1, -24.4, 4.5, -11.9, CYAN);
    K.pickup('health', -26, 2.4, -19);
    K.pad(-14, 0, -2, -24, 2.4, -16, 1.8, CYAN);

    // south skybridge
    K.box(-22, 3.4, 14, 6, 3.8, 18, METAL);
    for (const x of [-21.6, -14, -6, 2, 5.6]) for (const z of [14.2, 17.8]) K.box(x - 0.2, 0, z - 0.2, x + 0.2, 3.4, z + 0.2, DARK);
    K.stairs('z', -22, -19, 8.6, 14, 0, 3.8, CONC2);
    K.stairs('x', 14.4, 17.6, 12, 6, 0, 3.8, CONC2);
    K.box(-18, 3.8, 14, -9, 4.7, 14.25, DARK); K.box(-5, 3.8, 14, 3, 4.7, 14.25, DARK);
    K.glow(-18, 4.7, 14, -9, 4.78, 14.25, CYAN); K.glow(-5, 4.7, 14, 3, 4.78, 14.25, CYAN);
    K.glow(-22, 3.38, 13.95, 6, 3.46, 14.0, PINK);
    K.pickup('health', 1, 3.8, 16.2);
    K.pad(-12, 0, 9, -10, 3.8, 16, 1.8, PAD);

    // HVAC units, skylights
    const hvac = (x, z, w, d, h) => {
      K.box(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, METAL);
      K.mesh('cyl12', x, h + 0.04, z, Math.min(w, d) * 0.36, 0.08, Math.min(w, d) * 0.36, { c: DARK });
      for (let i = 0; i < 3; i++) K.deco(x - w / 2 - 0.03, 0.3 + i * 0.35, z - d / 2 + 0.2, x + w / 2 + 0.03, 0.42 + i * 0.35, z + d / 2 - 0.2, CONC);
    };
    hvac(9, -4, 2.2, 1.6, 1.6); hvac(13, 7, 2.6, 2, 2.0); hvac(-14, 5, 2, 2.4, 1.7); hvac(0, -15, 2.4, 1.8, 1.5); hvac(-10, -17, 2, 2, 2.1); hvac(22, 4, 2, 3, 1.8);
    for (const [x, z] of [[-24, 0], [8, -18], [16, 14], [-6, 16]]) {
      K.box(x - 1.5, 0, z - 1, x + 1.5, 0.5, z + 1, CONC2);
      K.glow(x - 1.35, 0.5, z - 0.85, x + 1.35, 0.53, z + 0.85, 0x9fe8ff);
    }
    // antenna mast with beacon
    K.cyl(27, 0, 19, 0.12, 12, DARK, { seg: 6 });
    K.mesh('oct', 27, 12.2, 19, 0.25, 0.25, 0.25, { c: RED, kind: 'b' });
    K.solid(26.8, 0, 18.8, 27.2, 12, 19.2);
    // billboard at the east edge
    K.deco(29.3, 3, -8, 29.6, 8, 4, DARK);
    K.glow(29.25, 3, -8.1, 29.3, 8.1, 4.1, PINK);
    K.glow(29.2, 4, -6, 29.25, 7, -5.4, CYAN); K.glow(29.2, 4, -4, 29.25, 7, -1, YEL); K.glow(29.2, 4, 0.5, 29.25, 7, 2.6, CYAN);
    K.deco(29.4, 0, -7.2, 29.6, 3, -6.9, DARK); K.deco(29.4, 0, 2.9, 29.6, 3, 3.2, DARK);

    for (const s of [[24, 0, 16], [-26, 0, 10], [-25, 2.4, -9], [12, 0, -20.5], [21, 4, -13.5], [6, 0, 10], [26, 0, -3], [-14, 0, -11], [-14, 3.8, 16]]) K.spawn(...s);
  });

  // ================================================================ 4. Verdant Sanctum
  reg('verdant', { name: 'Verdant Sanctum', desc: 'Overgrown temple ruin: stepped shrine, broken colonnades, mossy wall-walks.' }, (K) => {
    const FLOOR = 0x6f7564, ST1 = 0x7d8471, ST2 = 0x686e5e, ST3 = 0x8b9180, MOSS = 0x4f7a3a, MOSS2 = 0x3a6230,
      GOLD = 0xc8a54a, WATER = 0x3e7f7a, BARK = 0x5a4430, LEAF = 0x3f7034, LEAF2 = 0x557f3c, SPIRIT = 0xe8ffb0, PAD = 0x9dff6a;
    K.light({ sky: 0xeef7da, ground: 0x3c4a2c, hi: 1.6, sun: 0xfff0c8, si: 1.0, dir: [-0.5, 1, 0.4] });
    B.setSky(0xd8dad9, 14, 78, 0xa8bf9f); // neutral bg -> soft blue zenith over green haze
    const r = rng(51);
    K.box(-34, -1, -34, 34, 0, 34, FLOOR);
    jag(K, r, 28, 28, 4.5, 9, [ST1, ST2, ST3], 5, 1.0, MOSS);
    // grass patches
    for (let i = 0; i < 18; i++) {
      const x = -26 + r() * 52, z = -26 + r() * 52;
      if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
      K.deco(x, 0, z, x + 1.5 + r() * 3, 0.03, z + 1.5 + r() * 3, i % 2 ? MOSS : MOSS2);
    }
    // stepped shrine (1.2 m tiers: every tier can also be jumped)
    K.box(-9, 0, -9, 9, 1.2, 9, ST2);
    K.box(-6, 1.2, -6, 6, 2.4, 6, ST1);
    K.box(-3, 2.4, -3, 3, 3.6, 3, ST3);
    for (const [a, h] of [[9, 1.2], [6, 2.4], [3, 3.6]]) {
      K.deco(-a - 0.08, h - 0.25, -a - 0.08, -a + 0.6, h + 0.02, a + 0.08, MOSS);
      K.deco(a - 0.6, h - 0.25, -a - 0.08, a + 0.08, h + 0.02, a + 0.08, MOSS2);
    }
    K.sym(4, (i) => {
      const w = i % 2 ? 1 : 2;
      K.stairs('z', -w, w, -12, -9, 0, 1.2, ST3);
      K.stairs('z', -w, w, -9, -6, 1.2, 2.4, ST3, { base: 1.2 });
      K.stairs('z', -w, w, -6, -3, 2.4, 3.6, ST3, { base: 2.4 });
      K.cyl(2.6, 3.6, -2.6, 0.32, 3, ST3, { solid: true, seg: 8 });
      for (const x of [-7, -4.5, 4, 7.5]) K.deco(x, 0.15, -9.06, x + 0.3, 1.2, -9.0, MOSS2); // vines
    });
    K.deco(-3.2, 6.6, -3.2, 3.2, 7.05, 3.2, ST2);
    K.deco(-2.4, 7.05, -2.4, 2.4, 7.35, 2.4, GOLD);
    K.mesh('oct', 0, 5.8, 0, 0.35, 0.5, 0.35, { c: SPIRIT, kind: 'b' });
    K.pickup('mega', 0, 3.6, 0);

    K.sym(2, () => {
      // colonnade with broken pillars
      for (const [x, h] of [[-21, 6], [-15, 3.2], [15, 5], [21, 2.2]]) {
        K.cyl(x, 0, -16, 0.7, h, ST3, { solid: true, seg: 10 });
        K.cyl(x, 0, -16, 0.9, 0.4, ST2, { seg: 10 });
        K.deco(x - 0.75, h, -16.75, x + 0.75, h + 0.12, -15.25, MOSS);
      }
      K.deco(-22.4, 6, -16.9, -19.6, 6.5, -15.1, ST2); // lintel stub
      K.mesh('cyl12', -5, 0.6, -17, 0.6, 6, 0.6, { c: ST3, rz: PI / 2 }); // fallen pillar
      K.solid(-8, 0, -17.6, -2, 1.2, -16.4);
      K.mesh('cyl12', -0.6, 0.55, -18.2, 0.55, 1.2, 0.55, { c: ST1, rz: PI / 2, ry: 0.5 });
      K.solid(-1.3, 0, -18.8, 0.1, 1.1, -17.6);

      // corner wall-walk (L shaped)
      K.box(-28, 0, -28, -18, 3.5, -24, ST1);
      K.box(-28, 0, -24, -24, 3.5, -14, ST1);
      K.deco(-28, 3.5, -28, -18, 3.56, -24, MOSS); K.deco(-28, 3.5, -24, -24, 3.56, -14, MOSS);
      K.stairs('z', -28, -24, -8, -14, 0, 3.5, ST3);
      for (let x = -27.5; x < -18.5; x += 2.2) K.box(x, 3.5, -28, x + 1.1, 4.4, -27.4, ST2);
      for (const [x, z, s] of [[-22.5, -12, 0.8], [-23, -9, 0.6], [-17, -23, 0.7]]) K.mesh('dode', x, s * 0.5, z, s, s * 0.7, s, { c: ST2, ry: x });
      K.pickup('health', -26, 3.5, -26);
      K.pad(-19, 0, -9, -26, 3.5, -19, 2, PAD);
      K.pad(12, 0, -12, 1.6, 3.6, -1.6, 2, PAD);

      // arch wall (core helper; placed explicitly for each half)
      if (K.k === 0) B.addArchWall(10, 24, -20, -18.8, 5, [{ x: 14, w: 3, h: 3.6 }, { x: 20, w: 3, h: 3.6 }], ST1);
      else B.addArchWall(-24, -10, 18.8, 20, 5, [{ x: -20, w: 3, h: 3.6 }, { x: -14, w: 3, h: 3.6 }], ST1);
      K.deco(10, 5, -20.1, 24, 5.2, -18.7, MOSS);
      for (const x of [11, 16.8, 22.6]) K.deco(x, 1.5, -20.06, x + 0.25, 5, -20.0, MOSS2);

      // pool with rim
      K.deco(14, 0, -10, 22, 0.06, -4, WATER);
      K.box(13.6, 0, -10.4, 22.4, 0.35, -10, ST3); K.box(13.6, 0, -4, 22.4, 0.35, -3.6, ST3);
      K.box(13.6, 0, -10, 14, 0.35, -4, ST3); K.box(22, 0, -10, 22.4, 0.35, -4, ST3);
      K.mesh('oct', 18, 1.6, -7, 0.12, 0.18, 0.12, { c: SPIRIT, kind: 'b' });
      K.mesh('oct', 16, 2.4, -5.5, 0.1, 0.15, 0.1, { c: SPIRIT, kind: 'b' });

      // trees
      const tree = (x, z, s, solid) => {
        K.cyl(x, 0, z, 0.4 * s, 4 * s, BARK, { seg: 6, solid });
        K.mesh('ico', x, 4.6 * s, z, 2.4 * s, 2.0 * s, 2.4 * s, { c: LEAF });
        K.mesh('ico', x + 0.9 * s, 5.6 * s, z - 0.5 * s, 1.5 * s, 1.3 * s, 1.5 * s, { c: LEAF2, ry: 0.6 });
      };
      tree(24.5, -25, 1.1, true);
      K.far(() => { tree(-40, -10, 2.2, false); tree(10, -40, 2.4, false); tree(38, -30, 2, false); tree(-32, -40, 2.6, false); });
      K.spawn(-26, 3.5, -17); K.spawn(0, 0, -21); K.spawn(-20, 0, 1); K.spawn(-12, 0, -24);
    });
    K.spawn(-14, 0, 26);

    for (let i = 0; i < 10; i++) { const a = r() * PI * 2, d = 10 + r() * 14; K.mesh('oct', Math.cos(a) * d, 1.2 + r() * 2.5, Math.sin(a) * d, 0.08, 0.12, 0.08, { c: SPIRIT, kind: 'b' }); }
  });

  // ================================================================ 5. Cinder Foundry
  reg('foundry', { name: 'Cinder Foundry', desc: 'Smoky steelworks: molten vats, wall catwalks and a bridge over the floor.' }, (K) => {
    const FLOOR = 0x3d3a37, BRICK = 0x5e3b30, BRICK2 = 0x4c3028, STEEL = 0x6a6e73, STEEL2 = 0x50545a, RUST = 0x8a4a2a,
      HAZ = 0xe0b020, BLK = 0x1e1e20, MOLT = 0xff6a1a, MOLT2 = 0xffb040, LAMP = 0xffd89a, INGOT = 0xb8862f, PAD = 0xffb040;
    K.light({ sky: 0xffd2a8, ground: 0x2c2019, hi: 1.45, sun: 0xffa060, si: 0.75, dir: [0.2, 1, 0.3] });
    B.setSky(0x1d1512, 18, 82, 0x2b1d17);
    const X = 32, Z = 22;
    K.box(-X - 2, -1, -Z - 2, X + 2, 0, Z + 2, FLOOR);
    K.box(-X - 2, 0, -Z - 2, X + 2, 14, -Z, BRICK); K.box(-X - 2, 0, Z, X + 2, 14, Z + 2, BRICK);
    K.box(-X - 2, 0, -Z, -X, 14, Z, BRICK); K.box(X, 0, -Z, X + 2, 14, Z, BRICK);
    for (let x = -28; x <= 28; x += 8) { K.box(x - 0.6, 0, -Z, x + 0.6, 14, -Z + 0.5, BRICK2); K.box(x - 0.6, 0, Z - 0.5, x + 0.6, 14, Z, BRICK2); }
    // roof (with hazy skylight strips), trusses, pipes, hanging lamps
    K.deco(-X - 2, 14, -Z - 2, X + 2, 14.6, Z + 2, BRICK2);
    for (const z of [-15, -3, 9]) K.glow(-X, 13.95, z, X, 14.0, z + 2.2, 0x6a4632);
    for (let z = -18; z <= 18; z += 6) K.deco(-X, 12.5, z - 0.25, X, 13.1, z + 0.25, STEEL2);
    for (let x = -24; x <= 24; x += 12) K.deco(x - 0.2, 12.2, -Z, x + 0.2, 12.5, Z, STEEL2);
    K.mesh('cyl8', 0, 9, -21.3, 0.35, 2 * X, 0.35, { c: RUST, rz: PI / 2 });
    K.mesh('cyl8', 0, 10, -21.3, 0.25, 2 * X, 0.25, { c: STEEL, rz: PI / 2 });
    K.mesh('cyl8', 0, 9.5, 21.3, 0.35, 2 * X, 0.35, { c: RUST, rz: PI / 2 });
    for (const [lx, lz] of [[-16, -12], [-16, 12], [16, -12], [16, 12], [-6, 0], [6, 0]]) {
      K.deco(lx - 0.03, 9.2, lz - 0.03, lx + 0.03, 12.5, lz + 0.03, BLK);
      K.cone(lx, 8.6, lz, 0.55, 0.6, BLK, { seg: 8 });
      K.glow(lx - 0.25, 8.5, lz - 0.25, lx + 0.25, 8.62, lz + 0.25, LAMP);
    }

    // center bridge (mega)
    K.box(-2, 3.6, -18, 2, 4, 18, STEEL);
    for (let z = -17; z < 17; z += 1) K.deco(-2.02, 3.6, z, 2.02, 3.75, z + 0.5, (z & 1) ? HAZ : BLK);
    K.box(-2, 4, -18, -1.85, 4.95, -6, STEEL2); K.box(1.85, 4, -18, 2, 4.95, -6, STEEL2);
    K.box(-2, 4, 6, -1.85, 4.95, 18, STEEL2); K.box(1.85, 4, 6, 2, 4.95, 18, STEEL2);
    for (const z of [-12, 12]) for (const x of [-1.8, 1.8]) K.box(x - 0.2, 0, z - 0.2, x + 0.2, 3.6, z + 0.2, STEEL2);
    K.pickup('mega', 0, 4, 0);

    K.sym(2, () => {
      // catwalk along the wall
      K.box(-30, 3.6, -22, 30, 4, -18, STEEL);
      for (let x = -29; x < 29; x += 1) K.deco(x, 3.6, -18.02, x + 0.5, 3.75, -17.98, (x & 1) ? HAZ : BLK);
      K.box(-30, 4, -18.15, -27.5, 4.9, -18, STEEL2);
      K.box(-22, 4, -18.15, 18, 4.9, -18, STEEL2);
      K.box(26, 4, -18.15, 30, 4.9, -18, STEEL2);
      for (let x = -28; x <= 28; x += 7) K.box(x - 0.18, 0, -18.4, x + 0.18, 3.6, -18.04, STEEL2);
      K.stairs('z', -27.5, -24.5, -10, -18, 0, 4, STEEL2);
      K.pad(22, 0, -10, 22, 4, -20, 2, PAD);
      K.pickup('health', -29, 4, -20);

      // molten vat with a pouring ladle
      const vx = -14, vz = 1.5;
      K.cyl(vx, 0, vz, 2.5, 3.2, RUST, { seg: 16 });
      K.cyl(vx, 3.2, vz, 2.7, 0.3, STEEL2, { seg: 16 });
      K.mesh('cyl16', vx, 3.36, vz, 2.3, 0.05, 2.3, { c: MOLT, kind: 'b' });
      K.solid(vx - 2.1, 0, vz - 2.1, vx + 2.1, 3.5, vz + 2.1);
      K.deco(vx - 3, 0, vz - 3, vx + 3, 0.02, vz - 2.75, HAZ); K.deco(vx - 3, 0, vz + 2.75, vx + 3, 0.02, vz + 3, HAZ);
      K.deco(vx + 1.2, 9.5, vz - 0.6, vx + 2.6, 10.6, vz + 0.6, STEEL2);
      K.deco(vx + 1.85, 10.6, vz - 0.05, vx + 1.95, 12.5, vz + 0.05, BLK);
      K.glow(vx + 1.3, 3.4, vz - 0.15, vx + 1.6, 9.5, vz + 0.15, MOLT2);

      // furnace in the end wall
      K.box(-X, 0, -6, -28, 7, 6, BRICK2);
      K.glow(-27.98, 0.4, -3, -27.9, 3.2, 3, MOLT);
      K.deco(-27.95, 3.2, -3.4, -27.6, 3.6, 3.4, BLK);
      K.deco(-31, 7, -2, -29, 14, 2, BRICK);

      // conveyor, ingots, crates
      K.box(-20, 0, -12, -6, 1.0, -10.6, STEEL2);
      for (let x = -19.5; x < -6; x += 0.9) K.mesh('cyl8', x, 1.02, -11.3, 0.12, 1.5, 0.12, { c: STEEL, rx: PI / 2 });
      K.box(6, 0, -13, 8.6, 0.9, -11, INGOT);
      K.box(6.3, 0.9, -12.7, 8.3, 1.5, -11.3, INGOT);
      K.box(-9, 0, 5, -7, 1.8, 7, RUST); K.box(-8.6, 1.8, 5.4, -7.2, 2.9, 6.8, RUST);
      K.box(10, 0, -4, 12, 1.4, -2, STEEL2);
      K.spawn(-20, 0, -16); K.spawn(-10, 4, -20); K.spawn(0, 0, -8); K.spawn(24, 0, -14); K.spawn(8, 0, 6);
    });
  });

  // ================================================================ 6. Cloudspire Isles
  reg('cloudspire', { name: 'Cloudspire Isles', desc: 'Terraced sky islands rising from a sea of cloud, linked by bridges and jump pads.' }, (K) => {
    const CLOUD = 0xe9f2fb, PUFF = 0xffffff, GRASS = 0x79c467, GRASS2 = 0x5fae58, EARTH = 0x8a6a48, ROCK = 0x76655a,
      STONE = 0xeae5d8, GOLD = 0xf0c050, BARK = 0x6a4a30, LEAF = 0x4f9a4a, CRYST = 0x7ff7ff, PAD = 0xffe066;
    K.light({ sky: 0xffffff, ground: 0x8aa4c0, hi: 1.75, sun: 0xfff6e0, si: 1.15, dir: [-0.4, 1, 0.5] });
    B.setSky(0x8cc8ff, 45, 175, 0xcfe6ff);
    const r = rng(67), FL = -4;
    const W = 44;
    K.far(() => K.deco(-150, FL - 1, -150, 150, FL, 150, CLOUD));
    K.solid(-W - 1, FL - 1, -W - 1, W + 1, FL, W + 1);
    K.solid(-W - 1, FL, -W - 1, W + 1, 40, -W); K.solid(-W - 1, FL, W, W + 1, 40, W + 1);
    K.solid(-W - 1, FL, -W, -W, 40, W); K.solid(W, FL, -W, W + 1, 40, W);
    // cloud puffs on the sea and a ring of big ones at the boundary
    for (let i = 0; i < 40; i++) {
      const x = -40 + r() * 80, z = -40 + r() * 80, s = 1.5 + r() * 2.5;
      K.mesh('sph', x, FL, z, s * 1.4, s * 0.6, s, { c: PUFF });
    }
    K.far(() => {
      for (let i = 0; i < 28; i++) {
        const a = i / 28 * PI * 2, d = W + 4 + r() * 6, s = 5 + r() * 4;
        K.mesh('sph', Math.cos(a) * d, FL + 1, Math.sin(a) * d, s * 1.3, s * 0.8, s, { c: PUFF });
      }
    });
    // terraced island: top (x0..x1, z0..z1) at `top`, 1.2 m tiers (jumpable) down to the cloud sea
    const isle = (x0, z0, x1, z1, top) => {
      let k = 0;
      for (let y = top; y > FL + 0.3; y -= 1.2, k++) {
        const g = k * 1.0;
        K.box(x0 - g, FL, z0 - g, x1 + g, y, z1 + g, k === 0 ? EARTH : (k % 2 ? ROCK : EARTH));
        K.deco(x0 - g - 0.05, y - 0.18, z0 - g - 0.05, x1 + g + 0.05, y + 0.02, z1 + g + 0.05, k === 0 ? GRASS : GRASS2);
      }
    };
    const tree = (x, y, z, s) => {
      K.cyl(x, y, z, 0.3 * s, 2.6 * s, BARK, { seg: 6, solid: true });
      K.mesh('ico', x, y + 3.2 * s, z, 1.7 * s, 1.5 * s, 1.7 * s, { c: LEAF });
    };
    // central island
    isle(-7, -7, 7, 7, 0);
    B.addArchWall(-4, 4, 2.6, 3.4, 3.6, [{ x: 0, w: 2.6, h: 2.9 }], STONE);
    K.deco(-4.2, 3.6, 2.5, 4.2, 3.85, 3.5, GOLD);
    for (const [x, z] of [[-5.5, -5.5], [5.5, -5.5]]) { K.cyl(x, 0, z, 0.45, 2.8, STONE, { solid: true, seg: 8 }); K.cyl(x, 2.8, z, 0.6, 0.25, GOLD, { seg: 8 }); }
    K.box(-2, 0, -4.5, 2, 1.1, -3.7, STONE);
    // north / south islands with bridges, stepping isles with pads
    K.sym(2, () => {
      isle(-6, -30, 6, -22, 1.2);
      K.stairs('z', -1.5, 1.5, -7, -22, 0, 1.2, STONE, { thick: 0.45 });
      K.deco(-1.6, 0.6, -21.9, -1.45, 1.6, -7.1, GOLD); K.deco(1.45, 0.6, -21.9, 1.6, 1.6, -7.1, GOLD);
      tree(-4, 1.2, -28, 1.1); tree(4.2, 1.2, -27, 0.9);
      K.mesh('dode', 3, 1.7, -24, 0.9, 0.8, 0.9, { c: ROCK }); K.solid(2.3, 1.2, -24.7, 3.7, 2.3, -23.3);
      K.box(-3, 1.2, -25, -1, 2.3, -24.4, STONE);
      isle(15, -23, 21, -17, 0);
      K.pickup('health', 19.5, 0, -21.5);
      K.pad(16.5, 0, -18.5, 2.5, 1.2, -27, 2, PAD);
      K.spawn(0, 1.2, -27); K.spawn(16.5, 0, -21.8);
    });
    // east (high, mega) and west islands
    isle(22, -6, 32, 6, 3.6);
    isle(-32, -6, -22, 6, 2.4);
    K.pad(5, 0, 0, 25, 3.6, 0, 2, PAD);
    K.pad(-5, 0, 0, -25, 2.4, 0, 2, PAD);
    K.pickup('mega', 28, 3.6, 0);
    K.pickup('health', -28, 2.4, 0);
    K.box(26, 3.6, -3.5, 27, 5, 3.5, STONE); K.deco(25.9, 5, -3.6, 27.1, 5.2, 3.6, GOLD);
    for (const [x, z] of [[31, -5], [31, 5], [23, -5], [23, 5]]) K.cone(x, 3.6, z, 0.35, 1.6, CRYST, { seg: 4, kind: 'b' });
    K.mesh('oct', 28, 8.5, 0, 0.8, 1.4, 0.8, { c: CRYST, kind: 'b' });
    K.box(-27.5, 2.4, 3, -25.5, 3.4, 3.8, STONE);
    tree(-30, 2.4, -4, 1.0); tree(-30.5, 2.4, 4.5, 0.8);
    // floating decor rocks
    K.far(() => { for (let i = 0; i < 12; i++) {
      const a = i / 12 * PI * 2 + 0.3, d = 50 + r() * 30, y = 6 + r() * 22, s = 2 + r() * 4;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      K.mesh('cone5', x, y - s, z, s, s * 2, s, { c: ROCK, rx: PI });
      K.mesh('cyl8', x, y + 0.2, z, s * 1.02, 0.4, s * 1.02, { c: GRASS });
      if (r() < 0.5) K.mesh('ico', x, y + 1.6, z, s * 0.5, s * 0.5, s * 0.5, { c: LEAF });
    } });
    for (const s of [[-4, 0, 5], [4, 0, -3], [-27, 2.4, -2], [27, 3.6, 4.5]]) K.spawn(...s);
  });

  // ================================================================ 7. Regolith Rim
  reg('regolith', { name: 'Regolith Rim', desc: 'Lunar crater base under a black sky: round hab, lander, solar fields, rim terraces.' }, (K) => {
    const REG = 0x8e8c89, REG2 = 0x77756f, REG3 = 0x65635f, WHITE = 0xdfe1e4, FOIL = 0xc9a13a, PANEL = 0x24407a,
      DARK = 0x2a2c30, CYAN = 0x6ff6ff, RED = 0xff4040, PAD = 0x6ff6ff;
    K.light({ sky: 0xb8c0d0, ground: 0x1c1c1c, hi: 0.95, sun: 0xffffff, si: 1.75, dir: [-0.8, 0.55, 0.3] });
    B.setSky(0x020308, 60, 230, 0x0b0d14);
    const r = rng(79), X = 30;
    K.box(-42, -1, -42, 42, 0, 42, REG);
    K.far(() => K.deco(-150, -1.02, -150, 150, -0.02, 150, REG));
    jag(K, r, X + 4, X + 4, 6, 10, [REG2, REG3], 6, 1.2, null);
    // rim terraces
    K.sym(4, () => {
      K.box(-X - 4, 0, -X - 4, X + 4, 2.5, -X + 1, REG2);
      K.deco(-X - 4, 2.5, -X + 0.6, X + 4, 2.55, -X + 1.0, REG);
      K.stairs('z', -2.2, 2.2, -X + 6, -X + 1, 0, 2.5, REG3);
      K.glow(-2.3, 2.5, -X + 0.95, -2.15, 2.9, -X + 1.05, CYAN); K.glow(2.15, 2.5, -X + 0.95, 2.3, 2.9, -X + 1.05, CYAN);
    });
    // outer moonscape (decor)
    K.far(() => {
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * PI * 2, d = 55 + r() * 25, s = 6 + r() * 10;
        K.mesh('dode', Math.cos(a) * d, s * 0.2, Math.sin(a) * d, s * 1.6, s * 0.7, s * 1.3, { c: REG2, ry: a });
      }
    });
    // round hab (mega on roof); colliders approximate the octagon
    K.mesh('cyl8', 0, 1.7, 0, 4.8, 3.4, 4.8, { c: WHITE, ry: PI / 8 });
    K.mesh('cyl8', 0, 3.45, 0, 4.9, 0.12, 4.9, { c: FOIL, ry: PI / 8 });
    K.mesh('cyl8', 0, 1.6, 0, 4.86, 0.5, 4.86, { c: DARK, ry: PI / 8 });
    K.solid(-4.43, 0, -1.84, 4.43, 3.4, 1.84); K.solid(-1.84, 0, -4.43, 1.84, 3.4, 4.43); K.solid(-3.13, 0, -3.13, 3.13, 3.4, 3.13);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * PI * 2 + PI / 4;
      K.mesh('box', Math.cos(a) * 4.56, 1.6, Math.sin(a) * 4.56, 0.06, 0.4, 1.2, { c: CYAN, kind: 'b', ry: -a });
    }
    K.stairs('x', -1.2, 1.2, 9, 4.4, 0, 3.4, REG3);
    K.stairs('x', -1.2, 1.2, -9, -4.4, 0, 3.4, REG3);
    K.cyl(-2.4, 3.4, -2.4, 0.06, 3.5, DARK, { seg: 6 });
    K.mesh('dish', -2.4, 7.0, -2.4, 0.9, 0.9, 0.9, { c: WHITE, rx: 0.6, ry: 0.8 });
    K.mesh('oct', 2.6, 3.9, 2.6, 0.12, 0.12, 0.12, { c: RED, kind: 'b' });
    K.pickup('mega', 0, 3.4, 0);

    // lander (pad to its deck)
    const lx = -14, lz = -12;
    K.mesh('cyl6', lx, 2.6, lz, 2.4, 2.0, 2.4, { c: FOIL });
    K.mesh('cyl6', lx, 3.6, lz, 2.0, 0.1, 2.0, { c: DARK });
    K.mesh('cone8', lx, 1.2, lz, 0.9, 0.9, 0.9, { c: DARK, rx: PI });
    for (const [dx, dz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
      K.mesh('box', lx + dx * 0.7, 1.3, lz + dz * 0.7, 0.14, 2.8, 0.14, { c: WHITE, rx: dz * 0.15, rz: -dx * 0.15 });
      K.mesh('cyl8', lx + dx, 0.05, lz + dz, 0.45, 0.1, 0.45, { c: WHITE });
    }
    K.solid(lx - 2.1, 0, lz - 2.1, lx + 2.1, 3.6, lz + 2.1);
    K.pad(-7, 0, -5, lx + 0.5, 3.6, lz + 0.5, 2, PAD);
    K.pickup('health', lx, 3.6, lz);

    K.sym(2, () => {
      // secondary module
      K.box(11, 0, -17, 17, 2.8, -13, WHITE);
      K.deco(10.95, 1.2, -17.05, 17.05, 1.6, -12.95, FOIL);
      K.glow(17.02, 1.7, -15.6, 17.08, 2.3, -14.4, CYAN);
      K.mesh('cyl12', 14, 2.85, -15, 1.2, 0.12, 1.2, { c: DARK });
      // solar field: tilted panels, solid band at chest height
      for (let i = 0; i < 3; i++) {
        const pz = 6 + i * 3.4;
        K.mesh('box', -22, 1.5, pz, 5, 0.08, 1.8, { c: PANEL, rx: -0.55 });
        K.mesh('box', -22, 1.46, pz, 5.1, 0.06, 1.9, { c: 0xb0b4ba, rx: -0.55 });
        K.deco(-22.08, 0, pz - 0.08, -21.92, 1.4, pz + 0.08, DARK);
        K.solid(-24.5, 0.9, pz - 0.8, -19.5, 2.1, pz + 0.8);
      }
      // craters (decor rings) and boulders
      K.mesh('torus', 16, 0.02, 9, 2.4, 2.4, 1.4, { c: REG3, rx: PI / 2 });
      K.mesh('cyl16', 16, 0.01, 9, 2.3, 0.02, 2.3, { c: REG2 });
      K.mesh('dode', 6, 0.5, -20, 1.2, 0.8, 1.0, { c: REG2 }); K.solid(5.1, 0, -20.9, 6.9, 1.2, -19.1);
      K.mesh('dode', 21, 0.6, 3, 1.5, 1.0, 1.2, { c: REG3 }); K.solid(19.9, 0, 2, 22.1, 1.4, 4);
      K.pad(17, 0, -21, 31, 2.5, -31, 1.8, PAD);
      K.pickup('health', 31, 2.5, 31);
      K.spawn(0, 0, -16); K.spawn(-16, 0, 1); K.spawn(-31.5, 2.5, -6); K.spawn(10, 2.5, -31.5); K.spawn(22, 0, 22);
    });
    // earth + stars (no fog)
    const earth = new T.Mesh(new T.SphereGeometry(16, 24, 16), new T.MeshBasicMaterial({ color: 0x3a78d8, fog: false }));
    earth.position.set(-110, 95, -240);
    const cloudsE = new T.Mesh(new T.SphereGeometry(16.4, 24, 16), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, fog: false }));
    cloudsE.position.copy(earth.position); cloudsE.scale.set(1, 0.55, 1);
    const n = 420, sp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = r() * PI * 2, rr = 300;
      const yy = r() * 0.95 + 0.05, s = Math.sqrt(1 - yy * yy);
      sp[i * 3] = Math.cos(th) * s * rr; sp[i * 3 + 1] = yy * rr; sp[i * 3 + 2] = Math.sin(th) * s * rr;
    }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    const stars = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false }));
    liveGeos.push(earth.geometry, cloudsE.geometry, sg);
    K.addFar(earth); K.addFar(cloudsE); K.addFar(stars);
  });

  // ================================================================ 8. Prism Lab
  reg('prismlab', { name: 'Prism Lab', desc: 'Tight four-way symmetric white lab of glass cubes, a raised ring and a core.' }, (K) => {
    const FLOOR = 0xe6eaee, WALL = 0xf2f4f6, W2 = 0xd3d9df, FRAME = 0xffffff, GREY = 0xaab3bd, GLASS = 0xa8ecff,
      TEAL = 0x2ee6c8, MAG = 0xff4fa3;
    K.light({ sky: 0xffffff, ground: 0x9aa4ae, hi: 1.9, sun: 0xffffff, si: 0.6, dir: [0.3, 1, 0.2] });
    B.setSky(0xeef2f6, 30, 110, 0xeef2f6);
    const X = 22, H = 9.2;
    K.box(-X - 1, -1, -X - 1, X + 1, 0, X + 1, FLOOR);
    K.deco(-X - 1, H, -X - 1, X + 1, H + 0.4, X + 1, WALL); // ceiling
    const grid = new T.GridHelper(2 * X, 22, 0xc3cad2, 0xd4dae0);
    grid.position.y = 0.012; liveGeos.push(grid.geometry); B.add(grid);
    const frameBox = (x0, y0, z0, x1, y1, z1, t = 0.06) => {
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) K.deco(a - t, y0, b - t, a + t, y1, b + t, FRAME);
      for (const y of [y0, y1]) {
        K.deco(x0 - t, y - t, z0 - t, x1 + t, y + t, z0 + t, FRAME); K.deco(x0 - t, y - t, z1 - t, x1 + t, y + t, z1 + t, FRAME);
        K.deco(x0 - t, y - t, z0 - t, x0 + t, y + t, z1 + t, FRAME); K.deco(x1 - t, y - t, z0 - t, x1 + t, y + t, z1 + t, FRAME);
      }
    };
    const gcube = (x0, z0, x1, z1, h) => { K.glass(x0, 0, z0, x1, h, z1, GLASS, 0.22); frameBox(x0, 0, z0, x1, h, z1); };

    K.sym(4, (i) => {
      const AC = i % 2 ? MAG : TEAL;
      // wall with panel seams and light strips
      K.box(-X - 1, 0, -X - 1, X + 1, H, -X, WALL);
      for (let x = -X + 4; x < X; x += 4) K.deco(x - 0.04, 0, -X, x + 0.04, H, -X + 0.04, W2);
      K.glow(-X, 0.15, -X, X, 0.3, -X + 0.05, AC);
      K.glow(-X, H - 0.75, -X, X, H - 0.6, -X + 0.05, AC);
      // ring catwalk (h 3) with glass rail, gap in the middle
      K.box(-14, 2.6, -X, 14, 3, -19, W2);
      K.deco(-14, 2.55, -19.02, 14, 2.65, -18.98, AC);
      K.box(-14, 3, -19.2, -3, 3.9, -19, FRAME); K.box(3, 3, -19.2, 14, 3.9, -19, FRAME);
      K.glow(-14, 3.9, -19.21, -3, 3.96, -18.99, AC); K.glow(3, 3.9, -19.21, 14, 3.96, -18.99, AC);
      for (const x of [-10, 0, 10]) K.box(x - 0.15, 0, -19.3, x + 0.15, 2.6, -19, GREY);
      // corner platform with stairs
      K.box(14, 0, -X, X, 3, -14, W2);
      K.deco(13.98, 2.55, -X, 14.02, 2.65, -14, AC);
      K.stairs('x', -18, -15, 8, 14, 0, 3, WALL);
      // glass cubes, opaque blocks, a glass partition
      gcube(7, -8.2, 9.4, -5.8, 2.4);
      gcube(3, -15, 4.6, -11, 1.4);
      K.box(9.5, 0, -15.5, 11.1, 1.6, -13.9, W2); K.deco(9.48, 1.5, -15.52, 11.12, 1.6, -13.88, AC);
      K.glass(4, 0, -12.3, 7, 3, -12, GLASS, 0.22); frameBox(4, 0, -12.3, 7, 3, -12, 0.05);
      // ceiling light bars and cornice (decor)
      K.glow(-12, H - 0.12, -12.15, 12, H, -11.85, FRAME);
      K.glow(-6, H - 0.12, -6.15, 6, H, -5.85, FRAME);
      K.deco(-X, H - 0.3, -X, X, H, -X + 1.2, W2);
      K.spawn(18, 3, -18); K.spawn(6, 0, -17);
    });
    // central raised core platform (mega)
    K.glass(-3, 2.1, -3, 3, 2.5, 3, GLASS, 0.35);
    frameBox(-3, 2.1, -3, 3, 2.5, 3, 0.07);
    for (const [x, z] of [[-2.8, -2.8], [2.8, -2.8], [-2.8, 2.8], [2.8, 2.8]]) K.box(x - 0.2, 0, z - 0.2, x + 0.2, 2.1, z + 0.2, FRAME);
    K.mesh('oct', 0, 1.15, 0, 0.6, 0.9, 0.6, { c: TEAL, kind: 'b' });
    K.cyl(0, 0, 0, 1.2, 0.08, MAG, { kind: 'b', seg: 16 });
    K.pickup('mega', 0, 2.5, 0);
    K.pad(0, 0, 10, 0, 2.5, 1.3, 1.8, TEAL);
    K.pad(0, 0, -10, 0, 2.5, -1.3, 1.8, TEAL);
    K.pad(10, 0, 0, 20.5, 3, 0, 1.8, MAG);
    K.pad(-10, 0, 0, -20.5, 3, 0, 1.8, MAG);
    K.pickup('health', 18, 3, 18); K.pickup('health', -18, 3, -18);
    K.pickup('health', 18, 0, -3); K.pickup('health', -18, 0, 3);
  });
}
