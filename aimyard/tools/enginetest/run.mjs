// Proves that the native engine draws the same picture as WebGL. For every case the game is
// opened twice with the same random numbers and the same clock: once with WebGL, once with a
// stand-in for the Android bridge that records the draw stream. The stream is then replayed
// by the real GlEngine.java on this PC's OpenGL ES driver (Mesa, the same one the browser is told to use) and the two pictures are compared.
// usage: node run.mjs <port> <java classpath> <outdir> [case...]      case = preset:map[:extra]
import { createRequire } from 'module'; import fs from 'fs'; import { execFileSync } from 'child_process';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [port, cp, out, ...only] = process.argv.slice(2);
const cases = only.length ? only : ['clean:courtyard', 'low:foundry', 'medium:courtyard', 'high:courtyard', 'ultra:prismlab', 'low:neon', 'high:neon', 'medium:gardens', 'low:verdant', 'medium:cloudspire', 'medium:room:orbs', 'clean:courtyard:beam'];
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'], env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', EGL_PLATFORM: 'surfaceless' } });
async function play(cs, native) {
  const [preset, map, extra] = cs.split(':'), lines = [];
  const p = await (await b.newContext({ viewport: { width: 640, height: 300 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', (e) => console.log(cs, 'PAGE ERROR', e.message)); p.on('console', (m) => { if (/error|warning/.test(m.type()) && !/404|GPU stall|GL Driver/.test(m.text())) console.log(cs, native ? 'native' : 'web', m.text().slice(0, 400)); });
  await p.addInitScript(([native]) => {
    let s = 12345; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    window.__T = 1000; performance.now = () => window.__T; Date.now = () => 1.7e12 + window.__T;
    window.MessageChannel = class { constructor() { this.port1 = {}; this.port2 = { postMessage() {} }; } }; window.requestAnimationFrame = () => 0;
    window.__rec = [];
    if (native) window.AimyardNative = { glStart: () => true, glReset() {}, takeGyro: () => '0,0', refreshRate: () => 120, recalibrate() {}, hasGyro: () => true, netPoll: () => '', lanStart() {}, lanList: () => '[]', netStop() {}, localIp: () => '',
      glSubmit(t, n) { window.__rec.push(n + ' ' + t); return '0,0'; } };
  }, [native]);
  await p.goto('http://localhost:' + port); await p.waitForFunction(() => window.__aimyard);
  const png = await p.evaluate(async ([preset, map, extra, native]) => {
    const A = __aimyard, S = A.S; S.vsync = true; S.sound = false; S.gfxShowFps = false; const step = (n) => { for (let i = 0; i < n; i++) { window.__T += 8; A.tick(); } };
    step(2); window.__aimyardGfx.applyPreset(preset);
    if (map === 'room') { S.trainCount = 0; A.startScenario(extra === 'orbs' ? 'swarm' : 'strafe'); } else { S.map = map; A.startGame(); }
    step(3); await new Promise((f) => setTimeout(f, 500)); step(3);
    if (map !== 'room') { A.freezeBot(true); const P = A.player, B = A.bot; B.pos.set(P.pos.x + 0.8, P.pos.y, P.pos.z - 5); B.prev.copy(B.pos); B.vel.set(0, 0, 0); P.yaw = 0.1; P.pitch = -0.05; if (extra === 'beam') { A.setWeapon('beam'); A.setFiring(true); } }
    step(30); if (extra === 'turn') { A.spin(6); step(6); }
    return native ? null : A.getCtx().canvas.toDataURL('image/png').split(',')[1];
  }, [preset, map, extra, native]);
  const name = `${out}/${cs.replace(/:/g, '-')}`;
  if (!native) fs.writeFileSync(name + '.web.png', Buffer.from(png, 'base64'));
  else { let k = 0; const f = fs.openSync(name + '.txt', 'w'); for (;;) { const part = await p.evaluate((k) => window.__rec.slice(k, k + 8).join('\n'), k); if (!part) break; fs.writeSync(f, part + '\n'); k += 8; } fs.closeSync(f); }
  await p.context().close(); return name;
}
let bad = 0; const queue = cases.slice();
await Promise.all([0, 1].map(async () => { while (queue.length) { const cs = queue.shift(); try {
  const [n] = await Promise.all([play(cs, false), play(cs, true)]);
  const log = execFileSync('java', ['-Djava.awt.headless=true', '-cp', cp, 'com.aimyard.game.Replay', n + '.txt', n + '.native.png'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, EGL_PLATFORM: 'surfaceless', JAVA_TOOL_OPTIONS: '', _JAVA_OPTIONS: '' } });
  const d = execFileSync('python3', [new URL('diff.py', import.meta.url).pathname, n + '.web.png', n + '.native.png'], { encoding: 'utf8' }).trim();
  const okay = +d.split(' ')[0] < 1 && !/GL errors [1-9]/.test(log); if (!okay) bad++; console.log(okay ? 'ok  ' : 'FAIL', cs, 'mean diff / share of pixels off by >24:', d, '|', log.trim().split('\n').slice(1).join(' ; '));
} catch (e) { bad++; console.log('FAIL', cs, String(e.stderr || e.message).slice(0, 900)); } } }));
await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
