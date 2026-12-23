// Aimyard online play: free-for-all matches between phones and PCs.
//
// Joining: the game connects to a match host over WebSocket. Hosts are the PC
// server (Aimyard Server, which also serves this game to PC browsers) or a phone
// (the Android app runs the host inside the game page; see room.js).
// Model: every client moves itself and reports its own hits (what you see is what
// you hit); the host owns HP, frags, deaths, respawns, pickups and the clock.
//
// Everything here is only active while ctx.getNet() is set; the core game runs
// exactly as in single player otherwise.

import * as THREE from './three.module.js';
import { Room, PROTO, NET_PORT, DEFAULT_RULES, MAX_PLAYERS, encodeCode, decodeCode } from './room.js';

let ctx, S, N, P;
const NATIVE = window.AimyardNative || null;
const canHost = () => !!(NATIVE && typeof NATIVE.netHost === 'function');
const canScan = () => !!(NATIVE && typeof NATIVE.lanList === 'function');

const remotes = new Map();        // id -> remote player
let conn = null;                  // { send(obj), close() }
let joined = false;               // welcome received, in the match
let myId = 0, rules = Object.assign({}, DEFAULT_RULES), matchName = '', mapName = '';
let tl = -1, tlAt = 0, ended = null, lastRecv = 0, sendAcc = 0, spT = 0, serverAlive = false;
let dashCount = 0, lastBeamShot = -1e9, lastHit = null, hostAddr = '';
let room = null, hostTimer = null, hostLast = 0, hostInfoT = 0, hostIp = '';
const hostConns = new Map();
const beamBatch = new Map();      // target id -> beam ticks this send window
const pkOff = new Set(), pkWait = new Map();
let pickupList = [];
let dmgFrom = null, boardHeld = false, uiStatus = '', served = null;

const nowMs = () => performance.now();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ the adapter the core calls
const adapter = {
  get rules() { return rules; },
  get dmgFrom() { return dmgFrom; },
  pickSpawn(spawns) {
    // the spawn furthest from everyone, with some randomness
    let best = spawns[0], bd = -1;
    for (const sp of spawns) {
      let near = 1e9;
      for (const e of remotes.values()) if (e.alive && e.has) near = Math.min(near, Math.hypot(sp[0] - e.pos.x, sp[2] - e.pos.z));
      const d = (near === 1e9 ? 0 : near) + Math.random() * 10;
      if (d > bd) { bd = d; best = sp; }
    }
    return best;
  },
  foes: () => [...remotes.values()].filter((e) => e.alive && e.has), all: () => remotes.values(),
  spawned() { spT = nowMs(); send({ t: 'sp' }); },
  hit(o, d, tmax) {
    let best = tmax; lastHit = null;
    for (const e of remotes.values()) {
      if (!e.alive || !e.has) continue;
      const t = N.rayCylinder(o, d, e.rpos.x, e.rpos.z, 0.5, e.rpos.y, e.rpos.y + N.PH, best);
      if (t < best) { best = t; lastHit = e; }
    }
    return lastHit ? best : Infinity;
  },
  hitBaseY() { return lastHit ? lastHit.rpos.y : -1e9; },
  damage(dmg, at, big, info = {}) {
    const e = lastHit; if (!e) return;
    N.netHitFx(dmg, at, big);
    const dist = P.pos.distanceTo(e.pos);
    ctx.emit('hit', { weapon: P.weapon, dmg, headshot: !!info.headshot, point: at, distance: dist, scenario: false, online: true });
    if (e.model) {
      const hx = P.pos.x - e.pos.x, hz = P.pos.z - e.pos.z, hl = Math.hypot(hx, hz) || 1;
      e.model.flinch = Math.min(1, 0.45 + dmg / 60); e.model.flinchSide = -(hx * Math.cos(e.yaw) - hz * Math.sin(e.yaw)) / hl; e.model.flinchHead = !!info.headshot;
    }
    if (big) send({ t: 'h', to: e.id, w: 'r', hs: info.headshot ? 1 : 0 });
    else beamBatch.set(e.id, (beamBatch.get(e.id) || 0) + 1);
  },
  railShot(from, end) { send({ t: 'r', a: [from.x, from.y, from.z], b: [end.x, end.y, end.z] }); },
  fell() { send({ t: 'fell' }); },
  pickups(dt, list, dead) {
    pickupList = list;
    const t = nowMs();
    for (let i = 0; i < list.length; i++) {
      const pk = list[i];
      const on = rules.pickups !== false && !pkOff.has(i);
      pk.m.visible = on;
      if (!on) continue;
      pk.m.rotation.y += dt * 2; pk.m.position.y = pk.y + 0.8 + Math.sin(t / 1000 * 3 + pk.x) * 0.12;
      if (dead || !serverAlive || P.hp >= ctx.constants.MAXHP || (pkWait.get(i) || 0) > t) continue;
      if (Math.hypot(P.pos.x - pk.x, P.pos.z - pk.z) < 0.9 && Math.abs(P.pos.y - pk.y) < 1.4) {
        pkWait.set(i, t + 800);
        send({ t: 'pk', i, k: pk.kind });
      }
    }
  },
  leave() { leave(); },
};

function send(o) { if (conn) conn.send(o); }

// ------------------------------------------------------------------ remote players
function addRemote(id, name, client) {
  if (id === myId || remotes.has(id)) return remotes.get(id);
  const m = N.makeBotModel();
  m.g.visible = false;
  ctx.scene.add(m.g);
  const beam = N.botBeam.clone(); beam.visible = false; beam.frustumCulled = false; ctx.scene.add(beam);
  const tag = document.createElement('div'); tag.className = 'netTag';
  hudTags.appendChild(tag);
  const e = {
    id, name, client: client || 'pc', kills: 0, deaths: 0, hp: ctx.constants.MAXHP, alive: false, has: false,
    pos: new THREE.Vector3(), rpos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, aimPitch: 0,
    onGround: true, weapon: 'beam', beamOn: false, model: m, hitbox: null, hbKey: '', look: '', buf: [], lastD: undefined,
    beam, tag, seeT: 0, seen: true,
  };
  setTag(e);
  remotes.set(id, e);
  return e;
}
function setTag(e) { e.tag.innerHTML = esc(e.name) + '<small>' + (e.client === 'mobile' ? 'MOBILE' : 'PC') + '</small>'; }
function dropRemote(id) {
  const e = remotes.get(id); if (!e) return;
  ctx.scene.remove(e.model.g); ctx.scene.remove(e.beam); e.tag.remove();
  e.model.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  remotes.delete(id);
}
function syncHitbox(e) {
  const key = S.hitbox === 'off' ? 'off' : 'cyl';
  if (key === e.hbKey) return;
  e.hbKey = key;
  if (e.hitbox) e.model.g.remove(e.hitbox);
  e.hitbox = key === 'off' ? null : N.makeHitbox('cyl');
  if (e.hitbox) e.model.g.add(e.hitbox);
}
// the graphics "enemy colour / glow" settings, applied to every opponent
const lookOrig = new WeakMap();
function syncLook(e) {
  const key = S.gfxEnemyOn + '|' + S.gfxEnemyCol + '|' + S.gfxEnemyGlow;
  if (key === e.look) return;
  e.look = key;
  const col = new THREE.Color(S.gfxEnemyCol || '#ff3b3b');
  e.model.g.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || !m || !m.isMeshLambertMaterial) return;
    if (!lookOrig.has(m)) lookOrig.set(m, { c: m.color.clone(), e: m.emissive.clone() });
    const orig = lookOrig.get(m);
    const light = orig.c.r * 0.3 + orig.c.g * 0.59 + orig.c.b * 0.11 > 0.25;
    if (S.gfxEnemyOn) m.color.copy(col).multiplyScalar(light ? 1 : 0.32); else m.color.copy(orig.c);
    if (S.gfxEnemyGlow) m.emissive.copy(S.gfxEnemyOn ? col : orig.c).multiplyScalar(light ? 0.55 : 0.18); else m.emissive.copy(orig.e);
  });
}
function spawnRemote(e) {
  e.alive = true; e.hp = ctx.constants.MAXHP; e.buf.length = 0; e.has = false;
  const m = e.model;
  m.dead = -1; m.spawn = 0; m.taunt = 0; m.swap = 0; m.footYaw = undefined; m.g.rotation.set(0, 0, 0); m.g.visible = false;
}
function killRemote(e, killer, hs) {
  if (!e.alive) return;
  e.alive = false; e.beamOn = false;
  const m = e.model;
  let side = 0;
  if (killer) {
    const hx = killer.x - e.pos.x, hz = killer.z - e.pos.z, hl = Math.hypot(hx, hz) || 1;
    side = (hx * Math.cos(e.yaw) - hz * Math.sin(e.yaw)) / hl;
  }
  m.dead = 0; m.deathHead = !!hs; m.deathSide = side >= 0 ? -1 : 1;
  m.deathType = hs ? 0 : Math.abs(side) > 0.55 ? 2 : (Math.random() < 0.5 ? 0 : 1);
  if (S.killFx !== false) N.emitSparks(e.rpos.clone().setY(e.rpos.y + 1), 40, 7);
}

// interpolation: draw everyone ~100 ms in the past, between two received states
const INTERP = 100;
const _a = new THREE.Vector3(), _bo = new THREE.Vector3(), _bd = new THREE.Vector3(), _mz = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function wrapA(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
function sampleRemote(e, t) {
  const b = e.buf;
  if (!b.length) return false;
  let i = b.length - 1;
  while (i > 0 && b[i].t > t) i--;
  const s0 = b[i], s1 = b[i + 1];
  let k = 0;
  if (s1) k = Math.max(0, Math.min(1, (t - s0.t) / Math.max(1, s1.t - s0.t)));
  const lerp = (x, y) => x + (y - x) * k;
  if (s1) {
    e.pos.set(lerp(s0.p[0], s1.p[0]), lerp(s0.p[1], s1.p[1]), lerp(s0.p[2], s1.p[2]));
    e.yaw = s0.y + wrapA(s1.y - s0.y) * k; e.aimPitch = lerp(s0.pi, s1.pi);
    e.vel.set(lerp(s0.v[0], s1.v[0]), lerp(s0.v[1], s1.v[1]), lerp(s0.v[2], s1.v[2]));
  } else {
    // past the newest state: carry on along its velocity for a moment
    const ex = Math.min(0.1, Math.max(0, (t - s0.t) / 1000));
    e.pos.set(s0.p[0] + s0.v[0] * ex, s0.p[1] + Math.min(0, s0.v[1]) * ex * 0.2, s0.p[2] + s0.v[2] * ex);
    e.yaw = s0.y; e.aimPitch = s0.pi; e.vel.set(s0.v[0], s0.v[1], s0.v[2]);
  }
  const f = (s1 && k > 0.5 ? s1 : s0).f;
  e.onGround = !!(f & 1); e.beamOn = !!(f & 2) && e.alive; e.weapon = f & 4 ? 'rail' : 'beam';
  const d = (s1 || s0).d;
  if (e.lastD !== undefined && d !== e.lastD && e.model) e.model.dash = 0.3;
  e.lastD = d;
  e.rpos.copy(e.pos);
  return true;
}
function updateRemoteBeam(e) {
  const on = e.beamOn && e.alive && e.has && ctx.isLive();
  e.beam.visible = on && S.enemyBeamVis !== false;
  if (!on) return;
  _bo.set(e.rpos.x, e.rpos.y + 1.5, e.rpos.z);
  const cp = Math.cos(e.aimPitch);
  _bd.set(-Math.sin(e.yaw) * cp, Math.sin(e.aimPitch), -Math.cos(e.yaw) * cp);
  const R = ctx.constants.BEAM_RANGE;
  const tw = N.rayWorld(_bo, _bd, R);
  const tp = N.rayCylinder(_bo, _bd, P.rpos.x, P.rpos.z, 0.42, P.rpos.y, P.rpos.y + N.PH, tw);
  const end = _bo.addScaledVector(_bd, Math.min(tw, tp));
  const m = e.model;
  if (m.muzzle) m.muzzle(_mz);
  else _mz.set(e.rpos.x, e.rpos.y + 1.4, e.rpos.z);
  const len = _mz.distanceTo(end);
  e.beam.position.copy(_mz).lerp(end, 0.5);
  e.beam.scale.set(0.8 + Math.random() * 0.4, len, 0.8 + Math.random() * 0.4);
  e.beam.quaternion.setFromUnitVectors(_up, _a.copy(end).sub(_mz).normalize());
  if (ctx.getState() === 'play' && tw < R && tp >= tw && Math.random() < 0.4 && S.wallFx !== false) N.emitSparks(end, 1, 2);
}

// ------------------------------------------------------------------ messages from the host
function onMsg(m) {
  lastRecv = nowMs();
  switch (m.t) {
    case 'w': {
      myId = m.id; rules = Object.assign({}, DEFAULT_RULES, m.rules); matchName = m.name; mapName = m.map;
      tl = m.tl; tlAt = nowMs(); ended = null;
      for (const id of [...remotes.keys()]) dropRemote(id);
      for (const q of m.players) {
        if (q.id === myId) continue;
        const e = addRemote(q.id, q.name, q.c); e.kills = q.k; e.deaths = q.d; e.alive = !!q.alive;
      }
      pkOff.clear(); for (const i of m.pk || []) pkOff.add(i);
      joined = true;
      ctx.setNet(adapter);
      N.enterMap(mapName);
      if (m.ended) showEnd({ board: [], next: mapName, in: 8 });
      setStatus('');
      renderUI();
      N.startGame();
      ctx.ui.toast('Joined <b>' + esc(matchName) + '</b>', 'gold');
      break;
    }
    case 'F': setStatus(m.reason || 'The host refused the connection.'); leave(true); break;
    case 'j': { addRemote(m.id, m.name, m.c); N.feed(m.name + ' joined'); renderUI(); break; }
    case 'l': { const e = remotes.get(m.id); if (e) { N.feed(e.name + ' left'); dropRemote(m.id); } renderUI(); break; }
    case 'n': { const e = remotes.get(m.id); if (e) { e.name = m.name; setTag(e); } break; }
    case 'S': {
      const t = nowMs();
      if (m.tl !== undefined) { tl = m.tl; tlAt = t; }
      for (const r of m.ps) {
        const id = r[0];
        if (id === myId) {
          serverAlive = !!r[12];
          if (serverAlive && !N.isDead() && !ended) P.hp = r[11];
          continue;
        }
        const e = remotes.get(id) || addRemote(id, 'player', 'pc');
        e.hp = r[11];
        const alive = !!r[12];
        if (alive && !e.alive) spawnRemote(e);
        else if (!alive && e.alive) { e.alive = false; e.model.g.visible = false; }
        if (r[2] < -900) continue; // no position yet
        e.buf.push({ t, p: [r[1], r[2], r[3]], v: [r[4], r[5], r[6]], y: r[7], pi: r[8], f: r[9], d: r[10] });
        if (e.buf.length > 40) e.buf.splice(0, e.buf.length - 40);
        if (!e.has) { e.has = true; e.buf.splice(0, e.buf.length - 1); e.buf[0].t = t - INTERP; }
      }
      break;
    }
    case 'D': {
      const by = m.by === myId ? null : remotes.get(m.by);
      if (m.to === myId) {
        dmgFrom = by ? by.rpos.clone() : m.at ? new THREE.Vector3(m.at[0], m.at[1], m.at[2]) : P.pos.clone();
        N.damagePlayer(m.n, { name: by ? by.name : 'someone', hp: m.hp, from: dmgFrom });
      } else {
        const e = remotes.get(m.to);
        if (e) { e.hp = m.hp; if (m.by !== myId && e.model) { e.model.flinch = Math.min(1, 0.45 + m.n / 60); e.model.flinchSide = 0; } }
      }
      break;
    }
    case 'K': {
      const v = m.v === myId ? null : remotes.get(m.v), k = m.k === myId ? null : remotes.get(m.k);
      const vName = m.v === myId ? 'you' : v ? v.name : '?', kName = m.k === myId ? 'you' : k ? k.name : '?';
      if (m.v === myId) P.deaths = m.vd; else if (v) { v.deaths = m.vd; killRemote(v, m.k === myId ? P.pos : k ? k.pos : null, m.hs); }
      if (m.k === myId) P.kills = m.kk; else if (k) { k.kills = m.kk; if (k.model && k.alive) k.model.taunt = 1.6; }
      if (!m.k) { if (m.v !== myId) N.feed(vName + ' fell'); }
      else if (m.k === myId) {
        ctx.sfx.frag();
        N.feed((m.hs ? 'headshot! ' : '') + 'you fragged ' + vName);
        if (v) ctx.emit('kill', { weapon: m.w, headshot: !!m.hs, distance: P.pos.distanceTo(v.pos), playerAirborne: !P.onGround,
          victimAirborne: !v.onGround, hpLeft: Math.floor(P.hp), botSkill: 4, map: mapName, online: true });
      } else N.feed(m.v === myId ? kName + ' fragged you' + (m.hs ? ' (headshot)' : '') : kName + ' fragged ' + vName + (m.w === 'rail' ? ' (rail)' : ''));
      renderBoard();
      break;
    }
    case 'P': { const e = remotes.get(m.id); if (e) spawnRemote(e); if (m.id === myId) serverAlive = true; break; }
    case 'R': {
      const e = remotes.get(m.id);
      const a = new THREE.Vector3(m.a[0], m.a[1], m.a[2]), b = new THREE.Vector3(m.b[0], m.b[1], m.b[2]);
      if (e && e.has) { const mm = e.model; if (mm.muzzle) mm.muzzle(a); mm.recoil = 1; }
      N.addTrail(a, b, 0xffa23a);
      N.worldSound(a, 14, (vol) => { if (vol > 0.08) ctx.sfx.rail(); });
      break;
    }
    case 'pk': {
      if (m.on) { pkOff.delete(m.i); break; }
      pkOff.add(m.i);
      if (m.by === myId) {
        P.hp = m.hp;
        const pk = pickupList[m.i];
        const kind = pk ? pk.kind : 'health';
        ctx.blip(kind === 'mega' ? 500 : 800, 0.2, 'triangle', 0.15, 1.8);
        ctx.emit('pickup', { kind, who: 'player' });
      }
      break;
    }
    case 'E': showEnd(m); break;
    case 'M': {
      rules = Object.assign({}, DEFAULT_RULES, m.rules); mapName = m.map; tl = m.tl; tlAt = nowMs();
      hideEnd();
      for (const e of remotes.values()) { e.kills = 0; e.deaths = 0; e.alive = false; e.model.g.visible = false; e.buf.length = 0; e.has = false; }
      pkOff.clear(); pkWait.clear();
      N.enterMap(mapName);
      P.air = rules.air !== false;
      ctx.ui.toast('New match: <b>' + esc((ctx.MAP_INFO[mapName] || { name: mapName }).name) + '</b>', 'gold');
      renderUI();
      break;
    }
  }
}

// ------------------------------------------------------------------ connect / host / leave
// Two ways to reach a match:
//  - online (anywhere): WebRTC between the players' devices. A free public
//    signalling service only introduces them; the match code is the host's id
//    there. Online codes have 6 characters.
//  - local network: WebSocket to an Aimyard Server on a PC or to a phone host.
//    Local codes have 4, 5 or 7 characters (see room.js), or type an address.
export const PUBLIC_URL = 'https://paxiyl.github.io/Remakw/';
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PEER_PREFIX = 'aimyard-';
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:global.stun.twilio.com:3478' }];
const normCode = (s) => String(s || '').trim().toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[\s-]/g, '');
const isOnlineCode = (s) => /^[0-9A-Z]{6}$/.test(normCode(s)) && [...normCode(s)].every((c) => B32.includes(c));
const newOnlineCode = () => { let s = ''; const r = crypto.getRandomValues(new Uint8Array(6)); for (const v of r) s += B32[v & 31]; return s; };
let peerLib = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (peerLib) return peerLib;
  peerLib = new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = new URL('./peerjs.min.js', import.meta.url).href;
    sc.onload = () => (window.Peer ? res(window.Peer) : rej(new Error('no Peer')));
    sc.onerror = () => { peerLib = null; rej(new Error('could not load')); };
    document.head.appendChild(sc);
  });
  return peerLib;
}
function makePeer(Peer, id) {
  // window.__aimyardSignal overrides the signalling server (tests / self-hosting)
  const opts = Object.assign({ config: { iceServers: ICE }, debug: 0 }, window.__aimyardSignal || {});
  return id ? new Peer(id, opts) : new Peer(opts);
}
const peerError = (e) => {
  const t = e && e.type;
  if (t === 'peer-unavailable') return 'No match with that code. Check the code, and that the host is still in the match.';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Can\'t reach the online service. Check your internet connection.';
  if (t === 'browser-incompatible') return 'This browser does not support online play.';
  return 'Online connection failed' + (t ? ' (' + t + ')' : '') + '.';
};
let peer = null, onlineCode = '';
const peerConns = new Map(); // remote peer id -> { conn, r, u }

function parseAddr(s) {
  // a local match code ("008M") or an address ("192.168.1.20", "192.168.1.20:8777")
  if (!/[.\[]/.test(String(s || '')) && !/^localhost/i.test(String(s || '').trim())) { const c = decodeCode(s); if (c) return c; }
  s = String(s || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!s) return null;
  if (!/:\d+$/.test(s) || /^\[.*\]$/.test(s)) s += ':' + NET_PORT;
  return s;
}
function hello() { send({ t: 'hello', ver: PROTO, name: S.netName, client: ctx.isTouch ? 'mobile' : 'pc' }); }

function join(addr) {
  if (isOnlineCode(addr)) { joinOnline(normCode(addr)); return; }
  if (conn) leave(true);
  const a = parseAddr(addr);
  if (!a) { setStatus('Type the match code the host shows, for example K7Q2MX'); return; }
  const secure = location.protocol === 'https:' && a === location.host;
  let ws;
  try { ws = new WebSocket((secure ? 'wss://' : 'ws://') + a + '/ws'); } catch (e) { setStatus('Could not connect: ' + e.message); return; }
  hostAddr = a;
  setStatus('Connecting to ' + a + ' …');
  let opened = false;
  const c = {
    send: (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); },
    close: () => { try { ws.close(); } catch (e) { /* closed */ } },
  };
  conn = c; lastRecv = nowMs();
  ws.onopen = () => { opened = true; hello(); };
  ws.onmessage = (ev) => { if (conn !== c) return; try { onMsg(JSON.parse(ev.data)); } catch (e) { console.error('net', e); } };
  ws.onclose = () => {
    if (conn !== c) return;
    if (!uiStatus || joined) setStatus(opened ? 'Disconnected from the host.' : 'Could not reach ' + a + '. Local codes and addresses only work on the same Wi-Fi.');
    leave(true);
  };
  if (!/^(localhost|127\.)/.test(a)) { S.netLastIp = addr; ctx.saveSettings(); }
  renderUI();
}

// online join: WebRTC data channels to the host ('r' ordered for events, 'u' unordered for movement)
function joinOnline(code) {
  if (conn) leave(true);
  setStatus('Finding match ' + code + ' …');
  S.netLastIp = code; ctx.saveSettings();
  let r = null, u = null, p = null, done = false;
  const c = {
    send: (o) => {
      const s = JSON.stringify(o);
      if (o.t === 's' && u && u.open) u.send(s); else if (r && r.open) r.send(s);
    },
    close: () => { try { if (p) p.destroy(); } catch (e) { /* gone */ } },
  };
  conn = c; lastRecv = nowMs();
  renderUI();
  const fail = (msg) => { if (conn !== c) return; setStatus(msg); leave(true); };
  loadPeer().then((Peer) => {
    if (conn !== c) return;
    p = makePeer(Peer);
    p.on('error', (e) => fail(peerError(e)));
    p.on('open', () => {
      if (conn !== c) return;
      setStatus('Connecting to ' + code + ' …');
      r = p.connect(PEER_PREFIX + code, { label: 'r', reliable: true, serialization: 'raw' });
      u = p.connect(PEER_PREFIX + code, { label: 'u', reliable: false, serialization: 'raw' });
      const onData = (d) => { if (conn !== c) return; try { onMsg(JSON.parse(d)); } catch (e) { console.error('net', e); } };
      r.on('data', onData); u.on('data', onData);
      r.on('open', () => { done = true; lastRecv = nowMs(); hello(); });
      r.on('close', () => fail(joined ? 'Disconnected from the host.' : 'The host closed the connection.'));
      r.on('error', () => fail('Connection to the host failed.'));
    });
    setTimeout(() => {
      if (!done) fail('Could not connect to ' + code + '. A network between you may block direct connections (some mobile data or work Wi-Fi). Try another network, or let the other player host.');
    }, 20000);
  }).catch(() => fail('Could not load online play.'));
}

// host: the match runs in this page. Online players connect over WebRTC; in the
// Android app, players on the same Wi-Fi can also connect through the app's relay.
function host() {
  if (conn) leave(true);
  hostIp = ''; onlineCode = '';
  if (canHost()) {
    const res = String(NATIVE.netHost(NET_PORT) || '');
    if (res && !res.startsWith('ERR')) hostIp = res;
  }
  const map = S.netHostMap && ctx.MAPS[S.netHostMap] ? S.netHostMap : 'courtyard';
  room = new Room({
    name: (S.netName || 'player') + "'s match", map,
    rotation: S.netRotate ? Object.keys(ctx.MAPS).filter((id) => !(ctx.MAP_INFO[id] || {}).hidden) : null,
    rules: { fragLimit: +S.netFragLimit || 0, timeLimit: +S.netTimeLimit || 0, regen: !!S.netRegen, pickups: !!S.netPickups,
      dash: !!S.netDash, air: !!S.netAir, regenDelay: +S.regenDelay || 3, regenRate: +S.regenRate || 15 },
  });
  hostConns.clear(); peerConns.clear();
  // the host's own player is a loopback connection
  const loop = { send: (s) => { const msg = JSON.parse(s); queueMicrotask(() => { if (conn === c) { lastRecv = nowMs(); onMsg(msg); } }); }, close() {} };
  const c = { send: (o) => { if (room) room.message(loop, o); }, close: () => { if (room) room.close(loop); } };
  room.open(loop);
  conn = c; lastRecv = nowMs();
  hostLast = nowMs(); hostInfoT = 0;
  hostTimer = setInterval(hostPump, 1000 / 60);
  hello();
  startOnlineHost(c, 0);
  renderUI();
}
function startOnlineHost(c, tries) {
  setStatus('Getting an online match code …');
  loadPeer().then((Peer) => {
    if (conn !== c || !room) return;
    const code = newOnlineCode();
    const p = makePeer(Peer, PEER_PREFIX + code);
    peer = p;
    p.on('open', () => { if (peer !== p) return; onlineCode = code; setStatus(''); renderUI(); });
    p.on('error', (e) => {
      if (peer !== p) return;
      if (e.type === 'unavailable-id' && tries < 5) { p.destroy(); startOnlineHost(c, tries + 1); return; }
      if (e.type === 'peer-unavailable') return;
      if (!onlineCode) {
        peer = null; try { p.destroy(); } catch (x) { /* gone */ }
        setStatus(peerError(e) + (hostIp ? ' Players on your Wi-Fi can still join.' : ''));
        renderUI();
      }
    });
    // the signalling link can drop while the match runs; players already in stay connected
    p.on('disconnected', () => { if (peer === p && room) setTimeout(() => { try { if (peer === p && !p.destroyed) p.reconnect(); } catch (x) { /* gone */ } }, 2000); });
    p.on('connection', (dc) => {
      if (!room || peer !== p) { dc.close(); return; }
      let e = peerConns.get(dc.peer);
      if (!e) {
        e = { r: null, u: null, conn: null };
        e.conn = {
          send: (s) => { if (s.startsWith('{"t":"S"') && e.u && e.u.open) e.u.send(s); else if (e.r && e.r.open) e.r.send(s); },
          close: () => { try { if (e.r) e.r.close(); if (e.u) e.u.close(); } catch (x) { /* gone */ } },
        };
        peerConns.set(dc.peer, e);
      }
      if (dc.label === 'u') e.u = dc; else e.r = dc;
      dc.on('data', (d) => { if (room && peerConns.get(dc.peer) === e) room.message(e.conn, d); });
      if (dc.label !== 'u') {
        dc.on('open', () => { if (room) room.open(e.conn); });
        const gone = () => { if (peerConns.get(dc.peer) !== e) return; peerConns.delete(dc.peer); if (room) room.close(e.conn); };
        dc.on('close', gone); dc.on('error', gone);
      }
    });
  }).catch(() => { if (conn === c) setStatus('Could not load online play.' + (hostIp ? ' Players on your Wi-Fi can still join.' : '')); });
}
function hostPump() {
  if (!room) return;
  const t = nowMs(), dt = (t - hostLast) / 1000; hostLast = t;
  if (hostIp) {
    let evs = [];
    try { evs = JSON.parse(NATIVE.netPoll() || '[]'); } catch (e) { evs = []; }
    for (const [k, id, data] of evs) {
      if (k === 'o') {
        const c = { send: (s) => NATIVE.netSend(id, s), close: () => NATIVE.netKick(id) };
        hostConns.set(id, c); room.open(c);
      } else if (k === 'm') { const c = hostConns.get(id); if (c) room.message(c, data); }
      else if (k === 'c') { const c = hostConns.get(id); if (c) { room.close(c); hostConns.delete(id); } }
    }
  }
  room.tick(dt);
  hostInfoT -= dt;
  if (hostInfoT <= 0 && hostIp) { hostInfoT = 1; try { NATIVE.netInfo(JSON.stringify(Object.assign(room.info(), { code: onlineCode }))); } catch (e) { /* old app */ } }
}
function inviteLink() {
  if (!onlineCode) return '';
  const here = /^https?:$/.test(location.protocol) && !/^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) ? location.origin + location.pathname : PUBLIC_URL;
  return here + '#join=' + onlineCode;
}

function leave(quiet) {
  const wasJoined = joined;
  const c = conn; conn = null; joined = false;
  if (c) c.close();
  if (hostTimer) { clearInterval(hostTimer); hostTimer = null; }
  if (room) { room = null; if (hostIp) { try { NATIVE.netStop(); } catch (e) { /* ignore */ } } }
  if (peer) { const p = peer; peer = null; try { p.destroy(); } catch (e) { /* gone */ } }
  onlineCode = ''; hostIp = '';
  hostConns.clear(); peerConns.clear();
  for (const id of [...remotes.keys()]) dropRemote(id);
  beamBatch.clear(); pkOff.clear(); pkWait.clear();
  myId = 0; ended = null; serverAlive = false; dmgFrom = null;
  hideEnd(); hudNet.classList.add('hidden'); document.getElementById('hud').classList.remove('netTouch');
  if (ctx.getNet()) {
    ctx.setNet(null);
    N.left();
    if (ctx.getState() !== 'menu') N.openMenu();
    const pb = document.getElementById('play'); if (pb) pb.textContent = 'PLAY';
  }
  if (!quiet && wasJoined) setStatus('You left the match.');
  renderUI();
}

// ------------------------------------------------------------------ per frame
let tagFrame = 0;
function onFrame(dt, now, state) {
  if (!conn) return;
  if (joined && nowMs() - lastRecv > 8000 && !room) { setStatus('Lost connection to the host.'); leave(true); return; }
  if (!joined) return;
  const t = nowMs() - INTERP;
  tagFrame++;
  const cam = ctx.camera;
  const W = innerWidth, H = innerHeight;
  for (const e of remotes.values()) {
    const ok = sampleRemote(e, t);
    syncHitbox(e); syncLook(e);
    const m = e.model;
    if (ok && (e.alive || m.dead >= 0)) {
      if (e.alive && !m.g.visible) m.g.visible = true;
      N.updateBotModel(dt, e);
    } else m.g.visible = false;
    updateRemoteBeam(e);
    // name tag over the head
    const show = ok && e.alive && m.g.visible && state === 'play';
    if (show) {
      _a.set(e.rpos.x, e.rpos.y + 2.05, e.rpos.z);
      if ((tagFrame + e.id) % 6 === 0) e.seen = N.canSee(cam.position, _a);
      _a.project(cam);
      if (_a.z < 1 && e.seen) {
        e.tag.style.transform = 'translate(' + ((_a.x * 0.5 + 0.5) * W).toFixed(1) + 'px,' + ((-_a.y * 0.5 + 0.5) * H).toFixed(1) + 'px) translate(-50%,-100%)';
        e.tag.style.display = '';
      } else e.tag.style.display = 'none';
    } else e.tag.style.display = 'none';
  }
  // send our state ~30 times a second
  sendAcc += dt;
  if (sendAcc >= 1 / 30) {
    sendAcc %= 1 / 30;
    const beamOn = P.weapon === 'beam' && nowMs() - lastBeamShot < 260 && P.hp > 0;
    const f = (P.onGround ? 1 : 0) | (beamOn ? 2 : 0) | (P.weapon === 'rail' ? 4 : 0);
    const r = (v) => Math.round(v * 1000) / 1000;
    send({ t: 's', p: [r(P.pos.x), r(P.pos.y), r(P.pos.z)], v: [r(P.vel.x), r(P.vel.y), r(P.vel.z)], y: r(P.yaw), pi: r(P.pitch), f, d: dashCount });
    for (const [id, n] of beamBatch) send({ t: 'h', to: id, w: 'b', n });
    beamBatch.clear();
  }
  // our respawn was too early for the host: ask again
  if (!serverAlive && !N.isDead() && !ended && nowMs() - spT > 600) { spT = nowMs(); send({ t: 'sp' }); }
  updateHud();
}

// ------------------------------------------------------------------ HUD
let hudNet, hudTimer, hudTags, hudBoard, hudEnd, hudMini, miniKey = '';
function fmtT(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function standings() {
  const rows = [{ id: myId, name: S.netName, client: ctx.isTouch ? 'mobile' : 'pc', kills: P.kills, deaths: P.deaths, me: true }];
  for (const e of remotes.values()) rows.push({ id: e.id, name: e.name, client: e.client, kills: e.kills, deaths: e.deaths });
  return rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
}
function updateHud() {
  const hudEl = document.getElementById('hud');
  if (ctx.getState() !== 'play') { hudNet.classList.add('hidden'); return; }
  hudNet.classList.remove('hidden');
  if (ctx.isTouch && !hudEl.classList.contains('netTouch')) hudEl.classList.add('netTouch');
  const rows = standings();
  const rank = rows.findIndex((r) => r.me) + 1;
  const lead = rows[0];
  const left = tl >= 0 ? tl - (nowMs() - tlAt) / 1000 : -1;
  const parts = [];
  if (left >= 0) parts.push(fmtT(left));
  parts.push(rank + ' / ' + rows.length);
  if (lead && !lead.me) parts.push('LEAD ' + lead.kills); else if (rows[1]) parts.push('+' + (P.kills - rows[1].kills));
  if (rules.fragLimit > 0) parts.push('TO ' + rules.fragLimit);
  const txt = parts.join('  ·  ');
  if (hudTimer.textContent !== txt) hudTimer.textContent = txt;
  // top three, plus you if you are not among them
  const show = rows.slice(0, 3); if (rank > 3) show.push(rows[rank - 1]);
  const key = show.map((r) => r.id + ':' + r.kills + ':' + r.name).join('|') + '|' + rank;
  if (key !== miniKey) {
    miniKey = key;
    hudMini.innerHTML = rows.length > 1 ? show.map((r) => '<div class="' + (r.me ? 'me' : '') + '">' + (rows.indexOf(r) + 1) + '. ' + esc(r.name) + '  ' + r.kills + '</div>').join('') : '<div>waiting for players…</div>';
  }
  hudBoard.classList.toggle('on', boardHeld);
  if (boardHeld && (tagFrame % 15 === 0)) renderBoard();
}
function boardHtml(rows) {
  return '<table><tr><th></th><th>PLAYER</th><th></th><th>FRAGS</th><th>DEATHS</th></tr>' +
    rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td><small>${r.client === 'mobile' ? 'MOBILE' : 'PC'}</small></td><td>${r.kills}</td><td>${r.deaths}</td></tr>`).join('') + '</table>';
}
function renderBoard() {
  if (!hudBoard) return;
  hudBoard.innerHTML = '<b>' + esc(matchName) + '</b><span>' + esc((ctx.MAP_INFO[mapName] || { name: mapName }).name) + '</span>' + boardHtml(standings());
}
function showEnd(m) {
  ended = m;
  const rows = m.board && m.board.length ? m.board.map(([id, name, k, d]) => {
    const e = remotes.get(id);
    return { id, name, kills: k, deaths: d, client: id === myId ? (ctx.isTouch ? 'mobile' : 'pc') : e ? e.client : 'pc', me: id === myId };
  }) : standings();
  const win = rows[0];
  hudEnd.innerHTML = '<h2>' + (win ? (win.me ? 'YOU WIN' : esc(win.name) + ' WINS') : 'MATCH OVER') + '</h2>' + boardHtml(rows) +
    '<p>Next: ' + esc((ctx.MAP_INFO[m.next] || { name: m.next }).name) + ' in <span id="netEndT">' + (m.in | 0) + '</span> s</p>';
  hudEnd.classList.add('on');
  const t0 = nowMs();
  const tick = () => { if (ended !== m) return; const el = document.getElementById('netEndT'); if (el) el.textContent = Math.max(0, Math.ceil((m.in || 8) - (nowMs() - t0) / 1000)); setTimeout(tick, 250); };
  tick();
}
function hideEnd() { ended = null; if (hudEnd) hudEnd.classList.remove('on'); }

// ------------------------------------------------------------------ menu tab
let tab;
function setStatus(s) { uiStatus = s; const el = document.getElementById('netStatus'); if (el) { el.textContent = s; el.classList.toggle('hidden', !s); } }
function renderUI() {
  if (!tab) return;
  const inMatch = !!conn;
  tab.querySelector('#netIn').classList.toggle('hidden', !inMatch);
  tab.querySelector('#netOut').classList.toggle('hidden', inMatch);
  if (inMatch) {
    const n = remotes.size + 1;
    let html = joined ? '<b>' + esc(matchName) + '</b> · ' + esc((ctx.MAP_INFO[mapName] || { name: mapName }).name) + ' · ' + n + ' / ' + MAX_PLAYERS + ' players'
      : 'Connecting…';
    if (room) {
      if (onlineCode) {
        html += '<span class="netCode">MATCH CODE <b>' + onlineCode + '</b></span>Anyone, anywhere: type this code in the ONLINE tab, or open the invite link in a browser.' +
          '<span class="netLink"><input type="text" id="netInvite" readonly value="' + esc(inviteLink()) + '"><button id="netCopy">COPY</button></span>';
      } else if (!uiStatus) html += '<br><span class="netHint">Getting an online match code …</span>';
      if (hostIp) html += '<span class="netHint">Same Wi-Fi: the match is listed on phones (local code ' + esc(encodeCode(hostIp, NET_PORT)) + ').</span>';
      html += '<span class="netHint">Keep the game open and on screen while you host: the match pauses if you leave it.</span>';
    }
    const info = tab.querySelector('#netInfo');
    if (info.dataset.html !== html) {
      info.dataset.html = html; info.innerHTML = html;
      const cp = info.querySelector('#netCopy'), inv = info.querySelector('#netInvite');
      if (cp) cp.addEventListener('click', () => {
        inv.select();
        const ok = () => { cp.textContent = 'COPIED'; setTimeout(() => { cp.textContent = 'COPY'; }, 1500); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(inv.value).then(ok, () => { try { document.execCommand('copy'); ok(); } catch (e) { /* manual */ } });
        else { try { document.execCommand('copy'); ok(); } catch (e) { /* manual */ } }
      });
    }
    tab.querySelector('#netRes').classList.toggle('hidden', !joined);
  }
  tab.querySelector('#netLanBox').classList.toggle('hidden', !canScan());
  const sv = tab.querySelector('#netServed');
  sv.classList.toggle('hidden', !served);
  if (served) sv.querySelector('span').textContent = served.name + ' · ' + (ctx.MAP_INFO[served.map] || { name: served.map }).name + ' · ' + served.players + ' / ' + served.max;
}
function renderLan() {
  const box = tab && tab.querySelector('#netLan');
  if (!box) return;
  let list = [];
  if (canScan()) { try { list = JSON.parse(NATIVE.lanList() || '[]'); } catch (e) { list = []; } }
  const own = hostIp;
  list = list.filter((s) => s.ip !== own || !room);
  box.innerHTML = list.length ? '' : '<p class="netHint">' + (canScan() ? 'Searching your Wi-Fi for matches…' : 'Match search works in the Android app. Enter an address below.') + '</p>';
  for (const s of list) {
    const b = document.createElement('button');
    b.className = 'netSrv';
    b.innerHTML = '<b>' + esc(s.name) + '</b><span>' + esc((ctx.MAP_INFO[s.map] || { name: s.map }).name) + ' · ' + (s.players | 0) + ' / ' + (s.max | 0) + ' · code ' + esc(encodeCode(s.ip, s.port || NET_PORT)) + '</span>';
    b.addEventListener('click', () => join(s.ip + ':' + (s.port || NET_PORT)));
    box.appendChild(b);
  }
}
function buildTab() {
  tab = document.getElementById('tNet');
  if (!tab) return;
  const mapOpts = Object.keys(ctx.MAPS).filter((id) => !(ctx.MAP_INFO[id] || {}).hidden)
    .map((id) => `<option value="${id}">${esc((ctx.MAP_INFO[id] || { name: id }).name)}</option>`).join('');
  tab.innerHTML = `
    <p class="label">Online free-for-all · phones and PCs together · up to ${MAX_PLAYERS} players</p>
    <p id="netStatus" class="netStatus hidden"></p>
    <div id="netIn" class="hidden">
      <p id="netInfo" class="netInfo"></p>
      <button id="netRes" class="big">RESUME MATCH</button>
      <button id="netLeave" class="wide">LEAVE MATCH</button>
    </div>
    <div id="netOut">
      <div class="settings">
        <label>Your name <input type="text" id="netName" maxlength="16" spellcheck="false" autocomplete="off"></label>
      </div>
      <div id="netServed" class="hidden"><p class="label">This server</p><button id="netJoinServed" class="netSrv"><b>JOIN</b><span></span></button></div>
      <p class="label">Join with a match code</p>
      <div class="netRow"><input type="text" id="netAddr" placeholder="match code, e.g. K7Q2MX" spellcheck="false" autocomplete="off" autocapitalize="characters"><button id="netJoin" class="sel">JOIN</button></div>
      <div id="netLanBox" class="hidden">
        <p class="label">Matches on your Wi-Fi</p>
        <div id="netLan"></div>
      </div>
      <div id="netHostBox">
        <p class="label">Host a match</p>
        <div class="settings">
          <label>Map <select id="netHostMap">${mapOpts}</select></label>
          <label>Rotate maps <input type="checkbox" id="netRotate"></label>
          <label>Frag limit (0 = none) <input type="range" id="netFragLimit" min="0" max="50" step="5"><output></output></label>
          <label>Time limit, minutes (0 = none) <input type="range" id="netTimeLimit" min="0" max="30" step="1"><output></output></label>
          <label>Health regeneration <input type="checkbox" id="netRegen"></label>
          <label>Health pickups <input type="checkbox" id="netPickups"></label>
          <label>Dash <input type="checkbox" id="netDash"></label>
          <label>Air strafing <input type="checkbox" id="netAir"></label>
        </div>
        <button id="netHost" class="big">HOST MATCH</button>
        <p class="netHint">You get a match code to send to your friends. They can join from anywhere: phone app or PC browser. Keep the game open while you host.</p>
      </div>
    </div>`;
  ctx.ui.bindSetting('netName', 'netName', 'str');
  const nameEl = tab.querySelector('#netName');
  nameEl.addEventListener('change', () => { if (!S.netName.trim()) { S.netName = 'player'; nameEl.value = S.netName; ctx.saveSettings(); } });
  const addr = tab.querySelector('#netAddr'); addr.value = S.netLastIp || '';
  tab.querySelector('#netJoin').addEventListener('click', () => join(addr.value));
  addr.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(addr.value); e.stopPropagation(); });
  nameEl.addEventListener('keydown', (e) => e.stopPropagation());
  tab.querySelector('#netRes').addEventListener('click', () => N.startGame());
  tab.querySelector('#netLeave').addEventListener('click', () => leave());
  tab.querySelector('#netJoinServed').addEventListener('click', () => join(location.host));
  ctx.ui.bindSetting('netHostMap', 'netHostMap', 'str');
  for (const k of ['netRotate', 'netRegen', 'netPickups', 'netDash', 'netAir']) ctx.ui.bindSetting(k, k, 'bool');
  ctx.ui.bindSetting('netFragLimit', 'netFragLimit', 'num');
  ctx.ui.bindSetting('netTimeLimit', 'netTimeLimit', 'num');
  tab.querySelector('#netHost').addEventListener('click', host);
  // invite link: ...#join=CODE fills in the code
  const m = /join=([0-9A-Za-z]{6})/.exec(location.hash || '');
  if (m) {
    addr.value = normCode(m[1]);
    setStatus('Press JOIN to join match ' + addr.value + '.');
    setTimeout(() => { const tb = document.querySelector('.tab[data-tab="tNet"]'); if (tb && ctx.getState() === 'menu') tb.click(); }, 0);
  }
  renderUI();
}

// ------------------------------------------------------------------ init
export function init(c) {
  ctx = c; S = c.S; N = c.net; P = c.player;
  if (!N) return;
  ctx.addDefaults({
    netName: 'player' + (100 + Math.floor(Math.random() * 900)), netLastIp: '', netHostMap: 'courtyard', netRotate: true,
    netFragLimit: 20, netTimeLimit: 10, netRegen: true, netPickups: true, netDash: true, netAir: true,
  });
  if (!S.netName || !String(S.netName).trim()) S.netName = 'player' + (100 + Math.floor(Math.random() * 900));
  ctx.saveSettings();

  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('./net.css', import.meta.url).href;
  document.head.appendChild(link);

  hudNet = document.createElement('div'); hudNet.id = 'netHud'; hudNet.className = 'hidden';
  if (c.isTouch) hudNet.classList.add('touch');
  hudNet.innerHTML = '<div id="netTimer"></div><div id="netMini"></div><div id="netBoard"></div>';
  hudTags = document.createElement('div'); hudTags.id = 'netTags';
  hudEnd = document.createElement('div'); hudEnd.id = 'netEnd';
  const hudEl = document.getElementById('hud');
  hudEl.appendChild(hudTags); hudEl.appendChild(hudNet); hudEl.appendChild(hudEnd);
  hudTimer = hudNet.querySelector('#netTimer'); hudBoard = hudNet.querySelector('#netBoard'); hudMini = hudNet.querySelector('#netMini');
  // full scoreboard: hold Tab (the top three are always shown under the clock)
  addEventListener('keydown', (e) => { if (e.code === 'Tab' && ctx.getNet()) { boardHeld = true; e.preventDefault(); renderBoard(); } });
  addEventListener('keyup', (e) => { if (e.code === 'Tab') boardHeld = false; });

  buildTab();
  ctx.on('frame', onFrame);
  ctx.netFx = { beam: updateRemoteBeam, look: (e) => { syncHitbox(e); syncLook(e); } }; // replays of online matches
  ctx.on('shot', (d) => { if (d.weapon === 'beam') lastBeamShot = nowMs(); });
  ctx.on('dash', (d) => { if (d.who === 'player') dashCount = (dashCount + 1) % 1000; });
  ctx.on('menuOpen', () => {
    if (!ctx.getNet()) return;
    const pb = document.getElementById('play'); if (pb) pb.textContent = 'RESUME MATCH';
    const tb = document.querySelector('.tab[data-tab="tNet"]'); if (tb) tb.click();
    renderUI();
  });
  ctx.on('tabOpen', (id) => { if (id === 'tNet') { renderUI(); renderLan(); } });
  if (canScan()) { try { NATIVE.lanStart(); } catch (e) { /* old app */ } }
  setInterval(() => { if (tab && !tab.classList.contains('hidden') && !conn) renderLan(); if (conn && tab && !tab.classList.contains('hidden')) renderUI(); }, 1000);

  // opened from an Aimyard server (PC browser): offer that server's match
  if (/^https?:$/.test(location.protocol) && location.port) {
    fetch('/aimyard.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((info) => {
      if (!info || info.proto === undefined) return;
      served = info; renderUI();
      const tb = document.querySelector('.tab[data-tab="tNet"]');
      if (tb && ctx.getState() === 'menu') tb.click();
    }).catch(() => {});
  }
  window.__aimyardNet = { join, host, leave, remotes, state: () => ({ joined, myId, rules, mapName, tl, serverAlive, ended: !!ended, players: remotes.size + 1 }), room: () => room };
}
