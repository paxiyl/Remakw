// Aimyard - original arena aim-practice game.
// three.js renderer, Quake-style movement physics, strafing bot opponent,
// beam (tracking) and rail (flick) weapons, touch + gyroscope aiming.

import * as THREE from './three.module.js';
import * as ModMaps from './maps.js';
import * as ModGfx from './graphics.js';
import * as ModCross from './crosshair.js';
import * as ModVM from './viewmodel.js';
import * as ModProg from './progression.js';
import * as ModRoof from './rooftops.js';
import * as ModPerf from './perf.js';
import * as ModNet from './net.js';
import * as ModBench from './bench.js';
import { createBotAI, STYLES } from './botai.js';
import { createTraining } from './training.js';
import { createNativeGL } from './nativegl.js';

// ------------------------------------------------------------------ settings
// An imported backup is written on the next start, before any module reads or saves.
const BACKUP_KEYS = ['aimyard.settings', 'aimyard.stats', 'aimyard.progress', 'aimyard.chPresets', 'aimyard.customDrills'];
try {
  const pend = localStorage.getItem('aimyard.import');
  if (pend) { localStorage.removeItem('aimyard.import'); const o = JSON.parse(pend); for (const k of BACKUP_KEYS) if (typeof o[k] === 'string') localStorage.setItem(k, o[k]); }
} catch (e) { console.error('config import failed', e); }
const DEFAULTS = {
  map: 'courtyard', gyro: true, gyroFire: false, gyroScale: 1.5, gyroInv: false,
  touch: 0.22, mouse: 1.0, fov: 92, hitbox: 'cyl', skill: 3, botFire: true, air: true, res: 1.0,
  ctrlOp: 0.8, stickZone: 0.42, layout: null,
  gyroV: 1.0, tgtColor: '#ff2e63', hitSnd: 'tick', vol: 0.8,
  regen: true, regenDelay: 3, regenRate: 15, pickups: true,
  dash: true, vsync: false, fpsLimit: 0, envDetail: 'medium', dynRes: false,
  dashPower: 24, beamToggle: true, fireAim: false, botMoveSkill: 0,
  beamVis: true, enemyBeamVis: true, footsteps: true, dmgDir: true,
  chStyle: 'cross', chColor: '#7ff7ff', chSize: 9, chThick: 2, chGap: 0, chOutline: true,
  // 3.0: size of everything on screen (never touches the FOV number or sensitivity)
  viewZoom: 1.25, uiScale: 1.15, botScale: 1.1,
  // 3.0: effects, each one can be switched off
  hitCircle: true, hitX: false, wallFx: true, hitFx: true, dmgNums: true, railVis: true, enemyRailVis: true, killFx: true,
  // 3.0: movement and camera
  moveStyle: 'arena', camSmooth: true, strafeTilt: 0, speedo: false, stickMode: '8way',
  // 3.0: opponent
  botStyle: 'mixed', botJump: 15, botRail: 1, botRailTell: true, botRetreat: 'smart', botDash: true, botAdapt: false,
  // 3.0: match and training
  matchMode: 'endless', engine: 'native', trainAutoFire: false, trainCount: 3, trainPace: true, roomTheme: 'carbon', killSnd: 'chime',
};
let savedRaw = localStorage.getItem('aimyard.settings');
let saved = {};
try { saved = JSON.parse(savedRaw || '{}') || {}; } catch (e) { console.error('settings unreadable, using defaults', e); }
const S = Object.assign({}, DEFAULTS, saved);
// 3.0: everything saved by older versions is kept as it is; a copy goes aside before anything new is written
if (savedRaw && !localStorage.getItem('aimyard.settings.v2')) { try { localStorage.setItem('aimyard.settings.v2', savedRaw); } catch (e) { /* storage full */ } }
if (savedRaw && !('railVis' in saved)) { // whoever had hidden the beams wants the rail trails hidden too
  S.railVis = S.beamVis !== false; S.enemyRailVis = S.enemyBeamVis !== false;
}
const saveSettings = () => localStorage.setItem('aimyard.settings', JSON.stringify(S));
// 2.4: dynamic resolution made phones render at 60% (soft, blurry image); it is
// now opt-in, so switch it off once for everyone who had the old default
if ((+S.cfgVer || 0) < 24) { S.dynRes = false; S.cfgVer = 24; saveSettings(); }

// ------------------------------------------------------------------ event bus
const HOOKS = {};
function on(name, fn) { (HOOKS[name] || (HOOKS[name] = [])).push(fn); }
function emit(name, ...args) {
  const list = HOOKS[name]; if (!list) return;
  for (const fn of list) { try { fn(...args); } catch (e) { console.error('hook ' + name, e); } }
}

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
// online match adapter (net.js). null everywhere outside an online match, so the
// single-player game runs exactly the code it always did.
let NET = null;
const NATIVE = window.AimyardNative || null;

// ------------------------------------------------------------------ constants
// 1 unit ~ 1 metre. Speeds follow classic arena-shooter feel.
const TICK = 1 / 125;
const MAXSPEED = 10, ACCEL = 10, AIRACCEL = 1, FRICTION = 6, STOPSPEED = 3.1;
const AIRSTRAFE_ACCEL = 70, AIRSTRAFE_WISH = 0.95, AIRBRAKE = 2.8, AIRCONTROL = 130;
const GRAVITY = 25, JUMPVEL = 8.4, STEP = 0.56;
const PR = 0.42, PH = 1.75, EYE = 1.55;
// air dash: one per airtime, redirects and boosts horizontal speed
const DASH_SPEED = 13, DASH_UP = 2.6, DASH_CD = 0.45;
// player dash: a burst along the view direction (pitch included) at S.dashPower m/s,
// gravity paused for DASH_GLIDE s; works on the ground and in the air, recharged on landing
const DASH_GLIDE = 0.16, DASH_LIFT = 2.2;
const BEAM_RANGE = 24, BEAM_DMG = 6, BEAM_TICK = 0.05;
const RAIL_DMG = 80, RAIL_CD = 1.5;
const MAXHP = 200;

// ------------------------------------------------------------------ renderer
const canvas = document.getElementById('view');
// Android app: the picture goes to the native engine (nativegl.js -> GlEngine.java) and the
// WebView only shows the HUD and menus on top of it. Everywhere else: plain WebGL.
let nativeGL = null;
if (NATIVE && NATIVE.glStart && S.engine !== 'web') {
  try { if (NATIVE.glStart()) nativeGL = createNativeGL(NATIVE, canvas); } catch (e) { console.error('native engine', e); nativeGL = null; }
  if (nativeGL) document.documentElement.classList.add('native');
}
const renderer = new THREE.WebGLRenderer({ canvas, context: nativeGL ? nativeGL.gl : undefined, antialias: false, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(90, 1, 0.05, 520);
camera.rotation.order = 'YXZ';
scene.add(camera);

function hfovToV(h, aspect) {
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(h) / 2) / aspect));
}
// dynamic resolution: when the frame rate drops below the display refresh rate
// (or the FPS limit), the render scale steps down (to 60% at most) and climbs
// back when there is headroom. Only the pixel count changes, never the game.
let dynScale = 1, dynLow = 0, dynHigh = 0;
let hzCache = 0;
function displayHz() { return hzCache || (hzCache = readHz()); }
function readHz() {
  try { if (NATIVE && NATIVE.refreshRate) { const r = +NATIVE.refreshRate(); if (r >= 30 && r <= 500) return r; } } catch (e) { /* bridge optional */ }
  return 60;
}
function dynResUpdate(fps) {
  if (!S.dynRes) { if (dynScale !== 1) { dynScale = 1; resize(); } return; }
  // aim for the refresh rate but never chase more than 90 fps with pixels, and
  // never drop below 80%: a sharp image matters more than the last few frames
  let target = Math.min(displayHz(), 90);
  if (S.fpsLimit > 0) target = Math.min(target, S.fpsLimit);
  if (fps < target * 0.9 && dynScale > 0.8) {
    if (++dynLow >= 3) { dynScale = Math.max(0.8, Math.round((dynScale - 0.1) * 10) / 10); dynLow = 0; dynHigh = -4; resize(); }
  } else dynLow = 0;
  if (fps > target * 1.35 && dynScale < 1) {
    if (++dynHigh >= 6) { dynScale = Math.min(1, Math.round((dynScale + 0.1) * 10) / 10); dynHigh = 0; resize(); }
  } else if (dynHigh > 0) dynHigh = 0;
}
let hudT = 0;
let baseFov = 90, fovKick = 0;
function resize() {
  const w = innerWidth, h = innerHeight;
  // pixel budget: phones ~1.35 MP (about 1600x800 on a 20:9 screen, crisp edges),
  // desktops ~3.7 MP at render scale 1 (big screens no longer explode the cost)
  const base = Math.min(devicePixelRatio || 1, 2.5, Math.sqrt((isTouch ? 1.35e6 : 3.7e6) / (w * h)));
  renderer.setPixelRatio(base * S.res * dynScale);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // the FOV setting is horizontal at 4:3, widened for wider screens
  // "size on screen" then magnifies the picture without changing degrees per swipe
  const v = THREE.MathUtils.degToRad(hfovToV(S.fov, 4 / 3)) / 2;
  camera.fov = baseFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(v) / Math.max(0.7, Math.min(2, +S.viewZoom || 1))));
  camera.updateProjectionMatrix();
  emit('resize', w, h);
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ world
let boxes = [];          // collision AABBs {a:[x,y,z], b:[x,y,z]}
let worldGroup = null;
let spawns = [];
const matCache = new Map();
// World material: Lambert plus soft ambient-occlusion-like darkening toward the
// base of vertical surfaces, which gives walls and steps a smoother, deeper look.
function mat(color) {
  if (!matCache.has(color)) {
    const m = new THREE.MeshLambertMaterial({ color });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vWY;\nvarying float vNY;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;\nvNY = abs(normalize(mat3(modelMatrix) * objectNormal).y);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vWY;\nvarying float vNY;')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
          'float ao = mix(mix(0.58, 1.0, smoothstep(-0.1, 3.2, vWY)), 1.0, vNY);\n' +
          'float top = mix(1.0, 1.08, step(0.9, vNY) * step(0.5, vWY));\n' +
          'vec4 diffuseColor = vec4( diffuse * ao * top, opacity );');
    };
    matCache.set(color, m);
    emit('materialCreated', m, color);
  }
  return matCache.get(color);
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);

function addBox(x0, y0, z0, x1, y1, z1, color, solid = true) {
  const m = new THREE.Mesh(boxGeo, mat(color));
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.scale.set(x1 - x0, y1 - y0, z1 - z0);
  worldGroup.add(m);
  if (solid) boxes.push({ a: [x0, y0, z0], b: [x1, y1, z1] });
  return m;
}

// stairs: low end at s0, high end at s1 along the given axis ('x' or 'z');
// x0..x1 is the extent across the other horizontal axis.
function addStairs(axis, x0, x1, s0, s1, h0, h1, color) {
  const n = Math.max(1, Math.round((h1 - h0) / 0.5));
  for (let i = 0; i < n; i++) {
    const t = s0 + (s1 - s0) * (i / n);
    const lo = Math.min(t, s1), hi = Math.max(t, s1);
    const top = h0 + (h1 - h0) * ((i + 1) / n);
    if (axis === 'z') addBox(x0, 0, lo, x1, top, hi, color);
    else addBox(lo, 0, x0, hi, top, x1, color);
  }
}

// a wall slab along x (from xa to xb) at z0..z1 with round-topped arch openings
function addArchWall(xa, xb, z0, z1, height, arches, color) {
  // visual: extruded shape with arch holes
  const shape = new THREE.Shape();
  shape.moveTo(xa, 0); shape.lineTo(xb, 0); shape.lineTo(xb, height); shape.lineTo(xa, height); shape.lineTo(xa, 0);
  for (const ar of arches) {
    const hole = new THREE.Path();
    const r = ar.w / 2, cx = ar.x, spring = ar.h - r;
    hole.moveTo(cx - r, 0); hole.lineTo(cx - r, spring);
    hole.absarc(cx, spring, r, Math.PI, 0, true);
    hole.lineTo(cx + r, 0); hole.lineTo(cx - r, 0);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 12 });
  const m = new THREE.Mesh(geo, mat(color));
  m.position.z = z0;
  worldGroup.add(m);
  // collision: piers between arches, and a lintel above each opening
  const sorted = [...arches].sort((p, q) => p.x - q.x);
  let cur = xa;
  for (const ar of sorted) {
    const l = ar.x - ar.w / 2, r = ar.x + ar.w / 2;
    if (l > cur) boxes.push({ a: [cur, 0, z0], b: [l, height, z1] });
    boxes.push({ a: [l, ar.h - ar.w * 0.18, z0], b: [r, height, z1] });
    cur = r;
  }
  if (xb > cur) boxes.push({ a: [cur, 0, z0], b: [xb, height, z1] });
}

// same as addArchWall but running along z (rotated)
function addArchWallZ(za, zb, x0, x1, height, arches, color) {
  const shape = new THREE.Shape();
  shape.moveTo(za, 0); shape.lineTo(zb, 0); shape.lineTo(zb, height); shape.lineTo(za, height); shape.lineTo(za, 0);
  for (const ar of arches) {
    const hole = new THREE.Path();
    const r = ar.w / 2, cz = ar.z, spring = ar.h - r;
    hole.moveTo(cz - r, 0); hole.lineTo(cz - r, spring);
    hole.absarc(cz, spring, r, Math.PI, 0, true);
    hole.lineTo(cz + r, 0); hole.lineTo(cz - r, 0);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 12 });
  const m = new THREE.Mesh(geo, mat(color));
  // local x (along the wall) -> world z, extrusion depth -> world x in [x0, x1]
  m.rotation.y = -Math.PI / 2;
  m.position.x = x1;
  worldGroup.add(m);
  const sorted = [...arches].sort((p, q) => p.z - q.z);
  let cur = za;
  for (const ar of sorted) {
    const l = ar.z - ar.w / 2, r = ar.z + ar.w / 2;
    if (l > cur) boxes.push({ a: [x0, 0, cur], b: [x1, height, l] });
    boxes.push({ a: [x0, ar.h - ar.w * 0.18, l], b: [x1, height, r] });
    cur = r;
  }
  if (zb > cur) boxes.push({ a: [x0, 0, cur], b: [x1, height, zb] });
}

function addSpire(x, y, z, r, h, color) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), mat(color));
  m.position.set(x, y + h / 2, z);
  worldGroup.add(m);
}

function addTower(x, z, r, h, color, roof) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 20), mat(color));
  m.position.set(x, h / 2, z);
  worldGroup.add(m);
  const c = new THREE.Mesh(new THREE.ConeGeometry(r * 1.15, r * 1.6, 20), mat(roof));
  c.position.set(x, h + r * 0.8, z);
  worldGroup.add(c);
  const k = r * 0.8;
  boxes.push({ a: [x - k, 0, z - k], b: [x + k, h, z + k] });
}

// battlements along the top of a wall running along x or z
function addCrenels(axis, from, to, fixed0, fixed1, y, color) {
  for (let t = from; t < to - 0.5; t += 2.2) {
    if (axis === 'x') addBox(t, y, fixed0, Math.min(t + 1.1, to), y + 1.0, fixed1, color, false);
    else addBox(fixed0, y, t, fixed1, y + 1.0, Math.min(t + 1.1, to), color, false);
  }
}

// Look of the training rooms: flat, even light and a quiet grid, so targets are the
// brightest thing on screen. Colours come from S.roomTheme.
const ROOM_THEMES = {
  carbon: { bg: 0x0d1117, floor: ['#171d25', '#222b36'], wall: ['#1d2530', '#2b3644'], side: ['#161c25', '#222b37'], block: ['#283341', '#3b4a5c'], trim: 0x46e6f0 },
  steel: { bg: 0x59626d, floor: ['#4a525c', '#59626d'], wall: ['#6a7480', '#7b8692'], side: ['#5e6772', '#6d7783'], block: ['#7a8591', '#8f9aa6'], trim: 0xe8eef4 },
  light: { bg: 0xdfe5ea, floor: ['#c3cad1', '#aeb7c0'], wall: ['#e3e8ec', '#c9d1d8'], side: ['#d5dce2', '#bcc5cd'], block: ['#b3bcc6', '#98a3ae'], trim: 0x2c3a48 },
  neon: { bg: 0x0a0616, floor: ['#0d0820', '#3a1a78'], wall: ['#120a2b', '#5a22b0'], side: ['#0e0822', '#2b1a80'], block: ['#1c1040', '#7a35e0'], trim: 0xff4df0 },
};
const roomTex = new Map();
function roomLook(fogN, fogF) {
  const id = ROOM_THEMES[S.roomTheme] ? S.roomTheme : 'carbon', T = ROOM_THEMES[id];
  scene.background = new THREE.Color(T.bg); scene.fog = new THREE.Fog(T.bg, fogN * 1.6, fogF * 1.6);
  if (!roomTex.has(id)) {
    const mk = ([base, line]) => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = line; g.lineWidth = 6; g.strokeRect(0, 0, 256, 256);
      g.lineWidth = 2; g.globalAlpha = 0.45; g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return new THREE.MeshBasicMaterial({ map: t });
    };
    roomTex.set(id, { floor: mk(T.floor), wall: mk(T.wall), side: mk(T.side), block: mk(T.block), trim: new THREE.MeshBasicMaterial({ color: T.trim }) });
  }
  return roomTex.get(id);
}
// a box with a 3 m grid texture in world units on every face
function panel(x0, y0, z0, x1, y1, z1, material) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i) + cx, y = P.getY(i) + cy, z = P.getZ(i) + cz;
    if (Math.abs(N.getY(i)) > 0.5) U.setXY(i, x / 3, z / 3); else if (Math.abs(N.getX(i)) > 0.5) U.setXY(i, z / 3, y / 3); else U.setXY(i, x / 3, y / 3);
  }
  const m = new THREE.Mesh(g, material); m.position.set(cx, cy, cz); worldGroup.add(m);
  boxes.push({ a: [x0, y0, z0], b: [x1, y1, z1] });
}
function trimBox(x0, y0, z0, x1, y1, z1, material) {
  const m = new THREE.Mesh(boxGeo, material); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.scale.set(x1 - x0, y1 - y0, z1 - z0); worldGroup.add(m);
}

const MAPS = {
  // A grey, fogged castle courtyard: raised walkways, a gate wall with arches,
  // a round corner tower, spires on the battlements.
  courtyard() {
    const floor = 0x55585d, wall = 0x63676d, wall2 = 0x4c4f54, trim = 0x6f7379, spire = 0x5a5e63;
    scene.background = new THREE.Color(0x9ba4ae);
    scene.fog = new THREE.Fog(0x9ba4ae, 18, 95);
    const X = 36, Z = 26, H = 9;
    addBox(-X - 2, -1, -Z - 2, X + 2, 0, Z + 2, floor);
    addBox(-X - 1, 0, -Z - 1, X + 1, H, -Z, wall);      // north
    addBox(-X - 1, 0, Z, X + 1, H, Z + 1, wall);        // south
    addBox(-X - 1, 0, -Z, -X, H, Z, wall);              // west
    addBox(X, 0, -Z, X + 1, H, Z, wall);                // east
    addCrenels('x', -X - 1, X + 1, -Z - 1, -Z - 0.2, H, trim);
    addCrenels('x', -X - 1, X + 1, Z + 0.2, Z + 1, H, trim);
    addCrenels('z', -Z, Z, -X - 1, -X - 0.2, H, trim);
    addCrenels('z', -Z, Z, X + 0.2, X + 1, H, trim);
    for (let x = -X + 4; x <= X - 4; x += 12) { addSpire(x, H, -Z - 0.6, 0.8, 4.5, spire); addSpire(x + 6, H, Z + 0.6, 0.8, 4.5, spire); }
    for (let z = -Z + 6; z <= Z - 6; z += 13) { addSpire(-X - 0.6, H, z, 0.8, 4.5, spire); addSpire(X + 0.6, H, z, 0.8, 4.5, spire); }

    // north walkway (height 3) with stairs at both ends
    addBox(-28, 0, -Z, 28, 3, -19, wall2);
    addBox(-28, 3, -19.4, 28, 3.9, -19, trim, true);   // parapet
    addStairs('z', -32, -28, -12, -19, 0, 3, wall2);
    addBox(-32, 0, -Z, -28, 3, -19, wall2);
    addStairs('z', 28, 32, -12, -19, 0, 3, wall2);
    addBox(28, 0, -Z, 32, 3, -19, wall2);

    // gate wall across the yard with three arches
    addArchWall(-24, 24, 1.5, 3, 6.5, [{ x: -13, w: 4.2, h: 4.6 }, { x: 0, w: 5, h: 5.2 }, { x: 13, w: 4.2, h: 4.6 }], wall);
    addCrenels('x', -24, 24, 1.5, 3, 6.5, trim);
    addSpire(-24, 6.5, 2.25, 0.9, 5, spire); addSpire(24, 6.5, 2.25, 0.9, 5, spire);

    // south-west ledge with stairs, south-east tower
    addBox(-X, 0, 17, -14, 2, Z, wall2);
    addStairs('x', 17, 21, -14, -9, 0, 2, wall2);
    addBox(-14, 0, 21, -9, 2, Z, wall2);
    addTower(27, 16, 3.4, 13, wall, spire);

    // cover blocks and pillars
    addBox(-6, 0, 11, -2, 1.3, 13, trim);
    addBox(4, 0, 9, 6, 2.2, 11, wall2);
    addBox(-20, 0, -9, -18, 4, -7, wall);
    addBox(18, 0, -9, 20, 4, -7, wall);
    addBox(-3, 0, -10, 3, 1.1, -8, trim);

    spawns = [[-25, 0, 10], [25, 0, 8], [0, 3, -22], [-10, 0, -5], [12, 0, 18], [-28, 2, 22], [0, 0, 14], [20, 0, -14]];
    addJumpPad(-10, 0, -15, 2.2, 2.2, [0, 13, -4]);
    addJumpPad(10, 0, -15, 2.2, 2.2, [0, 13, -4]);
    addPickup('mega', 0, 3, -22.5);
    addPickup('health', -24, 2, 22); addPickup('health', 22, 0, 10); addPickup('health', -4, 0, -12);
  },

  // Night keep: dark maroon stone under a navy sky, tiers and ledges.
  dusk() {
    const floor = 0x5b3239, wall = 0x45262d, wall2 = 0x51303a, trim = 0x3a1f26;
    scene.background = new THREE.Color(0x0c1834);
    scene.fog = new THREE.Fog(0x14203a, 22, 85);
    const X = 28, Z = 28, H = 8;
    addBox(-X - 2, -1, -Z - 2, X + 2, 0, Z + 2, floor);
    addBox(-X - 1, 0, -Z - 1, X + 1, H, -Z, wall);
    addBox(-X - 1, 0, Z, X + 1, H, Z + 1, wall);
    addBox(-X - 1, 0, -Z, -X, H, Z, wall);
    addBox(X, 0, -Z, X + 1, H, Z, wall);
    addCrenels('x', -X - 1, X + 1, -Z - 1, -Z - 0.2, H, trim);
    addCrenels('x', -X - 1, X + 1, Z + 0.2, Z + 1, H, trim);
    // central dais
    addBox(-6, 0, -6, 6, 1.5, 6, wall2);
    addStairs('z', -2, 2, 9, 6, 0, 1.5, wall2);
    addStairs('z', -2, 2, -9, -6, 0, 1.5, wall2);
    addStairs('x', -2, 2, 9, 6, 0, 1.5, wall2);
    addStairs('x', -2, 2, -9, -6, 0, 1.5, wall2);
    // corner ledges (height 3.5)
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x0 = sx < 0 ? -X : X - 9, z0 = sz < 0 ? -Z : Z - 9;
      addBox(x0, 0, z0, x0 + 9, 3.5, z0 + 9, wall2);
      const sz0 = sz < 0 ? z0 + 9 : z0, sdir = sz < 0 ? 1 : -1;
      const sxa = sx < 0 ? x0 + 5.5 : x0 + 0.5;
      addStairs('z', sxa, sxa + 3, sz0 + sdir * 7, sz0, 0, 3.5, wall2);
    }
    // arch walls on east/west
    addArchWallZ(-12, 12, -18, -16.5, 5.5, [{ z: -5, w: 4, h: 4.2 }, { z: 5, w: 4, h: 4.2 }], wall);
    addArchWallZ(-12, 12, 16.5, 18, 5.5, [{ z: -5, w: 4, h: 4.2 }, { z: 5, w: 4, h: 4.2 }], wall);
    // pillars
    for (const [x, z] of [[-10, -14], [10, -14], [-10, 14], [10, 14]]) addBox(x - 0.8, 0, z - 0.8, x + 0.8, 6, z + 0.8, trim);
    spawns = [[0, 1.5, 0], [-20, 0, 0], [20, 0, 0], [0, 0, -20], [0, 0, 20], [-23, 3.5, -23], [23, 3.5, 23], [-12, 0, 12]];
    addPickup('mega', 0, 1.5, 0);
    addPickup('health', -23.5, 3.5, 23.5); addPickup('health', 23.5, 3.5, -23.5);
    addJumpPad(-13, 0, 0, 2.2, 2.2, [-3, 14, 0], 0xffa23a); addJumpPad(13, 0, 0, 2.2, 2.2, [3, 14, 0], 0xffa23a);
  },

  // Training room used by the scenarios: same dimensions as always, cleaner look.
  room() {
    const W = 15, F = -17, B = 12, H = 12, th = roomLook(14, 60);
    panel(-W - 1, -1, F - 1, W + 1, 0, B + 1, th.floor); panel(-W - 1, H, F - 1, W + 1, H + 1, B + 1, th.side);
    panel(-W - 1, 0, F - 1, W + 1, H, F, th.wall); panel(-W - 1, 0, B, W + 1, H, B + 1, th.wall);
    panel(-W - 1, 0, F, -W, H, B, th.side); panel(W, 0, F, W + 1, H, B, th.side);
    trimBox(-W, 0, F, W, 0.07, F + 0.07, th.trim); trimBox(-W, 0, F, -W + 0.07, 0.07, B, th.trim); trimBox(W - 0.07, 0, F, W, 0.07, B, th.trim);
    spawns = [[0, 0, 6]];
  },
  // Small arena for the duel and movement drills: pillars, two platforms, low cover.
  pit() {
    const X = 18, H = 9, th = roomLook(24, 90);
    panel(-X - 1, -1, -X - 1, X + 1, 0, X + 1, th.floor); panel(-X - 1, H, -X - 1, X + 1, H + 1, X + 1, th.side);
    panel(-X - 1, 0, -X - 1, X + 1, H, -X, th.wall); panel(-X - 1, 0, X, X + 1, H, X + 1, th.wall);
    panel(-X - 1, 0, -X, -X, H, X, th.side); panel(X, 0, -X, X + 1, H, X, th.side);
    for (const [x, z] of [[-7, -5], [7, 5]]) { panel(x - 1, 0, z - 1, x + 1, H, z + 1, th.block); trimBox(x - 1.04, 0, z - 1.04, x + 1.04, 0.08, z + 1.04, th.trim); }
    for (const [x, z] of [[6, -8], [-6, 8]]) { panel(x - 2.2, 0, z - 0.4, x + 2.2, 1.15, z + 0.4, th.block); trimBox(x - 2.2, 1.15, z - 0.42, x + 2.2, 1.21, z + 0.42, th.trim); }
    for (const s of [-1, 1]) {
      panel(s > 0 ? X - 5 : -X, 0, -4, s > 0 ? X : -X + 5, 1.6, 4, th.block);
      for (let i = 0; i < 4; i++) { const h = 0.4 * (4 - i), a = X - 5 - (i + 1) * 0.9; panel(s > 0 ? a : -a - 0.9, 0, -1.6, s > 0 ? a + 0.9 : -a, h, 1.6, th.block); }
      trimBox(s > 0 ? X - 5.04 : -X, 1.6, -4.04, s > 0 ? X : -X + 5.04, 1.66, 4.04, th.trim);
    }
    spawns = [[0, 0, 14], [0, 0, -14], [-13, 0, -13], [13, 0, 13], [-13, 0, 13], [13, 0, -13]];
  },

  // Flat open range for pure tracking practice.
  range() {
    scene.background = new THREE.Color(0xa9b2bb);
    scene.fog = new THREE.Fog(0xa9b2bb, 30, 140);
    const X = 50;
    addBox(-X - 2, -1, -X - 2, X + 2, 0, X + 2, 0x5e6166);
    const grid = new THREE.GridHelper(2 * X, 2 * X / 4, 0x6e7177, 0x686b70);
    grid.position.y = 0.01;
    worldGroup.add(grid);
    addBox(-X - 1, 0, -X - 1, X + 1, 3, -X, 0x6a6e74);
    addBox(-X - 1, 0, X, X + 1, 3, X + 1, 0x6a6e74);
    addBox(-X - 1, 0, -X, -X, 3, X, 0x6a6e74);
    addBox(X, 0, -X, X + 1, 3, X, 0x6a6e74);
    spawns = [[0, 0, 0], [-15, 0, -15], [15, 0, 15], [15, 0, -15], [-15, 0, 15]];
  },
};

// Map metadata for the menu. Modules can add maps with ctx.addMap().
const MAP_INFO = {
  courtyard: { name: 'Courtyard', desc: 'Grey fogged castle yard with arches and walkways.' },
  dusk: { name: 'Dusk Keep', desc: 'Maroon keep under a night sky, tiered ledges.' },
  range: { name: 'Open Range', desc: 'Flat open field for pure tracking.' },
  room: { name: 'Training Room', hidden: true },
  pit: { name: 'The Pit', hidden: true },
};
let pickups = [], pads = [];
let killY = -20, nav = null, mapBounds = null, currentMapName = null;
function buildMap(name) {
  if (worldGroup) scene.remove(worldGroup);
  worldGroup = new THREE.Group();
  boxes = []; pickups = []; pads = []; nav = null; mapBounds = null;
  const inf = MAP_INFO[name] || {};
  killY = inf.killY !== undefined ? inf.killY : -20;
  currentMapName = name;
  const m = MAPS[name] || MAPS.courtyard;
  (typeof m === 'function' ? m : m.build)();
  scene.add(worldGroup);
  ai.mapChanged();
  mapFog = scene.fog ? { color: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far } : null;
  emit('mapBuilt', { name, group: worldGroup, boxes, fog: mapFog, info: inf, bounds: mapBounds, nav });
}
let mapFog = null;

// Jump pad: walking onto it launches you with velocity [vx, vy, vz].
function addJumpPad(x, y, z, w, d, vel, color = 0x46e6f0) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w, d) / 2, Math.min(w, d) / 2 + 0.1, 0.18, 24), mat(0x2c3036));
  base.position.set(x, y + 0.09, z);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w, d) / 2 - 0.15, Math.min(w, d) / 2 - 0.15, 0.04, 24),
    new THREE.MeshBasicMaterial({ color }));
  glow.position.set(x, y + 0.2, z);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(w, d) / 2 - 0.3, 0.05, 6, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 }));
  ring.rotation.x = Math.PI / 2; ring.position.set(x, y + 0.4, z);
  ring.userData.dynamic = true;
  worldGroup.add(base, glow, ring);
  pads.push({ x, y, z, w, d, vel, ring, cd: 0 });
}
// Pickup: 'health' (+25) or 'mega' (+100), respawning.
function addPickup(kind, x, y, z) {
  const big = kind === 'mega';
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(big ? 0.38 : 0.25),
    new THREE.MeshLambertMaterial({ color: big ? 0xffa23a : 0x4dff9a, emissive: big ? 0xff7a00 : 0x1fd46a, emissiveIntensity: 0.7 }));
  m.position.set(x, y + 0.8, z);
  m.userData.dynamic = true;
  worldGroup.add(m);
  pickups.push({ kind, x, y, z, m, amount: big ? 100 : 25, respawn: big ? 35 : 15, t: 0 });
}

// lights
const hemi = new THREE.HemisphereLight(0xe4ebf3, 0x44474c, 1.75);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff8f0, 0.95);
sun.position.set(-0.5, 1, 0.35);
scene.add(sun);

// ------------------------------------------------------------------ collision
function collides(x, y, z) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x + PR > b.a[0] && x - PR < b.b[0] && y + PH > b.a[1] && y < b.b[1] && z + PR > b.a[2] && z - PR < b.b[2]) return b;
  }
  return null;
}
// highest walkable surface under the footprint that is no higher than y + maxUp
function groundAt(x, y, z, maxUp) {
  let g = -100;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x + PR > b.a[0] && x - PR < b.b[0] && z + PR > b.a[2] && z - PR < b.b[2]) {
      if (b.b[1] <= y + maxUp + 1e-4 && b.b[1] > g) g = b.b[1];
    }
  }
  return g;
}

let stepUp = 0; // stairs climbed since the last frame: the camera glides over them
function moveBody(e, dt) {
  const total = Math.max(Math.abs(e.vel.x), Math.abs(e.vel.y), Math.abs(e.vel.z)) * dt;
  const n = Math.max(1, Math.ceil(total / 0.15));
  const h = dt / n;
  for (let s = 0; s < n; s++) {
    // horizontal axes with step-up
    for (const ax of ['x', 'z']) {
      const d = e.vel[ax] * h;
      if (!d) continue;
      const nx = ax === 'x' ? e.pos.x + d : e.pos.x, nz = ax === 'z' ? e.pos.z + d : e.pos.z;
      if (!collides(nx, e.pos.y, nz)) { e.pos.x = nx; e.pos.z = nz; continue; }
      if (e.onGround) {
        const g = groundAt(nx, e.pos.y, nz, STEP);
        if (g > e.pos.y && g - e.pos.y <= STEP && !collides(nx, g + 0.001, nz)) {
          if (e === player) stepUp += g + 0.001 - e.pos.y;
          e.pos.x = nx; e.pos.z = nz; e.pos.y = g + 0.001; continue;
        }
      }
      e.vel[ax] = 0;
    }
    // vertical
    const dy = e.vel.y * h;
    const ny = e.pos.y + dy;
    const hit = collides(e.pos.x, ny, e.pos.z);
    if (!hit) e.pos.y = ny;
    else {
      if (dy < 0) { e.pos.y = groundAt(e.pos.x, e.pos.y, e.pos.z, 0.01); e.onGround = true; }
      e.vel.y = 0;
    }
  }
  // ground check
  const g = groundAt(e.pos.x, e.pos.y, e.pos.z, 0.02);
  if (e.vel.y <= 0 && e.pos.y - g < 0.03) { e.onGround = true; e.pos.y = Math.max(e.pos.y, g); }
  else if (e.vel.y > 0 || e.pos.y - g > 0.06) e.onGround = false;
}

// classic acceleration model: the source of strafe-jumping
function accelerate(e, wx, wz, wishspeed, accel, dt) {
  const cur = e.vel.x * wx + e.vel.z * wz;
  const add = wishspeed - cur;
  if (add <= 0) return;
  const a = Math.min(accel * dt * wishspeed, add);
  e.vel.x += a * wx; e.vel.z += a * wz;
}
function friction(e, dt) {
  const sp = Math.hypot(e.vel.x, e.vel.z);
  if (sp < 0.01) { e.vel.x = e.vel.z = 0; return; }
  const drop = Math.max(sp, STOPSPEED) * FRICTION * dt;
  const ns = Math.max(sp - drop, 0) / sp;
  e.vel.x *= ns; e.vel.z *= ns;
}
// holding only forward in the air steers the momentum toward where you look, without adding speed
function airControl(e, wx, wz, dt) {
  const sp = Math.hypot(e.vel.x, e.vel.z); if (sp < 0.5) return;
  let vx = e.vel.x / sp, vz = e.vel.z / sp;
  const dot = vx * wx + vz * wz; if (dot <= 0) return;
  const k = AIRCONTROL * dot * dot * dt;
  vx = vx * sp + wx * k; vz = vz * sp + wz * k;
  const l = Math.hypot(vx, vz) || 1;
  e.vel.x = vx / l * sp; e.vel.z = vz / l * sp;
}
// fwd/side in -1..1, yaw in radians; returns nothing, mutates e
function physicsStep(e, fwd, side, yaw, jump, dt, dash) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  // forward is -z at yaw 0
  let wx = -sy * fwd + cy * side, wz = -cy * fwd - sy * side;
  const len = Math.hypot(wx, wz);
  if (len > 0) { wx /= len; wz /= len; }
  // the bot uses partial input to walk slower (skill / edge caution); players always get full speed
  const wish = len > 0 ? MAXSPEED * (e === bot ? Math.min(1, len) : 1) : 0;

  e.dashCd = Math.max(0, (e.dashCd || 0) - dt);
  if (dash && typeof dash === 'object' && e.dashReady && e.dashCd <= 0 && (NET ? NET.rules.dash !== false : S.dash !== false)) {
    // directed burst: {x, y, z} unit direction, p = speed
    const p = dash.p, cur = e.vel.length();
    const sp = Math.max(p, Math.min(cur, p * 1.35)); // keep extra momentum, within reason
    e.vel.set(dash.x * sp, dash.y * sp, dash.z * sp);
    if (dash.y > -0.35) e.vel.y += DASH_LIFT;          // a level dash floats instead of sinking
    if (e.onGround && dash.y > -0.2) e.vel.y = Math.max(e.vel.y, 3.4); // from the ground: lift off
    if (e.vel.y > 0) e.onGround = false;
    e.dashT = DASH_GLIDE;
    e.dashReady = false; e.dashCd = DASH_CD;
    emit('dash', { who: e === player ? 'player' : 'bot', dir: [dash.x, dash.z], power: p });
    if (e === bot && bot.model) bot.model.dash = 0.3;
    dash = false;
  }
  if (dash && !e.onGround && e.dashReady && e.dashCd <= 0 && (NET ? NET.rules.dash !== false : S.dash !== false)) {
    // direction: movement input if any, otherwise where you are looking
    const dx = len > 0 ? wx : -sy, dz = len > 0 ? wz : -cy;
    const sp = Math.max(DASH_SPEED, Math.hypot(e.vel.x, e.vel.z));
    e.vel.x = dx * sp; e.vel.z = dz * sp;
    e.vel.y = Math.max(e.vel.y, DASH_UP);
    e.dashReady = false; e.dashCd = DASH_CD;
    emit('dash', { who: e === player ? 'player' : 'bot', dir: [dx, dz] });
    if (e === bot && bot.model) bot.model.dash = 0.25;
  }

  // arena movement (player only): jumps still count a moment after running off a ledge
  const arena = e === player && S.moveStyle !== 'classic';
  if (e.onGround) { e.coyote = 0.09; } else e.coyote = Math.max(0, (e.coyote || 0) - dt);
  if (jump && (e.onGround || (arena && e.coyote > 0 && e.vel.y <= 0))) {
    e.vel.y = JUMPVEL; e.onGround = false; e.coyote = 0;
  }
  if (e.onGround) {
    friction(e, dt);
    accelerate(e, wx, wz, wish, ACCEL, dt);
  } else {
    if (e.air && fwd === 0 && side !== 0) accelerate(e, wx, wz, AIRSTRAFE_WISH, AIRSTRAFE_ACCEL, dt);
    else {
      // pushing against your own momentum brakes harder, so a bad jump can be saved
      const against = arena && e.air && wish > 0 && e.vel.x * wx + e.vel.z * wz < 0;
      accelerate(e, wx, wz, wish, against ? AIRBRAKE : AIRACCEL, dt);
      if (arena && e.air && fwd > 0 && side === 0) airControl(e, wx, wz, dt);
    }
    if (e.dashT > 0) e.dashT -= dt; else e.vel.y -= GRAVITY * dt;
  }
  if (e.onGround) e.vel.y = Math.min(e.vel.y, 0);
  moveBody(e, dt);
  if (e.onGround) e.dashReady = true;
}

// ------------------------------------------------------------------ rays
function rayBox(o, d, b, tmax) {
  let t0 = 0, t1 = tmax;
  for (let i = 0; i < 3; i++) {
    const oi = i === 0 ? o.x : i === 1 ? o.y : o.z, di = i === 0 ? d.x : i === 1 ? d.y : d.z;
    if (Math.abs(di) < 1e-9) { if (oi < b.a[i] || oi > b.b[i]) return Infinity; continue; }
    let ta = (b.a[i] - oi) / di, tb = (b.b[i] - oi) / di;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return Infinity;
  }
  return t0;
}
function rayWorld(o, d, tmax) {
  let best = tmax;
  for (const b of boxes) { const t = rayBox(o, d, b, best); if (t < best) best = t; }
  return best;
}
// vertical cylinder hitbox
function rayCylinder(o, d, cx, cz, r, y0, y1, tmax) {
  let best = Infinity;
  const ox = o.x - cx, oz = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && t < tmax) { const y = o.y + d.y * t; if (y >= y0 && y <= y1) best = t; }
    }
  }
  for (const yy of [y0, y1]) {
    if (Math.abs(d.y) < 1e-9) continue;
    const t = (yy - o.y) / d.y;
    if (t >= 0 && t < Math.min(best, tmax)) {
      const px = ox + d.x * t, pz = oz + d.z * t;
      if (px * px + pz * pz <= r * r) best = t;
    }
  }
  return best;
}

// ------------------------------------------------------------------ audio
let actx = null, beamOsc = null, beamGain = null, master = null;
function audioInit() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  actx = new (window.AudioContext || window.webkitAudioContext)();
  master = actx.createGain(); master.gain.value = S.vol; master.connect(actx.destination);
  beamGain = actx.createGain(); beamGain.gain.value = 0; beamGain.connect(master);
  beamOsc = actx.createOscillator(); beamOsc.type = 'sawtooth'; beamOsc.frequency.value = 92;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
  beamOsc.connect(f); f.connect(beamGain); beamOsc.start();
}
function blip(freq, dur, type = 'square', vol = 0.12, slide = 0) {
  if (!actx) return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noiseBurst(dur, vol = 0.2, freq = 1800) {
  if (!actx) return;
  const t = actx.currentTime, len = Math.floor(actx.sampleRate * dur);
  const buf = actx.createBuffer(1, len, actx.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = actx.createBufferSource(); src.buffer = buf;
  const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.7;
  const g = actx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start(t);
}
// footsteps: one cached noise buffer, played through a fresh filter / panner
let stepBuf = null;
function stepSound(vol, pan, tone) {
  if (!actx || vol < 0.004) return;
  if (!stepBuf) {
    const len = Math.floor(actx.sampleRate * 0.09);
    stepBuf = actx.createBuffer(1, len, actx.sampleRate);
    const ch = stepBuf.getChannelData(0);
    for (let i = 0; i < len; i++) { const e = i / len; ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - e, 3) * (e < 0.04 ? e / 0.04 : 1); }
  }
  const t = actx.currentTime, src = actx.createBufferSource(); src.buffer = stepBuf;
  src.playbackRate.value = 0.85 + Math.random() * 0.3;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = tone * (0.85 + Math.random() * 0.3); f.Q.value = 1.2;
  const g = actx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g);
  if (actx.createStereoPanner && pan) { const p = actx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(master); }
  else g.connect(master);
  src.start(t);
}
// a sound at a world position: quieter with distance, panned left / right of the camera
const _sndV = new THREE.Vector3();
function worldSound(pos, near, fn) {
  _sndV.copy(pos).sub(camera.position);
  const d = _sndV.length(), vol = 1 / (1 + Math.max(0, d - 1) / near);
  const yaw = camera.rotation.y, rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const pan = d > 0.01 ? (_sndV.x * rx + _sndV.z * rz) / d * 0.8 : 0;
  fn(vol, pan);
}
const sfx = {
  step: (k) => { if (S.footsteps !== false) stepSound(0.11 * k, 0, 700); },
  land: (k) => { stepSound(0.08 + 0.22 * k, 0, 420); if (k > 0.5) blip(90, 0.12, 'sine', 0.12 * k, 0.6); },
  botStep: (pos, k) => { if (S.footsteps !== false) worldSound(pos, 7, (v, p) => stepSound(0.2 * k * v, p, 900)); },
  botLand: (pos, k) => worldSound(pos, 7, (v, p) => stepSound((0.12 + 0.25 * k) * v, p, 500)),
  botJet: (pos) => worldSound(pos, 9, (v) => { if (v > 0.05) noiseBurst(0.18, 0.12 * v, 700); }),
  hit: (dmg) => {
    const big = dmg > 40;
    if (S.hitSnd === 'off') return;
    if (S.hitSnd === 'pop') blip(big ? 300 : 620, big ? 0.16 : 0.06, 'sine', big ? 0.3 : 0.16, 0.5);
    else if (S.hitSnd === 'bell') { blip(big ? 880 : 1760, big ? 0.5 : 0.12, 'sine', big ? 0.2 : 0.09); if (big) blip(1320, 0.4, 'sine', 0.08); }
    else blip(big ? 520 : 1250 + Math.random() * 120, big ? 0.18 : 0.05, 'square', big ? 0.16 : 0.07);
  },
  rail: () => { noiseBurst(0.35, 0.25, 2400); blip(1400, 0.4, 'sawtooth', 0.08, 0.15); },
  frag: () => {
    if (S.killSnd === 'off') return;
    if (S.killSnd === 'crunch') { noiseBurst(0.12, 0.35, 1300); blip(190, 0.16, 'square', 0.16, 0.4); return; }
    if (S.killSnd === 'zap') { blip(1900, 0.22, 'sawtooth', 0.13, 0.12); setTimeout(() => blip(700, 0.1, 'sine', 0.16, 0.5), 50); return; }
    blip(660, 0.12, 'triangle', 0.2); setTimeout(() => blip(990, 0.2, 'triangle', 0.2), 90);
  },
  pop: () => { blip(740, 0.08, 'triangle', 0.16, 1.5); },
  // the bot charging its rail: a rising whine you can place by ear
  charge: (pos, t) => worldSound(pos, 14, (v) => blip(420, Math.max(0.2, t), 'sine', 0.16 * v, 3.2)),
  hurt: () => blip(180, 0.08, 'sawtooth', 0.08, 0.6),
  jump: () => blip(240, 0.06, 'triangle', 0.04, 1.6),
  die: () => blip(300, 0.6, 'sawtooth', 0.15, 0.2),
  swap: () => blip(700, 0.04, 'square', 0.05),
  dash: () => { noiseBurst(0.22, 0.22, 900); blip(260, 0.16, 'sine', 0.07, 2.6); },
};

// ------------------------------------------------------------------ player
const player = {
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), onGround: false, air: S.air,
  yaw: 0, pitch: 0, hp: MAXHP, weapon: 'beam', railCd: 0, beamCd: 0,
  kills: 0, deaths: 0, beamShots: 0, beamHits: 0, railShots: 0, railHits: 0,
  prev: new THREE.Vector3(), rpos: new THREE.Vector3(), dashReady: true, dashCd: 0,
};
function spawnPlayer() {
  if (deathT > 0 || document.getElementById('deathOv').classList.contains('on')) {
    deathT = 0; document.getElementById('deathOv').classList.remove('on');
  }
  hudEl.classList.remove('dead');
  const sf = document.getElementById('spawnFade');
  if (sf && state === 'play') { sf.classList.remove('go'); void sf.offsetWidth; sf.classList.add('go'); }
  hurtFlash = 0; dmgDirT = 0; pStep = 0;
  const sp = NET ? NET.pickSpawn(spawns) : spawns[Math.floor(Math.random() * spawns.length)];
  player.pos.set(sp[0], sp[1] + 0.01, sp[2]);
  player.vel.set(0, 0, 0);
  player.hp = MAXHP;
  // face roughly toward the middle
  player.yaw = sp.length > 3 ? sp[3] : Math.atan2(sp[0], sp[2]);
  player.pitch = 0;
  player.dashReady = true;
  player.prev.copy(player.pos); player.rpos.copy(player.pos);
  resetPlayerHistory();
  if (NET) NET.spawned();
}

// ------------------------------------------------------------------ viewmodel
const vm = new THREE.Group();
camera.add(vm);
vm.position.set(0.2, -0.22, -0.38);
vm.scale.setScalar(0.5);
function makeGun(core) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.42), new THREE.MeshLambertMaterial({ color: 0x2a3036 }));
  body.position.z = -0.05;
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.3), new THREE.MeshLambertMaterial({ color: 0x3c444c }));
  top.position.set(0, 0.07, -0.03);
  const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.22, 10),
    new THREE.MeshBasicMaterial({ color: core }));
  coil.rotation.x = Math.PI / 2; coil.position.set(0, 0.0, -0.3);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.07), new THREE.MeshLambertMaterial({ color: 0x1d2226 }));
  grip.position.set(0, -0.1, 0.08); grip.rotation.x = 0.3;
  g.add(body, top, coil, grip);
  return g;
}
const gunBeam = makeGun(0x46e6f0), gunRail = makeGun(0xb07cff);
gunRail.scale.set(1, 1, 1.25);
vm.add(gunBeam, gunRail);
const muzzleLocal = new THREE.Vector3(0.2, -0.21, -0.6);

// effect colors that gun skins may change
const FX = { railColor: 0xb07cff };
// beam visual
const beamMat = new THREE.MeshBasicMaterial({ color: 0x8ff6ff, transparent: true, opacity: 0.85, depthWrite: false });
const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.008, 1, 6, 1, true), beamMat);
beamMesh.visible = false;
scene.add(beamMesh);
const beamGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 1, 8, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x46e6f0, transparent: true, opacity: 0.22, depthWrite: false }));
beamMesh.add(beamGlow);

const trails = [];
// mine: true for your own rail. Each side can be hidden in the settings.
function addTrail(from, to, color, mine = false) {
  if (mine ? S.railVis === false : S.enemyRailVis === false) return;
  const len = from.distanceTo(to);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.006, len, 6, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
  m.position.copy(from).lerp(to, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  scene.add(m);
  trails.push({ m, t: 0, life: run ? 0.25 : 0.6 });
}

// sparks
const sparkGeo = new THREE.BufferGeometry();
const SPARKS = 160;
const sparkPos = new Float32Array(SPARKS * 3), sparkVel = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS);
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xbff9ff, size: 0.07, transparent: true, depthWrite: false }));
sparks.frustumCulled = false;
scene.add(sparks);
let sparkIdx = 0;
function emitSparks(p, n, speed) {
  for (let i = 0; i < n; i++) {
    const k = sparkIdx = (sparkIdx + 1) % SPARKS;
    sparkPos[k * 3] = p.x; sparkPos[k * 3 + 1] = p.y; sparkPos[k * 3 + 2] = p.z;
    sparkVel[k * 3] = (Math.random() - 0.5) * speed; sparkVel[k * 3 + 1] = Math.random() * speed; sparkVel[k * 3 + 2] = (Math.random() - 0.5) * speed;
    sparkLife[k] = 0.3 + Math.random() * 0.3;
  }
}
// effect toggles: impacts on the world, and impacts on the enemy or a target
function wallSparks(p, n, speed) { if (S.wallFx !== false) emitSparks(p, n, speed); }
function hitSparks(p, n, speed) { if (S.hitFx !== false) emitSparks(p, n, speed); }
function killSparks(p, n, speed) { if (S.killFx !== false) emitSparks(p, n, speed); }
let sparksLive = true;
function updateSparks(dt) {
  if (!sparksLive && !sparkLife.some((v) => v > 0)) return; // nothing in the air: no work, no upload
  sparksLive = false;
  for (let k = 0; k < SPARKS; k++) {
    if (sparkLife[k] <= 0) { sparkPos[k * 3 + 1] = -999; continue; }
    sparkLife[k] -= dt; sparksLive = true;
    sparkVel[k * 3 + 1] -= 12 * dt;
    sparkPos[k * 3] += sparkVel[k * 3] * dt; sparkPos[k * 3 + 1] += sparkVel[k * 3 + 1] * dt; sparkPos[k * 3 + 2] += sparkVel[k * 3 + 2] * dt;
  }
  sparkGeo.attributes.position.needsUpdate = true;
}

// ------------------------------------------------------------------ bot
// Original opponent: an armored runner with a helmet visor and a small dash
// thruster pack. Jointed (hips, knees, shoulders, elbows, neck) so the run,
// strafe, airborne and aim poses read clearly at a distance. The joints are bones
// of one skeleton and every rigid part is rigidly skinned to its bone, merged per
// material: the whole figure is 3 draw calls and ~2.5k triangles.
// list: [geometry, matrix, boneIndex]; returns one non-indexed geometry with rigid skin weights
function mergeGeos(list) {
  let n = 0;
  const parts = list.map(([geo, mtx, bone]) => { const g = (geo.index ? geo.toNonIndexed() : geo.clone()); g.applyMatrix4(mtx); n += g.attributes.position.count; return [g, bone]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  let o = 0;
  for (const [g, bone] of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < c; i++) { si[(o + i) * 4] = bone; sw[(o + i) * 4] = 1; }
    o += c; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  out.computeBoundingSphere();
  return out;
}
const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bs = new THREE.Vector3(), _bp = new THREE.Vector3();
function at(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(_bp.set(x, y, z), _bq.setFromEuler(_be.set(rx, ry, rz)), _bs.set(sx, sy, sz));
}
function makeBotModel() {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ'; // yaw first, then the death fall tips it over backward
  const armor = new THREE.MeshLambertMaterial({ color: 0xd9dde2 });
  const suit = new THREE.MeshLambertMaterial({ color: 0x2b2f35 });
  const accent = new THREE.MeshBasicMaterial({ color: 0xffa23a });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb468, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 12);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const ball = (r) => new THREE.SphereGeometry(r, 14, 10);
  const cyl = (r0, r1, h, s = 12) => new THREE.CylinderGeometry(r0, r1, h, s);
  const cone = (r, h) => new THREE.ConeGeometry(r, h, 10, 1, true);
  // parts are collected per material in bone space, moved to the bind pose at the end
  const bones = [], parts = { armor: [], suit: [], accent: [], flame: [] };
  const rigid = (bone, spec) => {
    for (const [k, list] of Object.entries(spec)) for (const [geo, mtx] of list) parts[k].push([geo, mtx, bone]);
  };
  const joint = (parent, x, y, z) => { const j = new THREE.Bone(); j.position.set(x, y, z); parent.add(j); bones.push(j); return j; };
  const PI = Math.PI;

  // ---- pelvis
  const hips = joint(g, 0, 0.94, 0);
  rigid(hips, {
    suit: [[cap(0.15, 0.15), at(0, 0, 0, 0, 0, PI / 2, 1, 1, 0.85)]],
    armor: [
      [box(0.36, 0.07, 0.25), at(0, 0.075, 0)],                         // belt
      [box(0.12, 0.15, 0.04), at(0, -0.03, -0.125, 0.12)],              // front plate
      [box(0.08, 0.1, 0.12), at(-0.19, 0.01, 0.02, 0, 0, 0.12)],        // hip pouches
      [box(0.08, 0.1, 0.12), at(0.19, 0.01, 0.02, 0, 0, -0.12)],
    ],
    accent: [[box(0.06, 0.035, 0.012), at(0, 0.075, -0.128)], [box(0.012, 0.05, 0.1), at(-0.232, 0.01, 0.02)], [box(0.012, 0.05, 0.1), at(0.232, 0.01, 0.02)]],
  });
  // ---- abdomen + chest (separate bones: breathing, counter-twist, flinch)
  const spine = joint(hips, 0, 0.1, 0);
  rigid(spine, {
    suit: [[cyl(0.165, 0.19, 0.24), at(0, 0.11, 0, 0, 0, 0, 1, 1, 0.7)]],
    armor: [[box(0.26, 0.08, 0.05), at(0, 0.07, -0.115, 0.1)], [box(0.28, 0.08, 0.05), at(0, 0.165, -0.12, 0.02)]],
  });
  const chest = joint(spine, 0, 0.22, 0);
  rigid(chest, {
    suit: [[cyl(0.2, 0.165, 0.3, 14), at(0, 0.1, 0, 0, 0, 0, 1, 1, 0.7)], [cyl(0.068, 0.078, 0.1), at(0, 0.28, 0)]],
    armor: [
      [box(0.42, 0.22, 0.08), at(0, 0.12, -0.11, -0.14)],               // chest plate
      [box(0.34, 0.05, 0.22), at(0, 0.235, -0.01)],                     // collar
      [ball(0.105), at(-0.255, 0.18, 0, 0, 0, 0.25, 1.2, 0.78, 1.1)],   // shoulder pads
      [ball(0.105), at(0.255, 0.18, 0, 0, 0, -0.25, 1.2, 0.78, 1.1)],
      [box(0.36, 0.2, 0.05), at(0, 0.11, 0.12)],                        // back plate
    ],
    accent: [
      [box(0.22, 0.022, 0.012), at(0, 0.17, -0.155, -0.14)],
      [box(0.06, 0.06, 0.012), at(0, 0.08, -0.152, -0.14)],             // core light
      [box(0.13, 0.016, 0.06), at(-0.27, 0.215, 0, 0, 0, 0.25)], [box(0.13, 0.016, 0.06), at(0.27, 0.215, 0, 0, 0, -0.25)],
    ],
  });
  // ---- thruster pack with two jets (bones scale the flames)
  const pack = joint(chest, 0, 0.1, 0.19);
  rigid(pack, {
    armor: [[box(0.28, 0.26, 0.1), at(0, 0, 0)], [box(0.3, 0.05, 0.12), at(0, 0.14, 0)]],
    suit: [[cyl(0.045, 0.06, 0.08), at(-0.08, -0.16, 0.01)], [cyl(0.045, 0.06, 0.08), at(0.08, -0.16, 0.01)], [box(0.16, 0.18, 0.02), at(0, 0.01, 0.055)]],
    accent: [[box(0.014, 0.2, 0.012), at(-0.11, 0, 0.056)], [box(0.014, 0.2, 0.012), at(0.11, 0, 0.056)], [cyl(0.03, 0.03, 0.012), at(-0.08, -0.2, 0.01)], [cyl(0.03, 0.03, 0.012), at(0.08, -0.2, 0.01)]],
  });
  const jetL = joint(pack, -0.08, -0.2, 0.01), jetR = joint(pack, 0.08, -0.2, 0.01);
  for (const j of [jetL, jetR]) rigid(j, { flame: [[cone(0.045, 0.32), at(0, -0.16, 0, PI)], [cone(0.022, 0.2), at(0, -0.1, 0, PI)]] });
  // ---- head
  const neck = joint(chest, 0, 0.3, 0);
  rigid(neck, {
    armor: [
      [ball(0.135), at(0, 0.1, 0.01, 0, 0, 0, 1, 1.1, 1.1)],             // helmet
      [box(0.03, 0.07, 0.2), at(0, 0.235, 0.03)],                       // crest fin
      [cyl(0.045, 0.045, 0.05), at(-0.135, 0.09, 0.01, 0, 0, PI / 2)],  // ear pods
      [cyl(0.045, 0.045, 0.05), at(0.135, 0.09, 0.01, 0, 0, PI / 2)],
    ],
    suit: [[ball(0.112), at(0, 0.07, -0.07, 0, 0, 0, 1.05, 0.72, 0.8)], [cyl(0.07, 0.08, 0.07), at(0, -0.01, 0)]],
    accent: [[ball(0.1), at(0, 0.11, -0.066, 0, 0, 0, 1.14, 0.32, 0.86)], [cyl(0.02, 0.02, 0.012), at(-0.162, 0.09, 0.01, 0, 0, PI / 2)], [cyl(0.02, 0.02, 0.012), at(0.162, 0.09, 0.01, 0, 0, PI / 2)]],
  });
  // ---- arms
  const mkArm = (side) => {
    const sh = joint(chest, side * 0.255, 0.15, 0);
    rigid(sh, { suit: [[cap(0.056, 0.2), at(0, -0.14, 0)]], armor: [[cap(0.066, 0.09), at(side * 0.01, -0.1, 0)]], accent: [[box(0.012, 0.07, 0.012), at(side * 0.068, -0.1, -0.02)]] });
    const el = joint(sh, 0, -0.29, 0);
    rigid(el, {
      suit: [[cap(0.05, 0.18), at(0, -0.13, 0)], [ball(0.05), at(0, 0, 0)]],
      armor: [[cyl(0.064, 0.056, 0.14), at(0, -0.15, 0)], [box(0.075, 0.09, 0.1), at(0, -0.29, 0)]],
      accent: [[box(0.012, 0.09, 0.012), at(side * 0.064, -0.15, -0.03)]],
    });
    return { sh, el };
  };
  const L = mkArm(-1), R = mkArm(1);
  // compact blaster in the right hand: barrel along the forearm (local -Y), grip below (+Z)
  rigid(R.el, {
    suit: [[box(0.075, 0.4, 0.095), at(0, -0.43, -0.045)], [box(0.05, 0.05, 0.12), at(0, -0.31, 0.03, -0.3)], [cyl(0.03, 0.03, 0.1), at(0, -0.66, -0.06)]],
    armor: [[box(0.055, 0.24, 0.035), at(0, -0.45, -0.105)], [box(0.085, 0.12, 0.07), at(0, -0.36, -0.03)]],
    accent: [[cyl(0.024, 0.024, 0.02), at(0, -0.715, -0.06)], [box(0.08, 0.012, 0.012), at(0, -0.5, -0.125)]],
  });
  // ---- legs: thigh, shin, foot (the ankle keeps the foot level and does the toe-off)
  const mkLeg = (side) => {
    const hip = joint(hips, side * 0.11, -0.04, 0);
    rigid(hip, {
      suit: [[cap(0.078, 0.28), at(0, -0.21, 0)]],
      armor: [[box(0.13, 0.22, 0.055), at(side * 0.01, -0.18, -0.07, 0.06)], [box(0.05, 0.18, 0.1), at(side * 0.08, -0.2, 0)]],
      accent: [[box(0.012, 0.12, 0.012), at(side * 0.106, -0.2, -0.02)]],
    });
    const knee = joint(hip, 0, -0.43, 0);
    rigid(knee, {
      suit: [[cap(0.062, 0.27), at(0, -0.2, 0)]],
      armor: [[ball(0.072), at(0, 0, -0.045, 0, 0, 0, 1, 1, 0.8)], [box(0.11, 0.26, 0.065), at(0, -0.2, -0.05)]],
      accent: [[box(0.07, 0.012, 0.012), at(0, -0.1, -0.085)]],
    });
    const ankle = joint(knee, 0, -0.42, 0);
    rigid(ankle, {
      armor: [[box(0.125, 0.085, 0.27), at(0, -0.02, -0.05)], [box(0.115, 0.06, 0.08), at(0, 0.03, 0.05)]],
      suit: [[box(0.13, 0.025, 0.28), at(0, -0.07, -0.05)]],
      accent: [[box(0.1, 0.014, 0.012), at(0, -0.01, -0.186)]],
    });
    return { hip, knee, ankle };
  };
  const LL = mkLeg(-1), RL = mkLeg(1);
  // bind pose: bake each part into model space and skin it rigidly to its bone
  g.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const k of ['armor', 'suit', 'accent', 'flame']) {
    const list = parts[k].map(([geo, mtx, bone]) => [geo, new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, mtx), bones.indexOf(bone)]);
    const mesh = new THREE.SkinnedMesh(mergeGeos(list), k === 'armor' ? armor : k === 'suit' ? suit : k === 'accent' ? accent : flameMat);
    mesh.frustumCulled = false; // posed by bones: the bind-pose bounds don't follow the animation
    if (k === 'flame') { mesh.renderOrder = 6; mesh.userData.noXray = true; mesh.userData.flame = true; }
    mesh.bind(skeleton);
    g.add(mesh);
  }
  for (const list of Object.values(parts)) for (const [geo] of list) geo.dispose();
  return {
    g, hips, spine, chest, neck, pack, jetL, jetR,
    legL: LL.hip, legR: RL.hip, kneeL: LL.knee, kneeR: RL.knee, ankleL: LL.ankle, ankleR: RL.ankle,
    armL: L.sh, armR: R.sh, elbowL: L.el, elbowR: R.el,
    phase: 0, air: 0, dash: 0, lean: 0, roll: 0, twist: 0, land: 0, flinch: 0, recoil: 0, jet: 0, t: 0,
    wasGround: true, lastVy: 0, dead: -1,
  };
}

function makeHitbox(kind) {
  const grp = new THREE.Group();
  const lm = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  if (kind === 'box') {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(PR * 2, PH, PR * 2)), lm);
    e.position.y = PH / 2; grp.add(e);
  } else {
    const r = 0.5, seg = 28;
    const pts = [];
    for (const y of [0, PH]) for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      pts.push(Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r);
    }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; pts.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a) * r, PH, Math.sin(a) * r); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    grp.add(new THREE.LineSegments(geo, lm));
  }
  return grp;
}

const bot = {
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), onGround: false, air: true,
  hp: MAXHP, yaw: 0, model: null, hitbox: null, alive: true, respawn: 0,
  strafe: 1, strafeT: 0, jumpT: 0, goal: null, goalT: 0, fireCd: 0, walk: 0, crouchT: 0,
  prev: new THREE.Vector3(), rpos: new THREE.Vector3(), dashReady: true, dashCd: 0, path: null, pi: 0, navT: 0, link: null,
};
const BOT = bot; // default entity for the model/animation functions (online players reuse them)
function initBot() {
  if (bot.model) scene.remove(bot.model.g);
  bot.model = makeBotModel();
  scene.add(bot.model.g);
  refreshHitbox();
}
function refreshHitbox() {
  if (bot.hitbox) bot.model.g.remove(bot.hitbox);
  bot.hitbox = S.hitbox === 'off' ? null : makeHitbox(S.hitbox);
  if (bot.hitbox) bot.model.g.add(bot.hitbox);
}
const _spv = new THREE.Vector3();
function spawnBot() {
  // pick the spawn furthest-ish from the player, with some randomness
  let best = null, bd = -1;
  for (const sp of spawns) {
    const d = Math.hypot(sp[0] - player.pos.x, sp[2] - player.pos.z) + Math.random() * 8;
    if (d > bd) { bd = d; best = sp; }
  }
  if (run && run.sc.map !== 'pit') best = [Math.random() * 14 - 7, 0, -6 - Math.random() * 8];
  bot.pos.set(best[0], best[1] + 0.01, best[2]);
  bot.vel.set(0, 0, 0);
  bot.hp = MAXHP; bot.alive = true; bot.model.g.visible = true; bot.model.dead = -1; bot.model.g.rotation.set(0, 0, 0);
  bot.model.spawn = 0; bot.model.taunt = 0; bot.model.swap = 0; bot.model.footYaw = undefined; bot.model.lastW = 'beam';
  emitSparks(_spv.set(best[0], best[1] + 1, best[2]), 26, 4);
  bot.aimYaw = Math.atan2(-(player.pos.x - bot.pos.x), -(player.pos.z - bot.pos.z)); bot.aimPitch = 0; bot.yaw = bot.aimYaw;
  bot.dashReady = true; bot.onGround = false;
  ai.spawn();
  bot.prev.copy(bot.pos); bot.rpos.copy(bot.pos);
}

// enemy size: the model and its hitbox grow together (movement keeps the normal body)
const botK = () => Math.max(0.6, Math.min(2, +S.botScale || 1));
function botHit(o, d, tmax) {
  if (!bot.alive) return Infinity;
  const k = botK();
  if (S.hitbox === 'box') {
    return rayBox(o, d, { a: [bot.pos.x - PR * k, bot.pos.y, bot.pos.z - PR * k], b: [bot.pos.x + PR * k, bot.pos.y + PH * k, bot.pos.z + PR * k] }, tmax);
  }
  return rayCylinder(o, d, bot.pos.x, bot.pos.z, 0.5 * k, bot.pos.y, bot.pos.y + PH * k, tmax);
}

const ai = createBotAI({
  THREE, S, player, bot, C: { TICK, MAXHP, EYE, PR, PH, STEP, FRICTION, GRAVITY, MAXSPEED, BEAM_RANGE, BEAM_TICK, BEAM_DMG, RAIL_DMG, RAIL_CD },
  physicsStep, floorAt, canSee, navNearest, navPath, navLinkType, sfx,
  nav: () => nav, boxes: () => boxes, spawns: () => spawns, pads: () => pads, pickups: () => pickups,
  getRun: () => run, firing: () => firing, playerDead: () => deathT > 0, fireRay: (r, dmg, rail) => botFireRay(r, dmg, rail),
});
const _csD = new THREE.Vector3();
function canSee(from, to) {
  const d = _csD.copy(to).sub(from); const len = d.length(); d.divideScalar(len);
  return rayWorld(from, d, len) >= len - 0.05;
}

// ---- rooftop navigation: maps may provide a graph of nodes and typed links
// links: walk | jump | dash | pad | drop. The bot plans a path to the node
// nearest the player and executes jumps / air dashes on gap links.
function setNav(n) {
  if (!n || !n.nodes || !n.nodes.length) { nav = null; return; }
  const adj = n.nodes.map(() => []);
  for (const [a, b, type] of n.links) {
    if (!n.nodes[a] || !n.nodes[b]) continue;
    const A = n.nodes[a], B = n.nodes[b];
    const len = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
    const cost = len * (type === 'walk' ? 1 : type === 'drop' ? 1.2 : 1.6) + (type === 'walk' ? 0 : 2);
    adj[a].push({ to: b, type, cost });
  }
  nav = { nodes: n.nodes, links: n.links, adj };
}
function navNearest(p) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < nav.nodes.length; i++) {
    const q = nav.nodes[i];
    const dy = p.y - q[1];
    const d = (p.x - q[0]) ** 2 + (p.z - q[2]) ** 2 + (dy > 0 ? dy * 2 : dy * 6) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
function navPath(a, b) {
  if (a < 0 || b < 0) return null;
  const N = nav.nodes.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  dist[a] = 0;
  for (;;) {
    let u = -1, ud = Infinity;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
    if (u < 0 || u === b) break;
    done[u] = 1;
    for (const e of nav.adj[u]) if (ud + e.cost < dist[e.to]) { dist[e.to] = ud + e.cost; prev[e.to] = u; }
  }
  if (!isFinite(dist[b])) return null;
  const path = [];
  for (let v = b; v >= 0; v = prev[v]) path.unshift(v);
  return path;
}
function navLinkType(a, b) {
  for (const e of nav.adj[a]) if (e.to === b) return e.type;
  return 'walk';
}
// is it safe to keep moving along world direction (dx, dz)? (no long drop ahead)
// floor height under a point (small radius, not the full body footprint): used by the bot's edge checks
function floorAt(x, y, z, r = 0.12) {
  let g = -100;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x + r > b.a[0] && x - r < b.b[0] && z + r > b.a[2] && z - r < b.b[2] && b.b[1] <= y + 1e-4 && b.b[1] > g) g = b.b[1];
  }
  return g;
}
let freezeBot = false, testSpin = 0; // test hook: bot holds still (pose screenshots)
function botThink(dt) {
  if (freezeBot) return;
  if (run && (!run.sc.bot || run.phase !== 'go' && run.sc.kind === 'duel')) return;
  if (!bot.alive) {
    // the body keeps falling and sliding to a stop while the death plays
    if (bot.model && bot.model.dead >= 0 && bot.pos.y > killY + 1) physicsStep(bot, 0, 0, bot.yaw, false, dt);
    bot.respawn -= dt;
    if (bot.respawn <= 0) spawnBot();
    return;
  }
  ai.think(dt);
}
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const recordPlayer = () => ai.record(), resetPlayerHistory = () => ai.resetHistory();
const _bo = new THREE.Vector3(), _bd = new THREE.Vector3(), _bmz = new THREE.Vector3();
function botEyeRay() {
  _bo.set(bot.pos.x, bot.pos.y + 1.5, bot.pos.z);
  const cp = Math.cos(bot.aimPitch);
  _bd.set(-Math.sin(bot.aimYaw) * cp, Math.sin(bot.aimPitch), -Math.cos(bot.aimYaw) * cp);
}
function botMuzzle(out) {
  const m = bot.model;
  if (m && m.elbowR) { m.elbowR.updateWorldMatrix(true, false); return m.elbowR.localToWorld(out.set(0, -0.72, -0.06)); }
  return out.set(bot.pos.x, bot.pos.y + 1.4, bot.pos.z);
}
function botFireRay(range, dmg, rail) {
  botEyeRay();
  const tw = rayWorld(_bo, _bd, range);
  const tp = rayCylinder(_bo, _bd, player.pos.x, player.pos.z, 0.42, player.pos.y, player.pos.y + PH, tw);
  const hit = tp < tw;
  const end = _bo.clone().addScaledVector(_bd, Math.min(tw, tp, range));
  if (rail) {
    addTrail(botMuzzle(_bmz).clone(), end, 0xffa23a);
    sfx.rail();
    if (bot.model) bot.model.recoil = 1;
    if (!hit) wallSparks(end, 10, 3);
  }
  if (hit) damagePlayer(dmg);
  return hit;
}
// thin sight line while the bot charges its rail: thicker and brighter until it fires
const tell = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0.4, depthWrite: false, fog: false }));
tell.visible = false; tell.frustumCulled = false; scene.add(tell);
function updateTell() {
  const on = bot.charge > 0 && bot.alive && state === 'play' && S.botRailTell !== false;
  tell.visible = on; if (!on) return;
  botEyeRay();
  const end = _bo.addScaledVector(_bd, rayWorld(_bo, _bd, 120)), from = botMuzzle(_bmz), len = from.distanceTo(end), k = 1 - bot.charge / (bot.chargeMax || 0.5);
  tell.position.copy(from).lerp(end, 0.5); tell.scale.set(0.006 + 0.022 * k, len, 0.006 + 0.022 * k);
  tell.quaternion.setFromUnitVectors(_yUp, _bdir.copy(end).sub(from).normalize());
  tell.material.opacity = 0.15 + 0.65 * k * k;
}
// bot weapon beam (visual only; damage is done in botCombat)
const botBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.012, 1, 6, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.9, depthWrite: false }));
botBeam.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.035, 1, 8, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xff8a20, transparent: true, opacity: 0.25, depthWrite: false })));
botBeam.visible = false; botBeam.frustumCulled = false;
scene.add(botBeam);
const _yUp = new THREE.Vector3(0, 1, 0), _bdir = new THREE.Vector3();
function updateBotBeam() {
  const on = bot.beamOn && bot.alive && state === 'play';
  botBeam.visible = on && S.enemyBeamVis !== false;
  if (!on) return;
  botEyeRay();
  const tw = rayWorld(_bo, _bd, BEAM_RANGE);
  const tp = rayCylinder(_bo, _bd, player.pos.x, player.pos.z, 0.42, player.pos.y, player.pos.y + PH, tw);
  const end = _bo.addScaledVector(_bd, Math.min(tw, tp));
  const from = botMuzzle(_bmz);
  // a beam that ends in your face would fill the screen: stop it short of the camera and low
  if (tp < tw) { end.lerp(from, Math.min(0.5, 1.6 / Math.max(0.1, from.distanceTo(end)))); }
  const len = from.distanceTo(end);
  botBeam.position.copy(from).lerp(end, 0.5);
  botBeam.scale.set(0.8 + Math.random() * 0.4, len, 0.8 + Math.random() * 0.4);
  botBeam.quaternion.setFromUnitVectors(_yUp, _bdir.copy(end).sub(from).normalize());
  if (tw < BEAM_RANGE && tp >= tw && Math.random() < 0.4) wallSparks(end, 1, 2);
}

const mixN = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (x) => 1 - (1 - x) * (1 - x);
// death poses. type 0: knees buckle, fall onto the back (headshot: the head snaps
// back first); type 1: crumple to the knees, fold over, fall face down; type 2: hit
// from the side: spin away and fall sideways. The model root pivots at the feet.
function botDeathPose(m, dt, bot = BOT) {
  m.dead += dt;
  const d = m.dead, side = m.deathSide || 1;
  m.hips.rotation.set(0, 0, 0);
  m.jetL.scale.setScalar(0.001); m.jetR.scale.setScalar(0.001);
  if (m.deathType === 1) {
    const b = clamp01(d / 0.28), f = clamp01((d - 0.3) / 0.45), fe = f * f;
    m.g.rotation.set(-1.45 * fe, bot.yaw, 0);
    m.hips.position.y = 0.94 - 0.42 * easeOut(b) + 0.2 * fe;
    m.legL.rotation.set(1.3 * b - 1.0 * f, 0, 0.12); m.legR.rotation.set(1.0 * b - 0.8 * f, 0, -0.12);
    m.kneeL.rotation.x = -2.0 * b * (1 - 0.7 * f); m.kneeR.rotation.x = -1.8 * b * (1 - 0.7 * f);
    m.ankleL.rotation.x = m.ankleR.rotation.x = 0.7 * b * (1 - f);
    // (negative spine / chest / neck pitch = bending forward)
    m.spine.rotation.set(-0.5 * b * (1 - 0.6 * f), 0.1 * side, 0); m.chest.rotation.set(-0.35 * b * (1 - 0.7 * f), 0, 0);
    m.armR.rotation.set(0.5 * b + 0.9 * f, 0, -0.2 - 0.5 * f); m.armL.rotation.set(0.4 * b + 1.0 * f, 0, 0.25 + 0.5 * f);
    m.elbowR.rotation.x = 0.9 - 0.4 * f; m.elbowL.rotation.x = 1.0 - 0.4 * f;
    m.neck.rotation.set(-0.45 * b * (1 - 0.5 * f), 0.7 * f * side, 0);
  } else if (m.deathType === 2) {
    const s = easeOut(clamp01(d / 0.55)), f = clamp01((d - 0.12) / 0.5), fe = f * f;
    m.g.rotation.set(0, bot.yaw + side * 1.9 * s, -side * 1.45 * fe);
    m.hips.position.y = 0.94 - 0.12 * s + 0.05 * fe;
    m.legL.rotation.set(0.2 + 0.4 * s, 0, (side > 0 ? 0.5 : 0.1) * f); m.legR.rotation.set(-0.2 + 0.6 * s, 0, -(side > 0 ? 0.1 : 0.5) * f);
    m.kneeL.rotation.x = -0.5 * s; m.kneeR.rotation.x = -0.9 * s;
    m.ankleL.rotation.x = m.ankleR.rotation.x = 0.2 * s;
    m.spine.rotation.set(0.15 * s, -side * 0.5 * s, -side * 0.3 * f); m.chest.rotation.set(0.1, -side * 0.3 * s, 0);
    m.armR.rotation.set(0.6 + 1.2 * f, 0, -0.4 - (side < 0 ? 1.4 : 0.3) * f); m.armL.rotation.set(0.5 + 1.0 * f, 0, 0.4 + (side > 0 ? 1.4 : 0.3) * f);
    m.elbowR.rotation.x = 0.4; m.elbowL.rotation.x = 0.6;
    m.neck.rotation.set(0.2, -side * 0.3, -side * 0.35 * f);
  } else {
    const b = clamp01(d / 0.22), f = clamp01((d - 0.1) / 0.5), fe = f * f, hs = m.deathHead ? clamp01(d / 0.08) * (1 - 0.5 * f) : 0;
    m.g.rotation.set(1.42 * fe, bot.yaw, 0);
    m.hips.position.y = 0.94 - 0.22 * b + 0.1 * fe;
    m.legL.rotation.set(0.55 * b * (1 - 0.75 * f) + 0.12 * f, 0, 0.1 * f); m.legR.rotation.set(0.35 * b * (1 - 0.6 * f) + 0.3 * f, 0, -0.14 * f);
    m.kneeL.rotation.x = -1.1 * b * (1 - 0.6 * f); m.kneeR.rotation.x = -0.9 * b * (1 - 0.4 * f);
    m.ankleL.rotation.x = m.ankleR.rotation.x = 0.4 * b;
    m.spine.rotation.set(0.3 * b - 0.2 * f - 0.25 * hs, 0, 0); m.chest.rotation.set(0.25 * b - 0.2 * hs, 0, 0);
    m.armR.rotation.set(1.2 + 1.5 * f, 0, -0.3 - 0.4 * f); m.armL.rotation.set(0.9 + 1.7 * f, 0, 0.4 + 0.5 * f);
    m.elbowR.rotation.x = 0.3; m.elbowL.rotation.x = 0.5;
    m.neck.rotation.x = 0.35 * f - 0.75 * hs;
  }
  if (bot.hitbox) bot.hitbox.visible = false;
  if (d > 1.15) m.g.visible = false;
}
function updateBotModel(dt, bot = BOT) {
  const m = bot.model;
  m.t += dt;
  m.g.position.copy(bot.rpos);
  if (bot.hitbox) bot.hitbox.rotation.y = -bot.yaw;
  if (!bot.alive) { if (m.dead >= 0) botDeathPose(m, dt, bot); return; }
  m.g.rotation.set(0, bot.yaw, 0);
  if (bot.hitbox && !bot.hitbox.visible) bot.hitbox.visible = true;
  const k = (r) => Math.min(1, dt * r);
  // spawn-in: rises out of a crouch with a quick stretch
  m.spawn = Math.min(1, (m.spawn === undefined ? 1 : m.spawn) + dt * 2.4);
  const sp0 = 1 - easeOut(m.spawn);
  const bk = bot === BOT ? botK() : 1;
  m.g.scale.set((1 + 0.12 * sp0) * bk, (1 - 0.18 * sp0) * bk, (1 + 0.12 * sp0) * bk);
  // velocity in the model frame (forward = -Z)
  const sy = Math.sin(bot.yaw), cy = Math.cos(bot.yaw);
  const fwd = -bot.vel.x * sy - bot.vel.z * cy, right = bot.vel.x * cy - bot.vel.z * sy;
  const sp = Math.hypot(fwd, right), vy = bot.vel.y;
  const ground = bot.onGround;
  // landing impact (from the fall speed) and takeoff
  if (ground && !m.wasGround) {
    m.land = clamp01((-m.lastVy - 2) / 10);
    if (m.land > 0.05 || m.airT > 0.3) sfx.botLand(bot.rpos, m.land);
  }
  if (!ground && m.wasGround && vy > 3) { m.takeoff = 1; }
  m.wasGround = ground; m.lastVy = vy;
  m.airT = ground ? 0 : (m.airT || 0) + dt;
  m.land = Math.max(0, m.land - dt * 4);
  m.takeoff = Math.max(0, (m.takeoff || 0) - dt * 7);
  m.air += ((ground ? 0 : 1) - m.air) * k(ground ? 20 : 8);
  if (m.dash > 0.29 && !m.dashSnd) { m.dashSnd = true; sfx.botJet(bot.rpos); }
  m.dash = Math.max(0, m.dash - dt); if (m.dash < 0.2) m.dashSnd = false;
  m.flinch = Math.max(0, m.flinch - dt * 5);
  m.recoil = Math.max(0, m.recoil - dt * 6);
  const amt = ground ? Math.min(1, sp / MAXSPEED) : 0;
  const a = m.air, d = Math.min(1, m.dash * 4);
  // gait blend: forward run / backpedal / side-step
  const back = fwd < -0.5 ? -1 : 1;
  m.backK = mixN(m.backK || 0, back < 0 && sp > 1 ? 1 : 0, k(8));
  m.sideK = mixN(m.sideK || 0, sp > 1 ? Math.abs(right) / sp : 0, k(8));
  const sideSign = right >= 0 ? 1 : -1;
  // the legs point along the movement; side-steps turn the hips only part way
  let twist = sp > 1 ? -Math.atan2(right * back, fwd * back) : 0;
  twist = Math.max(-0.85, Math.min(0.85, twist)) * (1 - a * 0.6) * (1 - 0.5 * m.sideK);
  // standing still: the feet stay planted while the upper body turns, then step to catch up
  const yawRate = m.prevYaw === undefined ? 0 : wrapA(bot.yaw - m.prevYaw) / Math.max(dt, 1e-4);
  m.prevYaw = bot.yaw;
  if (m.footYaw === undefined || sp > 1.2 || !ground) { m.footYaw = bot.yaw; m.shuf = 0; }
  else {
    const off = wrapA(bot.yaw - m.footYaw);
    if (Math.abs(off) > 0.55 && !(m.shuf > 0)) { m.shuf = 1; m.shufFoot = off > 0 ? 1 : -1; }
    if (m.shuf > 0) { m.footYaw += off * k(9); m.shuf = Math.max(0, m.shuf - dt * 3.2); }
  }
  const plant = wrapA(m.footYaw - bot.yaw); // lower-body yaw relative to the aim
  m.twist += (twist + plant - m.twist) * k(10);
  if (ground) m.phase += dt * sp * (1.05 + 0.3 * m.backK + 0.15 * m.sideK) * back;
  const ph = m.phase, s1 = Math.sin(ph), c1 = Math.cos(ph);
  // footstep sounds on each foot plant
  const stepN = Math.floor(ph / Math.PI);
  if (ground && amt > 0.25 && stepN !== m.stepN) sfx.botStep(bot.rpos, 0.5 + 0.5 * amt);
  m.stepN = stepN;
  // run cycle: thighs swing, knees fold on the recovery half, feet stay level and push off
  const A = 0.8 * amt * (1 - 0.3 * m.backK) * (1 - 0.35 * m.sideK);
  let tL = s1 * A, tR = -s1 * A;
  let kL = 0.1 + amt * (0.15 + 1.25 * Math.pow(Math.max(0, c1), 1.3)), kR = 0.1 + amt * (0.15 + 1.25 * Math.pow(Math.max(0, -c1), 1.3));
  // side-step: the legs scissor out sideways and cross over
  const sideSwing = 0.3 * amt * m.sideK;
  let zL = 0.04 + sideSwing * Math.max(0, s1 * sideSign), zR = -0.04 - sideSwing * Math.max(0, -s1 * sideSign);
  zL -= sideSwing * 0.5 * Math.max(0, -s1 * sideSign); zR += sideSwing * 0.5 * Math.max(0, s1 * sideSign);
  // turn-in-place: one quick lifted step
  if (m.shuf > 0) {
    const st = Math.sin(Math.PI * (1 - m.shuf));
    if (m.shufFoot > 0) { tL += 0.25 * st; kL += 0.6 * st; } else { tR += 0.25 * st; kR += 0.6 * st; }
  }
  // takeoff: legs snap straight for a moment
  kL *= 1 - 0.8 * m.takeoff; kR *= 1 - 0.8 * m.takeoff;
  // airborne: tucked while rising, legs reach down for the landing while falling;
  // long air time: a slow scissor kick
  const rise = clamp01(vy / 6), fall = clamp01(-vy / 8);
  tL = mixN(tL, 0.1 + 0.6 * rise + 0.3 * fall, a); tR = mixN(tR, 0.05 - 0.2 * rise + 0.15 * fall, a);
  kL = mixN(kL, 0.3 + 1.3 * rise + 0.35 * fall, a); kR = mixN(kR, 0.2 + 0.8 * rise + 0.25 * fall, a);
  zL = mixN(zL, 0.08, a); zR = mixN(zR, -0.08, a);
  const sc = clamp01((m.airT - 0.45) * 3) * a * (1 - d);
  if (sc > 0) { const w = Math.sin(m.airT * 6.5); tL += 0.4 * w * sc; tR -= 0.4 * w * sc; kL += 0.35 * Math.max(0, -w) * sc; kR += 0.35 * Math.max(0, w) * sc; }
  // dash: legs trail out behind the burst
  tL = mixN(tL, -0.35, d); tR = mixN(tR, -0.8, d); kL = mixN(kL, 0.9, d); kR = mixN(kR, 1.35, d);
  // landing squash; spawn crouch
  tL += 0.4 * m.land + 0.7 * sp0; tR += 0.4 * m.land + 0.7 * sp0; kL += 0.8 * m.land + 1.4 * sp0; kR += 0.8 * m.land + 1.4 * sp0;
  m.legL.rotation.set(tL, 0, zL); m.legR.rotation.set(tR, 0, zR);
  m.kneeL.rotation.x = -kL; m.kneeR.rotation.x = -kR;
  m.ankleL.rotation.x = kL - tL - 0.45 * amt * Math.max(0, -s1) - 0.4 * a;
  m.ankleR.rotation.x = kR - tR - 0.45 * amt * Math.max(0, s1) - 0.4 * a;
  m.ankleL.rotation.z = -zL * 0.8; m.ankleR.rotation.z = -zR * 0.8;
  // pelvis: bob twice per cycle, sway with the stride, dip on landing
  m.hips.rotation.set(0, m.twist, 0.06 * amt * s1);
  m.hips.position.y = 0.94 - 0.045 * amt * (0.5 + 0.5 * Math.cos(2 * ph)) - 0.15 * m.land - 0.04 * a * rise - 0.32 * sp0 - 0.03 * (m.shuf > 0 ? Math.sin(Math.PI * (1 - m.shuf)) : 0);
  // weapon state: rail shouldered (cheek on the stock), beam at the hip; a swap drops the arms
  const wantRail = bot.weapon === 'rail' ? 1 : 0;
  m.wpn = mixN(m.wpn === undefined ? wantRail : m.wpn, wantRail, k(9));
  if (m.lastW !== bot.weapon) { if (m.lastW !== undefined) m.swap = 1; m.lastW = bot.weapon; }
  m.swap = Math.max(0, (m.swap || 0) - dt * 3.2);
  const sw = Math.sin(Math.PI * (1 - m.swap)) * (m.swap > 0 ? 1 : 0);
  const trem = bot.beamOn ? 1 : 0;
  // hit reactions: twist away from the side the shot came from; headshots snap the head
  const fs = m.flinchSide || 0, fh = m.flinchHead ? m.flinch : 0;
  // victory gesture after fragging the player
  m.taunt = Math.max(0, (m.taunt || 0) - dt);
  const tw = m.taunt > 0 && ground && !bot.beamOn ? Math.min(1, m.taunt * 4, (1.6 - m.taunt) * 5) : 0;
  // upper body: counter the hip twist, lean into speed and the dash, roll into strafes
  const leanT = -Math.min(0.24, sp * 0.02) * (fwd >= 0 ? 1 : -0.5) - 0.5 * d + 0.15 * m.land + 0.08 * m.backK + 0.2 * sp0 - 0.12 * m.recoil - 0.15 * tw;
  m.lean += (leanT - m.lean) * k(8);
  const rollT = Math.max(-0.18, Math.min(0.18, -right * 0.018)) * (1 - a) * (1 - 0.5 * m.sideK);
  m.roll += (rollT - m.roll) * k(8);
  const breath = Math.sin(m.t * 1.9) * 0.02 * (1 - amt);
  const jt = trem * 0.012;
  m.spine.rotation.set(m.lean * 0.6, -m.twist * 0.55 + fs * 0.2 * m.flinch, m.roll - 0.06 * amt * s1 - fs * 0.12 * m.flinch);
  m.chest.rotation.set(m.lean * 0.4 + breath + 0.35 * m.flinch * (1 - Math.abs(fs)) + (Math.random() - 0.5) * jt,
    -m.twist * 0.45 - 0.1 * amt * s1 + fs * 0.35 * m.flinch, 0);
  const lean = m.lean + breath + 0.35 * m.flinch * (1 - Math.abs(fs));
  // aim: both arms on the gun, pitched at the target; recoil kicks the gun up
  let pitch = bot.aimPitch;
  if (pitch === undefined) {
    const dx = player.rpos.x - bot.rpos.x, dz = player.rpos.z - bot.rpos.z;
    pitch = Math.atan2(player.rpos.y + 1.1 - (bot.rpos.y + 1.45), Math.hypot(dx, dz) || 1);
  }
  pitch = Math.max(-1.0, Math.min(1.0, pitch));
  const W = m.wpn, drop = -0.95 * sw - 0.9 * sp0;
  const rj = (Math.random() - 0.5) * jt * 2;
  let aR = Math.PI / 2 + pitch - lean + 0.45 * m.recoil + drop + 0.06 * W + rj;
  let aL = Math.PI / 2 - 0.15 + pitch - lean + 0.3 * m.recoil + drop + 0.1 * W + rj;
  m.armR.rotation.set(aR, 0, -0.08 - 0.06 * W);
  m.elbowR.rotation.set(0.12 + 0.35 * m.recoil + 0.25 * (1 - W) + 0.6 * sw, 0, 0);
  m.armL.rotation.set(aL, 0, 0.62 - 0.12 * W);
  m.elbowL.rotation.set(0.75 - 0.25 * W + 0.5 * sw, 0, 0);
  if (tw > 0) {
    // gun arm lowers, free arm pumps the air twice
    const pump = Math.abs(Math.sin(m.taunt * 9));
    m.armR.rotation.x = mixN(m.armR.rotation.x, 0.45, tw); m.elbowR.rotation.x = mixN(m.elbowR.rotation.x, 0.5, tw);
    m.armL.rotation.set(mixN(m.armL.rotation.x, Math.PI - 0.25 + 0.2 * pump, tw), 0, mixN(0.62, 0.3, tw));
    m.elbowL.rotation.x = mixN(m.elbowL.rotation.x, 0.25 + 0.9 * pump, tw);
  }
  m.neck.rotation.set(pitch * 0.6 - lean * 0.8 - 0.3 * m.flinch * (1 - Math.abs(fs)) - 0.6 * fh + 0.25 * tw * 0 - 0.3 * tw,
    -0.1 * W + fs * 0.25 * m.flinch, -m.roll * 0.5 + 0.12 * W);
  // thruster flames: flare on the dash, burn while airborne, off on the ground
  const jetT = d > 0 ? 1.8 : a > 0.5 ? 0.5 + 0.35 * rise : 0;
  m.jet += (jetT - m.jet) * k(14);
  const fl = Math.max(0.001, m.jet * (0.85 + 0.3 * Math.random())), w = Math.max(0.001, 0.55 + 0.45 * Math.min(1, m.jet));
  m.jetL.scale.set(w, fl, w); m.jetR.scale.set(w, fl * (0.9 + 0.2 * Math.random()), w);
}

// ------------------------------------------------------------------ combat
const hud = {
  hp: document.getElementById('hp'), hpbar: document.querySelector('#hpbar i'), health: document.getElementById('health'),
  fps: document.getElementById('fps'), accBeam: document.getElementById('accBeam'), accRail: document.getElementById('accRail'),
  kills: document.getElementById('kills'), deaths: document.getElementById('deaths'),
  wBeam: document.getElementById('wBeam'), wRail: document.getElementById('wRail'),
  railcd: document.querySelector('#railcd i'), hitmark: document.getElementById('hitmark'),
  dmgDir: document.getElementById('dmgDir'), dmgDirI: document.querySelector('#dmgDir i'), lowHp: document.getElementById('lowHp'),
  feed: document.getElementById('feed'), dmg: document.getElementById('dmgLayer'), cross: document.getElementById('crosshair'),
};
function feed(msg) {
  const d = document.createElement('div'); d.textContent = msg; hud.feed.prepend(d);
  setTimeout(() => d.remove(), 3100);
}
let hitmarkT = 0;
const dmgAccum = { v: 0, t: 0, el: null };
function showDamage(amount, worldPos, big) {
  if (S.dmgNums === false) return;
  const p = worldPos.clone().project(camera);
  if (p.z > 1) return;
  const x = (p.x * 0.5 + 0.5) * innerWidth, y = (-p.y * 0.5 + 0.5) * innerHeight;
  // beam ticks are summed into one number for readability
  if (!big && dmgAccum.el && performance.now() - dmgAccum.t < 250) {
    dmgAccum.v += amount; dmgAccum.t = performance.now();
    dmgAccum.el.textContent = dmgAccum.v;
    return;
  }
  const el = document.createElement('div');
  el.className = 'dmg' + (big ? ' big' : '');
  el.style.left = x + 'px'; el.style.top = y + 'px';
  el.textContent = amount;
  hud.dmg.appendChild(el);
  setTimeout(() => el.remove(), 750);
  if (!big) { dmgAccum.v = amount; dmgAccum.t = performance.now(); dmgAccum.el = el; }
}
function damageBot(dmg, at, big, info = {}) {
  bot.hp -= dmg; bot.lastHurt = simTime;
  const dist = player.pos.distanceTo(bot.pos);
  emit('hit', { weapon: player.weapon, dmg, headshot: !!info.headshot, point: at, distance: dist, scenario: !!run });
  const duel = run && run.sc.kind === 'duel';
  if (run) { if (duel) run.dealt += Math.min(dmg, bot.hp + dmg); else bot.hp = MAXHP; }
  hitmarkT = 0.08;
  sfx.hit(dmg);
  showDamage(dmg, at, big);
  hitSparks(at, big ? 24 : 4, big ? 6 : 3);
  // which side of the bot the shot came from (-1 left .. 1 right)
  const hx = player.pos.x - bot.pos.x, hz = player.pos.z - bot.pos.z, hl = Math.hypot(hx, hz) || 1;
  const hside = (hx * Math.cos(bot.yaw) - hz * Math.sin(bot.yaw)) / hl;
  if (bot.model) {
    const m = bot.model;
    m.flinch = Math.min(1, 0.45 + dmg / 60); m.flinchSide = -hside; m.flinchHead = !!info.headshot;
  }
  if (bot.hp <= 0) {
    bot.alive = false; bot.respawn = 1.25; bot.model.dead = 0; bot.vel.set(0, Math.min(bot.vel.y, 0), 0);
    const m = bot.model;
    m.deathHead = !!info.headshot; m.deathSide = hside >= 0 ? -1 : 1;
    m.deathType = info.headshot ? 0 : Math.abs(hside) > 0.55 ? 2 : (Math.random() < 0.5 ? 0 : 1);
    killSparks(bot.pos.clone().setY(bot.pos.y + 1), 60, 9);
    sfx.frag();
    if (run) { run.frags++; bot.respawn = 0.8; player.hp = Math.min(MAXHP, player.hp + 100); return; } // drills: no career stats
    player.kills++; ai.onFrag(true);
    feed(info.headshot ? 'headshot! you fragged the bot' : 'you fragged the bot');
    emit('kill', { weapon: player.weapon, headshot: !!info.headshot, distance: dist, playerAirborne: !player.onGround,
      victimAirborne: !bot.onGround, hpLeft: Math.floor(player.hp), botSkill: S.botAdapt ? Math.floor(ai.level()) : S.skill, map: loadedMap });
    matchCheck();
  }
}
// death cam: the view drops and rolls for 1.5 s, then a respawn with a flash
let deathT = 0, dmgDirT = 0, hurtFlash = 0;
const DEATH_TIME = 1.5;
function startDeath(msg) {
  deathT = DEATH_TIME; player.hp = 0; player.vel.x *= 0.3; player.vel.z *= 0.3;
  firing = false; beamLatched = false; syncFireBtn();
  document.getElementById('deathMsg').textContent = msg;
  document.getElementById('deathOv').classList.add('on'); hudEl.classList.add('dead');
}
function damagePlayer(dmg, src) {
  if (deathT > 0) return;
  if (src) { netDamagePlayer(dmg, src); return; }
  player.hp -= dmg; player.lastHurt = simTime; dmgTaken += dmg;
  sfx.hurt();
  dmgDirT = 0.9; hurtFlash = Math.min(0.75, hurtFlash + 0.08 + dmg / 110);
  if (run) { // duel drills keep their own score
    run.taken += dmg;
    if (player.hp <= 0) { run.deaths++; sfx.die(); startDeath('FRAGGED'); deathT = 0.9; }
    return;
  }
  emit('damageTaken', { dmg, hp: player.hp });
  if (player.hp <= 0) {
    player.deaths++; ai.onFrag(false);
    sfx.die();
    feed('the bot fragged you');
    emit('death', { map: loadedMap });
    if (bot.model && bot.alive) bot.model.taunt = 1.6;
    startDeath('FRAGGED BY THE BOT');
    matchCheck();
  }
}

// online: damage reported by the match host (src = { name, hp, from })
function netDamagePlayer(dmg, src) {
  player.hp = src.hp; player.lastHurt = simTime;
  sfx.hurt();
  dmgDirT = 0.9; hurtFlash = Math.min(0.75, hurtFlash + 0.08 + dmg / 110);
  emit('damageTaken', { dmg, hp: player.hp });
  if (player.hp <= 0) {
    sfx.die();
    emit('death', { map: loadedMap, online: true });
    startDeath('FRAGGED BY ' + String(src.name || '').toUpperCase());
  }
}
// online: hit effects on another player (the host confirms the damage)
function netHitFx(dmg, at, big) { hitmarkT = 0.08; sfx.hit(dmg); showDamage(dmg, at, big); hitSparks(at, big ? 24 : 4, big ? 6 : 3); }
// what the player's shots can hit: the bot, or the other players online
function shotTarget(o, d, tmax) { return NET ? NET.hit(o, d, tmax) : botHit(o, d, tmax); }

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3();
function eyeRay() {
  _o.copy(player.pos); _o.y += EYE;
  _d.set(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
}
// the player's dash: straight where the camera looks
const _lookDash = { x: 0, y: 0, z: -1, p: 24 };
function lookDash() {
  const cp = Math.cos(player.pitch);
  _lookDash.x = -Math.sin(player.yaw) * cp; _lookDash.y = Math.sin(player.pitch); _lookDash.z = -Math.cos(player.yaw) * cp;
  _lookDash.p = Math.max(10, Math.min(40, +S.dashPower || 24));
  return _lookDash;
}
let firing = false, tapLatch = false, beamLatched = false, dmgTaken = 0;
// drills where the trigger holds a beam
const runBeam = () => !!run && (run.sc.kind === 'track' || run.sc.kind === 'orbs');
let pStep = 0, pAirT = 0, pLastVy = 0;
// touch fire: the beam can latch on with a tap and off with the next tap
function fireDown() {
  if (S.beamToggle && player.weapon === 'beam' && !run) { beamLatched = !beamLatched; firing = beamLatched; syncFireBtn(); return; }
  firing = true; tapReq = 1;
}
function fireUp() {
  if (S.beamToggle && player.weapon === 'beam' && !run) { syncFireBtn(); return; }
  firing = false;
}
function unlatchBeam() { if (beamLatched) { beamLatched = false; firing = false; syncFireBtn(); } }
function syncFireBtn() {
  for (const id of ['bFire', 'bFireL']) { const el = document.getElementById(id); if (el) el.classList.toggle('latched', beamLatched); }
}
// a tap that starts and ends between two frames still fires
let tapReq = 0;
function weaponStep(dt) {
  player.railCd = Math.max(0, player.railCd - dt);
  player.beamCd = Math.max(0, player.beamCd - dt);
  if (run) {
    if (run.phase !== 'go') { tapReq = 0; return; }
    if (!runBeam() && run.sc.kind !== 'duel') {
      if ((firing || tapReq) && !tapLatch) { tapLatch = true; eyeRay(); training.shot(_o, _d); }
      if (!firing) tapLatch = false;
      tapReq = 0; return;
    }
    if (runBeam() && S.trainAutoFire) firing = true;
  }
  const tap = tapReq > 0 && player.weapon === 'rail'; tapReq = 0;
  if (!firing && !tap) return;
  if (player.hp <= 0) return;
  eyeRay();
  if (player.weapon === 'beam') {
    while (player.beamCd <= 0) {
      player.beamCd += BEAM_TICK;
      player.beamShots++;
      if (player.beamShots % 4 === 0) emit('shot', { weapon: 'beam' });
      const tw = rayWorld(_o, _d, BEAM_RANGE);
      if (run && run.sc.kind !== 'duel') {
        const x = training.beamTick(_o, _d, tw);
        if (x < tw && run && run.sc.kind === 'track') damageBot(BEAM_DMG, _o.clone().addScaledVector(_d, x), false);
        continue;
      }
      const tb = shotTarget(_o, _d, tw);
      if (run) { run.shots++; if (tb < tw) run.hits++; }
      if (tb < tw) { player.beamHits++; (NET ? NET.damage : damageBot)(BEAM_DMG, _o.clone().addScaledVector(_d, tb), false); }
    }
  } else if (player.railCd <= 0) {
    player.railCd = RAIL_CD;
    player.railShots++;
    if (run) run.shots++;
    const tw = rayWorld(_o, _d, 300);
    const tb = shotTarget(_o, _d, tw);
    const end = _o.clone().addScaledVector(_d, Math.min(tw, tb));
    _m.copy(muzzleLocal); camera.localToWorld(_m);
    addTrail(_m.clone(), end, FX.railColor, true);
    if (NET) NET.railShot(_m, end);
    sfx.rail();
    emit('shot', { weapon: 'rail' });
    if (tb < tw) {
      player.railHits++;
      if (run) run.hits++;
      const head = end.y > (NET ? NET.hitBaseY() + 1.42 : bot.pos.y + 1.42 * botK());
      if (head) showDamage('HEADSHOT', end.clone().setY(end.y + 0.4), true);
      (NET ? NET.damage : damageBot)(head ? RAIL_DMG + 40 : RAIL_DMG, end, true, { headshot: head });
    } else wallSparks(end, 10, 3);
  }
}
function updateBeamVisual() {
  const on = firing && player.weapon === 'beam' && player.hp > 0 && (!run || run.phase === 'go');
  // "Show my beam" off hides only the visual; sound, sparks and damage stay
  beamMesh.visible = on && S.beamVis !== false;
  if (beamGain) beamGain.gain.setTargetAtTime(on ? 0.05 : 0, actx.currentTime, 0.02);
  if (!on) return;
  eyeRay();
  const tw = rayWorld(_o, _d, BEAM_RANGE);
  const tb = (run && run.sc.kind === 'orbs' ? training.rayTargets(_o, _d, tw) : shotTarget(_o, _d, tw));
  const end = _o.clone().addScaledVector(_d, Math.min(tw, tb));
  _m.copy(muzzleLocal); camera.localToWorld(_m);
  const len = _m.distanceTo(end);
  beamMesh.position.copy(_m).lerp(end, 0.5);
  beamMesh.scale.set(0.8 + Math.random() * 0.4, len, 0.8 + Math.random() * 0.4);
  beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(_m).normalize());
  if (tw < BEAM_RANGE && tb >= tw && Math.random() < 0.5) wallSparks(end, 1, 2);
}

function setWeapon(w) {
  if (player.weapon === w) return;
  if (run && !(run.sc.kind === 'duel' && run.sc.weapon === 'both')) return; // drills choose the weapon
  unlatchBeam();
  player.weapon = w; sfx.swap();
}

// ------------------------------------------------------------------ input
const keys = {};
let jumpBuf = 0; // a tapped jump is remembered for 120 ms, so tapping just before landing works
let jumpHeld = false, dashReq = false, dashBuf = 0, testMove = { f: 0, s: 0 };
let lookDX = 0, lookDY = 0; // radians
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space') { jumpHeld = true; if (!e.repeat) jumpBuf = 0.12; }
  if (e.code === 'KeyR' && run && !e.repeat) training.retry();
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyF') && !e.repeat) dashReq = true;
  if (e.code === 'Digit1' || e.code === 'KeyQ') setWeapon('beam');
  if (e.code === 'Digit2' || e.code === 'KeyE') setWeapon('rail');
  if (e.code === 'Escape' && state === 'play' && !document.pointerLockElement) openMenu();
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Space') jumpHeld = false; });
addEventListener('wheel', () => { if (state === 'play') setWeapon(player.weapon === 'beam' ? 'rail' : 'beam'); });
canvas.addEventListener('mousedown', (e) => {
  if (state !== 'play' || isTouch) return;
  if (!document.pointerLockElement) { canvas.requestPointerLock(); return; }
  if (e.button === 0) { firing = true; tapReq = 1; }
  if (e.button === 2) setWeapon(player.weapon === 'beam' ? 'rail' : 'beam');
});
addEventListener('mouseup', (e) => { if (e.button === 0 && !isTouch) firing = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  const k = 0.0022 * S.mouse;
  lookDX -= e.movementX * k; lookDY -= e.movementY * k;
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && state === 'play' && !isTouch) openMenu();
});

// touch: stick on the left, look anywhere else, buttons on the right
const touchEl = document.getElementById('touch');
const stickBase = document.getElementById('stickBase'), stickKnob = document.getElementById('stickKnob');
let stick = null; // {id, ox, oy, x, y}
const lookPointers = new Map();
const stickVec = { x: 0, y: 0 };
function updateStick() {
  if (!stick) { stickVec.x = stickVec.y = 0; stickBase.style.display = 'none'; return; }
  let dx = stick.x - stick.ox, dy = stick.y - stick.oy;
  const max = 60, len = Math.hypot(dx, dy);
  if (len > max) { stick.ox = stick.x - dx / len * max; stick.oy = stick.y - dy / len * max; dx = stick.x - stick.ox; dy = stick.y - stick.oy; }
  stickBase.style.display = 'block';
  stickBase.style.left = stick.ox + 'px'; stickBase.style.top = stick.oy + 'px';
  stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  // 8-way digital stick (full speed, like keys) for proper strafe jumping
  const dead = 14;
  if (S.stickMode === 'free') {
    // any direction at full speed; close to straight up / sideways it snaps, so strafe jumps still work
    const l = Math.hypot(dx, dy);
    if (l < dead) stickVec.x = stickVec.y = 0;
    else { const x = dx / l, y = -dy / l; stickVec.x = Math.abs(x) < 0.24 ? 0 : x; stickVec.y = Math.abs(y) < 0.24 ? 0 : y; }
    return;
  }
  stickVec.x = dx > dead ? 1 : dx < -dead ? -1 : 0;
  stickVec.y = dy < -dead ? 1 : dy > dead ? -1 : 0;
}
touchEl.addEventListener('pointerdown', (e) => {
  if (e.target !== touchEl) return;
  try { touchEl.setPointerCapture(e.pointerId); } catch (_) {}
  if (editing) return;
  if (e.clientX < innerWidth * S.stickZone && !stick) {
    stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    updateStick();
  } else {
    lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
});
touchEl.addEventListener('pointermove', (e) => {
  if (stick && e.pointerId === stick.id) { stick.x = e.clientX; stick.y = e.clientY; updateStick(); return; }
  const lp = lookPointers.get(e.pointerId);
  if (lp) {
    const k = S.touch * 0.01;
    lookDX -= (e.clientX - lp.x) * k; lookDY -= (e.clientY - lp.y) * k;
    lp.x = e.clientX; lp.y = e.clientY;
  }
});
const endTouch = (e) => {
  if (stick && e.pointerId === stick.id) { stick = null; updateStick(); }
  lookPointers.delete(e.pointerId);
};
touchEl.addEventListener('pointerup', endTouch);
touchEl.addEventListener('pointercancel', endTouch);

// ---- editable layout. Positions are fractions of the screen, size in px.
const LAYOUT_DEFAULT = {
  bFire: { x: 0.885, y: 0.50, s: 108, on: true },
  bJump: { x: 0.93, y: 0.84, s: 84, on: true },
  bDash: { x: 0.80, y: 0.66, s: 72, on: true },
  bSwap: { x: 0.79, y: 0.87, s: 66, on: true },
  bFireL: { x: 0.10, y: 0.30, s: 84, on: false },
  bBeam: { x: 0.70, y: 0.08, s: 52, on: true },
  bRail: { x: 0.78, y: 0.08, s: 52, on: true },
  bMenu: { x: 0.50, y: 0.07, s: 48, on: true },
  bRetry: { x: 0.43, y: 0.07, s: 48, on: true },
};
const BTN_LABEL = { bFire: 'Fire', bJump: 'Jump', bDash: 'Dash', bSwap: 'Swap weapon', bFireL: 'Left fire', bBeam: 'Beam', bRail: 'Rail', bMenu: 'Menu', bRetry: 'Restart drill (training only)' };
function layout() {
  const L = JSON.parse(JSON.stringify(LAYOUT_DEFAULT));
  if (S.layout) for (const k in S.layout) if (L[k]) Object.assign(L[k], S.layout[k]);
  return L;
}
let editing = false, editSel = null;
function applyLayout() {
  const L = layout();
  touchEl.style.setProperty('--op', S.ctrlOp);
  for (const id in L) {
    const el = document.getElementById(id), c = L[id];
    el.style.left = (c.x * innerWidth) + 'px';
    el.style.top = (c.y * innerHeight) + 'px';
    el.style.width = el.style.height = c.s + 'px';
    el.style.fontSize = Math.max(10, Math.round(c.s * 0.15)) + 'px';
    el.classList.toggle('off', !c.on);
  }
  document.getElementById('stickZone').style.width = (S.stickZone * 100) + '%';
}
function saveLayoutEntry(id, patch) {
  S.layout = S.layout || {};
  S.layout[id] = Object.assign({}, layout()[id], patch);
  saveSettings(); applyLayout();
}
const eSel = document.getElementById('eSel'), eSize = document.getElementById('eSize'), eShow = document.getElementById('eShow');
function selectForEdit(id) {
  editSel = id;
  document.querySelectorAll('.tbtn').forEach((b) => b.classList.toggle('sel', b.id === id));
  const c = layout()[id];
  eSel.textContent = 'Editing: ' + BTN_LABEL[id] + ' (drag to move)';
  eSize.value = c.s; eShow.checked = c.on;
}
eSize.addEventListener('input', () => { if (editSel) saveLayoutEntry(editSel, { s: +eSize.value }); });
eShow.addEventListener('input', () => { if (editSel) saveLayoutEntry(editSel, { on: eShow.checked }); });
const eOp = document.getElementById('eOp'), eZone = document.getElementById('eZone');
eOp.addEventListener('input', () => { S.ctrlOp = +eOp.value; saveSettings(); applyLayout(); });
eZone.addEventListener('input', () => { S.stickZone = +eZone.value; saveSettings(); applyLayout(); });
document.getElementById('eReset').addEventListener('click', () => {
  S.layout = null; S.ctrlOp = DEFAULTS.ctrlOp; S.stickZone = DEFAULTS.stickZone; saveSettings();
  eOp.value = S.ctrlOp; eZone.value = S.stickZone; applyLayout();
  if (editSel) selectForEdit(editSel);
});
document.getElementById('eDone').addEventListener('click', () => exitEdit());
function enterEdit() {
  editing = true; state = 'edit';
  menuEl.classList.add('hidden'); hudEl.classList.add('hidden');
  touchEl.classList.remove('hidden'); touchEl.classList.add('editing');
  eOp.value = S.ctrlOp; eZone.value = S.stickZone;
  editSel = null; eSel.textContent = 'Tap a button to edit it. Drag buttons to move them.';
  document.querySelectorAll('.tbtn').forEach((b) => b.classList.remove('sel', 'down'));
  applyLayout();
}
function exitEdit() {
  editing = false; touchEl.classList.remove('editing');
  document.querySelectorAll('.tbtn').forEach((b) => b.classList.remove('sel'));
  openMenu();
}

function holdButton(id, down, up, aims) {
  const el = document.getElementById(id);
  let last = null, drag = null;
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (_) {}
    if (editing) {
      selectForEdit(id);
      const c = layout()[id];
      drag = { dx: e.clientX - c.x * innerWidth, dy: e.clientY - c.y * innerHeight };
      return;
    }
    el.classList.add('down');
    last = { x: e.clientX, y: e.clientY }; down();
  });
  el.addEventListener('pointermove', (e) => {
    if (editing && drag) {
      const x = Math.min(1, Math.max(0, (e.clientX - drag.dx) / innerWidth));
      const y = Math.min(1, Math.max(0, (e.clientY - drag.dy) / innerHeight));
      el.style.left = (x * innerWidth) + 'px'; el.style.top = (y * innerHeight) + 'px';
      drag.x = x; drag.y = y;
      return;
    }
    if (!last || !(typeof aims === 'function' ? aims() : aims)) return;
    const k = S.touch * 0.01;
    lookDX -= (e.clientX - last.x) * k; lookDY -= (e.clientY - last.y) * k;
    last = { x: e.clientX, y: e.clientY };
  });
  const rel = () => {
    if (editing) { if (drag && drag.x !== undefined) saveLayoutEntry(id, { x: drag.x, y: drag.y }); drag = null; return; }
    el.classList.remove('down'); last = null; if (up) up();
  };
  el.addEventListener('pointerup', rel); el.addEventListener('pointercancel', rel);
}
holdButton('bFire', fireDown, fireUp, () => !!S.fireAim);
holdButton('bFireL', fireDown, fireUp, () => !!S.fireAim);
holdButton('bJump', () => { jumpHeld = true; jumpBuf = 0.12; }, () => { jumpHeld = false; }, false);
holdButton('bDash', () => { dashReq = true; }, null, false);
holdButton('bSwap', () => setWeapon(player.weapon === 'beam' ? 'rail' : 'beam'), null, false);
holdButton('bBeam', () => setWeapon('beam'), null, false);
holdButton('bRail', () => setWeapon('rail'), null, false);
holdButton('bMenu', () => openMenu(), null, false);
holdButton('bRetry', () => { if (run) training.retry(); }, null, false);
document.getElementById('editCtl').addEventListener('click', enterEdit);
addEventListener('resize', applyLayout);
applyLayout();

// ------------------------------------------------------------------ gyroscope
// Native app: AimyardNative.takeGyro() returns "yaw,pitch" radians accumulated
// since the last call, already mapped to the screen orientation.
// Browser fallback: devicemotion rotationRate.
let webGyroYaw = 0, webGyroPitch = 0, webGyroLast = 0;
let gyroBias = { x: 0, y: 0, n: 0 };
if (!NATIVE && 'DeviceMotionEvent' in window) {
  addEventListener('devicemotion', (e) => {
    const r = e.rotationRate; if (!r) return;
    const now = performance.now();
    const dt = webGyroLast ? Math.min(0.1, (now - webGyroLast) / 1000) : 0;
    webGyroLast = now;
    if (!dt) return;
    const gx = THREE.MathUtils.degToRad(r.beta || 0), gy = THREE.MathUtils.degToRad(r.gamma || 0);
    if (gyroBias.n < 60 && Math.abs(gx) + Math.abs(gy) < 0.1) {
      gyroBias.x += (gx - gyroBias.x) / (gyroBias.n + 1); gyroBias.y += (gy - gyroBias.y) / (gyroBias.n + 1); gyroBias.n++;
    }
    const x = gx - gyroBias.x, y = gy - gyroBias.y;
    const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    let yawL, pitchU;
    if (ang === 90) { yawL = x; pitchU = -y; }
    else if (ang === 270 || ang === -90) { yawL = -x; pitchU = y; }
    else if (ang === 180) { yawL = -y; pitchU = -x; }
    else { yawL = y; pitchU = x; }
    webGyroYaw += yawL * dt; webGyroPitch += pitchU * dt;
  });
}
function takeGyro() {
  let y = 0, p = 0;
  if (nativeGL) [y, p] = nativeGL.takeGyro();
  else if (NATIVE) {
    const s = NATIVE.takeGyro();
    if (s) { const parts = s.split(','); y = +parts[0] || 0; p = +parts[1] || 0; }
  } else { y = webGyroYaw; p = webGyroPitch; webGyroYaw = webGyroPitch = 0; }
  if (!S.gyro || state !== 'play') return [0, 0];
  if (S.gyroFire && !firing) return [0, 0];
  return [y * S.gyroScale, p * S.gyroScale * S.gyroV * (S.gyroInv ? -1 : 1)];
}

// ------------------------------------------------------------------ training scenarios
// Scenario data lives in scenarios.js, the engine in training.js.
let run = null;
const STATS = JSON.parse(localStorage.getItem('aimyard.stats') || '{}');
const saveStats = () => localStorage.setItem('aimyard.stats', JSON.stringify(STATS));
const training = createTraining({
  THREE, S, scene, player, bot, ai, STATS, saveStats, C: { EYE, PH, MAXHP }, emit, sfx, blip,
  setRun: (r) => { run = r; }, rayWorld, botHit, showDamage, wallSparks, hitSparks,
  popSparks: (p) => killSparks(p, 16, 4.5), hitMark: () => { hitmarkT = 0.08; },
  botFlinch: (head) => { if (bot.model) { bot.model.flinch = 1; bot.model.flinchHead = head; } },
  // is a sphere inside a wall?
  buried: (p, r) => boxes.some((b) => p.x + r > b.a[0] && p.x - r < b.b[0] && p.y + r > b.a[1] && p.y - r < b.b[1] && p.z + r > b.a[2] && p.z - r < b.b[2]),
  shotFx: (end) => {
    _m.copy(muzzleLocal); camera.localToWorld(_m); addTrail(_m.clone(), end, FX.railColor, true);
    blip(900, 0.05, 'square', 0.05, 0.5); emit('shot', { weapon: 'rail', scenario: true });
  },
  audioInit, leaveNet: () => { if (NET) NET.leave(); }, // training is offline: leave the online match first
  loadMap: (id) => { if (loadedMap !== id) { buildMap(id); loadedMap = id; } },
  botActive: (on) => {
    bot.alive = on; bot.model.g.visible = on; bot.hp = MAXHP; bot.model.dead = -1; bot.charge = 0; bot.beamOn = false; if (!on) bot.respawn = 1e9;
  },
  enterTraining: (sc) => {
    deathT = 0; document.getElementById('deathOv').classList.remove('on'); hudEl.classList.remove('dead');
    const duel = sc.kind === 'duel';
    hudEl.classList.add('training'); hudEl.classList.toggle('duel', duel);
    touchEl.classList.add('training'); touchEl.classList.toggle('still', !!sc.lock); touchEl.classList.toggle('oneGun', !(duel && sc.weapon === 'both'));
    firing = false; tapReq = 0; tapLatch = false; beamLatched = false; syncFireBtn();
    enterPlay();
  },
  leaveTraining: () => {
    hudEl.classList.remove('training', 'duel'); touchEl.classList.remove('training', 'still', 'oneGun');
    bot.alive = true; bot.respawn = 0; bot.model.g.visible = true;
  },
  stopFiring: () => { firing = false; if (beamGain && actx) beamGain.gain.value = 0; },
  setState: (v) => { state = v; if (document.pointerLockElement) document.exitPointerLock(); touchEl.classList.add('hidden'); },
  openMenu: () => openMenu(), toast: (h, k) => toast(h, k), copyText: (t, m) => copyText(t, m), askText: (t, f) => askText(t, f),
});
const SCENARIOS = training.SCENARIOS, startScenario = training.start, renderScenarioList = training.renderList;
const updateRun = training.update, endRun = training.end;
const results = (on) => { if (!on) training.hideResults(); };
document.getElementById('resRetry').addEventListener('click', () => { if (run) training.retry(); else { results(false); startGame(); } });
document.getElementById('resMenu').addEventListener('click', () => { results(false); endRun(); openMenu(); });

// ------------------------------------------------------------------ duel match limits
const MATCH = { endless: {}, f10: { frags: 10 }, f25: { frags: 25 }, t3: { secs: 180 }, t5: { secs: 300 } };
let match = { mode: 'endless', t: 0, over: false };
function resetMatch() {
  match = { mode: MATCH[S.matchMode] ? S.matchMode : 'endless', t: 0, over: false };
  player.kills = player.deaths = player.beamShots = player.beamHits = player.railShots = player.railHits = 0; dmgTaken = 0;
  ai.resetAdapt();
}
function matchCheck(force) {
  if (NET || run || match.over) return;
  const L = MATCH[match.mode], k = player.kills, d = player.deaths;
  if (!force && !(L.frags && (k >= L.frags || d >= L.frags))) return;
  match.over = true;
  const pc = (a, b) => (b ? Math.round(a / b * 100) : 0) + '%', t = Math.round(match.t);
  setTimeout(() => {
    if (state !== 'play' || run || NET) return;
    firing = false; if (beamGain && actx) beamGain.gain.value = 0;
    training.matchResults((MAP_INFO[loadedMap] || {}).name || 'Duel', `${k} : ${d}`, k > d ? 'YOU WIN' : k < d ? 'THE BOT WINS' : 'DRAW',
      [['Beam', pc(player.beamHits, player.beamShots)], ['Rail', pc(player.railHits, player.railShots)], ['Damage taken', Math.round(dmgTaken)], ['Time', Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')]],
      k > d + 4 ? 'Comfortable win. Raise the bot skill or try adaptive difficulty.' : k < d - 4 ? 'Tough one. Drop the skill by one and work on Beam Duel in training.' : 'Close match. That is where you improve fastest.');
  }, 900);
}

// ------------------------------------------------------------------ text helpers (work inside the Android app too)
async function copyText(text, ok) {
  let done = false;
  try { await navigator.clipboard.writeText(text); done = true; } catch (e) { /* fall back to a visible box */ }
  if (done) toast(ok, 'gold'); else askText('Select all and copy this code', null, text);
}
function askText(title, fn, value = '') {
  const o = document.createElement('div'); o.className = 'ask';
  o.innerHTML = '<div><b></b><textarea spellcheck="false"></textarea><div class="row"><button class="go">OK</button><button class="no">CANCEL</button></div></div>';
  const ta = o.querySelector('textarea'); o.querySelector('b').textContent = title; ta.value = value;
  for (const k of ['keydown', 'keyup']) ta.addEventListener(k, (e) => e.stopPropagation());
  o.querySelector('.go').addEventListener('click', () => { o.remove(); if (fn && ta.value.trim()) fn(ta.value.trim()); });
  o.querySelector('.no').addEventListener('click', () => o.remove());
  document.body.appendChild(o); ta.focus(); if (value) { ta.select(); try { if (document.execCommand('copy')) toast('Copied', 'gold'); } catch (e) { /* manual copy */ } }
}
// ---- backup code: settings, touch layout, crosshairs, scores, career and custom drills
function exportConfig() {
  const o = {}; for (const k of BACKUP_KEYS) { const v = localStorage.getItem(k); if (v) o[k] = v; }
  return 'AYCFG1-' + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, '');
}
function importConfig(text) {
  try {
    const m = /^AYCFG1-([A-Za-z0-9+/]+)$/.exec(String(text).replace(/\s+/g, '')), o = JSON.parse(decodeURIComponent(escape(atob(m[1])))), out = {};
    for (const k of BACKUP_KEYS) if (typeof o[k] === 'string') { const v = JSON.parse(o[k]); if (!v || typeof v !== 'object') throw new Error('bad ' + k); out[k] = o[k]; }
    if (!Object.keys(out).length) throw new Error('empty');
    localStorage.setItem('aimyard.import', JSON.stringify(out));
    location.reload(); return true;
  } catch (e) { toast('That is not a valid backup code. Nothing was changed.'); return false; }
}

// ------------------------------------------------------------------ menu / state
let state = 'menu';
const menuEl = document.getElementById('menu'), hudEl = document.getElementById('hud');
function openMenu() {
  if (editing) { editing = false; touchEl.classList.remove('editing'); }
  if (run) { endRun(); results(false); }
  state = 'menu'; tapReq = 0; firing = false; beamLatched = false; syncFireBtn(); jumpHeld = false; stick = null; updateStick(); lookPointers.clear();
  menuEl.classList.remove('hidden'); hudEl.classList.add('hidden'); touchEl.classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
  if (beamGain && actx) beamGain.gain.value = 0;
  document.getElementById('play').textContent = loadedMap === S.map && !match.over && match.mode === S.matchMode ? 'RESUME' : 'PLAY';
  renderScenarioList();
  emit('menuOpen');
}
let loadedMap = null;
function startGame() {
  audioInit();
  if (NET) { enterPlay(); return; } // online: resume the match
  endRun(); results(false);
  if (loadedMap !== S.map || match.over || match.mode !== S.matchMode) {
    if (loadedMap !== S.map) { buildMap(S.map); loadedMap = S.map; }
    resetMatch();
    spawnPlayer(); spawnBot();
  }
  enterPlay();
}
function enterPlay() {
  player.air = NET ? NET.rules.air !== false : S.air !== false;
  refreshHitbox();
  resize();
  state = 'play';
  menuEl.classList.add('hidden'); hudEl.classList.remove('hidden');
  if (isTouch) {
    touchEl.classList.remove('hidden');
    applyLayout();
    const de = document.documentElement;
    if (!NATIVE && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen().catch(() => {});
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
  } else canvas.requestPointerLock();
  lastT = performance.now(); acc = 0;
  emit('playStart', { mode: NET ? 'online' : run ? 'scenario' : 'duel', map: loadedMap, scenario: run ? run.id : null });
}
document.getElementById('play').addEventListener('click', startGame);
function renderMapList() {
  const row = document.querySelector('.row.maps');
  row.innerHTML = '';
  const ids = Object.keys(MAPS).filter((id) => !(MAP_INFO[id] || {}).hidden);
  const groups = [['ROOFTOPS', ids.filter((id) => (MAP_INFO[id] || {}).mode === 'rooftop')],
    ['ARENAS', ids.filter((id) => (MAP_INFO[id] || {}).mode !== 'rooftop')]];
  for (const [label, list] of groups) {
    if (!list.length) continue;
    const h = document.createElement('div'); h.className = 'mapgroup'; h.textContent = label; row.appendChild(h);
  for (const id of list) {
    const info = MAP_INFO[id] || { name: id };
    const b = document.createElement('button');
    b.className = 'map' + (id === S.map ? ' sel' : '');
    b.dataset.map = id; b.textContent = info.name; b.title = info.desc || '';
    b.addEventListener('click', () => {
      S.map = id; saveSettings();
      row.querySelectorAll('.map').forEach((x) => x.classList.toggle('sel', x === b));
      document.getElementById('mapDesc').textContent = info.desc || '';
      document.getElementById('play').textContent = loadedMap === S.map && !match.over && match.mode === S.matchMode ? 'RESUME' : 'PLAY';
    });
    if (info.mode === 'rooftop') b.classList.add('roof');
    row.appendChild(b);
  }
  }
  const cur = MAP_INFO[S.map];
  document.getElementById('mapDesc').textContent = cur ? cur.desc || '' : '';
}
function bindSetting(id, key, kind, onChange) {
  const el = typeof id === 'string' ? document.getElementById(id) : id;
  const out = el.parentElement.querySelector('output');
  const show = () => { if (out) out.textContent = S[key]; };
  if (kind === 'bool') el.checked = !!S[key]; else el.value = S[key];
  show();
  el.addEventListener('input', () => {
    S[key] = kind === 'bool' ? el.checked : kind === 'num' ? parseFloat(el.value) : el.value;
    show(); saveSettings();
    if (key === 'hitbox' && bot.model) refreshHitbox();
    if (key === 'fov' || key === 'res') resize();
    if (key === 'vol' && master) master.gain.value = S.vol;
    if (key === 'hitSnd' && actx) sfx.hit(10);
    if (onChange) onChange(S[key]);
    emit('setting', key, S[key]);
  });
}
bindSetting('sGyro', 'gyro', 'bool');
bindSetting('sGyroFire', 'gyroFire', 'bool');
bindSetting('sGyroScale', 'gyroScale', 'num');
bindSetting('sGyroInv', 'gyroInv', 'bool');
bindSetting('sTouch', 'touch', 'num');
bindSetting('sMouse', 'mouse', 'num');
bindSetting('sFov', 'fov', 'num');
bindSetting('sHitbox', 'hitbox', 'str');
bindSetting('sSkill', 'skill', 'num');
bindSetting('sBotFire', 'botFire', 'bool');
bindSetting('sBeamToggle', 'beamToggle', 'bool', () => { if (!S.beamToggle) unlatchBeam(); });
bindSetting('sFireAim', 'fireAim', 'bool');
bindSetting('sDashPow', 'dashPower', 'num');
bindSetting('sBeamVis', 'beamVis', 'bool');
bindSetting('sEnemyBeamVis', 'enemyBeamVis', 'bool');
bindSetting('sFootsteps', 'footsteps', 'bool');
bindSetting('sDmgDir', 'dmgDir', 'bool');
bindSetting('sAir', 'air', 'bool');
bindSetting('sRes', 'res', 'num');
bindSetting('sGyroV', 'gyroV', 'num');
bindSetting('sTgt', 'tgtColor', 'str');
bindSetting('sHitSnd', 'hitSnd', 'str');
bindSetting('sVol', 'vol', 'num');
bindSetting('sRegen', 'regen', 'bool');
bindSetting('sRegenDelay', 'regenDelay', 'num');
bindSetting('sRegenRate', 'regenRate', 'num');
bindSetting('sPickups', 'pickups', 'bool');
// ---- 3.0 settings
const playLabel = () => { document.getElementById('play').textContent = loadedMap === S.map && !match.over && match.mode === S.matchMode ? 'RESUME' : 'PLAY'; };
const applyUi = () => document.documentElement.style.setProperty('--ui', Math.max(0.8, Math.min(1.6, +S.uiScale || 1)));
applyUi();
for (const [id, key, kind, fn] of [
  ['sViewZoom', 'viewZoom', 'num', () => resize()], ['sBotScale', 'botScale', 'num'],
  ['sHitCircle', 'hitCircle', 'bool'], ['sHitX', 'hitX', 'bool'], ['sWallFx', 'wallFx', 'bool'], ['sHitFx', 'hitFx', 'bool'], ['sKillFx', 'killFx', 'bool'], ['sDmgNums', 'dmgNums', 'bool'],
  ['sRailVis', 'railVis', 'bool'], ['sEnemyRailVis', 'enemyRailVis', 'bool'],
  ['sMoveStyle', 'moveStyle', 'str'], ['sStickMode', 'stickMode', 'str'], ['sCamSmooth', 'camSmooth', 'bool'], ['sTilt', 'strafeTilt', 'num'], ['sSpeedo', 'speedo', 'bool'],
  ['sBotStyle', 'botStyle', 'str'], ['sBotJump', 'botJump', 'num'], ['sBotRail', 'botRail', 'num'], ['sBotTell', 'botRailTell', 'bool'], ['sBotRetreat', 'botRetreat', 'str'], ['sBotDash', 'botDash', 'bool'], ['sBotAdapt', 'botAdapt', 'bool'],
  ['sMatch', 'matchMode', 'str', () => playLabel()], ['sKillSnd', 'killSnd', 'str', () => { if (actx) sfx.frag(); }],
  ['sTrainAuto', 'trainAutoFire', 'bool'], ['sTrainCount', 'trainCount', 'num'], ['sTrainPace', 'trainPace', 'bool'],
  ['sRoomTheme', 'roomTheme', 'str', () => { if (loadedMap === 'room' || loadedMap === 'pit') loadedMap = null; }],
]) bindSetting(id, key, kind, fn);
// the interface scale applies on release: scaling the slider while it is dragged would make it jump
bindSetting('sUiScale', 'uiScale', 'num'); document.getElementById('sUiScale').addEventListener('change', applyUi);
document.getElementById('cfgCopy').addEventListener('click', () => copyText(exportConfig(), 'Backup code copied. Keep it somewhere safe.'));
document.getElementById('cfgPaste').addEventListener('click', () => askText('Paste a backup code. This replaces your current settings and scores.', importConfig));
document.querySelectorAll('#setNav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#setNav button').forEach((x) => x.classList.toggle('sel', x === b));
  document.querySelectorAll('#tSet .sg').forEach((g) => g.classList.toggle('hidden', g.dataset.g !== b.dataset.g));
}));
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('sel', x === b));
  document.querySelectorAll('.tabpage').forEach((pg) => pg.classList.toggle('hidden', pg.id !== b.dataset.tab));
  if (b.dataset.tab === 'tTrain') renderScenarioList();
  emit('tabOpen', b.dataset.tab);
}));
document.getElementById('calib').addEventListener('click', () => {
  if (NATIVE && NATIVE.recalibrate) NATIVE.recalibrate();
  gyroBias = { x: 0, y: 0, n: 0 };
  feed('gyro recalibrated');
});
if (!isTouch && !location.search.includes('touch')) document.getElementById('editCtl').classList.add('hidden');
document.getElementById('hint').textContent = isTouch
  ? 'Left side: move. Right side: drag to look. Turn the phone to aim with the gyro. Hold FIRE and drag on it to fine-aim. Hold JUMP to keep hopping.'
  : 'WASD move, mouse aim, left click fire, right click / Q / E / wheel switch weapon, space jump (hold to hop), Esc menu.';
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') openMenu(); });
renderScenarioList();

// ------------------------------------------------------------------ regen, pickups, jump pads
let simTime = 0;
function regenStep(e, dt) {
  if (!S.regen || e.hp <= 0 || e.hp >= MAXHP) return;
  if (simTime - (e.lastHurt || -99) < S.regenDelay) return;
  e.hp = Math.min(MAXHP, e.hp + S.regenRate * dt);
}
function worldStep(dt) {
  simTime += dt;
  if (!NET) regenStep(player, dt); // online: the match host runs regeneration
  if (bot.alive) regenStep(bot, dt);
  for (const pd of pads) {
    pd.cd = Math.max(0, pd.cd - dt);
    pd.ring.position.y = pd.y + 0.4 + Math.sin(simTime * 6) * 0.15;
    for (const e of [player, bot]) {
      if (e === bot && !bot.alive) continue;
      if (Math.abs(e.pos.x - pd.x) < pd.w / 2 && Math.abs(e.pos.z - pd.z) < pd.d / 2 && Math.abs(e.pos.y - pd.y) < 0.35 && e.vel.y <= 0.5) {
        e.vel.set(pd.vel[0] + e.vel.x * 0.3, pd.vel[1], pd.vel[2] + e.vel.z * 0.3); e.onGround = false; e.pos.y += 0.05;
        if (e === player) { blip(320, 0.25, 'sine', 0.12, 3); emit('jumpPad', pd); }
        if (e === bot && nav && bot.path) {
          // continue along the path from the pad's node so the bot steers to the landing, not back to the pad
          let k = -1;
          for (let i = Math.max(0, bot.pi - 1); i < bot.path.length; i++) { const q = nav.nodes[bot.path[i]]; if (Math.hypot(q[0] - pd.x, q[2] - pd.z) < 1.6) { k = i; break; } }
          if (k >= 0 && k + 1 < bot.path.length) { bot.pi = k + 1; bot.link = { to: bot.path[k + 1], type: 'pad', dashed: false, launched: true }; }
          else bot.link = null;
          bot.airT = 0;
        }
      }
    }
  }
  if (NET) { NET.pickups(dt, pickups, deathT > 0); return; } // online: the host owns the pickups
  if (!S.pickups) { for (const pk of pickups) pk.m.visible = false; return; }
  for (const pk of pickups) {
    if (pk.t > 0) { pk.t -= dt; pk.m.visible = pk.t <= 0; continue; }
    pk.m.visible = true;
    pk.m.rotation.y += dt * 2; pk.m.position.y = pk.y + 0.8 + Math.sin(simTime * 3 + pk.x) * 0.12;
    for (const e of [player, bot]) {
      if (e === bot && !bot.alive) continue;
      if (e === player && deathT > 0) continue;
      if (e.hp >= MAXHP) continue;
      if (Math.hypot(e.pos.x - pk.x, e.pos.z - pk.z) < 0.9 && Math.abs(e.pos.y - pk.y) < 1.4) {
        e.hp = Math.min(MAXHP, e.hp + pk.amount);
        pk.t = pk.respawn; pk.m.visible = false;
        if (e === player) { blip(pk.kind === 'mega' ? 500 : 800, 0.2, 'triangle', 0.15, 1.8); emit('pickup', { kind: pk.kind, who: 'player' }); }
        break;
      }
    }
  }
}

// ------------------------------------------------------------------ loop
const hitXEl = document.getElementById('hitx'), speedEl = document.getElementById('speedo'), matchEl = document.getElementById('matchInfo');
const dashBtn = document.getElementById('bDash'); let dashBtnRdy = true;
on('dash', (d) => { if (d.who === 'player') { sfx.dash(); fovKick = 1; } });
let lastT = performance.now(), acc = 0, fpsT = 0, fpsN = 0, measuredFps = 0;
let wasOnGround = true, camOff = 0, camTilt = 0, speedT = 0;
// one fixed physics step (125 Hz). Rendering rate never changes the simulation.
function simTick(fwd, side, locked) {
  player.prev.copy(player.pos); bot.prev.copy(bot.pos);
  if (dashReq) { dashBuf = 0.1; dashReq = false; } // a press is remembered for 100 ms
  const wasUp = player.vel.y;
  physicsStep(player, fwd, side, player.yaw, (jumpHeld || jumpBuf > 0) && !locked, TICK, dashBuf > 0 && !locked ? lookDash() : false);
  jumpBuf = player.vel.y > wasUp + 4 ? 0 : Math.max(0, jumpBuf - TICK);
  dashBuf = player.dashCd === DASH_CD ? 0 : Math.max(0, dashBuf - TICK);
  if (player.pos.y < killY) playerFell();
  recordPlayer();
  if (state !== 'play') return;
  if (!NET) {
    botThink(TICK);
    if (bot.pos.y < killY) botFell();
  }
  weaponStep(TICK);
  if (!run) { worldStep(TICK); if (!NET && !match.over) { match.t += TICK; const L = MATCH[match.mode]; if (L.secs && match.t >= L.secs) matchCheck(true); } }
}
function playerFell() {
  if (run) { spawnPlayer(); return; }
  if (NET) NET.fell();
  player.deaths++;
  sfx.die();
  feed('you fell');
  emit('death', { map: loadedMap, fell: true });
  spawnPlayer();
}
function botFell() {
  if (!bot.alive || run) { if (run) spawnBot(); return; }
  bot.alive = false; bot.respawn = 1.0; bot.model.g.visible = false; bot.model.dead = -1; bot.vel.set(0, 0, 0);
  feed('the bot fell');
  emit('botFell', { map: loadedMap });
}

// ---- frame scheduling. VSync off (default): frames are produced as fast as the
// device allows, using MessageChannel tasks (no 4 ms timer clamping, no busy wait).
// VSync on: requestAnimationFrame (display refresh). Optional FPS limit in both.
const loopChan = new MessageChannel();
let nextDue = 0, renderCount = 0;
// menus never need more than 120 pictures a second: the phone stays cool for the match
let bench = false, waitMs = 0; // speed test running; ms spent waiting for the GPU
const vsyncOn = () => S.vsync && !bench;
const frameLimit = () => { if (bench) return 0; const lim = +S.fpsLimit || 0; return state === 'play' ? lim : lim ? Math.min(lim, 120) : 120; };
function scheduleFrame() {
  if (document.hidden) { requestAnimationFrame(loopEntry); return; } // paused while hidden
  if (vsyncOn()) { requestAnimationFrame(loopEntry); return; }
  const lim = frameLimit();
  if (lim > 0) {
    const wait = nextDue - performance.now();
    if (wait > 2) { setTimeout(() => loopChan.port2.postMessage(0), wait - 1); return; }
  }
  loopChan.port2.postMessage(0);
}
loopChan.port1.onmessage = () => loopEntry();
let waitFrom = 0;
function loopEntry() {
  // VSync off: at most MAX_IN_FLIGHT frames queued on the GPU. Without this the page
  // queues frames faster than the GPU finishes them, starving the compositor (the
  // displayed rate drops with long hitches while the counter shows hundreds of fps).
  // Polled with setTimeout(0): no busy wait.
  if (gpuFences.length && (vsyncOn() || document.hidden)) dropFences();
  else if (gpuFences.length >= MAX_IN_FLIGHT) {
    const gl = renderer.getContext();
    if (gl.isContextLost()) dropFences();
    else if (gl.getSyncParameter(gpuFences[0], gl.SYNC_STATUS) !== gl.SIGNALED) { waitFrom = waitFrom || performance.now(); setTimeout(loopEntry, 0); return; }
    else { gl.deleteSync(gpuFences.shift()); if (waitFrom) { waitMs += performance.now() - waitFrom; waitFrom = 0; } }
  }
  const now = performance.now();
  const lim = frameLimit();
  if (lim > 0) {
    const iv = 1000 / lim;
    if (now < nextDue - (vsyncOn() ? iv * 0.25 : 2)) { scheduleFrame(); return; }
    nextDue = now - nextDue > iv ? now + iv : nextDue + iv;
  }
  try { frame(now); } catch (e) { console.error(e); }
  if (nativeGL) {
    const t = performance.now();
    nativeGL.endFrame(vsyncOn() || (lim > 0 && lim <= displayHz() + 1)); // waits here when the GPU is behind
    waitMs += performance.now() - t;
    if (nativeGL.error()) { nativeFailed(nativeGL.error()); return; }
  } else if (!vsyncOn()) {
    const gl = renderer.getContext();
    const f = gl.fenceSync && !gl.isContextLost() ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (f) { gpuFences.push(f); gl.flush(); }
  }
  scheduleFrame();
}
// the engine could not run something: go back to the web renderer for good (GRAPHICS > Engine turns it on again)
function nativeFailed(why) {
  console.error('native engine: ' + why);
  S.engine = 'web'; S.engineError = String(why).slice(0, 300); saveSettings();
  location.reload();
}
const MAX_IN_FLIGHT = 2;
const gpuFences = [];
function dropFences() { const gl = renderer.getContext(); while (gpuFences.length) { const f = gpuFences.shift(); if (!gl.isContextLost()) gl.deleteSync(f); } }
document.addEventListener('visibilitychange', () => { lastT = performance.now(); });

// write to the page only when something changed: untouched elements cost nothing to show
const domMemo = new WeakMap();
const memo = (el, k, v) => { let m = domMemo.get(el); if (!m) domMemo.set(el, m = {}); if (m[k] === v) return false; m[k] = v; return true; };
const txt = (el, v) => { if (memo(el, 't', v)) el.textContent = v; };
const sty = (el, k, v) => { if (memo(el, k, v)) el.style[k] = v; };
const cls = (el, k, on) => { if (memo(el, k, !!on)) el.classList.toggle(k, !!on); };
function updateHud(dt, now) {
  txt(hud.hp, Math.max(0, Math.ceil(player.hp)));
  sty(hud.hpbar, 'width', Math.max(0, player.hp / MAXHP * 100) + '%');
  cls(hud.health, 'low', player.hp <= 50);
  txt(hud.accBeam, (player.beamShots ? Math.round(player.beamHits / player.beamShots * 100) : 0) + '%');
  txt(hud.accRail, (player.railShots ? Math.round(player.railHits / player.railShots * 100) : 0) + '%');
  txt(hud.kills, player.kills); txt(hud.deaths, player.deaths);
  cls(hud.wBeam, 'on', player.weapon === 'beam');
  cls(hud.wRail, 'on', player.weapon === 'rail');
  sty(hud.railcd, 'width', (player.weapon === 'rail' ? (1 - player.railCd / RAIL_CD) * 100 : 0) + '%');
  cls(hud.hitmark, 'on', hitmarkT > 0 && S.hitCircle !== false);
  cls(hitXEl, 'on', hitmarkT > 0 && !!S.hitX);
  hitmarkT -= dt; // after drawing: every hit shows for at least one frame
  if ((speedT -= dt) <= 0) {
    speedT = 0.08;
    txt(speedEl, S.speedo ? Math.round(Math.hypot(player.vel.x, player.vel.z) * 32) + ' u/s' : '');
    const L = MATCH[match.mode], left = L.secs ? Math.max(0, L.secs - match.t) : 0;
    txt(matchEl, NET || run ? '' : L.secs ? Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0') : L.frags ? 'first to ' + L.frags : '');
  }
  // damage direction: an arc around the crosshair pointing at the attacker
  dmgDirT = Math.max(0, dmgDirT - dt);
  const dOn = dmgDirT > 0 && S.dmgDir !== false && !run;
  if (dOn) {
    const src = NET ? NET.dmgFrom : bot.rpos;
    const rel = Math.atan2(-(src.x - player.rpos.x), -(src.z - player.rpos.z)) - player.yaw;
    sty(hud.dmgDirI, 'transform', 'rotate(' + (-rel).toFixed(3) + 'rad)');
  }
  sty(hud.dmgDir, 'opacity', dOn ? Math.min(1, dmgDirT * 2.2).toFixed(2) : '0');
  // low health pulse and hurt flash
  hurtFlash = Math.max(0, hurtFlash - dt * 2.5);
  const low = !run && player.hp > 0 && player.hp < 50 ? (50 - player.hp) / 50 : 0;
  const pulse = low ? low * (0.55 + 0.25 * Math.sin(now / 1000 * (4 + 4 * low))) : 0;
  sty(hud.lowHp, 'opacity', Math.min(1, pulse + hurtFlash * 0.8).toFixed(2));
}
function frame(now) {
  const rawDt = (now - lastT) / 1000; lastT = now;
  const dt = Math.min(rawDt, 0.25); // the tick loop is bounded separately (30 ticks)
  renderCount++;

  if (state === 'play') {
    // look: mouse/touch + gyro, applied every frame for lowest latency
    const [gy, gp] = takeGyro();
    player.yaw += lookDX + gy;
    player.pitch += lookDY + gp;
    lookDX = lookDY = 0;
    player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));

    let fwd = 0, side = 0;
    if (keys.KeyW) fwd += 1; if (keys.KeyS) fwd -= 1;
    if (keys.KeyD) side += 1; if (keys.KeyA) side -= 1;
    fwd += stickVec.y + testMove.f; side += stickVec.x + testMove.s;
    fwd = Math.max(-1, Math.min(1, fwd)); side = Math.max(-1, Math.min(1, side));
    const locked = (run && run.sc.lock) || deathT > 0;
    if (locked) { fwd = side = 0; }
    if (deathT > 0) { deathT -= dt; if (deathT <= 0) spawnPlayer(); }
    updateRun(dt);

    acc += dt;
    let n = 0;
    while (acc >= TICK && n++ < 30) {
      acc -= TICK;
      simTick(fwd, side, locked);
      if (state !== 'play') break;
    }
    if (acc > TICK) acc = 0; // way behind (tab was hidden): drop the backlog
    if (!player.onGround && wasOnGround && player.vel.y > 0) { sfx.jump(); emit('playerJump'); }
    if (player.onGround && !wasOnGround) {
      const k = Math.max(0, Math.min(1, (-pLastVy - 3) / 12));
      if (pAirT > 0.2 || k > 0) { sfx.land(k); emit('playerLand', k); }
      pStep = 0;
    }
    pAirT = player.onGround ? 0 : pAirT + dt;
    pLastVy = player.vel.y;
    // footsteps every ~2.4 m of running on the ground
    if (player.onGround && deathT <= 0) {
      const hs = Math.hypot(player.vel.x, player.vel.z);
      if (hs > 3) { pStep += hs * dt; if (pStep > 2.4) { pStep -= 2.4; sfx.step(Math.min(1, hs / MAXSPEED)); } }
    }
    wasOnGround = player.onGround;
  }
  // render between the last two physics states (physics runs at a fixed 125 Hz)
  const alpha = Math.min(1, acc / TICK);
  player.rpos.lerpVectors(player.prev, player.pos, alpha);
  bot.rpos.lerpVectors(bot.prev, bot.pos, alpha);

  if (testSpin) player.yaw += testSpin * dt; // test hook: steady camera turn
  // dash: a quick field-of-view punch that eases back
  if (fovKick > 0) {
    fovKick = Math.max(0, fovKick - dt * 2.6);
    const k = fovKick * fovKick * (3 - 2 * fovKick);
    camera.fov = baseFov * (1 + 0.13 * k); camera.updateProjectionMatrix();
  }
  // camera
  camOff = S.camSmooth === false ? 0 : Math.min(0.9, camOff + stepUp) * Math.exp(-dt * 13); stepUp = 0;
  camera.position.set(player.rpos.x, player.rpos.y + EYE - camOff, player.rpos.z);
  if (deathT > 0) {
    const e = 1 - Math.pow(1 - Math.min(1, (DEATH_TIME - deathT) / 0.55), 3);
    camera.position.y -= 1.15 * e;
    camera.rotation.set(player.pitch * (1 - e) + 0.35 * e, player.yaw, 0.6 * e);
  } else {
    const lat = S.strafeTilt > 0 ? (player.vel.x * Math.cos(player.yaw) - player.vel.z * Math.sin(player.yaw)) / MAXSPEED : 0;
    camTilt += (-Math.max(-1.3, Math.min(1.3, lat)) * S.strafeTilt * Math.PI / 180 - camTilt) * Math.min(1, dt * 9);
    camera.rotation.set(player.pitch, player.yaw, camTilt);
  }
  vm.visible = deathT <= 0;
  ctx.viewmodel.update(dt, now);

  if (bot.model) updateBotModel(dt);
  updateBotBeam();
  updateTell();
  updateBeamVisual();
  updateSparks(dt);
  for (let i = trails.length - 1; i >= 0; i--) {
    const t = trails[i]; t.t += dt;
    t.m.material.opacity = 0.9 * (1 - t.t / t.life);
    if (t.t >= t.life) { scene.remove(t.m); t.m.geometry.dispose(); t.m.material.dispose(); trails.splice(i, 1); }
  }

  emit('frame', dt, now, state);
  ctx.render(dt);
  if (dashBtn) { const rdy = player.dashReady && player.dashCd <= 0; if (rdy !== dashBtnRdy) { dashBtnRdy = rdy; dashBtn.classList.toggle('cd', !rdy); } }

  // HUD: at most 125 updates a second, the display cannot show more
  hudT += dt;
  if (state === 'play' && hudT >= 0.0079) updateHud(hudT, now);
  if (hudT >= 0.0079) hudT = 0;
  fpsN++; fpsT += rawDt;
  if (fpsT >= 0.5) {
    measuredFps = fpsN / fpsT; fpsN = 0; fpsT = 0;
    if (state === 'play' && !bench) dynResUpdate(measuredFps);
    hud.fps.textContent = Math.round(measuredFps) + ' fps' + (dynScale < 1 ? ' · ' + Math.round(dynScale * 100) + '%' : '');
  }
}

// ------------------------------------------------------------------ module context
// The contract every module (maps.js, graphics.js, crosshair.js, viewmodel.js,
// progression.js) receives. See CONTRACT.md.
function addDefaults(obj) { for (const k in obj) { if (!(k in DEFAULTS)) DEFAULTS[k] = obj[k]; if (!(k in S)) S[k] = obj[k]; } }
const toastEl = document.createElement('div'); toastEl.id = 'toasts'; document.body.appendChild(toastEl);
function toast(html, kind = '') {
  const d = document.createElement('div'); d.className = 'toast ' + kind; d.innerHTML = html;
  toastEl.appendChild(d); setTimeout(() => d.remove(), 3200);
}
function defaultViewmodelUpdate(dt, now) {
  const guns = ctx.viewmodel.guns;
  for (const k in guns) guns[k].visible = S.showGun !== false && player.weapon === k;
  const bob = player.onGround ? Math.sin(now / 90) * Math.min(1, Math.hypot(player.vel.x, player.vel.z) / MAXSPEED) * 0.008 : 0;
  vm.position.set(0.2, -0.22 + bob, -0.38 + (player.weapon === 'rail' && player.railCd > RAIL_CD - 0.15 ? 0.05 : 0));
}
const ctx = {
  THREE, scene, camera, renderer, canvas, isTouch, native: NATIVE, nativeGL,
  S, DEFAULTS, saveSettings, addDefaults,
  on, emit,
  player, bot, getRun: () => run, getState: () => state,
  constants: { MAXHP, EYE, PH, PR, RAIL_CD, BEAM_RANGE, MAXSPEED, TICK, GRAVITY, JUMPVEL, ACCEL, AIRACCEL, STEP, DASH_SPEED, DASH_UP, DASH_CD },
  setNav, getNav: () => nav, setMapBounds: (b) => { mapBounds = b; }, getMapBounds: () => mapBounds, getKillY: () => killY,
  getMapName: () => currentMapName, getFps: () => measuredFps,
  rebuildMap() { if (!currentMapName) return; const p = player.pos.clone(), v = player.vel.clone(); buildMap(currentMapName); player.pos.copy(p); player.vel.copy(v); player.prev.copy(p); },
  render: () => renderer.render(scene, camera),
  resize,
  MAPS, MAP_INFO,
  addMap(id, info, build) { MAPS[id] = build; MAP_INFO[id] = info; },
  build: {
    addBox, addStairs, addArchWall, addArchWallZ, addSpire, addTower, addCrenels, addJumpPad, addPickup, mat,
    add: (obj) => worldGroup.add(obj),
    group: () => worldGroup,
    setSpawns: (list) => { spawns = list; },
    setSky: (color, fogNear, fogFar, fogColor) => {
      scene.background = new THREE.Color(color);
      scene.fog = new THREE.Fog(fogColor !== undefined ? fogColor : color, fogNear, fogFar);
    },
    addSolid: (x0, y0, z0, x1, y1, z1) => boxes.push({ a: [x0, y0, z0], b: [x1, y1, z1] }),
  },
  materials: matCache,
  lights: { hemi, sun },
  getMapFog: () => mapFog,
  viewmodel: { group: vm, guns: { beam: gunBeam, rail: gunRail }, muzzleLocal, update: defaultViewmodelUpdate,
    setGun(kind, obj) { const old = this.guns[kind]; if (old) vm.remove(old); vm.add(obj); this.guns[kind] = obj; } },
  fx: { FX, beamMat, beamGlow, sparks },
  botModel: () => bot.model,
  // online play (net.js). setNet(adapter) enters online mode, setNet(null) leaves it.
  setNet: (n) => { NET = n; }, getNet: () => NET,
  startGame, openMenu, displayHz, renderCount: () => renderCount, waitMs: () => waitMs, setBench: (v) => { bench = !!v; freezeBot = bench; },
  getNet: () => NET,
  net: {
    makeBotModel, updateBotModel, makeHitbox, rayCylinder, rayWorld, canSee, emitSparks, addTrail, showDamage, feed,
    damagePlayer, netHitFx, spawnPlayer, startGame, openMenu, worldSound, botBeam, PR, PH,
    isDead: () => deathT > 0,
    // build the match map and drop into it; the bot sits out while online
    enterMap(name) {
      endRun(); results(false);
      buildMap(MAPS[name] ? name : 'courtyard'); loadedMap = '@net:' + name;
      player.kills = player.deaths = player.beamShots = player.beamHits = player.railShots = player.railHits = 0;
      bot.alive = false; bot.respawn = 1e9; bot.beamOn = false; if (bot.model) { bot.model.g.visible = false; bot.model.dead = -1; }
      deathT = 0; spawnPlayer();
    },
    // back to single player: the next PLAY rebuilds the chosen map with a fresh bot
    left() { deathT = 0; document.getElementById('deathOv').classList.remove('on'); hudEl.classList.remove('dead'); loadedMap = null; },
  },
  ui: { tab: (id) => document.getElementById(id), toast, feed, bindSetting },
  sfx, blip, audio: () => actx,
  unlockables: [],
  progress: null,
  stats: STATS, scenarios: SCENARIOS,
};
window.__aimyardCtx = ctx;
for (const [name, mod] of [['maps', ModMaps], ['rooftops', ModRoof], ['graphics', ModGfx], ['crosshair', ModCross], ['viewmodel', ModVM], ['progression', ModProg], ['perf', ModPerf], ['net', ModNet], ['bench', ModBench]]) {
  try { if (mod.init) mod.init(ctx); } catch (e) { console.error('module ' + name + ' failed to init', e); }
}
if (!MAPS[S.map] || (MAP_INFO[S.map] && MAP_INFO[S.map].hidden)) S.map = 'courtyard';
renderMapList();

// boot: show a map behind the menu
buildMap(S.map); loadedMap = null;
initBot();
spawnPlayer(); spawnBot();
resize();
openMenu();
if (DEFAULTS.fpsLimit === 0 && S.fpsLimit === undefined) S.fpsLimit = 0;
if (S.gfxFps && !localStorage.getItem('aimyard.fpsMigrated')) { S.fpsLimit = +S.gfxFps || 0; localStorage.setItem('aimyard.fpsMigrated', '1'); saveSettings(); }
if ('gfxFps' in S) { delete S.gfxFps; saveSettings(); }
scheduleFrame();

// test hook for automated screenshots
window.__aimyard = {
  scene, camera, THREE, getCtx: () => ctx, getWorld: () => worldGroup, getLights: () => ({ hemi, sun }), MAP_INFO, mapIds: () => Object.keys(MAPS), buildMap, getMapFogLive: () => scene.fog,
  setMove: (f, s) => { testMove.f = f; testMove.s = s; }, dash: () => { dashReq = true; },
  // run n physics ticks synchronously with the current inputs (for traversal tests)
  tick: () => loopEntry(), engine: () => nativeGL,
  fx: () => ({ sparks: sparkIdx, trails: trails.length }), gridOf: () => ai.getGrid(),
  freezeBot: (v) => { freezeBot = !!v; },
  spin: (r) => { testSpin = +r || 0; },
  simStep: (n, withBot = false) => {
    for (let i = 0; i < n; i++) {
      player.prev.copy(player.pos);
      physicsStep(player, Math.max(-1, Math.min(1, testMove.f)), Math.max(-1, Math.min(1, testMove.s)), player.yaw, jumpHeld, TICK, dashReq ? lookDash() : false);
      dashReq = false; recordPlayer();
      if (withBot) { bot.prev.copy(bot.pos); botThink(TICK); if (bot.pos.y < killY) botFell(); }
      if (deathT > 0) { deathT -= TICK; if (deathT <= 0) spawnPlayer(); }
      worldStep(TICK);
    }
  },
  getKillY: () => killY, getNav: () => nav, getBoxes: () => boxes, getFps: () => measuredFps, getDynScale: () => dynScale, renderCount: () => renderCount,
  getNet: () => NET, getSpawns: () => spawns, getPads: () => pads, getPickups: () => pickups, player, bot, S, startGame, openMenu, enterEdit, exitEdit, startScenario, targets: training.targets, training, ai, exportConfig, importConfig, simFull: (n) => { for (let i = 0; i < n && state === 'play'; i++) { updateRun(TICK); if (state === 'play') simTick(testMove.f, testMove.s, run && run.sc.lock); } }, getRun: () => run, STATS, setWeapon, setFiring: (v) => { firing = v; }, setJump: (v) => { jumpHeld = v; } };
