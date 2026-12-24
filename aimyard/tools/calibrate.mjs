// Plays every drill with six simulated players (Bronze .. Nova) and prints the
// average scores: the source of TIERS in web/scenarios.js. It doubles as a smoke
// test, because every drill is run to its results screen.
//
// The simulated player is a simple motor model, not data from real people:
// reaction delay, Fitts-style flick time, noisy landings and delayed tracking.
//
// usage: serve web/ on a port, then   node tools/calibrate.mjs <port> [reps] [drill ids...]
import { createRequire } from 'module';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [port, reps = '2', ...only] = process.argv.slice(2);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async () => {
  const p = await (await b.newContext({ viewport: { width: 320, height: 160 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  await p.goto('http://localhost:' + port); await p.waitForFunction(() => window.__aimyard);
  await p.evaluate(() => { const S = __aimyard.S; S.trainCount = 0; S.gfxPreset = 'potato'; S.sound = false; S.vsync = true; S.fpsLimit = 5; });
  return p;
};
const play = async ([id, reps]) => {
  const A = __aimyard, P = A.player, S = A.S, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const g = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
  const at = (t, lead) => { const d = [t.x - P.pos.x, t.y - P.pos.y - 1.62, t.z - P.pos.z]; return [Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2])), Math.hypot(...d)]; };
  const L = { react: [0.36, 0.3, 0.26, 0.225, 0.195, 0.17], a: [0.2, 0.16, 0.13, 0.11, 0.095, 0.08], b: [0.24, 0.2, 0.17, 0.148, 0.13, 0.115], k: [0.1, 0.08, 0.064, 0.052, 0.043, 0.036], min: [0.012, 0.0095, 0.0075, 0.006, 0.005, 0.0042], check: [0.45, 0.55, 0.65, 0.73, 0.8, 0.86], tn: [0.052, 0.041, 0.033, 0.0265, 0.0215, 0.0175], tau: [0.16, 0.13, 0.11, 0.09, 0.075, 0.062] };
  const out = [];
  for (let k = 0; k < 6; k++) {
    let sum = 0, acc = 0;
    for (let r = 0; r < reps; r++) {
      A.startScenario(id);
      const run = A.getRun(), sc = run.sc, beam = sc.kind === 'orbs' || sc.kind === 'track' || (sc.kind === 'duel' && sc.weapon !== 'rail');
      let i = 0, mv = null, wait = 0.3, lock = null, ny = 0, np = 0, h = [], lastRail = 0, strafe = 1;
      const DT = 1 / 125, seen = new Map();
      while (run.phase !== 'done' && i < 125 * 200) {
        i++;
        const botT = sc.bot && A.bot.alive ? { x: A.bot.pos.x, y: A.bot.pos.y + 0.95, z: A.bot.pos.z, r: 0.45, bot: 1 } : null;
        let list = botT ? [botT] : A.targets.map((t) => ({ x: t.m.position.x, y: t.m.position.y, z: t.m.position.z, r: t.r, t }));
        if (sc.only) list = list.filter((q) => q.t === run.lit);
        if (sc.kind === 'gonogo') list = list.filter((q) => !q.t.red || q.t.fool || (q.t.fool === undefined && (q.t.fool = Math.random() < [0.16, 0.1, 0.07, 0.045, 0.03, 0.02][k])));
        for (const q of list) { const o = q.t || A.bot; if (!seen.has(o)) seen.set(o, i); }
        list = list.filter((q) => (i - seen.get(q.t || A.bot)) * DT > L.react[k]);
        A.setFiring(false);
        if (!sc.lock) { if (i % 70 === 0) strafe = Math.random() < 0.7 ? -strafe : strafe; A.setMove(sc.roam ? 0.6 : sc.kind === 'duel' ? (botT && Math.hypot(botT.x - P.pos.x, botT.z - P.pos.z) > 12 ? 1 : 0) : 0, strafe); } else A.setMove(0, 0);
        if (beam) {
          let q = list.find((x) => (x.t || A.bot) === lock);
          if (!q && list.length) { q = list.map((x) => { const a = at(x); return [Math.hypot(wrap(a[0] - P.yaw), a[1] - P.pitch), x]; }).sort((x, y) => x[0] - y[0])[0][1]; lock = q.t || A.bot; h = []; wait = L.a[k]; }
          wait -= DT;
          if (q && wait <= 0) {
            const a = at(q); h.push(a); const lat = Math.round(L.react[k] * 0.62 / DT), p0 = h[Math.max(0, h.length - 1 - lat)], p1 = h[Math.max(0, h.length - 9 - lat)];
            const n = Math.min(8, h.length - 1 - lat), vy = n > 0 ? wrap(p0[0] - p1[0]) / n : 0, vp = n > 0 ? (p0[1] - p1[1]) / n : 0;
            ny += (-ny * 3 * DT) + g() * L.tn[k] * Math.sqrt(6 * DT); np += (-np * 3 * DT) + g() * L.tn[k] * 0.6 * Math.sqrt(6 * DT);
            const ld = lat * 0.85, ey = wrap(p0[0] + vy * ld + ny - P.yaw), ep = p0[1] + vp * ld + np - P.pitch, c = 1 - Math.exp(-DT / L.tau[k]);
            P.yaw += ey * c + vy * 0.9; P.pitch += ep * c + vp * 0.9;
          }
          A.setFiring(!!q || !!sc.bot);
        } else if (mv) {
          mv.t += DT; const f = Math.min(1, mv.t / mv.T), s = f * f * (3 - 2 * f);
          const cur = list.find((x) => (x.t || A.bot) === mv.o);
          if (!cur) { mv = null; wait = 0.08; } else {
            // moving targets: aim at where it will be, judged by its speed
            const a = at(cur), ty = a[0] + mv.ey, tp = a[1] + mv.ep;
            P.yaw = mv.y0 + wrap(ty - mv.y0) * s; P.pitch = mv.p0 + (tp - mv.p0) * s;
            if (f >= 1 && sc.dwell && Math.hypot(mv.ey, mv.ep) < Math.atan2(cur.r, a[2])) { // stop and hold: the hand shakes until the target pops
const q = [0.5, 0.42, 0.34, 0.27, 0.2, 0.15][k] / 57.3; ny += -ny * 12 * DT + g() * q * Math.sqrt(24 * DT); np += -np * 12 * DT + g() * q * 0.8 * Math.sqrt(24 * DT); P.yaw += ny; P.pitch += np; mv.ey *= 1 - DT * 4; mv.ep *= 1 - DT * 4;
            } else if (f >= 1) {
              const off = Math.hypot(mv.ey, mv.ep), ra = Math.atan2(cur.r, a[2]);
              if (off > ra && (sc.dwell || Math.random() < L.check[k])) { const s0 = Math.max(L.min[k], off * L.k[k] * 1.5); mv = { o: mv.o, t: 0, T: 0.11 + L.a[k] * 0.4, y0: P.yaw, p0: P.pitch, ey: g() * s0, ep: g() * s0 }; }
              else { A.setFiring(true); mv = null; wait = 0; }
            }
          }
        } else if ((wait -= DT) <= 0 && list.length && (sc.kind !== 'skeet' || run.elapsed - (run.lastShot || -9) > 0.3)) {
          if (sc.kind === 'duel' && P.railCd > 0.25) { /* reloading */ } else {
            const q = list.map((x) => { const a = at(x); return [Math.hypot(wrap(a[0] - P.yaw), a[1] - P.pitch), x, a]; }).sort((x, y) => x[0] - y[0])[0], D = q[0], ra = Math.atan2(q[1].r, q[2][2]);
            const v = q[1].t ? Math.hypot(q[1].t.vx, q[1].t.vy) / q[2][2] : Math.hypot(A.bot.vel.x, A.bot.vel.y) / q[2][2];
            const sd = Math.max(L.min[k], D * L.k[k] * 0.5) + v * L.react[k] * 0.16;
            mv = { o: q[1].t || A.bot, t: 0, T: L.a[k] + L.b[k] * Math.log2(1 + D / (ra * 2)), y0: P.yaw, p0: P.pitch, ey: g() * sd, ep: g() * sd * 0.8 };
          }
        }
        P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch));
        A.simFull(1);
        if (i % 1500 === 0) await new Promise((f) => setTimeout(f, 0));
      }
      if (run.phase !== 'done') throw new Error(id + ' never finished');
      const last = A.STATS[id].runs.at(-1); sum += last.s; acc += last.a;
    }
    out.push([Math.round(sum / reps), Math.round(acc / reps)]);
  }
  return out;
};
const first = await open();
const ids = only.length ? only : await first.evaluate(() => Object.keys(__aimyard.training.SCENARIOS).filter((k) => k !== 'reflex')); // reflex runs on the real clock
const pages = [first, ...(await Promise.all([1, 2, 3].map(open)))], res = {}, q = ids.slice();
await Promise.all(pages.map(async (p) => { while (q.length) { const id = q.shift(); try { res[id] = await p.evaluate(play, [id, +reps]); } catch (e) { console.error('FAIL', id, e.message.split('\n')[0]); } } }));
for (const id of ids) if (res[id]) console.log(id.padEnd(9), res[id].map((x) => `${x[0]} (${x[1]}%)`.padStart(13)).join(''));
// thresholds: always rising, a little below the average of that skill level, two significant digits
const nice = (v) => { const m = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1); return Math.round(v / m) * m; };
console.log('\nTIERS');
for (const id of ids) if (res[id]) { const o = []; res[id].forEach((x, i) => { const v = nice(x[0] * 0.93), min = i ? nice(o[i - 1] * 1.08) : 100; o.push(Math.max(v, min)); }); console.log(`  ${id}: [${o.join(', ')}],`); }
await b.close();
