// Speed test (GRAPHICS tab): runs the player's own settings for a few seconds with the
// camera turning, without VSync, frame limit or dynamic resolution, and says what the
// device really does and which part is the limit.
const SECS = 6;

export function init(ctx) {
  const btn = document.getElementById('gfxBench'), out = document.getElementById('gfxBenchOut');
  if (!btn || !out) return;
  const { S } = ctx;
  let B = null;

  try { show(JSON.parse(localStorage.getItem('aimyard.bench') || 'null')); } catch (e) { /* no earlier result */ }

  btn.addEventListener('click', () => {
    if (B) return;
    if (ctx.getNet()) { out.textContent = 'Leave the online match first.'; return; }
    ctx.startGame(); ctx.setBench(true); ctx.emit('bench', true);
    B = { t: 0, warm: 1, dts: [], wait0: 0, idle: 0 };
    ctx.ui.toast('Speed test: hands off for ' + (SECS + 1) + ' seconds');
  });

  ctx.on('frame', (dt, now, state) => {
    if (!B) return;
    if (state !== 'play') { finish(false); return; } // left early
    const p = ctx.player; p.hp = 100;
    if (B.last !== undefined) {
      const d = now - B.last; // real time, dt is capped
      p.yaw += Math.min(0.05, d / 1000 * 1.2); p.pitch += -p.pitch * 0.05;
      if (B.warm > 0) { B.warm -= d / 1000; if (B.warm <= 0) { B.wait0 = ctx.waitMs(); B.shown0 = ctx.renderCount(); } } else { B.dts.push(d); B.t += d / 1000; }
    }
    B.last = now;
    if (B.t >= SECS) finish(true);
  });
  ctx.on('menuOpen', () => { if (B) finish(false); });

  function finish(ok) {
    const b = B; B = null;
    ctx.setBench(false);
    if (!ok) { out.textContent = 'Speed test stopped.'; return; }
    const d = b.dts.slice().sort((x, y) => x - y), n = d.length, slow = d.slice(-Math.max(1, Math.round(n / 100)));
    const waited = (ctx.waitMs() - b.wait0) / (b.t * 1000);
    const r = {
      fps: Math.round(n / b.t), low: Math.round(1000 * slow.length / slow.reduce((s, v) => s + v, 0)),
      wait: +waited.toFixed(2), engine: ctx.nativeGL ? 'native' : 'web', preset: S.gfxPreset, map: S.map,
      size: ctx.canvas.width + '×' + ctx.canvas.height, hz: Math.round(ctx.displayHz()),
    };
    try { localStorage.setItem('aimyard.bench', JSON.stringify(r)); } catch (e) { /* storage full */ }
    ctx.openMenu(); show(r);
    ctx.ui.toast(r.fps + ' fps average');
  }

  function show(r) {
    if (!r) return;
    const limit = r.wait >= (r.engine === 'web' ? 0.35 : 0.5) ? 'The GPU is the limit: a lower render scale or preset gives more fps.'
      : r.engine === 'web' ? '' : 'The game code is the limit, the GPU has room: more render scale is almost free.';
    out.innerHTML = `<b>${r.fps} fps</b> average, <b>${r.low}</b> in the slowest 1%. ${limit}<br><small>${r.engine} engine, ${r.preset}, ${r.map}, ${r.size}, ${r.hz} Hz display (it shows at most ${r.hz} pictures a second; every frame above that makes aim respond sooner)</small>`;
  }
}
