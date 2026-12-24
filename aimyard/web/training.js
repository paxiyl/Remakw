// Training engine: runs the scenarios in scenarios.js, scores them, coaches, and
// owns the TRAINING tab and the results screen. The core (game.js) calls
// update / shot / beamTick; everything else it needs comes through `core`.

import { SCENARIOS, CATS, RANKS, PLAYLISTS, CUSTOM_FIELDS, CUSTOM_MOTIONS, cleanCustom, customToScenario } from './scenarios.js';

const CUSTOM_KEY = 'aimyard.customDrills', MAX_CUSTOM = 12;
const HIT_C = '#1fa7b5', MISS_C = '#e07a1f'; // validated pair (colour-blind safe on the dark panel)
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const $ = (id) => document.getElementById(id);

export function createTraining(core) {
  const { THREE, S, scene, player, bot, STATS, saveStats, C } = core;
  const { EYE, PH, MAXHP } = C;
  let run = null;
  const setRun = (r) => { run = r; core.setRun(r); };

  // ------------------------------------------------------------------ custom drills
  let customs = [];
  try { const l = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]'); if (Array.isArray(l)) customs = l.filter((x) => x && typeof x.id === 'string' && /^c_[a-z0-9]+$/.test(x.id)).slice(0, MAX_CUSTOM).map((x) => Object.assign(cleanCustom(x), { id: x.id })); } catch (e) { customs = []; }
  const saveCustoms = () => localStorage.setItem(CUSTOM_KEY, JSON.stringify(customs));
  let coachDrill = null; // made by the AI coach (coachui.js) from the player's own misses
  let courseDrill = null; // the Steady Hands course (course.js)
  const scen = (id) => { if (id === 'coach') return coachDrill; if (id === 'course') return courseDrill; if (SCENARIOS[id]) return SCENARIOS[id]; const c = customs.find((x) => x.id === id); return c ? customToScenario(c) : null; };

  // ------------------------------------------------------------------ targets
  const targets = []; let tid = 0;
  const geo = new THREE.SphereGeometry(1, 24, 18);
  const _v = new THREE.Vector3(), _p = new THREE.Vector3();
  function material(color) { return new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.55 }); }
  function drop(t) { scene.remove(t.m); t.m.material.dispose(); const i = targets.indexOf(t); if (i >= 0) targets.splice(i, 1); }
  function clearTargets() { while (targets.length) drop(targets[0]); }
  function area(sc) {
    return sc.area || { x: [-6.5 * sc.spread, 6.5 * sc.spread], y: [EYE - 2.4 * Math.min(1.25, sc.spread), EYE + 2.4 * Math.min(1.25, sc.spread)], z: [-10.75, -9.25] };
  }
  function randomPos(sc) {
    const A = area(sc), gap = sc.radius * (sc.gapK || 4);
    let p = null;
    for (let tries = 0; tries < 60; tries++) {
      if (sc.roam) p = new THREE.Vector3(rnd(-15, 15), rnd(0.8, 4.5), rnd(-15, 15));
      else if (sc.arc) { const a = rnd(-sc.arc, sc.arc) * Math.PI / 180; p = new THREE.Vector3(player.pos.x + Math.sin(a) * sc.dist, rnd(0.8, 3.6), player.pos.z - Math.cos(a) * sc.dist); }
      else p = new THREE.Vector3(rnd(A.x[0], A.x[1]), Math.max(0.6, rnd(A.y[0], A.y[1])), rnd(A.z[0], A.z[1]));
      if (sc.roam && (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 6 || core.buried(p, sc.radius))) continue;
      if (targets.every((t) => t.m.position.distanceTo(p) > gap)) break;
    }
    return p;
  }
  // how spheres move: init(t, A, sp) once, step(t, dt, A) every frame (false = it left the play area)
  const dir2 = (t, sp, ky) => { const a = Math.random() * Math.PI * 2; t.tx = Math.cos(a) * sp; t.ty = Math.sin(a) * sp * ky; };
  const walls = (t, A) => {
    const p = t.m.position;
    if (p.x < A.x[0]) { p.x = A.x[0]; t.vx = Math.abs(t.vx); t.tx = Math.abs(t.tx || t.vx); } else if (p.x > A.x[1]) { p.x = A.x[1]; t.vx = -Math.abs(t.vx); t.tx = -Math.abs(t.tx || t.vx); }
    if (p.y < A.y[0]) { p.y = A.y[0]; t.vy = Math.abs(t.vy); t.ty = Math.abs(t.ty || t.vy); } else if (p.y > A.y[1]) { p.y = A.y[1]; t.vy = -Math.abs(t.vy); t.ty = -Math.abs(t.ty || t.vy); }
    if (A.z[1] > A.z[0]) { if (p.z < A.z[0]) { p.z = A.z[0]; t.vz = Math.abs(t.vz); } else if (p.z > A.z[1]) { p.z = A.z[1]; t.vz = -Math.abs(t.vz); } }
  };
  const seek = (t, dt, acc) => { const dx = t.tx - t.vx, dy = t.ty - t.vy, d = Math.hypot(dx, dy), m = acc * dt; if (d <= m) { t.vx = t.tx; t.vy = t.ty; } else { t.vx += dx / d * m; t.vy += dy / d * m; } };
  const move = (t, dt) => { const p = t.m.position; p.x += t.vx * dt; p.y += t.vy * dt; p.z += t.vz * dt; };
  const MOTION = {
    strafe: {
      init(t, A, sp) { t.vx = (Math.random() < 0.5 ? -1 : 1) * sp; t.tx = t.vx; t.ty = 0; t.hold = rnd(...t.sc.hold); t.sp = sp; },
      step(t, dt, A) { t.hold -= dt; if (t.hold <= 0) { t.hold = rnd(...t.sc.hold); t.tx = -Math.sign(t.tx) * t.sp; } seek(t, dt, 60); move(t, dt); walls(t, A); return true; },
    },
    react: {
      init(t, A, sp) { t.sp = sp; t.hold = 0; dir2(t, sp, 0.7); },
      step(t, dt, A) { t.hold -= dt; if (t.hold <= 0) { t.hold = rnd(...t.sc.hold); t.sp = rnd(...t.sc.speed); dir2(t, t.sp, 0.7); } seek(t, dt, 75); move(t, dt); walls(t, A); return true; },
    },
    dive: {
      init(t, A, sp) { t.sp = sp; t.hold = 0; t.tx = 0; t.ty = sp; },
      step(t, dt, A) { t.hold -= dt; if (t.hold <= 0) { t.hold = rnd(...t.sc.hold); const s = rnd(...t.sc.speed); t.ty = (t.ty > 0 ? -1 : 1) * s; t.tx = rnd(-0.45, 0.45) * s; } seek(t, dt, 45); move(t, dt); walls(t, A); return true; },
    },
    bounce: {
      init(t, A, sp) { const a = Math.random() * Math.PI * 2; t.vx = Math.cos(a) * sp; t.vy = Math.sin(a) * sp * 0.7; t.vz = rnd(-0.4, 0.4) * sp; t.tx = t.vx; t.ty = t.vy; },
      step(t, dt, A) { move(t, dt); walls(t, A); return true; },
    },
    smooth: {
      init(t, A, sp) { t.ph = [rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)]; t.k = sp; t.tt = 0; },
      step(t, dt, A) {
        t.tt += dt * t.k; const s = t.tt, f = t.ph, mid = (a) => (a[0] + a[1]) / 2, h = (a) => (a[1] - a[0]) / 2, p = t.m.position;
        p.set(mid(A.x) + h(A.x) * (0.62 * Math.sin(s * 0.9 + f[0]) + 0.38 * Math.sin(s * 1.73 + f[1])), mid(A.y) + h(A.y) * (0.6 * Math.sin(s * 1.13 + f[2]) + 0.4 * Math.sin(s * 2.1 + f[3])), mid(A.z) + h(A.z) * Math.sin(s * 0.7 + f[1]));
        return true;
      },
    },
    orbit: {
      init(t, A, sp) { t.a = rnd(-0.5, 0.5); t.w = sp; t.tw = sp; t.hold = 1.5; t.R = 8.2; },
      step(t, dt) {
        t.hold -= dt; if (t.hold <= 0) { t.hold = rnd(0.7, 2.2); t.tw = rnd(...t.sc.speed) * (Math.random() < 0.45 ? -Math.sign(t.tw) : Math.sign(t.tw)); }
        t.w += (t.tw - t.w) * Math.min(1, dt * 5); t.a += t.w * dt; t.tt = (t.tt || 0) + dt;
        t.m.position.set(player.pos.x + Math.sin(t.a) * t.R, 2 + Math.sin(t.tt * 1.1) * 1.1, player.pos.z - Math.cos(t.a) * t.R); return true;
      },
    },
    toss: {
      init(t) { const p = t.m.position; p.set(rnd(-6, 6), -0.6, rnd(-11, -8)); t.vx = rnd(-2.2, 2.2) - p.x * 0.12; t.vy = rnd(8.5, 11.5); },
      step(t, dt) { t.vy -= 9.5 * dt; move(t, dt); return t.m.position.y > -0.9; },
    },
    comet: {
      init(t, A, sp) { const s = Math.random() < 0.5 ? -1 : 1; t.m.position.set(-s * 13, rnd(0.9, 5.2), rnd(-12, -8)); t.vx = s * sp; t.vy = rnd(-0.8, 0.8); },
      step(t, dt) { move(t, dt); return Math.abs(t.m.position.x) < 13.6; },
    },
    comet2: { // custom 'slide'
      init(t, A, sp) { t.vx = (Math.random() < 0.5 ? -1 : 1) * sp; t.tx = t.vx; },
      step(t, dt, A) { move(t, dt); walls(t, A); return true; },
    },
    rise: {
      init(t, A, sp) { t.m.position.set(rnd(-7, 7), rnd(-1.4, 0.2), rnd(-11, -8)); t.vy = sp; t.x0 = t.m.position.x; t.f = rnd(0, 6.28); t.wb = rnd(0.5, 1.3); },
      step(t, dt) { const p = t.m.position; p.y += t.vy * dt; t.tt = (t.tt || 0) + dt; p.x = t.x0 + Math.sin(t.tt * 2.2 + t.f) * t.wb; return p.y < 7.5; },
    },
  };
  function spawnTarget(sc, pos, color) {
    let r0 = sc.radius; if (sc.pick && !pos) { const q = sc.pick(); if (q) { pos = q.pos; r0 = q.r; } }
    const m = new THREE.Mesh(geo, material(color || S.tgtColor));
    m.scale.setScalar(r0); m.position.copy(pos || randomPos(sc));
    scene.add(m);
    const t = { m, rid: tid = tid % 1e6 + 1, sc, r: r0, r0, born: run ? run.elapsed : 0, vx: 0, vy: 0, vz: 0, hp: sc.hp || 0 };
    if (sc.moving) t.vx = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 2.2);
    const M = MOTION[sc.motion]; if (M) M.init(t, area(sc), sc.speed ? rnd(...sc.speed) : 0);
    targets.push(t);
    return t;
  }
  // targets that come one by one with a random pause in between
  function respawn(sc) { if (sc.pause) run.pauses.push(rnd(...sc.pause)); else spawnTarget(sc); }
  function light() { // 'Call Out': one lit target at a time
    if (!targets.length) return;
    let n = targets[Math.floor(Math.random() * targets.length)]; if (n === run.lit && targets.length > 1) n = targets[(targets.indexOf(n) + 1) % targets.length];
    run.lit = n;
    for (const t of targets) { const on = t === n; t.m.material.color.set(on ? S.tgtColor : '#59616b'); t.m.material.emissive.set(on ? S.tgtColor : '#59616b'); t.m.material.emissiveIntensity = on ? 0.75 : 0.15; }
  }
  function raySphere(o, d, c, r) {
    const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z, b = ox * d.x + oy * d.y + oz * d.z, disc = b * b - (ox * ox + oy * oy + oz * oz - r * r);
    if (disc < 0) return Infinity;
    const t = -b - Math.sqrt(disc);
    return t >= 0 ? t : Infinity;
  }
  let rayT = null;
  function rayTargets(o, d, tmax) { let bt = tmax; rayT = null; for (const t of targets) { const x = raySphere(o, d, t.m.position, t.r); if (x < bt) { bt = x; rayT = t; } } return rayT ? bt : Infinity; }

  // ------------------------------------------------------------------ coaching samples
  // Aim error in units of the target radius: (1, 0) = exactly the right edge.
  const angles = (d) => [Math.atan2(-d.x, -d.z), Math.asin(clamp(d.y, -1, 1))];
  function errTo(o, d, c, r) {
    _v.copy(c).sub(o); const dist = _v.length(); _v.divideScalar(dist);
    const [ty, tp] = angles(_v), [ay, ap] = angles(d), ar = Math.atan2(r, dist);
    return { x: -wrapA(ay - ty) * Math.cos(tp) / ar, y: (ap - tp) / ar, ty, tp };
  }
  function sampleClick(o, d, hit) {
    if (!targets.length && run.sc.kind !== 'skeet') return;
    let best = null, bd = Infinity;
    if (run.sc.kind === 'skeet') best = errTo(o, d, _p.copy(bot.pos).setY(bot.pos.y + 0.9), 0.55);
    else for (const t of targets) { const e = errTo(o, d, t.m.position, t.r), q = Math.hypot(e.x, e.y); if (q < bd) { bd = q; best = e; } }
    const [ay, ap] = angles(d);
    let over = 0;
    if (run.prevAim) {
      // along the flick: positive = past the centre, negative = short of it
      const fx = -wrapA(best.ty - run.prevAim[0]), fy = best.tp - run.prevAim[1], fl = Math.hypot(fx, fy);
      if (fl > 0.05) over = (best.x * fx + best.y * fy) / fl;
    }
    run.prevAim = [ay, ap];
    if (run.samples.length < 400) run.samples.push({ x: best.x, y: best.y, hit, over });
  }
  function sampleTrack(o, d, c, r) {
    const e = errTo(o, d, c, r);
    if (run.prevT) {
      const vx = -wrapA(e.ty - run.prevT[0]), vy = e.tp - run.prevT[1], vl = Math.hypot(vx, vy);
      if (vl > 0.002) { const lag = (e.x * vx + e.y * vy) / vl; if (Math.abs(lag) < 8) { run.lagSum += lag; run.lagN++; } }
    }
    run.prevT = [e.ty, e.tp];
    if (run.sampleN++ % 4 === 0 && run.samples.length < 400) run.samples.push({ x: e.x, y: e.y, hit: Math.hypot(e.x, e.y) <= 1 });
  }

  // ------------------------------------------------------------------ firing
  function reward(pos, life, headshot) {
    run.hits++; run.streak++; run.bestStreak = Math.max(run.bestStreak, run.streak); run.killTimes.push(life);
    const pts = 100 + Math.max(0, Math.round(60 * (1 - Math.min(1, life / 1.5)))) + (headshot ? 50 : 0);
    run.score += pts;
    core.hitMark(); core.sfx.hit(10); core.popSparks(pos);
    core.showDamage('+' + pts, pos, false);
    return pts;
  }
  function shot(o, d) {
    const sc = run.sc;
    if (sc.dwell) { msg('No shooting here: stop and hold'); return; }
    if (sc.cd) { if (run.elapsed - (run.lastShot === undefined ? -9 : run.lastShot) < sc.cd) return; run.lastShot = run.elapsed; }
    run.shots++;
    const bw = core.rayWorld(o, d, 200);
    let bt = bw, best = null, head = false;
    if (sc.kind === 'skeet') { const x = core.botHit(o, d, bw); if (x < bw) { bt = x; best = bot; } } else { const x = rayTargets(o, d, bw); if (rayT) { bt = x; best = rayT; } }
    const end = _p.copy(o).addScaledVector(d, bt).clone();
    core.shotFx(end);
    if (sc.kind !== 'reflex' && sc.kind !== 'gonogo') { core.emit('aimShot', { rail: true, hit: !!best, run: run.id }); sampleClick(o, d, !!best); }
    if (!best) {
      run.streak = 0; core.wallSparks(end, 6, 2);
      if (sc.kind === 'reflex' && run.rPhase === 'go') run.misses++;
      return;
    }
    if (sc.kind === 'reflex') {
      if (run.rPhase === 'wait') { run.early++; msg('Too early!'); nextReflex(false); return; }
      const ms = Math.round(performance.now() - run.goAt);
      run.reacts.push(ms); run.hits++; msg(ms + ' ms');
      core.sfx.hit(80); core.popSparks(best.m.position); core.hitMark();
      nextReflex(true); return;
    }
    if (sc.kind === 'gonogo') {
      const life = run.elapsed - best.born;
      if (best.red) { run.score -= 150; run.wrong++; run.streak = 0; msg('RED! -150'); core.sfx.hurt(); } else { run.reacts.push(Math.round(life * 1000)); reward(best.m.position, life); msg(Math.round(life * 1000) + ' ms'); }
      drop(best); run.goIn = rnd(0.35, 1.1); return;
    }
    if (sc.kind === 'skeet') {
      head = end.y > bot.pos.y + 1.42 * (S.botScale || 1);
      reward(end, run.elapsed - run.launch, head); core.botFlinch(head);
      bot.pos.set(rnd(-7, 7), 0.02, rnd(-13, -5)); bot.vel.set(0, 0, 0); bot.prev.copy(bot.pos); bot.onGround = true; bot.skyT = 0.25; run.launch = run.elapsed + 0.25;
      return;
    }
    const pos = best.m.position;
    core.emit('hit', { weapon: 'rail', dmg: 0, headshot: false, point: pos, distance: o.distanceTo(pos), scenario: true });
    reward(pos, run.elapsed - best.born); core.emit('targetPop', { pos, r: best.r });
    drop(best); respawn(sc);
  }
  // 'Stop and Hold': the crosshair has to stay on a sphere. Slipping off throws the progress away
  function dwellStep(sc, dt) {
    const [o, d] = core.eye(), x = rayTargets(o, d, 200), t = x < 200 ? rayT : null, old = run.on;
    if (old && old !== t) { run.on = null; if (targets.includes(old)) { old.m.material.emissiveIntensity = 0.2; if (run.held > 0.04) { run.streak = 0; run.slips++; } } }
    if (!t) return;
    if (run.on !== t) { run.on = t; run.held = 0; if (run.elapsed - (t.left || -9) > 0.03) run.shots++; }
    run.held += dt; t.left = run.elapsed; t.m.material.emissiveIntensity = 0.2 + 0.8 * Math.min(1, run.held / sc.dwell);
    if (run.held < sc.dwell) return;
    const e = errTo(o, d, t.m.position, t.r); if (run.samples.length < 400) run.samples.push({ x: e.x, y: e.y, hit: true, over: 0 });
    if (els.msg.textContent) msg(''); run.on = null; reward(t.m.position, Math.max(0, run.elapsed - Math.max(t.born, run.lastPop || 0) - sc.dwell)); run.lastPop = run.elapsed;
    core.sfx.pop(); core.emit('targetPop', { pos: t.m.position, r: t.r }); drop(t); respawn(sc);
  }
  // one beam tick (20 per second). Returns the distance to what was hit, or Infinity.
  function beamTick(o, d, tw) {
    const sc = run.sc;
    run.shots++;
    if (sc.kind === 'track') {
      const x = core.botHit(o, d, tw);
      sampleTrack(o, d, _p.copy(bot.pos).setY(bot.pos.y + 0.9), 0.5);
      if (x < tw) { run.hits++; run.score += 10; }
      return x;
    }
    const x = rayTargets(o, d, tw), t = rayT;
    if (sc.count === 1 && targets[0]) sampleTrack(o, d, targets[0].m.position, targets[0].r);
    if (!t) { run.streak = 0; return Infinity; }
    if (sc.only && t !== run.lit) return x;
    run.hits++; run.score += 10;
    core.hitMark(); core.sfx.hit(6); core.hitSparks(_p.copy(o).addScaledVector(d, x), 3, 3);
    core.emit('hit', { weapon: 'beam', dmg: 0, headshot: false, point: t.m.position, distance: x, scenario: true });
    if (sc.hp) {
      t.hp--; t.m.material.emissiveIntensity = 0.2 + 0.55 * t.hp / sc.hp; t.r = t.r0 * (0.75 + 0.25 * t.hp / sc.hp); t.m.scale.setScalar(t.r);
      if (t.hp <= 0) {
        run.kills++; run.score += 50; run.killTimes.push(run.elapsed - (run.lastPop || 0)); run.lastPop = run.elapsed;
        core.popSparks(t.m.position); core.sfx.pop(); core.showDamage('+50', t.m.position, false);
        drop(t); respawn(sc); if (sc.only) light();
      }
    }
    return x;
  }

  // ------------------------------------------------------------------ run loop
  const els = { time: $('runTime'), score: $('runScore'), name: $('runName'), count: $('countdown'), msg: $('reflexMsg'), pace: $('runPace'), acc: $('runAcc') };
  const msg = (t) => { els.msg.textContent = t; core.onMsg(t); };
  // numbers a replay needs to show this HUD again
  function hudState(o, iT, iS, iC, iP) {
    const rf = run.sc.kind === 'reflex';
    o[iT] = rf ? run.round : run.phase === 'count' ? run.sc.time : run.left; o[iS] = rf ? (run.reacts.length ? Math.round(avg(run.reacts)) : -1) : run.phase === 'count' ? 0 : finalScore(run);
    o[iC] = run.phase === 'count' ? Math.max(0, run.count) : 0; o[iP] = run.phase === 'go' ? 1 : 0;
  }
  const put = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  const hudText = (m, t, s) => (m.kind === 'reflex' ? [t + '/' + m.rounds, s < 0 ? '--' : s + ' ms'] : [t.toFixed(1), String(s)]);
  function hudReplay(m, t, s, c) { const x = hudText(m, t, s); put(els.time, x[0]); put(els.score, x[1]); put(els.count, c > 0 ? String(Math.ceil(c)) : ''); }
  const hudName = (n) => { els.name.textContent = n; els.pace.textContent = els.acc.textContent = ''; }, hudMsg = (t, c) => { els.msg.textContent = t; if (c !== undefined) els.count.textContent = c; };
  function nextReflex(advance) {
    clearTargets();
    if (advance) run.round++;
    if (run.round >= run.sc.rounds) { finish(); return; }
    run.rPhase = 'wait'; run.goIn = 1.0 + Math.random() * 2.2;
    const sc = { radius: 0.55, spread: 0.6 };
    run.rTarget = spawnTarget(sc, randomPos(sc), '#6b7079');
  }
  let queue = null; // running playlist { name, ids, i, res: [] }
  function start(id, keepQueue) {
    const sc = scen(id); if (!sc) return;
    if (!keepQueue) queue = null;
    core.leaveNet();
    core.audioInit();
    showResultsPanel(false);
    if (run) end();
    clearTargets(); core.newRun();
    core.loadMap(sc.map || 'room');
    const st = sc.start || (sc.map === 'pit' ? [0, 14] : [0, 6]);
    player.pos.set(st[0], 0.01, st[1]); player.vel.set(0, 0, 0); player.yaw = 0; player.pitch = 0; player.hp = MAXHP; player.prev.copy(player.pos); player.rpos.copy(player.pos); player.railCd = 0;
    setRun({ id, sc, title: sc.name, phase: 'count', count: sc.prep ? sc.prep : S.trainCount === undefined ? 3 : Math.max(0.05, +S.trainCount), elapsed: 0, left: sc.time || 0, score: 0, hits: 0, shots: 0, kills: 0, streak: 0, bestStreak: 0, expired: 0, wrong: 0,
      killTimes: [], reacts: [], early: 0, misses: 0, round: 0, rPhase: 'wait', goIn: 0, goAt: 0, pauses: [], samples: [], sampleN: 0, lagSum: 0, lagN: 0, tl: [], launch: 0, dealt: 0, taken: 0, frags: 0, deaths: 0, accT: -1, on: null, held: 0, slips: 0 });
    const beam = sc.kind === 'track' || sc.kind === 'orbs' || (sc.kind === 'duel' && sc.weapon !== 'rail');
    player.weapon = beam ? 'beam' : 'rail';
    const useBot = !!sc.bot;
    core.botActive(useBot);
    if (useBot) {
      core.ai.spawn(); bot.pos.set(rnd(-3, 3), 0.01, sc.kind === 'duel' ? -13 : sc.bot.want ? 6 - Math.min(11, sc.bot.want) : -5); bot.vel.set(0, 0, 0); bot.prev.copy(bot.pos); bot.aimYaw = Math.PI; bot.yaw = Math.PI;
    }
    els.name.textContent = queue ? `${queue.name} ${queue.i + 1}/${queue.ids.length} · ${sc.name}` : sc.name;
    msg('');
    core.enterTraining(sc);
  }
  // score with the accuracy factor applied (what the results screen will show)
  function finalScore(r) {
    const sc = r.sc, acc = r.shots ? r.hits / r.shots : 0;
    if (sc.kind === 'track' || sc.kind === 'orbs') return Math.round(r.score * (0.5 + acc / 2));
    if (sc.kind === 'duel') return Math.max(0, Math.round(r.dealt + r.frags * 100 - r.taken * 0.5));
    if (sc.kind === 'gonogo') return Math.max(0, Math.round(r.score * (0.6 + 0.4 * acc)));
    return Math.round(r.score * (0.6 + 0.4 * acc));
  }
  function update(dt) {
    if (!run) return;
    const sc = run.sc;
    if (run.phase === 'count') {
      run.count -= dt;
      els.count.textContent = run.count > 0 ? Math.ceil(run.count) : '';
      if (run.count <= 0) {
        run.phase = 'go'; core.blip(1200, 0.15, 'triangle', 0.15);
        if (sc.kind === 'targets' || sc.kind === 'orbs') { for (let i = 0; i < sc.count; i++) spawnTarget(sc); if (sc.only) light(); }
        if (sc.kind === 'reflex') nextReflex(false);
        if (sc.kind === 'gonogo') run.goIn = 0.8;
      } else if (Math.ceil(run.count) !== Math.ceil(run.count + dt)) core.blip(700, 0.1, 'triangle', 0.12);
      els.time.textContent = sc.kind === 'reflex' ? '0/' + sc.rounds : sc.time.toFixed(1);
      els.score.textContent = '0'; els.pace.textContent = ''; els.acc.textContent = '';
      return;
    }
    if (run.phase !== 'go') return;
    run.elapsed += dt;
    if (sc.kind === 'reflex') {
      if (run.rPhase === 'wait') {
        run.goIn -= dt;
        if (run.goIn <= 0 && run.rTarget) { run.rPhase = 'go'; run.goAt = performance.now(); run.rTarget.m.material.color.set('#00ff9c'); run.rTarget.m.material.emissive.set('#00ff9c'); }
      }
      els.time.textContent = run.round + '/' + sc.rounds;
      els.score.textContent = run.reacts.length ? Math.round(avg(run.reacts)) + ' ms' : '--';
      return;
    }
    if (sc.kind === 'gonogo') {
      run.goIn -= dt;
      if (!targets.length && run.goIn <= 0) { const red = Math.random() < 0.32; const t = spawnTarget(sc, null, red ? '#ff3344' : '#00ff9c'); t.red = red; }
      for (const t of targets.slice()) if (run.elapsed - t.born > (t.red ? 0.85 : 1.0)) { if (!t.red) { run.score -= 50; run.expired++; msg('Too slow'); } else { run.score += 60; msg('Good hold'); } drop(t); run.goIn = rnd(0.35, 1.1); }
    }
    if (sc.dwell) dwellStep(sc, dt);
    const A = area(sc);
    for (const t of targets.slice()) {
      if (sc.moving) { const p = t.m.position, X = 7.5 * sc.spread; p.x += t.vx * dt; if (Math.abs(p.x) > X) { t.vx = -t.vx; p.x = Math.sign(p.x) * X; } }
      const M = MOTION[sc.motion];
      if (M && !M.step(t, dt, A)) { run.expired++; run.streak = 0; drop(t); respawn(sc); continue; }
      if (sc.life) {
        const k = 1 - (run.elapsed - t.born) / sc.life;
        if (k <= 0) { run.expired++; run.streak = 0; drop(t); respawn(sc); continue; }
        t.r = t.r0 * Math.min(1, 0.35 + 0.65 * Math.sqrt(k)); t.m.scale.setScalar(t.r);
      }
    }
    for (let i = run.pauses.length - 1; i >= 0; i--) if ((run.pauses[i] -= dt) <= 0) { run.pauses.splice(i, 1); spawnTarget(sc); }
    run.left = Math.max(0, sc.time - run.elapsed);
    const fs = finalScore(run), sec = Math.floor(run.elapsed);
    els.time.textContent = run.left.toFixed(1);
    els.score.textContent = fs;
    if (run.accT !== sec) { // once a second: timeline, accuracy and pace against your best run
      run.accT = sec; run.tl[sec] = fs;
      els.acc.textContent = run.shots ? Math.round(run.hits / run.shots * 100) + '%' : '';
      const pb = STATS[run.id] && STATS[run.id].pace;
      if (pb && pb[sec] !== undefined && sec > 2 && S.trainPace !== false) { const df = fs - pb[sec]; els.pace.textContent = (df >= 0 ? '▲ +' : '▼ ') + df + ' vs best'; els.pace.className = df >= 0 ? 'up' : 'down'; } else els.pace.textContent = '';
    }
    if (run.left <= 0) finish();
  }

  // ------------------------------------------------------------------ ranks
  // position on the rank ladder: 0 = unranked, 1 = Bronze reached, 6 = Nova reached (fractional)
  function rankPos(sc, score) {
    const T = sc.tiers; if (!T || score === null || score === undefined) return 0;
    const hi = sc.higher, ok = (i) => (hi ? score >= T[i] : score <= T[i]);
    let n = 0; while (n < T.length && ok(n)) n++;
    if (n === T.length) return n;
    const a = n ? T[n - 1] : hi ? 0 : T[0] * 1.6, b = T[n];
    return n + clamp((score - a) / (b - a), 0, 0.999);
  }
  function badge(sc, score, small) {
    if (!sc.tiers) return '';
    const n = Math.floor(rankPos(sc, score)); if (!n) return `<span class="rk none">${small ? '–' : 'Unranked'}</span>`;
    return `<span class="rk" style="--rkc:${RANKS[n - 1].c}">${RANKS[n - 1].name}</span>`;
  }
  const best = (id) => (STATS[id] && STATS[id].best !== null && STATS[id].best !== undefined ? STATS[id].best : null);
  function rating() {
    const cats = CATS.map((c) => {
      const ids = Object.keys(SCENARIOS).filter((k) => SCENARIOS[k].cat === c.id && SCENARIOS[k].tiers);
      const v = ids.map((k) => rankPos(SCENARIOS[k], best(k))).sort((a, b) => b - a).slice(0, 3);
      while (v.length < Math.min(3, ids.length)) v.push(0);
      return { ...c, v: avg(v), ids };
    });
    return { cats, total: avg(cats.map((c) => c.v)) };
  }
  const rankText = (v) => (v >= 1 ? RANKS[Math.min(RANKS.length, Math.floor(v)) - 1].name : 'Unranked');

  // ------------------------------------------------------------------ finish
  function coach(r, acc) {
    const sc = r.sc, tips = [];
    if (sc.dwell) {
      if (r.hits < 5) return 'Flick to the target, stop, and let the crosshair stand on it. No shooting needed.';
      if (acc < 60) tips.push(`You slipped off ${r.slips} times. Come in slower for the last bit of the flick: the hand should be at rest when the crosshair touches the target.`);
      else if (acc < 85) tips.push('Good stops. Now relax the grip right after the flick: a squeezing hand shakes.');
      else tips.push('You stop dead. Go faster, or take the smaller targets of Anchor.');
    } else if (sc.kind === 'targets' || sc.kind === 'skeet') {
      const ov = r.samples.filter((s) => s.over && Math.abs(s.over) < 6).map((s) => s.over), m = avg(ov);
      const bx = avg(r.samples.filter((s) => Math.abs(s.x) < 6).map((s) => s.x));
      if (r.shots < 5) return 'Not enough shots for a tip. Go again.';
      if (ov.length > 8 && m > 0.28) tips.push('You fly past targets before you shoot. Start braking earlier, or lower your sensitivity a notch.');
      else if (ov.length > 8 && m < -0.28) tips.push('You shoot before you arrive. Let the crosshair reach the target, or raise your sensitivity a notch.');
      if (Math.abs(bx) > 0.35) tips.push(`Your shots land ${bx > 0 ? 'right' : 'left'} of centre on average. Check your grip.`);
      if (acc < 70) tips.push('Accuracy is costing you points. Slow down until you hit 85%, then add speed.');
      else if (acc > 93) tips.push('Very clean. You have room to shoot faster and accept a miss or two.');
    } else if (sc.kind === 'track' || sc.kind === 'orbs') {
      const lag = r.lagN > 40 ? r.lagSum / r.lagN : 0;
      if (lag < -0.35) tips.push('You trail behind the target. Look at where it is going, not at the beam.');
      else if (lag > 0.35) tips.push('You run ahead of the target. Relax and match its speed.');
      if (sc.hp && sc.count > 1) tips.push(`You popped a target every ${(sc.time / Math.max(1, r.kills)).toFixed(1)} s. Look at the next one just before the current one breaks.`);
      else if (acc < 35) tips.push('Aim for smooth, small movements first. Contact time comes before correcting hard.');
      else if (acc > 75) tips.push('Great contact time. Try a harder tracking drill.');
    } else if (sc.kind === 'gonogo') tips.push(r.wrong > 2 ? 'Too many red shots. Wait for the colour, then go.' : 'Good control. Now cut your reaction time.');
    else if (sc.kind === 'reflex') tips.push(r.early > 1 ? 'You are guessing. False starts cost 100 ms each.' : 'Rest your finger on the button. Pressing deeper costs time.');
    else if (sc.kind === 'duel') tips.push(r.taken > r.dealt ? 'You take more than you deal. Change strafe direction the moment you get hit.' : 'You win the trades. Turn up the bot skill for a better workout.');
    return tips.slice(0, 2).join(' ') || 'Solid run. Consistency is what moves your average.';
  }
  function finish() {
    const r = run, sc = r.sc, id = r.id;
    core.stopFiring();
    let score = finalScore(r), stats;
    const acc = r.shots ? Math.round(r.hits / r.shots * 100) : 0;
    if (sc.kind === 'reflex') {
      const a = r.reacts.length ? Math.round(avg(r.reacts)) : 9999;
      score = a + r.early * 100; // a false start costs 100 ms
      stats = [['Fastest', (r.reacts.length ? Math.min(...r.reacts) : '--') + ' ms'], ['Average', a + ' ms'], ['False starts', r.early]];
    } else if (sc.kind === 'track' || sc.kind === 'orbs') {
      stats = [['On target', acc + '%'], ['Beam hits', r.hits]];
      if (sc.hp) stats.push(['Popped', r.kills], ['Per target', (r.kills ? (sc.time / r.kills).toFixed(2) : '--') + ' s']); else stats.push(['Time', sc.time + ' s']);
    } else if (sc.kind === 'duel') stats = [['Frags', r.frags], ['Deaths', r.deaths], ['Damage dealt', Math.round(r.dealt)], ['Damage taken', Math.round(r.taken)], ['Accuracy', acc + '%']];
    else if (sc.kind === 'gonogo') stats = [['Reaction', r.reacts.length ? Math.round(avg(r.reacts)) + ' ms' : '--'], ['Red shots', r.wrong], ['Too slow', r.expired]];
    else {
      const kt = avg(r.killTimes);
      stats = [['Hits', r.hits], ['Accuracy', acc + '%'], ['Avg time to hit', kt ? Math.round(kt * 1000) + ' ms' : '--'], ['Best streak', r.bestStreak]];
      if (sc.dwell) stats = [['Popped', r.hits], ['Stopped first try', acc + '%'], ['Slipped off', r.slips], ['Time per target', (r.hits ? (sc.time / r.hits).toFixed(2) : '--') + ' s']];
      if (sc.life || r.expired) stats.push(['Escaped', r.expired]);
    }
    const own = sc.report ? sc.report(r) : null; if (own) { score = own.score; stats = own.stats; r.head = own.head; }
    const st = STATS[id] || (STATS[id] = { best: null, runs: [] });
    const prevBest = st.best, prevPace = st.pace ? st.pace.slice() : null;
    const isBest = st.best === null || (sc.higher ? score > st.best : score < st.best);
    if (isBest) { st.best = score; if (r.tl.length) st.pace = r.tl.slice(0, 200).map((v) => v || 0); }
    st.runs.push({ s: score, a: acc, d: Date.now() });
    if (st.runs.length > 30) st.runs.shift();
    saveStats();
    clearTargets();
    r.phase = 'done';
    core.emit('scenarioDone', { id, name: r.title, score, isBest, acc, higherIsBetter: sc.higher, unit: sc.unit });
    if (queue) queue.res.push({ id, name: sc.name, score, sc });
    showResults(r, score, isBest, prevBest, own ? null : prevPace, stats, (own && own.tip) || (core.coachTip && core.coachTip(r)) || coach(r, acc));
  }

  // ------------------------------------------------------------------ results screen
  function canvas2d(el) {
    const k = Math.min(3, devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
    el.width = Math.max(1, w * k); el.height = Math.max(1, h * k);
    const g = el.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    return [g, w, h];
  }
  // aim error map: the circle is the target, every mark is where the crosshair was
  function drawScatter(el, samples) {
    const [g, w, h] = canvas2d(el), R = 2.6, u = Math.min(w, h) / 2 / R, cx = w / 2, cy = h / 2;
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx, 4); g.lineTo(cx, h - 4); g.moveTo(4, cy); g.lineTo(w - 4, cy); g.stroke();
    g.beginPath(); g.arc(cx, cy, u, 0, 7); g.fillStyle = 'rgba(255,255,255,.06)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; g.stroke();
    for (const s of samples) {
      const q = Math.hypot(s.x, s.y), f = q > R * 0.96 ? R * 0.96 / q : 1, x = cx + s.x * f * u, y = cy - s.y * f * u;
      if (s.hit) { g.globalAlpha = 0.8; g.fillStyle = HIT_C; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); } else { g.globalAlpha = 0.95; g.strokeStyle = MISS_C; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 3, y + 3); g.moveTo(x + 3, y - 3); g.lineTo(x - 3, y + 3); g.stroke(); }
    }
    g.globalAlpha = 1;
  }
  // running score against the previous best run
  function drawPace(el, tl, pace, tipEl) {
    const n = Math.max(tl.length, 2), max = Math.max(1, ...tl.map((v) => v || 0), ...(pace || []));
    const px = (i, w) => 4 + (w - 8) * i / (n - 1), py = (v, h) => h - 5 - (h - 12) * Math.max(0, v) / max;
    const draw = (hover) => {
      const [g, w, h] = canvas2d(el);
      g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1; g.beginPath(); g.moveTo(4, h - 4.5); g.lineTo(w - 4, h - 4.5); g.stroke();
      const line = (a, color, dash) => { g.strokeStyle = color; g.lineWidth = 2; g.lineJoin = 'round'; g.setLineDash(dash); g.beginPath(); for (let i = 0; i < Math.min(n, a.length); i++) g[i ? 'lineTo' : 'moveTo'](px(i, w), py(a[i] || 0, h)); g.stroke(); g.setLineDash([]); };
      if (pace) line(pace, 'rgba(255,255,255,.5)', [4, 4]);
      line(tl, HIT_C, []);
      if (hover !== undefined) { g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(px(hover, w), 2); g.lineTo(px(hover, w), h - 4); g.stroke(); }
    };
    draw();
    const idle = tipEl.textContent;
    el.onpointermove = el.onpointerdown = (e) => {
      const b = el.getBoundingClientRect(), i = clamp(Math.round((e.clientX - b.left) / b.width * (n - 1)), 0, tl.length - 1);
      draw(i); tipEl.textContent = `${i} s: ${tl[i] || 0}${pace && pace[i] !== undefined ? ' (best run ' + pace[i] + ')' : ''}`;
    };
    el.onpointerleave = () => { draw(); tipEl.textContent = idle; };
  }
  function showResultsPanel(on) { $('results').classList.toggle('hidden', !on); }
  function ladder(sc, score) {
    if (!sc.tiers) return '';
    const v = rankPos(sc, score), n = Math.floor(v), next = n < RANKS.length ? RANKS[n] : null;
    return `<div class="ladder">${RANKS.map((r, i) => `<i class="${i < n ? 'on' : ''}" style="--rkc:${r.c};--f:${i < n ? 100 : i === n ? Math.round((v - n) * 100) : 0}%"></i>`).join('')}</div>
      <div class="ladderT">${badge(sc, score)}<span>${next ? `${next.name} at ${sc.tiers[n]}${sc.unit === 'ms' ? ' ms' : ''}` : 'Top rank reached'}</span></div>`;
  }
  function showResults(r, score, isBest, prevBest, prevPace, stats, tip) {
    const sc = r.sc, u = sc.unit === 'ms' ? ' ms' : sc.unit === '%' ? '%' : '', st = STATS[r.id];
    core.setState('results');
    showResultsPanel(true); $('results').classList.remove('match'); $('resRetry').textContent = 'RETRY'; $('resRetry').classList.toggle('hidden', !!r.sc.course);
    $('resName').textContent = r.title || sc.name;
    $('resScore').textContent = score + u;
    const df = prevBest === null ? 0 : score - prevBest;
    $('resBest').textContent = isBest ? (prevBest === null ? 'FIRST SCORE SET' : `NEW BEST (${df > 0 ? '+' : ''}${df}${u})`) : `Best ${st.best}${u} (${df > 0 ? '+' : ''}${df}${u})`;
    $('resBest').classList.toggle('pb', isBest); if (r.head) { $('resBest').textContent = r.head; $('resBest').classList.toggle('pb', /PASSED|FINISHED/.test(r.head)); }
    $('resRank').innerHTML = ladder(sc, score);
    $('resStats').innerHTML = stats.map(([k, v]) => `<div><b>${v}</b>${k}</div>`).join('');
    $('resTip').textContent = tip;
    const hist = st.runs.slice(-12), vals = hist.map((x) => x.s), max = Math.max(...vals), min = Math.min(...vals);
    $('resHist').innerHTML = hist.map((x, i) => { const f = max === min ? 1 : sc.higher ? (x.s - min) / (max - min) : (max - x.s) / (max - min); return `<i title="${x.s}${u}" class="${i === hist.length - 1 ? 'cur' : ''}" style="height:${10 + f * 90}%"></i>`; }).join('');
    $('resHistT').textContent = `Last ${hist.length} run${hist.length === 1 ? '' : 's'} · average ${Math.round(avg(vals))}${u}`;
    const hasS = r.samples.length > 3, hasT = r.tl.length > 3;
    $('resScatBox').classList.toggle('hidden', !hasS); $('resPaceBox').classList.toggle('hidden', !hasT);
    if (hasS) { $('resScatT').innerHTML = `<span class="lgd"><i style="background:${HIT_C}"></i>hit</span><span class="lgd x"><i style="color:${MISS_C}">✕</i>miss</span>`; drawScatter($('resScat'), r.samples); }
    if (hasT) { $('resPaceT').textContent = prevPace ? 'Score over time, dashed: best run' : 'Score over time'; drawPace($('resPace'), r.tl.map((v) => v || 0), prevPace, $('resPaceT')); }
    // playlist: next drill or the summary
    const nx = $('resNext'), more = queue && queue.i < queue.ids.length - 1;
    nx.classList.toggle('hidden', !queue);
    if (queue) { const n = more ? scen(queue.ids[queue.i + 1]) : null; nx.textContent = more ? 'NEXT: ' + (n ? n.name : '').toUpperCase() : r.sc.course ? 'DONE' : 'ROUTINE DONE'; }
    renderList(); core.emit('resultsShown');
  }
  function matchResults(title, headline, sub, stats, tip) { // free duels with a limit use the same screen
    core.setState('results'); showResultsPanel(true);
    $('resName').textContent = title; $('resScore').textContent = headline; $('resBest').textContent = sub; $('resBest').classList.remove('pb'); $('resRank').innerHTML = '';
    $('resStats').innerHTML = stats.map(([k, v]) => `<div><b>${v}</b>${k}</div>`).join(''); $('resTip').textContent = tip || '';
    $('resHist').innerHTML = ''; $('resHistT').textContent = '';
    for (const x of ['resScatBox', 'resPaceBox', 'resNext']) $(x).classList.add('hidden');
    core.emit('resultsShown'); $('results').classList.add('match'); $('resRetry').textContent = 'REMATCH'; $('resRetry').classList.remove('hidden');
  }
  $('resNext').addEventListener('click', () => {
    if (!queue) return;
    if (queue.i < queue.ids.length - 1) { queue.i++; start(queue.ids[queue.i], true); return; }
    const q = queue; queue = null;
    const ranks = q.res.map((x) => rankPos(x.sc, x.score));
    showResultsPanel(false); end(); core.openMenu();
    if (q.ids[0] === 'course') core.emit('courseDone'); else core.toast(`<b>${esc(q.name)}</b> finished: ${q.res.length} drills, average rank ${rankText(avg(ranks))}`, 'gold');
  });
  function playList(name, ids) { ids = ids.filter((x) => scen(x)); if (!ids.length) return; queue = { name, ids, i: 0, res: [] }; start(ids[0], true); }
  function end() {
    if (!run) return;
    core.emit('runEnd', { id: run.id });
    setRun(null); clearTargets(); els.count.textContent = ''; msg('');
    core.leaveTraining();
  }
  const retry = () => { if (run) start(run.id, !!queue); };

  // ------------------------------------------------------------------ TRAINING tab
  let filter = 'all', editId = null;
  const tab = $('tTrain');
  tab.innerHTML = '<div id="trTop"></div><div id="trLists" class="row"></div><div id="trCats" class="row chips"></div><div id="scenList"></div><div id="trEdit" class="hidden"></div>';
  function coachMix() { // the five weakest drills, one per category first
    const { cats } = rating(), out = [];
    for (const c of cats.slice().sort((a, b) => a.v - b.v)) { const w = c.ids.slice().sort((a, b) => rankPos(SCENARIOS[a], best(a)) - rankPos(SCENARIOS[b], best(b)))[0]; if (w) out.push(w); }
    return out.slice(0, 5);
  }
  function renderList() {
    const R = rating();
    $('trTop').innerHTML = `<div class="trRate"><small>YARD RATING</small><b>${Math.round(R.total * 100)}</b><span class="rk ${R.total >= 1 ? '' : 'none'}" style="--rkc:${R.total >= 1 ? RANKS[Math.min(5, Math.floor(R.total) - 1)].c : '#889'}">${rankText(R.total)}</span></div>
      <div class="trBars">${R.cats.map((c) => `<div title="${c.hint}"><small>${c.name}</small><span class="mtr"><i style="width:${(c.v / 6 * 100).toFixed(1)}%"></i></span><em>${Math.round(c.v * 100)}</em></div>`).join('')}</div>`;
    const L = $('trLists'); L.innerHTML = '';
    const pl = (name, sub, fn, cls) => { const b = document.createElement('button'); b.className = 'pl ' + (cls || ''); b.innerHTML = `<b>${name}</b><small>${sub}</small>`; b.addEventListener('click', fn); L.appendChild(b); };
    pl('Coach Mix', 'your weak spots', () => playList('Coach Mix', coachMix()), 'coach');
    for (const p of PLAYLISTS) pl(p.name, `${p.ids.length} drills · ${p.mins} min`, () => playList(p.name, p.ids));
    const K = $('trCats'); K.innerHTML = '';
    for (const [id, name] of [['all', 'All'], ...CATS.map((c) => [c.id, c.name]), ['custom', 'My drills']]) {
      const b = document.createElement('button'); b.className = filter === id ? 'sel' : ''; b.textContent = name; b.dataset.cat = id; b.addEventListener('click', () => { filter = id; renderList(); }); K.appendChild(b);
    }
    const el = $('scenList'); el.innerHTML = '';
    const list = filter === 'custom' ? [] : Object.keys(SCENARIOS).filter((k) => filter === 'all' || SCENARIOS[k].cat === filter);
    if (filter === 'custom') for (const c of customs) list.push(c.id);
    for (const id of list) {
      const sc = scen(id), st = STATS[id], b = best(id), u = sc.unit === 'ms' ? ' ms' : '', card = document.createElement('div');
      card.className = 'scen'; card.dataset.id = id;
      const hist = st ? st.runs.slice(-10) : [], vals = hist.map((r) => r.s), max = Math.max(...vals, 1), min = Math.min(...vals, 0);
      card.innerHTML = `<h3>${esc(sc.name)}${b !== null ? badge(sc, b, true) : ''}</h3><p>${esc(sc.desc)}</p>
        <div class="foot"><span class="best">${b !== null ? 'Best ' + b + u + ' · ' + st.runs.length + ' run' + (st.runs.length === 1 ? '' : 's') : 'No runs yet'}</span>
        <span class="spark">${hist.map((r) => { const f = max === min ? 1 : sc.higher ? (r.s - min) / (max - min) : (max - r.s) / (max - min); return `<i style="height:${10 + f * 90}%"></i>`; }).join('')}</span></div>
        <div class="row">${sc.custom ? '<button class="alt" data-edit>EDIT</button>' : ''}<button class="go">START</button></div>`;
      card.querySelector('.go').addEventListener('click', () => start(id));
      const e = card.querySelector('[data-edit]'); if (e) e.addEventListener('click', () => edit(id));
      el.appendChild(card);
    }
    if (filter === 'custom') {
      const n = document.createElement('div'); n.className = 'scen new';
      n.innerHTML = '<h3>Build your own</h3><p>Pick size, speed, distance and motion. Share it with a code.</p><div class="row"><button class="alt" data-paste>PASTE CODE</button><button class="go">NEW DRILL</button></div>';
      n.querySelector('.go').addEventListener('click', () => { if (customs.length >= MAX_CUSTOM) { core.toast('12 custom drills is the limit. Delete one first.'); return; } edit(null); });
      n.querySelector('[data-paste]').addEventListener('click', () => { core.askText('Paste a drill code (AYD1-...)', importDrill); });
      el.appendChild(n);
    }
  }
  // ---- custom drill editor
  const encode = (c) => { const o = { n: c.name, b: c.beam ? 1 : 0, m: CUSTOM_MOTIONS.indexOf(c.motion), v: CUSTOM_FIELDS.map(([k]) => c[k]) }; return 'AYD1-' + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, ''); };
  function importDrill(s) {
    try {
      const m = /^AYD1-([A-Za-z0-9+/]+)$/.exec(String(s).trim()), o = JSON.parse(decodeURIComponent(escape(atob(m[1])))), c = { name: o.n, beam: !!o.b, motion: CUSTOM_MOTIONS[o.m] };
      CUSTOM_FIELDS.forEach(([k], i) => { c[k] = o.v[i]; });
      if (customs.length >= MAX_CUSTOM) { core.toast('12 custom drills is the limit. Delete one first.'); return false; }
      customs.push(Object.assign(cleanCustom(c), { id: 'c_' + Date.now().toString(36) })); saveCustoms(); filter = 'custom'; renderList(); core.toast('Drill added', 'gold'); return true;
    } catch (e) { core.toast('That is not a valid drill code.'); return false; }
  }
  function edit(id) {
    editId = id;
    const src = customs.find((x) => x.id === id), c = cleanCustom(src || {}), E = $('trEdit');
    E.innerHTML = `<div class="settings"><p class="label full">${src ? 'Edit drill' : 'New drill'}</p>
      <label>Name <input type="text" id="ceName" maxlength="22"></label>
      <label>Weapon <select id="ceBeam"><option value="0">Click (rail)</option><option value="1">Beam</option></select></label>
      <label>Motion <select id="ceMot">${CUSTOM_MOTIONS.map((m) => `<option>${m}</option>`).join('')}</select></label>
      ${CUSTOM_FIELDS.map(([k, l, a, b, s]) => `<label>${l} <input type="range" data-k="${k}" min="${a}" max="${b}" step="${s}"><output></output></label>`).join('')}</div>
      <div class="row"><button id="ceSave" class="go">SAVE</button><button id="ceCode">COPY CODE</button><button id="ceCancel">CANCEL</button>${src ? '<button id="ceDel" class="danger">DELETE</button>' : ''}</div>`;
    $('ceName').value = c.name; $('ceBeam').value = c.beam ? '1' : '0'; $('ceMot').value = c.motion;
    for (const x of ['keydown', 'keyup']) $('ceName').addEventListener(x, (e) => e.stopPropagation());
    E.querySelectorAll('[data-k]').forEach((r) => { r.value = c[r.dataset.k]; const o = r.parentElement.querySelector('output'), sh = () => { o.textContent = r.value; }; sh(); r.addEventListener('input', sh); });
    const read = () => { const o = { name: $('ceName').value, beam: $('ceBeam').value === '1', motion: $('ceMot').value }; E.querySelectorAll('[data-k]').forEach((r) => { o[r.dataset.k] = +r.value; }); return cleanCustom(o); };
    const close = () => { E.classList.add('hidden'); for (const x of ['trTop', 'trLists', 'trCats', 'scenList']) $(x).classList.remove('hidden'); renderList(); };
    $('ceSave').addEventListener('click', () => {
      const n = read();
      if (src) {
        // scores of a changed drill are not comparable: start its history over
        const changed = JSON.stringify(cleanCustom(src)) !== JSON.stringify(Object.assign({}, n, { name: cleanCustom(src).name }));
        Object.assign(src, n); if (changed && STATS[src.id]) { delete STATS[src.id]; saveStats(); }
      } else customs.push(Object.assign(n, { id: 'c_' + Date.now().toString(36) }));
      saveCustoms(); filter = 'custom'; close();
    });
    $('ceCode').addEventListener('click', () => core.copyText(encode(read()), 'Drill code copied'));
    $('ceCancel').addEventListener('click', close);
    if (src) { let arm = false; $('ceDel').addEventListener('click', (e) => { if (!arm) { arm = true; e.target.textContent = 'TAP AGAIN'; return; } customs = customs.filter((x) => x !== src); delete STATS[src.id]; saveStats(); saveCustoms(); close(); }); }
    for (const x of ['trTop', 'trLists', 'trCats', 'scenList']) $(x).classList.add('hidden');
    E.classList.remove('hidden');
  }

  return { start, update, shot, beamTick, rayTargets, end, retry, finish, renderList, clearTargets, targets, matchResults, playList, rankPos, rating, importDrill, encode, finalScore,
    hideResults: () => showResultsPanel(false), showResults: () => showResultsPanel(true), hudState, hudText, hudReplay, hudName, hudMsg, scen, setCoachDrill: (d) => { coachDrill = d; }, setCourseDrill: (d) => { courseDrill = d; }, SCENARIOS, inQueue: () => !!queue, customs: () => customs };
}
