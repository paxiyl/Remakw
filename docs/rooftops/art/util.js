// Art kit utilities: deterministic RNG, color helpers and the geometry batcher.
// The batcher writes plain BufferGeometry (no BufferGeometryUtils): every quad /
// box / mesh pushed into it is baked into world space with vertex colors, a
// world-scaled tiling UV, an atlas cell rect (aT) and a shading mode (aM), so a
// whole city shares a handful of materials. Parts are bucketed into spatial
// cells so three.js can still frustum-cull and sort front-to-back.
import * as THREE from '../../three.module.js';

export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const _c = new THREE.Color();
export function rgb(hex) { _c.set(hex); return [_c.r, _c.g, _c.b]; }
export function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function mulc(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }

const NOCELL = [0, 0, 0, 0];

// faces bit mask for box()
export const F = { PX: 1, NX: 2, PY: 4, NY: 8, PZ: 16, NZ: 32, SIDES: 1 | 2 | 16 | 32, ALL: 63, NOBOT: 63 & ~8 };

export class Batch {
  // kind: 'world' (pos, normal, color, uv, aT, aM) or 'basic' (pos, color, uv) or 'glass' (pos, normal, color)
  constructor(kind = 'world', bucket = 48) {
    this.kind = kind; this.bucket = bucket; this.buckets = new Map();
    this.tris = 0;
  }
  _b(x, z) {
    const k = this.bucket > 0 ? Math.floor(x / this.bucket) + ',' + Math.floor(z / this.bucket) : 'all';
    let b = this.buckets.get(k);
    if (!b) this.buckets.set(k, (b = { P: [], N: [], C: [], U: [], T: [], M: [], I: [], n: 0 }));
    return b;
  }
  // a,b,c,d corners CCW seen from the front (a = bottom-left, b = bottom-right, c = top-right, d = top-left)
  // uv: [u0, v0, u1, v1]; col [r,g,b]; cell [u0,v0,du,dv]; mode [m, seed]
  quad(a, b, c, d, n, uv, col, cell = NOCELL, mode = 0, seed = 0, bk) {
    const B = bk || this._b((a[0] + c[0]) * 0.5, (a[2] + c[2]) * 0.5);
    const o = B.n;
    B.P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    for (let i = 0; i < 4; i++) { B.N.push(n[0], n[1], n[2]); B.C.push(col[0], col[1], col[2]); B.T.push(cell[0], cell[1], cell[2], cell[3]); B.M.push(mode, seed); }
    B.U.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    B.I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    B.n += 4; this.tris += 2;
  }
  // axis-aligned box with world-scaled tiling uvs.
  // o: { col, cell, top (cell for +y), bot, mode, seed, tw, th (meters per tile on sides),
  //      ttw, tth (top tile size), faces (mask), ay (v anchor: v = (y - ay) / th), fit (snap tiles to whole count),
  //      colTop (color for top face), modeTop }
  box(x0, y0, z0, x1, y1, z1, o = {}) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    const col = o.col || [1, 1, 1], cell = o.cell || NOCELL, top = o.top || cell, bot = o.bot || cell;
    const mode = o.mode || 0, seed = o.seed || 0, faces = o.faces === undefined ? F.ALL : o.faces;
    const th = o.th || 2, tw = o.tw || th, ay = o.ay === undefined ? 0 : o.ay;
    const ttw = o.ttw || tw, tth = o.tth || ttw;
    const colTop = o.colTop || col, modeTop = o.modeTop === undefined ? (mode === 1 ? 0 : mode) : o.modeTop;
    const B = this._b((x0 + x1) * 0.5, (z0 + z1) * 0.5);
    const v0 = (y0 - ay) / th, v1 = (y1 - ay) / th;
    const side = (len, off) => {
      if (o.fit) { const n = Math.max(1, Math.round(len / tw)); return [off, off + n]; }
      return [off / tw, (off + len) / tw];
    };
    const sd = o.seeds || [seed, seed + 0.13, seed + 0.29, seed + 0.41];
    // +z face (south): left->right = -x -> +x
    if (faces & F.PZ) { const [u0, u1] = side(x1 - x0, o.fit ? 0 : x0); this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [u0, v0, u1, v1], col, cell, mode, sd[0], B); }
    // -z face (north): left->right = +x -> -x
    if (faces & F.NZ) { const [u0, u1] = side(x1 - x0, o.fit ? 0 : -x1); this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [u0, v0, u1, v1], col, cell, mode, sd[1], B); }
    // +x face (east): left->right = +z -> -z
    if (faces & F.PX) { const [u0, u1] = side(z1 - z0, o.fit ? 0 : -z1); this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [u0, v0, u1, v1], col, cell, mode, sd[2], B); }
    // -x face (west): left->right = -z -> +z
    if (faces & F.NX) { const [u0, u1] = side(z1 - z0, o.fit ? 0 : z0); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [u0, v0, u1, v1], col, cell, mode, sd[3], B); }
    if (faces & F.PY) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 / ttw, -z1 / tth, x1 / ttw, -z0 / tth], colTop, top, modeTop, seed, B);
    if (faces & F.NY) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [x0 / ttw, z0 / tth, x1 / ttw, z1 / tth], col, bot, 0, seed, B);
  }
  // horizontal quad (top facing) at height y
  flat(x0, z0, x1, z1, y, col, cell, tw = 2, th = tw, mode = 0, seed = 0) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 / tw, -z1 / th, x1 / tw, -z0 / th], col, cell, mode, seed);
  }
  // any indexed/non-indexed BufferGeometry transformed by m (Matrix4). uvScale scales the geometry uv.
  mesh(geo, m, col, cell = NOCELL, mode = 0, seed = 0, uvs = [1, 1]) {
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv;
    const e = m.elements;
    const B = this._b(e[12], e[14]);
    const o = B.n;
    _nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(m);
      B.P.push(_v.x, _v.y, _v.z);
      if (n) { _v.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); B.N.push(_v.x, _v.y, _v.z); } else B.N.push(0, 1, 0);
      if (u) B.U.push(u.getX(i) * uvs[0], u.getY(i) * uvs[1]); else B.U.push(0, 0);
      B.C.push(col[0], col[1], col[2]); B.T.push(cell[0], cell[1], cell[2], cell[3]); B.M.push(mode, seed);
    }
    if (geo.index) { for (let i = 0; i < geo.index.count; i++) B.I.push(geo.index.getX(i) + o); this.tris += geo.index.count / 3; }
    else { for (let i = 0; i < p.count; i++) B.I.push(o + i); this.tris += p.count / 3; }
    B.n += p.count;
  }
  // build meshes; returns array of THREE.Mesh
  build(material, opts = {}) {
    const out = [];
    for (const B of this.buckets.values()) {
      if (!B.n) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.P, 3));
      if (this.kind !== 'basic') g.setAttribute('normal', new THREE.Float32BufferAttribute(B.N, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(B.C, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.U, 2));
      if (this.kind === 'world') {
        g.setAttribute('aT', new THREE.Float32BufferAttribute(B.T, 4));
        g.setAttribute('aM', new THREE.Float32BufferAttribute(B.M, 2));
      }
      g.setIndex(B.n > 65535 ? new THREE.Uint32BufferAttribute(B.I, 1) : new THREE.Uint16BufferAttribute(B.I, 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      const m = new THREE.Mesh(g, material);
      if (opts.renderOrder) m.renderOrder = opts.renderOrder;
      m.matrixAutoUpdate = false; m.updateMatrix();
      out.push(m);
    }
    this.buckets.clear();
    return out;
  }
}
const _v = new THREE.Vector3(), _nm = new THREE.Matrix3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function mtx(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  return _m.compose(_p, _q, _s);
}
// matrix that maps a unit-length +y oriented geometry (centered) from point a to point b with radius r
const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
export function mtxSeg(a, b, r) {
  _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _d.length() || 1e-4;
  _d.multiplyScalar(1 / len);
  _q.setFromUnitVectors(_up, _d);
  _p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); _s.set(r, len, r);
  return _m.compose(_p, _q, _s);
}

// shared unit geometries (created once, never disposed)
let GEO = null;
export function geos() {
  if (GEO) return GEO;
  GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl6: new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
    cyl8: new THREE.CylinderGeometry(1, 1, 1, 8, 1, false),
    cyl8o: new THREE.CylinderGeometry(1, 1, 1, 8, 1, true),
    cyl12: new THREE.CylinderGeometry(1, 1, 1, 12, 1, false),
    cyl16: new THREE.CylinderGeometry(1, 1, 1, 16, 1, false),
    cyl20: new THREE.CylinderGeometry(1, 1, 1, 20, 1, false),
    cone8: new THREE.ConeGeometry(1, 1, 8, 1, true),
    cone12: new THREE.ConeGeometry(1, 1, 12, 1, false),
    ico: new THREE.IcosahedronGeometry(1, 0),
    ico1: new THREE.IcosahedronGeometry(1, 1),
    sph: new THREE.SphereGeometry(1, 10, 6),
    hemi: new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2),
    dish: new THREE.SphereGeometry(1, 12, 3, 0, Math.PI * 2, 0, Math.PI * 0.32),
    torus: new THREE.TorusGeometry(1, 0.06, 4, 20),
    ring: new THREE.RingGeometry(0.82, 1, 32, 1),
  };
  // ring faces +y
  GEO.ring.rotateX(-Math.PI / 2);
  return GEO;
}
