// Replays: recording (replaycore.js), the player, the list of saved replays, and the way
// into the video export (replayvideo.js). The match itself never waits for any of this:
// while playing, record() writes about 50 numbers per sample into memory.
import { HZ, C, EV, WAVES, Recorder, Reader, pack, unpack } from './replaycore.js';
import { createVideo, videoSize } from './replayvideo.js';

const MB = 1 << 20, KEEP_BYTES = 72 * MB, SPEEDS = [0.25, 0.5, 1, 2], FPS = [30, 60, 90, 120];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sizeText = (b) => (b < 0.95 * MB ? Math.ceil(b / 1024) + ' KB' : (b / MB).toFixed(1) + ' MB');
const mmss = (s) => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

// ------------------------------------------------------------------ storage: IndexedDB, one small row for the list and one with the data
const db = () => new Promise((ok, no) => {
  const q = indexedDB.open('aimyard-replays', 1);
  q.onupgradeneeded = () => { q.result.createObjectStore('info', { keyPath: 'id' }); q.result.createObjectStore('data'); };
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
});
async function store(mode, fn) {
  const d = await db();
  try { return await new Promise((ok, no) => { const t = d.transaction(['info', 'data'], mode), r = fn(t.objectStore('info'), t.objectStore('data')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('storage')); }); } finally { d.close(); }
}

export function init(ctx) {
  const { S, rp } = ctx, N = ctx.native;
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'replay.css'; document.head.appendChild(link);
  ctx.addDefaults({ replayOn: true, replayMins: 5, replayFps: 120, replayHud: true, vidFps: 60, vidRes: 1080, vidWide: false, vidSound: true, vidHud: true });
  const R = new Recorder();
  let recent = [], tapped = false, saved = null; // recent: finished recordings of this session, newest first

  // ------------------------------------------------------------------ recording
  function tapOff() { if (tapped) { tapped = false; rp.setTap(null); } }
  function record(dt) { // called once per drawn frame of a match
    if (!S.replayOn || ctx.isBench()) { tapOff(); return; }
    if (!R.rec) R.begin(Object.assign(rp.info(), { date: Date.now() }), Math.max(1, +S.replayMins || 5) * 60);
    if (!tapped) { tapped = true; rp.setTap(R); if (ctx.getNet()) for (const e of ctx.getNet().all()) R.event(EV.NAME, 2, e.id, R.text(String(e.name))); }
    R.frame(rp.capture(R.cur), dt);
  }
  ctx.on('frame', (dt, now, state) => { if (tapped && state !== 'play') { tapOff(); if (state === 'results') cut(); else R.prepare(); } }); // results: that match is complete
  ctx.on('shot', (e) => { if (tapped) R.event(EV.SHOT, 1, e.weapon === 'rail' ? 1 : 0); });
  ctx.on('hit', (e) => { if (tapped && e.point) R.event(EV.HIT, 6, e.weapon === 'rail' ? 1 : 0, e.headshot ? 1 : 0, e.point.x, e.point.y, e.point.z, e.dmg); });
  ctx.on('dash', (e) => { if (tapped && e.who === 'player') R.event(EV.DASH, 0); });
  ctx.on('playerJump', () => { if (tapped) R.event(EV.JUMP, 0); });
  ctx.on('kill', () => { if (tapped) R.mark(0); });
  ctx.on('death', () => { if (tapped) R.mark(1); });
  // the numbers shown in the list: taken from the last sample, so they are right whenever the match ends
  function describe(rec) { if (rec === R.rec && R.has) { const m = rec.meta, p = R.prev; m.kills = p[C.KILLS]; m.deaths = p[C.DEATHS]; if (m.run) m.score = p[C.RSCORE]; } return rec; }
  function cut() { // the match is over or a new one starts
    if (!R.rec) return;
    tapOff(); describe(R.rec); const r = R.stop();
    if (r.secs < 2) return;
    recent.unshift(r); let sum = 0; recent = recent.filter((x, i) => (sum += x.bytes) < KEEP_BYTES && i < 8);
  }
  const all = () => (R.rec && R.rec.secs >= 1 ? [describe(R.rec)] : []).concat(recent);

  // ------------------------------------------------------------------ the player
  let P = null, screenHz = 0, lastTs = 0; const gaps = [];
  const fps = () => (P ? P.fps : 60);
  function watch(rec, from) {
    if (ctx.getNet()) { ctx.ui.toast('Leave the online match first, then watch it here.'); return; }
    closeList();
    if (!ctx.MAPS[rec.meta.map]) { ctx.ui.toast('The map of this replay is not in this version.'); return; }
    P = { rec, rd: new Reader(rec), meta: rec.meta, dur: rec.secs, t: 0, playing: true, speed: 1, fps: FPS.includes(+S.replayFps) ? +S.replayFps : 120, t0: null, base: 0, idx: 0, dirty: false, shown: 0, shownT: 0, names: {}, video: null };
    P.loud = onEvent(false); P.quiet = onEvent(true);
    rp.enter(rec.meta); display(P.fps);
    findNames(); buildMarks(); bar.classList.remove('hidden'); document.body.classList.add('rpOn'); document.body.classList.toggle('rpNoHud', !S.replayHud); syncBar(); wake();
    seek(from || 0); rp.loop();
  }
  function back() { // Back button, Esc, EXIT
    if (!P || P.video) return;
    if (!vid.classList.contains('hidden')) { vid.classList.add('hidden'); return; }
    P = null; bar.classList.add('hidden'); document.body.classList.remove('rpNoHud', 'rpOn'); display(0); rp.leave(); ctx.emit('replayEnd');
  }
  function pause() { if (P && !P.video && P.playing) { P.playing = false; P.t0 = null; syncBar(); wake(); } }
  function play() { if (P.t >= P.dur - 0.02) seek(0); P.playing = true; P.t0 = null; syncBar(); wake(); }
  const display = (f) => { try { if (N && N.displayFps) N.displayFps(f); } catch (e) { /* only a wish */ } gaps.length = 0; };
  function findNames() { for (let i = P.rec.first; i < P.rec.end; i++) { P.rd.events(i, (ty, d, a) => { if (ty === EV.NAME) P.names[d[a]] = P.rec.strings[d[a + 1]]; }); if (i > P.rec.first + 240 && P.meta.mode !== 'online') break; } }

  // what happened between two pictures, shown again. `quiet`: while jumping, effects only
  function onEvent(quiet) {
    const st = P.rec.strings, v = new ctx.THREE.Vector3(), w = new ctx.THREE.Vector3();
    return (ty, d, a) => {
      const V = P.video;
      switch (ty) {
        case EV.TRAIL: rp.addTrail(v.set(d[a], d[a + 1], d[a + 2]), w.set(d[a + 3], d[a + 4], d[a + 5]), d[a + 6], !!d[a + 7]); break;
        case EV.SPARKS: rp.emitSparks(v.set(d[a], d[a + 1], d[a + 2]), d[a + 3], d[a + 4]); break;
        case EV.DMG: v.set(d[a], d[a + 1], d[a + 2]); if (V) V.damage(st[d[a + 4]], v, !!d[a + 3]); else if (!quiet) { const s = st[d[a + 4]]; rp.showDamage(/^\d+$/.test(s) ? +s : s, v, !!d[a + 3]); } break;
        case EV.FEED: if (V) V.feed(st[d[a]]); else if (!quiet) rp.feed(st[d[a]]); break;
        case EV.DEATH: document.getElementById('deathMsg').textContent = st[d[a]]; break;
        case EV.MSG: ctx.training.hudMsg(st[d[a]]); break;
        case EV.SHOT: ctx.emit('r:shot', { weapon: d[a] ? 'rail' : 'beam' }); break;
        case EV.HIT: ctx.emit('r:hit', { weapon: d[a] ? 'rail' : 'beam', headshot: !!d[a + 1], point: v.set(d[a + 2], d[a + 3], d[a + 4]), dmg: d[a + 5] }); break;
        case EV.DASH: ctx.emit('r:dash', { who: 'player' }); break;
        case EV.JUMP: ctx.emit('r:playerJump'); break;
        case EV.BLIP: if (!quiet && !V) rp.blip(d[a], d[a + 1], WAVES[d[a + 2]], d[a + 3], d[a + 4]); break;
        case EV.NOISE: if (!quiet && !V) rp.noiseBurst(d[a], d[a + 1], d[a + 2]); break;
        case EV.STEP: if (!quiet && !V) rp.stepSound(d[a], d[a + 1], d[a + 2]); break;
      }
    };
  }
  function advance(t, quiet) { // move the scene to time t; returns the replay seconds passed
    t = Math.max(0, Math.min(P.dur, t)); const dt = Math.max(0, t - P.t); P.t = t; rp.clock = 1e5 + t * 1000;
    rp.apply(P.rd.to(t, quiet ? P.quiet : P.loud), P.meta, dt);
    if (P.meta.mode === 'online') for (const e of rp.ents.values()) if (!e.label) label(e);
    return dt;
  }
  function seek(t) { // jump: run the 1.6 s before it without drawing, so poses, trails and messages are there
    t = Math.max(0, Math.min(P.dur, t)); rp.clear(); if (P.video) P.video.clear();
    const from = Math.max(0, t - 1.6), n = Math.max(1, Math.round((t - from) * 40)); P.t = from; P.rd.seek(from);
    ctx.training.hudMsg(''); rp.quiet = true;
    for (let i = 0; i <= n; i++) rp.step(advance(from + (t - from) * i / n, true));
    P.t0 = null; P.dirty = true;
  }
  function label(e) { // name over an online opponent, part of the picture so it is in videos too
    const c = document.createElement('canvas'), T = ctx.THREE; c.width = 256; c.height = 48; const g = c.getContext('2d'); g.font = '700 30px "Roboto Condensed", Roboto, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#000'; g.shadowBlur = 6; g.fillStyle = '#fff'; g.fillText(P.names[e.id] || 'player', 128, 24, 250); g.fillText(P.names[e.id] || 'player', 128, 24, 250);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; e.label = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false })); e.label.scale.set(1.5, 0.28, 1); ctx.scene.add(e.label);
  }

  // one tick of the display. Returns the replay seconds to draw, or -1: no new picture is due yet
  function tick(ts) {
    if (!P) return -1;
    if (lastTs && ts > lastTs && ts - lastTs < 60) { gaps.push(ts - lastTs); if (gaps.length > 40) gaps.shift(); if (gaps.length > 12 && gaps.length % 8 === 0) { const s = gaps.slice().sort((a, b) => a - b); screenHz = 1000 / s[s.length >> 1]; } }
    lastTs = ts; hideLater(ts);
    if (!P.playing) { rp.quiet = true; if (P.dirty) { P.dirty = false; syncTime(); return 0; } return -1; }
    rp.quiet = false;
    // picture n belongs to second n / fps. The switch lies half a refresh early, between two refreshes: a jittery display clock never moves a picture
    if (P.t0 === null) { P.t0 = ts; P.base = P.t; P.idx = 0; P.dirty = false; return 0; }
    const idx = Math.floor((ts - P.t0) / 1000 * P.fps + Math.min(0.5, P.fps / screenHz / 2));
    if (idx <= P.idx) return -1;
    if (idx - P.idx > P.fps * 0.25) { P.t0 = null; return -1; } // was away: carry on from here
    P.idx = idx; P.shown++;
    if (ts - P.shownT > 500) { P.real = P.shownT ? P.shown / (ts - P.shownT) * 1000 : 0; P.shown = 0; P.shownT = ts; syncTime(); }
    const t = P.base + idx / P.fps * P.speed, dt = advance(t, false);
    if (t >= P.dur) { P.playing = false; syncBar(); wake(); }
    return dt;
  }

  // ------------------------------------------------------------------ controls over the picture
  const chips = (name, list, label) => `<span class="rpSet">${label ? `<small>${label}</small>` : ''}${list.map(([v, t]) => `<button data-${name}="${v}">${t}</button>`).join('')}</span>`;
  const bar = h(`<div id="rpBar" class="hidden"><div class="rpTop"><b id="rpName"></b><span id="rpInfo"></span><button id="rpExit">EXIT</button></div>
    <div class="rpBot"><div class="rpLine"><span id="rpNow">0:00</span><div id="rpTrack"><i id="rpFill"></i><div id="rpMarks"></div><b id="rpKnob"></b></div><span id="rpEnd">0:00</span></div>
    <div class="rpRow"><button id="rpBack" aria-label="Back 5 seconds">-5 s</button><button id="rpPlay" class="go">PAUSE</button><button id="rpFwd" aria-label="Forward 5 seconds">+5 s</button>
    ${chips('sp', SPEEDS.map((v) => [v, { 0.25: '&frac14;&times;', 0.5: '&frac12;&times;' }[v] || v + '&times;']), 'SPEED')}${chips('fps', FPS.map((v) => [v, v]), 'FPS')}
    <button id="rpHud">HUD</button><button id="rpSave">SAVE</button><button id="rpVid" class="go">MAKE VIDEO</button></div></div></div>`);
  document.body.appendChild(bar);
  const q = (id) => bar.querySelector('#' + id), els = { now: q('rpNow'), fill: q('rpFill'), knob: q('rpKnob'), info: q('rpInfo') };
  let hideAt = 0;
  function wake() { bar.classList.remove('away'); hideAt = 0; }
  function hideLater(ts) { if (!P.playing || dragging) { hideAt = 0; return; } if (!hideAt) hideAt = ts + 2600; else if (ts > hideAt) bar.classList.add('away'); }
  function syncTime() {
    if (!P || bar.classList.contains('away')) return;
    const f = (P.dur ? P.t / P.dur * 100 : 0).toFixed(2) + '%'; els.now.textContent = mmss(P.t); els.fill.style.width = f; els.knob.style.left = f;
    els.info.textContent = (P.playing && P.real ? Math.round(P.real) + ' fps shown' : 'recorded at ' + HZ) + (screenHz ? ' · ' + Math.round(screenHz) + ' Hz screen' : '');
  }
  function title(m) { return m.name + (m.run ? ' · ' + m.run.name + (m.score === null || m.score < 0 ? '' : ' ' + m.score + (m.run.unit === 'ms' ? ' ms' : '')) : ' · ' + (m.mode === 'online' ? 'online ' : 'duel ') + m.kills + ' : ' + m.deaths); }
  function syncBar() {
    q('rpName').textContent = title(P.meta); q('rpEnd').textContent = mmss(P.dur); q('rpPlay').textContent = P.playing ? 'PAUSE' : 'PLAY';
    bar.querySelectorAll('[data-sp]').forEach((b) => b.classList.toggle('sel', +b.dataset.sp === P.speed)); bar.querySelectorAll('[data-fps]').forEach((b) => b.classList.toggle('sel', +b.dataset.fps === P.fps));
    q('rpHud').classList.toggle('sel', !!S.replayHud); q('rpSave').textContent = P.rec.id ? 'SAVED' : 'SAVE'; q('rpSave').disabled = !!P.rec.id; syncTime();
  }
  function buildMarks() { q('rpMarks').innerHTML = P.rec.marks.filter((m) => m.i >= P.rec.first).map((m) => `<i class="${m.k ? 'd' : 'k'}" style="left:${((m.i - P.rec.first) / HZ / P.dur * 100).toFixed(2)}%"></i>`).join(''); }
  bar.addEventListener('pointerdown', (e) => { // a tap on the picture shows or hides the controls
    if (e.target !== bar) { wake(); return; }
    if (bar.classList.contains('away')) { wake(); syncTime(); } else if (P.playing) bar.classList.add('away');
  });
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !P) return; hideAt = 0;
    if (b.dataset.sp) { P.speed = +b.dataset.sp; P.t0 = null; syncBar(); } else if (b.dataset.fps) { P.fps = +b.dataset.fps; S.replayFps = P.fps; ctx.saveSettings(); P.t0 = null; P.shownT = 0; display(P.fps); syncBar(); }
  });
  q('rpExit').onclick = back; q('rpPlay').onclick = () => (P.playing ? pause() : play()); q('rpBack').onclick = () => seek(P.t - 5); q('rpFwd').onclick = () => seek(P.t + 5);
  q('rpHud').onclick = () => { S.replayHud = !S.replayHud; ctx.saveSettings(); document.body.classList.toggle('rpNoHud', !S.replayHud); syncBar(); };
  q('rpSave').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = 'SAVING'; await save(P.rec); if (P) syncBar(); };
  q('rpVid').onclick = () => { pause(); openVideo(); };
  let dragging = false, resume = false; const track = q('rpTrack');
  const toX = (e) => { const r = track.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * P.dur); syncTime(); };
  track.addEventListener('pointerdown', (e) => { dragging = true; resume = P.playing; P.playing = false; track.setPointerCapture(e.pointerId); toX(e); });
  track.addEventListener('pointermove', (e) => { if (dragging) toX(e); });
  const drop = () => { if (!dragging) return; dragging = false; if (resume) play(); };
  track.addEventListener('pointerup', drop); track.addEventListener('pointercancel', drop);
  addEventListener('keydown', (e) => {
    if (!P || P.video) return;
    if (e.code === 'Escape') back(); else if (e.code === 'Space') { P.playing ? pause() : play(); e.preventDefault(); } else if (e.code === 'ArrowLeft') seek(P.t - 5); else if (e.code === 'ArrowRight') seek(P.t + 5);
  });

  // ------------------------------------------------------------------ save / list
  async function save(rec) {
    try {
      describe(rec);
      const blob = await pack(rec), id = 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), info = { id, meta: rec.meta, secs: rec.secs, size: blob.size };
      await store('readwrite', (a, b) => { a.put(info); b.put(blob, id); });
      if (rec !== R.rec) rec.id = id; // a match that goes on can be saved again later
      saved = null; ctx.ui.toast('Replay saved (' + sizeText(blob.size) + ')', 'gold'); return true;
    } catch (e) { console.error(e); ctx.ui.toast('Could not save: ' + esc(e && e.message || e)); return false; }
  }
  const load = async (id) => { const r = await unpack(await store('readonly', (a, b) => b.get(id))); r.id = id; return r; };
  const list = h('<div id="rpList" class="hidden"><div class="rpPanel"><div class="rpHead"><h2>REPLAYS</h2><button id="rlClose">CLOSE</button></div><div class="settings" id="rlSet"></div><div id="rlRows"></div></div></div>');
  document.body.appendChild(list);
  function row(m, secs, size, state) {
    const d = new Date(m.date), day = d.toDateString() === new Date().toDateString() ? 'today' : d.toLocaleDateString();
    return `<div class="rlRow"><div><b>${esc(title(m))}</b><small>${mmss(secs)} · ${day} ${d.toTimeString().slice(0, 5)}${size ? ' · ' + sizeText(size) : ''}${state ? ' · ' + state : ''}</small></div>`;
  }
  async function openList() {
    list.classList.remove('hidden');
    list.querySelector('#rlSet').innerHTML = `<label>Record every match <input type="checkbox" ${S.replayOn ? 'checked' : ''}></label><label>Keep the last <select>${[2, 5, 10, 20].map((v) => `<option value="${v}" ${+S.replayMins === v ? 'selected' : ''}>${v} minutes</option>`).join('')}</select></label>`;
    list.querySelector('input').onchange = (e) => { S.replayOn = e.target.checked; ctx.saveSettings(); if (!S.replayOn) cut(); renderRows(); };
    list.querySelector('select').onchange = (e) => { S.replayMins = +e.target.value; R.maxSecs = S.replayMins * 60; ctx.saveSettings(); };
    if (!saved) try { saved = (await store('readonly', (a) => a.getAll())).sort((a, b) => b.meta.date - a.meta.date); } catch (e) { saved = []; }
    renderRows();
  }
  function renderRows() {
    const now = all(), btn = (a, i, t, c = '') => `<button data-a="${a}" data-i="${i}" class="${c}">${t}</button>`;
    list.querySelector('#rlRows').innerHTML = (now.length ? '<p class="label">THIS SESSION, gone when the game closes unless you save them</p>' : '')
      + now.map((r, i) => row(r.meta, r.secs, 0, r === R.rec && ctx.getState() === 'menu' ? 'can be continued' : '') + btn('watch', i, 'WATCH', 'go') + btn('video', i, 'VIDEO') + (r.id ? '<button disabled>SAVED</button>' : btn('save', i, 'SAVE')) + '</div>').join('')
      + '<p class="label">SAVED IN THE GAME</p>' + (saved || []).map((r, i) => row(r.meta, r.secs, r.size) + btn('swatch', i, 'WATCH', 'go') + btn('svideo', i, 'VIDEO') + btn('del', i, 'DELETE', 'danger') + '</div>').join('')
      + (saved && saved.length ? '' : '<p class="note">Nothing saved yet. Every match and drill is recorded while you play: watch it here, save it, or turn it into a video for your gallery.</p>');
  }
  const closeList = () => list.classList.add('hidden');
  list.querySelector('#rlClose').onclick = closeList;
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return; const i = +b.dataset.i, a = b.dataset.a;
    if (a === 'watch' || a === 'video') { watch(all()[i], a === 'video' ? 1e9 : 0); if (a === 'video' && P) { pause(); openVideo(); } } else if (a === 'save') { b.disabled = true; b.textContent = 'SAVING'; await save(all()[i]); openList(); } else if (a === 'del') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'SURE?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'DELETE'; }, 2500); return; }
      const id = saved[i].id; await store('readwrite', (x, y) => { x.delete(id); y.delete(id); }); for (const r of recent) if (r.id === id) r.id = undefined; saved = null; openList();
    } else {
      b.disabled = true; try { const r = await load(saved[i].id); watch(r, a === 'svideo' ? 1e9 : 0); if (a === 'svideo' && P) { pause(); openVideo(); } } catch (x) { console.error(x); ctx.ui.toast('This replay could not be read: ' + esc(x.message)); } b.disabled = false;
    }
  });
  const open = h('<button id="rpOpen" class="wide">REPLAYS</button>'); document.getElementById('play').after(open); open.onclick = openList;
  const res = h('<button id="resReplay" class="big half alt">REPLAY</button>'); document.getElementById('resMenu').before(res);
  res.onclick = () => { const r = all()[0]; if (r) watch(r); else ctx.ui.toast('Nothing recorded. Turn it on under PLAY > REPLAYS.'); };

  // ------------------------------------------------------------------ video
  const V = createVideo(ctx);
  const vid = h(`<div id="rpVideo" class="hidden"><div class="rpPanel"><div class="rpHead"><h2>MAKE VIDEO</h2><span><button id="vdGo" class="go">SAVE VIDEO</button><button id="vdClose">CLOSE</button></span></div><div id="vdSet">
    ${chips('clip', [[15, '15 s'], [30, '30 s'], [60, '60 s'], [0, 'Everything']], 'CLIP')}<p class="note" id="vdClip"></p>${chips('vfps', FPS.map((v) => [v, v]), 'FPS')}${chips('vsp', [[1, 'Normal'], [0.5, '&frac12; slow'], [0.25, '&frac14; slow']], 'SPEED')}
    ${chips('vres', [[720, '720p'], [1080, '1080p']], 'SIZE')}${chips('vwide', [[0, 'My screen'], [1, '16:9']], 'SHAPE')}<span class="rpSet"><small>INCLUDE</small><button data-flag="vidHud">HUD</button><button data-flag="vidSound">Sound</button></span>
    <p class="note" id="vdNote"></p></div>
    <div id="vdRun" class="hidden"><div id="vdPc">0%</div><div class="vdBar"><i></i></div><p class="note" id="vdTxt"></p><button id="vdStop" class="wide">CANCEL</button></div>
    <div id="vdDone" class="hidden"><p id="vdMsg"></p><div class="row"><button id="vdOpen" class="go">PLAY VIDEO</button><button id="vdShare">SHARE</button><button id="vdOk">BACK TO REPLAY</button><button id="vdCopy2">COPY REPORT</button></div></div>
    <div id="vdFail" class="hidden"><h3>THE VIDEO WAS NOT SAVED</h3><p id="vdWhy"></p><p class="note">Your replay is still here. This report says what the phone did. Copy it to get the problem fixed:</p><pre id="vdRep"></pre><div class="row"><button id="vdCopy" class="go">COPY REPORT</button><button id="vdAgain">TRY OTHER SETTINGS</button></div></div></div></div>`);
  document.body.appendChild(vid);
  const vq = (id) => vid.querySelector('#' + id), opt = { clip: 30, sp: 1 }, MAXV = 180; let plan = null;
  function openVideo() { opt.sp = Math.min(1, P.speed); vid.classList.remove('hidden'); view('vdSet'); syncVideo(); }
  const view = (id) => { vq('vdGo').classList.toggle('hidden', id !== 'vdSet'); vq('vdClose').classList.toggle('hidden', id === 'vdRun'); for (const x of ['vdSet', 'vdRun', 'vdDone', 'vdFail']) vq(x).classList.toggle('hidden', x !== id); };
  function syncVideo() {
    let end = P.t < 1 ? P.dur : P.t, from = opt.clip ? Math.max(0, end - opt.clip) : 0; if (opt.clip && P.t >= 1 && P.t < opt.clip) end = Math.min(P.dur, opt.clip); if (!opt.clip) end = P.dur;
    if ((end - from) / opt.sp > MAXV) from = end - MAXV * opt.sp;
    const z = videoSize(+S.vidRes, !!S.vidWide), secs = (end - from) / opt.sp; plan = { from, to: end, fps: +S.vidFps, speed: opt.sp, w: z.w, h: z.h, rate: V.rate(z.w, z.h, +S.vidFps), hud: !!S.vidHud, sound: !!S.vidSound };
    for (const [k, v] of [['clip', opt.clip], ['vsp', opt.sp], ['vfps', S.vidFps], ['vres', S.vidRes], ['vwide', S.vidWide ? 1 : 0]]) vid.querySelectorAll(`[data-${k}]`).forEach((b) => b.classList.toggle('sel', +b.dataset[k] === +v));
    vid.querySelectorAll('[data-flag]').forEach((b) => b.classList.toggle('sel', !!S[b.dataset.flag]));
    vq('vdClip').textContent = `From ${mmss(from)} to ${mmss(end)}. ` + (opt.clip ? 'Pause the replay where the clip should end, then open this again to pick another part.' : P.dur / opt.sp > MAXV ? 'A video can be 3 minutes long: this is the last part.' : '');
    const took = V.takes(plan); vq('vdNote').textContent = `${z.w} × ${z.h}, ${mmss(secs)}, about ${Math.max(1, Math.round(secs * (plan.rate + 16e4) / 8 / 1e6))} MB. ` + (took ? `Takes about ${mmss(Math.max(1, took))}. ` : '') + (V.where()) + (plan.h > 720 && plan.fps > 60 ? ' 720p or 60 fps is about twice as fast to make.' : '');
    const why = V.unable(); vq('vdGo').disabled = !!why; if (why) vq('vdNote').textContent = why;
  }
  vid.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !P) return; const d = b.dataset;
    if (d.clip !== undefined) opt.clip = +d.clip; else if (d.vsp) opt.sp = +d.vsp; else if (d.vfps) S.vidFps = +d.vfps; else if (d.vres) S.vidRes = +d.vres; else if (d.vwide) S.vidWide = d.vwide === '1'; else if (d.flag) S[d.flag] = !S[d.flag]; else return;
    ctx.saveSettings(); syncVideo();
  });
  vq('vdClose').onclick = () => { if (!P || !P.video) vid.classList.add('hidden'); }; vq('vdOk').onclick = () => vid.classList.add('hidden');
  vq('vdStop').onclick = () => { V.cancel(); vq('vdTxt').textContent = 'Stopping...'; };
  vq('vdAgain').onclick = () => { view('vdSet'); syncVideo(); }; vq('vdCopy2').onclick = vq('vdCopy').onclick = () => ctx.ui.copyText(vq('vdRep').textContent, 'Report copied');
  vq('vdOpen').onclick = () => V.open(); vq('vdShare').onclick = () => V.share();
  vq('vdGo').onclick = async () => {
    const o = plan, at = P.t, fpsW = P.fps; view('vdRun'); vq('vdPc').textContent = '0%'; vq('vdTxt').textContent = 'Preparing...';
    P.playing = false; P.video = V; rp.quiet = true; const t0 = performance.now(), fill = vid.querySelector('.vdBar i'); let r;
    try {
      r = await V.run(P, o, { seek, advance }, (k, txt) => { const pc = Math.round(k * 100) + '%'; vq('vdPc').textContent = pc; fill.style.width = pc; const s = (performance.now() - t0) / 1000; vq('vdTxt').textContent = txt || (k > 0.02 ? 'About ' + mmss(s / k * (1 - k)) + ' left. Keep the game open.' : 'Drawing every picture of the video...'); });
    } catch (e) { console.error(e); r = { error: String(e && e.message || e) }; }
    P.video = null; P.fps = fpsW; seek(at);
    vq('vdRep').textContent = `Aimyard ${o.w}x${o.h} ${o.fps} fps ${mmss((o.to - o.from) / o.speed)}: ${r.error || 'saved'}\n${V.report()}`.trim();
    if (r.cancelled) { view('vdSet'); syncVideo(); ctx.ui.toast('Video cancelled, nothing was saved.'); } else if (r.error) { // never a quiet end: say it, and give something to send
      view('vdFail'); vq('vdWhy').textContent = r.error; vid.scrollTop = 0;
    } else { view('vdDone'); vq('vdMsg').textContent = r.text; vq('vdOpen').classList.toggle('hidden', !r.canOpen); vq('vdShare').classList.toggle('hidden', !r.canOpen); }
    rp.loop();
  };

  try { // the engine itself broke while a video was made: the page had to start again
    const e = sessionStorage.getItem('aimyard-video-failed'); sessionStorage.removeItem('aimyard-video-failed');
    if (e) { vid.classList.remove('hidden'); view('vdFail'); vq('vdAgain').classList.add('hidden'); vq('vdWhy').textContent = 'The native engine stopped: ' + e; vid.querySelector('#vdFail .note').textContent = 'The game now runs on the web engine. Choose Native again under GRAPHICS > Engine. This report says what the phone did:'; vq('vdRep').textContent = `Aimyard engine: ${e}\n${V.report()}`.trim(); }
  } catch (e) { console.error(e); }

  ctx.replay = { record, cut, back, pause, tick, fps, busy: () => !!(P && P.video), all, watch, seek: (t) => seek(t), save, load, openList, player: () => P, recorder: R, play: () => play(), openVideo, plan: () => plan, video: V, setFps: (f) => { P.fps = f; P.t0 = null; display(f); }, setSpeed: (v) => { P.speed = v; P.t0 = null; } };
}
