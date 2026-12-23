// Aimyard bot brain (v3).
//
// Layers, from slow to fast:
//   1. intent   - fight, hunt, or fetch health (with commitment + cooldown, so it
//                 never yo-yos away from a fight)
//   2. movement - grounded strafing with real rhythm (long strafes, short ADAD
//                 bursts, micro stops), range keeping, wall / ledge awareness and
//                 path following. Jumps are a decision, never the default.
//   3. aim      - delayed perception, limited turn speed, wobble, imperfect flicks
//   4. weapons  - beam up close; rail is budgeted, charged and telegraphed, and the
//                 bot has to close in after a long shot instead of camping
//
// The core owns physics, rendering and damage; everything reaches the brain through
// the `core` object handed to createBotAI().

import { buildGrid, WALK, HOPUP, DROP } from './botnav.js';

// skill 1..5; fractional skills (adaptive difficulty) are interpolated
const PROFILE = [
  { speed: 0.7, react: 0.32, turn: 6, noise: 0.05, lead: 0.6, dmg: 0.38, cone: 0.09, dodge: 0.2, dash: 0.08, holdA: 0.55, holdB: 1.5, adad: 0.05, tell: 0.75, railErr: 0.055, railEvery: 8 },
  { speed: 0.82, react: 0.26, turn: 8, noise: 0.043, lead: 0.75, dmg: 0.4, cone: 0.075, dodge: 0.4, dash: 0.16, holdA: 0.45, holdB: 1.25, adad: 0.12, tell: 0.65, railErr: 0.042, railEvery: 7 },
  { speed: 0.93, react: 0.2, turn: 11, noise: 0.035, lead: 0.88, dmg: 0.38, cone: 0.06, dodge: 0.6, dash: 0.28, holdA: 0.38, holdB: 1.05, adad: 0.22, tell: 0.55, railErr: 0.031, railEvery: 6 },
  { speed: 1.0, react: 0.155, turn: 14, noise: 0.025, lead: 0.96, dmg: 0.5, cone: 0.048, dodge: 0.8, dash: 0.42, holdA: 0.3, holdB: 0.9, adad: 0.34, tell: 0.46, railErr: 0.022, railEvery: 5.2 },
  { speed: 1.0, react: 0.115, turn: 18, noise: 0.0145, lead: 1.0, dmg: 0.8, cone: 0.04, dodge: 0.95, dash: 0.55, holdA: 0.24, holdB: 0.78, adad: 0.45, tell: 0.38, railErr: 0.015, railEvery: 4.5 },
];
const _prof = {};
function profile(lv) {
  const f = Math.max(0, Math.min(4, lv - 1)), i = Math.min(3, Math.floor(f)), t = f - i, a = PROFILE[i], b = PROFILE[i + 1];
  for (const k in a) _prof[k] = a[k] + (b[k] - a[k]) * t;
  return _prof;
}

export const STYLES = {
  balanced: { name: 'Balanced', want: 10, adad: 1, jump: 1, dash: 1, railAt: 17 },
  rusher: { name: 'Rusher', want: 6, adad: 0.7, jump: 1.1, dash: 1.5, railAt: 24 },
  dancer: { name: 'Dancer', want: 9.5, adad: 2, jump: 0.8, dash: 1.3, railAt: 19 },
  marksman: { name: 'Marksman', want: 16, adad: 0.8, jump: 0.6, dash: 0.7, railAt: 13 },
};
const MIX = ['balanced', 'balanced', 'rusher', 'dancer'];

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

export function createBotAI(core) {
  const { THREE, S, player, bot, C } = core;
  const { TICK, MAXHP, EYE, PR, PH, FRICTION, GRAVITY, MAXSPEED, BEAM_RANGE, BEAM_TICK, BEAM_DMG, RAIL_DMG, RAIL_CD } = C;

  // ------------------------------------------------------------------ perception
  // a history of player states: the bot reacts to where you were `react` seconds ago
  const PHIST = 96, phist = [];
  for (let i = 0; i < PHIST; i++) phist.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
  let phIdx = 0;
  function record() {
    phIdx = (phIdx + 1) % PHIST;
    const h = phist[phIdx], p = player.pos, v = player.vel;
    h.x = p.x; h.y = p.y; h.z = p.z; h.vx = v.x; h.vy = v.y; h.vz = v.z;
  }
  function resetHistory() { for (let i = 0; i < PHIST; i++) record(); }
  const perceived = (delay) => phist[(phIdx - Math.min(PHIST - 1, Math.round(delay / TICK)) + PHIST) % PHIST];
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  let sees = false, seeN = 0;
  function look() {
    if (seeN-- > 0) return sees;
    seeN = 3;
    _a.copy(bot.pos); _a.y += 1.5; _b.copy(player.pos); _b.y += EYE;
    sees = core.canSee(_a, _b);
    if (!sees) { _b.y = player.pos.y + 0.9; sees = core.canSee(_a, _b); }
    return sees;
  }
  // is the player's crosshair on (or almost on) the bot?
  function threat() {
    const cp = Math.cos(player.pitch), vx = -Math.sin(player.yaw) * cp, vy = Math.sin(player.pitch), vz = -Math.cos(player.yaw) * cp;
    const bx = bot.pos.x - player.pos.x, by = bot.pos.y + 1 - (player.pos.y + EYE), bz = bot.pos.z - player.pos.z, bl = Math.hypot(bx, by, bz) || 1;
    return (vx * bx + vy * by + vz * bz) / bl > Math.cos(Math.min(0.25, 0.9 / bl + 0.04));
  }

  // ------------------------------------------------------------------ settings -> behaviour
  let adapt = 0; // adaptive difficulty offset
  // drills always use skill 3, so scores and ranks mean the same for everybody
  const level = () => (core.getRun() ? 3 : S.botAdapt ? clamp(S.skill + adapt, 1, 5) : S.skill);
  function onFrag(byPlayer) { if (S.botAdapt) adapt = clamp(adapt + (byPlayer ? 0.25 : -0.3), -2, 2); }
  let style = STYLES.balanced;
  const jumpiness = () => clamp((S.botJump === undefined ? 15 : +S.botJump) / 100, 0, 1) * style.jump;
  function spawn() {
    style = STYLES[S.botStyle] || STYLES[MIX[Math.floor(Math.random() * MIX.length)]];
    Object.assign(bot, { seenT: 0, unseenT: 0, railCd: 1.2, railTokens: 1, tokenT: 0, charge: 0, mustClose: 0, beamOn: false, seekPk: null, healT: 0, healCd: 0, weapon: 'beam',
      strafe: Math.random() < 0.5 ? -1 : 1, strafeT: 0.4, burst: 0, jumpCd: 1.5, dodgeCd: 1.5, stuckT: 0, freeT: 0, goal: null, path: null, link: null, navT: 0, pi: 0, aimLock: 0, dirT: 0, driftT: 0, drift: 0 });
    seeN = 0;
  }

  // ------------------------------------------------------------------ strafing rhythm
  function strafeRhythm(dt, K, adadK) {
    bot.strafeT -= dt;
    if (bot.strafeT > 0) return;
    if (bot.burst > 0) { bot.burst--; bot.strafe = -(bot.strafe || 1); bot.strafeT = rnd(0.17, 0.3); return; }
    const r = Math.random();
    if (r < K.adad * adadK) { bot.burst = 1 + Math.floor(Math.random() * 4); bot.strafe = -(bot.strafe || 1); bot.strafeT = rnd(0.18, 0.3); return; }
    if (r < K.adad * adadK + 0.07) { bot.strafe = 0; bot.strafeT = rnd(0.1, 0.26); return; }
    bot.strafe = bot.strafe ? (Math.random() < 0.8 ? -bot.strafe : bot.strafe) : (Math.random() < 0.5 ? -1 : 1);
    bot.strafeT = rnd(K.holdA, K.holdB);
  }

  // ------------------------------------------------------------------ jumping (rare, on purpose)
  // Returns true when a jump makes sense right now.
  function wantJump(dt, K, inFight) {
    bot.jumpCd = Math.max(0, bot.jumpCd - dt);
    const J = jumpiness();
    if (!J || !bot.onGround || bot.jumpCd > 0) return false;
    let rate = inFight ? J * 0.45 : J * 0.12;
    // a loaded rail pointed at it: hopping is a real dodge
    if (inFight && player.weapon === 'rail' && player.railCd < 0.2 && threat()) rate += J * 1.4 * K.dodge;
    if (Math.random() >= rate * dt) return false;
    bot.jumpCd = J > 0.85 ? 0.15 : 0.6 + 4.2 * (1 - J);
    return true;
  }
  // dodge dash: sideways, when you are clearly on target. `safe(dx, dz)` vetoes bad directions
  function wantDash(dt, K, rx, rz, safe) {
    bot.dodgeCd = Math.max(0, bot.dodgeCd - dt);
    if (!threat() || !(core.firing() || player.weapon === 'rail')) return null;
    if (bot.strafeT > 0.3 && Math.random() < K.dodge * dt * 2.5) bot.strafeT = rnd(0.05, 0.22);
    if (S.botDash === false || bot.dodgeCd > 0 || Math.random() >= K.dash * style.dash * dt) return null;
    const s = bot.strafe || (Math.random() < 0.5 ? -1 : 1);
    bot.dodgeCd = rnd(4, 7.5);
    if (safe && !safe(rx * s, rz * s)) return null;
    return { x: rx * s * 0.98, y: 0.02, z: rz * s * 0.98, p: 15 };
  }

  // ------------------------------------------------------------------ health runs
  function nearestHealth() {
    if (!S.pickups) return null;
    let best = null, bd = 40;
    for (const pk of core.pickups()) {
      if (!pk.m.visible || pk.t > 0) continue;
      const d = Math.hypot(pk.x - bot.pos.x, pk.z - bot.pos.z) + Math.abs(pk.y - bot.pos.y) * 2;
      if (d < bd) { bd = d; best = pk; }
    }
    return best;
  }
  // smart: only when it is losing, has room to leave and the pickup is close; it commits
  // briefly, keeps shooting on the way, then has to fight for a while.
  function healthIntent(dt, dist) {
    bot.healCd = Math.max(0, bot.healCd - dt);
    const mode = S.botRetreat || 'smart';
    if (bot.seekPk) {
      bot.healT -= dt;
      const pk = bot.seekPk, cornered = sees && dist < 6 && mode !== 'flee';
      if (!pk.m.visible || pk.t > 0 || bot.hp >= 90 || bot.healT <= 0 || cornered) { bot.seekPk = null; bot.path = null; bot.navT = 0; bot.healCd = mode === 'flee' ? 1 : 11; }
      return bot.seekPk;
    }
    if (mode === 'fight' || bot.healCd > 0 || bot.hp >= (mode === 'flee' ? 45 : 60) || core.getRun()) return null;
    if (mode === 'smart') {
      if (sees && dist < 11) return null;                      // too close to turn away: fight
      if (sees && player.hp <= bot.hp + 25) return null;       // even fight: stay in it
    }
    const pk = nearestHealth();
    if (!pk) { bot.healCd = 2; return null; }
    if (mode === 'smart' && sees && Math.hypot(pk.x - bot.pos.x, pk.z - bot.pos.z) > 16) { bot.healCd = 2; return null; }
    bot.seekPk = pk; bot.healT = mode === 'flee' ? 12 : 5; bot.path = null; bot.navT = 0;
    return pk;
  }

  // ------------------------------------------------------------------ grid movement (arenas, training room)
  let grid = null;
  function mapChanged() { grid = null; }
  function getGrid() {
    if (!grid) grid = buildGrid(core.boxes(), core.spawns(), core.pads(), C);
    return grid;
  }
  const mv = { wx: 0, wz: 0, mag: 0, jump: false, dash: null };
  // direction to follow toward (x,y,z). Returns false when there is no way.
  const _goal = new THREE.Vector3();
  function follow(dt, x, y, z, replan) {
    const G = getGrid();
    bot.navT -= dt;
    if (!bot.path || (bot.navT <= 0 && bot.onGround)) {
      _goal.set(x, y, z);
      const p = G.path(G.nearest(bot.pos), G.nearest(_goal));
      bot.navT = replan * rnd(0.85, 1.2); bot.dirT = 0;
      if (!p) { bot.path = null; return false; }
      bot.path = p; bot.pi = 0; bot.tgtN = p[0];
    }
    const p = bot.path;
    bot.dirT -= dt;
    if (bot.dirT <= 0 && bot.onGround) {
      bot.dirT = 0.1;
      // string pulling: head for the furthest path node reachable in a straight walk
      while (bot.pi < p.length - 1 && Math.hypot(G.X[p[bot.pi]] - bot.pos.x, G.Z[p[bot.pi]] - bot.pos.z) < 0.7) bot.pi++;
      let best = bot.pi;
      for (let k = Math.min(p.length - 1, bot.pi + 9); k > bot.pi; k -= 2) {
        let walk = true;
        for (let i = bot.pi; i < k; i++) if (G.linkType(p[i], p[i + 1]) !== WALK) { walk = false; break; }
        if (walk && G.canWalk(bot.pos, p[k])) { best = k; break; }
      }
      if (best === bot.pi && bot.pi < p.length - 1) {
        // next to a ledge link: aim past it, hop when it goes up
        const a = p[bot.pi], b = p[bot.pi + 1], t = G.linkType(a, b);
        if (Math.hypot(G.X[a] - bot.pos.x, G.Z[a] - bot.pos.z) < 1.0 || t === DROP) { best = bot.pi + 1; if (t === HOPUP) mv.jump = true; }
      }
      bot.pi = best; bot.tgtN = p[best];
    }
    let dx = G.X[bot.tgtN] - bot.pos.x, dz = G.Z[bot.tgtN] - bot.pos.z, d = Math.hypot(dx, dz);
    if (bot.pi >= p.length - 1 && d < 1.2) { dx = x - bot.pos.x; dz = z - bot.pos.z; d = Math.hypot(dx, dz); if (d < 0.3) { mv.mag = 0; return true; } }
    if (d < 0.01) { dx = x - bot.pos.x; dz = z - bot.pos.z; d = Math.hypot(dx, dz); if (d < 0.01) { mv.mag = 0; return true; } } // exactly on the waypoint (some spawns are): head for the goal
    mv.wx = dx / d; mv.wz = dz / d; mv.mag = 1;
    // facing a waist-high ledge while already moving into it
    if (bot.onGround && Math.hypot(bot.vel.x, bot.vel.z) < 2 && bot.pi < p.length && G.Y[bot.tgtN] > bot.pos.y + 0.6 && d < 2) mv.jump = true;
    return true;
  }
  const clear = (x, z, len) => !bot.onGround || getGrid().canWalkTo(bot.pos, bot.pos.x + x * len, bot.pos.z + z * len);
  // face-to-face movement: strafe around the player at the wanted range
  function fight(dt, K, dist, tx, tz, want, adadK) {
    strafeRhythm(dt, K, adadK);
    bot.driftT -= dt;
    if (bot.driftT <= 0) { bot.driftT = rnd(0.6, 1.8); bot.drift = rnd(-0.45, 0.45); }
    const e = dist - want;
    const fwd = Math.abs(e) < 2 ? bot.drift : clamp(e / 4, -0.75, 1);
    const rx = -tz, rz = tx; // right-hand side while facing the player
    const set = (f, s) => { const x = tx * f + rx * s, z = tz * f + rz * s, l = Math.hypot(x, z); if (l < 0.05) { mv.mag = 0; return true; } mv.wx = x / l; mv.wz = z / l; mv.mag = Math.min(1, l); return false; };
    if (set(fwd, bot.strafe)) return true;
    bot.probeT = (bot.probeT || 0) - dt;
    if (bot.probeT <= 0) {
      bot.probeT = 0.05; bot.veto = 0;
      if (!clear(mv.wx, mv.wz, 1.5)) {
        // wall or ledge: turn the strafe around before touching it
        if (bot.strafe && (set(fwd, -bot.strafe), clear(mv.wx, mv.wz, 1.5))) { bot.strafe = -bot.strafe; bot.burst = 0; bot.strafeT = rnd(K.holdA, K.holdB); }
        else if (set(0, bot.strafe || 1), clear(mv.wx, mv.wz, 1.5)) bot.veto = 1;
        else if (set(1, 0), clear(mv.wx, mv.wz, 1.5)) bot.veto = 2;
        else if (set(-1, 0), clear(mv.wx, mv.wz, 1.5)) bot.veto = 3;
        else { bot.veto = 4; mv.mag = 0; return false; }
        return true;
      }
    }
    if (bot.veto === 1) set(0, bot.strafe || 1); else if (bot.veto === 2) set(1, 0); else if (bot.veto === 3) set(-1, 0); else if (bot.veto === 4) { mv.mag = 0; return false; }
    return true;
  }
  function moveGrid(dt, K, dist) {
    mv.jump = false; mv.dash = null; mv.mag = 0;
    const dx = player.pos.x - bot.pos.x, dz = player.pos.z - bot.pos.z, l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l;
    const run = core.getRun(), drill = run && run.sc.bot ? run.sc.bot : null;
    let want = drill && drill.want ? drill.want : style.want;
    if (!drill && bot.weapon === 'rail' && !bot.mustClose) want = Math.max(want, 13);
    const pk = healthIntent(dt, dist);
    let inFight = false;
    if (pk) follow(dt, pk.x, pk.y, pk.z, 1);
    else if (sees && dist < want + 9 && Math.abs(player.pos.y - bot.pos.y) < 5) {
      inFight = true; bot.path = null;
      if (!fight(dt, K, dist, tx, tz, want, (drill && drill.adad !== undefined ? drill.adad : style.adad))) follow(dt, player.pos.x, player.pos.y, player.pos.z, 0.7);
    } else {
      // hunt: run to where it last knew you were, weaving a little when you can see it
      if (sees || !bot.goal || (bot.goalT -= dt) <= 0) { bot.goal = bot.goal || new THREE.Vector3(); const h = perceived(K.react); bot.goal.set(h.x + h.vx * 0.4, h.y, h.z + h.vz * 0.4); bot.goalT = 1.1; }
      const ok = follow(dt, bot.goal.x, bot.goal.y, bot.goal.z, 0.8);
      if (!ok) { mv.wx = tx; mv.wz = tz; mv.mag = clear(tx, tz, 1.2) ? 1 : 0; }
      if (sees && mv.mag) {
        strafeRhythm(dt, K, 0.4);
        const w = 0.55 * bot.strafe, x = mv.wx - mv.wz * w, z = mv.wz + mv.wx * w, q = Math.hypot(x, z);
        if (q > 0.01 && clear(x / q, z / q, 1.6)) { mv.wx = x / q; mv.wz = z / q; }
      }
    }
    // really wedged (should not happen on the grid): step away for a moment
    const sp = Math.hypot(bot.vel.x, bot.vel.z);
    bot.stuckT = mv.mag > 0.5 && sp < 1.2 && bot.onGround ? bot.stuckT + dt : Math.max(0, bot.stuckT - dt * 3);
    if (bot.stuckT > 0.7) { bot.stuckT = 0; bot.freeT = 0.45; bot.freeA = Math.random() * Math.PI * 2; bot.path = null; bot.navT = 0; mv.jump = true; }
    if (bot.freeT > 0) { bot.freeT -= dt; mv.wx = Math.cos(bot.freeA); mv.wz = Math.sin(bot.freeA); mv.mag = 1; }
    if (drill) {
      if (drill.hop && bot.onGround) mv.jump = true;
      else if (drill.jumps && bot.onGround && (bot.jumpCd -= dt) <= 0) { bot.jumpCd = rnd(drill.jumps[0], drill.jumps[1]); mv.jump = true; }
      if (drill.dash && (bot.dodgeCd -= dt) <= 0) {
        bot.dodgeCd = rnd(drill.dash[0], drill.dash[1]);
        const s = bot.strafe || 1; if (clear(-tz * s, tx * s, 5)) mv.dash = { x: -tz * s, y: 0.05, z: tx * s, p: 17 };
      }
      if (!drill.duel) return;
    }
    if (inFight) {
      if (wantJump(dt, K, true)) mv.jump = true;
      if (sees && !mv.jump) mv.dash = wantDash(dt, K, -tz, tx, (x, z) => clear(x, z, 5));
    } else if (!pk && sees && dist > 24 && S.botDash !== false) {
      // close the gap with a dash now and then
      bot.dodgeCd = Math.max(0, bot.dodgeCd - dt);
      if (bot.dodgeCd <= 0 && Math.random() < 0.5 * style.dash * dt && clear(mv.wx, mv.wz, 7)) { bot.dodgeCd = rnd(4, 7); mv.dash = { x: mv.wx, y: 0.02, z: mv.wz, p: 17 }; }
    }
  }

  // ------------------------------------------------------------------ rooftop movement (hand-made graphs)
  // Paths over gaps need exact takeoffs: this keeps the proven link execution and swaps
  // the fighting part for the calmer, grounded style above.
  const { floorAt } = core;
  function safeAhead(dx, dz, lookD) {
    const e = bot;
    if (floorAt(e.pos.x, e.pos.y + 0.6, e.pos.z) <= e.pos.y - 2.2) return false;
    for (const f of [0.5, 1]) {
      const px = e.pos.x + dx * lookD * f + e.vel.x * 0.12, pz = e.pos.z + dz * lookD * f + e.vel.z * 0.12;
      if (floorAt(px, e.pos.y + 0.6, pz) <= e.pos.y - 2.2) return false;
    }
    return true;
  }
  function safeHop() {
    const e = bot;
    if (floorAt(e.pos.x, e.pos.y + 0.3, e.pos.z) < e.pos.y - 0.6) return false;
    const vx = e.vel.x, vz = e.vel.z, hs = Math.hypot(vx, vz);
    if (hs < 0.5) return true;
    const L = hs * 0.68 + 0.6;
    for (const f of [0.25, 0.5, 0.75, 0.9, 1.0, 1.15]) if (floorAt(e.pos.x + vx / hs * L * f, e.pos.y + 0.3, e.pos.z + vz / hs * L * f) < e.pos.y - 0.6) return false;
    return true;
  }
  const stopDist = () => Math.hypot(bot.vel.x, bot.vel.z) / FRICTION + 0.6;
  const R = { fwd: 0, side: 0, yaw: 0, jump: false, dash: false };
  function moveRoof(dt, K, dist, faceYaw) {
    const nav = core.nav(), { navNearest, navPath, navLinkType } = core;
    let fwd = 0, side = 0, yaw = faceYaw, jump = false, dash = false;
    const pk = healthIntent(dt, dist);
    if (bot.onGround) {
      if (bot.link && bot.airT > 0.08) {
        const t = nav.nodes[bot.link.to];
        if (Math.hypot(bot.pos.x - t[0], bot.pos.z - t[2]) < 2.2 && Math.abs(bot.pos.y - t[1]) < 1.2) bot.pi++; else bot.navT = 0;
        bot.link = null;
      }
      bot.airT = 0;
      bot.navT -= dt;
      if (bot.navT <= 0 || !bot.path) {
        const a = navNearest(bot.pos), b = pk ? navNearest(_goal.set(pk.x, pk.y, pk.z)) : navNearest(player.pos);
        bot.path = navPath(a, b); bot.pi = 0; bot.navT = 0.6; bot.progT = 0;
        if (bot.path && bot.path.length > 1) {
          const n0 = nav.nodes[bot.path[0]], n1 = nav.nodes[bot.path[1]];
          if (navLinkType(bot.path[0], bot.path[1]) === 'walk' && (Math.hypot(bot.pos.x - n0[0], bot.pos.z - n0[2]) < 1.0 ||
            Math.hypot(bot.pos.x - n1[0], bot.pos.z - n1[2]) < Math.hypot(n0[0] - n1[0], n0[2] - n1[2]))) bot.pi = 1;
        }
      }
    } else bot.airT = (bot.airT || 0) + dt;
    const sameLevel = Math.abs(player.pos.y - bot.pos.y) < 2.5;
    const want = bot.weapon === 'rail' && !bot.mustClose ? Math.max(style.want, 13) : style.want;
    strafeRhythm(dt, K, style.adad);
    let engage = sees && dist < want + 9 && sameLevel && !bot.link && bot.onGround && (bot.engageBlockT || 0) <= 0 && !pk;
    bot.engageBlockT = Math.max(0, (bot.engageBlockT || 0) - dt);
    if (engage) {
      bot.driftT -= dt; if (bot.driftT <= 0) { bot.driftT = rnd(0.6, 1.8); bot.drift = rnd(-0.45, 0.45); }
      const er = dist - want, vl = Math.hypot(bot.vel.x, bot.vel.z);
      fwd = Math.abs(er) < 2 ? bot.drift : clamp(er / 4, -0.75, 1); side = bot.strafe;
      const sy = Math.sin(faceYaw), cy = Math.cos(faceYaw);
      let wx = -sy * fwd + cy * side, wz = -cy * fwd - sy * side, wl = Math.hypot(wx, wz);
      if (wl > 0 && !safeAhead(wx / wl, wz / wl, stopDist())) {
        side = -side; bot.strafe = side; bot.strafeT = 0.4; bot.burst = 0;
        wx = -sy * fwd + cy * side; wz = -cy * fwd - sy * side; wl = Math.hypot(wx, wz);
        if (wl > 0 && !safeAhead(wx / wl, wz / wl, stopDist())) {
          if (fwd > 0.6) { engage = false; bot.engageBlockT = 1.5; }
          fwd = 0; side = 0;
        }
      }
      if (engage && vl > 1 && !safeAhead(bot.vel.x / vl, bot.vel.z / vl, stopDist())) { yaw = Math.atan2(bot.vel.x, bot.vel.z); fwd = 1; side = 0; }
      else if (engage) {
        if (wantJump(dt, K, true) && safeHop()) jump = true;
        const dd = wantDash(dt, K, cy, -sy, (x, z) => safeAhead(x, z, 11));
        if (dd) { dash = dd; jump = false; }
      }
    }
    if (bot.link) {
      const t = nav.nodes[bot.link.to], dx = t[0] - bot.pos.x, dz = t[2] - bot.pos.z, rem = Math.hypot(dx, dz);
      yaw = Math.atan2(-dx, -dz); fwd = rem > 0.6 ? 1 : 0; side = 0;
      const hs = Math.hypot(bot.vel.x, bot.vel.z), h = bot.pos.y - t[1], vy = bot.vel.y;
      const tl = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * GRAVITY * Math.max(h, -1)))) / GRAVITY;
      if (bot.dashReady && !bot.link.dashed) {
        if (bot.link.type === 'dash' && vy < 0.8) dash = true;
        else if (bot.link.type === 'pad') { if (bot.link.launched && vy < 0 && rem > hs * tl + 2) dash = true; }
        else if (rem > hs * tl + 0.8 && vy < 3) dash = true;
        if (dash) bot.link.dashed = true;
      }
    } else if (engage) { /* handled above */
    } else if (!bot.onGround) fwd = 0;
    else if (bot.path && bot.pi < bot.path.length) {
      const n = nav.nodes[bot.path[bot.pi]], dx = n[0] - bot.pos.x, dz = n[2] - bot.pos.z, hd = Math.hypot(dx, dz);
      yaw = Math.atan2(-dx, -dz); fwd = 1; side = 0;
      const last = bot.pi === bot.path.length - 1, nextType = last ? null : navLinkType(bot.path[bot.pi], bot.path[bot.pi + 1]), vl = Math.hypot(bot.vel.x, bot.vel.z);
      if ((last || nextType === 'walk') && vl > 2 && hd < stopDist() && !safeAhead(bot.vel.x / vl, bot.vel.z / vl, stopDist())) { yaw = Math.atan2(bot.vel.x, bot.vel.z); fwd = 1; }
      if (hd < 0.8 && Math.abs(bot.pos.y - n[1]) < 1.6) {
        bot.pi++; bot.progT = 0;
        if (bot.pi < bot.path.length) {
          const type = navLinkType(bot.path[bot.pi - 1], bot.path[bot.pi]);
          if (type === 'jump' || type === 'dash') {
            bot.link = { to: bot.path[bot.pi], type, dashed: false };
            const t = nav.nodes[bot.link.to]; yaw = Math.atan2(-(t[0] - bot.pos.x), -(t[2] - bot.pos.z)); jump = true;
          } else if (type === 'pad') bot.link = { to: bot.path[bot.pi], type, dashed: false };
        }
      } else {
        bot.progT = (bot.progT || 0) + dt;
        if (bot.progT > 2.5) { bot.navT = 0; bot.progT = 0; if (safeHop()) jump = true; }
        const prevType = bot.pi > 0 ? navLinkType(bot.path[bot.pi - 1], bot.path[bot.pi]) : 'walk';
        const runUp = nextType === 'jump' || nextType === 'dash' || nextType === 'drop' || nextType === 'pad';
        if (!runUp && prevType === 'walk' && hd > 0.01 && !safeAhead(dx / hd, dz / hd, Math.min(hd, stopDist()))) fwd = Math.min(fwd, 0.35);
      }
    } else if (pk) {
      const dx = pk.x - bot.pos.x, dz = pk.z - bot.pos.z, hd = Math.hypot(dx, dz);
      side = 0; if (hd > 0.3 && safeAhead(dx / hd, dz / hd, Math.min(hd, 2))) { yaw = Math.atan2(-dx, -dz); fwd = 1; }
    } else if (sees) {
      yaw = faceYaw; fwd = 0; side = bot.strafe;
      if (side && !safeAhead(Math.cos(yaw) * side, -Math.sin(yaw) * side, 1.6)) side = 0;
    }
    R.fwd = fwd; R.side = side; R.yaw = yaw; R.jump = jump; R.dash = dash;
  }

  // ------------------------------------------------------------------ aim
  function aim(dt, K) {
    if (bot.aimYaw === undefined) { bot.aimYaw = bot.yaw; bot.aimPitch = 0; }
    if (!bot.lastSeen) { bot.lastSeen = player.pos.clone(); bot.wobT = Math.random() * 50; }
    const ex = bot.pos.x, ey = bot.pos.y + 1.5, ez = bot.pos.z;
    let tx, ty, tz;
    if (sees) {
      bot.seenT += dt; bot.unseenT = 0;
      const h = perceived(K.react), lead = K.react * K.lead;
      tx = h.x + h.vx * lead; ty = h.y + 1.05 + clamp(h.vy * lead * 0.5, -2, 2); tz = h.z + h.vz * lead;
      bot.lastSeen.set(h.x, h.y, h.z);
    } else {
      bot.unseenT += dt; if (bot.unseenT > 0.15) bot.seenT = 0; // a pillar for a moment does not reset its focus
      const vl = Math.hypot(bot.vel.x, bot.vel.z);
      if (bot.unseenT > 0.8 && vl > 3) { tx = ex + bot.vel.x; ty = ey; tz = ez + bot.vel.z; }
      else { tx = bot.lastSeen.x; ty = bot.lastSeen.y + 1.05; tz = bot.lastSeen.z; } // hold the corner you left behind
    }
    const dx = tx - ex, dz = tz - ez, wantYaw = Math.atan2(-dx, -dz), wantPitch = Math.atan2(ty - ey, Math.hypot(dx, dz) || 1);
    const ps = Math.hypot(player.vel.x, player.vel.z), bs = Math.hypot(bot.vel.x, bot.vel.z);
    const wob = K.noise * (1 + 0.3 * Math.min(1, bs / MAXSPEED) + 0.5 * Math.min(1, ps / 12) + (bot.onGround ? 0 : 0.35));
    bot.wobT += dt;
    const nY = (Math.sin(bot.wobT * 2.3) * 0.6 + Math.sin(bot.wobT * 5.7 + 1.3) * 0.4) * wob;
    const nP = (Math.sin(bot.wobT * 1.9 + 2.1) * 0.6 + Math.sin(bot.wobT * 4.3 + 0.7) * 0.4) * wob * 0.6;
    if (bot.aimLock > 0) bot.aimLock -= dt; // the last moment of a charged rail shot: committed
    else {
      const dyaw = wrapA(wantYaw + nY - bot.aimYaw), dp = wantPitch + nP - bot.aimPitch, capY = K.turn * dt, capP = capY * 0.7, g = Math.min(1, 20 * dt);
      bot.aimYaw = wrapA(bot.aimYaw + clamp(dyaw * g, -capY, capY)); bot.aimPitch += clamp(dp * g, -capP, capP);
    }
    bot.aimErr = Math.abs(wrapA(wantYaw - bot.aimYaw)) + Math.abs(wantPitch - bot.aimPitch);
    bot.yaw = bot.aimYaw;
  }

  // ------------------------------------------------------------------ weapons
  // S.botRail: 0 never, 1 fair (default), 2 free fire
  function pickWeapon(dist, duel) {
    const forced = duel === 'rail' || duel === 'beam' ? duel : null, mode = +S.botRail;
    if (forced) { bot.weapon = forced; return; }
    if (mode === 0) { bot.weapon = 'beam'; return; }
    const at = mode === 2 ? 14 : style.railAt;
    if (bot.weapon === 'beam') { if (dist > at + 1.5 && (mode === 2 || (bot.railTokens >= 1 && !bot.mustClose))) bot.weapon = 'rail'; }
    else if (dist < at - 2.5 || (mode === 1 && (bot.mustClose || bot.railTokens < 1) && bot.charge <= 0)) bot.weapon = 'beam';
  }
  function combat(dt, K, dist) {
    bot.railCd = Math.max(0, bot.railCd - dt);
    bot.beamOn = false;
    const run = core.getRun(), duel = run && run.sc.bot && run.sc.bot.duel;
    if ((run && !duel) || (!S.botFire && !duel) || player.hp <= 0 || core.playerDead()) { bot.charge = 0; return; }
    const mode = duel === 'rail' ? 2 : +S.botRail;
    // rail budget: one shot every few seconds, two saved up at most
    if (bot.railTokens < 2) { bot.tokenT += dt; if (bot.tokenT >= K.railEvery) { bot.tokenT = 0; bot.railTokens++; } }
    if (bot.mustClose > 0 && (dist < 17 || (bot.mustClose -= dt) <= 0)) bot.mustClose = 0;
    pickWeapon(dist, duel);
    if (!sees || bot.seenT < K.react * 0.6) { if (bot.charge > 0) { bot.charge = 0; bot.railCd = Math.max(bot.railCd, 0.5); } bot.beamCd = 0; return; }
    if (bot.weapon === 'beam') {
      bot.charge = 0;
      if (dist < BEAM_RANGE && bot.aimErr < K.cone * 2.4) {
        bot.beamOn = true; bot.beamCd = (bot.beamCd || 0) - dt;
        while (bot.beamCd <= 0) { bot.beamCd += BEAM_TICK; core.fireRay(BEAM_RANGE, BEAM_DMG * K.dmg, false); }
      } else bot.beamCd = 0;
      return;
    }
    if (bot.charge > 0) {
      // charging: you can see the sight line and hear it. It stops tracking just before the shot.
      const was = bot.charge; bot.charge -= dt;
      if (was > 0.11 && bot.charge <= 0.11) bot.aimLock = 0.12;
      if (bot.charge <= 0) {
        bot.charge = 0; bot.railCd = RAIL_CD * (mode === 2 ? 1.15 : 1.5); bot.railTokens = Math.max(0, bot.railTokens - 1);
        const ps = Math.hypot(player.vel.x, player.vel.z), sg = K.railErr * (0.65 + 0.35 * Math.min(1.5, ps / MAXSPEED));
        bot.aimYaw += gauss() * sg; bot.aimPitch += gauss() * sg * 0.6;
        core.fireRay(300, RAIL_DMG * K.dmg, true);
        if (mode === 1 && dist > 20) bot.mustClose = 6; // no camping: it now has to come to you
      }
    } else if (bot.railCd <= 0 && bot.aimErr < K.cone && bot.seenT > K.react + 0.25 && (mode === 2 || bot.railTokens >= 1)) {
      bot.charge = bot.chargeMax = mode === 2 ? K.tell * 0.7 : K.tell;
      if (S.botRailTell !== false) core.sfx.charge(bot.pos, bot.charge);
    }
  }

  // ------------------------------------------------------------------ tick
  function think(dt) {
    const lv = level(), K = profile(lv);
    bot.level = lv;
    if (!Number.isFinite(bot.vel.x + bot.vel.z + bot.aimYaw + bot.aimPitch)) { bot.vel.set(0, 0, 0); bot.aimYaw = bot.aimPitch = bot.yaw = 0; bot.path = null; } // never a frozen opponent
    look();
    const dx = player.pos.x - bot.pos.x, dz = player.pos.z - bot.pos.z, dist = Math.hypot(dx, dz);
    const run = core.getRun(), drill = run && run.sc.bot;
    if (drill && drill.sky) { sky(dt, drill); return; }
    if (core.nav() && !run) {
      moveRoof(dt, K, dist, Math.atan2(-dx, -dz));
      aim(dt, K);
      core.physicsStep(bot, R.fwd * K.speed, R.side * K.speed, R.yaw, R.jump, dt, R.dash);
    } else {
      moveGrid(dt, K, dist);
      aim(dt, K);
      const sp = drill && drill.speed ? drill.speed : K.speed;
      core.physicsStep(bot, mv.mag * sp, 0, Math.atan2(-mv.wx, -mv.wz), mv.jump && !mv.dash, dt, mv.dash || false);
    }
    combat(dt, K, dist);
  }
  // Skeet drill: the bot is thrown into the air again every time it lands
  function sky(dt, drill) {
    if (bot.onGround && !(bot.skyT > 0)) {
      const tx = rnd(-8, 8), tz = rnd(-13, -4), vy = rnd(drill.sky[0], drill.sky[1]), t = 2 * vy / GRAVITY;
      bot.vel.set((tx - bot.pos.x) / t, vy, (tz - bot.pos.z) / t); bot.onGround = false; bot.pos.y += 0.05; bot.skyT = 0.12;
      if (bot.model) bot.model.dash = 0.3;
    }
    bot.skyT = Math.max(0, (bot.skyT || 0) - dt);
    aim(dt, _prof);
    const vx = bot.vel.x, vz = bot.vel.z;
    core.physicsStep(bot, 0, 0, bot.yaw, false, dt, false);
    if (!bot.onGround) { if (bot.vel.x) bot.vel.x = vx; if (bot.vel.z) bot.vel.z = vz; }
  }
  return { think, spawn, record, resetHistory, mapChanged, onFrag, getGrid, wrapA,
    styleName: () => style.name, level, resetAdapt: () => { adapt = 0; } };
}
