// Steady aim against simulated hands: how still it holds, and what it costs.  node tools/steadytest.mjs [hold|rail|beam]
import { Steady } from '../web/steady.js';
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'FAIL', n.padEnd(44), x || ''); if (!c) bad++; };
function rng(s) { return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
// hand shake: many small sines around 9 Hz (tremor), 3 Hz (holding the phone) and a slow drift. Degrees, on screen
export function shake(seed, amp = 1) {
  const u = rng(seed * 7919 + 13), W = [];
  for (const [f, w, a, n] of [[9, 3, 0.16, 8], [3, 1.4, 0.2, 6], [0.4, 0.3, 0.22, 4]]) for (let i = 0; i < n; i++) W.push([2 * Math.PI * (f + (u() - 0.5) * 2 * w), a * amp * Math.sqrt(2 / n), u() * 6.28, u() * 6.28]);
  return (t) => { let x = 0, y = 0; for (const [w, a, p, q] of W) { x += a * Math.sin(w * t + p); y += a * 0.8 * Math.sin(w * t + q); } return [x, y]; };
}
const mj = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (10 + x * (-15 + 6 * x)); };
// plays a path (t -> [gyro x, y, thumb x, y]) at a frame rate; the gyro delivers 200 values a second, the screen 240
function play(S, path, T, fps = 400, on = {}, beam = false) {
  let [pgx, pgy, ptx, pty] = path(0), x = 0, y = 0; const out = [];
  let g = [pgx, pgy], th = [ptx, pty], done = 0;
  for (let i = 1; i <= T * fps; i++) {
    const t = i / fps, a = path(Math.floor(t * 200) / 200), b = path(Math.floor(t * 240) / 240);
    if (on.tap && t >= on.tap && !(done & 1)) { done |= 1; S.pressed(); }
    S.run(a[0] - g[0], a[1] - g[1], b[2] - th[0], b[3] - th[1], 1 / fps, beam); g = [a[0], a[1]]; th = [b[2], b[3]];
    if (on.lift && t >= on.lift && !(done & 2)) { done |= 2; const q = S.lifted(); if (q) { x += q[0]; y += q[1]; } }
    x += S.x; y += S.y; out.push([t, x, y]);
  }
  return out;
}
const mk = (l, ...a) => { const s = new Steady(); s.set(l, ...a); return s; }, mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const path2 = (o, a, b) => { let s = 0, p = null; for (const q of o) { if (q[0] < a || q[0] > b) continue; if (p) s += Math.hypot(q[1] - p[1], q[2] - p[2]); p = q; } return s; };
const wide = (o, a, b) => { const q = o.filter((p) => p[0] >= a && p[0] <= b), X = q.map((p) => p[1]), Y = q.map((p) => p[2]); return Math.hypot(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)); };
const both = (f, l) => [mean(seeds.map((s) => f(mk(0), s))), mean(seeds.map((s) => f(mk(l), s)))];
const pr = ([a, b], u = '') => `${a.toFixed(2)} -> ${b.toFixed(2)}${u} (${Math.round((1 - b / a) * 100)}% less)`;
// time shift between two paths along x while moving (ms)
function delay(raw, out, a, b) { const at = (o, x) => { for (let i = 1; i < o.length; i++) if (o[i][0] > a && o[i - 1][1] < x && o[i][1] >= x) return o[i][0]; return NaN; }; const lo = raw.find((q) => q[0] >= a)[1], hi = raw.filter((q) => q[0] <= b).pop()[1], d = []; for (const f of [0.25, 0.4, 0.5, 0.6, 0.75]) d.push(at(out, lo + (hi - lo) * f) - at(raw, lo + (hi - lo) * f)); return mean(d) * 1000; }

const part = process.argv[2]; // one part only, to run them side by side
export const table = [];
for (const L of part && part !== 'hold' ? [] : [3, 6, 10]) {
  const still = both((S, s) => { const h = shake(s); return path2(play(S, (t) => [...h(t), 0, 0], 4), 0.5, 4) / 3.5; }, L);
  const box = both((S, s) => { const h = shake(s); const o = play(S, (t) => [...h(t), 0, 0], 4); let q = 0; for (let a = 0.5; a < 3.5; a += 0.5) q += wide(o, a, a + 0.5) / 6; return q; }, L);
  // slow swaying of the phone, the "back and forth, up and down"
  const sway = both((S, s) => { const u = rng(s * 31 + 3), W = Array.from({ length: 10 }, (_, i) => [6.28 * (i < 5 ? 2 + u() * 2.4 : 7 + u() * 4), i < 5 ? 0.24 : 0.13, u() * 6, u() * 6]); return path2(play(S, (t) => { let x = 0, y = 0; for (const [w, a, p, q] of W) { x += a * Math.sin(w * t + p); y += a * Math.sin(w * t + q); } return [x, y, 0, 0]; }, 4), 0.5, 4) / 3.5; }, L);
  // a 20 degree flick by gyro with a rebound of the hands afterwards
  const flick = (s) => { const h = shake(s); return (t) => { const [x, y] = h(t), e = t - 0.76, r = e > 0 ? 1.3 * Math.exp(-e / 0.13) * Math.sin(2 * Math.PI * 3.6 * e) : 0; return [20 * mj((t - 0.5) / 0.25) + x + r, 4 * mj((t - 0.5) / 0.25) + y + r * 0.4, 0, 0]; }; };
  const stop = both((S, s) => wide(play(S, flick(s), 1.4), 0.78, 1.15), L), go = both((S, s) => path2(play(S, flick(s), 1.4), 0.78, 1.15), L);
  const slow = mean(seeds.map((s) => { const f = flick(s); return delay(play(mk(0), f, 1.4), play(mk(L), f, 1.4), 0.5, 0.76); }));
  const short = mean(seeds.map((s) => { const f = flick(s), a = play(mk(0), f, 1.4).pop(), b = play(mk(L), f, 1.4).pop(); return Math.abs(b[1] - a[1]); }));
  // following: a slow strafer and a fast one
  const track = (v, per) => (s) => { const h = shake(s, 0.6); return (t) => { const [x, y] = h(t), c = (t / per) % 2; return [v * per * (c < 1 ? c : 2 - c) + x, y, 0, 0]; }; };
  const err = (mkp) => mean(seeds.map((s) => { const f = mkp(s), a = play(mk(0), f, 4), b = play(mk(L), f, 4, 400, {}, true); return Math.sqrt(mean(a.map((q, i) => (i > 400 ? (q[1] - b[i][1]) ** 2 : 0)))); }));
  const e1 = err(track(9, 1.2)), e2 = err(track(40, 0.7));
  // tapping FIRE knocks the phone by half a degree and back
  const knock = both((S, s) => { const h = shake(s, 0.5); return wide(play(S, (t) => { const [x, y] = h(t), e = t - 0.99, k = e > 0 ? Math.exp(-e / 0.05) * Math.sin(2 * Math.PI * 7 * e) * 1.4 : 0; return [x + k * 0.4, y - k, 0, 0]; }, 1.4, 400, { tap: 1 }), 0.98, 1.14); }, L);
  // a thumb swipe pushes the phone the other way, then the thumb rolls off
  const swipe = both((S, s) => { const h = shake(s, 0.7); return wide(play(S, (t) => { const [x, y] = h(t), k = mj((t - 0.5) / 0.2); return [x - 2.2 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.5) / 0.3))), y, 24 * k + 0.7 * mj((t - 0.86) / 0.04), 0]; }, 1.5, 400, { lift: 0.905 }), 0.74, 1.2); }, L);
  table.push([L, still, box, stop, go, slow, e1, e2]);
  console.log(`--- level ${L}: held radius ${mk(L).radius().toFixed(2)} deg`);
  const w = L / 10;
  ok('holding still, distance the view wanders', still[1] < still[0] * (0.7 - 0.55 * w), pr(still, ' deg/s'));
  ok('holding still, size of the wobble', box[1] < box[0] * (1 - 0.75 * w), pr(box, ' deg'));
  ok('strong slow swaying, distance', sway[1] < sway[0] * (0.95 - 0.8 * w), pr(sway, ' deg/s'));
  ok('after a flick, back and forth', stop[1] < stop[0] * (0.85 - 0.4 * w), pr(stop, ' deg'));
  ok('after a flick, distance wandered', go[1] < go[0] * (0.75 - 0.4 * w), pr(go, ' deg'));
  ok('flick arrives later by', slow < 4, slow.toFixed(1) + ' ms'); ok('flick ends short / long by', short < mk(L).radius() * 1.6 + 0.05, short.toFixed(2) + ' deg');
  ok('knock of the FIRE tap', knock[1] < knock[0] * (1 - 0.7 * w), pr(knock, ' deg')); ok('thumb swipe and lift, movement after', swipe[1] < swipe[0] * (1 - 0.5 * w), pr(swipe, ' deg'));
  ok('following 9 deg/s, difference', e1 < 0.3 + 0.6 * w, e1.toFixed(2) + ' deg'); ok('following 40 deg/s, difference', e2 < 0.2 + 0.5 * w, e2.toFixed(2) + ' deg');
}
// A player who looks and corrects: sees the screen 0.13 s late, corrects in single pushes with an error of their own,
// has shaky hands, clicks when the crosshair seems to be on the target. Does the hold help, or does it fight the corrections?
export function player(L, seed, { R = 1.2, D = 22, speed = 0, amp = 1, n = 40, fps = 250, beam = false } = {}) {
  const u = rng(seed * 104729 + 7), gs = () => Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.283 * u()), h = shake(seed, amp), S = mk(L); let hits = 0, on = 0, cnt = 0, time = 0, t = 0, x = 0, y = 0, hx = 0, hy = 0;
  let [lx, ly] = h(0);
  for (let k = 0; k < n; k++) {
    const a = u() * 6.28, t0 = t, tx0 = x + Math.cos(a) * D, ty0 = y + Math.sin(a) * D * 0.4; let v = speed * (u() < 0.5 ? -1 : 1), tx = tx0, ty = ty0; const past = []; let mv = null, next = t + 0.18, calm = 0, clicked = false;
    while (t < t0 + 2.2) {
      t += 1 / fps; if (speed && u() < 1 / fps / 0.8) v = -v; tx += v / fps;
      past.push([x, y, tx, ty]); const see = past[Math.max(0, past.length - 1 - Math.round(0.13 * fps))], ex = see[2] - see[0] + v * 0.1, ey = see[3] - see[1], e = Math.hypot(ex, ey);
      if (!mv && t >= next && e > R * 0.45) { const d = 0.09 + 0.012 * Math.min(14, e), f = 0.97 + 0.09 * gs(), q = 0.05 + 0.03 * e; mv = { t, d, x: ex * f + q * gs(), y: ey * f + q * gs(), px: 0, py: 0 }; }
      let dx = v * 0.9 / fps * (speed ? 1 : 0), dy = 0;
      if (mv) { const f = mj((t - mv.t) / mv.d); dx += mv.x * f - mv.px; dy += mv.y * f - mv.py; mv.px = mv.x * f; mv.py = mv.y * f; if (f >= 1) { mv = null; next = t + 0.15; } }
      const [sx, sy] = h(t); dx += sx - lx; dy += sy - ly; lx = sx; ly = sy;
      S.run(dx, dy, 0, 0, 1 / fps, beam); x += S.x; y += S.y; const off = Math.hypot(tx - x, ty - y);
      if (t > t0 + 0.6) { cnt++; if (off < R) on++; }
      if (!clicked) { calm = e < R * 0.8 && !mv ? calm + 1 / fps : 0; if (calm > 0.05) { clicked = true; S.pressed(); time += t - t0; if (off < R) hits++; } }
    }
    if (!clicked) time += 2.2;
  }
  return { hit: hits / n, on: on / cnt, time: time / n };
}
const who = [['rail: near', { R: 2.2 }], ['rail: normal', { R: 1.2 }], ['rail: far', { R: 0.7, D: 12 }], ['rail: strafing 9 deg/s', { R: 1.5, speed: 9 }], ['rail: calm hands, far', { R: 0.7, D: 12, amp: 0.3 }],
  ['beam: still', { R: 1.2, beam: true }], ['beam: strafing 9 deg/s', { R: 1.5, speed: 9, beam: true }], ['beam: strafing 30 deg/s', { R: 2.5, speed: 30, beam: true }]];
// Steadiness costs a little time: the last small correction starts later. Limits for level 3 and 5 (the default): 2 points, 0.1 s
for (const [name, o] of part === 'hold' ? [] : part === 'rail' ? who.slice(0, 5) : part === 'beam' ? who.slice(5) : who) { // rail: shots that hit. beam: time on target
  const many = [...seeds, ...seeds.map((s) => s + 50), ...seeds.map((s) => s + 90)], r = [0, 3, 5, 7, 10].map((L) => { const q = many.map((s) => player(L, s, o)); return { L, v: mean(q.map((v) => (o.beam ? v.on : v.hit))), time: mean(q.map((v) => v.time)) }; });
  ok('player, ' + name, r.slice(1, 3).every((q) => q.v > r[0].v - 0.02 && (o.beam || q.time < r[0].time + 0.1)), r.map((q) => `L${q.L} ${(q.v * 100).toFixed(1)}%${o.beam ? '' : ' ' + (q.time * 1000).toFixed(0) + ' ms'}`).join(' | '));
}
// the same hand has to feel the same at every frame rate
{ const h = shake(3), f = (t) => [15 * mj((t - 1) / 0.25) + h(t)[0], h(t)[1], 0, 0], e = [60, 120, 240, 800].map((fps) => { const o = play(mk(6), f, 2.5, fps); return [path2(o, 0.3, 0.9), wide(o, 1.3, 2.4), o.pop()[1]]; });
  ok('60, 120, 240 and 800 fps feel alike', e.every((q) => Math.abs(q[2] - e[3][2]) < 0.4 && Math.abs(q[1] - e[3][1]) < 0.5), e.map((q) => q.map((v) => v.toFixed(2)).join('/')).join('  ')); }
{ const S = mk(0), h = shake(5), f = (t) => [...h(t), 3 * t, t], a = play(S, f, 1).pop(), b = f(1), c = f(0); ok('level 0 changes nothing', Math.abs(a[1] - (b[0] - c[0] + b[2])) < 1e-9 && Math.abs(a[2] - (b[1] - c[1] + b[3])) < 1e-9); }
{ // letting go: a roll-off after a rest is taken back, a quick nudge and a swipe are not
  const lift = (move, T) => { const S = mk(6); let x = 0, l = 0; S.run(0, 0, 0, 0, 0.004); S.touched(); for (let t = 0; t < T; t += 0.004) { const p = move(t); S.run(0, 0, p - l, 0, 0.004); l = p; x += S.x; } const q = S.lifted(); return [x + (q ? q[0] : 0), l]; };
  const [a] = lift((t) => 10 * mj(t / 0.2) + 0.6 * mj((t - 0.4) / 0.04), 0.44), [b, b0] = lift((t) => 1.2 * mj(t / 0.06), 0.06), [c, c0] = lift((t) => 20 * mj(t / 0.3), 0.18);
  ok('thumb lift: roll-off, nudge, swipe', Math.abs(a - 10) < 0.25 && Math.abs(b - b0) < 0.35 && Math.abs(c - c0) < 0.3, `${a.toFixed(2)} of 10 | ${b.toFixed(2)} of ${b0.toFixed(2)} | ${c.toFixed(2)} of ${c0.toFixed(2)} deg`); }
{ const S = mk(10); let s = 0; for (let i = 0; i < 4000; i++) { S.run(0.02, 0, 0, 0, 0.0025); s += S.x; } ok('a slow turn stays behind by the held radius at most', Math.abs(s - 80) < S.radius() + 0.45, s.toFixed(2) + ' of 80 deg'); }
{ const S = mk(10); let n = 0; for (const dt of [0, 1e-6, 5, NaN]) { S.run(1, 1, 1, 1, dt); if (!isFinite(S.x + S.y + S.g.ex + S.t.ex)) n++; } S.run(0, 0, 0, 0, 0.01); ok('odd frame times are harmless', !n && isFinite(S.x)); }
console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
