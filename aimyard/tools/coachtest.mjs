// Does the AI coach find what is really wrong? Simulated players with one known fault each
// play through the real recorder; the matching finding has to come out, near the top, and
// a clean player must not be told off for things he does not do.   node tools/coachtest.mjs
import { AimRecorder, HitModel, analyze, nextTarget, FIGHT0 } from '../web/coach.js';
const DEG = Math.PI / 180;
function rng(seed) { let s = seed; const u = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; const g = () => Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.2832 * u()); return { u, g }; }
const mj = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (10 - 15 * x + 6 * x * x); }; // minimum-jerk reach
const wave = (seed, amp) => { const { u } = rng(seed), W = []; for (let i = 0; i < 9; i++) W.push([6.2832 * (i < 4 ? 2.5 + u() * 2 : 7 + u() * 4), amp * 0.45 * (i < 4 ? 1 : 0.6), u() * 6.28, u() * 6.28]); return (t) => { let x = 0, y = 0; for (const [w, a, p, q] of W) { x += a * Math.sin(w * t / 1000 + p); y += a * Math.sin(w * t / 1000 + q); } return [x, y]; }; };
// P.hg, P.ht: shake of gyro and thumb (degrees), P.fight: the phone tilts against the thumb, P.knock: a tap knocks the phone. P.steadied: share of the shake that reaches the screen
function play(P, n, seed) {
  const { u, g } = rng(seed), real = new AimRecorder(), shots = []; let t = 1000, yaw = 0, pitch = 0;
  const wg = wave(seed + 5, P.hg || 0), wt = wave(seed + 9, P.ht || 0), gs = P.fight ? -0.35 : 0.3; let tapT = -1e9;
  const off = (t) => { const a = wg(t), b = wt(t), e = (t - tapT) / 1000, k = P.knock && e > 0 && e < 0.4 ? P.knock * Math.sin(Math.min(1, e / 0.12) * Math.PI) : 0; return [a, b, k]; };
  const R = { sample(t, y, p) { const [a, b, k] = off(t), s = P.steadied === undefined ? 1 : P.steadied; real.sample(t, y + (a[0] + b[0]) * s * DEG, p + (a[1] + b[1] - k) * s * DEG, P.old ? undefined : { gx: y / DEG * gs + a[0], gy: p / DEG * gs + a[1] - k, tx: y / DEG * (1 - gs) + b[0], ty: p / DEG * (1 - gs) + b[1] }); } };
  const hold = (ms, vy = 0, vp = 0) => { for (let e = t + ms; t < e; t += 7 + u() * 2) { yaw += vy * 0.008; pitch += vp * 0.008; R.sample(t, yaw + g() * 0.02 * DEG, pitch + g() * 0.02 * DEG); } };
  hold(300);
  for (let k = 0; k < n; k++) {
    const sess = k / n * 28, mov = P.moving ? (u() < 0.5 ? -1 : 1) * (10 + 12 * u()) * DEG : 0, r = (P.r || 1.7) * DEG * (0.8 + 0.5 * u());
    const D = (6 + 30 * u()) * DEG, a = u() * 6.2832, born = t; let ty = yaw - Math.cos(a) * D, tp = Math.max(-0.7, Math.min(0.7, pitch + Math.sin(a) * D * 0.7));
    const tgt = (tt) => ty - mov * (tt - born) / 1000; // yaw + is left, mov + is to the right
    hold((P.react || 190) + 40 * Math.abs(g()));
    const goal = (tt) => tgt(tt), dx = goal(t + 150) - yaw, dy = tp - pitch, dir = (Math.atan2(dy, -dx) / DEG + 360) % 360;
    let gain = (P.gain || 0.97) + (P.gsd || 0.05) * g(), noise = P.noise || 0.35;
    if (P.badDir !== undefined && Math.abs(((dir - P.badDir + 540) % 360) - 180) < 24) noise *= 4;
    if (P.tired && sess > 18) noise *= 2.4; if (P.cold && sess < 4) noise *= 2.6;
    const T = 150 + 60 * Math.log2(1 + Math.hypot(dx, dy) / r / 2), y0 = yaw, p0 = pitch, t0 = t, side = 0.03 * g();
    while (t < t0 + T) { t += 7 + u() * 2; const f = mj((t - t0) / T) * gain; yaw = y0 + dx * f - dy * f * side; pitch = p0 + dy * f + dx * f * side; R.sample(t, yaw, pitch); }
    for (let c = 0; c < (P.corr || 1); c++) { hold(P.gapMs || 25); const T2 = 90, y1 = yaw, p1 = pitch, k2 = c === (P.corr || 1) - 1 ? 1 : 0.5, ex = goal(t + T2) - (P.lag ? 0 : 0) - y1 + g() * r * noise, ey = tp - p1 + g() * r * noise, t1 = t; const cut = P.rush ? 0.45 : 1; while (t < t1 + T2 * cut) { t += 7 + u() * 2; const f = mj((t - t1) / T2) * k2; yaw = y1 + ex * f; pitch = p1 + ey * f; R.sample(t, yaw, pitch); } }
    if (!P.rush) { const w = P.wait === undefined ? 45 : P.wait; hold(w, P.stopsFirst ? 0 : -mov, 0); }
    if (P.bias) { yaw -= P.bias * r; R.sample(t += 8, yaw, pitch); }
    const [oa, ob, ok_] = off(t), sd = P.steadied === undefined ? 1 : P.steadied, Y = yaw + (oa[0] + ob[0]) * sd * DEG, Q = pitch + (oa[1] + ob[1] - ok_) * sd * DEG, hx = (Y - tgt(t)) / r, hy = (Q - tp) / r, hit = Math.hypot(hx, hy) <= 1;
    shots.push(real.shot(t, Y, Q, { yaw: tgt(t), pitch: tp, rx: r, ry: r, vx: mov, vy: 0, born }, hit, { time: k, src: 0, weapon: 0, pspd: 0, air: 0, sess, dist: 10, sens: 0.22 })); tapT = t;
  }
  return shots;
}
function trackPlay(P, secs, seed) {
  const { u, g } = rng(seed), R = new AimRecorder(), out = []; let x = 0, v = 20, next = 0, aim = 0, ay = 0, y = 0; const hist = [];
  for (let t = 0; t < secs * 1000; t += 8) {
    if (t > next) { v = (u() < 0.5 ? -1 : 1) * (14 + 22 * u()); next = t + 500 + 700 * u(); }
    x += v * 0.008; y = 3 * Math.sin(t / 700); hist.push([x, y, v]);
    const [hx, hy] = hist[Math.max(0, hist.length - 1 - Math.round((P.lag || 70) / 8))];
    aim += (hx * (P.tgain || 1) - aim) * (P.tgain ? 1 : 0.6); ay += (hy - ay) * 0.6; const sh = P.shake ? g() * 0.35 : g() * 0.01, a2 = aim + sh;
    if (P.shake) aim = a2;
    const r = 2.6, on = Math.hypot(a2 - x, ay - y) < r;
    const rec = R.track(t, -a2 * DEG, ay * DEG, { yaw: -x * DEG, pitch: y * DEG, rx: r * DEG, ry: r * DEG, key: 1 }, on, { time: t, src: 0, dist: 10, pspd: 0, air: 0, sess: 5, sens: 0.22 });
    if (rec) out.push(rec);
  }
  return out;
}
const P = {
  clean: [{}, null], overshoot: [{ gain: 1.17 }, 'over'], short: [{ gain: 0.78 }, 'under'], random: [{ gsd: 0.27 }, 'spread'], weakLeft: [{ badDir: 180 }, 'dir'], weakUp: [{ badDir: 90 }, 'dir'],
  biasRight: [{ bias: 0.45 }, 'bias'], corrections: [{ corr: 3, gapMs: 40 }, 'corr'], slowStart: [{ react: 380 }, 'react'], tired: [{ tired: true, noise: 0.42 }, 'tired'], cold: [{ cold: true, noise: 0.42 }, 'cold'],
  rushed: [{ rush: true, noise: 0.3, gain: 0.9, gsd: 0.08 }, 'calm|rush'], behind: [{ moving: true, stopsFirst: true, wait: 70 }, 'behind'], waits: [{ wait: 260 }, 'hesit'],
  cleanOld: [{ old: true }, null], gyroShake: [{ hg: 0.9, wait: 150 }, 'float', (r) => r.land.from === 'gyro' && r.set.steady > 0], thumbShake: [{ ht: 0.9, wait: 150 }, 'float', (r) => r.land.from === 'thumb'], bothShake: [{ hg: 0.7, ht: 0.7, wait: 150 }, 'float', (r) => r.land.from === 'both'],
  smallShake: [{ hg: 0.12, wait: 60 }, null], steadied: [{ hg: 0.9, wait: 60, steadied: 0.15 }, null], fighting: [{ fight: true }, 'fight', (r) => r.set.steadySwipe], knocked: [{ knock: 1.4 }, 'knock', (r) => r.set.steadyTap],
};
let bad = 0;
const pick = process.argv.slice(2);
for (const [name, [p, want, also]] of Object.entries(P)) {
  if (pick.length && !pick.includes(name)) continue;
  const res = []; let ms = 0, au = [];
  for (const seed of [1, 2, 3]) { const s = play(p, 360, seed * 977), t0 = performance.now(), m = await new HitModel().fit(s); ms += performance.now() - t0; const r = analyze(s, [], FIGHT0(), m); au.push(m.auc.toFixed(2)); res.push({ r, ids: r.findings.map((f) => f.id), acc: r.acc }); if (seed === 1) res.first = r; }
  const F1 = want && res.first.findings.find((f) => want.split('|').includes(f.id)), extra = !also || (F1 && also(Object.assign({ set: F1.set || {} }, res.first)));
  const okay = extra && want ? res.filter((x) => x.ids.slice(0, 3).some((i) => want.split('|').includes(i))).length >= 2 : res.every((x) => x.ids.length <= 1);
  if (!okay) bad++; const f = res.first.flick;
  console.log(okay ? 'ok  ' : 'FAIL', name.padEnd(12), 'want', String(want).padEnd(10), 'got', res.map((x) => x.ids.slice(0, 4).join(',') || '-').join(' | '), ` acc ${res.map((x) => (x.acc * 100).toFixed(0)).join('/')} auc ${au.join('/')} train ${Math.round(ms / 3)}ms`, `ratio ${f.ratio.toFixed(2)} spread ${f.spread.toFixed(2)} react ${f.react.toFixed(0)} move ${f.move} settle ${f.settle} corr ${f.corr.toFixed(1)}`, res.first.land ? `| land rel ${res.first.land.rel.toFixed(2)} wob ${res.first.land.wob.toFixed(2)} g ${res.first.land.gyro.toFixed(2)} t ${res.first.land.thumb.toFixed(2)} ${res.first.land.from} opp ${res.first.land.opp.toFixed(2)} knock ${res.first.land.knock.toFixed(2)}` : '');
}
for (const [name, p, want] of [['trk clean', {}, null], ['trk late', { lag: 210 }, 'lag|turn'], ['trk shaky', { shake: 1 }, 'shake'], ['trk slow', { tgain: 0.75 }, 'gainlow']]) {
  if (pick.length && !pick.includes('track')) continue;
  const res = [1, 2].map((s) => analyze([], trackPlay(p, 60, s * 31), FIGHT0(), null)), okay = res.every((r) => { const ids = r.findings.map((f) => f.id); return want ? ids.slice(0, 2).some((i) => want.split('|').includes(i)) : !ids.length; });
  if (!okay) bad++; const k = res[0].track; console.log(okay ? 'ok  ' : 'FAIL', name.padEnd(12), 'want', want, 'got', res.map((r) => r.findings.map((f) => f.id).join(',') || '-').join(' | '), k ? `on ${k.on.toFixed(2)} lag ${k.lag} gain ${k.gain.toFixed(2)} behind ${k.behind.toFixed(2)} shake ${k.shake.toFixed(2)} turn ${k.turn}` : '');
}
{ // the drill has to pick the weak side more often
  const s = play({ badDir: 180 }, 360, 5), m = await new HitModel().fit(s); let l = 0; const { u } = rng(9); for (let i = 0; i < 800; i++) { const q = nextTarget(s, m, u); if (Math.abs(q.dir - 180) < 45) l++; } const okay = l / 800 > 0.32; if (!okay) bad++; console.log(okay ? 'ok  ' : 'FAIL', 'drill aims at the weak side:', (l / 8).toFixed(0) + '% of targets (25% would be chance)');
}
console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
