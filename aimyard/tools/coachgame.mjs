// The AI coach inside the real game: a scripted player with known habits (overshoots by 15%,
// weak to the left) plays drills through the normal input path; the report has to find it.
// usage: node tools/coachgame.mjs <port> [shotdir]
import { createRequire } from 'module'; const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [port, dir] = process.argv.slice(2); let bad = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, x); if (!c) bad++; };
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: dir ? 2 : 1 })).newPage();
p.on('pageerror', (e) => ok(false, 'page error', e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) ok(false, 'console', m.text().slice(0, 300)); });
// a clock the test controls: minutes of play in seconds. Drawing is a stub (no pixels needed while playing)
await p.addInitScript(() => { if (sessionStorage.getItem('real')) return; window.__T = 1000; performance.now = () => window.__T; window.MessageChannel = class { constructor() { this.port1 = {}; this.port2 = { postMessage() {} }; } }; window.requestAnimationFrame = () => 0;
  window.AimyardNative = { glStart: () => true, glReset() {}, takeGyro: () => '0,0', refreshRate: () => 120, recalibrate() {}, hasGyro: () => true, netPoll: () => '', lanStart() {}, lanList: () => '[]', netStop() {}, localIp: () => '', glSubmit: () => '0,0' }; });
await p.goto('http://localhost:' + port); await p.waitForFunction(() => window.__aimyardCoach);
if (dir) { await p.evaluate(() => document.querySelector('[data-tab=tCoach]').click()); await p.screenshot({ path: dir + '/coach0.png' }); }
const r = await p.evaluate(async () => {
  const A = __aimyard, S = A.S, C = window.__aimyardCoach; S.sound = false; S.trainCount = 0.05; const step = () => { window.__T += 4; A.tick(); }, g = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * Math.cos(6.28 * Math.random()), mj = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (10 - 15 * x + 6 * x * x); };
  const P = A.player, aimAt = (t) => { const dx = t.x - P.pos.x, dy = t.y - P.pos.y - 1.55, dz = t.z - P.pos.z; return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))]; };
  const reach = (ty, tp, ms) => { const y0 = P.yaw, p0 = P.pitch, t0 = window.__T; while (window.__T < t0 + ms) { const f = mj((window.__T + 4 - t0) / ms); P.yaw = y0 + (ty - y0) * f; P.pitch = p0 + (tp - p0) * f; step(); } }, wait = (ms) => { for (let e = window.__T + ms; window.__T < e;) step(); };
  for (const id of ['wall', 'sixer', 'wide']) {
    A.startScenario(id); wait(100); let n = 0;
    while (A.getRun() && A.getRun().phase === 'go' && n++ < 400) {
      const T = A.targets; if (!T.length) { wait(20); continue; } const t = T[Math.floor(Math.random() * T.length)]; wait(150 + 40 * Math.random());
      const [ty, tp] = aimAt(t.m.position), dy = ty - P.yaw, dp = tp - P.pitch, left = dy > 0 && Math.abs(dy) > Math.abs(dp) * 2.4; reach(P.yaw + dy * 1.15, P.pitch + dp * 1.15, 230); wait(60);
      const a = Math.atan2(t.r, 9.5), sl = left ? 1.1 : 0.3; reach(ty + g() * a * sl, tp + g() * a * sl, 110); wait(40); A.setFiring(true); step(); step(); A.setFiring(false); step();
    }
    wait(100);
  }
  for (const id of ['smooth', 'strafe']) { A.startScenario(id); wait(100); A.setFiring(true); const h = []; while (A.getRun() && A.getRun().phase === 'go') { const t = id === 'strafe' ? A.bot.pos.clone().setY(A.bot.pos.y + 0.9) : A.targets[0] && A.targets[0].m.position; if (t) h.push(aimAt(t)); const q = h[Math.max(0, h.length - 1 - 45)]; if (q) { P.yaw = q[0]; P.pitch = q[1]; } step(); } A.setFiring(false); }
  A.openMenu(); window.__T += 700; C.save(); await C.learn();
  return { shots: C.shots().length, tracks: C.tracks().length, size: (localStorage.getItem('aimyard.aim') || '').length };
});
ok(r.shots > 150, 'shots recorded', JSON.stringify(r)); ok(r.tracks > 20, 'tracking recorded');
await p.evaluate(() => { sessionStorage.setItem('real', '1'); const s = JSON.parse(localStorage.getItem('aimyard.coach')), k = Object.keys(s.days)[0]; for (let i = 1; i < 9; i++) { const d = {}; for (const q in s.days[k]) d[q] = Math.max(0, s.days[k][q] - i * 3 + Math.round(Math.random() * 6)); s.days['2020-01-0' + (9 - i)] = d; } localStorage.setItem('aimyard.coach', JSON.stringify(s)); window.__aimyardCoach.save = () => {}; });
await p.reload(); await p.waitForFunction(() => window.__aimyardCoach); // real clock, real drawing: also proves that the records survive a restart
await p.evaluate(() => document.querySelector('[data-tab=tCoach]').click()); await p.waitForFunction(() => { const r = window.__aimyardCoach.report(); return r && r.model; }, null, { timeout: 30000 }); await p.waitForTimeout(200);
const q = await p.evaluate(() => { const r = window.__aimyardCoach.report(); return { ids: r.findings.map((f) => f.id), flick: r.flick, track: r.track, auc: r.model.auc, skills: r.skills.map((s) => s.id + ' ' + s.v), text: document.getElementById('tCoach').innerText.slice(0, 700) }; });
console.log(JSON.stringify(q, null, 1)); ok(q.ids.includes('over'), 'finds the overshoot'); ok(q.ids.includes('dir') || q.ids.includes('vert'), 'finds the weak side'); ok(q.ids.includes('lag'), 'finds the tracking delay');
if (dir) { (await import('fs')).writeFileSync(dir + '/ls.json', await p.evaluate(() => JSON.stringify(localStorage))); await p.waitForTimeout(3500); for (let i = 0; i < 4; i++) { await p.evaluate((y) => { document.getElementById('menu').scrollTop = y; }, i * 330); await p.waitForTimeout(80); await p.screenshot({ path: `${dir}/coach${i + 1}.png` }); } }
const u = await p.evaluate(() => { const S = __aimyard.S, a = S.touch, b = document.querySelector('[data-sens]'); if (!b) return null; b.click(); const m = S.touch; document.querySelector('[data-undo]').click(); return [a, m, S.touch]; });
ok(u && u[1] < u[0] && u[2] === u[0], 'sensitivity trial and undo', JSON.stringify(u));
await p.evaluate(() => [...document.querySelectorAll('#tCoach [data-play]')].find((x) => x.dataset.play === 'coach').click()); await p.waitForFunction(() => __aimyard.getRun() && __aimyard.getRun().id === 'coach' && __aimyard.targets.length, null, { timeout: 15000 }); ok(true, 'AI drill starts');
await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
