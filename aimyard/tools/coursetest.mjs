// The Steady Hands course without a browser: hands with one known fault each have to get that verdict,
// that rule and a sensible level.   node tools/coursetest.mjs
import { judge, sum, advance, diagnose, cue, words, LEVELS, TEST } from '../web/course.js';
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n.padEnd(46), x); if (!c) bad++; };
const rng = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }, mj = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (10 + x * (-15 + 6 * x)); };
// H: over / short (share of the distance), g / t: shake of phone and thumb (degrees), slide: the thumb goes on after landing, tilt: the phone does
function target(H, l, u, way = 'both') {
  const D = l.D[0] + u() * (l.D[1] - l.D[0]), a = u() * 6.28, W = [0, 1, 2, 3, 4, 5].map((i) => [6.28 * (i < 3 ? 1.6 + u() * 2 : 8 + u() * 3), i < 3 ? 0.45 : 0.15, u() * 6, u() * 6]), sh = (t, amp) => { let x = 0, y = 0; for (const [w, k, p, q] of W) { x += k * Math.sin(w * t + p); y += k * Math.sin(w * t + q); } return [x * amp, y * amp]; };
  const hg = way === 'thumb' ? 0 : H.g || 0, ht = way === 'gyro' ? 0 : H.t || 0, T = 0.16 + 0.011 * D, first = H.over ? 1 + H.over : H.short ? 1 - H.short : 1, q = [], e = (u() - 0.5) * l.r * 0.5; let held = 0, prev = 0;
  const s0 = sh(0, 1);
  for (let t = 0; t < 6; t += 0.005) { // reaction, first push, second push that corrects it, then hold
    const m = mj((t - 0.2) / T) * (first * D + e) + mj((t - 0.2 - T - 0.13) / 0.14) * (1 - first) * D, S = sh(t, 1), land = Math.max(0, t - 0.2 - T), dr = H.slide && land > 0 ? H.slide * Math.sin(Math.min(1, land / 0.3) * Math.PI) : 0, di = H.tilt && land > 0 ? H.tilt * Math.sin(Math.min(1, land / 0.3) * Math.PI) : 0;
    const gx = (S[0] - s0[0]) * hg + (way === 'gyro' ? m * Math.cos(a) : 0) - di * Math.sin(a), gy = (S[1] - s0[1]) * hg + (way === 'gyro' ? m * Math.sin(a) : 0) + di * Math.cos(a), tx = (S[1] - s0[1]) * ht + (way === 'gyro' ? 0 : m * Math.cos(a)) - dr * Math.sin(a), ty = (S[0] - s0[0]) * ht + (way === 'gyro' ? 0 : m * Math.sin(a)) + dr * Math.cos(a);
    const x = gx + tx - D * Math.cos(a), y = gy + ty - D * Math.sin(a); q.push({ t: t * 1000, x, y, gx, gy, tx, ty });
    if (Math.hypot(x, y) <= l.r) { held += t - prev; if (held >= (l.hold || 0.12)) break; } else held = 0; prev = t;
  }
  return judge(q, l.r);
}
const round = (H, l, seed, way) => { const u = rng(seed * 7717 + 3); return sum(Array.from({ length: 24 }, () => target(H, l, u, way))); };
const show = (s) => `clean ${Math.round(s.clean * 100)}% over ${s.over} float ${s.float} short ${s.short} src ${s.src || '-'} ${s.time.toFixed(2)} s`;
for (const [name, H, want, src] of [['calm hands', { g: 0.1, t: 0.05 }, ''], ['flies past', { over: 0.22, g: 0.1 }, 'over'], ['stops short', { short: 0.3, g: 0.1 }, 'short'], ['phone tilts on after landing', { tilt: 3, g: 0.1 }, 'float', 'gyro'], ['thumb slides on', { slide: 3, g: 0.05 }, 'float', 'thumb'], ['phone sways', { g: 1.2 }, 'float', 'gyro']]) {
  const r = [1, 2, 3].map((s) => round(H, TEST, s)); ok(name, r.every((s) => s.fault === want && (!src || s.src === src)), show(r[0])); if (want) console.log('       ' + words(r[0]) + ' -> ' + cue(r[0]));
}
{ const all = (H, s) => ({ thumb: round(H, TEST, s, 'thumb'), gyro: round(H, TEST, s + 1, 'gyro'), both: round(H, TEST, s + 2) });
  const a = diagnose(all({ g: 2.2, t: 0.05 }, 5)), b = diagnose(all({ t: 2.2, g: 0.05 }, 5)), c = diagnose(all({ g: 0.1, t: 0.05 }, 5)), d = diagnose(all({ over: 0.25, g: 0.1 }, 5));
  ok('test: shaky phone', a.best === 'thumb' && a.weak === 'gyro' && a.level <= 2, a.why + ' ' + a.rule); ok('test: shaky thumb', b.best === 'gyro' && b.weak === 'thumb', b.why + ' ' + b.rule); ok('test: calm hands', c.best === 'both' && c.level >= 4, c.why + ' level ' + c.level); ok('test: flies past', d.best === 'both' && /too fast/.test(d.rule) && d.set && d.set.touch < 1, d.rule); ok('test: too few targets gives no verdict', diagnose({ both: sum([]) }) === null); }
{ const climb = (H, n) => { let l = 1; const p = []; for (let i = 0; i < n; i++) { l = advance(l, round(H(i), LEVELS[l - 1], i + 1)); p.push(l); } return p; };
  const good = climb(() => ({ g: 0.08, t: 0.04 }), 20), poor = climb(() => ({ g: 2.4 }), 12), learn = climb((i) => ({ g: 2.2 * Math.exp(-i / 9), over: 0.15 * Math.exp(-i / 9) }), 40);
  ok('calm hands climb', good.at(-1) >= 12, good.join(' ')); ok('shaky hands stay where it is easy', Math.max(...poor) <= 4, poor.join(' ')); ok('who improves moves up', learn.at(-1) > learn[5] + 4, learn.join(' ')); }
ok('the hold leaves time to pass', LEVELS.every((l) => l.limit > l.hold + 0.8), ''); ok('odd input', judge([], 1).v === 'dead' && sum([]).n === 0 && advance(3, sum([])) === 3);
console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
