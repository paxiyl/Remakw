// Replay -> video file. Runs after the match, picture by picture, as fast or slow as the
// phone can: a slow phone makes the video later, not worse. Every picture is exactly
// 1 / fps apart, whatever the game ran at.
//
// In the app the pictures go straight from the native engine into the phone's video encoder
// (VideoOut.java) and end up as MP4 in Movies/Aimyard. In a browser MediaRecorder is used.
//
// The HUD of the game is part of the page, not of the 3D picture, so the video draws its own
// copy of it: small text pictures on flat rectangles in front of the camera.
import { C, F, EV, WAVES, HZ, CORE } from './replaycore.js';

const RATE = 44100;
export function videoSize(res, wide) {
  const h = res === 720 ? 720 : 1080, a = wide ? 16 / 9 : Math.max(1.2, Math.min(2.4, innerWidth / innerHeight));
  return { w: wide && h === 1080 ? 1920 : Math.round(h * a / 16) * 16, h };
}
const FONT = '"Roboto Condensed", "Arial Narrow", Roboto, system-ui, sans-serif';

// ------------------------------------------------------------------ the HUD of the video
export function createHud(ctx, W, H) {
  const { THREE, S, camera } = ctx, k = H / innerHeight, ui = Math.max(0.8, Math.min(1.6, +S.uiScale || 1)) * k; // css pixels -> video pixels
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, W, H, 0, -1, 1), quad = new THREE.PlaneGeometry(1, 1), items = new Map(); let order = 0;
  const wrap = (m) => { m.frustumCulled = false; m.matrixAutoUpdate = true; m.renderOrder = order++; scene.add(m); return m; };
  const mat = (o) => new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }, o));
  // a picture made with 2D drawing, only redrawn when `key` changes
  function pic(id, key, w, h, paint) {
    let it = items.get(id);
    if (!it) { it = { key: null, m: wrap(new THREE.Mesh(quad, mat({}))), c: document.createElement('canvas') }; it.c.inMemory = true; it.m.visible = false; items.set(id, it); }
    it.used = true;
    if (it.key !== key) {
      it.key = key; const c = it.c; it.w = c.width = Math.max(2, Math.ceil(w)); it.h = c.height = Math.max(2, Math.ceil(h));
      const g = c.getContext('2d', { willReadFrequently: true }); paint(g, it.w, it.h);
      if (it.m.material.map) it.m.material.map.dispose();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; it.m.material.map = t; it.m.material.needsUpdate = true;
    }
    return it;
  }
  // x, y: top left corner in video pixels
  const place = (it, x, y, a = 1, sx = 1, sy = sx) => { const m = it.m; m.visible = a > 0.004; m.material.opacity = a; m.scale.set(it.w * sx, it.h * sy, 1); m.position.set(Math.round(x) + it.w * sx / 2, H - Math.round(y) - it.h * sy / 2, 0); };
  const font = (px, w = 700, it = '') => `${it} ${w} ${px}px ${FONT}`;
  const mc = document.createElement('canvas').getContext('2d'), widths = new Map(), width = (f, t) => { const q = f + t; let w = widths.get(q); if (w === undefined) { mc.font = f; w = mc.measureText(t).width; if (widths.size > 2000) widths.clear(); widths.set(q, w); } return w; };
  // one line made of parts [{ t, f (font), c (colour), gap, up }], with the soft dark edge of the game's HUD
  function line(id, parts, h, blur, x, y, align = 0, alpha = 1) {
    let w = 0; for (const p of parts) { p.x = w; w += width(p.f, p.t) + (p.gap || 0); } const pad = blur * 2;
    const it = pic(id, parts.map((p) => p.t + p.c + p.f).join('|'), w + pad * 2, h + pad * 2, (g) => {
      g.textBaseline = 'alphabetic'; g.shadowColor = '#000'; g.shadowBlur = blur;
      for (let n = 0; n < 2; n++) for (const p of parts) { g.font = p.f; g.fillStyle = p.c; g.fillText(p.t, pad + p.x, pad + h * 0.8); }
    });
    place(it, x - pad - (align === 0.5 ? w / 2 : align === 1 ? w : 0), y - pad, alpha); return it;
  }
  const solid = (id, color, op) => { let it = items.get(id); if (!it) { it = { m: wrap(new THREE.Mesh(quad, mat({ color, opacity: op }))), w: 1, h: 1 }; items.set(id, it); } it.used = true; return it; };
  const rect = (id, color, op, x, y, w, h) => { const it = solid(id, color, op), m = it.m; m.visible = w > 0.5; m.material.opacity = op; m.scale.set(w, h, 1); m.position.set(x + w / 2, H - y - h / 2, 0); };

  // ---- crosshair: the game's own SVG, drawn by hand. As an <img> every new spread had to wait for the browser to decode it.
  function drawSvg(g, el, st, W) { // st: inherited { fill, stroke, line, crisp }; W: size of the layer for groups that are not opaque
    const at = (n) => el.getAttribute(n), cl = el.classList, css = st.css; if (cl.contains('rrRing') && !css.rr) return;
    st = { ...st }; const paint = (n, k) => { const v = at(n); if (v !== null) st[k] = v; }; paint('fill', 'fill'); paint('stroke', 'stroke'); paint('stroke-width', 'line'); paint('shape-rendering', 'crisp');
    if (css.flash) { if (cl.contains('colf')) st.fill = css.flash; if (cl.contains('cols')) st.stroke = css.flash; } else if (css.tint) { if (cl.contains('colf')) st.fill = css.tint; if (cl.contains('cols')) st.stroke = css.tint; }
    g.save(); const t = /(\w+)\(([^)]*)\)/.exec(at('transform') || ''); if (t) { const v = t[2].split(/[\s,]+/).map(Number); if (t[1] === 'translate') g.translate(v[0], v[1] || 0); else if (t[1] === 'rotate') g.rotate(v[0] * Math.PI / 180); }
    const op = at('opacity') === null ? 1 : +at('opacity');
    if (el.tagName === 'g' || el.tagName === 'svg') {
      let q = g; if (op < 1) { const c = document.createElement('canvas'); c.width = c.height = W; q = c.getContext('2d', { willReadFrequently: true }); q.setTransform(g.getTransform()); }
      for (const k of el.children) drawSvg(q, k, st, W);
      if (q !== g) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = op; g.drawImage(q.canvas, 0, 0); }
    } else {
      const n = (k) => +at(k) || 0; g.globalAlpha = op; g.fillStyle = st.fill; g.strokeStyle = st.stroke; g.lineWidth = +st.line || 1;
      if (el.tagName === 'rect') {
        const m = g.getTransform(); let x = n('x'), y = n('y'), w = n('width'), h = n('height');
        if (st.crisp === 'crispEdges' && !m.b && !m.c) { const a = Math.round(x * m.a + m.e), b = Math.round(y * m.d + m.f), c = Math.round((x + w) * m.a + m.e), d = Math.round((y + h) * m.d + m.f); g.setTransform(1, 0, 0, 1, 0, 0); x = a; y = b; w = Math.max(1, c - a); h = Math.max(1, d - b); }
        g.fillRect(x, y, w, h);
      } else {
        const path = el.tagName === 'circle' ? new Path2D() : new Path2D(at('d')); if (el.tagName === 'circle') path.arc(n('cx'), n('cy'), n('r'), 0, 7);
        if (st.fill !== 'none') g.fill(path); if (st.stroke && st.stroke !== 'none') { const a = at('stroke-opacity'); g.globalAlpha = op * (a === null ? 1 : +a); g.stroke(path); }
      }
    }
    g.restore();
  }
  let svgEl = null, crossKey = '', crossW = 0;
  function crossRead() {
    svgEl = document.querySelector('#crosshair svg'); if (!svgEl) return false;
    crossKey = svgEl.outerHTML; crossW = +svgEl.getAttribute('width') * k; return true;
  }
  function crossPaint(g, w) {
    const vb = svgEl.getAttribute('viewBox').split(' ').map(Number), cl = svgEl.classList, f = w / vb[2], v = (n) => svgEl.style.getPropertyValue(n).trim(), on = cl.contains('rrOn');
    g.setTransform(f, 0, 0, f, -vb[0] * f, -vb[1] * f);
    drawSvg(g, svgEl, { fill: '#000', stroke: 'none', line: 1, crisp: '', css: { rr: on, flash: cl.contains('chflash') ? v('--chf') : '', tint: on && cl.contains('rr-tint') ? v('--chrr') : '' } }, w);
  }

  // ---- things that live for a moment, in replay time
  let T = 0, dmg = [], feed = [], hitT = -9; const v = new THREE.Vector3();
  const api = {
    crossTest: (g, w) => { crossRead(); crossPaint(g, w); },
    time(t) { T = t; },
    clear() { dmg = []; feed = []; hitT = -9; },
    feed(s) { feed.unshift({ s, t: T }); if (feed.length > 6) feed.pop(); },
    damage(s, p, big) {
      if (S.dmgNums === false) return; v.copy(p).project(camera); if (v.z > 1) return;
      const num = /^\d+$/.test(s), last = dmg.find((d) => d.sum); // beam ticks add up, like in the game
      if (!big && num && last && T - last.t2 < 0.25 && T - last.t < 0.7) { last.s = String(+last.s + +s); last.t2 = T; return; }
      if (last) last.sum = false; dmg.push({ s, x: (v.x * 0.5 + 0.5) * W, y: (0.5 - v.y * 0.5) * H, big, t: T, t2: T, sum: !big && num }); if (dmg.length > 14) dmg.shift();
    },
    // d: replay state of this picture
    draw(d, meta) {
      for (const it of items.values()) it.used = false;
      const fl = d[C.FLAGS], dead = d[C.DEATHT] > 0, rail = !!(fl & F.RAIL), run = meta.run, duel = !run || run.kind === 'duel', cx = W / 2, cy = H / 2, white = '#fff', cyan = '#46e6f0';
      // low health and getting hit
      const hp = d[C.HP], low = !run && hp > 0 && hp < 50 ? (50 - hp) / 50 : 0, pulse = low ? low * (0.55 + 0.25 * Math.sin(T * (4 + 4 * low))) : 0, red = Math.min(1, pulse + d[C.HURT] * 0.8);
      const vig = (id, c0, c1, r0) => pic(id, 1, 256, 128, (g, w, h) => { g.scale(w / 2, h / 2); const q = g.createRadialGradient(1, 1, 0, 1, 1, Math.SQRT2); q.addColorStop(0, c0); q.addColorStop(r0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(0, 0, 2, 2); });
      if (red > 0.01) place(vig('low', 'rgba(200,10,10,0)', 'rgba(200,10,10,.55)', 0.55), 0, 0, red, W / 256, H / 128);
      if (dead) place(vig('dead', 'rgba(60,0,0,.15)', 'rgba(40,0,0,.55)', 0), 0, 0, 1, W / 256, H / 128);
      // crosshair and hit markers
      if (!dead && crossRead()) place(pic('cross', crossKey, crossW, crossW, crossPaint), cx - crossW / 2, cy - crossW / 2);
      if (d[C.HITMARK] > 0) hitT = T; const hk = dead ? 0 : T - hitT < 0.02 ? 1 : Math.max(0, 1 - (T - hitT) / 0.12);
      if (hk > 0 && S.hitCircle !== false) { const w = 26 * k, it = pic('hc', 1, w + 4, w + 4, (g, a) => { g.lineWidth = 2 * k; g.strokeStyle = white; g.beginPath(); g.arc(a / 2, a / 2, w / 2 - k, 0, 7); g.stroke(); }), s = 0.6 + 0.4 * hk; place(it, cx - it.w * s / 2, cy - it.h * s / 2, 0.9 * hk, s); }
      if (hk > 0 && S.hitX) { const w = 30 * k, it = pic('hx', 1, w, w, (g, a) => { g.lineWidth = 1.8 * k; g.strokeStyle = white; g.translate(a / 2, a / 2); g.beginPath(); for (let i = 0; i < 4; i++) { const q = Math.PI / 4 + i * Math.PI / 2; g.moveTo(Math.cos(q) * 7.5 * k, Math.sin(q) * 7.5 * k); g.lineTo(Math.cos(q) * 15 * k, Math.sin(q) * 15 * k); } g.stroke(); }); place(it, cx - w / 2, cy - w / 2, 0.95 * hk); }
      // where the damage came from
      if (d[C.DMGDIR] > 0 && S.dmgDir !== false && !run) {
        const w = 190 * k, it = pic('dir', 1, w + 20 * k, w + 20 * k, (g, a) => { g.shadowColor = 'rgba(255,40,30,.8)'; g.shadowBlur = 6 * k; g.strokeStyle = 'rgba(255,70,60,.95)'; g.lineWidth = 5 * k; g.beginPath(); g.arc(a / 2, a / 2, w / 2 - 3 * k, -Math.PI * 0.72, -Math.PI * 0.28); g.stroke(); });
        place(it, cx - it.w / 2, cy - it.h / 2, Math.min(1, d[C.DMGDIR] * 2.2)); it.m.rotation.z = Math.atan2(-(d[C.SRCX] - d[C.PX]), -(d[C.SRCZ] - d[C.PZ])) - d[C.YAW];
      }
      const sm = (t, a = 'rgba(255,255,255,.72)') => ({ t, c: a, f: font(10 * ui, 400) });
      if (run) {
        const [a, b] = ctx.training.hudText(run, d[C.RTIME], d[C.RSCORE]), big = font(26 * ui, 900, 'italic');
        line('run', [{ t: a, c: white, f: big, gap: 18 * ui }, { t: b, c: cyan, f: big }], 30 * ui, 4 * ui, 12 * ui, 6 * ui); line('runN', [sm(run.name.toUpperCase())], 13 * ui, 4 * ui, 12 * ui, 38 * ui);
        if (d[C.RCOUNT] > 0) line('count', [{ t: String(Math.ceil(d[C.RCOUNT])), c: cyan, f: font(90 * k, 900, 'italic') }], 100 * k, 10 * k, cx, H * 0.32, 0.5);
        const m = document.getElementById('reflexMsg').textContent; if (m) line('msg', [{ t: m, c: white, f: font(22 * ui) }], 26 * ui, 5 * ui, cx, H * 0.22, 0.5);
      } else {
        const n = font(18 * ui); line('score', [{ t: String(d[C.KILLS]), c: white, f: n, gap: 4 * ui }, { ...sm('FRAGS'), gap: 14 * ui }, { t: String(d[C.DEATHS]), c: white, f: n, gap: 4 * ui }, sm('DEATHS')], 21 * ui, 3 * ui, 12 * ui, 8 * ui);
        const pc = (a, b) => (b ? Math.round(a / b * 100) : 0) + '%', ay = H * 0.22;
        line('ab', [{ t: pc(d[C.BH], d[C.BS]), c: white, f: font(15 * ui) }], 17 * ui, 3 * ui, W - 12 * ui, ay, 1); line('ab2', [sm('BEAM')], 12 * ui, 3 * ui, W - 12 * ui, ay + 18 * ui, 1);
        line('ar', [{ t: pc(d[C.RH], d[C.RS]), c: white, f: font(15 * ui) }], 17 * ui, 3 * ui, W - 12 * ui, ay + 40 * ui, 1); line('ar2', [sm('RAIL')], 12 * ui, 3 * ui, W - 12 * ui, ay + 58 * ui, 1);
        const secs = { t3: 180, t5: 300 }[meta.limit], frags = { f10: 10, f25: 25 }[meta.limit], left = secs ? Math.max(0, secs - d[C.MATCHT]) : 0;
        if (meta.mode === 'duel' && (secs || frags)) line('match', [{ t: secs ? Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0') : 'first to ' + frags, c: cyan, f: font(14 * ui) }], 17 * ui, 3 * ui, 170 * ui, 11 * ui);
      }
      if (duel) {
        const px = Math.max(44, Math.min(84, innerHeight * 0.1)) * ui, x = 18 * ui, w = 2.2 * px;
        line('hp', [{ t: String(Math.max(0, Math.ceil(hp))), c: hp <= 50 ? '#ff6a5a' : '#eef3f8', f: font(px, 900, 'italic') }], px, 7 * k, x, H - 24 * ui - px);
        rect('hpb', 0x000000, 0.45, x, H - 19 * ui, w, 5 * ui); rect('hpf', 0x46e6f0, 1, x, H - 19 * ui, w * Math.max(0, Math.min(1, hp / ctx.constants.MAXHP)), 5 * ui);
        for (const [id, t, on, dx] of [['wb', 'BEAM', !rail, -1], ['wr', 'RAIL', rail, 1]]) {
          const f = font(13 * k), tw = width(f, t) + 18 * k, th = 22 * k, it = pic(id, String(on), tw, th, (g, a, b) => { if (on) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, a, b); } g.strokeStyle = on ? cyan : 'rgba(255,255,255,.25)'; g.lineWidth = Math.max(1, k); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, a - g.lineWidth, b - g.lineWidth); g.font = f; g.fillStyle = on ? cyan : white; g.fillText(t, 9 * k, b * 0.7); });
          place(it, dx < 0 ? cx - tw - 3 * k : cx + 3 * k, H - 14 * k - th, on ? 1 : 0.55);
        }
        const rw = 46 * k; rect('rc', 0x000000, 0.4, cx - rw / 2, cy + 22 * k, rw, 3 * k); rect('rcf', 0xb07cff, 1, cx - rw / 2, cy + 22 * k, rail ? rw * (1 - d[C.RAILCD] / ctx.constants.RAIL_CD) : 0, 3 * k);
      }
      if (S.speedo) line('spd', [{ t: Math.round(Math.hypot(d[C.VX], d[C.VZ]) * 32) + ' u/s', c: white, f: font(14 * ui) }], 17 * ui, 3 * ui, cx, H - 77 * ui, 0.5);
      feed = feed.filter((f) => T - f.t < 3); feed.forEach((f, i) => line('f' + i, [{ t: f.s, c: '#eef3f8', f: font(13 * ui, 400) }], 16 * ui, 3 * ui, 12 * ui, (run ? 58 : 40) * ui + i * 17 * ui, 0, T - f.t < 2.1 ? 1 : Math.max(0, 1 - (T - f.t - 2.1) / 0.9)));
      dmg = dmg.filter((x) => T - x.t < 0.7); dmg.forEach((x, i) => { const a = (T - x.t) / 0.7, e = 1 - (1 - a) * (1 - a), px = (x.big ? 24 : 16) * k; line('d' + i, [{ t: x.s, c: x.big ? '#d8b8ff' : white, f: font(px, 900) }], px, 3 * k, x.x, x.y - px * (0.5 + 1.1 * e), 0.5, 1 - e); });
      if (dead) { line('dt', [{ t: document.getElementById('deathMsg').textContent.split('').join('\u200a'), c: white, f: font(34 * k) }], 40 * k, 10 * k, cx, cy - 34 * k, 0.5); line('ds', [{ t: 'RESPAWNING', c: 'rgba(255,255,255,.7)', f: font(12 * k, 400) }], 15 * k, 3 * k, cx, cy + 14 * k, 0.5); }
      for (const it of items.values()) if (!it.used) it.m.visible = false;
    },
    render() { const r = ctx.renderer, a = r.autoClear; r.autoClear = false; r.render(scene, cam); r.autoClear = a; },
    dispose() { for (const it of items.values()) { if (it.m.material.map) it.m.material.map.dispose(); it.m.material.dispose(); } quad.dispose(); },
  };
  return api;
}

// ------------------------------------------------------------------ sound: the recorded sounds, played into a buffer
async function renderSound(ctx, P, o) {
  const secs = (o.to - o.from) / o.speed, len = Math.ceil(secs * RATE), off = new OfflineAudioContext(2, len, RATE), { S, rp } = ctx, out = off.createGain(); out.gain.value = +S.vol > 0 ? +S.vol : 0.5; out.connect(off.destination);
  const osc = off.createOscillator(), f = off.createBiquadFilter(), hum = off.createGain(); osc.type = 'sawtooth'; osc.frequency.value = 92; f.type = 'lowpass'; f.frequency.value = 900; hum.gain.value = 0; osc.connect(f); f.connect(hum); hum.connect(out); osc.start();
  rp.offline(off, out);
  try {
    const R = P.rec, a = R.first + Math.ceil(o.from * HZ), b = Math.min(R.end - 1, R.first + Math.floor(o.to * HZ)); let beam = false;
    for (let i = a; i <= b; i++) {
      const t = Math.max(0, ((i - R.first) / HZ - o.from) / o.speed); rp.offlineAt(t);
      P.rd.events(i, (ty, d, n) => { if (ty === EV.BLIP) rp.blip(d[n], d[n + 1], WAVES[d[n + 2]], d[n + 3], d[n + 4]); else if (ty === EV.NOISE) rp.noiseBurst(d[n], d[n + 1], d[n + 2]); else if (ty === EV.STEP) rp.stepSound(d[n], d[n + 1], d[n + 2]); });
      const c = R.chunk(i), on = !!(c.d[c.off[i - c.first] + 1 + C.FLAGS] & F.BEAM); if (on !== beam) { beam = on; hum.gain.setTargetAtTime(on ? 0.05 : 0, t, 0.02); }
    }
  } finally { rp.online(); }
  return off.startRendering();
}
function pcm16(buf) { // interleaved stereo
  const a = buf.getChannelData(0), b = buf.getChannelData(1), o = new Int16Array(a.length * 2);
  for (let i = 0; i < a.length; i++) { o[i * 2] = Math.max(-1, Math.min(1, a[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, b[i])) * 32767; }
  return new Uint8Array(o.buffer);
}

export function createVideo(ctx) {
  const { S, rp, native: N, nativeGL } = ctx, app = !!(N && N.vidStart); let hud = null, stop = false, last = null;
  const chan = new MessageChannel(); let wake = null; chan.port1.onmessage = () => { const f = wake; wake = null; if (f) f(); };
  const breathe = () => new Promise((f) => { wake = f; chan.port2.postMessage(0); }), sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  const fail = (s) => { throw new Error(s); };

  // where the pictures go: { begin(sound), frame() after each one, end() -> result, abort() }
  function phone(o, name) {
    return {
      async begin(sound) {
        const e = N.vidStart(JSON.stringify({ w: o.w, h: o.h, fps: o.fps, rate: o.rate, audio: sound ? RATE : 0, name, way: o.way })); if (e) fail(e);
        if (sound) { const b = pcm16(sound); for (let i = 0; i < b.length; i += 49152) { let s = ''; const p = b.subarray(i, i + 49152); for (let j = 0; j < p.length; j += 8192) s += String.fromCharCode.apply(null, p.subarray(j, j + 8192)); N.vidAudio(btoa(s)); if (i % 491520 === 0) await breathe(); } }
        N.vidAudio('');
        while (N.vidState() === 'sound' && !stop) await sleep(30); // the first picture must not wait inside the encoder
      },
      frame() { const s = N.vidState(); if (s[0] === '!') fail(s.slice(1)); },
      async end() { N.vidEnd(); for (let i = 0; i < 1200; i++) { const s = N.vidState(); if (s[0] === '!') fail(s.slice(1)); if (s.startsWith('done')) return { text: 'Saved. You find it in your gallery, in the folder Movies / Aimyard:\n' + s.slice(5), canOpen: true }; await sleep(100); } fail('the phone did not finish the file'); },
      abort() { N.vidCancel(); },
    };
  }
  function browser(o, name) { // real time: the recorder of the browser stamps pictures with the wall clock
    const st = ctx.canvas.captureStream(0), tr = st.getVideoTracks()[0], type = ['video/mp4;codecs=avc1.640028', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)); let ac = null, src = null, mr = null, t0 = 0, n = 0; const parts = [];
    return {
      async begin(sound) {
        if (sound) { ac = new AudioContext(); const d = ac.createMediaStreamDestination(); src = ac.createBufferSource(); src.buffer = sound; src.connect(d); st.addTrack(d.stream.getAudioTracks()[0]); }
        mr = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: o.rate }); mr.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
        mr.start(1000); if (src) src.start(); t0 = performance.now();
      },
      async frame() { if (tr.requestFrame) tr.requestFrame(); const w = t0 + ++n * 1000 / o.fps - performance.now(); if (w > 1) await sleep(w); },
      async end() {
        await new Promise((f) => { mr.onstop = f; mr.stop(); }); if (ac) ac.close();
        last = new Blob(parts, { type }); const a = document.createElement('a'); a.href = URL.createObjectURL(last); a.download = name + (type.includes('mp4') ? '.mp4' : '.webm'); document.body.appendChild(a); a.click(); a.remove();
        return { text: 'Downloaded as ' + a.download, canOpen: false };
      },
      abort() { if (mr && mr.state !== 'inactive') mr.stop(); if (ac) ac.close(); },
    };
  }

  // Encoders differ, and some only notice after the first pictures that they cannot do it. So there is a plan B, C and D.
  // What worked, for the next video, and how fast it was. A smaller size is only kept over a restart when speed was the reason: a refusal may have been bad luck.
  const good = new Map(), KEPT = 'aimyard-video'; let kept = {}; try { kept = JSON.parse(localStorage.getItem(KEPT)) || {}; } catch (e) { /* first time */ }
  const wayOf = (k) => (good.has(k) ? good.get(k) : (kept.way || {})[k] || 0);
  const SLOW = 20; let timing = '', pace = 0; // pictures a second below which another way is tried
  const nativeStats = () => (N.vidStats ? N.vidStats().split(',').map(Number) : [0, 0, 0]);
  function learn(q, pics, secs, slow) {
    good.set(q.k, q.i); kept.way = { ...kept.way }; if (q.i === 1 || slow) kept.way[q.k] = q.i; else if (!q.i) delete kept.way[q.k];
    if (pics > 60) kept.pace = { ...kept.pace, [q.h]: pics * q.w * q.h / secs }; // pixels a second
    try { localStorage.setItem(KEPT, JSON.stringify(kept)); } catch (e) { /* only an estimate */ }
  }
  function ways(o) {
    const k = [o.w, o.h, o.fps].join(), l = [{ way: 0 }, { way: 1 }]; if (!app) return [{ ...o, way: 0 }];
    if (o.h > 720) { const w = Math.round(o.w * 720 / o.h / 16) * 16; l.push({ way: 1, w, h: 720 }, { way: 2, w, h: 720 }); } else l.push({ way: 2 });
    return l.map((x, i) => { const q = { ...o, ...x, i, k }; q.rate = V.rate(q.w, q.h, q.fps); return q; }).slice(wayOf(k));
  }

  const V = {
    // seconds this video will take, or 0: never measured
    takes(o) { if (!app) return (o.to - o.from) / o.speed; const p = kept.pace || {}, v = p[o.h] || p[1080] || p[720]; return v ? (o.to - o.from) / o.speed * o.fps * o.w * o.h / v : 0; },
    report: () => timing + (app && N.vidLog ? '\n' + N.vidLog() : ''), pace: () => pace,
    rate: (w, h, fps) => Math.round(w * h * (fps <= 30 ? 5.2 : fps <= 60 ? 7.6 : fps <= 90 ? 9.6 : 11.4)), // bits per second
    where: () => (app ? 'It lands in your gallery (Movies / Aimyard).' : 'The browser downloads it. It records in real time here; the Android app makes exact 120 fps files.'),
    unable: () => (app ? (nativeGL ? '' : 'Videos need the native engine: GRAPHICS > Engine > Native.' + (S.engineError ? ' It stopped with: ' + S.engineError : '')) : N ? 'This version of the app cannot make videos.' : typeof MediaRecorder === 'undefined' ? 'This browser cannot record videos.' : ''),
    cancel: () => { stop = true; }, open: () => { if (app) N.vidOpen(false); }, share: () => { if (app) N.vidOpen(true); },
    damage: (s, p, big) => { if (hud) hud.damage(s, p, big); }, feed: (s) => { if (hud) hud.feed(s); }, clear: () => { if (hud) hud.clear(); }, blob: () => last,
    // P: the player of replay.js, o: { from, to, fps, speed, w, h, rate, hud, sound }
    async run(P, o, play, progress) {
      stop = false; const d = new Date(), two = (x) => String(x).padStart(2, '0'), name = `Aimyard ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())} ${o.fps}fps`;
      const total = Math.max(1, Math.floor((o.to - o.from) / o.speed * o.fps)), list = ways(o), why = [];
      progress(0, 'Preparing the sound...'); await sleep(30);
      let sound = null; if (o.sound) try { sound = await renderSound(ctx, P, o); } catch (e) { if (!app) throw e; console.error(e); }
      timing = ''; pace = 0; const slow = [], left = list.slice();
      while (left.length || slow.length) {
        if (stop) return { cancelled: true };
        // every way was too slow or refused: then the fastest of the slow ones has to do
        const last = !left.length, q = last ? slow.sort((a, b) => b.pace - a.pace).shift() : left.shift(), at = { i: 0, limit: app && !last }, t0 = performance.now();
        try {
          const r = await once(P, q, play, progress, sound, total, name, at); if (r.cancelled) return r;
          const secs = (performance.now() - t0) / 1000; pace = total / secs;
          if (app) { learn(q, total, secs, slow.length > 0); r.text += `\nMade in ${secs < 60 ? secs.toFixed(secs < 10 ? 1 : 0) + ' s' : Math.floor(secs / 60) + ' min ' + Math.round(secs % 60) + ' s'} (${Math.round(pace)} pictures a second).`; if (q.h !== o.h) r.text += `\nYour phone's video encoder ${slow.length ? 'was too slow for' : 'refused'} ${o.w} \u00d7 ${o.h} at ${o.fps} fps, so this one is ${q.w} \u00d7 ${q.h}.`; }
          return r;
        } catch (e) {
          if (e.slow) { slow.push({ ...q, pace: e.slow }); progress(0, 'This way is slow on your phone. Trying a faster one...'); await sleep(200); continue; }
          console.error(e); const m = String(e && e.message || e); if (!why.includes(m)) why.push(m);
          if (!app || ctx.nativeGL.error() || /storage|native engine/.test(m) || at.i > total * 0.5 && at.i > 600) break; // broke late: that is not about the encoder's settings
          if (left.length || slow.length) { progress(0, 'The video encoder of this phone refused. Trying another way...'); await sleep(400); }
        }
      }
      throw new Error(why.join(' / '));
    },
  };
  async function once(P, o, play, progress, sound, total, name, pos) {
      const sink = app ? phone(o, name) : browser(o, name); let open = false;
      try {
        rp.setSize({ w: o.w, h: o.h }); hud = createHud(ctx, o.w, o.h); hud.time(o.from); play.seek(o.from);
        await sink.begin(sound); open = true; let t = performance.now(), told = 0; const t1 = t, ms = { scene: 0, hud: 0, draw: 0, rest: 0 }; let w0 = t;
        const lap = (k) => { const x = performance.now(); ms[k] += x - w0; w0 = x; };
        const note = (n) => { const [, wait, work] = app ? nativeStats() : [0, 0, 0], one = (v) => (v / n).toFixed(1); return `way ${o.way} ${o.w}x${o.h}: ${n} pictures, ${(n / (performance.now() - t1) * 1000).toFixed(1)} a second. ms each: scene ${one(ms.scene)}, hud ${one(ms.hud)}, draw and hand over ${one(ms.draw)}, rest ${one(ms.rest)}; GPU thread ${one(work)}, waiting for encoder ${one(wait)}\n`; };
        const tell = (n) => { timing += note(n); };
        for (let i = 0; i < total; i++) {
          pos.i = i; if (stop) { sink.abort(); open = false; return { cancelled: true }; }
          const at = o.from + i / o.fps * o.speed; hud.time(at); const dt = play.advance(at, false); lap('scene');
          if (o.hud) hud.draw(P.rd.state, P.meta); lap('hud');
          if (!rp.draw(dt, o.hud ? hud.render : null)) fail('the engine stopped'); lap('draw');
          const w = sink.frame(); if (w) await w;
          if (pos.limit && i > 3 && i < total * 0.6 && performance.now() - t1 > 5000) { // most of the time goes to the encoder and the GPU (drivers wait in either), and it is slow
            pos.limit = false; const el = performance.now() - t1, p = i / el * 1000, [, wait, work] = nativeStats(); if (p < SLOW && wait + work > el * 0.5) { tell(i); const e = new Error('slow'); e.slow = p; throw e; }
          }
          const now = performance.now(); if (now - t > 12) { if (now - told > 200) { told = now; progress(i / total); } await breathe(); t = performance.now(); } lap('rest');
        }
        tell(total);
        progress(1, 'Finishing the file...'); const r = await sink.end(); open = false; return r;
      } catch (e) { if (open) try { sink.abort(); } catch (x) { /* already gone */ } throw e; } finally { if (hud) hud.dispose(); hud = null; rp.setSize(null); }
  }
  return V;
}
