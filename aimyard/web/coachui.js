// AI aim coach, page half: watches the aim while playing, keeps the records, trains the
// model when the report is opened and draws the report (AI COACH tab). Analysis: coach.js.
import { AimRecorder, HitModel, analyze, nextTarget, pack, unpack, quant, SHOT, TRACK, FIGHT0, DIRS, MIN_SHOTS, MIN_TRACK } from './coach.js';

const RAW = 'aimyard.aim', SUM = 'aimyard.coach', MAX_S = 1200, MAX_T = 400;
const HIT = '#1fa7b5', MISS = '#e07a1f'; // validated pair, colour-blind safe on the dark panel
const pc = (v) => Math.round(v * 100) + '%';
const $ = (id) => document.getElementById(id);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const read = (k, d) => { try { return Object.assign(d, JSON.parse(localStorage.getItem(k) || '{}')); } catch (e) { return d; } };

export function init(ctx) {
  const { S, player, bot, THREE } = ctx, { EYE, PH } = ctx.constants, scen = (id) => ctx.training.scen(id);
  const raw = read(RAW, { v: 1, s: [], t: [] }), sum = read(SUM, { v: 1, days: {}, fights: FIGHT0(), undo: null });
  let shots = raw.s.map((a) => unpack(a, SHOT)), tracks = raw.t.map((a) => unpack(a, TRACK)), dirty = false;
  if (!sum.fights || !sum.fights.rail) sum.fights = FIGHT0();
  const rec = new AimRecorder();
  let sess = 0, away = 0, model = null, modelN = -1, fitting = null, report = null, runShots = 0, runTracks = 0;

  // ------------------------------------------------------------------ watching
  // direction, size and angular speed of a target as the player sees it
  const seen = new WeakMap();
  function look(key, x, y, z, r, ry, now) {
    const ox = player.rpos.x, oy = player.rpos.y + EYE, oz = player.rpos.z, dx = x - ox, dy = y - oy, dz = z - oz, h = Math.hypot(dx, dz), d = Math.hypot(h, dy) || 1;
    const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, h);
    let q = seen.get(key); if (!q) seen.set(key, q = { yaw, pitch, t: now, vx: 0, vy: 0, born: now, key });
    const dt = (now - q.t) / 1000;
    if (dt > 0.007) {
      if (dt < 0.25) { const k = Math.min(1, dt / 0.03), dyaw = Math.atan2(Math.sin(yaw - q.yaw), Math.cos(yaw - q.yaw)); q.vx += (-dyaw * Math.cos(pitch) / dt - q.vx) * k; q.vy += ((pitch - q.pitch) / dt - q.vy) * k; } else { q.vx = q.vy = 0; q.born = now; }
      q.t = now; q.yaw = yaw; q.pitch = pitch;
    }
    q.yaw = yaw; q.pitch = pitch; q.rx = Math.atan2(r, d); q.ry = Math.atan2(ry, d); q.dist = d; return q;
  }
  const conf = () => ({ steady: S.steady, steadySwipe: S.steadySwipe && S.steady > 0, steadyTap: S.steadyTap && S.steady > 0, gyroScale: S.gyroScale, touch: S.touch, gyro: S.gyro });
  // the report judges how you aim now: the last shots, and after a change only what came since then
  const since = (a, n, min) => { const c = sum.undo ? a.filter((s) => s.time > sum.undo.at / 1000) : a; return (c.length >= min ? c : a).slice(-n); };
  const study = () => analyze(since(shots, 500, 60), since(tracks, 120, 15), sum.fights, model, conf());
  const err = (q) => Math.hypot(Math.atan2(Math.sin(q.yaw - player.yaw), Math.cos(q.yaw - player.yaw)) * Math.cos(q.pitch), q.pitch - player.pitch);
  function views(now) { // everything that can be aimed at right now
    const run = ctx.getRun(), out = [];
    if (run && (run.sc.kind === 'targets' || run.sc.kind === 'orbs')) { for (const t of ctx.training.targets) out.push(look(t, t.m.position.x, t.m.position.y, t.m.position.z, t.r, t.r, now)); return out; }
    if (run && (run.sc.kind === 'reflex' || run.sc.kind === 'gonogo')) return out;
    const net = ctx.getNet(), foes = net ? (net.foes ? net.foes() : []) : bot.alive ? [bot] : [], k = net ? 1 : ctx.botK();
    for (const f of foes) out.push(look(f, f.rpos.x, f.rpos.y + PH * k / 2, f.rpos.z, 0.5 * k, PH * k / 2, now));
    return out;
  }
  const nearest = (list) => { let b = null, e = 9; for (const q of list) { const v = err(q); if (v < e) { e = v; b = q; } } return b && { q: b, e }; };
  const info = (src, dist) => ({ time: Math.floor(Date.now() / 1000), src, dist, pspd: Math.hypot(player.vel.x, player.vel.z), air: player.onGround ? 0 : 1, sess, sens: S.touch });
  const source = (run) => (run ? (run.id === 'coach' ? 1 : run.sc.kind === 'duel' ? 10 : 0) : ctx.getNet() ? 11 : 10);
  const band = (d) => (d < 8 ? 0 : d < 16 ? 1 : d < 30 ? 2 : 3);

  let last = 0, hp = 0, dirX = 0, dirZ = 0, same = 0, bs = 0, bh = 0, list = [];
  ctx.on('frame', (dt, now, state) => {
    if (state !== 'play' || ctx.isBench()) { away += dt; if (away > 600) sess = 0; return; }
    away = 0; sess += dt / 60;
    rec.sample(now, player.yaw, player.pitch, ctx.aimIn);
    if (now - last < 7.5) return; const step = Math.min(0.1, (now - last) / 1000); last = now;
    list = views(now);
    const run = ctx.getRun(), n = nearest(list);
    // beam
    const beam = run ? ctx.beamInRun() : player.weapon === 'beam' && player.hp > 0;
    if (beam && ctx.isFiring() && n && (!run || run.sc.kind !== 'orbs' || run.sc.count === 1) && n.e < Math.max(0.2, n.q.ry * 5)) {
      const x = Math.atan2(Math.sin(n.q.yaw - player.yaw), Math.cos(n.q.yaw - player.yaw)) * Math.cos(n.q.pitch) / n.q.rx, y = (n.q.pitch - player.pitch) / n.q.ry, box = n.q.ry > n.q.rx * 1.2;
      const r = rec.track(now, player.yaw, player.pitch, n.q, box ? Math.abs(x) < 1 && Math.abs(y) < 1 : Math.hypot(x, y) < 1, info(source(run), n.q.dist), ctx.aimIn);
      if (r) { tracks.push(r); if (tracks.length > MAX_T) tracks.shift(); runTracks++; dirty = true; }
    }
    // the fight: hits taken, readable movement, accuracy by distance
    const F = sum.fights, duel = !run || run.sc.kind === 'duel', sp = Math.hypot(player.vel.x, player.vel.z), vx = sp > 1 ? player.vel.x / sp : 0, vz = sp > 1 ? player.vel.z / sp : 0;
    if ((sp > 1) !== (dirX !== 0 || dirZ !== 0) || vx * dirX + vz * dirZ < 0.75 && sp > 1) { dirX = vx; dirZ = vz; same = 0; } else same += step;
    if (duel) { if (player.hp < hp - 0.5 && player.hp > -200) { F.hurt++; if (same > 0.7) F.hurtSame++; } const ds = player.beamShots - bs, dh = player.beamHits - bh; if (ds > 0 && ds < 20 && n && n.e < 0.25) { const b = F.beam[band(n.q.dist)]; b[0] += dh; b[1] += ds; } }
    hp = player.hp; bs = player.beamShots; bh = player.beamHits;
    if (F.hurt > 600) { F.hurt /= 2; F.hurtSame /= 2; } for (const a of [...F.beam, ...F.rail]) if (a[1] > 4000) { a[0] /= 2; a[1] /= 2; }
  });
  ctx.on('aimShot', (e) => {
    const now = performance.now(), run = ctx.getRun(); if (ctx.isBench()) return;
    rec.sample(now, player.yaw, player.pitch, ctx.aimIn); list = views(now);
    const n = nearest(list); if (!n || n.e > 0.6) return;
    const src = source(run), o = rec.shot(now, player.yaw, player.pitch, n.q, e.hit, Object.assign({ weapon: 1 }, info(src, n.q.dist)));
    shots.push(o); if (shots.length > MAX_S) shots.shift(); runShots++; dirty = true;
    if (src >= 10) { const b = sum.fights.rail[band(n.q.dist)]; b[1]++; if (e.hit) b[0]++; }
  });
  ctx.on('playStart', () => { tipFix = null; rec.reset(); runShots = runTracks = 0; hp = 0; });

  // ------------------------------------------------------------------ keeping
  function save() {
    if (!dirty) return; dirty = false;
    const r = analyze(shots.slice(-Math.max(150, 0)), tracks.slice(-60), null, null, conf()); // the state of today, without the model
    if (r.skills.length) { const d = sum.days[today()] || (sum.days[today()] = {}); for (const s of r.skills) d[s.id] = s.v; d.acc = Math.round(r.acc * 100); const keys = Object.keys(sum.days).sort(); while (keys.length > 60) delete sum.days[keys.shift()]; }
    try { localStorage.setItem(RAW, JSON.stringify({ v: 1, s: shots.map((x) => pack(x, SHOT)), t: tracks.map((x) => pack(x, TRACK)) })); localStorage.setItem(SUM, JSON.stringify(sum)); } catch (e) { console.warn('coach data not saved', e); }
  }
  ctx.on('menuOpen', save); ctx.on('scenarioDone', () => setTimeout(save, 400));
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  // one line for the results screen, from this run only
  let tipFix = null; const HANDS = new Set(['float', 'fight', 'over', 'corr', 'knock']); // the course trains these
  ctx.coachTip = () => {
    tipFix = null;
    try { const r = analyze(runShots >= 25 ? shots.slice(-runShots) : [], runTracks >= MIN_TRACK ? tracks.slice(-runTracks) : [], null, null, conf(), 25), f = r.findings[0]; if (f && f.set && !('steady' in f.set) && !sum.undo) tipFix = f; return f ? tipFix || HANDS.has(f.id) ? `${f.short || `${f.title}. ${f.why}`}${HANDS.has(f.id) ? ' AI COACH > STEADY HANDS trains exactly this.' : ''}` : `${f.title}. ${f.fix}` : ''; } catch (e) { console.error('coach', e); return ''; }
  };
  // the same fix as in the report, right on the results screen
  ctx.on('resultsShown', () => { const b = $('resFix'); b.classList.toggle('hidden', !tipFix); if (tipFix) { b.textContent = setText(tipFix.set); b.disabled = false; } });
  $('resFix').addEventListener('click', () => { if (!tipFix) return; trySet(tipFix.set); tipFix = null; const b = $('resFix'); b.disabled = true; b.textContent = 'DONE. UNDO IN AI COACH'; });

  // ------------------------------------------------------------------ the model
  function learn() {
    if (shots.length < MIN_SHOTS || (model && Math.abs(modelN - total()) < 15)) return Promise.resolve(model);
    if (fitting) return fitting;
    const n = total(), use = shots.slice();
    fitting = new HitModel().fit(use, () => new Promise((f) => setTimeout(f, 0))).then((m) => { model = m; modelN = n; fitting = null; return m; });
    return fitting;
  }
  const total = () => (shots.length ? shots[shots.length - 1].time + shots.length : 0);

  // the coach's own drill: positions and sizes come from the player's misses
  const _dir = new THREE.Vector3();
  ctx.training.setCoachDrill({
    kind: 'targets', cat: 'click', custom: true, name: 'AI Drill', desc: 'Built from your own misses. Weak directions come up more often, and the size follows your level.', time: 60, count: 1, radius: 0.4, spread: 1, lock: true, higher: true, unit: 'pts',
    pick() {
      const recent = shots.filter((s) => s.src < 10);
      for (let i = 0; i < 12; i++) {
        const q = nextTarget(recent, model), a = q.dir * Math.PI / 180, dist = 9.5, D = q.D * Math.PI / 180;
        const yaw = player.yaw - Math.cos(a) * D, pitch = player.pitch + Math.sin(a) * D;
        if (Math.abs(yaw) > 0.95 || pitch > 0.42 || pitch < -0.12) continue; // stay on the wall in front
        _dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
        return { pos: new THREE.Vector3(player.pos.x, player.pos.y + EYE, player.pos.z).addScaledVector(_dir, dist), r: Math.tan(q.size * Math.PI / 180) * dist };
      }
      return null;
    },
  });
  const play = (ids, name) => learn().then(() => { const l = ids.filter((i) => scen(i)); if (l.length) ctx.training.playList(name, l); });

  // ------------------------------------------------------------------ sensitivity suggestion (only ever on request, with undo)
  const INPUT = { touch: 'sTouch', gyroScale: 'sGyroScale', mouse: 'sMouse', steady: 'sSteady', steadySwipe: 'sSteadySwipe', steadyTap: 'sSteadyTap' };
  const NAME = { touch: 'Touch speed', gyroScale: 'Gyro sensitivity', mouse: 'Mouse sensitivity', steady: 'Steady aim', steadySwipe: 'Quiet gyro while swiping', steadyTap: 'Absorb taps' };
  const show = (v) => (v === true ? 'on' : v === false ? 'off' : v), setText = (set) => 'SET ' + Object.keys(set).filter((k) => set[k] !== S[k]).map((k) => `${NAME[k]} ${typeof set[k] === 'boolean' ? show(set[k]) : `${S[k]}\u00a0→\u00a0${set[k]}`}`).join(', ').toUpperCase();
  function put(v) { for (const k in v) { S[k] = v[k]; const el = $(INPUT[k]); if (el) { if (typeof v[k] === 'boolean') el.checked = v[k]; else { el.value = v[k]; const o = el.parentElement.querySelector('output'); if (o) o.textContent = v[k]; } } ctx.emit('setting', k, v[k]); } ctx.saveSettings(); }
  function trySet(nw) { save(); const old = {}; for (const k in nw) old[k] = S[k]; sum.undo = { v: Object.assign(old, sum.undo ? sum.undo.v : null), at: Date.now() }; put(nw); store(); report = null; }
  function trySens(k) { const nw = {}; for (const n of ['touch', 'gyroScale', 'mouse']) nw[n] = Math.round(S[n] * k * 1000) / 1000; trySet(nw); ctx.ui.toast(`Sensitivity ${k < 1 ? '−' : '+'}${Math.round(Math.abs(1 - k) * 100)}%`); render(); }
  ctx.coachSet = (v) => { trySet(v); ctx.ui.toast('Set. Play a drill, then I compare it with before.'); render(); }; ctx.coachTrying = () => !!sum.undo;
  // did the change help? the shots since then against as many from before
  function trial() {
    const at = sum.undo.at / 1000, a = shots.filter((s) => s.time > at), b = shots.filter((s) => s.time <= at).slice(-Math.max(60, a.length)), v = sum.undo.v, what = Object.keys(v).filter((k) => v[k] !== S[k] && (k !== 'mouse' || !('touch' in v))).map((k) => `${NAME[k]} ${show(v[k])} → ${show(S[k])}`).join(', ');
    let t = `You are trying: <b>${what || 'the old values again'}</b>. `;
    if (a.length < 30 || b.length < 30) return t + `${30 - Math.min(30, a.length)} more shots and I can compare it with before.`;
    const hit = (x) => x.filter((s) => s.hit).length / x.length, A = hit(a), B = hit(b), se = Math.sqrt(A * (1 - A) / a.length + B * (1 - B) / b.length) || 0.01, w = (x) => { const q = x.filter((s) => s.inp && s.wob > 0); return q.length >= 15 ? quant(q.map((s) => s.wob), 0.5) : null; }, wa = w(a), wb = w(b);
    t += `Hits ${pc(B)} before, ${pc(A)} since then (${a.length} shots).`; if (wa !== null && wb !== null) t += ` Floating after the landing: ${wb.toFixed(1)}° before, ${wa.toFixed(1)}° now.`;
    const calm = wa !== null && wb !== null && wa < wb * 0.75;
    return t + (A - B > 1.6 * se || (calm && A > B - se) ? ' <b>It helps. Keep it.</b>' : B - A > 1.6 * se ? ' <b>It makes you worse. Undo it.</b>' : ' No clear difference yet.');
  }
  const store = () => { try { localStorage.setItem(SUM, JSON.stringify(sum)); } catch (e) { /* full */ } };

  // ------------------------------------------------------------------ the report
  const root = $('tCoach'); let picked = null, open = false;
  ctx.on('tabOpen', (t) => { open = t === 'tCoach'; if (open) refresh(); });
  ctx.on('menuOpen', () => { if (open) refresh(); });
  function refresh() { report = study(); render(); if (shots.length >= MIN_SHOTS && !(model && Math.abs(modelN - total()) < 15)) { render('learning'); setTimeout(() => learn().then(() => { report = study(); if (open) render(); }), 60); } }

  function headline(r) {
    const s = r.skills.slice().sort((a, b) => b.v - a.v), f = r.findings;
    if (!s.length) return '';
    let t = `Your strongest side is <b>${s[0].name.toLowerCase()}</b>.`;
    if (f.length) t += ` What costs you the most right now: <b>${f[0].title.charAt(0).toLowerCase() + f[0].title.slice(1)}</b>.`; else if (s.length > 1) t += ` I found no clear mistake. The lowest score is <b>${s[s.length - 1].name.toLowerCase()}</b>, so that is where time pays off most.`;
    if (f.length > 1) t += ` After that: ${f.slice(1, 3).map((x) => x.title.charAt(0).toLowerCase() + x.title.slice(1)).join(', then ')}.`;
    return t;
  }
  const bar = (v, max, color, label, val) => `<div class="cBar"><span>${label}</span><i><b style="width:${Math.max(1, v / max * 100).toFixed(1)}%;background:${color}"></b></i><em>${val}</em></div>`;
  function spark(id) { const d = Object.keys(sum.days).sort().map((k) => sum.days[k][id]).filter((v) => v !== undefined).slice(-20); if (d.length < 2) return ['', 0]; const p = d.map((v, i) => `${(i / (d.length - 1) * 62 + 2).toFixed(1)},${(20 - v / 100 * 18).toFixed(1)}`); return [`<svg class="cSpark" viewBox="0 0 66 22"><polyline points="${p.join(' ')}" fill="none" stroke="#9fb0bf" stroke-width="1.5"/><circle cx="${p[p.length - 1].split(',')[0]}" cy="${p[p.length - 1].split(',')[1]}" r="2.6" fill="#eef3f8"/></svg>`, d[d.length - 1] - d[0]]; }

  function flickMap(m) { // 8 directions x 3 distances, one hue: the brighter, the more hits
    const cx = 130, cy = 104, R = [14, 40, 66, 92]; let s = '';
    m.forEach((ring, o) => ring.forEach((c, k) => {
      const a0 = (o * 45 - 21.6) * Math.PI / 180, a1 = (o * 45 + 21.6) * Math.PI / 180, P = (r, a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy - r * Math.sin(a)).toFixed(1)}`, r0 = R[k] + 1, r1 = R[k + 1] - 1, few = c.n < 4, t = Math.max(0, Math.min(1, (c.hit - 0.35) / 0.6));
      const col = few ? 'none' : `rgb(${Math.round(16 + t * 95)},${Math.round(44 + t * 185)},${Math.round(54 + t * 186)})`;
      s += `<path data-c="${o},${k}" d="M${P(r0, a0)} L${P(r1, a0)} A${r1} ${r1} 0 0 0 ${P(r1, a1)} L${P(r0, a1)} A${r0} ${r0} 0 0 1 ${P(r0, a0)}Z" fill="${col}" stroke="${picked === o + ',' + k ? '#fff' : few ? 'rgba(255,255,255,.18)' : 'none'}" stroke-width="${picked === o + ',' + k ? 2 : 1}" pointer-events="all"/>`;
    }));
    const T = (x, y, t, a) => `<text x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
    return `<svg viewBox="0 0 260 208" class="cMap">${s}${T(130, 8, 'up', 'middle')}${T(130, 206, 'down', 'middle')}${T(32, 108, 'left', 'end')}${T(228, 108, 'right', 'start')}</svg>`;
  }
  function hands(l) { // what the hands do against what reaches the screen
    const max = Math.max(0.5, l.gyro, l.thumb, l.wob), f = (v) => v.toFixed(1) + '°', cut = l.raw > 0.3 ? 1 - l.wob / l.raw : 0;
    return bar(l.gyro, max, MISS, 'Gyro', f(l.gyro)) + bar(l.thumb, max, MISS, 'Thumb', f(l.thumb)) + bar(l.wob, max, HIT, 'Crosshair', f(l.wob)) + `<p class="cLeg"><span>${S.steady > 0 && cut > 0.1 ? `Steady aim ${S.steady} takes out ${pc(cut)} of the shake. ` : ''}${l.wob < 0.3 ? 'Your crosshair stands still when you shoot.' : 'The lower the last bar, the more your aim stands.'}</span></p>`;
  }
  function anatomy(a) {
    const max = Math.max(...[a.hit, a.miss].map((s) => s.react + s.move + s.settle), 1), C = ['#5b6b79', '#1fa7b5', '#0f6f7a'];
    const row = (n, s) => (s.n ? `<div class="cRow"><span>${n}</span><i>${[s.react, s.move, s.settle].map((v, k) => (v > 0 ? `<b style="flex:0 0 calc(${(v / max * 100).toFixed(1)}% - 2px);background:${C[k]}">${v / max > 0.1 ? Math.round(v) : ''}</b>` : '')).join('')}</i></div>` : '');
    return row('Hits', a.hit) + row('Misses', a.miss) + `<p class="cLeg">${['start moving', 'main flick', 'correct and settle'].map((t, k) => `<span><u style="background:${C[k]}"></u>${t}</span>`).join('')}<span>milliseconds, typical shot</span></p>`;
  }
  function landing(p) { // where the first movement ends, seen along the flick
    const u = 17, cx = 130, cy = 74, cl = (v, m) => Math.max(-m, Math.min(m, v)); let s = '';
    for (const q of p) { const x = cx + cl(q.x, 7) * u, y = cy + cl(q.y, 3.9) * u; s += q.hit ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4" fill="${HIT}" fill-opacity=".8"/>` : `<path d="M${(x - 2.6).toFixed(1)} ${(y - 2.6).toFixed(1)}l5.2 5.2m0-5.2l-5.2 5.2" stroke="${MISS}" stroke-width="1.6"/>`; }
    return `<svg viewBox="0 0 260 150"><path d="M4 ${cy}H256" stroke="rgba(255,255,255,.14)"/><circle cx="${cx}" cy="${cy}" r="${u}" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.55)" stroke-width="1.5"/>${s}<text x="4" y="146">too short</text><text x="256" y="146" text-anchor="end">too far</text></svg><p class="cLeg"><span><u style="background:${HIT};border-radius:50%"></u>shot hit</span><span><u class="x">×</u>shot missed</span><span>circle = target</span></p>`;
  }
  function whatIf(w) { const max = Math.max(0.06, ...w.map((x) => Math.abs(x.d))); return w.map((x) => { const v = x.d / max * 50; return `<div class="cWi"><span>${x.name}</span><i><b style="${v >= 0 ? `left:50%;width:${v.toFixed(1)}%;background:${HIT}` : `right:50%;width:${(-v).toFixed(1)}%;background:${MISS}`}${x.sure ? '' : ';opacity:.45'}"></b></i><em>${x.d >= 0 ? '+' : '−'}${Math.abs(x.d * 100).toFixed(1)}${x.sure ? '' : ' ?'}</em></div>`; }).join('') + '<p class="cLeg"><span>change in hits per 100 shots, everything else equal. "?" = the model is not sure</span></p>'; }
  function pace(c) {
    const lo = Math.min(...c.map((p) => p.rate)), hi = Math.max(...c.map((p) => p.rate)), X = (d) => 14 + (d + 120) / 280 * 232, Y = (r) => 92 - (hi > lo ? (r - lo) / (hi - lo) : 0.5) * 72, best = c.reduce((a, b) => (b.rate > a.rate ? b : a)), now = c.find((p) => p.d === 0);
    return `<svg viewBox="0 0 260 122" id="cPace"><path d="M14 98H246" stroke="rgba(255,255,255,.14)"/><polyline points="${c.map((p) => X(p.d).toFixed(1) + ',' + Y(p.rate).toFixed(1)).join(' ')}" fill="none" stroke="${HIT}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M${X(0)} 14V98" stroke="rgba(255,255,255,.35)" stroke-dasharray="3 3"/><circle cx="${X(0)}" cy="${Y(now.rate)}" r="4" fill="#0a0f14" stroke="#eef3f8" stroke-width="2"/>${best.d ? `<circle cx="${X(best.d)}" cy="${Y(best.rate)}" r="5" fill="${HIT}" stroke="#0a0f14" stroke-width="2"/><text x="${Math.max(24, Math.min(236, X(best.d)))}" y="${Y(best.rate) - 9}" text-anchor="middle">best</text>` : ''}
      <text x="14" y="112">120 ms sooner</text><text x="${X(0)}" y="112" text-anchor="middle">now</text><text x="246" y="112" text-anchor="end">160 ms later</text></svg>
      <p class="cLeg"><span id="cPaceT">${best.d === 0 ? 'Your timing is right where the model wants it.' : `Hits per second would peak ${Math.abs(best.d)} ms ${best.d > 0 ? 'later' : 'sooner'} (${pc(best.p)} instead of ${pc(now.p)} hits, +${pc(best.rate / now.rate - 1)} speed).`}</span></p>`;
  }
  const box = (title, sub, html) => `<div class="cBox"><h4>${title}</h4>${sub ? `<small>${sub}</small>` : ''}${html}</div>`;

  function render(status) {
    const r = report || (report = study()), need = shots.length < MIN_SHOTS && tracks.length < MIN_TRACK, C = r.charts, sc = document.getElementById('menu').scrollTop;
    const secs = Math.round(tracks.length * 1.6);
    const state = status === 'learning' ? 'Learning from your shots …' : r.model ? (r.model.ok ? `Model trained on ${r.model.n} of your shots. On shots it had not seen it ranks a hit above a miss ${pc(r.model.auc)} of the time (50% = guessing).` : `Model trained on ${r.model.n} shots, but your misses follow no pattern it can predict yet. The findings below come from direct measurements.`) : '';
    let h = `<div class="cTop"><div><h3>AI AIM COACH</h3><p class="cHead">${need ? 'Play a few drills or duels. I watch how your aim moves around every shot and learn what makes <b>you</b> hit or miss.' : headline(r)}</p><p class="cNote">${shots.length} shots and ${secs} s of tracking analysed. ${state} Runs on this device, nothing is sent anywhere.</p></div></div>`;
    h += ctx.course.html();
    if (need) {
      h += `<div class="cNeed">${bar(Math.min(MIN_SHOTS, shots.length), MIN_SHOTS, HIT, 'Clicks', `${Math.min(MIN_SHOTS, shots.length)} / ${MIN_SHOTS}`)}${bar(Math.min(MIN_TRACK, tracks.length), MIN_TRACK, HIT, 'Tracking', `${Math.min(13, secs)} / 13 s`)}</div><button class="big" data-play="wall,pin,strafe,smooth" data-name="First check">START THE FIRST CHECK (4 DRILLS, 4 MIN)</button>`;
      root.innerHTML = h; bind(); return;
    }
    // plan: a warm-up, the drills of the top findings, the AI drill
    const plan = []; for (const f of r.findings.slice(0, 4)) for (const d of f.drills) if (d !== 'coach' && d !== 'duel' && !plan.includes(d) && plan.length < 3) { plan.push(d); break; }
    if (!plan.length) plan.push('wall', 'smooth'); const ids = ['sixer', ...plan.filter((d) => d !== 'sixer'), 'coach'];
    h += `<div class="row cGo"><button class="big half" data-play="${ids.join(',')}" data-name="Coach plan">TODAY'S PLAN<small>${ids.map((i) => scen(i).name).join(' · ')}</small></button><button class="big half alt" data-play="coach" data-name="AI Drill">AI DRILL<small>targets placed where you miss</small></button></div>`;
    if (sum.undo) h += `<div class="cUndo"><span>${trial()}</span><button data-undo>UNDO</button><button data-keep>KEEP IT</button></div>`;
    h += `<div class="cCards">${r.findings.slice(0, 6).map((f, i) => `<div class="cCard${i < 3 ? ' lead' : ''}"><h4><span>${i + 1}</span>${f.title}</h4><p>${f.why}</p><p class="fix">${f.fix}</p><div class="cFoot"><small>${f.conf} · worth up to about ${Math.max(1, Math.round(f.gain * 100))}% more hits</small><div>${HANDS.has(f.id) ? '<button class="go" data-cgo>STEADY HANDS</button>' : ''}${f.set && !sum.undo ? `<button data-set='${JSON.stringify(f.set)}'>${'steady' in f.set ? 'AIM HELP: ' + setText(f.set).slice(4) : setText(f.set)}</button>` : ''}${f.sens && Math.abs(1 - f.sens) > 0.015 && !sum.undo ? `<button data-sens="${f.sens}">TRY ${f.sens < 1 ? '−' : '+'}${Math.round(Math.abs(1 - f.sens) * 100)}% SENS</button>` : ''}${f.drills.filter((d) => scen(d)).slice(0, HANDS.has(f.id) ? 1 : 2).map((d) => `<button class="go" data-play="${d}" data-name="${scen(d).name}">${scen(d).name}</button>`).join('')}</div></div></div>`).join('') || '<div class="cCard"><h4>No clear mistake found</h4><p>Your numbers are even in every direction and situation I can measure. Keep playing: small habits show up with more shots.</p></div>'}</div>`;
    h += `<p class="label full">Skills</p><div class="cSkills">${r.skills.map((s) => { const [sv, d] = spark(s.id); return `<div><span>${s.name}<small>${s.t}</small></span><i class="mtr"><b style="width:${s.v}%"></b></i><em>${s.v}</em>${sv}<u>${Math.abs(d) >= 3 ? (d > 0 ? '▲ ' : '▼ ') + Math.abs(d) : ''}</u></div>`; }).join('')}</div>`;
    h += '<p class="label full">In detail</p><div class="cGrid">';
    if (C.map) h += box('Flick map', 'Hit rate by direction and distance. Brighter = more hits. Tap a field.', flickMap(C.map) + `<p class="cLeg" id="cMapT">${mapText(C)}</p>`);
    if (r.land) h += box('Your hands and your crosshair', `Back and forth between landing and shot, last ${r.land.n} flicks`, hands(r.land));
    if (C.landing) h += box('Where your first movement ends', 'Every flick turned so that it points to the right', landing(C.landing));
    if (C.anatomy) h += box('Anatomy of a shot', '', anatomy(C.anatomy));
    if (C.whatIf && C.whatIf.length) h += box('What would change your result', 'The model replays your own shots with one thing different', whatIf(C.whatIf));
    if (C.pace) h += box('Are you too fast or too slow?', 'Hits per second if you clicked sooner or later', pace(C.pace));
    if (r.track) h += box('Tracking', `delay ${r.track.lag} ms · speed match ${pc(r.track.gain)}${r.track.turn > 0 ? ` · turns in ${Math.round(r.track.turn)} ms` : ''}`, C.trackSpeed.filter((x) => x.n > 1).map((x) => bar(x.on, 1, HIT, x.b > 900 ? 'very fast' : x.a === 0 ? 'slow target' : x.a === 10 ? 'medium' : 'fast', pc(x.on))).join('') + '<p class="cLeg"><span>time on target by target speed</span></p>');
    if (C.session && C.session.filter((x) => x.n > 11).length > 1) h += box('Through a session', 'Hit rate by minutes played', C.session.filter((x) => x.n > 11).map((x) => bar(x.hit, 1, HIT, x.b > 900 ? '30+ min' : `${x.a}-${x.b} min`, pc(x.hit))).join(''));
    if (C.range && C.range.some((x) => x.beam[1] > 30 || x.rail[1] > 4)) h += box('Fights by distance', '', `<table class="cTab"><tr><th></th>${C.range.map((x) => `<th>${x.name}</th>`).join('')}</tr>${[['Beam', 'beam', 30], ['Rail', 'rail', 4]].map(([n, k, m]) => `<tr><td>${n}</td>${C.range.map((x) => `<td>${x[k][1] > m ? pc(x[k][0] / x[k][1]) : '–'}</td>`).join('')}</tr>`).join('')}</table>`);
    h += '</div><button class="wide" data-reset>FORGET EVERYTHING AND START OVER</button>';
    root.innerHTML = h; document.getElementById('menu').scrollTop = sc; bind();
  }
  function mapText(C) { if (!picked) { const w = C.oct.filter((o) => o.n >= 8).sort((a, b) => a.hit - b.hit)[0]; return w ? `<span>Lowest: ${w.name}, ${pc(w.hit)} of ${w.n} shots</span>` : '<span>Outlined fields have too few shots</span>'; } const [o, k] = picked.split(',').map(Number), c = C.map[o][k]; return `<span>${DIRS[o]}, ${['short (2-10°)', 'medium (10-25°)', 'long (25°+)'][k]}: ${c.n ? `${pc(c.hit)} of ${c.n} shots, ${Math.round(c.time)} ms` : 'no shots yet'}</span>`; }
  function bind() {
    ctx.course.bind(root); root.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => play(b.dataset.play.split(','), b.dataset.name)));
    root.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { trySet(JSON.parse(b.dataset.set)); ctx.ui.toast('Set. Play a drill, then I compare it with before.'); render(); }));
    root.querySelectorAll('[data-sens]').forEach((b) => b.addEventListener('click', () => trySens(+b.dataset.sens)));
    root.querySelectorAll('.cMap path').forEach((p) => p.addEventListener('click', () => { picked = picked === p.dataset.c ? null : p.dataset.c; render(); }));
    const q = (s, f) => { const e = root.querySelector(s); if (e) e.addEventListener('click', f); };
    q('[data-undo]', () => { put(sum.undo.v); sum.undo = null; store(); report = null; ctx.ui.toast('Old settings restored'); render(); });
    q('[data-keep]', () => { sum.undo = null; store(); report = null; render(); });
    q('[data-reset]', (e) => { if (e.target.dataset.arm) { shots = []; tracks = []; sum.days = {}; sum.fights = FIGHT0(); model = null; modelN = -1; report = null; rec.reset(); dirty = true; save(); refresh(); } else { e.target.dataset.arm = 1; e.target.textContent = 'TAP AGAIN TO DELETE THE COACH DATA (SETTINGS AND SCORES STAY)'; } });
    const pv = root.querySelector('#cPace'); if (pv) pv.addEventListener('pointermove', (e) => { const b = pv.getBoundingClientRect(), d = Math.max(-120, Math.min(160, Math.round((((e.clientX - b.left) / b.width * 260 - 14) / 232 * 280 - 120) / 20) * 20)), c = report.charts.pace.find((x) => x.d === d), n = report.charts.pace.find((x) => x.d === 0); if (c) root.querySelector('#cPaceT').textContent = d === 0 ? `Now: ${pc(c.p)} hits` : `${Math.abs(d)} ms ${d > 0 ? 'later' : 'sooner'}: ${pc(c.p)} hits, ${c.rate >= n.rate ? '+' : '−'}${pc(Math.abs(c.rate / n.rate - 1))} hits per second`; });
  }
  window.__aimyardCoach = { shots: () => shots, tracks: () => tracks, report: () => report, learn, model: () => model, save, sum, refresh };
}
