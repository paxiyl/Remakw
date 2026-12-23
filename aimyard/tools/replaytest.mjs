// Replay checks: node tools/replaytest.mjs PORT [OUTDIR] [jobs: truth drill roll cost video fallback slow]
//   PLAYWRIGHT=/path/to/playwright/index.js, a web server on web/ at PORT
import { createRequire } from 'module'; import fs from 'fs';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [port, out = '/tmp', ...want] = process.argv.slice(2), jobs = {}; let bad = 0;
const ok = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (x !== '' ? '  ' + x : '')); if (!c) bad++; };
const b = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
async function page(native, init, arg) {
  const p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, acceptDownloads: true })).newPage();
  p.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', e.stack); }); p.on('console', (m) => { if (m.type() === 'error' && !/404|broken|refused|the engine stopped/.test(m.text())) { bad++; console.log('CONSOLE', m.text().slice(0, 300)); } });
  if (native) await p.addInitScript(() => { window.AimyardNative = { glStart: () => true, glReset() {}, takeGyro: () => '0,0', refreshRate: () => 120, recalibrate() {}, hasGyro: () => true, netPoll: () => '', lanStart() {}, lanList: () => '[]', netStop() {}, localIp: () => '', glSubmit: () => '0,0' }; });
  if (init) await p.addInitScript(init, arg);
  await p.goto('http://localhost:' + port); await p.waitForFunction(() => window.__aimyard); await p.waitForTimeout(300);
  await p.evaluate(() => { // the frame loop is driven by hand: same input, same result
    window.aim = () => { const A = __aimyard, P = A.player, B = A.bot, dx = B.pos.x - P.pos.x, dz = B.pos.z - P.pos.z; P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(B.pos.y + 0.9 - P.pos.y - 1.55, Math.hypot(dx, dz)); };
    window.play = async (secs, each) => { const A = __aimyard, t0 = performance.now(); let n = 0, at = 0; A.setFiring(true); while (performance.now() - t0 < secs * 1000) { const k = Math.floor((performance.now() - t0) / 700); if (!A.player.kills && k > 3 && k % 3 === 1 && A.bot.alive && k !== at) { at = k; A.player.pos.copy(A.bot.pos); A.player.prev.copy(A.player.pos); } // no kill yet: walk right up to it
      aim(); if (A.bot.hp > 40) A.bot.hp = 40; A.setWeapon(k % 3 === 2 ? 'rail' : 'beam'); A.setMove(1, k % 2 ? 1 : -1); if (each) each(n++); await new Promise((f) => setTimeout(f, 8)); } A.setFiring(false); A.setMove(0, 0); };
  });
  return p;
}

// what the replay shows at second t is what the match was at second t
jobs.truth = async () => {
  const p = await page(true); // no drawing: hundreds of frames a second, like the phone
  const r = await p.evaluate(async () => {
    const A = __aimyard, c = A.getCtx(), R = c.replay, log = []; window.__aimyardGfx.applyPreset('performance'); A.S.map = 'courtyard'; A.S.replayFps = 120; A.startGame();
    const V = (v) => [v.x, v.y, v.z]; let kills = 0; c.on('kill', () => kills++);
    c.on('frame', (dt, now, st) => { if (st === 'play') { const x = R.recorder; log.push({ t: x.t, c: V(c.camera.position), yaw: c.camera.rotation.y, pi: c.camera.rotation.x, b: V(A.bot.rpos), by: A.bot.yaw, vis: A.bot.model.g.visible, alive: A.bot.alive, hp: A.player.hp, k: A.player.kills, w: A.player.weapon, dead: A.bot.model.dead }); } });
    await play(9); const before = { hp: A.player.hp, kills: A.player.kills, deaths: A.player.deaths, pos: V(A.player.pos), bot: V(A.bot.pos), ls: ['aimyard.progress', 'aimyard.stats', 'aimyard.coach'].map((k) => localStorage.getItem(k)) };
    A.openMenu(); await new Promise((f) => setTimeout(f, 300)); before.ls = ['aimyard.progress', 'aimyard.stats', 'aimyard.coach'].map((k) => localStorage.getItem(k));
    const rec = R.all()[0], secs0 = rec.secs, frames0 = log.length; R.watch(rec); R.pause();
    // a sample is taken every 8.3 ms: the replay must equal a picture that was on the screen within one sample of that moment,
    // so the first frame outside of that window still counts (it was on the screen when the window began)
    const dbg = []; let ep = 0, ea = 0, eb = 0, wrong = 0, n = 0; const wrap = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let i = 100; i < log.length - 100; i += Math.max(3, Math.floor(log.length / 900))) {
      const L = log[i]; R.seek(L.t); n++; let p = 9, b = 9, w = 1, y0 = 9, y1 = -9, x0 = 9, x1 = -9; const sg = (q) => Math.atan2(Math.sin(q), Math.cos(q));
      for (let j = i, dir = -1; ; j += dir) { const N = log[j], O = log[j - dir]; if (!N || j !== i && Math.abs(O.t - L.t) > 1 / 120) { if (dir > 0) break; dir = 1; j = i; continue; }
        p = Math.min(p, d(N.c, V(c.camera.position))); const yy = sg(N.yaw - c.camera.rotation.y), xx = N.pi - c.camera.rotation.x; y0 = Math.min(y0, yy); y1 = Math.max(y1, yy); x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); b = Math.min(b, N.vis === A.bot.model.g.visible ? N.vis ? d(N.b, V(A.bot.rpos)) : 0 : 9); if (N.k === A.player.kills && N.w === A.player.weapon && N.alive === A.bot.alive) w = 0; }
      if ((p > 0.06 || b > 0.12 || w) && dbg.length < 5) dbg.push('at ' + L.t.toFixed(4) + ' p ' + p.toFixed(3) + ' b ' + b.toFixed(3) + ' w ' + w + ' shown ' + [A.bot.model.g.visible, A.bot.alive, A.player.kills, A.player.weapon, ...V(A.bot.rpos).map((x) => x.toFixed(2))] + '\n' + log.slice(i - 3, i + 4).map((q) => '     ' + [q.t.toFixed(4), q.vis, q.alive, q.k, q.w, ...q.b.map((x) => x.toFixed(2)), ...q.c.map((x) => x.toFixed(2))].join(' ')).join('\n')); ep = Math.max(ep, p); ea = Math.max(ea, y0, -y1, x0, -x1); // the test turns in jumps: the angle must lie between the ones before and after
       eb = Math.max(eb, b); wrong += w;
    }
    // straight playback, sound and effects on
    R.seek(0); R.play(); await new Promise((f) => setTimeout(f, 1500)); const run = R.player().t; R.setSpeed(0.25); const a = R.player().t; await new Promise((f) => setTimeout(f, 1200)); const slow = R.player().t - a;
    R.back(); await new Promise((f) => setTimeout(f, 200));
    const after = { hp: A.player.hp, kills: A.player.kills, deaths: A.player.deaths, pos: V(A.player.pos), bot: V(A.bot.pos), ls: ['aimyard.progress', 'aimyard.stats', 'aimyard.coach'].map((k) => localStorage.getItem(k)) };
    A.startGame(); const st = c.getState(), k2 = kills; await play(1.5); const grown = R.all()[0].secs; A.openMenu();
    return { dbg, ep, ea, eb, wrong, n, secs: secs0, frames: frames0, kills, marks: rec.marks.length, run, slow, same: JSON.stringify(before) === JSON.stringify(after), before, after, st, grown, first: log[frames0 - 1].t };
  });
  if (r.dbg.length) console.log(r.dbg.join('\n'));
  ok('camera position, worst of ' + r.n + ' moments, ' + Math.round(r.frames / r.first) + ' fps', r.ep < 0.06, (r.ep * 1000).toFixed(1) + ' mm'); ok('camera angle', r.ea < 0.02, (r.ea * 57.3).toFixed(2) + ' deg'); ok('opponent position', r.eb < 0.12, (r.eb * 1000).toFixed(1) + ' mm'); ok('kills and weapon', r.wrong === 0, r.wrong + ' wrong');
  ok('kills happened and are marked', r.kills > 0 && r.marks >= r.kills, r.kills + ' kills, ' + r.marks + ' marks'); ok('plays at normal speed and slow', Math.abs(r.run - 1.5) < 0.3 && Math.abs(r.slow - 0.3) < 0.12, r.run.toFixed(2) + ' s, ' + r.slow.toFixed(2) + ' s');
  ok('paused match, scores, XP and coach untouched', r.same, r.same ? '' : JSON.stringify([r.before, r.after]).slice(0, 600)); ok('match goes on in the same recording', r.st === 'play' && r.grown > r.secs + 1, r.secs.toFixed(1) + ' -> ' + r.grown.toFixed(1) + ' s');
  await p.context().close();
};

// drills: targets, score, clock; results screen comes back; save, load, delete
jobs.drill = async () => {
  const p = await page(true);
  const r = await p.evaluate(async () => {
    const A = __aimyard, c = A.getCtx(), R = c.replay, T = c.training, wait = (ms) => new Promise((f) => setTimeout(f, ms)), log = []; window.__aimyardGfx.applyPreset('performance'); A.S.trainCount = 0.3;
    const id = Object.keys(c.scenarios).find((k) => c.scenarios[k].kind === 'targets' && c.scenarios[k].count > 1); c.scenarios[id].time = 5; A.startScenario(id);
    c.on('frame', (dt, now, st) => { if (st === 'play') log.push({ t: R.recorder.t, g: T.targets.map((t) => [t.m.position.x, t.m.position.y, t.r]), s: document.getElementById('runScore').textContent, tm: document.getElementById('runTime').textContent }); });
    for (let i = 0; i < 90 && c.getState() === 'play'; i++) { const t = T.targets[0]; if (t) { const q = t.m.position, P = A.player, dx = q.x - P.pos.x, dz = q.z - P.pos.z; P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(q.y - P.pos.y - 1.55, Math.hypot(dx, dz)); } A.setFiring(i % 4 < 2); await wait(60); }
    A.setFiring(false); while (c.getState() === 'play') await wait(50); const score = document.getElementById('resScore').textContent, st1 = c.getState();
    document.getElementById('resReplay').click(); await wait(200); const st2 = c.getState(), P = R.player(); R.pause(); let e = 0, wrong = 0, n = 0; const dbg = [];
    for (let i = 100; i < log.length - 100; i += Math.max(3, Math.floor(log.length / 900))) {
      const L = log[i]; R.seek(L.t); n++; let x = 9, w = 1; const s = c.scene.children.filter((o) => o.isMesh && o.visible && o.geometry === c.rp.geo).map((o) => [o.position.x, o.position.y, o.scale.x]), txt = document.getElementById('runScore').textContent;
      for (let j = i, dir = -1; ; j += dir) { const N = log[j], O = log[j - dir]; if (!N || j !== i && Math.abs(O.t - L.t) > 1 / 120) { if (dir > 0) break; dir = 1; j = i; continue; } if (N.g.length !== s.length) continue; if (N.s === txt) w = 0; x = Math.min(x, Math.max(0, ...s.map((q, k) => Math.hypot(q[0] - N.g[k][0], q[1] - N.g[k][1], q[2] - N.g[k][2])))); }
      if (x > 0.05 && dbg.length < 4) dbg.push([L.t, log[i - 1].t, log[i + 1].t, JSON.stringify(s), JSON.stringify(L.g)].join(' ')); e = Math.max(e, x); wrong += w;
    }
    const rec = P.rec, saved = await R.save(rec); R.back(); await wait(100); const st3 = c.getState(), back = document.getElementById('resScore').textContent, vis = !document.getElementById('results').classList.contains('hidden');
    const info = await R.load(rec.id); let diff = 0; const a = rec.chunks[0], b = info.chunks[0]; for (let i = 0; i < a.n; i++) if (a.d[i] !== b.d[i] && !(Number.isNaN(a.d[i]) && Number.isNaN(b.d[i]))) diff++;
    document.getElementById('resMenu').click(); await wait(100); return { dbg, score, st1, st2, st3, back, vis, e, wrong, n, saved, diff, same: info.end - info.first === rec.end - rec.first && info.strings.length === rec.strings.length, st4: c.getState() };
  });
  if (r.dbg.length) console.log(r.dbg.join('\n'));
  ok('drill: targets', r.e < 0.05 && r.n > 20, r.n + ' moments, worst ' + (r.e * 1000).toFixed(1) + ' mm'); ok('drill: score and number of targets', r.wrong === 0, r.wrong + ' wrong'); ok('results -> replay -> results', r.st1 === 'results' && r.st2 === 'replay' && r.st3 === 'results' && r.vis && r.back === r.score, r.score); ok('saved file is identical', r.saved && r.diff === 0 && r.same); ok('menu afterwards', r.st4 === 'menu');
  // the list after a restart of the game
  await p.reload(); await p.waitForFunction(() => window.__aimyard); await p.waitForTimeout(300); await p.click('#rpOpen'); await p.waitForTimeout(400); await p.screenshot({ path: out + '/list.png' });
  await p.click('[data-a=swatch]'); ok('saved replay plays after a restart', await p.waitForFunction(() => __aimyard.getCtx().getState() === 'replay' && __aimyard.getCtx().replay.player().t > 0.3, null, { timeout: 8000 }).then(() => true, () => false));
  await p.click('#rpExit'); await p.click('#rpOpen'); await p.waitForTimeout(200); await p.click('[data-a=del]'); await p.click('[data-a=del]'); await p.waitForTimeout(400); ok('delete', await p.locator('[data-a=swatch]').count() === 0);
  await p.context().close();
};

// a long match: memory stays limited, the last minutes are kept, playback starts at the kept part
jobs.roll = async () => {
  const p = await page(true);
  const r = await p.evaluate(async () => {
    const { Recorder, Reader, CORE, HZ } = await import('/replaycore.js'), R = new Recorder(); R.begin({}, 60); let t = 0; const N = HZ * 300;
    for (let i = 0; i < N * 0.6; i++) { const dt = [0.004, 0.0131, 0.0166, 0.0009, 0.007][i % 5]; t += dt; R.cur.fill(0, 0, 64); R.cur[0] = Math.sin(t); R.cur[4] = t % (Math.PI * 2); R.cur[CORE] = 1; R.cur[CORE + 1] = 0; R.cur[CORE + 2] = t; R.event(8, 1, 1); R.frame(CORE + 1 + 21 + 1, dt); }
    const rec = R.rec, first = rec.first, rd = new Reader(rec); let e = 0, ang = 0, ev = 0, mb = rec.bytes / 1048576; rd.seek(0); const dur = rec.secs; for (let s = 0; s < dur; s += 1 / 90) { const d = rd.to(s, () => ev++), tt = first / HZ + s; e = Math.max(e, Math.abs(d[0] - Math.sin(tt))); const w = d[4] - tt; ang = Math.max(ang, Math.abs(Math.atan2(Math.sin(w), Math.cos(w)))); }
    return { dur, mb, e, ang, ev, total: t };
  });
  ok('keeps the last minute of ' + Math.round(r.total) + ' s', r.dur >= 59.9 && r.dur < 75, r.dur.toFixed(1) + ' s, ' + r.mb.toFixed(1) + ' MB'); ok('120 per second from uneven frames', r.e < 1e-3 && r.ang < 1e-3, r.e.toExponential(1)); ok('events all there', r.ev > r.dur * 110, r.ev);
  await p.context().close();
};

// what recording costs: time per frame, share of a frame at 800 fps, memory
jobs.cost = async () => {
  const p = await page(true); const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const r = await p.evaluate(async () => {
    const A = __aimyard, c = A.getCtx(), R = c.replay, wait = (ms) => new Promise((f) => setTimeout(f, ms)); window.__aimyardGfx.applyPreset('performance'); A.S.map = 'courtyard'; A.startGame(); await play(1);
    const real = R.record; let t = 0, n = 0; R.record = (dt) => { const a = performance.now(); real(dt); t += performance.now() - a; n++; }; await play(3); R.record = real; const perCall = t / n * 1000;
    const on = [], off = []; A.freezeBot(true); for (let i = 0; i < 40; i++) { A.S.replayOn = i % 4 === 0 || i % 4 === 3; const n0 = A.renderCount(), t0 = performance.now(); await wait(400); (A.S.replayOn ? on : off).push((A.renderCount() - n0) / (performance.now() - t0) * 1000); } A.S.replayOn = true; await wait(50);
    // the recorder alone, many times: does it leave garbage behind?
    const q = R.recorder, buf = q.cur; const len = c.rp.capture(buf); const t1 = performance.now(); for (let i = 0; i < 40000; i++) q.frame(c.rp.capture(q.cur), 1 / 800); const bulk = (performance.now() - t1) / 40000 * 1000;
    const med = (a) => a.sort((x, y) => x - y).slice(5, 15).reduce((x, y) => x + y, 0) / 10, rec = q.rec; return { perCall, bulk, on: med(on), off: med(off), len, perMin: rec.bytes / rec.secs * 60 / 1048576 };
  });
  console.log('     (page slowed down 4x, like a phone)'); ok('recording costs little per frame', r.bulk < 12.5, r.bulk.toFixed(2) + ' us per frame (measured inside the game ' + r.perCall.toFixed(2) + ' us) = ' + (r.bulk / 1250 * 100).toFixed(2) + '% of a frame at 800 fps'); ok('frames per second, recording on / off', r.on > r.off * 0.95, Math.round(r.on) + ' / ' + Math.round(r.off)); ok('memory', r.perMin < 6, r.perMin.toFixed(1) + ' MB per minute');
  await p.context().close();
};

// browser video: right size, length and pictures
jobs.video = async () => {
  const p = await page();
  await p.evaluate(async () => { const A = __aimyard; window.__aimyardGfx.applyPreset('clean'); A.S.map = 'courtyard'; A.S.botFire = true; A.startGame(); await play(6); A.openMenu(); });
  await p.click('#rpOpen'); await p.waitForTimeout(200); await p.click('[data-a=video]'); await p.click('[data-vres="720"]'); await p.click('[data-vfps="30"]'); await p.screenshot({ path: out + '/dialog.png' });
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), p.click('#vdGo')]); await d.saveAs(out + '/browser.webm'); await p.waitForTimeout(300); await p.screenshot({ path: out + '/done.png' });
  ok('video made', fs.statSync(out + '/browser.webm').size > 20000, fs.statSync(out + '/browser.webm').size + ' bytes'); await p.click('#vdOk'); await p.click('#rpExit'); ok('back in the menu', await p.evaluate(() => __aimyard.getCtx().getState() === 'menu')); await p.context().close();
};

// phones whose encoder gives up after the first pictures: other ways are tried, and a failure is never silent
jobs.slow = async () => { // an encoder that needs 0.12 s for a picture must not take minutes: the next way is used, or the fastest of them
  for (const [slow, want] of [[1, '1080/0 1080/1'], [9, '1080/0 1080/1 720/1 720/2 720/1']]) {
    const p = await page(true, ([slow]) => { const N = window.AimyardNative, L = window.tries = [], sub = N.glSubmit; let cur = null, wait = 0; const pause = (ms) => { const t = performance.now(); while (performance.now() - t < ms) ; wait += ms; };
      Object.assign(N, { vidStart: (j) => { cur = JSON.parse(j); cur.n = 0; wait = 0; L.push(cur); return ''; }, vidAudio() {}, vidState: () => (cur.end ? 'done x.mp4' : 'run'), vidStats: () => cur.n + ',' + wait + ',5', vidEnd() { cur.end = true; }, vidCancel() { cur.gone = true; }, vidOpen() {}, displayFps() {}, vidLog: () => 'PHONE LOG',
        glSubmit: (...a) => { if (cur && !cur.end && !cur.gone) { cur.n++; if (L.length <= slow) pause(cur.h === 720 && cur.way === 1 ? 80 : 120); } return sub(...a); } }); }, [slow]);
    await p.evaluate(async () => { const A = __aimyard, R = A.getCtx().replay; window.__aimyardGfx.applyPreset('performance'); A.S.map = 'courtyard'; A.startGame(); await play(2.5); A.openMenu(); R.watch(R.all()[0]); R.pause(); R.openVideo(); const q = (s) => document.querySelector('#rpVideo ' + s).click(); q('[data-vfps="120"]'); q('[data-vres="1080"]'); q('#vdGo'); });
    await p.waitForSelector('#vdDone:not(.hidden)', { timeout: 80000 }).catch(() => {});
    const r = await p.evaluate(() => ({ t: tries.map((x) => x.h + '/' + x.way).join(' '), msg: document.getElementById('vdMsg').textContent, rep: document.getElementById('vdRep').textContent, kept: JSON.parse(localStorage.getItem('aimyard-video') || '{}'), n: tries[tries.length - 1].n, want: (() => { const o = __aimyard.getCtx().replay.plan(); return Math.floor((o.to - o.from) * 120); })() }));
    ok('slow encoder, ' + (slow === 9 ? 'every way' : 'first way'), r.t === want && r.n === r.want && /waiting for encoder 1[12]\d/.test(r.rep) && Object.values(r.kept.way)[0] > 0, r.t + ' | ' + r.msg.split('\n').slice(2).join(' ')); if (slow === 1) console.log(r.rep.replace(/^/gm, '       ')); await p.context().close();
  }
};
jobs.fallback = async () => {
  const phone = ([bad]) => { // a phone whose first `bad` tries break: 9 = all of them, the first one already at the start
    const N = window.AimyardNative, L = window.tries = []; let cur = null, wait = 0; const sub = N.glSubmit; window.early = 0;
    Object.assign(N, { vidStart: (j) => { cur = JSON.parse(j); cur.n = 0; L.push(cur); wait = 3; if (bad === 9 && L.length === 1) { cur.gone = true; return 'start: refused'; } return ''; }, vidAudio() {}, vidEnd() { cur.end = true; }, vidCancel() { cur.gone = true; }, vidOpen() {}, displayFps() {},
      vidState: () => (wait > 0 ? (wait--, 'sound') : L.length <= bad && cur.n > 5 ? '!video: broken' : cur.end ? 'done x.mp4' : 'run'), vidLog: () => 'PHONE LOG',
      glSubmit: (...a) => { if (cur && !cur.end && !cur.gone) { if (wait > 0) window.early++; cur.n++; } return sub(...a); } });
  };
  { // the engine itself breaks: the page starts again and still says why
    const p = await page(true, () => { const N = window.AimyardNative, sub = N.glSubmit; let n = 0, on = false; Object.assign(N, { vidStart: () => { on = true; return ''; }, vidAudio() {}, vidState: () => 'run', vidEnd() {}, vidCancel() {}, vidOpen() {}, displayFps() {}, vidLog: () => 'PHONE LOG', glSubmit: (...a) => (on && ++n > 5 ? '!broken GPU' : sub(...a)) }); });
    await p.evaluate(async () => { const A = __aimyard, R = A.getCtx().replay; A.S.map = 'courtyard'; A.startGame(); await play(2.5); A.openMenu(); R.watch(R.all()[0]); R.pause(); R.openVideo(); window.old = 1; document.getElementById('vdGo').click(); });
    await p.waitForFunction(() => !window.old && window.__aimyard && __aimyard.getCtx && __aimyard.getCtx().replay, null, { timeout: 20000 }); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const f = document.getElementById('vdFail'), t = f.offsetHeight > 0 && f.innerText; document.getElementById('vdClose').click(); return { t, shut: f.offsetHeight === 0, e: __aimyard.S.engine }; });
    ok('engine breaks while a video is made', r.t && /broken GPU/.test(r.t) && /PHONE LOG/.test(r.t) && r.shut && r.e === 'web', r.e); await p.context().close();
  }
  for (const [bad, res, want] of [[0, '1080', '1080/0'], [1, '1080', '1080/0 1080/1'], [3, '1080', '1080/0 1080/1 720/1 720/2'], [2, '720', '720/0 720/1 720/2'], [9, '1080', '1080/0 1080/1 720/1 720/2']]) {
    const p = await page(true, phone, [bad]);
    await p.evaluate(async (res) => { const A = __aimyard, R = A.getCtx().replay; window.__aimyardGfx.applyPreset('performance'); A.S.map = 'courtyard'; A.startGame(); await play(2); A.openMenu(); R.watch(R.all()[0]); R.pause(); R.openVideo(); const q = (s) => document.querySelector('#rpVideo ' + s).click(); q('[data-vfps="120"]'); q(`[data-vres="${res}"]`); q('#vdGo'); }, res);
    await p.waitForFunction(() => !__aimyard.getCtx().replay.busy() && !document.querySelector('#vdDone.hidden,#vdRun:not(.hidden)') || !document.getElementById('vdFail').classList.contains('hidden'), null, { timeout: 40000 }).catch(() => {}); await p.waitForTimeout(100);
    const r = await p.evaluate(() => ({ t: tries.map((x) => x.h + '/' + x.way).join(' '), n: tries[tries.length - 1].n, early, done: !document.getElementById('vdDone').classList.contains('hidden'), fail: !document.getElementById('vdFail').classList.contains('hidden'), msg: document.getElementById('vdMsg').textContent, rep: document.getElementById('vdRep').textContent, takes: (() => { const R = __aimyard.getCtx().replay; return R.video.takes(R.plan()); })(), plan: __aimyard.getCtx().replay.plan(), cv: __aimyard.getCtx().canvas.width }));
    await p.screenshot({ path: out + '/fallback' + bad + '.png' });
    ok('encoder breaks ' + (bad === 9 ? 'always' : bad + 'x') + ' at ' + res + 'p', r.t === want && r.early === 0 && (bad === 9 ? r.fail && /broken/.test(r.rep) && /PHONE LOG/.test(r.rep) : r.done && r.n === Math.floor((r.plan.to - r.plan.from) * 120) && /Made in .* pictures a second/.test(r.msg) && r.takes > 0 && (bad < 3 || /720/.test(r.msg))), r.t + ', ' + r.n + ' pictures' + (r.early ? ', ' + r.early + ' too early' : ''));
    await p.context().close();
  }
};

await Promise.all(Object.keys(jobs).filter((k) => !want.length || want.includes(k)).map((k) => jobs[k]().catch((e) => { bad++; console.log('FAIL ' + k, e.stack); })));
await b.close(); console.log(bad ? bad + ' problems' : 'all ok'); process.exit(bad ? 1 : 0);
