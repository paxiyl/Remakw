// Steady hands: a course that trains the player's own stop. No input filter is active in it.
//
//   test      the same targets with the thumb alone, the gyro alone and both: which of them floats?
//   rounds    40 seconds each, one cue per round, a verdict after every single target
//   levels    1 to 15 in four stages. 75% clean stops in time moves up, below 40% moves down
//
// The upper half is pure (tools/coursetest.mjs runs it in Node), init() is the page half.
const RAD = 180 / Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const med = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) / 2; return (s[Math.floor(i)] + s[Math.ceil(i)]) / 2; };
export const STAGES = ['Quiet hands', 'Brake', 'Stop, then shoot', 'Switch'];
// r: radius of the target, D: distance of the flick (degrees), hold: seconds to stand still (0 = shoot), limit: median seconds per target, n: targets at once
const L = (stage, r, D, hold, limit, n = 1) => ({ stage, r, D, hold, limit, n });
export const LEVELS = [
  L(0, 2.6, [6, 12], 0.6, 2.6), L(0, 2.2, [6, 14], 0.8, 2.7), L(0, 1.8, [6, 14], 1, 2.8),
  L(1, 2.2, [12, 24], 0.35, 2), L(1, 1.9, [12, 26], 0.35, 1.9), L(1, 1.6, [14, 30], 0.35, 1.8), L(1, 1.4, [14, 32], 0.4, 1.8),
  L(2, 1.9, [12, 26], 0, 1.6), L(2, 1.6, [12, 28], 0, 1.5), L(2, 1.4, [12, 30], 0, 1.4), L(2, 1.2, [12, 30], 0, 1.35),
  L(3, 1.7, [8, 34], 0.25, 1.5, 3), L(3, 1.5, [8, 34], 0.25, 1.35, 3), L(3, 1.4, [8, 34], 0, 1.1, 3), L(3, 1.2, [8, 34], 0, 1, 3),
];
export const TEST = L(0, 1.8, [8, 22], 0.5, 3);
export const WAYS = { thumb: 'thumb only', gyro: 'gyro only', both: 'thumb and gyro' };

const wander = (X, Y, a, b) => { let s = 0; for (let i = a + 1; i <= b; i++) s += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]); return Math.max(0, (s - Math.hypot(X[b] - X[a], Y[b] - Y[a])) / 2); };
// One target, from its appearance to its end. q: { t (ms), x, y (crosshair seen from the target, degrees), gx, gy, tx, ty (sums of gyro and thumb) }
export function judge(q, r) {
  const n = q.length, X = q.map((s) => s.x), Y = q.map((s) => s.y), D = Math.hypot(X[0], Y[0]), o = { v: 'dead', D, over: 0, entry: 0, exits: 0, time: n ? q[n - 1].t - q[0].t : 0, settle: 0, gyro: 0, thumb: 0, src: '' };
  if (n < 5 || D < 0.5) return o;
  const ux = -X[0] / D, uy = -Y[0] / D, P = X.map((x, i) => (x - X[0]) * ux + (Y[i] - Y[0]) * uy), inside = X.map((x, i) => Math.hypot(x, Y[i]) <= r);
  const V = X.map((_, i) => { let a = i; while (a > 0 && q[i].t - q[a].t < 24) a--; const d = q[i].t - q[a].t; return d ? Math.hypot(X[i] - X[a], Y[i] - Y[a]) * 1000 / d : 0; });
  let first = inside.indexOf(true); if (first < 0) first = n - 1; o.entry = V[first];
  // stopped on the way: slow for 40 ms after the first push, with the target still out of reach
  let top = 0, slow = 0, short = false; for (let i = 1; i < first; i++) { if (V[i] > top) top = V[i]; if (top > 20 && P[i] > D * 0.3 && P[i] < D && V[i] < Math.max(4, top * 0.1)) { slow += q[i].t - q[i - 1].t; if (slow > 40) short = true; } else slow = 0; }
  let out = -1, far = false; for (let i = first + 1; i < n; i++) if (inside[i - 1] && !inside[i]) { let j = i; while (j < n && !inside[j]) j++; if (q[Math.min(j, n - 1)].t - q[i - 1].t > 12) { o.exits++; if (out < 0) { out = i; let m = i; for (let k = i; k < Math.min(j, n); k++) if (P[k] > P[m]) m = k; far = P[m] - D > r * 0.8 && q[i].t - q[first].t < 160; } } i = j; }
  o.over = Math.max(0, Math.max(...P.slice(0, Math.max(first, out > 0 && far ? Math.min(n, out + 60) : first) + 1)) - D);
  o.gyro = wander(q.map((s) => s.gx), q.map((s) => s.gy), first, n - 1); o.thumb = wander(q.map((s) => s.tx), q.map((s) => s.ty), first, n - 1);
  o.src = o.thumb < 0.35 * o.gyro ? 'gyro' : o.gyro < 0.35 * o.thumb ? 'thumb' : 'both';
  o.v = (out >= 0 && far) || o.over > r * 1.05 ? 'over' : o.exits ? 'float' : short ? 'short' : 'dead'; return o;
}
// all targets of a round
export function sum(list) {
  const n = list.length, c = (v) => list.filter((o) => o.v === v).length, F = list.filter((o) => o.v === 'float'), O = list.filter((o) => o.v === 'over'), src = ['gyro', 'thumb', 'both'].map((s) => [F.filter((o) => o.src === s).length, s]).sort((a, b) => b[0] - a[0])[0];
  const o = { n, clean: n ? c('dead') / n : 0, time: med(list.map((x) => x.time)) / 1000, dead: c('dead'), over: O.length, float: F.length, short: c('short'), miss: c('miss'), far: med(O.map((x) => x.over)), speed: med(O.map((x) => x.entry)), src: F.length ? src[1] : '', gyro: med(list.map((x) => x.gyro)), thumb: med(list.map((x) => x.thumb)) };
  const worst = [['over', o.over], ['float', o.float], ['short', o.short], ['miss', o.miss]].sort((a, b) => b[1] - a[1])[0]; o.fault = worst[1] > Math.max(1, n * 0.12) ? worst[0] : ''; return o;
}
// the next level after a round (levels count from 1)
export function advance(lvl, s) {
  const l = LEVELS[lvl - 1]; if (s.n < 6) return lvl;
  if (s.clean >= 0.75 && s.time <= l.limit) return Math.min(LEVELS.length, lvl + (s.clean >= 0.92 && s.time < l.limit * 0.8 ? 2 : 1));
  return s.clean < 0.4 ? Math.max(1, lvl - 1) : lvl;
}
const pc = (v) => Math.round(v * 100) + '%';
// the cue for a round: one picture to keep in mind, about the crosshair and the phone and not about muscles
export function cue(s, way = 'both') {
  const f = s && s.fault;
  if (way === 'thumb') return 'Thumb only. Swipe, land, thumb rests on the glass';
  if (way === 'gyro') return 'Gyro only. Turn slowly, like carrying a full glass';
  if (f === 'over') return 'Let the crosshair roll onto the target and die there';
  if (f === 'short') return 'One push, all the way. No second step';
  if (f === 'miss') return 'Stop. See the crosshair stand. Then shoot';
  if (f === 'float') return s.src === 'thumb' ? 'After landing: thumb rests on the glass, no sliding' : 'Thumb makes the trip. The phone hangs still in the air';
  return s ? 'Same stop, a little faster' : 'Swipe, land, freeze. Only then the next one';
}
// what a round showed, in words with numbers
export function words(s) {
  if (s.n < 6) return 'Too few targets to judge.';
  let t = `${s.dead} of ${s.n} stopped dead.`;
  if (s.fault === 'over') t += ` ${s.over} times you flew past, about ${s.far.toFixed(1)}° too far: the crosshair was still doing ${Math.round(s.speed)}° a second when it arrived.`;
  else if (s.fault === 'float') t += ` ${s.float} times you landed and drifted off again. ${{ gyro: 'The phone moved, not the thumb.', thumb: 'The thumb slid, the phone was still.', both: 'Phone and thumb both moved.' }[s.src]}`;
  else if (s.fault === 'short') t += ` ${s.short} times you stopped before the target and needed a second push.`;
  else if (s.fault === 'miss') t += ` ${s.miss} times you shot before the crosshair stood on the target.`;
  return t;
}
// thumb alone, gyro alone, both: which way of aiming stops best, and what follows from it
export function diagnose(w) {
  const v = (s) => s.clean - 0.12 * s.time, have = Object.keys(WAYS).filter((k) => w[k] && w[k].n >= 5), o = { best: 'both', rule: '', why: '', weak: '', set: null, level: 1 }; if (!w.both || w.both.n < 5) return null;
  const b = w.both, one = have.filter((k) => k !== 'both').sort((x, y) => v(w[y]) - v(w[x])), top = one[0], num = (k) => `${WAYS[k]} ${pc(w[k].clean)}`; if (one.length > 1) o.weak = one[1];
  o.why = `Dead stops: ${have.map(num).join(', ')}.`;
  if (top && v(w[top]) - v(b) > 0.08) {
    o.best = top;
    o.rule = top === 'thumb' ? 'Your thumb stops well alone. The gyro spoils the landing. Thumb makes the whole trip while the phone hangs still. Tilt only for the last degree, after the thumb has stopped.' : 'Your gyro stops well alone. The thumb spoils the landing. Use the thumb only for far targets, let it rest, and land with the wrists.';
  } else if (b.fault === 'over') o.rule = 'You arrive too fast. Quick for the first two thirds, slow for the last third: the crosshair should roll onto the target and die there.';
  else if (b.fault === 'float') o.rule = b.src === 'thumb' ? 'You land, then the thumb slides on. Leave it on the glass and press it still until the target is done.' : 'You land, then the phone moves on. Elbows on your ribs or on the table, phone in the palms, and tilt only for the last degree.';
  else if (b.fault === 'short') o.rule = 'You brake too early and need a second push. Commit to one movement that ends on the target.';
  else o.rule = 'Your stops are good. Now it is about doing the same thing faster and on smaller targets.';
  if (b.over / b.n > 0.35 && b.far > 1.2) o.set = { touch: 0.9, gyroScale: 0.9 }; else if (b.float / b.n > 0.35 && b.src === 'gyro') o.set = { gyroScale: 0.85 };
  o.level = b.clean > 0.85 && b.time < 1.7 ? 6 : b.clean > 0.65 ? 4 : b.clean > 0.45 ? 2 : 1; return o;
}

// ------------------------------------------------------------------ the page half
const KEY = 'aimyard.course', $ = (id) => document.getElementById(id);
export function init(ctx) {
  const { S, player, THREE } = ctx, { EYE } = ctx.constants, T = ctx.training;
  let st = { v: 1, lvl: 0, top: 0, log: [], tests: [] }; try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); if (o && Array.isArray(o.log) && Array.isArray(o.tests)) st = Object.assign(st, o); } catch (e) { /* start over */ }
  st.lvl = clamp(Math.round(+st.lvl) || 0, 0, LEVELS.length);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { console.warn('course not saved', e); } };
  const gyro = () => !!S.gyro; let plan = [], at = 0, list = [], q = [], test = {}, last = null, missed = 0, live = false;
  const _d = new THREE.Vector3();
  const sc = { kind: 'targets', cat: 'click', custom: true, course: true, raw: true, lvl: LEVELS[0], input: 'both', cue: '', name: 'Steady hands', desc: '', count: 1, radius: 0.4, spread: 1, lock: true, higher: true, unit: '%', prep: 4, pick, report };
  function pick() {
    const l = sc.lvl, dist = 9.5;
    for (let i = 0; i < 60; i++) {
      const D = (l.D[0] + Math.random() * (l.D[1] - l.D[0])) / RAD, a = Math.random() * 2 * Math.PI, yaw = player.yaw - Math.cos(a) * D, pitch = player.pitch + Math.sin(a) * D * 0.55;
      if (Math.abs(yaw) > 0.95 || pitch > 0.4 || pitch < -0.12 || Math.hypot(yaw - player.yaw, pitch - player.pitch) < l.D[0] * 0.7 / RAD) continue;
      _d.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); const pos = new THREE.Vector3(player.pos.x, player.pos.y + EYE, player.pos.z).addScaledVector(_d, dist), r = Math.tan(l.r / RAD) * dist;
      if (T.targets.every((t) => t.m.position.distanceTo(pos) > (t.r + r) * 1.4)) return { pos, r };
    }
    return null;
  }
  // set the drill up for round `at` of the plan
  function prepare() {
    const p = plan[at]; if (!p) return;
    sc.lvl = p.kind === 'test' ? TEST : p.kind === 'alone' ? LEVELS[Math.max(0, Math.min(st.lvl, 7) - 2)] : LEVELS[st.lvl - 1]; sc.input = p.way; sc.time = p.kind === 'test' ? 30 : 40; sc.count = sc.lvl.n; sc.dwell = sc.lvl.hold || undefined;
    sc.name = p.kind === 'test' ? `Test: ${WAYS[p.way]}` : p.kind === 'alone' ? `Level ${st.lvl}: ${WAYS[p.way]}` : `Level ${st.lvl}: ${STAGES[sc.lvl.stage]}`; sc.cue = cue(p.kind === 'main' ? last : null, p.way);
  }
  function begin(p, name) { plan = p; at = 0; test = {}; last = lastMain(); prepare(); T.setCourseDrill(sc); T.playList(name, plan.map(() => 'course')); }
  const lastMain = () => { const l = st.log.filter((x) => x.k === 'main'); return l.length ? l[l.length - 1] : null; };
  const startTest = () => begin((gyro() ? ['thumb', 'gyro', 'both'] : ['both']).map((way) => ({ kind: 'test', way })), 'Steady hands test');
  // the weaker hand alone once, then together
  const startSession = () => { const t = st.tests[st.tests.length - 1], weak = gyro() && t && t.weak; begin([{ kind: 'main', way: 'both' }, ...(weak ? [{ kind: 'alone', way: weak }] : []), { kind: 'main', way: 'both' }, { kind: 'main', way: 'both' }, { kind: 'main', way: 'both' }], 'Steady hands'); };
  const mine = () => { const r = ctx.getRun(); return r && r.sc === sc ? r : null; };
  ctx.on('playStart', () => { if (!mine()) return; list = []; q = []; missed = 0; live = false; T.hudMsg(sc.cue); });
  ctx.on('frame', (dt, now, state) => {
    const r = state === 'play' && mine(); if (!r || r.phase !== 'go') return; if (!live) { live = true; q = []; }
    const a = ctx.aimIn; if (q.length && now - q[q.length - 1].t < 3.5) return; if (q.length > 4000) q.splice(0, 2000);
    q.push({ t: now, yaw: player.yaw, pitch: player.pitch, gx: -a.gx, gy: a.gy, tx: -a.tx, ty: a.ty });
  });
  ctx.on('aimShot', (e) => { if (mine() && !e.hit) { missed++; T.hudMsg('TOO EARLY'); } });
  ctx.on('targetPop', (e) => {
    if (!mine()) return; const p = e.pos, dx = p.x - player.pos.x, dy = p.y - player.pos.y - EYE, dz = p.z - player.pos.z, h = Math.hypot(dx, dz), ty = Math.atan2(-dx, -dz), tp = Math.atan2(dy, h), c = Math.cos(tp);
    q.push({ t: performance.now(), yaw: player.yaw, pitch: player.pitch, gx: -ctx.aimIn.gx, gy: ctx.aimIn.gy, tx: -ctx.aimIn.tx, ty: ctx.aimIn.ty });
    const o = judge(q.map((s) => Object.assign({ x: -Math.atan2(Math.sin(s.yaw - ty), Math.cos(s.yaw - ty)) * c * RAD, y: (s.pitch - tp) * RAD }, { t: s.t, gx: s.gx, gy: s.gy, tx: s.tx, ty: s.ty })), Math.atan2(e.r, Math.hypot(h, dy)) * RAD);
    if (missed && (o.v === 'dead' || o.v === 'short')) o.v = 'miss'; missed = 0; q = []; list.push(o);
    T.hudMsg({ dead: 'DEAD STOP', over: `${o.over.toFixed(1)}° TOO FAR`, float: { gyro: 'DRIFTED OFF: PHONE', thumb: 'DRIFTED OFF: THUMB', both: 'DRIFTED OFF' }[o.src], short: 'STOPPED SHORT', miss: 'SHOT TOO EARLY' }[o.v]);
  });
  // called by training.js when a round is over: what the results screen shows
  function report() {
    const p = plan[at] || { kind: 'main', way: 'both' }, s = sum(p.kind === 'test' ? list.slice(1) : list), from = st.lvl; let tip = words(s), head = '';
    if (s.n >= 6 || p.kind === 'test') { st.log.push(Object.assign({ at: Math.floor(Date.now() / 1000), k: p.kind, way: p.way, lvl: st.lvl }, s)); if (st.log.length > 200) st.log.shift(); }
    if (p.kind === 'test') {
      test[p.way] = s; head = `TEST ${at + 1} OF ${plan.length}`;
      if (at === plan.length - 1) { const d = diagnose(test); if (d) { st.tests.push({ at: Math.floor(Date.now() / 1000), ways: test, best: d.best, weak: d.weak, rule: d.rule, why: d.why, set: d.set }); if (st.tests.length > 30) st.tests.splice(1, 1); if (!st.lvl) st.lvl = d.level; tip = `${d.why} ${d.rule.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.')} Your training plan is ready.`; head = 'TEST FINISHED'; } else tip = 'Too few targets for a result. Take the test again.'; }
    } else if (p.kind === 'main') {
      st.lvl = advance(st.lvl, s); st.top = Math.max(st.top, st.lvl); last = s; const l = LEVELS[from - 1];
      head = st.lvl > from ? `LEVEL ${from} PASSED` : st.lvl < from ? `BACK TO LEVEL ${st.lvl}` : s.clean >= 0.75 ? `CLEAN, BUT TOO SLOW: ${s.time.toFixed(1)} s, GOAL ${l.limit} s` : `LEVEL ${from}: 75% NEEDED`;
    } else head = `${WAYS[p.way].toUpperCase()}, NOT RATED`;
    save(); const more = at < plan.length - 1; if (more) { at++; prepare(); if (p.kind !== 'test') tip += ` Next round: "${sc.cue}".`; }
    return { score: Math.round(s.clean * 100), head, tip, stats: [['Too far', s.over], ['Drifted off', s.float], [s.miss ? 'Too early' : 'Too short', s.miss || s.short], ['Per target', s.n ? s.time.toFixed(2) + ' s' : '--']] };
  }
  const day = (t) => new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  function html() {
    const t = st.tests[st.tests.length - 1], t0 = st.tests[0], l = LEVELS[Math.max(1, st.lvl) - 1], main = st.log.filter((x) => x.k === 'main');
    let h = '<div class="cCourse"><h3>STEADY HANDS</h3>';
    if (!t) return h + `<p>A course for your own hands: flick, stop dead, stay. No aim help is active in it. It starts with a 90 second test that finds out whether your thumb, your gyro or the mix of both makes the aim float.</p><button class="big" data-ctest>${gyro() ? 'START THE TEST (3 × 30 S)' : 'START THE TEST (30 S)'}</button></div>`;
    h += `<div class="cLv">${LEVELS.map((x, i) => `<i class="${i + 1 < st.lvl ? 'done' : i + 1 === st.lvl ? 'now' : ''}${i && x.stage !== LEVELS[i - 1].stage ? ' gap' : ''}"></i>`).join('')}</div><p><b>Level ${st.lvl} of ${LEVELS.length}: ${STAGES[l.stage]}.</b> ${l.hold ? `Land and hold for ${l.hold} s` : 'Land, stop, shoot'}. Next level at 75% dead stops with ${l.limit} s per target.${main.length ? ` Last round: ${pc(main[main.length - 1].clean)}, ${main[main.length - 1].time.toFixed(1)} s.` : ''}</p>`;
    h += `<p class="rule"><b>Your rule:</b> ${t.rule}<small>${t.why}</small></p>`;
    h += '<ol><li>Elbows on your ribs or on the table. The phone lies in your palms, the fingertips only touch.</li><li>Fast at the start, slow in the last third.</li><li>Landed: thumb stays on the glass, nothing moves. Only then look for the next target.</li></ol>';
    if (st.tests.length > 1) h += `<table class="cTab"><tr><th>Dead stops in the test</th>${Object.keys(WAYS).map((k) => `<th>${WAYS[k]}</th>`).join('')}</tr>${[t0, t].map((x) => `<tr><td>${day(x.at)}</td>${Object.keys(WAYS).map((k) => `<td>${x.ways[k] ? `${pc(x.ways[k].clean)} · ${x.ways[k].time.toFixed(1)} s` : '–'}</td>`).join('')}</tr>`).join('')}</table>`;
    const set = t.set && ctx.coachSet && !ctx.coachTrying() && t.used !== 1 ? Object.fromEntries(Object.keys(t.set).map((k) => [k, Math.round(S[k] * t.set[k] * 100) / 100])) : null;
    h += `<div class="row cGo"><button class="big half" data-cgo>TRAIN<small>${t.weak && gyro() ? 5 : 4} rounds, about 4 minutes. Once a day is enough.</small></button><button class="big half alt" data-ctest>TEST AGAIN<small>once a week shows whether it works</small></button></div>`;
    if (set) h += `<p class="cNote">The test also suggests a lower sensitivity: ${Object.keys(set).map((k) => `${k === 'touch' ? 'touch' : 'gyro'} ${S[k]} → ${set[k]}`).join(', ')}. <button data-cset='${JSON.stringify(set)}'>TRY IT</button></p>`;
    return h + '</div>';
  }
  function bind(root) {
    const on = (s, f) => root.querySelectorAll(s).forEach((b) => b.addEventListener('click', () => f(b)));
    on('[data-ctest]', startTest); on('[data-cgo]', () => (st.tests.length ? startSession() : startTest())); on('[data-cset]', (b) => { st.tests[st.tests.length - 1].used = 1; save(); ctx.coachSet(JSON.parse(b.dataset.cset)); });
  }
  ctx.on('courseDone', () => document.querySelector('[data-tab=tCoach]').click());
  T.setCourseDrill(sc);
  ctx.course = { html, bind, state: () => st, startTest, startSession, drill: sc };
}
