// Steady aim and the coach in the real game: shaky hands on gyro and glass, through the normal input path.
// The coach has to name the problem, its button has to fix it, and the comparison has to say so.
// usage: node tools/steadygame.mjs <port> [shotdir]
import { createRequire } from 'module'; const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [port, dir] = process.argv.slice(2); let bad = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, x); if (!c) bad++; };
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: dir ? 2 : 1 })).newPage();
p.on('pageerror', (e) => ok(false, 'page error', e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) ok(false, 'console', m.text().slice(0, 300)); });
await p.addInitScript(() => { if (sessionStorage.getItem('real')) return; window.__T = 1000; window.__D = 1.7e12; const D0 = Date.now; Date.now = () => (window.__D ? window.__D + window.__T : D0()); performance.now = () => window.__T; window.MessageChannel = class { constructor() { this.port1 = {}; this.port2 = { postMessage() {} }; } }; window.requestAnimationFrame = () => 0;
  window.__g = [0, 0]; const pop = () => { const s = window.__g.join(','); window.__g = [0, 0]; return s; };
  window.AimyardNative = { glStart: () => true, glReset() {}, takeGyro: pop, refreshRate: () => 120, recalibrate() {}, hasGyro: () => true, netPoll: () => '', lanStart() {}, lanList: () => '[]', netStop() {}, localIp: () => '', glSubmit: pop }; });
await p.goto('http://localhost:' + port); await p.waitForFunction(() => window.__aimyardCoach);
const snap = async (n, sel) => { if (!dir) return; if (sel) await p.evaluate((q) => { const e = document.querySelector(q); if (e) e.scrollIntoView({ block: 'center' }); }, sel); await p.screenshot({ path: `${dir}/${n}.png` }); };
await p.evaluate(() => {
  const A = __aimyard, S = A.S, P = A.player, R = 180 / Math.PI, el = document.getElementById('touch'); S.sound = false; S.trainCount = 0.05; S.trainPace = false;
  let s = 77; const u = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }, W = [];
  for (let i = 0; i < 10; i++) W.push([6.28 * (i < 5 ? 2 + u() * 2.4 : 7 + u() * 4), (i < 5 ? 0.24 : 0.13), u() * 6, u() * 6]);
  const H = window.__H = { amp: 1, tx: 700, ty: 200, on: false, shake(t) { let x = 0, y = 0; for (const [w, a, p, q] of W) { x += a * Math.sin(w * t / 1000 + p); y += a * Math.sin(w * t / 1000 + q); } return [x * this.amp, y * this.amp]; } };
  let last = H.shake(1000);
  const ev = (type) => { const e = new PointerEvent(type, { pointerId: 5, clientX: H.tx, clientY: H.ty, bubbles: true }); el.dispatchEvent(e); };
  H.down = () => { H.tx = 700; H.ty = 200; H.on = true; ev('pointerdown'); }; H.up = () => { H.on = false; ev('pointerup'); };
  // one frame: gyro degrees and thumb degrees (yaw + = left, pitch + = up)
  H.step = (gy = 0, gp = 0, ty = 0, tp = 0) => { window.__T += 4; const h = H.shake(window.__T); window.__g[0] += (gy + h[0] - last[0]) / R / S.gyroScale; window.__g[1] += (gp + h[1] - last[1]) / R / S.gyroScale / S.gyroV; last = h; if (ty || tp) { const k = S.touch * 0.01 * R; H.tx -= ty / k; H.ty -= tp / k; ev('pointermove'); } A.tick(); };
  H.at = (t) => { const dx = t.x - P.pos.x, dy = t.y - P.pos.y - 1.55, dz = t.z - P.pos.z; return [Math.atan2(-dx, -dz) * R, Math.atan2(dy, Math.hypot(dx, dz)) * R]; };
  const mj = (x) => x * x * x * (10 + x * (-15 + 6 * x));
  H.move = (dy, dp, ms, thumb) => { let f0 = 0; for (let t = 4; t <= ms; t += 4) { const f = mj(t / ms), d = f - f0; f0 = f; if (thumb) H.step(-0.12 * dy * d, -0.12 * dp * d, 1.12 * dy * d, 1.12 * dp * d); else H.step(dy * d, dp * d); } };
  H.wait = (ms) => { for (let t = 0; t < ms; t += 4) H.step(); };
  H.play = (id, shots) => { A.startScenario(id); H.wait(120); let n = 0; while (n < shots && A.getRun() && A.getRun().phase === 'go') {
    const T = A.targets; if (!T.length) { H.wait(20); continue; } const q = T[Math.floor(u() * T.length)]; H.wait(170); const go = (thumb, ms) => { const [y, p] = H.at(q.m.position); H.move((y - P.yaw * R) * (0.97 + 0.04 * u()), (p - P.pitch * R) * (0.97 + 0.04 * u()), ms, thumb); };
    H.down(); go(true, 230); H.wait(60); H.up(); H.wait(60); go(false, 100); H.wait(130); A.setFiring(true); H.step(); H.step(); A.setFiring(false); H.step(); n++; } return n; };
});
// ---- the input path itself
const q = await p.evaluate(() => {
  const A = __aimyard, S = A.S, P = A.player, H = __H, R = 180 / Math.PI, out = {}, run = (f) => { A.startScenario('pin'); H.wait(120); P.yaw = P.pitch = 0; return f(); }, still = () => { let len = 0, y = P.yaw, p = P.pitch; for (let i = 0; i < 500; i++) { H.step(); len += Math.hypot(P.yaw - y, P.pitch - p) * R; y = P.yaw; p = P.pitch; } return len / 2; };
  out.def = [S.steady, S.steadySwipe, S.steadyTap];
  for (const L of [0, 5, 10]) { S.steady = L; out['still' + L] = +run(still).toFixed(2); }
  H.amp = 0; for (const L of [0, 5]) { S.steady = L; out['gyro' + L] = run(() => { H.move(30, 0, 240); H.wait(300); return +(P.yaw * R).toFixed(2); }); S.steadySwipe = false; out['thumb' + L] = run(() => { H.down(); for (let t = 0; t < 240; t += 4) H.step(0, 0, 0.5, 0); H.wait(300); H.up(); H.step(); return +(P.yaw * R).toFixed(2); }); S.steadySwipe = true; }
  S.gyro = false; S.steady = 5; H.amp = 1; out.off = run(still); S.gyro = true; S.gyroInv = true; H.amp = 0; out.inv = run(() => { H.move(0, 10, 200); H.wait(200); return +(P.pitch * R).toFixed(1); }); S.gyroInv = false; H.amp = 1; A.openMenu(); return out;
});
ok(q.def[0] === 0, 'off unless somebody wants it', q.def.join()); ok(q.still5 < q.still0 * 0.45 && q.still10 < q.still5, 'holding still: wandering per second', `off ${q.still0}, 5 ${q.still5}, 10 ${q.still10} deg`);
ok(Math.abs(q.gyro0 - 30) < 0.1 && Math.abs(q.gyro5 - 30) < 0.4, 'gyro flick keeps its length', `${q.gyro0} / ${q.gyro5} of 30`); ok(Math.abs(q.thumb0 - 30) < 0.1 && Math.abs(q.thumb5 - 30) < 0.4, 'thumb flick keeps its length', `${q.thumb0} / ${q.thumb5} of 30`);
ok(q.off === 0, 'gyro off stays off'); ok(Math.abs(q.inv + 10) < 0.4, 'inverted gyro stays inverted', q.inv);
// ---- the coach
if (dir) { await p.evaluate(() => { const S = __aimyard.S; S.steady = 0; __H.play('pin', 45); __H.wait(61000); }); await snap('result'); ok(await p.evaluate(() => [...document.querySelectorAll('#results .row button:not(.hidden)')].every((b) => b.getBoundingClientRect().bottom <= innerHeight)), 'all buttons on the screen'); ok(/floats/.test(await p.evaluate(() => document.getElementById('resTip').textContent)), 'also when most shots miss'); await p.evaluate(() => { __aimyard.openMenu(); window.__T += 700; document.querySelector('[data-tab=tSet]').click(); }); await snap('settings', '#sSteady'); }
const r = await p.evaluate(async () => { const A = __aimyard, H = __H, C = __aimyardCoach; A.S.steady = 0; A.S.steadySwipe = A.S.steadyTap = false; for (const id of ['pin', 'headline']) { H.play(id, 45); if (id === 'pin') { H.wait(61000); const f = document.getElementById('resFix'); window.__fix = [f.classList.contains('hidden'), f.textContent.trim(), document.getElementById('resTip').textContent]; } A.openMenu(); window.__T += 700; } C.save(); await C.learn(); C.refresh(); const x = C.report(); return { ids: x.findings.map((f) => f.id), acc: x.acc, land: x.land, f: x.findings.find((f) => f.id === 'float'), fix: window.__fix }; });
ok(r.ids[0] === 'float', 'names the floating aim first', r.ids.join()); ok(r.land && r.land.from === 'gyro', 'and where it comes from', JSON.stringify(r.land)); if (r.f) console.log('     ', r.f.why, '\n     ', r.f.fix); ok(r.fix[0] && /floats/.test(r.fix[2]) && /STEADY HANDS/.test(r.fix[2]), 'results screen sends to the course, no filter offered', r.fix[2]);
const page = async (n) => { if (dir) { await p.evaluate(() => { document.querySelector('[data-tab=tCoach]').click(); }); await p.screenshot({ path: `${dir}/${n}.png` }); } }; await p.evaluate(() => document.querySelector('[data-tab=tCoach]').click()); await page('coach1'); await snap('cards', '.cCard .cFoot');
if (dir) { await p.evaluate(() => { const e = [...document.querySelectorAll('.cBox h4')].find((x) => /Your hands/.test(x.textContent)); e.scrollIntoView(); }); await p.screenshot({ path: dir + '/hands.png' }); }
const w = await p.evaluate(async () => { const A = __aimyard, S = A.S, H = __H, C = __aimyardCoach, e = [...document.querySelectorAll('[data-set]')].find((x) => /AIM HELP/.test(x.textContent)), txt = e.textContent; e.click(); const lv = S.steady, slider = document.getElementById('sSteady').value, t0 = document.querySelector('.cUndo span').textContent; window.__T += 2000; for (const id of ['pin', 'headline']) { H.play(id, 45); A.openMenu(); window.__T += 700; } C.save(); C.refresh(); return { txt, lv, slider, t0, t1: document.querySelector('.cUndo span').textContent, ids: C.report().findings.map((f) => f.id), land: C.report().land, saved: JSON.parse(localStorage.getItem('aimyard.settings')).steady }; });
ok(w.lv === 6 && w.slider === '6' && w.saved === 6, 'one tap sets it', w.txt); ok(/more shots/.test(w.t0), 'asks for shots first', w.t0); ok(/It helps/.test(w.t1), 'compares before and after', w.t1); ok(w.land.rel < r.land.rel * 0.5, 'the aim stands now', `${r.land.wob.toFixed(2)} -> ${w.land.wob.toFixed(2)} deg, left: ${w.ids.join() || 'nothing'}`); await page('coach2'); await snap('trial', '.cUndo');
const z = await p.evaluate(() => { document.querySelector('[data-undo]').click(); return [__aimyard.S.steady, !!document.querySelector('.cUndo')]; }); ok(z[0] === 0 && !z[1], 'undo', z.join());
// ---- stop and hold: needs no shot, pops after the hold, slipping off costs
const h = await p.evaluate(() => { const A = __aimyard, P = A.player, H = __H, R = 180 / Math.PI; H.amp = 0; A.S.steady = 5; A.startScenario('plant'); H.wait(120); const run = A.getRun(), t = A.targets[0], [y, p] = H.at(t.m.position), o = {}; const set = (d) => { P.yaw = (y + d) / R; P.pitch = p / R; }; set(0); H.wait(200); o.early = run.hits; set(8); H.wait(80); o.slips = run.slips; set(0); H.wait(300); o.again = run.hits; H.wait(120); o.pop = run.hits; o.tries = run.shots; o.next = A.targets.length; A.setFiring(true); H.step(); A.setFiring(false); H.step(); o.shot = run.shots; o.score = run.score;
  let n = 0; while (A.getRun().phase === 'go' && n++ < 200) { const q = A.targets[0]; if (q) { const [a, b] = H.at(q.m.position); H.move(a - P.yaw * R, b - P.pitch * R, 200); } H.wait(400); } o.stats = document.getElementById('resStats').textContent; o.tip = document.getElementById('resTip').textContent; o.rank = document.getElementById('resRank').textContent; return o; });
ok(h.early === 0 && h.slips === 1 && h.again === 0 && h.pop === 1 && h.tries === 2 && h.next === 1 && h.shot === h.tries, 'stop and hold', JSON.stringify(h)); if (dir) await p.screenshot({ path: dir + '/plant.png' });
await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
