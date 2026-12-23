// Functional checks in a real browser.  usage: serve web/, then  node tools/check.mjs <port> [screenshot dir]
import { createRequire } from 'module';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [port, shots] = process.argv.slice(2), url = 'http://localhost:' + port;
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (x === '' ? '' : '  ' + JSON.stringify(x))); };
const open = async (store) => {
  const c = await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true }), p = await c.newPage();
  p.on('pageerror', (e) => ok('page error: ' + e.message, false)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) ok('console: ' + m.text(), false); });
  if (store) await p.addInitScript((s) => { if (!localStorage.getItem('seeded')) { localStorage.setItem('seeded', '1'); for (const k in s) localStorage.setItem(k, s[k]); } }, store);
  await p.goto(url); await p.waitForFunction(() => window.__aimyard); await p.waitForTimeout(300); return p;
};
const shot = (p, n) => shots ? p.screenshot({ path: `${shots}/${n}.png` }) : null;
const J = {
  async upgrade() { // a 2.5 player's storage
    const old = { map: 'neon', fov: 104, touch: 0.31, gyroScale: 2.25, gyroV: 0.8, skill: 4, chColor: '#ff00aa', chSize: 14, vol: 0.35, beamVis: false, enemyBeamVis: true, tgtColor: '#00ffee', fpsLimit: 90, stickZone: 0.5, cfgVer: 24, layout: { bFire: { x: 0.8, y: 0.5, s: 90 } }, dashPower: 30 };
    const stats = { wall: { best: 4321, runs: [{ s: 4321, a: 88, d: 1 }] }, reflex: { best: 311, runs: [{ s: 311, a: 100, d: 2 }] } };
    const p = await open({ 'aimyard.settings': JSON.stringify(old), 'aimyard.stats': JSON.stringify(stats) });
    const r = await p.evaluate(() => ({ S: { ...__aimyard.S }, st: JSON.parse(localStorage.getItem('aimyard.stats')), v2: JSON.parse(localStorage.getItem('aimyard.settings.v2') || 'null') }));
    const diff = Object.keys(old).filter((k) => JSON.stringify(old[k]) !== JSON.stringify(r.S[k]));
    ok('2.5 settings all kept', !diff.length, diff); ok('2.5 safety copy', JSON.stringify(r.v2) === JSON.stringify(old)); ok('2.5 personal bests kept', r.st.wall.best === 4321 && r.st.reflex.best === 311);
    ok('hidden beam also hides own rail trail', r.S.railVis === false && r.S.enemyRailVis === true);
    // backup code into a clean install
    const code = await p.evaluate(() => { __aimyard.S.vol = 0.42; localStorage.setItem('aimyard.settings', JSON.stringify(__aimyard.S)); return __aimyard.exportConfig(); });
    const q = await open(); ok('bad backup refused', await q.evaluate(() => __aimyard.importConfig('AYCFG1-nonsense') === false));
    await Promise.all([q.waitForNavigation(), q.evaluate((c) => { __aimyard.importConfig(c); }, code)]); await q.waitForFunction(() => window.__aimyard);
    const s = await q.evaluate(() => ({ f: __aimyard.S.fov, v: __aimyard.S.vol, l: __aimyard.S.layout, b: __aimyard.STATS.wall && __aimyard.STATS.wall.best })); ok('backup restores on a clean install', s.f === 104 && s.v === 0.42 && s.b === 4321 && s.l && s.l.bFire.s === 90, s);
  },
  async upgrade3() { // every setting of a real 3.0, changed from its default. needs OLD=<port serving the 3.0 web folder>
    if (!process.env.OLD) { console.log('skip upgrade3 (set OLD=<port of 3.0>)'); return; }
    const c = await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true }), o = await c.newPage();
    await o.goto('http://localhost:' + process.env.OLD); await o.waitForFunction(() => window.__aimyard); await o.waitForTimeout(300);
    await o.evaluate(() => {
      const S = __aimyard.S, pick = {}; document.querySelectorAll('#menu select').forEach((e) => { for (const k in S) if (typeof S[k] === 'string' && S[k] === e.value && !pick[k]) { const x = [...e.options].find((q) => q.value !== e.value); if (x) pick[k] = x.value; } });
      for (const k in S) { if (k === 'cfgVer') continue; const v = S[k]; if (typeof v === 'boolean') S[k] = !v; else if (typeof v === 'number') S[k] = Math.round((v * 0.9 + 0.01) * 1000) / 1000; else if (/^#/.test(v)) S[k] = '#12ab34'; else if (pick[k]) S[k] = pick[k]; }
      S.layout = { bFire: { x: 0.7, y: 0.4, s: 80 } }; localStorage.setItem('aimyard.settings', JSON.stringify(S)); localStorage.setItem('aimyard.stats', JSON.stringify({ wall: { best: 777, runs: [] } }));
    });
    await o.reload(); await o.waitForFunction(() => window.__aimyard); await o.waitForTimeout(300); // 3.0 tidies out-of-range values itself
    const store = await o.evaluate(() => { localStorage.setItem('aimyard.settings', JSON.stringify(__aimyard.S)); return { ...localStorage }; });
    const p = await open(store), was = JSON.parse(store['aimyard.settings']), r = await p.evaluate(() => ({ S: { ...__aimyard.S }, st: __aimyard.STATS.wall.best, ls: { ...localStorage } }));
    const diff = Object.keys(was).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(r.S[k])), lost = Object.keys(store).filter((k) => !(k in r.ls));
    ok('all ' + Object.keys(was).length + ' settings of 3.0 kept', !diff.length, diff.map((k) => [k, was[k], r.S[k]])); ok('3.0 storage keys kept', !lost.length, lost); ok('3.0 scores kept', r.st === 777);
    const same = await p.evaluate((w) => { const bad = []; for (const [id, k] of [['sFov', 'fov'], ['sTouch', 'touch'], ['sGyroScale', 'gyroScale'], ['sMouse', 'mouse'], ['sVol', 'vol'], ['sViewZoom', 'viewZoom'], ['sUiScale', 'uiScale']]) if (Math.abs(+document.getElementById(id).value - w[k]) > +document.getElementById(id).step) bad.push(id); return bad; }, was);
    ok('menu shows the kept values', !same.length, same);
  },
  async engine() { // the native bridge reports an error: the game must come back on the web engine by itself
    const c = await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true }), p = await c.newPage(); let loads = 0; p.on('load', () => loads++);
    await p.addInitScript(() => { window.AimyardNative = { glStart: () => true, glReset() {}, glSubmit: () => '!test failure', takeGyro: () => '0,0', refreshRate: () => 120, recalibrate() {}, hasGyro: () => true, netPoll: () => '', lanStart() {}, lanList: () => '[]', netStop() {}, localIp: () => '' }; });
    await p.goto(url); await p.waitForFunction(() => window.__aimyard && __aimyard.S.engine === 'web', null, { timeout: 20000 }); await p.waitForTimeout(800);
    const r = await p.evaluate(() => ({ e: __aimyard.S.engine, why: __aimyard.S.engineError, native: document.documentElement.classList.contains('native') })); ok('engine error falls back to web', r.e === 'web' && !r.native && /test failure/.test(r.why || ''), { ...r, loads });
  },
  async toggles() {
    const p = await open();
    await p.evaluate(() => { const A = __aimyard; A.S.map = 'range'; A.S.skill = 1; A.S.botFire = false; A.S.gfxPreset = 'potato'; A.startGame(); A.freezeBot(true); });
    // aim at a wall or at the bot, fire one shot, count what appeared
    const fire = (at, wpn, set) => p.evaluate(async ([at, wpn, set]) => {
      const A = __aimyard, P = A.player, B = A.bot; Object.assign(A.S, set); A.setWeapon(wpn); P.railCd = 0; P.beamCd = 0; B.alive = true; B.hp = 200;
      P.vel.set(0, 0, 0); B.pos.set(P.pos.x, P.pos.y, P.pos.z - 7); B.prev.copy(B.pos); P.yaw = 0; P.pitch = at === 'bot' ? -0.08 : -0.7; if (at !== 'bot') P.yaw = 2;
      const a = A.fx(), h = B.hp; A.setFiring(true); if (wpn === 'beam') await new Promise((f) => setTimeout(f, 700)); else A.simFull(1); A.setFiring(false); const z = A.fx(); return { sp: z.sparks !== a.sparks, tr: z.trails > a.trails, dmg: h - B.hp };
    }, [at, wpn, set]);
    for (const [name, at, w, key, f] of [['wall particles (rail)', 'wall', 'rail', 'wallFx', 'sp'], ['wall particles (beam)', 'wall', 'beam', 'wallFx', 'sp'], ['enemy particles', 'bot', 'rail', 'hitFx', 'sp'], ['own rail trail', 'wall', 'rail', 'railVis', 'tr']]) {
      const on = await fire(at, w, { [key]: true }), off = await fire(at, w, { [key]: false }); ok('toggle ' + name, on[f] && !off[f] && (at !== 'bot' || on.dmg > 0), [on, off]); await fire('wall', 'rail', { [key]: true });
    }
    for (const [key, id] of [['hitCircle', 'hitmark'], ['hitX', 'hitx']]) for (const v of [true, false]) {
      await p.evaluate(() => { window.__on = {}; for (const i of ['hitmark', 'hitx']) new MutationObserver(() => { if (document.getElementById(i).classList.contains('on')) window.__on[i] = 1; }).observe(document.getElementById(i), { attributes: true }); });
      for (let i = 0; i < 4; i++) { await fire('bot', 'rail', { [key]: v }); await p.waitForTimeout(60); }
      ok(`${key} = ${v}`, !!(await p.evaluate((i) => window.__on[i], id)) === v);
    }
    // the switches in the menu really drive the settings
    await p.evaluate(() => { __aimyard.S.hitCircle = true; __aimyard.S.hitX = false; __aimyard.openMenu(); });
    const ids = await p.evaluate(() => ['sHitCircle:hitCircle', 'sHitX:hitX', 'sWallFx:wallFx', 'sHitFx:hitFx', 'sKillFx:killFx', 'sDmgNums:dmgNums', 'sRailVis:railVis', 'sEnemyRailVis:enemyRailVis', 'sBeamVis:beamVis', 'sEnemyBeamVis:enemyBeamVis'].filter((x) => { const [i, k] = x.split(':'), e = document.getElementById(i); if (!e) return true; const a = __aimyard.S[k]; e.click(); const c = __aimyard.S[k], s = JSON.parse(localStorage.getItem('aimyard.settings'))[k]; e.click(); return a === c || s !== c; }));
    ok('menu switches save', !ids.length, ids);
  },
  async spawns() { // every pair of spawn points on every map: the opponent must come alive (no NaN, no statue)
    const p = await open(), maps = await p.evaluate(() => Object.keys(__aimyard.getCtx().MAPS).filter((m) => m !== 'room' && m !== 'range')); let n = 0; const wrong = [];
    for (const m of maps) {
      const r = await p.evaluate((m) => {
        const A = __aimyard, c = A.getCtx(), P = A.player, B = A.bot, out = []; let n = 0; A.S.map = m; A.S.botFire = false; A.openMenu(); A.startGame(); const sp = A.getSpawns();
        for (const a of sp) for (const b of sp) { if (a === b) continue; n++;
          A.spawnBot(); for (const [o, q] of [[P, a], [B, b]]) { o.pos.set(q[0], q[1] + 0.01, q[2]); o.prev.copy(o.pos); o.vel.set(0, 0, 0); } B.path = null; B.goal = null; let far = 0;
          for (let i = 0; i < 12; i++) { A.simFull(15); far = Math.max(far, Math.hypot(B.pos.x - b[0], B.pos.z - b[2])); }
          if (![B.yaw, B.aimPitch, B.pos.x, B.pos.y, B.pos.z, B.vel.x, B.vel.y, B.vel.z].every(Number.isFinite) || B.alive && far < 0.3) out.push([m, b.slice(0, 3).join(), a.slice(0, 3).join(), far.toFixed(2), B.yaw].join(' ')); }
        A.openMenu(); return { n, out };
      }, m); n += r.n; wrong.push(...r.out);
    }
    ok('opponent moves from every spawn point, ' + n + ' pairs on ' + maps.length + ' maps', !wrong.length, wrong.length ? [wrong.length, ...wrong.slice(0, 5)] : ''); await p.context().close();
  },
  async match() {
    const p = await open();
    await p.evaluate(() => { const A = __aimyard; A.S.map = 'courtyard'; A.S.matchMode = 'f10'; A.startGame(); A.player.kills = 9; });
    await p.evaluate(() => { const A = __aimyard, B = A.bot, P = A.player; A.freezeBot(true); for (let i = 0; i < 4 && P.kills < 10; i++) { B.alive = true; B.hp = 1; B.pos.set(P.pos.x, P.pos.y, P.pos.z - 4); B.prev.copy(B.pos); P.yaw = 0; P.pitch = -0.1; P.railCd = 0; A.setWeapon('rail'); A.setFiring(true); A.simFull(1); A.setFiring(false); A.simFull(5); } });
    await p.waitForTimeout(1500); ok('first to 10 ends the match', await p.evaluate(() => !document.getElementById('results').classList.contains('hidden')), await p.evaluate(() => __aimyard.player.kills)); await shot(p, 'match');
    await p.evaluate(() => document.getElementById('resRetry').click()); await p.waitForTimeout(300); ok('rematch starts at 0', await p.evaluate(() => __aimyard.player.kills === 0 && document.getElementById('results').classList.contains('hidden')));
    await p.evaluate(() => { __aimyard.openMenu(); __aimyard.S.matchMode = 't3'; __aimyard.startGame(); __aimyard.simFull(125 * 181); }); await p.waitForTimeout(1500); ok('3 minute match ends', await p.evaluate(() => !document.getElementById('results').classList.contains('hidden')));
  },
  async training() {
    const p = await open(), T = (f, a) => p.evaluate(f, a);
    await T(() => { __aimyard.S.trainCount = 0; });
    const run = (n) => T((n) => { const A = __aimyard, P = A.player; for (let i = 0; i < n * 125; i++) { const t = A.targets[0]; A.setFiring(false); if (t) { const m = t.m.position, k = i % 40 < 3 ? 0 : (Math.random() - 0.5) * 0.05; const x = m.x - P.pos.x, y = m.y - P.pos.y - 1.62, z = m.z - P.pos.z; P.yaw = Math.atan2(-x, -z) + k; P.pitch = Math.atan2(y, Math.hypot(x, z)) + k / 2; if (i % 40 === 0) A.setFiring(true); } A.simFull(1); } }, n);
    await T(() => __aimyard.startScenario('wall')); await run(30); await shot(p, 'live'); await run(31); await p.waitForTimeout(400); await shot(p, 'results');
    ok('results after a drill', await T(() => !document.getElementById('results').classList.contains('hidden') && +document.getElementById('resScore').textContent.replace(/\D/g, '') > 0), await T(() => document.getElementById('resRank').textContent));
    await T(() => __aimyard.training.retry()); await run(62); await p.waitForTimeout(300); ok('second run stored', await T(() => __aimyard.STATS.wall.runs.length === 2)); await shot(p, 'results2');
    // playlist moves on by itself through NEXT
    await T(() => __aimyard.training.playList('t', ['wall', 'pin'])); await run(61); await p.waitForTimeout(200);
    ok('playlist offers NEXT', await T(() => !document.getElementById('resNext').classList.contains('hidden'))); await T(() => document.getElementById('resNext').click()); ok('playlist goes on', await T(() => __aimyard.getRun().id === 'pin')); await run(61); await p.waitForTimeout(300); await shot(p, 'playlist');
    // custom drill: share code round trip, every motion runs
    await T(() => __aimyard.openMenu());
    const c = await T(() => { const t = __aimyard.training, code = t.encode({ name: 'Ünï <b>x', beam: true, motion: 'react', count: 4, size: 30, speed: 6, dist: 12, w: 6, h: 3, hp: 5, life: 0, time: 15 }); t.importDrill(code); return t.customs().at(-1); });
    ok('drill code round trip', c.name === 'Ünï bx' && c.beam && c.motion === 'react' && c.count === 4 && c.size === 30 && c.hp === 5, c.name); ok('bad drill code refused', await T(() => __aimyard.training.importDrill('AYD1-xx') === false));
    for (const m of ['none', 'slide', 'strafe', 'smooth', 'react', 'bounce', 'toss', 'comet', 'rise']) {
      await T((m) => { __aimyard.training.customs()[0].motion = m; __aimyard.startScenario(__aimyard.training.customs()[0].id); }, m); await T(() => __aimyard.simFull(125 * 5)); const n = await T(() => [__aimyard.targets.length, __aimyard.targets.every((t) => isFinite(t.m.position.x + t.m.position.y))]); ok('custom motion ' + m, n[0] === 4 && n[1], n);
    }
    await T(() => __aimyard.openMenu()); await p.click('[data-tab=tTrain]'); await p.waitForTimeout(3500); await shot(p, 'trainTab'); await p.evaluate(() => document.getElementById('menu').scrollTo(0, 330)); await p.waitForTimeout(200); await shot(p, 'trainTab2');
  },
  async maps() {
    const p = await open();
    const r = await p.evaluate(async () => {
      const A = __aimyard, out = {}; A.S.gfxPreset = 'potato'; A.S.regen = true;
      for (const m of A.mapIds().filter((x) => x !== 'room')) {
        A.openMenu(); A.S.map = m; A.S.matchMode = 'endless'; A.startGame(); const sp = A.getSpawns();
        let stuck = 0, worst = 0, px = 0, pz = 0, falls = 0, far = 0; const t0 = performance.now(); A.simFull(1); const first = performance.now() - t0; const t1 = performance.now(); let was = true;
        for (let i = 0; i < 125 * 40; i++) { A.player.hp = 200; if (i % 100 === 0) A.setMove(Math.random() < 0.5 ? 1 : 0, Math.random() < 0.5 ? -1 : 1); if (i % 300 === 0) A.player.yaw = Math.random() * 6.28; A.simFull(1); if (was && !A.bot.alive) falls++; was = A.bot.alive;
          if (i % 125 === 0) { const d = Math.hypot(A.bot.pos.x - px, A.bot.pos.z - pz); stuck = d < 0.4 && A.bot.alive ? stuck + 1 : 0; worst = Math.max(worst, stuck); px = A.bot.pos.x; pz = A.bot.pos.z; } }
        out[m] = { gridMs: Math.round(first), msPerTick: +((performance.now() - t1) / 5000).toFixed(3), longestStandstillS: worst, falls, ok: isFinite(A.bot.pos.x) }; await new Promise((f) => setTimeout(f, 0));
      }
      return out;
    });
    for (const m in r) ok('map ' + m, r[m].ok && r[m].longestStandstillS < 4 && r[m].falls < 4, r[m]);
  },
};
const only = process.argv.slice(4), jobs = Object.keys(J).filter((k) => !only.length || only.includes(k));
const run1 = (k) => J[k]().catch((e) => ok(k + ' crashed: ' + e.message.slice(0, 300), false));
await Promise.all(jobs.slice(0, 2).map(run1)); await Promise.all(jobs.slice(2).map(run1)); // not all at once: software rendering starves the pages
await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
