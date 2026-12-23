// Aimyard multiplayer room: the authoritative match logic.
// Runs unchanged in three places: the PC server (Node), a phone hosting a match
// (inside the game page), and tests. It owns HP, frags, deaths, respawns,
// pickups and the match clock; clients own their own movement and report hits.
//
// A connection is any object with send(string) and close(). The host calls
// open(conn) / message(conn, text) / close(conn) and tick(dt) ~30 times a second.

export const PROTO = 1;
export const NET_PORT = 8777;      // game: HTTP + WebSocket
export const BEACON_PORT = 8778;   // LAN discovery (UDP broadcast)
export const MAX_PLAYERS = 8;
const MAXHP = 200, BEAM_DMG = 6, RAIL_DMG = 80, RAIL_HS = 120, BEAM_RANGE = 24;
const RESPAWN_MIN = 1.2, SNAP_HZ = 30, INTERMISSION = 8;

export const DEFAULT_RULES = {
  fragLimit: 20, timeLimit: 10, regen: true, regenDelay: 3, regenRate: 15,
  pickups: true, dash: true, air: true,
};
// arenas suited to free-for-all; the host may pick any map the game knows
export const ROTATION = ['courtyard', 'dusk', 'range'];

// ---------------------------------------------------------------- match codes
// A short code in place of an IP address. Home Wi-Fi (192.168.x.y) gives 4
// characters, 10.x.y.z and 172.16-31.x.y give 5, anything else 7. A port other
// than the default is added as "-port". Letters are Crockford base 32 (no I, L,
// O or U), typed in any case; O reads as 0 and I / L as 1.
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const toB32 = (n, len) => { let s = ''; for (let i = 0; i < len; i++) { s = B32[n % 32] + s; n = Math.floor(n / 32); } return s; };
export function encodeCode(ip, port) {
  const o = String(ip).split('.').map(Number);
  if (o.length !== 4 || o.some((v) => !(v >= 0 && v <= 255))) return '';
  let c;
  if (o[0] === 192 && o[1] === 168) c = toB32(o[2] * 256 + o[3], 4);
  else if (o[0] === 10) c = toB32((o[1] * 256 + o[2]) * 256 + o[3], 5);
  else if (o[0] === 172 && o[1] >= 16 && o[1] <= 31) c = toB32((1 << 24) + ((o[1] - 16) * 256 + o[2]) * 256 + o[3], 5);
  else c = toB32(((o[0] * 256 + o[1]) * 256 + o[2]) * 256 + o[3], 7);
  if (port && +port !== NET_PORT) c += '-' + port;
  return c;
}
// returns "ip:port", or null if the text is not a match code
export function decodeCode(code) {
  const m = String(code || '').trim().toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/\s/g, '').match(/^([0-9A-Z]{4,7})(?:[-:](\d{1,5}))?$/);
  if (!m) return null;
  let n = 0;
  for (const ch of m[1]) { const v = B32.indexOf(ch); if (v < 0) return null; n = n * 32 + v; }
  const port = m[2] ? +m[2] : NET_PORT;
  let ip;
  if (m[1].length === 4) { if (n > 65535) return null; ip = '192.168.' + (n >> 8) + '.' + (n & 255); }
  else if (m[1].length === 5) {
    if (n < (1 << 24)) ip = '10.' + (n >> 16) + '.' + ((n >> 8) & 255) + '.' + (n & 255);
    else { n -= 1 << 24; if (n >= (1 << 20)) return null; ip = '172.' + (16 + (n >> 16)) + '.' + ((n >> 8) & 255) + '.' + (n & 255); }
  } else if (m[1].length === 7) { if (n > 4294967295) return null; ip = [Math.floor(n / 16777216), Math.floor(n / 65536) % 256, Math.floor(n / 256) % 256, n % 256].join('.'); }
  else return null;
  return ip + ':' + port;
}

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

export class Room {
  constructor(opts = {}) {
    this.name = clean(opts.name || 'Aimyard match', 32) || 'Aimyard match';
    this.rules = Object.assign({}, DEFAULT_RULES, opts.rules || {});
    this.map = opts.map || 'courtyard';
    this.rotation = opts.rotation && opts.rotation.length ? opts.rotation.slice() : null;
    this.log = opts.log || (() => {});
    this.players = new Map();   // id -> player
    this.conns = new Map();     // conn -> player (or pending)
    this.nextId = 1;
    this.time = 0; this.matchT = 0; this.snapAcc = 0; this.secAcc = 0;
    this.ended = false; this.endT = 0; this.nextMap = null;
    this.pk = new Map();        // pickup index -> seconds until it is back
  }

  info() {
    return { name: this.name, map: this.map, players: this.players.size, max: MAX_PLAYERS, proto: PROTO };
  }

  open(conn) { this.conns.set(conn, null); }

  close(conn) {
    const p = this.conns.get(conn);
    this.conns.delete(conn);
    if (!p) return;
    this.players.delete(p.id);
    this.broadcast({ t: 'l', id: p.id });
    this.log(`${p.name} left (${this.players.size} playing)`);
  }

  send(p, msg) { try { p.conn.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); } catch (e) { /* closed */ } }
  broadcast(msg, except) {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) if (p !== except) this.send(p, s);
  }

  timeLeft() { return this.rules.timeLimit > 0 ? Math.max(0, this.rules.timeLimit * 60 - this.matchT) : -1; }

  welcome(p) {
    const pk = [];
    for (const [i, t] of this.pk) if (t > 0) pk.push(i);
    this.send(p, {
      t: 'w', id: p.id, name: this.name, map: this.map, rules: this.rules, tl: this.timeLeft(), ended: this.ended,
      pk, players: [...this.players.values()].map((q) => ({ id: q.id, name: q.name, k: q.kills, d: q.deaths, c: q.client, alive: q.alive })),
    });
  }

  message(conn, text) {
    let m;
    try { m = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    const p = this.conns.get(conn);
    if (!p) {
      if (m.t !== 'hello') return;
      if (m.ver !== PROTO) { this.reject(conn, 'This server runs a different Aimyard version. Update both to the same version.'); return; }
      if (this.players.size >= MAX_PLAYERS) { this.reject(conn, 'The match is full (' + MAX_PLAYERS + ' players).'); return; }
      let name = clean(m.name, 16) || 'player';
      const taken = new Set([...this.players.values()].map((q) => q.name.toLowerCase()));
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = clean(m.name, 13) + ' ' + i;
      const np = {
        id: this.nextId++, conn, name, client: m.client === 'mobile' ? 'mobile' : 'pc',
        hp: MAXHP, alive: false, deadAt: -99, kills: 0, deaths: 0, lastHurt: -99,
        st: null, stT: 0, railT: -99, beam: 12, beamT: 0, spawned: false,
      };
      this.conns.set(conn, np);
      this.players.set(np.id, np);
      this.welcome(np);
      this.broadcast({ t: 'j', id: np.id, name: np.name, c: np.client }, np);
      this.log(`${np.name} joined from ${np.client} (${this.players.size} playing)`);
      return;
    }
    switch (m.t) {
      case 's': this.onState(p, m); break;
      case 'h': this.onHit(p, m); break;
      case 'r': this.onRail(p, m); break;
      case 'sp': this.onSpawn(p); break;
      case 'fell': this.onFell(p); break;
      case 'pk': this.onPickup(p, m); break;
      case 'name': {
        const n = clean(m.name, 16); if (!n) break;
        p.name = n; this.broadcast({ t: 'n', id: p.id, name: n }); break;
      }
    }
  }

  reject(conn, reason) {
    try { conn.send(JSON.stringify({ t: 'F', reason })); } catch (e) { /* closed */ }
    setTimeout(() => { try { conn.close(); } catch (e) { /* closed */ } }, 300);
  }

  onState(p, m) {
    if (!Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(Number.isFinite)) return;
    const v = Array.isArray(m.v) && m.v.length === 3 && m.v.every(Number.isFinite) ? m.v : [0, 0, 0];
    p.st = { p: m.p, v, y: +m.y || 0, pi: +m.pi || 0, f: m.f | 0, d: m.d | 0 };
    p.stT = this.time;
  }

  onSpawn(p) {
    if (this.ended) return;
    if (p.alive && p.spawned) return;
    if (p.spawned && this.time - p.deadAt < RESPAWN_MIN) return;
    p.alive = true; p.spawned = true; p.hp = MAXHP; p.lastHurt = -99;
    this.broadcast({ t: 'P', id: p.id });
  }

  onFell(p) {
    if (!p.alive || this.ended) return;
    this.kill(p, null, 'fall', false);
  }

  onHit(p, m) {
    if (this.ended || !p.alive) return;
    const v = this.players.get(m.to | 0);
    if (!v || v === p || !v.alive) return;
    let dmg = 0;
    const w = m.w === 'r' ? 'rail' : 'beam';
    if (w === 'rail') {
      // one rail every 1.5 s (a little slack for network jitter)
      if (this.time - p.railT < 1.25) return;
      p.railT = this.time;
      dmg = m.hs ? RAIL_HS : RAIL_DMG;
    } else {
      // beam: 20 damage ticks a second at most, sent in batches
      const n = Math.max(0, Math.min(12, m.n | 0));
      p.beam = Math.min(14, p.beam + (this.time - p.beamT) * 22); p.beamT = this.time;
      const ok = Math.min(n, Math.floor(p.beam));
      p.beam -= ok;
      if (ok <= 0) return;
      if (p.st && v.st) {
        const dx = p.st.p[0] - v.st.p[0], dy = p.st.p[1] - v.st.p[1], dz = p.st.p[2] - v.st.p[2];
        if (dx * dx + dy * dy + dz * dz > (BEAM_RANGE + 5) ** 2) return;
      }
      dmg = ok * BEAM_DMG;
    }
    v.hp -= dmg; v.lastHurt = this.time;
    const from = p.st ? p.st.p : null;
    this.broadcast({ t: 'D', to: v.id, by: p.id, n: dmg, hp: Math.max(0, v.hp), w, hs: m.hs ? 1 : 0, at: from });
    if (v.hp <= 0) this.kill(v, p, w, !!m.hs);
  }

  kill(v, k, w, hs) {
    v.alive = false; v.hp = 0; v.deadAt = this.time; v.deaths++;
    if (k) k.kills++;
    this.broadcast({ t: 'K', v: v.id, k: k ? k.id : 0, w, hs: hs ? 1 : 0, kk: k ? k.kills : 0, vd: v.deaths });
    if (k && this.rules.fragLimit > 0 && k.kills >= this.rules.fragLimit) this.endMatch();
  }

  onRail(p, m) {
    const ok = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
    if (!ok(m.a) || !ok(m.b)) return;
    this.broadcast({ t: 'R', id: p.id, a: m.a.map(r2), b: m.b.map(r2) }, p);
  }

  onPickup(p, m) {
    if (!this.rules.pickups || !p.alive || this.ended || p.hp >= MAXHP) return;
    const i = m.i | 0;
    if (i < 0 || i > 64 || (this.pk.get(i) || 0) > 0) return;
    const mega = m.k === 'mega';
    this.pk.set(i, mega ? 35 : 15);
    p.hp = Math.min(MAXHP, p.hp + (mega ? 100 : 25));
    this.broadcast({ t: 'pk', i, by: p.id, on: 0, hp: p.hp });
  }

  endMatch() {
    if (this.ended) return;
    this.ended = true; this.endT = INTERMISSION;
    const rot = this.rotation;
    this.nextMap = rot ? rot[(rot.indexOf(this.map) + 1) % rot.length] : this.map;
    const board = [...this.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map((q) => [q.id, q.name, q.kills, q.deaths]);
    this.broadcast({ t: 'E', board, next: this.nextMap, in: INTERMISSION });
    this.log('match over: ' + board.map((b) => `${b[1]} ${b[2]}`).join(', '));
  }

  // start a new match (also used by the host to change map or rules)
  restart(map, rules) {
    if (map) this.map = map;
    if (rules) this.rules = Object.assign({}, this.rules, rules);
    this.ended = false; this.matchT = 0; this.pk.clear();
    for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; p.alive = false; p.spawned = false; p.hp = MAXHP; p.st = null; }
    this.broadcast({ t: 'M', map: this.map, rules: this.rules, tl: this.timeLeft() });
    this.log('new match on ' + this.map);
  }

  tick(dt) {
    dt = Math.min(dt, 0.25);
    this.time += dt;
    if (this.ended) {
      this.endT -= dt;
      if (this.endT <= 0) this.restart(this.nextMap);
      return;
    }
    if (this.players.size) this.matchT += dt;
    if (this.rules.timeLimit > 0 && this.timeLeft() <= 0 && this.players.size) { this.endMatch(); return; }
    for (const [i, t] of this.pk) {
      if (t <= 0) continue;
      const nt = t - dt; this.pk.set(i, nt);
      if (nt <= 0) this.broadcast({ t: 'pk', i, on: 1 });
    }
    for (const p of this.players.values()) {
      if (p.alive && this.rules.regen && p.hp < MAXHP && this.time - p.lastHurt >= this.rules.regenDelay) {
        p.hp = Math.min(MAXHP, p.hp + this.rules.regenRate * dt);
      }
    }
    this.snapAcc += dt;
    if (this.snapAcc >= 1 / SNAP_HZ) {
      this.snapAcc %= 1 / SNAP_HZ;
      const ps = [];
      for (const p of this.players.values()) {
        const s = p.st;
        if (!s) { ps.push([p.id, 0, -999, 0, 0, 0, 0, 0, 0, 0, 0, Math.ceil(p.hp), p.alive ? 1 : 0]); continue; }
        ps.push([p.id, r2(s.p[0]), r2(s.p[1]), r2(s.p[2]), r2(s.v[0]), r2(s.v[1]), r2(s.v[2]), r3(s.y), r3(s.pi), s.f, s.d, Math.ceil(p.hp), p.alive ? 1 : 0]);
      }
      const msg = { t: 'S', ps };
      this.secAcc += 1 / SNAP_HZ;
      if (this.secAcc >= 1) { this.secAcc = 0; msg.tl = Math.round(this.timeLeft()); }
      this.broadcast(msg);
    }
  }
}
