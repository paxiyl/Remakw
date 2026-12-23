// viewmodel module. See CONTRACT.md.
// Original gun models (LUMEN-7 beam projector, LONGWIRE rail rifle), procedural
// skins, viewmodel motion (bob / sway / recoil / breathing), and the GUN tab
// showcase with a rotating 3D preview rendered by the main renderer.
import * as THREE from './three.module.js';

const TAU = Math.PI * 2;
const GUN_NAMES = { beam: 'LUMEN-7 beam projector', rail: 'LONGWIRE rail rifle' };

// ---------------------------------------------------------------- skins
// pat: colors used by the procedural pattern (first = base)
const SKINS = [
  { id: 'graphite', name: 'Graphite', level: 1, body: '#3b434c', accent: '#6c7884', dark: '#1b2026', glow: '#46e6f0', glow2: '#b07cff', finish: 'satin' },
  { id: 'arctic', name: 'Arctic', level: 1, body: '#dfe8ef', accent: '#8fa6b8', dark: '#4f5f6c', glow: '#7fd8ff', pattern: 'camo', pat: ['#dfe8ef', '#b4c5d3', '#f8fbff', '#93a9ba'], finish: 'satin' },
  { id: 'ember', name: 'Ember', level: 1, body: '#2a2522', accent: '#ff6a1a', dark: '#141110', glow: '#ff7a2a', pattern: 'stripes', pat: ['#2a2522', '#4a3324'], anim: 'pulse', finish: 'satin' },
  { id: 'tidepool', name: 'Tidepool', level: 3, body: '#0f4a55', accent: '#e6d9b8', dark: '#0a272e', glow: '#3dffc8', pattern: 'hex', pat: ['#0f4a55', '#1e7480'], finish: 'gloss' },
  { id: 'circuit', name: 'Circuit', level: 5, body: '#123a24', accent: '#c9a43a', dark: '#0a1d12', glow: '#7dff4a', pattern: 'circuit', pat: ['#123a24', '#c9a43a', '#1b5034'], finish: 'satin' },
  { id: 'carbon', name: 'Carbon Weave', level: 7, body: '#1f2226', accent: '#e8263f', dark: '#101214', glow: '#ff3355', pattern: 'carbon', pat: ['#141619', '#3a3f46'], finish: 'gloss' },
  { id: 'dune', name: 'Dune Runner', level: 9, body: '#c2a272', accent: '#6e5a3c', dark: '#3b3225', glow: '#ffb347', pattern: 'pixel', pat: ['#c2a272', '#a3855a', '#86693f', '#dcc39c'], finish: 'matte' },
  { id: 'static', name: 'Violet Static', level: 12, body: '#2a1d3d', accent: '#b38cff', dark: '#150f20', glow: '#d16bff', pattern: 'waves', pat: ['#2a1d3d', '#46306a'], anim: 'flicker', finish: 'gloss' },
  { id: 'aurora', name: 'Aurora', level: 15, body: '#101a33', accent: '#9fe8ff', dark: '#090f20', glow: '#4dffb8', pattern: 'waves', pat: ['#101a33', '#1a3766'], anim: 'hue', hueSpeed: 0.06, finish: 'gloss' },
  { id: 'lattice', name: 'Crimson Lattice', level: 18, body: '#3a0d14', accent: '#f2c9c9', dark: '#1c070a', glow: '#ff2d4b', pattern: 'hex', pat: ['#3a0d14', '#86202f'], anim: 'pulse', finish: 'gloss' },
  { id: 'obsidian', name: 'Obsidian Gold', level: 21, body: '#0e0e11', accent: '#d9a83c', dark: '#060608', glow: '#ffcf4a', pattern: 'veins', pat: ['#0e0e11', '#c9952e'], finish: 'gloss' },
  { id: 'prism', name: 'Prism', level: 25, body: '#e3e8f2', accent: '#ffffff', dark: '#7d879b', glow: '#ff4df0', pattern: 'stripes', pat: ['#e3e8f2', '#c6d0e6'], anim: 'hue', hueSpeed: 0.22, finish: 'gloss' },
  { id: 'nullvoid', name: 'Nullvoid', level: 30, body: '#060607', accent: '#26262c', dark: '#000000', glow: '#ffffff', pattern: 'pixel', pat: ['#060607', '#111115', '#1b1b21', '#0b0b0d'], anim: 'breathe', finish: 'gloss' },
];
const PATTERNS = { none: 'Plain', stripes: 'Stripes', hex: 'Hex', carbon: 'Carbon', camo: 'Camo', circuit: 'Circuit', pixel: 'Pixel camo', waves: 'Waves', veins: 'Veins' };
const FINISH = { gloss: { spec: 0.8, rim: 0.14 }, satin: { spec: 0.35, rim: 0.1 }, matte: { spec: 0.1, rim: 0.06 } };

// ---------------------------------------------------------------- helpers
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mixHex(a, b, t) { return '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString(); }

// procedural, seamlessly tiling pattern canvas (256px)
const patCache = new Map();
function patternCanvas(type, cols) {
  const key = type + cols.join();
  if (patCache.has(key)) return patCache.get(key);
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const [base, alt] = cols, c3 = cols[2] || mixHex(base, alt, 0.5), c4 = cols[3] || mixHex(base, '#000000', 0.3);
  g.fillStyle = base; g.fillRect(0, 0, N, N);
  const R = rng(type.length * 977 + 13);
  const wrap = (fn) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) fn(ox, oy); };
  if (type === 'stripes') {
    for (let i = -N; i < 2 * N; i += 64) {
      g.fillStyle = alt; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 24, 0); g.lineTo(i + 24 - N, N); g.lineTo(i - N, N); g.fill();
      g.strokeStyle = mixHex(alt, '#ffffff', 0.25); g.lineWidth = 2; g.beginPath(); g.moveTo(i + 32, 0); g.lineTo(i + 32 - N, N); g.stroke();
    }
  } else if (type === 'hex') {
    const r = N / 12, w = Math.sqrt(3) * r, cols2 = Math.round(N / w), sx = N / (cols2 * w);
    g.save(); g.scale(sx, 1); g.strokeStyle = alt; g.lineWidth = 3;
    for (let j = -1; j <= 13; j++) for (let i = -1; i <= cols2 + 1; i++) {
      const cx = i * w + (j % 2 ? w / 2 : 0), cy = j * 1.5 * r;
      g.beginPath();
      for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const x = cx + Math.cos(a) * (r - 2), y = cy + Math.sin(a) * (r - 2); k ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); g.stroke();
      if (R() < 0.12) { g.fillStyle = mixHex(base, alt, 0.45); g.fill(); }
    }
    g.restore();
  } else if (type === 'carbon') {
    const s = 16;
    for (let j = 0; j < N / s; j++) for (let i = 0; i < N / s; i++) {
      const hor = (i + j) % 2 === 0, x = i * s, y = j * s;
      const gr = hor ? g.createLinearGradient(x, y, x, y + s) : g.createLinearGradient(x, y, x + s, y);
      gr.addColorStop(0, base); gr.addColorStop(0.5, alt); gr.addColorStop(1, base);
      g.fillStyle = gr; g.fillRect(x + 0.5, y + 0.5, s - 1, s - 1);
    }
  } else if (type === 'camo') {
    for (const col of [alt, c3, c4]) {
      g.fillStyle = col;
      for (let n = 0; n < 9; n++) {
        const bx = R() * N, by = R() * N, parts = [];
        for (let k = 0; k < 5; k++) parts.push([bx + (R() - 0.5) * 50, by + (R() - 0.5) * 34, 10 + R() * 18]);
        wrap((ox, oy) => { for (const p of parts) { g.beginPath(); g.ellipse(p[0] + ox, p[1] + oy, p[2] * 1.4, p[2], 0.4, 0, TAU); g.fill(); } });
      }
    }
  } else if (type === 'circuit') {
    g.strokeStyle = alt; g.fillStyle = alt; g.lineWidth = 2.5; g.lineCap = 'round';
    const s = 32;
    for (let n = 0; n < 26; n++) {
      let x = Math.floor(R() * 8) * s, y = Math.floor(R() * 8) * s;
      const pts = [[x, y]];
      for (let k = 0; k < 3; k++) {
        const d = Math.floor(R() * 4), L = s * (1 + Math.floor(R() * 2));
        if (d === 0) x += L; else if (d === 1) y += L; else if (d === 2) { x += L / 2; y += L / 2; } else { x += L / 2; y -= L / 2; }
        pts.push([x, y]);
      }
      wrap((ox, oy) => {
        g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] + ox, p[1] + oy) : g.moveTo(p[0] + ox, p[1] + oy))); g.stroke();
        g.beginPath(); g.arc(pts[0][0] + ox, pts[0][1] + oy, 4, 0, TAU); g.fill();
        g.beginPath(); g.arc(pts[3][0] + ox, pts[3][1] + oy, 3, 0, TAU); g.stroke();
      });
    }
    g.fillStyle = c3;
    for (let n = 0; n < 10; n++) { const x = Math.floor(R() * 8) * s + 8, y = Math.floor(R() * 8) * s + 10; g.fillRect(x, y, 16, 10); }
  } else if (type === 'pixel') {
    const s = 8, cl = [alt, c3, c4];
    for (let n = 0; n < 70; n++) {
      g.fillStyle = cl[n % 3];
      let x = Math.floor(R() * 32), y = Math.floor(R() * 32);
      for (let k = 0; k < 7; k++) {
        g.fillRect(((x % 32) + 32) % 32 * s, ((y % 32) + 32) % 32 * s, s, s);
        if (R() < 0.5) x += R() < 0.5 ? 1 : -1; else y += R() < 0.5 ? 1 : -1;
      }
    }
  } else if (type === 'waves') {
    g.lineWidth = 9; g.strokeStyle = alt;
    for (let y0 = 0; y0 < N; y0 += 32) {
      g.beginPath();
      for (let x = 0; x <= N; x += 4) { const y = y0 + Math.sin(x / N * TAU * 2) * 10 + Math.sin(x / N * TAU * 3 + y0) * 3; x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    g.lineWidth = 1.5; g.strokeStyle = mixHex(alt, '#ffffff', 0.3);
    for (let y0 = 16; y0 < N; y0 += 64) { g.beginPath(); for (let x = 0; x <= N; x += 4) { const y = y0 + Math.sin(x / N * TAU * 2) * 10; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  } else if (type === 'veins') {
    g.strokeStyle = alt; g.lineCap = 'round';
    for (let n = 0; n < 14; n++) {
      let x = R() * N, y = R() * N, a = R() * TAU; const pts = [[x, y]];
      for (let k = 0; k < 9; k++) { a += (R() - 0.5) * 1.2; x += Math.cos(a) * 16; y += Math.sin(a) * 16; pts.push([x, y]); }
      const lw = 0.8 + R() * 2.2;
      wrap((ox, oy) => { g.lineWidth = lw; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] + ox, p[1] + oy) : g.moveTo(p[0] + ox, p[1] + oy))); g.stroke(); });
    }
  }
  patCache.set(key, c);
  return c;
}

// studio matcap. R = diffuse shade, G = specular, B = rim (decoded in the patched shader)
function makeMatcap() {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'lighter';
  let gr = g.createRadialGradient(N * 0.4, N * 0.32, 2, N * 0.5, N * 0.5, N * 0.5);
  gr.addColorStop(0, 'rgb(240,0,0)'); gr.addColorStop(0.45, 'rgb(120,0,0)'); gr.addColorStop(0.85, 'rgb(40,0,0)'); gr.addColorStop(1, 'rgb(22,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  gr = g.createRadialGradient(N * 0.34, N * 0.26, 0, N * 0.34, N * 0.26, N * 0.2);
  gr.addColorStop(0, 'rgb(0,255,0)'); gr.addColorStop(0.35, 'rgb(0,120,0)'); gr.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  gr = g.createLinearGradient(0, N * 0.72, 0, N * 0.84);   // soft floor bounce band
  gr.addColorStop(0, 'rgb(0,0,0)'); gr.addColorStop(0.5, 'rgb(0,40,0)'); gr.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = gr; g.fillRect(0, N * 0.72, N, N * 0.12);
  gr = g.createRadialGradient(N * 0.56, N * 0.58, N * 0.4, N / 2, N / 2, N * 0.5);
  gr.addColorStop(0, 'rgb(0,0,0)'); gr.addColorStop(0.7, 'rgb(0,0,20)'); gr.addColorStop(1, 'rgb(0,0,150)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// gun vertices are squashed toward the near plane so walls never cut through the gun
const DEPTH_SQUASH = '\ngl_Position.z = mix(-gl_Position.w, gl_Position.z, 0.06);\n';
function squashBasic(m) {
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + DEPTH_SQUASH); };
  m.customProgramCacheKey = () => 'aimyardGunBasic';
  return m;
}
function gunSurface(matcap) {
  const u = { uSpec: { value: 0.3 }, uRim: { value: 0.3 }, uRimColor: { value: new THREE.Color(0x46e6f0) } };
  const m = new THREE.MeshMatcapMaterial({ matcap, color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('uniform sampler2D matcap;', 'uniform sampler2D matcap;\nuniform float uSpec;\nuniform float uRim;\nuniform vec3 uRimColor;')
      .replace('vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;',
        'vec3 outgoingLight = diffuseColor.rgb * (0.05 + matcapColor.r) + vec3(matcapColor.g * uSpec) + uRimColor * (matcapColor.b * uRim);');
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + DEPTH_SQUASH);
  };
  m.customProgramCacheKey = () => 'aimyardGunSurf';
  m.userData.u = u;
  return m;
}

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _s1 = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
function mat4(x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s1);
}

// geometry builder: collects transformed primitives per material slot, merges them
class Builder {
  constructor() { this.parts = {}; }
  push(slot, geo, m) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    (this.parts[slot] || (this.parts[slot] = [])).push(g);
    return g;
  }
  box(slot, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    return this.push(slot, new THREE.BoxGeometry(w, h, d), mat4(x, y, z, rx, ry, rz));
  }
  // cylinder along the gun's z axis; r0 = rear radius, r1 = front radius
  cylZ(slot, r0, r1, len, seg, x, y, z, open = false) {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, open);
    g.rotateX(-Math.PI / 2);
    return this.push(slot, g, mat4(x, y, z));
  }
  torusZ(slot, r, tube, x, y, z) {
    return this.push(slot, new THREE.TorusGeometry(r, tube, 5, 14), mat4(x, y, z));
  }
  // side-profile extrusion. pts: [forward, up] pairs; extruded across x with a bevel
  profile(slot, pts, width, x = 0, bevel = 0.006) {
    const sh = new THREE.Shape();
    pts.forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1])));
    const depth = Math.max(0.001, width - 2 * bevel);
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 3 });
    g.translate(0, 0, -depth / 2);
    g.rotateY(Math.PI / 2);
    return this.push(slot, g, mat4(x, 0, 0));
  }
  mesh(slot, material, uvScale = 5) {
    const list = this.parts[slot]; if (!list) return null;
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let o = 0;
    for (const g of list) {
      if (!g.attributes.normal) g.computeVertexNormals();
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      o += g.attributes.position.count; g.dispose();
    }
    // box-projected UVs so patterns have the same density on every part
    for (let i = 0; i < n; i++) {
      const ax = Math.abs(nor[i * 3]), ay = Math.abs(nor[i * 3 + 1]), az = Math.abs(nor[i * 3 + 2]);
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      let u, v;
      if (ax >= ay && ax >= az) { u = z; v = y; } else if (ay >= az) { u = x; v = z; } else { u = x; v = y; }
      uv[i * 2] = u * uvScale; uv[i * 2 + 1] = v * uvScale;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, material);
    m.name = slot;
    return m;
  }
}

function makeMaterials(matcap) {
  return {
    body: gunSurface(matcap), accent: gunSurface(matcap), dark: gunSurface(matcap),
    glow: squashBasic(new THREE.MeshBasicMaterial({ color: 0x46e6f0, toneMapped: false })),
    glowDim: squashBasic(new THREE.MeshBasicMaterial({ color: 0x123a3d, toneMapped: false })),
    lens: squashBasic(new THREE.MeshBasicMaterial({ color: 0x46e6f0, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false })),
    flash: squashBasic(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
  };
}
function finishGun(g, b, mats) {
  for (const slot of ['body', 'accent', 'dark', 'glow', 'lens']) {
    const m = b.mesh(slot, mats[slot]); if (m) g.add(m);
  }
}

// ---- LUMEN-7: compact beam projector with a forked emitter
function buildBeamGun(mats) {
  const g = new THREE.Group(); g.name = 'gun.beam';
  const b = new Builder();
  // layered chassis
  b.profile('body', [[-0.15, 0.0], [-0.13, -0.05], [0.22, -0.05], [0.265, -0.028], [0.265, 0.036], [0.19, 0.06], [-0.07, 0.06], [-0.13, 0.046]], 0.086);
  b.profile('body', [[-0.05, 0.05], [0.24, 0.05], [0.335, 0.036], [0.345, 0.05], [0.305, 0.086], [-0.02, 0.09]], 0.062);
  b.box('dark', 0.05, 0.018, 0.2, 0, -0.062, -0.14);                       // under rail
  for (const s of [-1, 1]) {
    b.box('dark', 0.006, 0.054, 0.19, s * 0.045, 0.006, -0.11);             // side armour
    b.box('glow', 0.003, 0.007, 0.16, s * 0.0495, 0.016, -0.11);            // energy strips
    b.box('glow', 0.003, 0.005, 0.08, s * 0.0495, -0.008, -0.07);
    b.box('accent', 0.004, 0.03, 0.02, s * 0.0495, 0.0, -0.215);
  }
  for (let i = 0; i < 4; i++) b.box('dark', 0.044, 0.006, 0.012, 0, 0.09, -0.07 - i * 0.03);   // top vents
  // emitter
  b.cylZ('dark', 0.032, 0.026, 0.1, 12, 0, 0.012, -0.3);
  b.cylZ('accent', 0.037, 0.037, 0.018, 12, 0, 0.012, -0.345);
  b.cylZ('glow', 0.012, 0.009, 0.13, 8, 0, 0.012, -0.385);
  b.torusZ('glow', 0.024, 0.0042, 0, 0.012, -0.37);
  b.torusZ('glow', 0.02, 0.0035, 0, 0.012, -0.415);
  // rear energy cell in a cage
  b.cylZ('glow', 0.019, 0.019, 0.07, 10, 0, 0.012, 0.165);
  b.cylZ('dark', 0.03, 0.03, 0.014, 12, 0, 0.012, 0.125);
  b.cylZ('accent', 0.03, 0.026, 0.016, 12, 0, 0.012, 0.207);
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; b.box('dark', 0.007, 0.007, 0.075, Math.cos(a) * 0.026, 0.012 + Math.sin(a) * 0.026, 0.165); }
  // holo sight
  b.box('dark', 0.036, 0.012, 0.064, 0, 0.097, -0.04);
  for (const s of [-1, 1]) b.box('accent', 0.006, 0.042, 0.008, s * 0.021, 0.123, -0.06);
  b.box('accent', 0.048, 0.006, 0.008, 0, 0.147, -0.06);
  b.push('lens', new THREE.PlaneGeometry(0.036, 0.036), mat4(0, 0.124, -0.06));
  b.box('glow', 0.0045, 0.0045, 0.002, 0, 0.124, -0.061);
  // grip, guard, trigger
  b.profile('dark', [[0.02, -0.045], [-0.07, -0.045], [-0.115, -0.2], [-0.095, -0.215], [-0.04, -0.205], [-0.035, -0.17], [-0.015, -0.12]], 0.056);
  b.profile('body', [[-0.02, -0.07], [-0.06, -0.07], [-0.095, -0.19], [-0.06, -0.19]], 0.06, 0, 0.003);
  b.box('dark', 0.014, 0.01, 0.1, 0, -0.105, -0.06);
  b.box('dark', 0.014, 0.06, 0.012, 0, -0.077, -0.11);
  b.box('accent', 0.01, 0.034, 0.01, 0, -0.072, -0.045, -0.35);
  finishGun(g, b, mats);
  // rotating three-prong fork around the emitter axis
  const pb = new Builder();
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + k * TAU / 3, rx = Math.cos(a), ry = Math.sin(a);
    const d = new THREE.Vector3(-rx * 0.13, -ry * 0.13, -1).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), d);
    pb.push('accent', new THREE.BoxGeometry(0.012, 0.012, 0.13), new THREE.Matrix4().compose(new THREE.Vector3(rx * 0.036, ry * 0.036, -0.065), q, _s1));
    pb.push('glow', new THREE.BoxGeometry(0.005, 0.005, 0.02), new THREE.Matrix4().compose(new THREE.Vector3(rx * 0.028, ry * 0.028, -0.124), q, _s1));
  }
  const fork = new THREE.Group(); fork.name = 'spin'; fork.position.set(0, 0.012, -0.34);
  fork.add(pb.mesh('accent', mats.accent), pb.mesh('glow', mats.glow));
  g.add(fork);
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 1), mats.flash);
  flash.name = 'flash'; flash.position.set(0, 0.012, -0.455);
  g.add(flash);
  return { group: g, muzzle: new THREE.Vector3(0, 0.012, -0.455) };
}

// ---- LONGWIRE: rail rifle with twin rails and charge coils
function buildRailGun(mats) {
  const g = new THREE.Group(); g.name = 'gun.rail';
  const b = new Builder();
  b.profile('body', [[-0.12, 0.042], [-0.12, -0.055], [0.22, -0.055], [0.245, -0.034], [0.245, 0.044], [0.205, 0.066], [-0.06, 0.066]], 0.09);
  b.profile('dark', [[-0.11, 0.04], [-0.11, -0.045], [-0.33, -0.095], [-0.39, -0.09], [-0.39, 0.028], [-0.33, 0.046]], 0.066);
  b.profile('accent', [[-0.37, 0.034], [-0.37, -0.094], [-0.405, -0.094], [-0.405, 0.034]], 0.074, 0, 0.004);
  b.profile('body', [[-0.17, -0.005], [-0.17, -0.05], [-0.31, -0.08], [-0.31, -0.01]], 0.07, 0, 0.003);
  // twin rails
  for (const s of [-1, 1]) {
    const rg = b.profile('accent', [[0.2, 0.0], [0.66, 0.0], [0.68, 0.008], [0.68, 0.016], [0.2, 0.016]], 0.05, 0, 0.003);
    rg.translate(0, s > 0 ? 0.03 : -0.046, 0);
    b.box('glow', 0.032, 0.003, 0.42, 0, s * 0.029, -0.44);
  }
  b.cylZ('dark', 0.011, 0.011, 0.47, 8, 0, 0, -0.45);
  // side shrouds with vents
  for (const s of [-1, 1]) {
    b.box('body', 0.008, 0.056, 0.16, s * 0.033, 0, -0.29);
    for (let k = 0; k < 3; k++) b.box('glow', 0.003, 0.006, 0.026, s * 0.0375, 0.012 - k * 0.012, -0.29);
    b.box('dark', 0.016, 0.1, 0.05, s * 0.03, -0.004, -0.655);             // muzzle cheeks
    b.box('glow', 0.003, 0.004, 0.18, s * 0.0465, 0.0, -0.06);              // receiver strips
    b.box('accent', 0.004, 0.024, 0.03, s * 0.0465, 0.022, 0.1);
  }
  b.cylZ('glow', 0.015, 0.015, 0.01, 10, 0, 0, -0.685);
  // scope
  b.cylZ('dark', 0.02, 0.02, 0.2, 10, 0, 0.112, -0.06);
  b.cylZ('dark', 0.02, 0.027, 0.04, 10, 0, 0.112, -0.18);
  b.cylZ('dark', 0.024, 0.02, 0.03, 10, 0, 0.112, 0.05);
  b.cylZ('accent', 0.025, 0.025, 0.014, 10, 0, 0.112, -0.12);
  b.cylZ('accent', 0.025, 0.025, 0.014, 10, 0, 0.112, 0.0);
  b.box('dark', 0.016, 0.034, 0.02, 0, 0.082, -0.12);
  b.box('dark', 0.016, 0.034, 0.02, 0, 0.082, 0.0);
  b.push('lens', new THREE.CircleGeometry(0.02, 12), mat4(0, 0.112, 0.066));
  b.push('glow', new THREE.CircleGeometry(0.024, 12), mat4(0, 0.112, -0.201, 0, Math.PI, 0));
  // energy cell + grip
  b.box('dark', 0.05, 0.1, 0.06, 0, -0.1, -0.14, 0.22);
  for (const s of [-1, 1]) b.box('glow', 0.003, 0.064, 0.012, s * 0.0265, -0.1, -0.14, 0.22);
  b.profile('dark', [[0.03, -0.05], [-0.06, -0.05], [-0.105, -0.205], [-0.085, -0.22], [-0.03, -0.21], [-0.025, -0.17], [-0.005, -0.12]], 0.056);
  b.box('dark', 0.014, 0.01, 0.09, 0, -0.105, -0.05);
  b.box('accent', 0.01, 0.034, 0.01, 0, -0.075, -0.04, -0.35);
  for (let i = 0; i < 3; i++) b.box('dark', 0.05, 0.006, 0.012, 0, 0.068, -0.17 + i * 0.026);
  finishGun(g, b, mats);
  // charge coils (lit progressively while recharging)
  const ringGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.012, 12, 1, false); ringGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const r = new THREE.Mesh(ringGeo, mats.glow); r.name = 'coil' + i;
    r.position.set(0, 0, -0.27 - i * 0.07); g.add(r);
  }
  // charge strip along the top
  const cg = new THREE.BoxGeometry(0.012, 0.004, 0.15); cg.translate(0, 0, -0.075);
  const charge = new THREE.Mesh(cg, mats.glow); charge.name = 'charge'; charge.position.set(0, 0.067, 0.17);
  g.add(charge);
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 1), mats.flash);
  flash.name = 'flash'; flash.position.set(0, 0, -0.7);
  g.add(flash);
  return { group: g, muzzle: new THREE.Vector3(0, 0, -0.7) };
}

function triCount(obj) {
  let n = 0; obj.traverse((o) => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return n;
}

const LOCK_SVG = '<svg viewBox="0 0 16 16" width="10" height="10"><path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7h1zm2 0h4V5a2 2 0 0 0-4 0v2z"/></svg>';

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

// ================================================================ init
export function init(ctx) {
  const { S, camera } = ctx;
  const VM = ctx.viewmodel, vm = VM.group;
  const clamp = THREE.MathUtils.clamp;
  ctx.addDefaults({
    showGun: true,
    gunSkin: 'graphite', gunKeepFx: false,
    gunCustomBody: '#2e3540', gunCustomAccent: '#ff9f1c', gunCustomGlow: '#2ef2ff', gunCustomPattern: 'stripes',
    gunX: 0, gunY: 0, gunZ: 0, gunScale: 1, gunFovFix: false,
    gunBob: 1, gunSway: 1, gunRecoil: 1, gunBreath: 1, gunLeft: false,
    gunSpin: true, gunPreview: 'beam',
  });

  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'viewmodel.css'; document.head.appendChild(link);

  for (const s of SKINS) ctx.unlockables.push({ id: 'skin.' + s.id, kind: 'skin', name: s.name + ' gun skin', level: s.level });
  const isLocked = (s) => {
    if (!s || s.id === 'custom') return false;
    const p = ctx.progress;
    return !!(p && typeof p.isUnlocked === 'function' && !p.isUnlocked('skin.' + s.id));
  };

  // ---------------------------------------------------------- guns
  const matcap = makeMatcap();
  const guns = {};
  for (const [kind, build] of [['beam', buildBeamGun], ['rail', buildRailGun]]) {
    const mats = makeMaterials(matcap);
    const { group, muzzle } = build(mats);
    guns[kind] = { group, muzzle, mats, flash: group.getObjectByName('flash'), spin: group.getObjectByName('spin'),
      coils: [0, 1, 2, 3, 4, 5].map((i) => group.getObjectByName('coil' + i)).filter(Boolean), charge: group.getObjectByName('charge') };
    group.rotation.y = 0.022;   // slight toe-in toward the crosshair
    VM.setGun(kind, group);
  }
  const tris = { beam: Math.round(triCount(guns.beam.group)), rail: Math.round(triCount(guns.rail.group)) };

  // ---------------------------------------------------------- skin application
  const FX0 = { beam: ctx.fx.beamMat.color.getHex(), glow: ctx.fx.beamGlow.material.color.getHex(), rail: ctx.fx.FX.railColor };
  const texCache = new Map();
  function patternTexture(type, cols) {
    const key = type + cols.join();
    if (texCache.has(key)) return texCache.get(key);
    const t = new THREE.CanvasTexture(patternCanvas(type, cols));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 2;
    if (texCache.size > 24) { const k0 = texCache.keys().next().value; texCache.get(k0).dispose(); texCache.delete(k0); }
    texCache.set(key, t);
    return t;
  }
  function customSkin() {
    const body = S.gunCustomBody, acc = S.gunCustomAccent;
    return { id: 'custom', name: 'Custom', level: 0, body, accent: acc, dark: mixHex(body, '#000000', 0.55), glow: S.gunCustomGlow,
      pattern: S.gunCustomPattern === 'none' ? null : S.gunCustomPattern,
      pat: [body, mixHex(body, acc, 0.4), mixHex(body, '#ffffff', 0.15), mixHex(body, '#000000', 0.3)], finish: 'satin' };
  }
  const skinById = (id) => (id === 'custom' ? customSkin() : SKINS.find((s) => s.id === id));
  function effectiveSkin() {
    const s = skinById(S.gunSkin);
    return !s || isLocked(s) ? SKINS[0] : s;
  }
  let cur = null;   // { skin, base, glow } (glow = animated colors per gun)
  let preview = null;
  function applySkin() {
    const s = effectiveSkin();
    const fin = FINISH[s.finish] || FINISH.satin;
    const tex = s.pattern ? patternTexture(s.pattern, s.pat) : null;
    for (const kind in guns) {
      const m = guns[kind].mats;
      if (m.body.map !== tex) { m.body.map = tex; m.body.needsUpdate = true; }
      m.body.color.set(tex ? 0xffffff : s.body);
      m.accent.color.set(s.accent); m.dark.color.set(s.dark);
      m.body.userData.u.uSpec.value = fin.spec; m.body.userData.u.uRim.value = fin.rim;
      m.accent.userData.u.uSpec.value = fin.spec * 1.1 + 0.1; m.accent.userData.u.uRim.value = fin.rim * 0.8;
      m.dark.userData.u.uSpec.value = fin.spec * 0.7; m.dark.userData.u.uRim.value = fin.rim * 0.7;
    }
    cur = { skin: s, base: { beam: new THREE.Color(s.glow), rail: new THREE.Color(s.glow2 || s.glow) }, glow: { beam: new THREE.Color(), rail: new THREE.Color() } };
    updateGlow(performance.now());
    if (preview) preview.skinChanged();
  }
  const _white = new THREE.Color(0xffffff), _hsl = {};
  function updateGlow(now) {
    if (!cur) return;
    const s = cur.skin, t = now / 1000;
    let f = 1;
    if (s.anim === 'pulse') f = 0.72 + 0.28 * Math.sin(t * 3.2);
    else if (s.anim === 'breathe') f = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 1.4));
    else if (s.anim === 'flicker') f = 0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 7.3) + (Math.sin(t * 2.1) > 0.97 ? -0.4 : 0);
    for (const kind in guns) {
      const c = cur.glow[kind].copy(cur.base[kind]);
      if (s.anim === 'hue') { c.getHSL(_hsl); c.setHSL((_hsl.h + t * (s.hueSpeed || 0.08)) % 1, Math.max(0.75, _hsl.s), _hsl.l); }
      const m = guns[kind].mats;
      m.glow.color.copy(c).multiplyScalar(f);
      m.glowDim.color.copy(c).multiplyScalar(0.16);
      m.lens.color.copy(c);
      for (const k of ['body', 'accent', 'dark']) m[k].userData.u.uRimColor.value.copy(c).lerp(_white, 0.25);
    }
    if (!S.gunKeepFx) {
      const gb = cur.glow.beam;
      ctx.fx.beamMat.color.copy(gb).lerp(_white, 0.45);
      ctx.fx.beamGlow.material.color.copy(gb);
      ctx.fx.FX.railColor = cur.glow.rail.getHex();
    }
  }
  function restoreFx() {
    ctx.fx.beamMat.color.setHex(FX0.beam); ctx.fx.beamGlow.material.color.setHex(FX0.glow); ctx.fx.FX.railColor = FX0.rail;
  }

  // ---------------------------------------------------------- viewmodel motion
  const st = {
    lastYaw: null, lastPitch: 0, swayX: 0, swayY: 0, bobPhase: 0, bobAmp: 0, land: 0, wasGround: true, lastVy: 0,
    recoilT: 9, beamT: 9, raise: 0, lastW: null, flash: 0, lastRunShots: 0, dashK: 0, jumpK: 0,
  };
  // dash: the gun is yanked back and down by the burst; jump: a small lift
  const onDash = (e) => { if (e && e.who === 'player') st.dashK = 1; }, onJump = () => { st.jumpK = 1; };
  const onShot = (e) => { if (e && e.weapon === 'rail') { st.recoilT = 0; st.flash = 1; } else st.beamT = 0; };
  ctx.on('dash', onDash); ctx.on('playerJump', onJump); ctx.on('shot', onShot);
  ctx.on('r:dash', onDash); ctx.on('r:playerJump', onJump); ctx.on('r:shot', onShot); // r: = shown again by a replay
  const BASE = new THREE.Vector3(0.2, -0.22, -0.38);
  const refTan = Math.tan(THREE.MathUtils.degToRad(92) / 2) / (4 / 3);   // default FOV, vertical half-angle tangent
  const _m = new THREE.Vector3();
  const MAXSPEED = (ctx.constants && ctx.constants.MAXSPEED) || 10, RAIL_CD = (ctx.constants && ctx.constants.RAIL_CD) || 1.5;

  function update(dt, now) {
    dt = Math.min(Math.max(dt || 0, 0), 0.05);
    const P = ctx.player, w = P.weapon;
    const show = S.showGun !== false;
    for (const k in VM.guns) VM.guns[k].visible = show && w === k;
    if (st.lastW !== w) { if (st.lastW !== null) st.raise = 1; st.lastW = w; }
    st.raise = Math.max(0, st.raise - dt * 4);

    // scenario taps don't emit 'shot': watch the run's shot counter instead
    const run = ctx.getRun && ctx.getRun();
    if (run && typeof run.shots === 'number') {
      if (run.shots > st.lastRunShots && (!run.sc || run.sc.kind !== 'track')) { st.recoilT = 0; st.flash = 1; }
      st.lastRunShots = run.shots;
    } else st.lastRunShots = 0;
    st.recoilT += dt; st.beamT += dt;

    // sway: the gun lags behind camera rotation
    const yaw = camera.rotation.y, pitch = camera.rotation.x;
    let tx = 0, ty = 0;
    if (st.lastYaw !== null && dt > 0) {
      let dy = yaw - st.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const dp = pitch - st.lastPitch;
      if (Math.abs(dy) < 0.6 && Math.abs(dp) < 0.6) { tx = clamp(dy / dt * 0.006, -0.035, 0.035); ty = clamp(-dp / dt * 0.005, -0.03, 0.03); }
    }
    st.lastYaw = yaw; st.lastPitch = pitch;
    const sk = 1 - Math.exp(-dt * 10);
    st.swayX += (tx * S.gunSway - st.swayX) * sk; st.swayY += (ty * S.gunSway - st.swayY) * sk;

    // bob + landing dip
    const speed = Math.min(1, Math.hypot(P.vel.x, P.vel.z) / MAXSPEED);
    const moving = P.onGround && ctx.isLive() ? speed : 0;
    st.bobAmp += (moving - st.bobAmp) * (1 - Math.exp(-dt * 8));
    st.bobPhase += dt * (6 + 6 * speed);
    if (P.onGround && !st.wasGround) st.land = Math.min(1, Math.max(0.25, -st.lastVy / 14));
    st.wasGround = P.onGround; st.lastVy = P.vel.y;
    st.land = Math.max(0, st.land - dt * 4);
    st.dashK = Math.max(0, st.dashK - dt * 3.2); st.jumpK = Math.max(0, st.jumpK - dt * 4);
    const dk = st.dashK * st.dashK * (3 - 2 * st.dashK), jk = Math.sin(Math.PI * st.jumpK) * (st.jumpK > 0 ? 1 : 0);
    const air = P.onGround ? 0 : clamp(P.vel.y / 30, -0.3, 0.3);
    const bobA = S.gunBob * st.bobAmp;
    const bobX = Math.sin(st.bobPhase) * 0.007 * bobA;
    const bobY = -Math.abs(Math.cos(st.bobPhase)) * 0.009 * bobA;

    // idle breathing (fades out while moving)
    const br = S.gunBreath * (1 - st.bobAmp * 0.8), tb = now / 1000;
    const brY = Math.sin(tb * 1.6) * 0.0028 * br, brX = Math.sin(tb * 0.8) * 0.0014 * br, brR = Math.sin(tb * 1.6 + 1) * 0.008 * br;

    // recoil: fast kick then exponential return
    const rt = st.recoilT, kick = rt < 0.035 ? rt / 0.035 : Math.exp(-(rt - 0.035) * 9);
    const rec = kick * S.gunRecoil;
    const firingBeam = st.beamT < 0.25 && w === 'beam';
    const jit = firingBeam ? 0.0012 * S.gunRecoil : 0;

    const raise = st.raise * st.raise;
    const ox = S.gunX + bobX + brX + st.swayX + (Math.random() - 0.5) * jit;
    const oy = S.gunY + bobY + brY + st.swayY - st.land * 0.018 * S.gunBob - air * 0.02 * S.gunBob + rec * 0.012 - raise * 0.12 + (Math.random() - 0.5) * jit
      - dk * 0.03 * S.gunBob - jk * 0.012 * S.gunBob;
    const oz = S.gunZ + rec * 0.055 + (firingBeam ? 0.004 * S.gunRecoil : 0) + dk * 0.07 * S.gunBob;

    const mir = S.gunLeft ? -1 : 1;
    const k = S.gunFovFix ? Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / refTan : 1;
    const sc = 0.5 * clamp(S.gunScale, 0.4, 2);
    vm.position.set((BASE.x + ox) * mir * k, (BASE.y + oy) * k, BASE.z + oz);
    vm.rotation.set(rec * 0.16 + brR - raise * 0.5 + st.swayY * 2.2 - st.land * 0.05 - dk * 0.22 * S.gunBob + jk * 0.05 * S.gunBob,
      (st.swayX * 3) * mir, (st.swayX * 2.5 + bobX * 2 + dk * 0.12 * S.gunBob) * mir);
    vm.scale.set(sc * k * mir, sc * k, sc);

    // per-gun animation
    const gb = guns.beam, gr = guns.rail;
    if (gb.spin) gb.spin.rotation.z += dt * (firingBeam ? 9 : 0.6);
    gb.mats.flash.opacity = firingBeam ? 0.35 + Math.random() * 0.35 : 0;
    gb.flash.scale.setScalar(firingBeam ? 0.8 + Math.random() * 0.6 : 1);
    const charge = w === 'rail' ? 1 - clamp(P.railCd / RAIL_CD, 0, 1) : 1;
    gr.coils.forEach((c, i) => { c.material = charge >= (i + 1) / 6 - 1e-3 ? gr.mats.glow : gr.mats.glowDim; });
    if (gr.charge) gr.charge.scale.z = Math.max(0.02, charge);
    st.flash = Math.max(0, st.flash - dt * 7);
    gr.mats.flash.opacity = st.flash * 0.9;
    gr.flash.scale.setScalar(1 + (1 - st.flash) * 1.5);
    updateGlow(now);

    // keep the core's muzzle point on the barrel tip (camera space; vm is a child of the camera)
    const gun = guns[w] || gb;
    gun.group.updateMatrix(); vm.updateMatrix();
    _m.copy(gun.muzzle).applyMatrix4(gun.group.matrix).applyMatrix4(vm.matrix);
    VM.muzzleLocal.set(_m.x, _m.y, _m.z);
  }
  VM.update = update;

  // ---------------------------------------------------------- GUN tab
  const tab = ctx.ui.tab('tGun');
  if (tab) {
    try { preview = buildTab(); } catch (e) { console.error('gun tab failed', e); }
  }

  function buildTab() {
    tab.innerHTML = '';
    const wrap = el('div', 'gunwrap', tab);
    const left = el('div', 'gunleft', wrap);
    const stage = el('div', 'gunstage', left);
    const cv = el('canvas', '', stage); cv.id = 'gunPrev';
    const nameEl = el('div', 'gunname', stage);
    el('div', 'gunhint', stage).textContent = 'drag to rotate';
    const btns = el('div', 'row gunbtns', left);
    const bBeam = el('button', '', btns); bBeam.textContent = 'BEAM';
    const bRail = el('button', '', btns); bRail.textContent = 'RAIL';
    const bSpin = el('button', '', btns); bSpin.textContent = 'SPIN';
    const info = el('div', 'guninfo', left);

    const right = el('div', 'gunright', wrap);
    el('p', 'label full gunlbl', right).textContent = 'Skins';
    const grid = el('div', 'skingrid', right);
    const custom = el('div', 'settings one guncustom', right);
    el('p', 'label full gunlbl', right).textContent = 'Viewmodel';
    const presets = el('div', 'row gunpresets', right);
    const opts = el('div', 'settings one gunopts', right);

    // --- skin grid
    const cards = new Map();
    function thumb(s) {
      const c = document.createElement('canvas'); c.width = 132; c.height = 64;
      const g = c.getContext('2d');
      const bg = g.createLinearGradient(0, 0, 0, 64); bg.addColorStop(0, '#1a2530'); bg.addColorStop(1, '#090d12');
      g.fillStyle = bg; g.fillRect(0, 0, 132, 64);
      let fill = s.body;
      if (s.pattern) { fill = g.createPattern(patternCanvas(s.pattern, s.pat), 'repeat'); if (fill.setTransform) fill.setTransform(new DOMMatrix().scale(0.35)); }
      g.save(); g.translate(8, 6);
      g.fillStyle = s.dark; g.beginPath(); g.moveTo(34, 30); g.lineTo(48, 30); g.lineTo(42, 52); g.lineTo(28, 52); g.fill();
      g.fillStyle = fill; g.beginPath(); g.moveTo(6, 14); g.lineTo(80, 14); g.lineTo(88, 22); g.lineTo(80, 33); g.lineTo(10, 33); g.lineTo(4, 24); g.fill();
      g.fillStyle = s.accent; g.beginPath(); g.moveTo(20, 8); g.lineTo(84, 8); g.lineTo(94, 14); g.lineTo(20, 14); g.fill();
      g.fillStyle = s.dark; g.fillRect(86, 19, 18, 7);
      g.shadowColor = s.glow; g.shadowBlur = 8; g.fillStyle = s.glow;
      g.fillRect(24, 21, 44, 3); g.beginPath(); g.arc(108, 22.5, 4, 0, TAU); g.fill();
      if (s.glow2) { g.fillStyle = s.glow2; g.shadowColor = s.glow2; g.fillRect(24, 27, 26, 2); }
      g.restore();
      return c.toDataURL();
    }
    function renderGrid() {
      grid.innerHTML = ''; cards.clear();
      for (const s of [...SKINS, customSkin()]) {
        const b = el('button', 'skin', grid);
        const img = el('img', '', b); img.src = thumb(s); img.alt = '';
        el('span', '', b).textContent = s.name;
        if (s.anim) { const a = el('i', 'skinanim', b); a.textContent = 'FX'; a.title = 'animated glow'; }
        if (s.id !== 'custom') { const lock = el('em', 'lock', b); lock.innerHTML = LOCK_SVG + ' LV ' + s.level; }
        b.addEventListener('click', () => {
          const sk = s.id === 'custom' ? customSkin() : s;
          if (isLocked(sk)) { ctx.ui.toast('Reach level ' + s.level + ' to unlock <b>' + s.name + '</b>'); if (ctx.blip) ctx.blip(220, 0.08, 'square', 0.04); return; }
          S.gunSkin = s.id; ctx.saveSettings(); ctx.emit('setting', 'gunSkin', s.id);
          applySkin(); refreshGrid();
        });
        cards.set(s.id, { b, img, s });
      }
      refreshGrid();
    }
    function refreshGrid() {
      for (const [id, c] of cards) {
        const locked = isLocked(c.s);
        c.b.classList.toggle('locked', locked);
        c.b.classList.toggle('sel', id === S.gunSkin && !locked);
      }
      custom.classList.toggle('hidden', S.gunSkin !== 'custom');
      const s = cur ? cur.skin : effectiveSkin();
      nameEl.innerHTML = '<b>' + GUN_NAMES[S.gunPreview] + '</b><span>' + s.name + '</span>';
      info.textContent = tris[S.gunPreview] + ' tris · ' + (s.pattern ? PATTERNS[s.pattern] : 'plain') + ' · ' + (s.finish || 'satin') + (s.anim ? ' · animated' : '');
    }

    // --- custom skin controls
    let customRaf = 0;
    const customChanged = () => {
      cancelAnimationFrame(customRaf);
      customRaf = requestAnimationFrame(() => {
        applySkin();
        const c = cards.get('custom'); if (c) { c.s = customSkin(); c.img.src = thumb(c.s); }
      });
    };
    for (const [key, label] of [['gunCustomBody', 'Body color'], ['gunCustomAccent', 'Accent color'], ['gunCustomGlow', 'Glow color']]) {
      const l = el('label', '', custom); l.append(label);
      const i = el('input', '', l); i.type = 'color';
      ctx.ui.bindSetting(i, key, 'str', customChanged);
    }
    {
      const l = el('label', '', custom); l.append('Pattern');
      const sel = el('select', '', l);
      for (const k in PATTERNS) { const o = el('option', '', sel); o.value = k; o.textContent = PATTERNS[k]; }
      ctx.ui.bindSetting(sel, 'gunCustomPattern', 'str', customChanged);
    }

    // --- viewmodel options
    const inputs = {};
    const check = (key, label, onChange) => {
      const l = el('label', '', opts); l.append(label);
      const i = el('input', '', l); i.type = 'checkbox'; inputs[key] = i;
      ctx.ui.bindSetting(i, key, 'bool', onChange);
    };
    const range = (key, label, min, max, step) => {
      const l = el('label', 'rng', opts); l.append(label);
      const i = el('input', '', l); i.type = 'range'; i.min = min; i.max = max; i.step = step; el('output', '', l);
      inputs[key] = i;
      ctx.ui.bindSetting(i, key, 'num');
    };
    check('showGun', 'Show gun');
    check('gunKeepFx', 'Keep effect colors', (v) => { if (v) restoreFx(); else updateGlow(performance.now()); });
    check('gunLeft', 'Left-handed');
    check('gunFovFix', 'Same placement at any FOV');
    range('gunX', 'Position X', -0.3, 0.12, 0.005);
    range('gunY', 'Position Y', -0.12, 0.12, 0.005);
    range('gunZ', 'Position Z', -0.15, 0.15, 0.005);
    range('gunScale', 'Scale', 0.6, 1.5, 0.05);
    range('gunBob', 'Bob', 0, 2, 0.05);
    range('gunSway', 'Sway', 0, 2, 0.05);
    range('gunRecoil', 'Recoil kick', 0, 2, 0.05);
    range('gunBreath', 'Idle breathing', 0, 2, 0.05);
    const PRESETS = {
      Classic: { gunX: 0, gunY: 0, gunZ: 0, gunScale: 1 },
      Center: { gunX: -0.2, gunY: 0.035, gunZ: 0.02, gunScale: 1 },
      Low: { gunX: 0.02, gunY: -0.07, gunZ: 0.02, gunScale: 1 },
      Compact: { gunX: 0.03, gunY: -0.02, gunZ: 0.03, gunScale: 0.8 },
    };
    for (const name in PRESETS) {
      const b = el('button', '', presets); b.textContent = name.toUpperCase();
      b.addEventListener('click', () => {
        for (const [k, v] of Object.entries(PRESETS[name])) {
          S[k] = v;
          const i = inputs[k]; if (i) { i.value = v; const out = i.parentElement.querySelector('output'); if (out) out.textContent = v; }
          ctx.emit('setting', k, v);
        }
        ctx.saveSettings();
      });
    }

    // --- 3D preview: rendered by the MAIN renderer into the bottom-left corner of
    //     its canvas just before the main render (which then paints over it), and
    //     copied into our 2D canvas. No second WebGL context, no GPU readback.
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1.3, 0.05, 20);
    cam.position.set(0, 0.46, 1.32); cam.lookAt(0, 0.25, 0);
    {
      const c = document.createElement('canvas'); c.width = 4; c.height = 128;
      const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, '#16222e'); gr.addColorStop(0.55, '#0b121a'); gr.addColorStop(1, '#05080b');
      g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
    }
    scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x141a22, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(1, 2, 1.5); scene.add(key);
    const rim = new THREE.PointLight(0x46e6f0, 2.5, 3, 1.5); rim.position.set(-0.6, 0.5, -0.6); scene.add(rim);
    const radial = (inner, outer) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.MeshBasicMaterial({ map: radial('rgb(48,64,80)', 'rgb(5,8,11)'), depthWrite: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.04; scene.add(floor);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.5, 0.07, 40), new THREE.MeshPhongMaterial({ color: 0x1b232c, shininess: 70, specular: 0x445566 }));
    ped.position.y = -0.005; scene.add(ped);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x46e6f0, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.445, 0.007, 4, 48), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.031; scene.add(ring);
    const poolMat = new THREE.MeshBasicMaterial({ map: radial('rgb(255,255,255)', 'rgb(0,0,0)'), color: 0x46e6f0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), poolMat);
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.032; scene.add(pool);
    const pivot = new THREE.Group(); pivot.position.y = 0.3; scene.add(pivot);
    const holders = {};
    for (const kind in guns) {
      const clone = guns[kind].group.clone(true);   // shares geometry + materials, so skins apply live
      clone.rotation.set(0, 0, 0); clone.visible = true;
      clone.traverse((o) => { if (/^coil/.test(o.name)) o.material = guns[kind].mats.glow; if (o.name === 'flash') o.visible = false; });
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
      const h = new THREE.Group(); h.add(clone); clone.position.copy(ctr).multiplyScalar(-1);
      h.scale.setScalar(0.95 / Math.max(size.x, size.y, size.z));
      pivot.add(h); holders[kind] = { h, spin: clone.getObjectByName('spin') };
    }
    const pv = { rotY: -1.05, rotX: 0.12, vel: 0, drag: null, last: 0 };
    const c2d = cv.getContext('2d');
    cv.addEventListener('pointerdown', (e) => { pv.drag = { x: e.clientX, y: e.clientY }; pv.vel = 0; try { cv.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
    cv.addEventListener('pointermove', (e) => {
      if (!pv.drag) return;
      const dx = e.clientX - pv.drag.x, dy = e.clientY - pv.drag.y;
      pv.rotY += dx * 0.012; pv.rotX = clamp(pv.rotX + dy * 0.008, -0.5, 0.9); pv.vel = dx * 0.012 * 40;
      pv.drag = { x: e.clientX, y: e.clientY };
    });
    const endDrag = () => { pv.drag = null; };
    cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

    const setPreviewGun = (k) => { S.gunPreview = k; ctx.saveSettings(); bBeam.classList.toggle('sel', k === 'beam'); bRail.classList.toggle('sel', k === 'rail'); refreshGrid(); };
    bBeam.addEventListener('click', () => setPreviewGun('beam'));
    bRail.addEventListener('click', () => setPreviewGun('rail'));
    bSpin.addEventListener('click', () => { S.gunSpin = !S.gunSpin; ctx.saveSettings(); bSpin.classList.toggle('sel', S.gunSpin); });
    bSpin.classList.toggle('sel', !!S.gunSpin);

    // fit the tab into the visible height: right column scrolls on its own
    function layout() {
      if (!wrap.getClientRects().length) return;
      const top = Math.max(0, wrap.getBoundingClientRect().top);
      const hgt = Math.max(210, Math.floor(innerHeight - top - 12));
      right.style.maxHeight = hgt + 'px';
      stage.style.height = clamp(hgt - 62, 140, 240) + 'px';
    }
    ctx.on('tabOpen', (id) => { if (id === 'tGun') { recheck(); requestAnimationFrame(layout); } });
    ctx.on('resize', () => requestAnimationFrame(layout));

    // the native engine draws to a surface this page cannot read, so there the preview gets a small WebGL renderer of its own
    let own = null;
    function ownRenderer() {
      if (!own) { own = new THREE.WebGLRenderer({ antialias: false }); own.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); own.shadowMap.enabled = false; }
      const s = own.getSize(_sz); if (s.x !== cv.clientWidth || s.y !== cv.clientHeight) own.setSize(cv.clientWidth, cv.clientHeight, false);
      return own;
    }
    const _vp = new THREE.Vector4(), _sc = new THREE.Vector4(), _sz = new THREE.Vector2();
    ctx.on('frame', (dt) => {
      if (ctx.getState() !== 'menu' || !cv.getClientRects().length) return;
      const r = ctx.nativeGL ? ownRenderer() : ctx.renderer;
      const cw = cv.clientWidth, ch = cv.clientHeight; if (!cw || !ch) return;
      r.getSize(_sz);
      const w = Math.min(cw, _sz.x), h = Math.min(ch, _sz.y);
      const pr = r.getPixelRatio();
      const bw = Math.round(w * pr), bh = Math.round(h * pr);
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
      // copy at most ~30 times a second: the canvas copy can cost a readback on software 2D canvases
      const tnow = performance.now();
      if (tnow - pv.last < 30) return;
      dt = Math.min((tnow - pv.last) / 1000, 0.1); pv.last = tnow;
      if (!pv.drag) { if (S.gunSpin) pv.rotY += dt * 0.55; pv.rotY += pv.vel * dt; pv.vel *= Math.exp(-dt * 4); }
      pivot.rotation.set(pv.rotX, pv.rotY, 0);
      pivot.position.y = 0.3 + Math.sin(performance.now() / 900) * 0.012;
      for (const kind in holders) {
        holders[kind].h.visible = kind === S.gunPreview;
        if (holders[kind].spin) holders[kind].spin.rotation.z += dt * 0.8;
      }
      const gc = cur ? cur.glow[S.gunPreview] : null;
      if (gc) { ringMat.color.copy(gc); poolMat.color.copy(gc); rim.color.copy(gc); }
      cam.aspect = w / h; cam.updateProjectionMatrix();
      const prevRT = r.getRenderTarget(), scis = r.getScissorTest(), ac = r.autoClear;
      r.getViewport(_vp); r.getScissor(_sc);
      try {
        r.setRenderTarget(null); r.autoClear = true;
        r.setViewport(0, 0, w, h); r.setScissor(0, 0, w, h); r.setScissorTest(true);
        r.render(scene, cam);
        const H = r.domElement.height;
        c2d.drawImage(r.domElement, 0, H - bh, bw, bh, 0, 0, bw, bh);
      } catch (e) { /* preview is best-effort */ }
      r.autoClear = ac; r.setScissorTest(scis); r.setScissor(_sc); r.setViewport(_vp); r.setRenderTarget(prevRT);
    });
    renderGrid();
    setPreviewGun(S.gunPreview === 'rail' ? 'rail' : 'beam');
    return { skinChanged: () => { if (cards.size) refreshGrid(); }, refresh: refreshGrid };
  }

  // progression.js sets ctx.progress after us: re-evaluate locks when it matters
  function recheck() {
    if (cur && cur.skin.id !== effectiveSkin().id) applySkin();
    if (preview) preview.refresh();
  }
  ctx.on('menuOpen', recheck);
  ctx.on('playStart', recheck);
  ctx.on('setting', (k) => { if (k === 'gunKeepFx' && S.gunKeepFx) restoreFx(); });
  let firstFrame = true;
  ctx.on('frame', () => { if (firstFrame) { firstFrame = false; recheck(); } });
  applySkin();

  // test/debug hook
  window.__aimyardGun = { SKINS, tris, applySkin, guns, isLocked };
}
