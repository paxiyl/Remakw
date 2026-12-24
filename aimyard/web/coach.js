// AI aim coach, analysis half. No page, no three.js: numbers in, findings out, so it can be
// tested in Node against simulated players with known faults (tools/coachtest.mjs).
//
//  AimRecorder   keeps the last seconds of aim movement; turns every shot into a "flick"
//                record (reaction, main movement, corrections, settling, landing error) and
//                every stretch of beam fire into a "tracking" record (delay, speed match, ...)
//  HitModel      a small neural network (3 of them, to know how sure it is) trained on the
//                player's own shots: which circumstances make this player hit or miss
//  analyze()     statistics + model -> skills, findings with evidence, chart data
//
// Everything runs on the device. Nothing is sent anywhere.

const RAD = 180 / Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mean = (a) => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; };
const sd = (a) => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) ** 2; return a.length > 1 ? Math.sqrt(s / (a.length - 1)) : 0; };
export const quant = (a, q) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) * q, k = Math.floor(i); return s[k] + ((s[k + 1] === undefined ? s[k] : s[k + 1]) - s[k]) * (i - k); };
const med = (a) => quant(a, 0.5);
const share = (a, f) => (a.length ? a.filter(f).length / a.length : 0);

// ---- record layouts (stored as plain arrays to stay small)
export const SHOT = ['time', 'src', 'weapon', 'hit', 'D', 'dir', 'size', 'ratio', 'perp', 'react', 'move', 'settle', 'corr', 'vShot', 'ex', 'ey', 'tspd', 'lead', 'pspd', 'air', 'sess', 'dist', 'sens', 'peak',
  // 3.7, measured between the end of the flick and the shot. inp: 1 = gyro and thumb were recorded. wob: how far the
  // crosshair went back and forth (degrees), wobG / wobT: the same for the bare gyro and thumb, opp: share of the movement in which gyro and thumb cancel each other, knock: jump of the aim after the last tap
  'inp', 'wob', 'wobG', 'wobT', 'opp', 'knock'];
export const TRACK = ['time', 'src', 'on', 'lag', 'match', 'gain', 'behind', 'err', 'shake', 'tspd', 'turn', 'ex', 'ey', 'dist', 'pspd', 'air', 'sess', 'sens', 'shG', 'shT'];
const DEC = { D: 10, size: 100, ratio: 100, perp: 100, vShot: 10, ex: 100, ey: 100, tspd: 10, lead: 100, pspd: 10, sess: 10, dist: 10, sens: 1000, on: 1000, match: 100, gain: 100, behind: 100, err: 100, shake: 100, wob: 100, wobG: 100, wobT: 100, opp: 100, knock: 100, shG: 100, shT: 100 };
export const pack = (o, L) => L.map((k) => Math.round((+o[k] || 0) * (DEC[k] || 1)));
export const unpack = (a, L) => { const o = {}; L.forEach((k, i) => { o[k] = (a[i] || 0) / (DEC[k] || 1); }); return o; };

// ------------------------------------------------------------------ recorder
const RING = 1024, STEP = 4; // ms
export class AimRecorder {
  constructor() { this.t = new Float64Array(RING); this.y = new Float64Array(RING); this.p = new Float64Array(RING); this.h = [0, 1, 2, 3].map(() => new Float64Array(RING)); this.n = 0; this.lastShot = -1e9; this.tr = []; }
  reset() { this.n = 0; this.lastShot = -1e9; this.tr = []; }
  // every frame: time in ms, aim in radians (yaw + = left, pitch + = up)
  // inp: { gx, gy, tx, ty } sums of gyro and thumb movement in degrees
  sample(t, yaw, pitch, inp) {
    if (this.n && t - this.t[(this.n - 1) % RING] < 3.5) return;
    if (this.n && t - this.t[(this.n - 1) % RING] > 120) this.n = 0; // paused or a long stall: start over
    const i = this.n % RING; this.t[i] = t; this.y[i] = yaw; this.p[i] = pitch; if (inp) { this.h[0][i] = -inp.gx; this.h[1][i] = inp.gy; this.h[2][i] = -inp.tx; this.h[3][i] = inp.ty; } this.has = !!inp; this.n++;
  }
  // evenly spaced copy of [t0, t1]: x = right, y = up, in degrees, relative to the end point
  path(t0, t1, yaw1, pitch1) {
    const first = Math.max(0, this.n - RING), cp = Math.cos(pitch1);
    let k = this.n - 1; while (k > first && this.t[k % RING] > t0) k--;
    if (this.n < 3 || this.t[k % RING] > t0 + 60) t0 = this.t[k % RING];
    const N = Math.floor((t1 - t0) / STEP) + 1; if (N < 6) return null;
    const X = new Float64Array(N), Y = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const t = t1 - (N - 1 - i) * STEP; while (k < this.n - 1 && this.t[(k + 1) % RING] < t) k++;
      const a = k % RING, b = Math.min(k + 1, this.n - 1) % RING, w = b === a ? 0 : clamp((t - this.t[a]) / (this.t[b] - this.t[a] || 1), 0, 1);
      X[i] = -wrap(this.y[a] + (this.y[b] - this.y[a]) * w - yaw1) * cp * RAD; Y[i] = (this.p[a] + (this.p[b] - this.p[a]) * w - pitch1) * RAD;
    }
    return { X: soft(X), Y: soft(Y), N };
  }
  // aim (x right, y up), gyro and thumb between two times, evenly spaced, in degrees
  hands(t0, t1) {
    const first = Math.max(0, this.n - RING), N = Math.floor((t1 - t0) / STEP) + 1; let k = first; if (N < 8 || this.n - first < 3 || this.t[first % RING] > t0) return null;
    const c = Math.cos(this.p[(this.n - 1) % RING]), src = [(i) => -this.y[i] * RAD, (i) => this.p[i] * RAD, ...this.h.map((a) => (i) => a[i])], out = src.map(() => new Float64Array(N));
    for (let i = 0; i < N; i++) { const t = t0 + i * STEP; while (k < this.n - 1 && this.t[(k + 1) % RING] < t) k++; const a = k % RING, b = Math.min(k + 1, this.n - 1) % RING, w = b === a ? 0 : clamp((t - this.t[a]) / (this.t[b] - this.t[a] || 1), 0, 1); src.forEach((f, j) => { out[j][i] = (f(a) + (f(b) - f(a)) * w) * (j % 2 ? 1 : c); }); }
    const q = out.map(soft); return { aim: [q[0], q[1]], gyro: [q[2], q[3]], thumb: [q[4], q[5]] };
  }
  // how the hands behaved after the flick, and what the tap before this shot did
  landing(o, t, prev) {
    if (!this.has) return; o.inp = 1;
    const T = o.D > 0 ? Math.min(500, o.settle || 0) : Math.min(400, t - prev - 120); // no flick (a second try at the same target): the time before the shot
    if (T >= 60) {
      const H = this.hands(t - T, t); if (H) {
        o.wob = Math.max(0.01, wander(H.aim)); o.wobG = wander(H.gyro); o.wobT = wander(H.thumb);
      }
      const F = o.D > 0 && this.hands(t - T - (o.move || 0), t - T * 0.5); if (F) { const a = len(F.gyro), b = len(F.thumb), s = len([F.gyro[0].map((v, i) => v + F.thumb[0][i]), F.gyro[1].map((v, i) => v + F.thumb[1][i])]); o.opp = a > 0.8 && b > 0.8 ? clamp((a + b - s) / (2 * Math.min(a, b)), 0, 1) : 0; }
    }
    if (t - prev > 240 && t - prev < 2600 && (o.react < 0 || o.react > 130)) { // the thumb's own movement does not count
      const A = this.hands(prev, prev + 120), B = this.hands(prev - 140, prev - 20), sz = (H) => { const x = H.aim[0].map((v, i) => v - H.thumb[0][i]), y = H.aim[1].map((v, i) => v - H.thumb[1][i]); return Math.hypot(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)); };
      if (A && B) { const a = sz(A), b = sz(B); if (a < 4) o.knock = Math.max(0.01, a - Math.min(b, a)); }
    }
  }
  // A click. tgt: { yaw, pitch, rx, ry (angular radii, rad), vx, vy (rad/s, right / up), born (ms) }
  shot(t, yaw, pitch, tgt, hit, info) {
    const prev = this.lastShot, from = Math.max(prev, t - (info && info.src >= 10 ? 900 : 2400)); this.lastShot = t; // fights: only the last movement counts
    const cp = Math.cos(tgt.pitch), tx = -wrap(tgt.yaw - yaw) * cp * RAD, ty = (tgt.pitch - pitch) * RAD; // target seen from the final aim
    const rx = tgt.rx * RAD, ry = tgt.ry * RAD, tv = Math.hypot(tgt.vx, tgt.vy) * RAD;
    const o = Object.assign({ hit: hit ? 1 : 0, size: Math.sqrt(rx * ry), ex: -tx / rx, ey: -ty / ry, tspd: tv, D: 0, dir: 0, ratio: 0, perp: 0, react: -1, move: 0, settle: 0, corr: 0, vShot: 0, lead: 0, peak: 0 }, info);
    if (tv > 2) o.lead = (o.ex * tgt.vx + o.ey * tgt.vy) / Math.hypot(tgt.vx, tgt.vy); // + ahead of the target, - behind it
    const P = this.path(from, t, yaw, pitch); if (!P) return o;
    this.landing(o, t, prev);
    const { X, Y, N } = P, V = new Float64Array(N);
    for (let i = 1; i < N; i++) V[i] = Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]) * 1000 / STEP; V[0] = V[1];
    // speed over the target at the moment of the shot
    const m = Math.min(5, N - 1), vx = (X[N - 1] - X[N - 1 - m]) * 1000 / STEP / m, vy = (Y[N - 1] - Y[N - 1 - m]) * 1000 / STEP / m;
    o.vShot = Math.hypot(vx - tgt.vx * RAD, vy - tgt.vy * RAD);
    let ip = 0; for (let i = 0; i < N; i++) if (V[i] > V[ip]) ip = i;
    if (V[ip] < 12) return o;
    // the main movement is the first big one: a hasty correction can be faster than the flick itself
    for (let i = 1; i < ip; i++) if (V[i] >= 0.45 * V[ip] && V[i] > V[i - 1] && V[i] >= V[i + 1] && Math.min(...V.subarray(i, ip + 1)) < 0.4 * V[i]) { ip = i; break; }
    const vp = V[ip]; o.peak = Math.round(vp);
    let a = ip; while (a > 0 && V[a] > Math.max(4, 0.08 * vp)) a--;
    let e = ip; // the main movement ends when it has slowed down, or turns into a clear second push
    while (e < N - 1 && V[e] > Math.max(6, 0.14 * vp)) { if (V[e] < 0.5 * vp && V[e + 1] > V[e] && Math.max(...V.subarray(e, Math.min(N, e + 14))) > V[e] + 0.18 * vp) break; e++; }
    const nx = tx - X[a], ny = ty - Y[a], D = Math.hypot(nx, ny); // what the flick had to cover
    if (D < 1.2) return o;
    const ux = nx / D, uy = ny / D, px = X[e] - X[a], py = Y[e] - Y[a];
    o.D = D; o.dir = Math.round((Math.atan2(uy, ux) * RAD + 360) % 360);
    o.ratio = clamp((px * ux + py * uy) / D, 0, 2.5); o.perp = clamp((px * uy - py * ux) / D, -1, 1); // + = clockwise of the line
    o.move = Math.round((e - a) * STEP); o.settle = Math.round((N - 1 - e) * STEP);
    const start = Math.max(prev, tgt.born === undefined ? -1e9 : tgt.born), onset = t - (N - 1 - a) * STEP;
    o.react = start > t - 2400 && onset >= start - 60 ? Math.round(clamp(onset - start, 0, 1500)) : -1;
    let up = false, floor = V[e]; const th = Math.max(7, 0.06 * vp);
    for (let i = e + 1; i < N; i++) { if (!up) { floor = Math.min(floor, V[i]); if (V[i] > floor + th) { up = true; o.corr++; } } else if (V[i] < floor + th * 0.5) { up = false; floor = V[i]; } }
    this.landing(o, t, prev); return o;
  }
  // beam on: aim and target position every frame. Returns a record every 1.6 s of fire
  track(t, yaw, pitch, tgt, on, info, inp) {
    const q = this.tr; if (q.length && (t - q[q.length - 1][0] > 120 || tgt.key !== q.key)) q.length = 0;
    q.key = tgt.key; if (q.length && t - q[q.length - 1][0] < 6) return null;
    q.push([t, yaw, pitch, tgt.yaw, tgt.pitch, tgt.rx, tgt.ry, on ? 1 : 0, ...(inp ? [-inp.gx, inp.gy, -inp.tx, inp.ty] : [0, 0, 0, 0])]);
    if (t - q[0][0] < 1600) return null;
    const r = trackRecord(q, info); q.length = 0; return r;
  }
}
const len = ([X, Y]) => { let s = 0; for (let i = 1; i < X.length; i++) s += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]); return s; };
// detour: 0 for one straight push, however long. Going 1 degree too far and back again: 1
const wander = (P) => { const [X, Y] = P, n = X.length - 1; return Math.max(0, (len(P) - Math.hypot(X[n] - X[0], Y[n] - Y[0])) / 2); };
function soft(a) { // light smoothing: touch events arrive in steps
  const n = a.length, o = new Float64Array(n), K = [1, 2, 3, 4, 3, 2, 1];
  for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let k = -3; k <= 3; k++) { const j = i + k; if (j >= 0 && j < n) { s += a[j] * K[k + 3]; w += K[k + 3]; } } o[i] = s / w; }
  return o;
}
function trackRecord(q, info) {
  const H = 8, t0 = q[0][0], n = Math.floor((q[q.length - 1][0] - t0) / H), cp = Math.cos(q[0][4]); let k = 0;
  const A = [new Float64Array(n), new Float64Array(n)], T = [new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * H; while (k < q.length - 2 && q[k + 1][0] < t) k++;
    const a = q[k], b = q[k + 1], w = clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1), L = (j) => a[j] + wrap(b[j] - a[j]) * w;
    A[0][i] = -wrap(L(1) - q[0][1]) * cp * RAD; A[1][i] = (L(2) - q[0][2]) * RAD; T[0][i] = -wrap(L(3) - q[0][1]) * cp * RAD; T[1][i] = (L(4) - q[0][2]) * RAD;
  }
  const vel = (a) => { const s = soft(soft(a)), v = new Float64Array(n); for (let i = 1; i < n - 1; i++) v[i] = (s[i + 1] - s[i - 1]) * 500 / H; v[0] = v[1]; v[n - 1] = v[n - 2]; return v; };
  const va = A.map(vel), vt = T.map(vel), rx = mean(q.map((s) => s[5])) * RAD, ry = mean(q.map((s) => s[6])) * RAD;
  let st = 0; for (let i = 0; i < n; i++) st += vt[0][i] ** 2 + vt[1][i] ** 2; const tspd = Math.sqrt(st / n);
  const o = Object.assign({ on: mean(q.map((s) => s[7])), tspd, lag: -1, match: 0, gain: 0, behind: 0, turn: -1 }, info);
  // delay: the shift at which the aim speed looks most like the target speed
  if (tspd > 4) {
    let best = -1, bl = 0, bg = 0;
    for (let l = 0; l <= 50; l++) { let c = 0, sa = 0, sb = 0; for (let i = l; i < n; i++) for (const d of [0, 1]) { const x = va[d][i], y = vt[d][i - l]; c += x * y; sa += x * x; sb += y * y; } const r = c / Math.sqrt(sa * sb || 1); if (r > best) { best = r; bl = l; bg = c / (sb || 1); } }
    o.match = best; if (best > 0.35) { o.lag = bl * H; o.gain = bg; }
    // time to follow when the target turns around
    const turns = []; for (let i = 6; i < n - 45; i++) { const s0 = Math.sign(vt[0][i - 1]), s1 = Math.sign(vt[0][i]); if (s0 && s1 && s0 !== s1 && Math.abs(vt[0][Math.min(n - 1, i + 10)]) > 4 && Math.abs(vt[0][Math.max(0, i - 10)]) > 4 && Math.sign(va[0][i]) === s0) { let j = i; while (j < n && Math.sign(va[0][j]) !== s1) j++; if (j < n) turns.push((j - i) * H); i = j + 6; } }
    if (turns.length) o.turn = Math.round(med(turns));
  }
  let be = 0, bn = 0, e2 = 0, ex = 0, ey = 0;
  for (let i = 0; i < n; i++) { const x = (A[0][i] - T[0][i]) / rx, y = (A[1][i] - T[1][i]) / ry, s = Math.hypot(vt[0][i], vt[1][i]); e2 += Math.min(16, x * x + y * y); ex += Math.min(16, x * x); ey += Math.min(16, y * y); if (s > 4) { be += clamp((x * vt[0][i] + y * vt[1][i]) / s, -4, 4); bn++; } }
  o.behind = bn ? be / bn : 0; o.err = Math.sqrt(e2 / n); o.ex = Math.sqrt(ex / n); o.ey = Math.sqrt(ey / n);
  // shakiness: fast speed changes of the hand that the target did not ask for
  const shaky = (P) => { let sh = 0; for (const a of P) { const s1 = soft(a), s = new Float64Array(n); for (let i = 1; i < n; i++) s[i] = (s1[i] - s1[i - 1]) * 1000 / H; for (let i = 6; i < n - 6; i++) { let m = 0; for (let j = -6; j <= 6; j++) m += s[i + j]; sh += (s[i] - m / 13) ** 2; } } return Math.sqrt(sh / n) / (tspd + 6); };
  const raw = (j) => { const a = new Float64Array(n); let m = 0; for (let i = 0; i < n; i++) { const t = t0 + i * H; while (m < q.length - 2 && q[m + 1][0] < t) m++; const u = q[m], v = q[m + 1]; a[i] = u[j] + (v[j] - u[j]) * clamp((t - u[0]) / (v[0] - u[0] || 1), 0, 1); } return a; };
  o.shake = shaky(A); o.shG = shaky([raw(8), raw(9)]); o.shT = shaky([raw(10), raw(11)]); return o;
}

// ------------------------------------------------------------------ the model
// features -> chance to hit. 13 inputs, one hidden layer of 14 (tanh), trained with Adam.
const FEAT = 13, HID = 14;
export function features(s, out = new Float64Array(FEAT)) {
  const a = s.dir / RAD, big = s.D > 0 ? 1 : 0;
  out[0] = Math.log2(1 + s.D) - 3.5; out[1] = Math.log2(Math.max(0.2, s.size)) - 1; out[2] = big * Math.cos(a); out[3] = big * Math.sin(a); out[4] = big * Math.abs(Math.sin(a)) - 0.4;
  out[5] = Math.log2(1 + s.vShot) / 2 - 1.8; out[6] = Math.min(400, s.settle) / 100 - 1; out[7] = Math.min(500, s.move) / 100 - 1.6; out[8] = Math.log2(1 + s.tspd) / 2 - 1; out[9] = s.pspd / 8 - 0.3;
  out[10] = s.air ? 1 : 0; out[11] = Math.min(40, s.sess) / 12 - 1; out[12] = s.src >= 10 ? 1 : 0; return out;
}
class Net {
  constructor(seed) { let s = seed; this.rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; this.w = new Float64Array(HID * (FEAT + 1) + HID + 1); for (let i = 0; i < this.w.length; i++) this.w[i] = (this.rnd() - 0.5) * 0.7; this.h = new Float64Array(HID); this.b = 0; }
  p(x) { const w = this.w, h = this.h; let k = 0, z = 0; for (let j = 0; j < HID; j++) { let s = 0; for (let i = 0; i < FEAT; i++) s += w[k++] * x[i]; h[j] = Math.tanh(s + w[k++]); } for (let j = 0; j < HID; j++) z += w[k++] * h[j]; return 1 / (1 + Math.exp(-(z + w[k] + this.b))); }
  train(X, Y, epochs) {
    const n = X.length, w = this.w, m = new Float64Array(w.length), v = new Float64Array(w.length), g = new Float64Array(w.length), B = 32, order = X.map((_, i) => i); let t = 0;
    const base = clamp(mean(Y), 0.03, 0.97); this.b = Math.log(base / (1 - base));
    for (let ep = 0; ep < epochs; ep++) {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const lr = 0.012 * (1 - 0.85 * ep / epochs);
      for (let s = 0; s < n; s += B) {
        g.fill(0); const c = Math.min(B, n - s);
        for (let q = 0; q < c; q++) { const x = X[order[s + q]], d = this.p(x) - Y[order[s + q]], h = this.h, O = HID * (FEAT + 1); for (let j = 0; j < HID; j++) { g[O + j] += d * h[j]; const e = d * w[O + j] * (1 - h[j] * h[j]), k = j * (FEAT + 1); for (let i = 0; i < FEAT; i++) g[k + i] += e * x[i]; g[k + FEAT] += e; } g[O + HID] += d; }
        t++; const a = lr * Math.sqrt(1 - 0.999 ** t) / (1 - 0.9 ** t);
        for (let i = 0; i < w.length; i++) { const gi = g[i] / c + 0.006 * w[i]; m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi; w[i] -= a * m[i] / (Math.sqrt(v[i]) + 1e-8); }
      }
    }
  }
}
export class HitModel {
  constructor() { this.nets = []; this.auc = 0.5; this.n = 0; }
  // steps() lets the page breathe between the parts of the training
  async fit(shots, pause = async () => {}) {
    const X = shots.map((s) => features(s)), Y = shots.map((s) => s.hit), ep = Math.round(clamp(60000 / Math.max(1, X.length), 45, 120));
    // honest test: five times, train on 4/5 and predict the shots it has not seen
    const pred = new Float64Array(X.length);
    for (let f = 0; f < 5; f++) { const tr = X.map((_, i) => i).filter((i) => i % 5 !== f), net = new Net(11 + f); net.train(tr.map((i) => X[i]), tr.map((i) => Y[i]), ep); X.forEach((x, i) => { if (i % 5 === f) pred[i] = net.p(x); }); await pause(); }
    this.auc = auc(pred, Y); this.nets = [];
    for (let k = 0; k < 3; k++) { const net = new Net(101 + k * 7); net.train(X, Y, ep); this.nets.push(net); await pause(); }
    this.n = X.length; return this;
  }
  p(s) { const x = features(s); let v = 0; for (const n of this.nets) v += n.p(x); return v / this.nets.length; }
  // average chance over `shots` after changing each with f, against the unchanged shots
  whatIf(shots, f) { const x = new Float64Array(FEAT), d = this.nets.map((n) => { let a = 0; for (const s of shots) a += n.p(features(f(Object.assign({}, s)), x)) - n.p(features(s, x)); return a / shots.length; }); return { d: mean(d), sure: Math.abs(mean(d)) > 1.2 * sd(d) && d.every((v) => Math.sign(v) === Math.sign(d[0])) }; }
}
function auc(p, y) { const r = Array.from(p, (v, i) => [v, y[i]]).sort((a, b) => a[0] - b[0]); let pos = 0, sum = 0; r.forEach((e, i) => { if (e[1]) { pos++; sum += i + 1; } }); const neg = r.length - pos; return pos && neg ? (sum - pos * (pos + 1) / 2) / (pos * neg) : 0.5; }

// ------------------------------------------------------------------ analysis
export const DIRS = ['right', 'up-right', 'up', 'up-left', 'left', 'down-left', 'down', 'down-right'];
export const octant = (s) => Math.round(s.dir / 45) % 8;
const pct = (v) => Math.round(v * 100) + '%';
// two shares compared: how many standard errors apart
const zShare = (a, na, b, nb) => { const p = (a * na + b * nb) / (na + nb), s = Math.sqrt(p * (1 - p) * (1 / na + 1 / nb)); return s ? (a - b) / s : 0; };
const score = (v, bad, good) => Math.round(clamp((v - bad) / (good - bad), 0, 1) * 100);
export const MIN_SHOTS = 40, MIN_TRACK = 8;

// everything the page shows. shots / tracks: unpacked records (oldest first). fights: see FIGHT0
// conf: the settings that matter here. A finding can carry `set`, new values for some of them (applied on request)
export function analyze(shots, tracks, fights, model, conf = null, min = MIN_SHOTS) {
  const cfg = Object.assign({ steady: 0, steadySwipe: false, steadyTap: false, gyroScale: 1.5, touch: 0.22, gyro: true }, conf), less = (k, f) => ({ [k]: Math.round(cfg[k] * f * 100) / 100 });
  const R = { n: shots.length, nt: tracks.length, skills: [], findings: [], charts: {}, model: null };
  const F = (o) => { if (o.gain > 0.004) R.findings.push(o); };
  const sure = (z) => (Math.abs(z) > 3 ? 'very clear' : Math.abs(z) > 2.2 ? 'clear' : 'likely');
  const acc = share(shots, (s) => s.hit), fl = shots.filter((s) => s.D > 2 && s.move > 0), hitOf = (a) => share(a, (s) => s.hit);
  R.acc = acc;

  // ---- what happens between the end of the flick and the shot: does the aim stand?
  const land = shots.filter((s) => s.inp && s.wob > 0), turnd = land.filter((s) => s.D > 0);
  if (land.length >= 15) {
    const rel = med(land.map((s) => s.wob / s.size)), w = med(land.map((s) => s.wob)), g = med(land.map((s) => s.wobG)), t = med(land.map((s) => s.wobT)), raw = med(land.map((s) => s.wobG + s.wobT)), size = med(land.map((s) => s.size)) * 2;
    const from = t < 0.35 * g ? 'gyro' : g < 0.35 * t ? 'thumb' : 'both', opp = turnd.length > 14 ? med(turnd.map((s) => s.opp)) : 0, kn = land.filter((s) => s.knock > 0), knock = med(kn.map((s) => s.knock));
    const calm = land.filter((s) => s.wob / s.size < rel), wild = land.filter((s) => s.wob / s.size >= rel), cost = hitOf(calm) - hitOf(wild);
    R.land = { rel, wob: w, gyro: g, thumb: t, raw, from, opp, knock, n: land.length };
    R.skills.push({ id: 'stop', name: 'Stopping', v: score(rel, 0.9, 0.05), t: `floats ${w.toFixed(1)}° after landing` });
    if (rel > 0.4) {
      const who = from === 'gyro' ? 'It comes from the gyro: the phone moves in your hands.' : from === 'thumb' ? 'It comes from the thumb, not from the gyro.' : 'Gyro and thumb both add to it.';
      const set = cfg.steady < 5 ? { steady: 6 } : cfg.steady < 7 ? { steady: 7 } : from === 'thumb' ? less('touch', 0.85) : less('gyroScale', 0.85);
      F({ id: 'float', title: 'Your aim floats after it lands', gain: clamp(Math.max((rel - 0.15) * 0.16, cost * 0.6), 0.04, 0.25), conf: rel > 0.5 ? 'very clear' : 'clear', set, drills: ['plant', 'anchor'], short: `Your aim floats after it lands: ${w.toFixed(1)}° back and forth before the shot, on targets ${size.toFixed(1)}° wide. ${{ gyro: 'It is the gyro.', thumb: 'It is the thumb.', both: 'It is gyro and thumb.' }[from]}`,
        why: `Between the end of the flick and the shot the crosshair goes ${w.toFixed(1)}° back and forth. Your targets are ${size.toFixed(1)}° wide. ${who}` + (cost > 0.06 ? ` Shots with a calm landing hit ${pct(hitOf(calm))}, the others ${pct(hitOf(wild))}.` : ''),
        fix: from === 'thumb' ? 'Finish with the thumb pressed still on the glass, not lifted and not sliding. Let the gyro do the last bit.' : 'Elbows on your body or on the table, phone held with the palms and not with the fingertips. Thumb for the long way, wrists only for the last bit.' });
    }
    if (opp > 0.3 && !cfg.steadySwipe && cfg.gyro) F({ id: 'fight', title: 'Your thumb and your gyro fight each other', gain: clamp((opp - 0.15) * 0.2, 0.02, 0.12), conf: opp > 0.45 ? 'very clear' : 'clear', set: { steadySwipe: true }, drills: ['chain', 'wide'], short: `Your thumb and your gyro pull in different directions: ${pct(opp)} of the smaller movement is lost.`,
      why: `${pct(opp)} of the smaller movement is cancelled by the other one: while the thumb swipes one way, the phone tilts the other way. The flick then ends somewhere you did not plan.`, fix: 'One job each: the thumb makes the trip while the phone stays still, then the thumb rests and the wrists place the last bit.' });
    if (kn.length > 15 && knock > 0.3 * Math.max(1, med(land.map((s) => s.size)) * 0.6)) F({ id: 'knock', title: 'Tapping FIRE knocks your aim away', gain: clamp(knock * 0.05, 0.01, 0.1), conf: 'clear', set: !cfg.steadyTap ? { steadyTap: true, steady: Math.max(cfg.steady, 5) } : cfg.steady < 7 ? { steady: 7 } : undefined, drills: ['chain', 'sixer'], short: `Tapping FIRE knocks your aim ${knock.toFixed(1)}° away.`,
      why: `In the first 0.12 s after a tap your crosshair jumps ${knock.toFixed(1)}°. The next flick starts from the wrong place.`, fix: 'Keep the firing thumb close to the glass and press instead of hitting it. Hold the phone against the tap with the fingers behind the button.' });
  }

  if (shots.length >= min && fl.length >= Math.min(25, min * 0.7)) {
    const still = fl.filter((s) => s.tspd < 3), sit = still.length > 30, base = sit ? still : fl; // flick length only makes sense on targets that stand still
    const ratio = med(base.map((s) => s.ratio)), spread = quant(base.map((s) => s.ratio), 0.75) - quant(base.map((s) => s.ratio), 0.25);
    const react = fl.filter((s) => s.react >= 0 && s.src < 10).map((s) => s.react), settle = med(fl.map((s) => s.settle)), move = med(fl.map((s) => s.move)), corr = mean(fl.map((s) => s.corr));
    const total = (s) => Math.max(0, s.react) + s.move + s.settle;
    // Fitts' law: difficulty in bits against time gives a speed that does not depend on target size or distance
    const ID = fl.map((s) => Math.log2(s.D / (2 * s.size) + 1)), MT = fl.map((s) => (s.move + s.settle) / 1000), thr = mean(ID) / Math.max(0.05, mean(MT));
    const mi = mean(ID), mt = mean(MT); let sxy = 0, sxx = 0; ID.forEach((v, i) => { sxy += (v - mi) * (MT[i] - mt); sxx += (v - mi) ** 2; });
    R.flick = { ratio, spread, react: med(react), settle, move, corr, thr, fitts: { b: sxx ? sxy / sxx : 0, a: mt - (sxx ? sxy / sxx : 0) * mi }, total: med(fl.map(total)) };
    const errR = med(shots.map((s) => Math.hypot(s.ex, s.ey)));

    R.skills.push({ id: 'speed', name: 'Flick speed', v: score(thr, 2.5, 9.5), t: thr.toFixed(1) + ' bits/s' });
    R.skills.push({ id: 'precision', name: 'Precision', v: score(errR, 1.25, 0.35), t: 'lands ' + errR.toFixed(2) + ' radii from the centre' });
    R.skills.push({ id: 'control', name: 'Flick control', v: Math.round((score(spread, 0.5, 0.08) + score(Math.abs(ratio - 0.96), 0.3, 0.02) + score(corr, 2.4, 0.4)) / 3), t: `first move covers ${pct(ratio)} of the way` });
    if (react.length > 15) R.skills.push({ id: 'react', name: 'Getting started', v: score(med(react), 420, 120), t: Math.round(med(react)) + ' ms until the hand moves' });
    const moving = shots.filter((s) => s.tspd > 6); if (moving.length > 20) R.skills.push({ id: 'moving', name: 'Moving targets', v: score(hitOf(moving), 0.3, 0.92), t: pct(hitOf(moving)) + ' hit' });

    // ---- first movement too long / too short
    const overs = base.filter((s) => s.ratio > 1.04), far = base.filter((s) => s.D > 14), near = base.filter((s) => s.D <= 14), se = (sd(base.map((s) => s.ratio)) || 0.01) / Math.sqrt(base.length);
    const sensK = clamp(1 / (1 + (ratio - 0.97) * 0.6), 0.85, 1.15);
    if (sit && ratio > 1.05 && (ratio - 0.99) / se > 2) F({ id: 'over', title: 'You flick past the target', gain: clamp((ratio - 1) * 0.8, 0.02, 0.2), conf: sure((ratio - 0.99) / se), sens: sensK, drills: ['pin', 'micro'],
      why: `Your first movement covers ${pct(ratio)} of the distance and ${pct(overs.length / base.length)} of your flicks overshoot. Every one of them needs a correction back.` + (far.length > 12 && near.length > 12 && med(far.map((s) => s.ratio)) - med(near.map((s) => s.ratio)) > 0.05 ? ' It is worst on long flicks.' : ''),
      fix: `Start braking earlier: aim to stop just before the target and finish with one small push. A sensitivity about ${Math.round((1 - sensK) * 100)}% lower would also cancel most of it.` });
    const floats = R.land && R.land.rel > 0.6 && R.findings.some((f) => f.id === 'float'); // then the length of the first movement cannot be read
    if (!floats && sit && ratio < 0.86 && (0.93 - ratio) / se > 2) F({ id: 'under', title: 'Your flicks stop short', gain: clamp((0.95 - ratio) * 0.5, 0.02, 0.16), conf: sure((0.93 - ratio) / se), sens: sensK, drills: ['wide', 'sixer'],
      why: `Your first movement covers only ${pct(ratio)} of the distance, so you need a second one (${corr.toFixed(1)} corrections per shot).`, fix: `Commit to the full distance in one go; a small miss on the first try is fine while you learn it. A sensitivity about ${Math.round((sensK - 1) * 100)}% higher would help too.` });
    if (!floats && sit && spread > 0.24 && Math.abs(ratio - 0.96) < 0.1) F({ id: 'spread', title: 'Your flick length varies a lot', gain: clamp((spread - 0.2) * 0.3, 0.01, 0.12), conf: 'clear', drills: ['wall', 'sixer'],
      why: `Half of your flicks land between ${pct(quant(base.map((s) => s.ratio), 0.25))} and ${pct(quant(base.map((s) => s.ratio), 0.75))} of the distance. On average that is right, one by one it is a gamble.`, fix: 'Keep one grip, one sensitivity and one thumb position for a week. Slow the flick by 10% until the landing spots move together.' });

    // ---- directions
    const oct = DIRS.map((name, i) => { const a = fl.filter((s) => octant(s) === i), h = hitOf(a); return { name, i, n: a.length, hit: h, time: med(a.map((s) => s.move + s.settle)), ratio: med(a.map((s) => s.ratio)) }; });
    R.charts.map = DIRS.map((_, i) => [[2, 10], [10, 25], [25, 400]].map(([lo, hi]) => { const a = fl.filter((s) => octant(s) === i && s.D >= lo && s.D < hi); return { n: a.length, hit: hitOf(a), time: med(a.map((s) => s.move + s.settle)) }; }));
    R.charts.oct = oct;
    const worst = oct.filter((o) => o.n >= 12).map((o) => { const rest = fl.filter((s) => octant(s) !== o.i); return { ...o, z: zShare(o.hit, o.n, hitOf(rest), rest.length), rest: hitOf(rest) }; }).sort((a, b) => a.z - b.z)[0];
    if (worst && worst.z < -2 && worst.rest - worst.hit > 0.08) {
      const v = worst.name.includes('up') || worst.name.includes('down');
      F({ id: 'dir', title: `Weak side: flicks ${worst.name}`, gain: (worst.rest - worst.hit) * Math.max(0.12, worst.n / fl.length), conf: sure(worst.z), drills: ['coach', v ? 'ladder' : 'wide'], dir: worst.i,
        why: `You hit ${pct(worst.hit)} when you flick ${worst.name}, against ${pct(worst.rest)} everywhere else (${worst.n} shots).` + (worst.ratio > ratio + 0.07 ? ' You overshoot there.' : worst.ratio < ratio - 0.07 ? ' You stop short there.' : ''),
        fix: v ? 'Vertical thumb movement is shorter than sideways movement. Give it its own practice.' : 'Your thumb or wrist runs out of room on that side. Re-centre your grip between targets.' });
    }
    const hz = fl.filter((s) => Math.abs(Math.sin(s.dir / RAD)) < 0.38), vt = fl.filter((s) => Math.abs(Math.sin(s.dir / RAD)) > 0.92);
    if (hz.length > 20 && vt.length > 20) { const z = zShare(hitOf(vt), vt.length, hitOf(hz), hz.length); if (z < -2.2 && !(worst && worst.z < z)) F({ id: 'vert', title: 'Up and down is your weak axis', gain: (hitOf(hz) - hitOf(vt)) * vt.length / fl.length, conf: sure(z), drills: ['ladder', 'dive'], why: `${pct(hitOf(vt))} hits on vertical flicks, ${pct(hitOf(hz))} on horizontal ones.`, fix: 'Train it alone first, then diagonals. If it stays hard, raise the vertical sensitivity a little.' }); }

    // ---- constant offset of the landing point
    const bx = med(shots.map((s) => clamp(s.ex, -3, 3))), by = med(shots.map((s) => clamp(s.ey, -3, 3))), q = Math.hypot(bx, by), sb = 1.25 * Math.max(sd(shots.map((s) => clamp(s.ex, -3, 3))), sd(shots.map((s) => clamp(s.ey, -3, 3)))) / Math.sqrt(shots.length);
    R.bias = { x: bx, y: by };
    if (q > 0.22 && q / sb > 2.5) { const w = [Math.abs(by) > 0.12 ? (by > 0 ? 'high' : 'low') : '', Math.abs(bx) > 0.12 ? (bx > 0 ? 'right' : 'left') : ''].filter(Boolean).join(' and '); F({ id: 'bias', title: `Your shots land ${w}`, gain: clamp(q * 0.14, 0.01, 0.12), conf: sure(q / sb), drills: ['pin', 'headline'], why: `The middle of all your shots is ${q.toFixed(2)} target radii ${w} of the centre. That is a habit, not bad luck.`, fix: Math.abs(bx) > Math.abs(by) ? 'Often the tap itself drags the aim. Fire with the other thumb, or turn the look sensitivity of the fire button down if yours moves the camera.' : 'Aim at a point a little ' + (by > 0 ? 'lower' : 'higher') + ' for a few sessions until it feels normal.' }); }

    // ---- moving targets: behind or ahead
    const mv = shots.filter((s) => s.tspd > 6); if (mv.length > 20) { const l = med(mv.map((s) => clamp(s.lead, -4, 4))), z = l / (1.25 * sd(mv.map((s) => clamp(s.lead, -4, 4))) / Math.sqrt(mv.length) || 1);
      R.lead = l; if (l < -0.25 && z < -2) F({ id: 'behind', title: 'You click behind moving targets', gain: clamp(-l * 0.12, 0.01, 0.15) * mv.length / shots.length + 0.01, conf: sure(z), drills: ['comet', 'jink'], why: `Your shots land ${(-l).toFixed(2)} radii behind the centre of moving targets.`, fix: 'Move with the target for a moment, then click while your hand is still moving. Do not stop first.' });
      if (l > 0.3 && z > 2) F({ id: 'ahead', title: 'You lead moving targets too much', gain: clamp(l * 0.1, 0.01, 0.12) * mv.length / shots.length + 0.01, conf: sure(z), drills: ['drift', 'jink'], why: `Your shots land ${l.toFixed(2)} radii ahead of moving targets.`, fix: 'Shots are instant here, there is no bullet travel. Aim at the target, not in front of it.' }); }

    // ---- anatomy: where the time goes, hits against misses
    const seg = (a) => ({ n: a.length, react: med(a.filter((s) => s.react >= 0 && s.src < 10).map((s) => s.react)), move: med(a.map((s) => s.move)), settle: med(a.map((s) => s.settle)) });
    R.charts.anatomy = { hit: seg(fl.filter((s) => s.hit)), miss: seg(fl.filter((s) => !s.hit)) };
    R.charts.landing = base.slice(-220).map((s) => ({ x: (s.ratio - 1) * s.D / s.size, y: s.perp * s.D / s.size, hit: s.hit }));
    if (corr > 1.5 && !R.findings.some((f) => f.id === 'float')) F({ id: 'corr', title: 'Too many small corrections', gain: clamp((corr - 1) * 0.04, 0.01, 0.1), conf: 'clear', drills: ['micro', 'pin'], why: `You need ${corr.toFixed(1)} corrections per shot; one is normal. They cost about ${Math.round(settle)} ms.`, fix: 'One flick, one correction, click. If the second correction starts, click anyway: this teaches the first one to be right.' });
    if (react.length > 25 && med(react) > 300) F({ id: 'react', title: 'You start late', gain: clamp((med(react) - 240) / 1400, 0.01, 0.12), conf: 'clear', drills: ['reflex', 'hot'], why: `${Math.round(med(react))} ms pass between one shot and the start of the next movement.`, fix: 'Choose the next target before you click the current one. Your eyes should always be one target ahead.' });

    if (acc > 0.92 && settle > 300) F({ id: 'hesit', title: 'You wait longer than you need to', gain: clamp((settle - 200) / 1500, 0.01, 0.15), conf: 'very clear', drills: ['sixer', 'blink'], why: `You hit ${pct(acc)} but hold the crosshair on the target for ${Math.round(settle)} ms before you click.`, fix: 'You can afford a few misses. Click the moment the crosshair touches the target and let accuracy drop to about 90%.' });

    // ---- tiredness and warm-up inside a session
    const early = shots.filter((s) => s.sess < 4), mid = shots.filter((s) => s.sess >= 4 && s.sess < 18), late = shots.filter((s) => s.sess >= 18);
    R.charts.session = [[0, 4], [4, 10], [10, 18], [18, 30], [30, 999]].map(([a, b]) => { const x = shots.filter((s) => s.sess >= a && s.sess < b); return { a, b, n: x.length, hit: hitOf(x) }; });
    if (late.length > 30 && mid.length > 30) { const z = zShare(hitOf(late), late.length, hitOf(mid), mid.length); if (z < -2) F({ id: 'tired', title: 'You fade in long sessions', gain: (hitOf(mid) - hitOf(late)) * late.length / shots.length, conf: sure(z), drills: [], why: `${pct(hitOf(mid))} accuracy in minutes 4 to 18, ${pct(hitOf(late))} after that.`, fix: 'Take two minutes off after 15 minutes. Two short sessions teach more than one long one.' }); }
    if (early.length > 30 && mid.length > 30) { const z = zShare(hitOf(early), early.length, hitOf(mid), mid.length); if (z < -2.2) F({ id: 'cold', title: 'You need a warm-up', gain: (hitOf(mid) - hitOf(early)) * early.length / shots.length, conf: sure(z), drills: ['sixer', 'smooth'], why: `Your first four minutes are ${pct(hitOf(mid) - hitOf(early))} less accurate than the rest.`, fix: 'Two easy drills before you play for rank or score.' }); }

    // ---- the model's view: what would change the result
    if (model && model.nets.length) {
      const pool = fl.slice(-400), ok = model.auc > 0.58; R.model = { auc: model.auc, n: model.n, ok };
      if (ok) {
        const W = [];
        const add = (id, name, use, f, min = 25) => { if (use.length < min) return; const w = model.whatIf(use, f); W.push({ id, name, d: w.d, sure: w.sure, n: use.length }); };
        add('calm', 'Crosshair half as fast when you click', pool, (s) => { s.vShot *= 0.5; return s; });
        add('wait', 'Wait 50 ms longer', pool, (s) => { s.settle += 50; return s; });
        add('fast', 'Click 50 ms sooner', pool.filter((s) => s.settle > 50), (s) => { s.settle -= 50; return s; });
        add('slow', 'Flick 20% slower', pool, (s) => { s.move *= 1.25; return s; });
        const air = shots.filter((s) => s.air), run = shots.filter((s) => s.pspd > 4);
        add('ground', 'Stay on the ground when you shoot', air, (s) => { s.air = 0; return s; }, 20);
        add('stop', 'Slow down your running when you shoot', run, (s) => { s.pspd = 2; return s; }, 20);
        R.charts.whatIf = W.sort((a, b) => b.d - a.d);
        // pace: hits per second for a shorter or longer pause before the click
        const T = mean(pool.map(total)), curve = []; for (let d = -120; d <= 160; d += 20) { const p = mean(pool.map((s) => model.p(Object.assign({}, s, { settle: Math.max(0, s.settle + d) })))); const dt = mean(pool.map((s) => Math.max(0, s.settle + d) - s.settle)); curve.push({ d, p, rate: p / (T + dt) * 1000 }); }
        const now = curve.find((c) => c.d === 0), top = curve.reduce((a, b) => (b.rate > a.rate ? b : a)); R.charts.pace = curve; R.pace = { best: top.d, up: top.rate / now.rate - 1, p: top.p, p0: now.p };
        const quiet = pool.filter((s) => s.vShot < 12), loud = pool.filter((s) => s.vShot > 30), calm = W.find((w) => w.id === 'calm');
        if (calm && calm.sure && calm.d > 0.025 && loud.length > 15 && quiet.length > 15 && hitOf(quiet) - hitOf(loud) > 0.08) F({ id: 'calm', title: 'You click while the crosshair is still flying', gain: calm.d, conf: sure(zShare(hitOf(quiet), quiet.length, hitOf(loud), loud.length)), drills: ['pin', 'headline'], why: `${pct(hitOf(quiet))} hits when the crosshair is calm, ${pct(hitOf(loud))} when it is still moving fast. ${pct(loud.length / pool.length)} of your clicks are the fast kind.`, fix: 'Flick, stop, click: three separate things. Say it in your head for the first minute.' });
        if (top.d >= 40 && R.pace.up > 0.02) F({ id: 'rush', title: 'You rush your clicks', gain: clamp(R.pace.up, 0.01, 0.15), conf: 'likely', drills: ['pin', 'wall'], why: `The model expects ${pct(top.p)} hits instead of ${pct(now.p)} if you wait about ${top.d} ms longer. Even with the lost time that is ${pct(R.pace.up)} more hits per second.`, fix: 'Take that breath before the click. Fewer misses beat faster misses.' });
        if (top.d <= -40 && !R.findings.some((f) => f.id === 'hesit') && R.pace.up > 0.05 && top.p > 0.8) F({ id: 'hesit', title: 'You wait longer than you need to', gain: clamp(R.pace.up, 0.01, 0.15), conf: 'likely', drills: ['sixer', 'blink'], why: `Clicking about ${-top.d} ms sooner would cost you little accuracy (${pct(now.p)} to ${pct(top.p)}) and give ${pct(R.pace.up)} more hits per second.`, fix: 'Trust the flick. Click the moment the crosshair touches the target.' });
        const g = W.find((w) => w.id === 'ground'); if (g && g.sure && g.d > 0.04) F({ id: 'air', title: 'Jumping costs you hits', gain: g.d * air.length / shots.length, conf: 'likely', drills: ['duel'], why: `On the ground the model expects ${pct(g.d)} more hits from the ${air.length} shots you took in the air.`, fix: 'Shoot first, jump after. Jump to dodge, not while you aim.' });
      }
    }
  }

  // ---- tracking
  if (tracks.length >= MIN_TRACK) {
    const mvg = tracks.filter((t) => t.tspd > 6), on = mean(tracks.map((t) => t.on)), lags = mvg.filter((t) => t.lag >= 0), lag = med(lags.map((t) => t.lag)), gain = med(lags.map((t) => t.gain)), beh = med(mvg.map((t) => t.behind)), shake = med(tracks.map((t) => t.shake)), turns = mvg.filter((t) => t.turn >= 0).map((t) => t.turn), turn = med(turns);
    const ex = mean(tracks.map((t) => t.ex)), ey = mean(tracks.map((t) => t.ey));
    R.track = { on, lag, gain, behind: beh, shake, turn: turns.length > 4 ? turn : -1, n: tracks.length };
    R.skills.push({ id: 'track', name: 'Tracking', v: score(on, 0.12, 0.85), t: pct(on) + ' on target' });
    R.skills.push({ id: 'smooth', name: 'Smoothness', v: score(shake, 0.6, 0.08), t: 'steady hand, any target speed' });
    R.charts.trackSpeed = [[0, 10], [10, 25], [25, 50], [50, 999]].map(([a, b]) => { const x = tracks.filter((t) => t.tspd >= a && t.tspd < b); return { a, b, n: x.length, on: mean(x.map((t) => t.on)) }; });
    if (lags.length > 6 && lag > 110 && beh < -0.15) F({ id: 'lag', title: 'Your beam follows too late', gain: clamp((lag - 80) / 900, 0.01, 0.16), conf: 'clear', drills: ['smooth', 'strafe'], why: `Your hand copies the target with ${Math.round(lag)} ms delay and stays ${(-beh).toFixed(2)} radii behind it.`, fix: 'Look at the front edge of the target, not at your crosshair, and match its speed instead of chasing its position.' });
    if (lags.length > 6 && gain < 0.86) F({ id: 'gainlow', title: 'You move slower than the target', gain: clamp((0.95 - gain) * 0.35, 0.01, 0.12), conf: 'clear', sens: clamp(1 + (0.95 - gain) * 0.4, 1, 1.12), drills: ['orbit', 'strafe'], why: `Your aim speed is ${pct(gain)} of the target speed, so you keep falling back and jumping forward.`, fix: 'Push a little more than feels right. If your thumb runs out of screen, a slightly higher sensitivity helps.' });
    if (lags.length > 6 && gain > 1.14) F({ id: 'gainhigh', title: 'You push faster than the target', gain: clamp((gain - 1.05) * 0.3, 0.01, 0.12), conf: 'clear', sens: clamp(1 - (gain - 1.05) * 0.4, 0.88, 1), drills: ['thread', 'smooth'], why: `Your aim speed is ${pct(gain)} of the target speed: you run through it and come back.`, fix: 'Relax the thumb and let the target come to you. A slightly lower sensitivity helps.' });
    if (turns.length > 6 && turn > 230) F({ id: 'turn', title: 'Direction changes shake you off', gain: clamp((turn - 170) / 1000, 0.01, 0.12), conf: 'clear', drills: ['jitter', 'juke'], why: `When a target turns around you need ${Math.round(turn)} ms to turn with it.`, fix: 'Do not predict the turn. Stay loose at the end of each strafe and react to what you see.' });
    if (shake > 0.3) F({ id: 'shake', title: 'Your tracking is shaky', gain: clamp((shake - 0.2) * 0.25, 0.01, 0.12), conf: 'clear', drills: ['thread', 'smooth'],
      ...(() => { const g = med(tracks.map((t) => t.shG)), t = med(tracks.map((x) => x.shT)), from = g + t < 0.02 ? '' : t < 0.4 * g ? 'gyro' : g < 0.4 * t ? 'thumb' : 'both'; return { set: cfg.steady < 6 ? { steady: cfg.steady < 4 ? 5 : 7 } : from === 'thumb' ? less('touch', 0.88) : less('gyroScale', 0.88), why: 'Your hand makes many small speed changes the target did not make.' + (from ? { gyro: ' They come from the gyro.', thumb: ' They come from the thumb.', both: ' Gyro and thumb both add to them.' }[from] : ''), fix: from === 'thumb' ? 'Slide with the flat of the thumb and keep the pressure even. Follow with one long movement, not with many short ones.' : 'Follow with the thumb and keep the phone still, elbows on your body. The gyro is only for small errors.' }; })() });
    if (ey > ex * 1.35 && ey > 0.5) F({ id: 'trackv', title: 'You lose targets vertically', gain: clamp((ey - ex) * 0.08, 0.01, 0.1), conf: 'clear', drills: ['dive', 'air'], why: `Your tracking error is ${ey.toFixed(2)} radii up and down but only ${ex.toFixed(2)} sideways.`, fix: 'Jumping targets fall at a fixed rate: go to the landing spot early.' });
  }

  // ---- fights: what the match itself shows
  if (fights) {
    const f = fights; R.charts.range = ['0-8 m', '8-16 m', '16-30 m', '30 m+'].map((name, i) => ({ name, beam: f.beam[i], rail: f.rail[i] }));
    if (f.hurt > 25 && f.hurtSame / f.hurt > 0.5) F({ id: 'strafe', title: 'Your movement is easy to read', gain: clamp((f.hurtSame / f.hurt - 0.35) * 0.2, 0.01, 0.1), conf: 'clear', drills: ['duel', 'juke'], why: `${pct(f.hurtSame / f.hurt)} of the hits you took came while you had been moving the same way (or standing) for more than 0.7 s.`, fix: 'Change your strafe direction every half second, and always right after you get hit.' });
    for (const [i, nm] of [[2, '16 to 30 m'], [3, 'more than 30 m']]) { const b = f.beam[i], r = f.rail[i]; if (b[1] > 80 && b[0] / b[1] < 0.15 && r[1] > 6 && r[0] / r[1] > 0.3) { F({ id: 'range', title: 'Wrong gun at long range', gain: 0.03, conf: 'clear', drills: [], why: `At ${nm} your beam hits ${pct(b[0] / b[1])} but your railgun ${pct(r[0] / r[1])}.`, fix: 'Swap to the railgun as soon as the target is that far away.' }); break; } }
  }
  R.findings.sort((a, b) => b.gain - a.gain);
  return R;
}
export const FIGHT0 = () => ({ hurt: 0, hurtSame: 0, beam: [[0, 0], [0, 0], [0, 0], [0, 0]], rail: [[0, 0], [0, 0], [0, 0], [0, 0]] });

// ------------------------------------------------------------------ the coach's drill
// Picks the next target from the player's own weak spots: directions and distances that miss
// more get picked more, and the size is chosen so that the model expects about 72% hits.
export function nextTarget(shots, model, rnd = Math.random) {
  const cells = []; for (let o = 0; o < 8; o++) for (const [lo, hi] of [[4, 12], [12, 26], [26, 48]]) { const a = shots.filter((s) => s.D >= lo && s.D < hi && octant(s) === o); const miss = (a.filter((s) => !s.hit).length + 1.2) / (a.length + 4); cells.push({ o, lo, hi, w: miss * miss * ((o === 2 || o === 6) && hi > 26 ? 0.35 : 1) }); }
  let r = rnd() * cells.reduce((s, c) => s + c.w, 0), c = cells[0]; for (const x of cells) { r -= x.w; if (r <= 0) { c = x; break; } }
  const D = c.lo + rnd() * (c.hi - c.lo), dir = (c.o * 45 + (rnd() - 0.5) * 40 + 360) % 360;
  let size = 1.7;
  if (model && model.nets.length && model.auc > 0.58) { const like = shots.slice(-120).filter((s) => s.D > 0); if (like.length > 20) { let bd = 9; for (let z = 0.8; z <= 3.4; z += 0.2) { const p = mean(like.filter((_, i) => i % 6 === 0).map((s) => model.p(Object.assign({}, s, { D, dir, size: z, tspd: 0, src: 0 })))); if (Math.abs(p - 0.72) < bd) { bd = Math.abs(p - 0.72); size = z; } } } }
  return { D, dir, size };
}
