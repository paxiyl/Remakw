// Replay data: records what happened, never pictures. 120 times a second of match time a
// small block of numbers goes into memory that was set aside before: camera, player,
// opponents, targets, and the things that happened since the block before (shots, sparks,
// sounds, messages). No objects are made while playing, so there is nothing to clean up
// and the frame rate does not notice. A replay draws the match again from these numbers,
// at any frame rate.
//
// One sample: [words, CORE numbers, nEnt, nEnt * ENT, nTgt, nTgt * TGT, evWords, events...]
// One event:  [type, argument count, ...arguments]. Text is an index into `strings`.

export const HZ = 120, CORE = 38, ENT = 21, TGT = 7;
export const C = {
  X: 0, Y: 1, Z: 2, PITCH: 3, YAW: 4, ROLL: 5, FOV: 6, PX: 7, PY: 8, PZ: 9, VX: 10, VY: 11, VZ: 12, HP: 13, RAILCD: 14, FLAGS: 15,
  KILLS: 16, DEATHS: 17, BS: 18, BH: 19, RS: 20, RH: 21, HITMARK: 22, DEATHT: 23, HURT: 24, DMGDIR: 25, SRCX: 26, SRCZ: 27,
  MATCHT: 28, PICK: 29, RTIME: 30, RSCORE: 31, RCOUNT: 32, BX: 33, BY: 34, BZ: 35, SIM: 36, RPHASE: 37,
};
export const F = { RAIL: 1, GROUND: 2, BEAM: 4, DEAD: 8, RUN: 16 };
export const E = { ID: 0, X: 1, Y: 2, Z: 3, VX: 4, VY: 5, VZ: 6, YAW: 7, AIMYAW: 8, AIMPITCH: 9, HP: 10, CHARGE: 11, CHARGEMAX: 12, FLAGS: 13, FLINCH: 14, RECOIL: 15, DASH: 16, DEAD: 17, SPAWN: 18, TAUNT: 19, SIDE: 20 };
export const EF = { ALIVE: 1, GROUND: 2, BEAM: 4, RAIL: 8, SHOWN: 16, HEADFLINCH: 32, DEATHHEAD: 64, DEATHRIGHT: 128, TYPE: 256 };
export const EV = { TRAIL: 1, SPARKS: 2, DMG: 3, FEED: 4, BLIP: 5, NOISE: 6, STEP: 7, SHOT: 8, HIT: 9, DASH: 10, JUMP: 11, DEATH: 12, MSG: 13, NAME: 14 };
export const WAVES = ['sine', 'square', 'sawtooth', 'triangle'];
export const MAX_STATE = 2048, MAX_ENT = 24, MAX_TGT = 64;
const CHUNK = 1 << 16, PER = 1200, MAX_EV = 6000;

// how each number is filled in between two samples: 0 = keep the older one, 1 = blend, 2 = blend as an angle
const mode = (n, one, ang = []) => { const m = new Uint8Array(n); for (const i of one) m[i] = 1; for (const i of ang) m[i] = 2; return m; };
const CM = mode(CORE, [C.X, C.Y, C.Z, C.FOV, C.PX, C.PY, C.PZ, C.VX, C.VY, C.VZ, C.HURT, C.BX, C.BY, C.BZ, C.SIM, C.MATCHT], [C.PITCH, C.YAW, C.ROLL]);
const EM = mode(ENT, [E.X, E.Y, E.Z, E.VX, E.VY, E.VZ, E.AIMPITCH, E.CHARGE], [E.YAW, E.AIMYAW]);
const TM = mode(TGT, [1, 2, 3, 4]);
const PI2 = Math.PI * 2;
function blend(A, a, B, b, k, O, o, M, n) {
  for (let i = 0; i < n; i++) {
    const x = A[a + i], m = M[i];
    if (m === 0) O[o + i] = x;
    else { let d = B[b + i] - x; if (m === 2) d -= Math.round(d / PI2) * PI2; O[o + i] = x + d * k; }
  }
}
const far = (A, a, B, b, max) => { const x = A[a] - B[b], y = A[a + 1] - B[b + 1], z = A[a + 2] - B[b + 2]; return x * x + y * y + z * z > max * max; };
// state between A (k = 0) and B (k = 1). Who is there comes from A; something that jumped (respawn) is not smeared across the map
export function mix(A, a, B, b, k, O, jump) {
  if (far(A, a + C.PX, B, b + C.PX, jump)) O.set(A.subarray(a, a + CORE)); else blend(A, a, B, b, k, O, 0, CM, CORE);
  let ia = a + CORE, ib = b + CORE, o = CORE;
  for (let part = 0; part < 2; part++) {
    const size = part ? TGT : ENT, M = part ? TM : EM, na = A[ia++], nb = B[ib++], b0 = ib; O[o++] = na;
    for (let j = 0; j < na; j++, ia += size, o += size) {
      let f = b0 + j * size; // the same one is almost always in the same place
      if (j >= nb || B[f] !== A[ia]) { f = -1; for (let q = 0; q < nb; q++) if (B[b0 + q * size] === A[ia]) { f = b0 + q * size; break; } }
      if (f < 0 || far(A, ia + 1, B, f + 1, jump) || !part && ((A[ia + E.FLAGS] ^ B[f + E.FLAGS]) & EF.ALIVE)) for (let i = 0; i < size; i++) O[o + i] = A[ia + i];
      else blend(A, ia, B, f, k, O, o, M, size);
    }
    ib = b0 + nb * size;
  }
  return o;
}

const newChunk = () => ({ d: new Float32Array(CHUNK), off: new Uint32Array(PER), n: 0, count: 0, first: 0 });

// ------------------------------------------------------------------ a finished or running recording
export class Recording {
  constructor(meta) { this.meta = meta; this.chunks = []; this.strings = []; this.marks = []; this.first = 0; this.end = 0; this.ci = 0; }
  get secs() { return Math.max(0, (this.end - 1 - this.first) / HZ); }
  get bytes() { return this.chunks.reduce((s, c) => s + c.d.byteLength, 0); }
  // sample number i (first <= i < end) -> chunk; its data starts at c.d[c.off[i - c.first] + 1]
  chunk(i) {
    let k = Math.min(this.ci, this.chunks.length - 1);
    while (k > 0 && i < this.chunks[k].first) k--;
    while (k < this.chunks.length - 1 && i >= this.chunks[k].first + this.chunks[k].count) k++;
    this.ci = k; return this.chunks[k];
  }
}

export class Recorder {
  constructor() {
    this.rec = null; this.on = false; this.prev = new Float32Array(MAX_STATE); this.cur = new Float32Array(MAX_STATE); this.out = new Float32Array(MAX_STATE);
    this.ev = new Float32Array(MAX_EV + 16); this.evN = 0; this.t = 0; this.next = 0; this.has = false; this.spare = null; this.maxSecs = 300; this.str = new Map();
  }
  begin(meta, maxSecs) {
    this.rec = new Recording(meta); this.maxSecs = maxSecs; this.t = 0; this.next = 0; this.has = false; this.evN = 0; this.str.clear();
    this.rec.chunks.push(this.spare || newChunk()); this.spare = newChunk(); // ready before it is needed
  }
  text(s) { let i = this.str.get(s); if (i === undefined) { if (this.str.size > 4000) return 0; i = this.rec.strings.push(s) - 1; this.str.set(s, i); } return i; }
  // things that happened since the last sample. Fixed argument counts: no arrays are made
  event(type, n, a, b, c, d, e, f, g, h) {
    if (this.evN > MAX_EV) return;
    const v = this.ev; let i = this.evN; v[i++] = type; v[i++] = n;
    if (n > 0) v[i] = a; if (n > 1) v[i + 1] = b; if (n > 2) v[i + 2] = c; if (n > 3) v[i + 3] = d; if (n > 4) v[i + 4] = e; if (n > 5) v[i + 5] = f; if (n > 6) v[i + 6] = g; if (n > 7) v[i + 7] = h;
    this.evN = i + n;
  }
  mark(kind) { this.rec.marks.push({ i: this.next, k: kind }); }
  // `cur` holds the state at the end of a frame of dt seconds: write every 1/120 s that lies inside it
  frame(len, dt) {
    const t1 = this.t + dt;
    if (!this.has) { this.has = true; this.write(this.cur, len); this.next++; }
    while (this.next / HZ <= t1) {
      const k = dt > 0 ? (this.next / HZ - this.t) / dt : 1;
      this.write(this.out, mix(this.prev, 0, this.cur, 0, k, this.out, 3 + dt * 60)); this.next++;
    }
    this.t = t1; const x = this.prev; this.prev = this.cur; this.cur = x;
  }
  write(src, len) {
    const R = this.rec, need = len + 2 + this.evN; let c = R.chunks[R.chunks.length - 1];
    if (c.count === PER || c.n + need > CHUNK) {
      let q = this.spare; this.spare = null;
      // only the last minutes are kept: the oldest block is used again
      if (R.chunks.length > 1 && this.next - R.chunks[1].first > this.maxSecs * HZ) { this.spare = R.chunks.shift(); R.first = R.chunks[0].first; }
      if (!q) q = newChunk(); else { q.n = 0; q.count = 0; }
      q.first = this.next; R.chunks.push(q); c = q;
    }
    const d = c.d; let n = c.n; c.off[c.count++] = n; d[n++] = need - 1;
    for (let i = 0; i < len; i++) d[n + i] = src[i]; n += len;
    d[n++] = this.evN; const e = this.ev; for (let i = 0; i < this.evN; i++) d[n + i] = e[i]; n += this.evN;
    c.n = n; this.evN = 0; R.end = this.next + 1;
  }
  // a quiet moment (menu): have the next block ready
  prepare() { if (!this.spare) this.spare = newChunk(); }
  stop() { const r = this.rec; this.rec = null; return r; }
}

// ------------------------------------------------------------------ reading: position -> state, and the events on the way
export class Reader {
  constructor(rec) { this.rec = rec; this.state = new Float32Array(MAX_STATE); this.i = rec.first - 1; }
  // t in seconds from the start of the recording. fn(type, d, o) gets every event passed since the last call
  to(t, fn) {
    const R = this.rec, p = Math.max(0, Math.min(R.end - 1 - R.first, t * HZ)), i = R.first + Math.floor(p), k = p - Math.floor(p);
    if (fn) for (let j = Math.max(R.first, this.i + 1); j <= i; j++) this.events(j, fn);
    this.i = i;
    const c = R.chunk(i), a = c.off[i - c.first] + 1;
    if (k < 1e-4 || i + 1 >= R.end) { this.state.set(c.d.subarray(a, a + this.stateLen(c.d, a))); return this.state; }
    const c2 = R.chunk(i + 1); mix(c.d, a, c2.d, c2.off[i + 1 - c2.first] + 1, k, this.state, 1.6);
    return this.state;
  }
  stateLen(d, a) { const e = d[a + CORE], t = d[a + CORE + 1 + e * ENT]; return CORE + 2 + e * ENT + t * TGT; }
  events(i, fn) {
    const c = this.rec.chunk(i), d = c.d; let o = c.off[i - c.first] + 1; o += this.stateLen(d, o);
    const end = o + 1 + d[o]; o++;
    while (o < end) { fn(d[o], d, o + 2, i); o += 2 + d[o + 1]; }
  }
  seek(t) { this.i = this.rec.first + Math.floor(Math.max(0, t) * HZ) - 1; }
}

// ------------------------------------------------------------------ file format: "AYRP", version, header length, header (JSON), samples; gzip around it
export async function pack(rec) {
  const head = new TextEncoder().encode(JSON.stringify({ meta: rec.meta, strings: rec.strings, marks: rec.marks.map((m) => ({ i: m.i - rec.first, k: m.k })).filter((m) => m.i >= 0), samples: rec.end - rec.first }));
  const pad = (4 - head.length % 4) % 4, pre = new Uint8Array(12 + head.length + pad), dv = new DataView(pre.buffer);
  pre.set([65, 89, 82, 80]); dv.setUint32(4, 1, true); dv.setUint32(8, head.length, true); pre.set(head, 12);
  const parts = [pre, ...rec.chunks.map((c) => new Uint8Array(c.d.buffer, 0, c.n * 4))];
  if (typeof CompressionStream === 'undefined') return new Blob(parts);
  // in small pieces, so the menu stays responsive
  const cs = new CompressionStream('gzip'), out = new Response(cs.readable).blob(), w = cs.writable.getWriter();
  for (const p of parts) for (let i = 0; i < p.length; i += 65536) await w.write(p.slice(i, i + 65536));
  await w.close(); return out;
}
export async function unpack(blob) {
  let buf = await blob.arrayBuffer(); const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const u = new Uint8Array(buf), dv = new DataView(buf);
  if (String.fromCharCode(...u.slice(0, 4)) !== 'AYRP' || dv.getUint32(4, true) !== 1) throw new Error('not a replay file');
  const hl = dv.getUint32(8, true), head = JSON.parse(new TextDecoder().decode(u.subarray(12, 12 + hl))), at = 12 + hl + (4 - hl % 4) % 4;
  const d = new Float32Array(buf, at), off = new Uint32Array(head.samples); let n = 0;
  for (let i = 0; i < head.samples; i++) { off[i] = n; const w = d[n]; if (!(w > CORE && n + 1 + w <= d.length)) throw new Error('damaged replay file'); n += 1 + w; }
  const rec = new Recording(head.meta); rec.strings = head.strings; rec.marks = head.marks; rec.end = head.samples;
  rec.chunks.push({ d, off, n, count: head.samples, first: 0 });
  return rec;
}
