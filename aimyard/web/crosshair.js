// Aimyard crosshair module. See CONTRACT.md.
// Owns #crosshair (an SVG rebuilt when settings change, cheaply patched per
// frame for dynamic spread) and the CROSSHAIR tab (live editor, presets,
// share codes, per-weapon profiles).

// ------------------------------------------------------------------ profile schema
// key: [shareCode, type, default, min|options, max]
// types: c = color, n = number, b = bool, e = enum
const FIELDS = {
  color: ['c', 'c', '#7ff7ff'],
  opacity: ['o', 'n', 1, 0.1, 1],
  rotation: ['r', 'n', 0, 0, 90],
  scale: ['s', 'n', 1, 0.5, 3],
  olThick: ['ot', 'n', 1, 0.5, 3],
  olColor: ['oc', 'c', '#000000'],
  olOpacity: ['oo', 'n', 0.8, 0, 1],
  dot: ['d', 'b', true],
  dotSize: ['ds', 'n', 2, 1, 12],
  dotShape: ['dh', 'e', 'square', ['square', 'round']],
  dotOwn: ['dw', 'b', false],
  dotColor: ['dc', 'c', '#ffffff'],
  dotOpacity: ['do', 'n', 1, 0.1, 1],
  dotOl: ['dl', 'b', true],
  lines: ['l', 'b', true],
  len: ['ll', 'n', 6, 1, 30],
  thick: ['lt', 'n', 2, 1, 8],
  gap: ['lg', 'n', 3, 0, 24],
  armT: ['at', 'b', true],
  armB: ['ab', 'b', true],
  armL: ['al', 'b', true],
  armR: ['ar', 'b', true],
  lineOwn: ['lw', 'b', false],
  lineColor: ['lc', 'c', '#ffffff'],
  lineOpacity: ['lo', 'n', 1, 0.1, 1],
  lineOl: ['lol', 'b', true],
  ring: ['g', 'b', false],
  ringR: ['gr', 'n', 10, 2, 40],
  ringThick: ['gt', 'n', 1.5, 0.5, 6],
  ringSeg: ['gs', 'n', 0, 0, 16],
  ringFill: ['gf', 'n', 0.6, 0.15, 0.9],
  ringOwn: ['gw', 'b', false],
  ringColor: ['gc', 'c', '#ffffff'],
  ringOpacity: ['go', 'n', 1, 0.1, 1],
  ringOl: ['gl', 'b', true],
  dynMove: ['mv', 'b', false],
  dynMoveAmt: ['ma', 'n', 6, 0, 20],
  dynFire: ['fv', 'b', false],
  dynFireAmt: ['fa', 'n', 6, 0, 20],
  dynRecover: ['rc', 'n', 8, 1, 20],
  dynRing: ['rg', 'b', true],
  hitFlash: ['hf', 'b', true],
  hitColor: ['hc', 'c', '#ff4d6d'],
  headColor: ['hh', 'c', '#ffd400'],
  hitTime: ['ht', 'n', 0.12, 0.04, 0.5],
  rr: ['rr', 'e', 'ring', ['off', 'ring', 'tint', 'glow']],
  rrColor: ['rk', 'c', '#b07cff'],
};
const KEYS = Object.keys(FIELDS);
const BY_CODE = {};
for (const k of KEYS) BY_CODE[FIELDS[k][0]] = k;
const DEF = {};
for (const k of KEYS) DEF[k] = FIELDS[k][2];

const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const clone = (o) => JSON.parse(JSON.stringify(o));
const r3 = (n) => Math.round(n * 1000) / 1000;
const f2 = (n) => +(+n).toFixed(2);

function sanitize(src) {
  const p = {};
  const s = src && typeof src === 'object' ? src : {};
  for (const k of KEYS) {
    const [, t, d, a, b] = FIELDS[k];
    const v = s[k];
    if (t === 'c') p[k] = isColor(v) ? v.toLowerCase() : d;
    else if (t === 'b') p[k] = typeof v === 'boolean' ? v : d;
    else if (t === 'e') p[k] = a.includes(v) ? v : d;
    else p[k] = typeof v === 'number' && isFinite(v) ? r3(Math.min(b, Math.max(a, v))) : d;
  }
  return p;
}
const same = (a, b) => KEYS.every((k) => a[k] === b[k]);

// ------------------------------------------------------------------ presets (original)
const PRESETS = [
  { id: 'pinpoint', name: 'Pinpoint', p: { lines: false, dot: true, dotSize: 4, dotShape: 'round', color: '#7ff7ff' } },
  { id: 'split', name: 'Split', p: { color: '#00ff9c', dot: false, len: 5, thick: 2, gap: 6 } },
  { id: 'needle', name: 'Needle', p: { color: '#ffffff', dot: false, len: 9, thick: 1, gap: 3, olOpacity: 0.9 } },
  { id: 'halo', name: 'Halo', p: { color: '#ffd400', lines: false, dot: true, dotSize: 2, ring: true, ringR: 9, ringThick: 1.5 } },
  { id: 'tripod', name: 'Tripod', p: { color: '#ffd400', armT: false, len: 7, gap: 3, dot: true, dotSize: 2 } },
  { id: 'xenon', name: 'Xenon', p: { color: '#ff4df0', rotation: 45, dot: false, len: 6, thick: 2, gap: 4 } },
  { id: 'compass', name: 'Compass', p: { color: '#7ff7ff', lines: false, dot: true, dotSize: 2, ring: true, ringR: 11, ringThick: 2, ringSeg: 4, ringFill: 0.45, rotation: 45 } },
  { id: 'ember', name: 'Ember', p: { color: '#ff7a00', dot: true, dotSize: 2, len: 4, thick: 3, gap: 2, dynFire: true, dynFireAmt: 5 } },
  { id: 'ghost', name: 'Ghost', p: { color: '#ffffff', opacity: 0.55, len: 8, thick: 1, gap: 0, dot: false, lineOl: false } },
  { id: 'lens', name: 'Lens', p: { color: '#2e9bff', dot: false, len: 22, thick: 1, gap: 0, ring: true, ringR: 14, ringThick: 1, olOpacity: 0.5 } },
  { id: 'chevron', name: 'Chevron', p: { color: '#00ff9c', rotation: 45, armT: false, armL: false, len: 7, thick: 2, gap: 0, dot: false } },
  { id: 'orbit', name: 'Orbit', p: { color: '#b07cff', dot: true, dotSize: 2, dotShape: 'round', len: 3, thick: 2, gap: 13, ring: true, ringR: 8, ringThick: 1.5, ringSeg: 8, ringFill: 0.55 }, level: 3 },
  { id: 'bloom', name: 'Bloom', p: { color: '#00ff9c', dot: true, dotSize: 2, len: 5, thick: 2, gap: 4, ring: true, ringR: 12, ringThick: 1, ringSeg: 12, ringFill: 0.5, dynMove: true, dynMoveAmt: 8, dynFire: true, dynFireAmt: 7 }, level: 5 },
  { id: 'monolith', name: 'Monolith', p: { color: '#ffffff', dot: false, armT: false, armL: false, armR: false, len: 10, thick: 2, gap: 2, olThick: 1.5 }, level: 8 },
].map((x) => ({ ...x, prof: sanitize(Object.assign({}, DEF, x.p)) }));

const SWATCHES = ['#7ff7ff', '#00ff9c', '#ffffff', '#ffd400', '#ff7a00', '#ff2e63', '#ff4df0', '#b07cff', '#2e9bff', '#000000'];
const CUSTOM_KEY = 'aimyard.chPresets';
const MAX_CUSTOM = 6;

// ------------------------------------------------------------------ share codes
// AY1-<base64url(JSON of non-default fields with short keys)>.<2-char checksum>
const b64e = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
function checksum(s) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1296;
  return h.toString(36).padStart(2, '0');
}
function encode(p) {
  const o = {};
  for (const k of KEYS) {
    if (p[k] === DEF[k]) continue;
    const [code, t, , opts] = FIELDS[k];
    const v = p[k];
    o[code] = t === 'c' ? v.slice(1) : t === 'b' ? (v ? 1 : 0) : t === 'e' ? opts.indexOf(v) : f2(v);
  }
  const body = b64e(JSON.stringify(o));
  return 'AY1-' + body + '.' + checksum(body);
}
function decode(str) {
  const s = String(str || '').replace(/\s+/g, '');
  if (!s) throw new Error('Paste a code first.');
  const m = /^AY1-([A-Za-z0-9_-]*)\.([0-9a-z]{2})$/.exec(s);
  if (!m) throw new Error(s.startsWith('AY') ? 'Unsupported or malformed code.' : 'Not an Aimyard crosshair code (should start with AY1-).');
  if (checksum(m[1]) !== m[2]) throw new Error('Code is damaged (checksum mismatch). Copy it again.');
  let o;
  try { o = JSON.parse(b64d(m[1])); } catch (e) { throw new Error('Code could not be decoded.'); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Code could not be decoded.');
  const p = clone(DEF);
  for (const code in o) {
    const k = BY_CODE[code];
    if (!k) throw new Error('Code contains an unknown field "' + code + '".');
    const [, t, , opts] = FIELDS[k];
    const v = o[code];
    if (t === 'c') { if (typeof v !== 'string' || !/^[0-9a-f]{6}$/i.test(v)) throw new Error('Bad color in code.'); p[k] = '#' + v; }
    else if (t === 'b') { if (v !== 0 && v !== 1) throw new Error('Bad switch value in code.'); p[k] = v === 1; }
    else if (t === 'e') { if (!opts[v]) throw new Error('Bad option in code.'); p[k] = opts[v]; }
    else { if (typeof v !== 'number' || !isFinite(v)) throw new Error('Bad number in code.'); p[k] = v; }
  }
  return sanitize(p);
}

// ------------------------------------------------------------------ SVG builder
const armTf = (a, s) => (a === 'r' ? `translate(${f2(s)} 0)` : a === 'l' ? `translate(${f2(-s)} 0)` : a === 't' ? `translate(0 ${f2(-s)})` : `translate(0 ${f2(s)})`);
const rect = (x, y, w, h) => `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}"/>`;

// Returns { html, W, ringFn, baseR }. All sizes are CSS px at scale 1, multiplied by p.scale.
function buildSVG(p, opt = {}) {
  const spread = opt.spread || 0, zoom = opt.zoom || 1;
  const k = p.scale, o = p.olThick * k;
  const t = p.thick * k, len = p.len * k, g = p.gap * k, d = p.dotSize * k;
  const rot = p.rotation % 90;
  const crisp = rot === 0;
  const parity = p.lines ? t : p.dot && p.dotShape === 'square' ? d : 2;
  const odd = Math.round(parity) % 2 === 1;
  const start = g > 0 ? g + (odd ? 0.5 : 0) : -t / 2;
  const maxSp = opt.noDyn ? 0 : ((p.dynMove ? p.dynMoveAmt : 0) + (p.dynFire ? p.dynFireAmt : 0)) * k;
  const lc = p.lineOwn ? p.lineColor : p.color, dc = p.dotOwn ? p.dotColor : p.color, gc = p.ringOwn ? p.ringColor : p.color;
  const arms = [['t', p.armT], ['b', p.armB], ['l', p.armL], ['r', p.armR]].filter((x) => x[1]).map((x) => x[0]);
  const olAttr = `fill="${p.olColor}" opacity="${p.olOpacity}"`;
  const ringR = p.ringR * k, rt = p.ringThick * k;

  // extent (radius from center) for the viewBox
  let ext0 = 1;
  if (p.lines && arms.length) ext0 = Math.max(ext0, Math.hypot(Math.max(start, 0) + len + o, t / 2 + o));
  if (p.dot) ext0 = Math.max(ext0, (d / 2 + o) * (p.dotShape === 'square' ? Math.SQRT2 : 1));
  if (p.ring) ext0 = Math.max(ext0, ringR + rt / 2 + o);
  let ext = ext0;
  if (p.lines && arms.length) ext = Math.max(ext, Math.hypot(Math.max(start, 0) + len + o + maxSp, t / 2 + o));
  if (p.ring) ext = Math.max(ext, ringR + rt / 2 + o + (p.dynRing ? maxSp : 0));
  const rrR = ext0 + 2.5 * k + 1;
  if (p.rr === 'ring' && !opt.noRR) ext = Math.max(ext, rrR + 1.5 * k);
  let W = 2 * Math.ceil(ext + 1);
  if (crisp && odd) W += 1;

  const parts = [];
  // ring
  let ringFn = null;
  if (p.ring) {
    const n = p.ringSeg >= 2 ? Math.round(p.ringSeg) : 0;
    const arcs = (r, extra) => {
      let s = '';
      const span = (Math.PI * 2 / n) * p.ringFill;
      for (let i = 0; i < n; i++) {
        const c = -Math.PI / 2 + i * Math.PI * 2 / n;
        const a0 = c - span / 2 - extra / r, a1 = c + span / 2 + extra / r;
        s += `M${f2(Math.cos(a0) * r)} ${f2(Math.sin(a0) * r)}A${f2(r)} ${f2(r)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${f2(Math.cos(a1) * r)} ${f2(Math.sin(a1) * r)}`;
      }
      return s;
    };
    ringFn = (r) => {
      r = Math.max(0.5, r);
      let s = '';
      if (n) {
        if (p.ringOl) s += `<path d="${arcs(r, o)}" fill="none" stroke="${p.olColor}" stroke-opacity="${p.olOpacity}" stroke-width="${f2(rt + 2 * o)}"/>`;
        s += `<path class="cols" d="${arcs(r, 0)}" fill="none" stroke="${gc}" stroke-width="${f2(rt)}"/>`;
      } else {
        if (p.ringOl) s += `<circle r="${f2(r)}" fill="none" stroke="${p.olColor}" stroke-opacity="${p.olOpacity}" stroke-width="${f2(rt + 2 * o)}"/>`;
        s += `<circle class="cols" r="${f2(r)}" fill="none" stroke="${gc}" stroke-width="${f2(rt)}"/>`;
      }
      return s;
    };
    parts.push(`<g opacity="${p.ringOpacity}" shape-rendering="geometricPrecision"><g data-ring="1">${ringFn(ringR + (p.dynRing ? spread : 0))}</g></g>`);
  }
  // lines
  if (p.lines && arms.length) {
    const armRect = (a, e) => {
      if (a === 'r') return rect(start - e, -t / 2 - e, len + 2 * e, t + 2 * e);
      if (a === 'l') return rect(-start - len - e, -t / 2 - e, len + 2 * e, t + 2 * e);
      if (a === 't') return rect(-t / 2 - e, -start - len - e, t + 2 * e, len + 2 * e);
      return rect(-t / 2 - e, start - e, t + 2 * e, len + 2 * e);
    };
    const armG = (a, e) => `<g data-arm="${a}" transform="${armTf(a, spread)}">${armRect(a, e)}</g>`;
    let s = `<g opacity="${p.lineOpacity}">`;
    if (p.lineOl) s += `<g ${olAttr}>${arms.map((a) => armG(a, o)).join('')}</g>`;
    s += `<g class="colf" fill="${lc}">${arms.map((a) => armG(a, 0)).join('')}</g></g>`;
    parts.push(s);
  }
  // dot
  if (p.dot) {
    let s = `<g opacity="${p.dotOpacity}">`;
    if (p.dotShape === 'round') {
      if (p.dotOl) s += `<circle r="${f2(d / 2 + o)}" ${olAttr} shape-rendering="geometricPrecision"/>`;
      s += `<circle class="colf" r="${f2(d / 2)}" fill="${dc}" shape-rendering="geometricPrecision"/>`;
    } else {
      if (p.dotOl) s += `<g ${olAttr}>${rect(-d / 2 - o, -d / 2 - o, d + 2 * o, d + 2 * o)}</g>`;
      s += `<g class="colf" fill="${dc}">${rect(-d / 2, -d / 2, d, d)}</g>`;
    }
    parts.push(s + '</g>');
  }
  let body = rot ? `<g transform="rotate(${rot})">${parts.join('')}</g>` : parts.join('');
  if (p.rr === 'ring' && !opt.noRR) body += `<circle class="rrRing" r="${f2(rrR)}" fill="none" stroke="${p.rrColor}" stroke-width="${f2(1.5 * k)}" shape-rendering="geometricPrecision"/>`;
  const px = f2(W * zoom);
  const html = `<svg xmlns="http://www.w3.org/2000/svg" class="chsvg rr-${p.rr}" width="${px}" height="${px}" viewBox="${-W / 2} ${-W / 2} ${W} ${W}" shape-rendering="${crisp ? 'crispEdges' : 'geometricPrecision'}" style="--chrr:${p.rrColor}"><g opacity="${p.opacity}">${body}</g></svg>`;
  return { html, W, ringFn, baseR: ringR };
}

// A live crosshair rendered into a host element.
class Xhair {
  constructor(host) { this.host = host; this.p = null; this.spread = 0; this.rr = false; this.flashT = 0; this.flashColor = ''; this.zoom = 1; }
  set(p, zoom = this.zoom) {
    this.p = p; this.zoom = zoom;
    const b = buildSVG(p, { spread: this.spread * p.scale, zoom });
    this.host.innerHTML = b.html;
    this.svg = this.host.firstElementChild;
    this.arms = Array.from(this.svg.querySelectorAll('[data-arm]'));
    this.ringEl = this.svg.querySelector('[data-ring]');
    this.ringFn = b.ringFn; this.baseR = b.baseR;
    this.svg.classList.toggle('rrOn', this.rr);
    if (this.flashT > 0) { this.svg.style.setProperty('--chf', this.flashColor); this.svg.classList.add('chflash'); }
  }
  // s in unscaled px; cheap attribute patch
  setSpread(s) {
    if (!this.p || s === this.spread || (s !== 0 && Math.abs(s - this.spread) < 0.03)) return;
    this.spread = s;
    const v = s * this.p.scale;
    for (const el of this.arms) el.setAttribute('transform', armTf(el.dataset.arm, v));
    if (this.ringEl && this.p.dynRing) this.ringEl.innerHTML = this.ringFn(this.baseR + v);
  }
  setRR(on) { if (on === this.rr) return; this.rr = on; if (this.svg) this.svg.classList.toggle('rrOn', on); }
  flash(color, dur) {
    this.flashT = dur; this.flashColor = color;
    if (this.svg) { this.svg.style.setProperty('--chf', color); this.svg.classList.add('chflash'); }
  }
  tick(dt) {
    if (this.flashT <= 0) return;
    this.flashT -= dt;
    if (this.flashT <= 0 && this.svg) this.svg.classList.remove('chflash');
  }
}

// ------------------------------------------------------------------ module
export function init(ctx) {
  const { S } = ctx;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'crosshair.css';
  document.head.appendChild(link);

  // ---- settings + migration of the old flat keys (chStyle/chColor/chSize/chThick/chGap/chOutline)
  const hadProfile = 'chBeam' in S;
  ctx.addDefaults({ chBeam: clone(DEF), chRail: clone(DEF), chSplitRail: false, chBg: 'grey', chZoom: 3 });
  if (!hadProfile) {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem('aimyard.settings') || '{}') || {}; } catch (e) { raw = {}; }
    const OLD = { chStyle: 'cross', chColor: '#7ff7ff', chSize: 9, chThick: 2, chGap: 0, chOutline: true };
    const changed = Object.keys(OLD).some((key) => key in raw && raw[key] !== OLD[key]);
    if (changed) S.chBeam = migrate(Object.assign({}, OLD, raw));
  }
  S.chBeam = sanitize(S.chBeam);
  S.chRail = sanitize(S.chRail);
  if (!['dark', 'light', 'grey', 'checker'].includes(S.chBg)) S.chBg = 'grey';
  S.chZoom = Math.min(4, Math.max(1, Math.round(+S.chZoom || 3)));

  function migrate(o) {
    const p = clone(DEF);
    const s = +o.chSize || 9, t = +o.chThick || 2, g = +o.chGap || 0;
    p.color = isColor(o.chColor) ? o.chColor : DEF.color;
    p.dotOl = p.lineOl = p.ringOl = o.chOutline !== false;
    p.olThick = 1; p.olColor = '#000000'; p.olOpacity = 0.75;
    p.len = s; p.thick = t; p.gap = g; p.dot = false;
    switch (o.chStyle) {
      case 'crossdot': p.dot = true; p.dotSize = t; break;
      case 'tee': p.armT = false; break;
      case 'dot': p.lines = false; p.dot = true; p.dotSize = t * 2; break;
      case 'circle': p.lines = false; p.ring = true; p.ringR = Math.max(2, s * 0.8 + g); p.ringThick = t; break;
      case 'circledot': p.lines = false; p.ring = true; p.ringR = Math.max(2, s * 0.8 + g); p.ringThick = t; p.dot = true; p.dotSize = t; break;
      default: break; // 'cross'
    }
    return sanitize(p);
  }

  let saveTimer = 0;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => ctx.saveSettings(), 200); };
  const profileFor = (weapon) => (S.chSplitRail && weapon === 'rail' ? S.chRail : S.chBeam);

  // unlockable presets (progression decides; with no progression module everything is open)
  for (const pr of PRESETS) if (pr.level) ctx.unlockables.push({ id: 'ch_' + pr.id, kind: 'crosshair', name: pr.name + ' crosshair', level: pr.level });
  const locked = (pr) => !!(pr.level && ctx.progress && ctx.progress.isUnlocked && !ctx.progress.isUnlocked('ch_' + pr.id));

  // ---- in-game crosshair
  const game = new Xhair(document.getElementById('crosshair'));
  let gameSlot = 'beam', moveSp = 0, fireSp = 0, fireHold = 0;
  const applyGame = () => { gameSlot = S.chSplitRail && ctx.player.weapon === 'rail' ? 'rail' : 'beam'; game.set(gameSlot === 'rail' ? S.chRail : S.chBeam, 1); };
  applyGame();

  const both = (ev, fn) => { ctx.on(ev, fn); ctx.on('r:' + ev, fn); }; // r: = shown again by a replay
  both('shot', (e) => {
    const p = profileFor(e && e.weapon);
    if (!p.dynFire) return;
    if (e.weapon === 'rail') fireSp = p.dynFireAmt;
    else fireHold = 0.26; // beam emits 'shot' every 4 ticks while held
  });
  both('hit', (e) => {
    const p = profileFor(e && e.weapon);
    if (p.hitFlash) game.flash(e && e.headshot ? p.headColor : p.hitColor, p.hitTime);
  });
  ctx.on('frame', (dt, now, state) => {
    if (state !== 'play' && state !== 'replay') { game.tick(dt); return; }
    const pl = ctx.player;
    const slotNow = S.chSplitRail && pl.weapon === 'rail' ? 'rail' : 'beam';
    if (slotNow !== gameSlot) applyGame();
    const p = game.p;
    game.tick(dt);
    game.setRR(p.rr !== 'off' && pl.weapon === 'rail' && pl.railCd <= 0 && pl.hp > 0);
    if (p.dynMove || p.dynFire) {
      const max = ctx.constants.MAXSPEED || 10;
      const tgt = p.dynMove ? Math.min(1, Math.hypot(pl.vel.x, pl.vel.z) / max) * p.dynMoveAmt : 0;
      moveSp += (tgt - moveSp) * Math.min(1, dt * p.dynRecover * 1.5);
      if (fireHold > 0) { fireHold -= dt; fireSp += (p.dynFireAmt * 0.75 - fireSp) * Math.min(1, dt * 14); }
      else fireSp *= Math.exp(-p.dynRecover * dt);
      if (!p.dynFire) fireSp = 0;
      const tot = moveSp + fireSp;
      game.setSpread(tot < 0.05 ? 0 : tot);
    } else if (game.spread) { moveSp = fireSp = 0; game.setSpread(0); }
  });

  // ------------------------------------------------------------------ editor UI
  const tab = ctx.ui.tab('tCross');
  if (!tab) return;
  let slot = 'beam';
  const ed = () => (slot === 'rail' ? S.chRail : S.chBeam);
  const setEd = (p) => { if (slot === 'rail') S.chRail = p; else S.chBeam = p; };

  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const a in attrs) {
      const v = attrs[a];
      if (a === 'class') el.className = v;
      else if (a === 'text') el.textContent = v;
      else if (a.startsWith('on')) el.addEventListener(a.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(a, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return el;
  };

  const syncers = [];
  let refreshAll = () => {};
  function changed() {
    save();
    ctx.emit('setting', slot === 'rail' ? 'chRail' : 'chBeam', ed());
    refreshAll();
  }
  const set = (key, v) => { ed()[key] = v; changed(); };

  // ---- left column: preview
  const prevBox = h('div', { class: 'chx-prev bg-' + S.chBg, id: 'chPrevBox', title: 'Tap to test a shot + hit' });
  const prevHost = h('div', { class: 'chx-prevhost' });
  const prevTag = h('div', { class: 'chx-tag' });
  prevBox.append(prevHost, prevTag);
  const prev = new Xhair(prevHost);
  const demo = { fire: 0, move: false, t: 0, raf: 0, last: 0 };

  const bgBtns = ['dark', 'light', 'grey', 'checker'].map((bg) => h('button', {
    class: 'chx-bgb bg-' + bg, title: bg + ' backdrop', 'aria-label': bg + ' backdrop', 'data-bg': bg,
    onclick: () => { S.chBg = bg; save(); prevBox.className = 'chx-prev bg-' + bg; bgBtns.forEach((b) => b.classList.toggle('sel', b.dataset.bg === bg)); },
  }));
  bgBtns.forEach((b) => b.classList.toggle('sel', b.dataset.bg === S.chBg));
  const zoomOut = h('output', { class: 'chx-zoomv' });
  const setZoom = (z) => { S.chZoom = Math.min(4, Math.max(1, z)); save(); renderPreview(); };
  const zoomRow = h('div', { class: 'chx-zoom' },
    h('button', { class: 'sm', 'data-zoom': '-', onclick: () => setZoom(S.chZoom - 1), 'aria-label': 'zoom out' }, '−'),
    zoomOut,
    h('button', { class: 'sm', 'data-zoom': '+', onclick: () => setZoom(S.chZoom + 1), 'aria-label': 'zoom in' }, '+'));

  const loop = (ts) => {
    const dt = Math.min(0.05, demo.last ? (ts - demo.last) / 1000 : 0.016); demo.last = ts;
    const p = ed();
    demo.t += dt;
    demo.fire *= Math.exp(-p.dynRecover * dt);
    const mv = demo.move ? (0.5 - 0.5 * Math.cos(demo.t * 2.2)) * (p.dynMove ? p.dynMoveAmt : 6) : 0;
    prev.setSpread(mv + demo.fire < 0.05 ? 0 : mv + demo.fire);
    prev.tick(dt);
    const visible = !tab.classList.contains('hidden') && !document.getElementById('menu').classList.contains('hidden');
    if (visible && (demo.move || demo.fire > 0.02 || prev.flashT > 0)) demo.raf = requestAnimationFrame(loop);
    else { demo.raf = 0; demo.last = 0; if (!visible) { demo.move = false; bMove.classList.remove('sel'); } if (!demo.move) { demo.fire = 0; prev.setSpread(0); } }
  };
  const kick = () => { if (!demo.raf) { demo.last = 0; demo.raf = requestAnimationFrame(loop); } };
  const testBtn = (label, fn) => h('button', { class: 'sm', 'data-test': label.toLowerCase(), onclick: fn }, label);
  const bMove = testBtn('SPREAD', () => { demo.move = !demo.move; demo.t = 0; bMove.classList.toggle('sel', demo.move); kick(); });
  const bReady = testBtn('READY', () => { prev.setRR(!prev.rr); bReady.classList.toggle('sel', prev.rr); });
  const testRow = h('div', { class: 'chx-row' },
    testBtn('HIT', () => { const p = ed(); prev.flash(p.hitColor, Math.max(0.25, p.hitTime)); kick(); }),
    testBtn('HEAD', () => { const p = ed(); prev.flash(p.headColor, Math.max(0.25, p.hitTime)); kick(); }),
    bMove, bReady);
  prevBox.addEventListener('pointerdown', () => {
    const p = ed();
    demo.fire = p.dynFire ? p.dynFireAmt : 0;
    if (p.hitFlash) prev.flash(p.hitColor, Math.max(0.2, p.hitTime));
    kick();
  });

  const slotBeam = h('button', { class: 'sm', 'data-slot': 'beam', onclick: () => setSlot('beam') }, 'BEAM');
  const slotRail = h('button', { class: 'sm', 'data-slot': 'rail', onclick: () => setSlot('rail') }, 'RAIL');
  const splitChk = h('input', { type: 'checkbox', id: 'chSplit' });
  splitChk.checked = !!S.chSplitRail;
  splitChk.addEventListener('input', () => {
    S.chSplitRail = splitChk.checked;
    // first time: start the rail profile from the beam one
    if (S.chSplitRail && same(S.chRail, DEF) && !same(S.chBeam, DEF)) S.chRail = clone(S.chBeam);
    save(); ctx.emit('setting', 'chSplitRail', S.chSplitRail);
    setSlot(S.chSplitRail ? 'rail' : 'beam');
  });
  function setSlot(s) {
    slot = s === 'rail' && S.chSplitRail ? 'rail' : 'beam';
    refreshAll();
  }
  const resetBtn = h('button', { class: 'sm chx-reset', id: 'chReset', onclick: () => {
    if (resetBtn.dataset.armed !== '1') {
      resetBtn.dataset.armed = '1'; resetBtn.textContent = 'TAP AGAIN TO RESET';
      setTimeout(() => { resetBtn.dataset.armed = ''; refreshAll(); }, 2500);
      return;
    }
    resetBtn.dataset.armed = '';
    setEd(clone(DEF)); changed();
    ctx.ui.toast('Crosshair reset');
  } }, 'RESET');

  const left = h('div', { class: 'chx-left' },
    prevBox,
    h('div', { class: 'chx-row' }, ...bgBtns, h('span', { class: 'chx-sp' }), zoomRow),
    testRow,
    h('div', { class: 'chx-row' }, h('span', { class: 'chx-mini', text: 'EDIT' }), slotBeam, slotRail),
    h('label', { class: 'chx-check' }, splitChk, ' Separate rail crosshair'),
    resetBtn);

  // ---- right column: controls
  const right = h('div', { class: 'chx-right' });

  // presets
  const presetGrid = h('div', { class: 'chx-presets', id: 'chPresets' });
  const customGrid = h('div', { class: 'chx-presets', id: 'chCustom' });
  const presetBtns = [];
  const miniPreview = (p) => {
    const b = buildSVG(p, { noDyn: true, noRR: true });
    const z = Math.max(1, Math.min(2, Math.floor(46 / b.W * 2) / 2));
    return buildSVG(p, { noDyn: true, noRR: true, zoom: z }).html;
  };
  for (const pr of PRESETS) {
    const pv = h('div', { class: 'pv' }); pv.innerHTML = miniPreview(pr.prof);
    const btn = h('button', { class: 'chx-pre', 'data-preset': pr.id, onclick: () => {
      if (locked(pr)) { ctx.ui.toast('🔒 ' + pr.name + ' unlocks at level ' + pr.level); return; }
      setEd(clone(pr.prof)); changed();
    } }, pv, h('span', { text: pr.name }));
    btn._prof = pr.prof; btn._pr = pr;
    presetBtns.push(btn); presetGrid.appendChild(btn);
  }
  const loadCustom = () => {
    try {
      const a = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
      return Array.isArray(a) ? a.filter((x) => x && typeof x.name === 'string').slice(0, MAX_CUSTOM).map((x) => ({ name: x.name.slice(0, 16), p: sanitize(x.p) })) : [];
    } catch (e) { return []; }
  };
  const custom = loadCustom();
  const storeCustom = () => { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom)); } catch (e) { /* storage full */ } };
  const nameIn = h('input', { type: 'text', class: 'chx-text', maxlength: '16', placeholder: 'Preset name', id: 'chPresetName' });
  const saveMsg = h('span', { class: 'chx-msg', id: 'chSaveMsg' });
  const savePreset = () => {
    const name = nameIn.value.trim() || 'Custom ' + (custom.length + 1);
    if (custom.length >= MAX_CUSTOM) { saveMsg.textContent = 'All ' + MAX_CUSTOM + ' slots used. Delete one first.'; saveMsg.className = 'chx-msg err'; return; }
    custom.push({ name, p: clone(ed()) }); storeCustom(); nameIn.value = '';
    saveMsg.textContent = 'Saved "' + name + '"'; saveMsg.className = 'chx-msg ok';
    renderCustom(); markPresets();
  };
  function renderCustom() {
    customGrid.textContent = '';
    custom.forEach((c, i) => {
      const pv = h('div', { class: 'pv' }); pv.innerHTML = miniPreview(c.p);
      const del = h('span', { class: 'chx-del', role: 'button', 'aria-label': 'delete ' + c.name, 'data-del': i, text: '✕', onclick: (e) => {
        e.stopPropagation();
        if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = '?'; setTimeout(() => { del.dataset.armed = ''; del.textContent = '✕'; }, 2000); return; }
        custom.splice(i, 1); storeCustom(); renderCustom(); markPresets();
        saveMsg.textContent = 'Deleted "' + c.name + '"'; saveMsg.className = 'chx-msg';
      } });
      const btn = h('button', { class: 'chx-pre custom', 'data-custom': i, onclick: () => { setEd(clone(c.p)); changed(); } }, pv, h('span', { text: c.name }), del);
      btn._prof = c.p;
      customGrid.appendChild(btn);
    });
    if (!custom.length) customGrid.appendChild(h('p', { class: 'chx-empty', text: 'No saved presets yet (up to ' + MAX_CUSTOM + ').' }));
  }
  function markPresets() {
    const p = ed();
    for (const b of presetBtns) {
      b.classList.toggle('sel', same(b._prof, p));
      const lk = locked(b._pr);
      b.classList.toggle('locked', lk);
      b.title = lk ? 'Unlocks at level ' + b._pr.level : b._pr.name;
    }
    for (const b of customGrid.querySelectorAll('.chx-pre')) b.classList.toggle('sel', same(b._prof, p));
  }
  right.append(
    h('p', { class: 'label full chx-h', text: 'Presets' }), presetGrid,
    h('p', { class: 'label full chx-h', text: 'My presets' }), customGrid,
    h('div', { class: 'chx-row chx-saverow' }, nameIn, h('button', { class: 'sm', id: 'chSavePreset', onclick: savePreset }, 'SAVE CURRENT')),
    saveMsg);
  renderCustom();

  // control factories (all bind to the profile being edited)
  const fmtNum = (v) => String(+(+v).toFixed(2));
  function range(label, key, min, max, step, fmt = fmtNum) {
    const inp = h('input', { type: 'range', min, max, step, 'data-key': key });
    const out = h('output');
    inp.addEventListener('input', () => set(key, parseFloat(inp.value)));
    syncers.push(() => { inp.value = ed()[key]; out.textContent = fmt(ed()[key]); });
    return h('label', {}, h('span', { text: label }), inp, out);
  }
  function check(label, key) {
    const inp = h('input', { type: 'checkbox', 'data-key': key });
    inp.addEventListener('input', () => set(key, inp.checked));
    syncers.push(() => { inp.checked = !!ed()[key]; });
    return h('label', {}, h('span', { text: label }), inp);
  }
  function color(label, key, ownKey) {
    const inp = h('input', { type: 'color', 'data-key': key });
    inp.addEventListener('input', () => { const p = ed(); p[key] = inp.value.toLowerCase(); if (ownKey) p[ownKey] = true; changed(); });
    let own = null;
    if (ownKey) {
      own = h('input', { type: 'checkbox', 'data-key': ownKey, title: 'Use own color instead of the main color' });
      own.addEventListener('input', () => set(ownKey, own.checked));
    }
    syncers.push(() => {
      const p = ed();
      inp.value = ownKey && !p[ownKey] ? p.color : p[key];
      if (own) { own.checked = p[ownKey]; inp.classList.toggle('linked', !p[ownKey]); }
    });
    return h('label', {}, h('span', { text: label }), h('span', { class: 'chx-colpair' }, own, inp));
  }
  function seg(label, key, opts, names) {
    const btns = opts.map((v, i) => h('button', { class: 'sm', 'data-key': key, 'data-val': v, onclick: (e) => { e.preventDefault(); set(key, v); } }, names ? names[i] : v));
    syncers.push(() => btns.forEach((b) => b.classList.toggle('sel', ed()[key] === b.dataset.val)));
    return h('label', {}, h('span', { text: label }), h('span', { class: 'chx-seg' }, btns));
  }
  function section(title, toggleKey, items) {
    const grid = h('div', { class: 'settings chx-grid' }, items);
    const head = h('div', { class: 'chx-sech' }, h('p', { class: 'label full', text: title }));
    if (toggleKey) {
      const tg = h('input', { type: 'checkbox', 'data-key': toggleKey, 'aria-label': 'show ' + title });
      tg.addEventListener('input', () => set(toggleKey, tg.checked));
      syncers.push(() => { tg.checked = !!ed()[toggleKey]; grid.classList.toggle('dim', !ed()[toggleKey]); });
      head.appendChild(h('label', { class: 'chx-check' }, tg, ' on'));
    }
    return h('div', { class: 'chx-sec' }, head, grid);
  }

  // main color swatches
  const swatchRow = h('div', { class: 'chx-swatches' }, SWATCHES.map((c) => h('button', {
    class: 'chx-sw', style: 'background:' + c, title: c, 'aria-label': 'color ' + c, 'data-swatch': c,
    onclick: (e) => { e.preventDefault(); set('color', c); },
  })));
  syncers.push(() => swatchRow.querySelectorAll('.chx-sw').forEach((b) => b.classList.toggle('sel', b.dataset.swatch === ed().color)));

  // arms toggle row
  const armDefs = [['armT', '▲', 'top'], ['armB', '▼', 'bottom'], ['armL', '◀', 'left'], ['armR', '▶', 'right']];
  const armBtns = armDefs.map(([key, sym, nm]) => h('button', { class: 'sm', 'data-key': key, 'aria-label': nm + ' arm', onclick: (e) => { e.preventDefault(); set(key, !ed()[key]); } }, sym));
  const teeBtn = h('button', { class: 'sm', 'data-key': 'tee', title: 'T-style (no top arm)', onclick: (e) => {
    e.preventDefault(); const p = ed(); const isT = !p.armT && p.armB && p.armL && p.armR;
    p.armT = isT; p.armB = p.armL = p.armR = true; changed();
  } }, 'T-STYLE');
  syncers.push(() => {
    const p = ed();
    armDefs.forEach(([key], i) => armBtns[i].classList.toggle('sel', !!p[key]));
    teeBtn.classList.toggle('sel', !p.armT && p.armB && p.armL && p.armR);
  });
  const armsLabel = h('label', { class: 'chx-wide' }, h('span', { text: 'Arms' }), h('span', { class: 'chx-seg' }, armBtns, teeBtn));

  right.append(
    section('Main', null, [
      color('Color', 'color'),
      range('Opacity', 'opacity', 0.1, 1, 0.05),
      swatchRow,
      range('Rotation °', 'rotation', 0, 90, 1),
      range('Scale', 'scale', 0.5, 3, 0.05),
    ]),
    section('Outline', null, [
      range('Thickness', 'olThick', 0.5, 3, 0.5),
      range('Opacity', 'olOpacity', 0, 1, 0.05),
      color('Color', 'olColor'),
      h('p', { class: 'chx-note', text: 'Switch it per part below.' }),
    ]),
    section('Center dot', 'dot', [
      range('Size', 'dotSize', 1, 12, 0.5),
      seg('Shape', 'dotShape', ['square', 'round'], ['■', '●']),
      range('Opacity', 'dotOpacity', 0.1, 1, 0.05),
      color('Own color', 'dotColor', 'dotOwn'),
      check('Outline', 'dotOl'),
    ]),
    section('Lines', 'lines', [
      range('Length', 'len', 1, 30, 0.5),
      range('Thickness', 'thick', 1, 8, 0.5),
      range('Gap', 'gap', 0, 24, 0.5),
      range('Opacity', 'lineOpacity', 0.1, 1, 0.05),
      armsLabel,
      color('Own color', 'lineColor', 'lineOwn'),
      check('Outline', 'lineOl'),
    ]),
    section('Ring', 'ring', [
      range('Radius', 'ringR', 2, 40, 0.5),
      range('Thickness', 'ringThick', 0.5, 6, 0.5),
      range('Segments', 'ringSeg', 0, 16, 1, (v) => (v < 2 ? 'solid' : String(v))),
      range('Seg. fill', 'ringFill', 0.15, 0.9, 0.05, (v) => Math.round(v * 100) + '%'),
      range('Opacity', 'ringOpacity', 0.1, 1, 0.05),
      color('Own color', 'ringColor', 'ringOwn'),
      check('Outline', 'ringOl'),
    ]),
    section('Dynamic spread', null, [
      check('Spread when moving', 'dynMove'),
      range('Move amount', 'dynMoveAmt', 0, 20, 0.5),
      check('Spread when firing', 'dynFire'),
      range('Fire amount', 'dynFireAmt', 0, 20, 0.5),
      range('Recovery', 'dynRecover', 1, 20, 0.5),
      check('Ring follows spread', 'dynRing'),
    ]),
    section('Hit feedback', null, [
      check('Flash on hit', 'hitFlash'),
      range('Flash (s)', 'hitTime', 0.04, 0.5, 0.01, (v) => (+v).toFixed(2)),
      color('Hit color', 'hitColor'),
      color('Headshot color', 'headColor'),
      seg('Rail ready', 'rr', ['off', 'ring', 'tint', 'glow']),
      color('Ready color', 'rrColor'),
    ]),
  );

  // share codes
  const codeOut = h('input', { type: 'text', class: 'chx-text chx-code', readonly: true, id: 'chCodeOut', 'aria-label': 'share code' });
  const codeIn = h('input', { type: 'text', class: 'chx-text chx-code', id: 'chCodeIn', placeholder: 'Paste a code (AY1-…)', 'aria-label': 'import code', autocomplete: 'off', spellcheck: 'false' });
  const codeMsg = h('div', { class: 'chx-msg', id: 'chCodeMsg' });
  const copyBtn = h('button', { class: 'sm', id: 'chCopy', onclick: async () => {
    const txt = codeOut.value; let ok = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); ok = true; } } catch (e) { ok = false; }
    if (!ok) { try { codeOut.focus(); codeOut.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; } }
    codeMsg.textContent = ok ? 'Code copied.' : 'Select the code and copy it manually.'; codeMsg.className = 'chx-msg ' + (ok ? 'ok' : '');
  } }, 'COPY');
  const importBtn = h('button', { class: 'sm', id: 'chImport', onclick: () => {
    try {
      const p = decode(codeIn.value);
      setEd(p); changed();
      codeMsg.textContent = 'Imported into the ' + (S.chSplitRail ? slot.toUpperCase() + ' ' : '') + 'crosshair.'; codeMsg.className = 'chx-msg ok';
    } catch (e) { codeMsg.textContent = e.message; codeMsg.className = 'chx-msg err'; }
  } }, 'IMPORT');
  codeOut.addEventListener('focus', () => codeOut.select());
  right.append(
    h('div', { class: 'chx-sec' }, h('p', { class: 'label full', text: 'Share code' }),
      h('div', { class: 'chx-row' }, codeOut, copyBtn),
      h('div', { class: 'chx-row' }, codeIn, importBtn),
      codeMsg));

  tab.textContent = '';
  tab.appendChild(h('div', { class: 'chx' }, left, right));

  function renderPreview() {
    prev.set(ed(), S.chZoom);
    zoomOut.textContent = S.chZoom + '×';
    prevTag.textContent = (S.chSplitRail ? slot.toUpperCase() : 'ALL WEAPONS') + ' · ' + S.chZoom + '×';
  }
  refreshAll = () => {
    renderPreview();
    for (const s of syncers) s();
    slotBeam.classList.toggle('sel', slot === 'beam');
    slotRail.classList.toggle('sel', slot === 'rail');
    slotRail.disabled = !S.chSplitRail;
    slotBeam.textContent = S.chSplitRail ? 'BEAM' : 'ALL';
    if (resetBtn.dataset.armed !== '1') resetBtn.textContent = 'RESET ' + (S.chSplitRail ? slot.toUpperCase() : 'CROSSHAIR');
    codeOut.value = encode(ed());
    markPresets();
    applyGame();
  };
  refreshAll();
  ctx.on('tabOpen', (id) => { if (id === 'tCross') { markPresets(); renderPreview(); } });

  // test hook
  window.__aimyardCrosshair = { encode, decode, sanitize, PRESETS, DEF, buildSVG, game, getSlot: () => slot, setSlot, profile: ed };
}
