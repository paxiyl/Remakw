// Automatic navigation for maps without a hand-made graph (all the arenas).
// A flood fill from the spawn points walks a grid the way a body would move:
// stairs and small steps are 'walk' links, waist-high ledges are 'hop' links and
// falls are one-way 'drop' links. Every link is swept with the real body size, so
// a path that exists can be followed without bumping into walls.

const CELL = 1.1, SUB = 0.28, HOP = 1.25, MAX_DROP = 7, MAX_NODES = 9000, HASH = 4;
export const WALK = 0, HOPUP = 1, DROP = 2;

export function buildGrid(boxes, spawns, pads, C) {
  const { PR, PH, STEP } = C;
  // spatial hash of the colliders
  const hash = new Map();
  const hk = (i, j) => i * 4096 + j;
  for (const b of boxes) {
    const i0 = Math.floor((Math.max(b.a[0], -200) - PR) / HASH), i1 = Math.floor((Math.min(b.b[0], 200) + PR) / HASH);
    const j0 = Math.floor((Math.max(b.a[2], -200) - PR) / HASH), j1 = Math.floor((Math.min(b.b[2], 200) + PR) / HASH);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = hk(i, j); let l = hash.get(k); if (!l) hash.set(k, l = []); l.push(b);
    }
  }
  const EMPTY = [];
  const near = (x, z) => hash.get(hk(Math.floor(x / HASH), Math.floor(z / HASH))) || EMPTY;
  const blocked = (x, y, z) => {
    for (const b of near(x, z)) if (x + PR > b.a[0] && x - PR < b.b[0] && y + PH > b.a[1] && y < b.b[1] && z + PR > b.a[2] && z - PR < b.b[2]) return true;
    return false;
  };
  const ground = (x, y, z, up) => {
    let g = -100;
    for (const b of near(x, z)) if (x + PR > b.a[0] && x - PR < b.b[0] && z + PR > b.a[2] && z - PR < b.b[2] && b.b[1] <= y + up + 1e-4 && b.b[1] > g) g = b.b[1];
    return g;
  };
  // sweep a body from (x,y,z) to (tx,tz). Returns { y, type } or null when blocked.
  const out = { y: 0, type: WALK };
  function sweep(x, y, z, tx, tz, walkOnly) {
    const dx = tx - x, dz = tz - z, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / SUB));
    let type = WALK, cy = y;
    for (let i = 1; i <= n; i++) {
      const px = x + dx * i / n, pz = z + dz * i / n;
      const g = ground(px, cy, pz, STEP);
      if (g > -50 && Math.abs(g - cy) <= STEP + 1e-3 && !blocked(px, g + 0.002, pz)) { cy = g; continue; }
      if (g < cy - STEP) {
        // a ledge: fine to fall when there is floor below
        if (walkOnly || type !== WALK || g < cy - MAX_DROP || g < -50 || blocked(px, cy + 0.002, pz)) return null;
        type = DROP; cy = g; continue;
      }
      if (walkOnly || type === DROP) return null;
      const h = ground(px, cy, pz, HOP);
      if (h > cy + STEP && h <= cy + HOP && !blocked(px, h + 0.002, pz)) { type = HOPUP; cy = h; continue; }
      return null;
    }
    out.y = cy; out.type = type;
    return out;
  }

  const X = [], Y = [], Z = [], adj = [], cells = new Map();
  const ck = (i, j) => (i + 512) * 1024 + (j + 512);
  function node(i, j, y) {
    const k = ck(i, j); let l = cells.get(k);
    if (!l) cells.set(k, l = []);
    for (const n of l) if (Math.abs(Y[n] - y) < 0.3) return n;
    const n = X.length; X.push(i * CELL); Y.push(y); Z.push(j * CELL); adj.push([]); l.push(n); queue.push(n);
    return n;
  }
  const queue = [];
  for (const s of spawns) {
    const i = Math.round(s[0] / CELL), j = Math.round(s[2] / CELL);
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const g = ground((i + a) * CELL, s[1], (j + b) * CELL, STEP);
      if (g > -50 && Math.abs(g - s[1]) < 1.2 && !blocked((i + a) * CELL, g + 0.002, (j + b) * CELL)) { node(i + a, j + b, g); break; }
    }
  }
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let q = 0; q < queue.length && X.length < MAX_NODES; q++) {
    const u = queue[q], i = Math.round(X[u] / CELL), j = Math.round(Z[u] / CELL);
    for (const [a, b] of DIRS) {
      const r = sweep(X[u], Y[u], Z[u], (i + a) * CELL, (j + b) * CELL, a !== 0 && b !== 0);
      if (!r) continue;
      const type = r.type, v = node(i + a, j + b, r.y);
      let cost = CELL * (a && b ? 1.4142 : 1);
      if (type === HOPUP) cost += 2.2; else if (type === DROP) cost += 1.2;
      for (const p of pads) if (Math.abs(X[v] - p.x) < p.w / 2 + 0.6 && Math.abs(Z[v] - p.z) < p.d / 2 + 0.6 && Math.abs(Y[v] - p.y) < 1) cost += 14; // pads throw you around
      adj[u].push({ to: v, type, cost });
    }
  }

  function nearest(p) {
    const i = Math.round(p.x / CELL), j = Math.round(p.z / CELL);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 4 && (best < 0 || r < 2); r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
      const l = cells.get(ck(i + a, j + b)); if (!l) continue;
      for (const n of l) {
        const dy = p.y - Y[n], d = (p.x - X[n]) ** 2 + (p.z - Z[n]) ** 2 + (dy > -0.4 ? dy * 0.8 : dy * 6) ** 2;
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best;
  }
  // A* with a binary heap; scratch arrays are reused between searches
  const N = X.length, gs = new Float32Array(N), prev = new Int32Array(N), stamp = new Uint32Array(N), closed = new Uint32Array(N);
  let gen = 0;
  const heapN = [], heapF = [];
  const push = (n, f) => {
    let i = heapN.length; heapN.push(n); heapF.push(f);
    while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapN[i] = heapN[p]; heapF[i] = heapF[p]; i = p; }
    heapN[i] = n; heapF[i] = f;
  };
  const pop = () => {
    const top = heapN[0], n = heapN.pop(), f = heapF.pop(), L = heapN.length;
    if (L) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= L) break; if (c + 1 < L && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heapN[i] = heapN[c]; heapF[i] = heapF[c]; i = c; }
      heapN[i] = n; heapF[i] = f;
    }
    return top;
  };
  function path(a, b) {
    if (a < 0 || b < 0) return null;
    gen++; heapN.length = heapF.length = 0;
    const h = (n) => Math.hypot(X[n] - X[b], Z[n] - Z[b]);
    gs[a] = 0; prev[a] = -1; stamp[a] = gen; push(a, h(a));
    while (heapN.length) {
      const u = pop();
      if (closed[u] === gen) continue;
      closed[u] = gen;
      if (u === b) break;
      for (const e of adj[u]) {
        const g = gs[u] + e.cost;
        if (stamp[e.to] !== gen || g < gs[e.to]) { stamp[e.to] = gen; gs[e.to] = g; prev[e.to] = u; push(e.to, g + h(e.to)); }
      }
    }
    if (closed[b] !== gen) return null;
    const out = []; for (let v = b; v >= 0; v = prev[v]) out.push(v);
    out.reverse(); out.cost = gs[b];
    return out;
  }
  const linkType = (a, b) => { for (const e of adj[a]) if (e.to === b) return e.type; return WALK; };
  // straight walk (no jumps, no falls) from a position to a node?
  const canWalk = (p, n) => { const r = sweep(p.x, p.y, p.z, X[n], Z[n], true); return !!r && Math.abs(r.y - Y[n]) < 0.6; };
  const canWalkTo = (p, x, z) => !!sweep(p.x, p.y, p.z, x, z, true);
  return { X, Y, Z, adj, size: N, nearest, path, linkType, canWalk, canWalkTo, blocked, ground };
}
