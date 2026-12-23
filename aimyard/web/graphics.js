// graphics module. See CONTRACT.md.
//
// Aimyard GRAPHICS tab: quality presets plus every individual option, and the
// renderer features behind them:
//   * post-processing pipeline (own shaders): scene -> render target (optional
//     MSAA / half-float), cheap bloom at 1/2 or 1/4 resolution, then one combined
//     pass doing edge AA, sharpen, chromatic aberration, color grading, vignette,
//     film grain and dithering. With everything neutral it renders straight to
//     the screen (zero cost path).
//   * frame settings UI: VSync / FPS limit (core keys `vsync`, `fpsLimit`; the
//     core loop paces frames, this module never limits rendering), FPS counter,
//     environment detail (core key `envDetail`, set by presets).
//   * sun shadows fitted to the map, light intensities, sun angle.
//   * fog density / color, gradient sky dome with procedural stars.
//   * procedural world textures (world-space projected, generated in code),
//     AO toggle, competitive flat-color mode, edge outlines.
//   * enemy color / glow / see-through silhouette.
//   * particles, beam / rail colors, screen shake on rail hits.
// All settings persist through ctx.addDefaults with `gfx` keys.

let THREE, ctx, S, renderer, scene, camera;

// ------------------------------------------------------------------ settings
// Defaults are the Medium preset plus personal preferences.
const PREF_DEFAULTS = {
  gfxPreset: 'medium',
  gfxShowFps: true, gfxFpsCustom: 75,
  gfxSunEl: 58, gfxSunAz: 145, gfxWorld: 1.0,
  gfxFog: true, gfxFogDen: 1.0, gfxFogColOn: false, gfxFogCol: '#9ba4ae',
  gfxSkyTop: '#4f78a8', gfxSkyHor: '#b4bec8', gfxStars: true,
  gfxEnemyOn: false, gfxEnemyCol: '#ff3b3b', gfxEnemyGlow: false, gfxXray: false,
  gfxBeamOn: false, gfxBeamCol: '#8ff6ff', gfxRailOn: false, gfxRailCol: '#b07cff',
  gfxShake: false,
};
const PRESETS = {
  potato: {
    res: 0.6, gfxMsaa: 0, gfxFxaa: false, gfxHdr: false,
    gfxBloom: false, gfxBloomInt: 0.7, gfxBloomThr: 0.5, gfxBloomRad: 1.0, gfxBloomRes: 4,
    gfxVig: 0, gfxSharp: 0, gfxCA: 0, gfxGrain: 0,
    gfxBright: 1, gfxContrast: 1, gfxSat: 1, gfxGamma: 1, gfxTemp: 0, gfxTint: 0,
    gfxShadows: false, gfxShadowRes: 512, gfxShadowType: 'basic', gfxSun: 0.95, gfxAmb: 1.75, gfxAo: false,
    gfxTex: false, gfxAniso: 1, gfxSky: 'map', gfxEdges: false, gfxParticles: 1,
    envDetail: 'low',
    gfxFlat: false, gfxMblur: 0, gfxMblurQ: 6,
  },
  low: {
    res: 0.8, gfxMsaa: 0, gfxFxaa: false, gfxHdr: false,
    gfxBloom: false, gfxBloomInt: 0.7, gfxBloomThr: 0.5, gfxBloomRad: 1.0, gfxBloomRes: 4,
    gfxVig: 0, gfxSharp: 0, gfxCA: 0, gfxGrain: 0,
    gfxBright: 1, gfxContrast: 1, gfxSat: 1, gfxGamma: 1, gfxTemp: 0, gfxTint: 0,
    gfxShadows: false, gfxShadowRes: 512, gfxShadowType: 'basic', gfxSun: 0.95, gfxAmb: 1.75, gfxAo: true,
    gfxTex: true, gfxAniso: 1, gfxSky: 'auto', gfxEdges: false, gfxParticles: 2,
    envDetail: 'low',
    gfxFlat: false, gfxMblur: 0, gfxMblurQ: 6,
  },
  medium: {
    res: 1.0, gfxMsaa: 0, gfxFxaa: true, gfxHdr: false,
    gfxBloom: true, gfxBloomInt: 0.7, gfxBloomThr: 0.5, gfxBloomRad: 1.0, gfxBloomRes: 4,
    gfxVig: 0.3, gfxSharp: 0, gfxCA: 0, gfxGrain: 0,
    gfxBright: 1.02, gfxContrast: 1.08, gfxSat: 1.12, gfxGamma: 1, gfxTemp: 0.04, gfxTint: 0,
    gfxShadows: false, gfxShadowRes: 1024, gfxShadowType: 'pcf', gfxSun: 1.3, gfxAmb: 1.5, gfxAo: true,
    gfxTex: true, gfxAniso: 1, gfxSky: 'auto', gfxEdges: false, gfxParticles: 2,
    envDetail: 'medium',
    gfxFlat: false, gfxMblur: 0.5, gfxMblurQ: 8,
  },
  high: {
    res: 1.0, gfxMsaa: 2, gfxFxaa: false, gfxHdr: false,
    gfxBloom: true, gfxBloomInt: 0.75, gfxBloomThr: 0.5, gfxBloomRad: 1.0, gfxBloomRes: 2,
    gfxVig: 0.3, gfxSharp: 0.15, gfxCA: 0, gfxGrain: 0,
    gfxBright: 1.02, gfxContrast: 1.1, gfxSat: 1.14, gfxGamma: 1, gfxTemp: 0.04, gfxTint: 0,
    gfxShadows: true, gfxShadowRes: 2048, gfxShadowType: 'pcf', gfxSun: 1.35, gfxAmb: 1.45, gfxAo: true,
    gfxTex: true, gfxAniso: 4, gfxSky: 'auto', gfxEdges: false, gfxParticles: 3,
    envDetail: 'high',
    gfxFlat: false, gfxMblur: 0.6, gfxMblurQ: 12,
  },
  ultra: {
    res: 1.25, gfxMsaa: 4, gfxFxaa: false, gfxHdr: true,
    gfxBloom: true, gfxBloomInt: 0.8, gfxBloomThr: 0.5, gfxBloomRad: 1.2, gfxBloomRes: 2,
    gfxVig: 0.3, gfxSharp: 0.2, gfxCA: 0, gfxGrain: 0,
    gfxBright: 1.02, gfxContrast: 1.1, gfxSat: 1.14, gfxGamma: 1, gfxTemp: 0.04, gfxTint: 0,
    gfxShadows: true, gfxShadowRes: 2048, gfxShadowType: 'pcf', gfxSun: 1.35, gfxAmb: 1.45, gfxAo: true,
    gfxTex: true, gfxAniso: 16, gfxSky: 'auto', gfxEdges: true, gfxParticles: 3,
    envDetail: 'ultra',
    gfxFlat: false, gfxMblur: 0.7, gfxMblurQ: 16,
  },
};
// Clean: competitive look. Flat grey world with distance haze, no clutter or
// post effects except motion blur. Also the fastest look on phones: one world
// material, so the batcher merges nearly the whole map into a few draw calls.
PRESETS.clean = Object.assign({}, PRESETS.potato, {
  res: 1.0, gfxSun: 0.95, gfxAmb: 1.75, gfxParticles: 1, envDetail: 'low',
  gfxFlat: true, gfxMblur: 0.6, gfxMblurQ: 12,
});
const PRESET_KEYS = Object.keys(PRESETS.medium);
// keys owned by the core (it registers their defaults); presets still set them
const CORE_PRESET_KEYS = ['res', 'envDetail'];
const PRESET_INFO = {
  clean: 'Competitive. Flat grey world with haze, no clutter, motion blur. Very fast.',
  potato: 'Fastest. Reduced resolution, low city detail, no shadows, textures or effects.',
  low: 'Light (phones). Textures and gradient sky, low city detail, no post-processing.',
  medium: 'Balanced (phones and PCs). Bloom, grading, vignette, edge AA, medium city detail.',
  high: 'Pretty (PC / flagship phones). Soft sun shadows, 2x MSAA, smooth bloom, high city detail.',
  ultra: 'Maximum (gaming PC). 1.25x resolution, 4x MSAA, HDR, outlines, full city detail.',
  custom: 'Custom settings.',
};

// FPS limit choices (0 = unlimited) and the custom value range
const FPS_CHOICES = [0, 30, 60, 90, 120, 144, 165, 240, 360];
const FPS_MIN = 15, FPS_MAX = 1000;
const clampFps = (v) => { v = Math.round(+v); return isFinite(v) && v > 0 ? Math.max(FPS_MIN, Math.min(FPS_MAX, v)) : 0; };
const fmt = (v) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v));
const flat = () => !!S.gfxFlat;
const eff = {
  ao: () => S.gfxAo && !flat(),
  tex: () => S.gfxTex && !flat(),
  fog: () => S.gfxFog,
  shadows: () => S.gfxShadows && !flat(),
  sky: () => (flat() ? 'map' : S.gfxSky),
};

// ------------------------------------------------------------------ init
export function init(c) {
  ctx = c; THREE = c.THREE; S = c.S; renderer = c.renderer; scene = c.scene; camera = c.camera;
  const defs = Object.assign({}, PREF_DEFAULTS);
  for (const k of PRESET_KEYS) if (!CORE_PRESET_KEYS.includes(k)) defs[k] = PRESETS.medium[k];
  ctx.addDefaults(defs);

  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('./graphics.css', import.meta.url).href;
  document.head.appendChild(link);

  setupLights();
  setupMaterials();
  setupSky();
  setupPost();
  setupFx();
  buildUI();

  ctx.on('materialCreated', (m) => { patchMaterial(m); syncMaterial(m); });
  ctx.on('mapBuilt', onMapBuilt);
  ctx.on('resize', () => { post.dirty = true; });
  ctx.on('frame', onFrame);
  ctx.on('hit', onHit); ctx.on('r:hit', onHit); // r: = shown again by a replay
  ctx.on('playStart', () => applyEnemy(true)); ctx.on('replayStart', () => applyEnemy(true));
  ctx.on('tabOpen', (id) => { if (id === 'tGfx') syncUI(); });
  ctx.on('setting', (k) => {
    if (k === 'res') { markCustomIfDiffers(); syncUI(); }
  });

  ctx.render = renderFrame;
  applyAll();

  window.__aimyardGfx = { renderNow: renderScene, applyPreset, applyAll, post, isPostActive: () => postActive(), worldTex: () => texUniforms.world.value,
    state: () => ({ ownSky, skyDome: sky.visible, mapBox: mapBox ? [mapBox.min.toArray(), mapBox.max.toArray()] : null, theme, fog: scene.fog ? [scene.fog.near, scene.fog.far] : null }) };
}

// ------------------------------------------------------------------ lights + shadows
let baseHemi = null;
let mapBox = null;
function setupLights() {
  const { hemi, sun } = ctx.lights;
  baseHemi = { sky: hemi.color.clone(), ground: hemi.groundColor.clone() };
  if (!sun.target.parent) scene.add(sun.target);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // the world is static: draw the shadow map once per map / setting change,
  // the moving bot gets a cheap blob shadow instead
  renderer.shadowMap.autoUpdate = false;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
}
// Rooftop themes (art kit) may tune the light without fighting the user's
// settings: during build they can set ctx.lights.hemi.userData.intensityScale /
// ctx.lights.sun.userData.intensityScale (multipliers on the preset values) and
// ctx.lights.sun.userData.themeDir = [x, y, z] (sun direction, used while the
// player keeps the default sun angle). Read once per rooftop map build.
let theme = { hemi: 1, sun: 1, dir: null };
function readTheme(info) {
  theme = { hemi: 1, sun: 1, dir: null };
  if (!info || !info.info || info.info.mode !== 'rooftop') return;
  const { hemi, sun } = ctx.lights;
  const num = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : 1);
  theme.hemi = num(hemi.userData.intensityScale);
  theme.sun = num(sun.userData.intensityScale);
  const d = sun.userData.themeDir;
  if (d && (Array.isArray(d) || d.isVector3)) {
    const v = Array.isArray(d) ? new THREE.Vector3(d[0], d[1], d[2]) : d.clone();
    if (v.lengthSq() > 1e-6 && v.y > 0) theme.dir = v.normalize();
  }
}
function sunDir() {
  if (theme.dir && S.gfxSunEl === PREF_DEFAULTS.gfxSunEl && S.gfxSunAz === PREF_DEFAULTS.gfxSunAz) return theme.dir.clone();
  const el = THREE.MathUtils.degToRad(Math.min(85, Math.max(5, S.gfxSunEl)));
  const az = THREE.MathUtils.degToRad(S.gfxSunAz);
  return new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
}
function applyLights() {
  const { hemi, sun } = ctx.lights;
  const w = S.gfxWorld;
  if (flat()) {
    // bright, even light: same color from above and below, weak sun
    // neutral light: the clean world's greys stay grey on night / sunset maps
    hemi.color.setRGB(1, 1, 1);
    hemi.groundColor.setRGB(0.82, 0.83, 0.85);
    hemi.intensity = 2.1 * w;
    sun.intensity = 0.45 * w;
  } else {
    hemi.color.copy(baseHemi.sky); hemi.groundColor.copy(baseHemi.ground);
    hemi.intensity = S.gfxAmb * w * theme.hemi;
    sun.intensity = S.gfxSun * w * theme.sun;
  }
  placeSun();
}
function placeSun() {
  const { sun } = ctx.lights;
  const d = sunDir();
  const box = mapBox || new THREE.Box3(new THREE.Vector3(-40, -1, -40), new THREE.Vector3(40, 15, 40));
  const center = box.getCenter(new THREE.Vector3());
  const R = box.getSize(new THREE.Vector3()).length() / 2;
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(d, R + 10);
  sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  // tight orthographic shadow frustum: map bounds in light space
  const cam = new THREE.OrthographicCamera();
  cam.position.copy(sun.position); cam.lookAt(center); cam.updateMatrixWorld();
  const inv = cam.matrixWorldInverse;
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
    lo.min(p); hi.max(p);
  }
  const sc = sun.shadow.camera;
  sc.left = lo.x - 1; sc.right = hi.x + 1; sc.bottom = lo.y - 1; sc.top = hi.y + 1;
  sc.near = Math.max(0.1, -hi.z - 2); sc.far = -lo.z + 2;
  sc.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;
}
let shadowState = '';
function applyShadows(force) {
  const { sun } = ctx.lights;
  const on = eff.shadows();
  const size = +S.gfxShadowRes || 1024;
  const type = S.gfxShadowType === 'basic' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
  const key = on + '|' + size + '|' + type;
  if (key === shadowState && !force) return;
  const prev = shadowState.split('|');
  const toggled = !shadowState || prev[0] !== String(on) || prev[2] !== String(type);
  shadowState = key;
  if (renderer.shadowMap.type !== type) {
    renderer.shadowMap.type = type;
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    if (sun.shadow.mapPass) { sun.shadow.mapPass.dispose(); sun.shadow.mapPass = null; }
  }
  renderer.shadowMap.enabled = on;
  sun.castShadow = on;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  sun.shadow.radius = size >= 2048 ? 1.5 : 1;
  const wg = ctx.build.group && ctx.build.group();
  if (wg) flagShadows(wg);
  renderer.shadowMap.needsUpdate = true;
  if (toggled) scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
}
// The shadow map is drawn once per map / setting change (static world), so
// moving objects (userData.dynamic, art kit) must not cast: their shadow would
// freeze. Backdrop pieces (userData.far) neither cast nor receive, and stay out
// of the shadow frustum. Any lit opaque material receives (art kit materials too).
function flagShadows(group) {
  const on = eff.shadows();
  const visit = (o, dyn, far) => {
    const ud = o.userData || {};
    dyn = dyn || !!ud.dynamic; far = far || !!ud.far;
    if (o.isMesh && o.material && !Array.isArray(o.material) && !o.userData.gfxXray) {
      const m = o.material;
      const lit = !m.isMeshBasicMaterial && !m.transparent && !m.isShaderMaterial && !m.isRawShaderMaterial && !m.isPointsMaterial;
      const glowing = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0 && !m.emissiveMap && !worldMats.has(m); // pickups bob and spin
      o.castShadow = on && lit && !glowing && !dyn && !far && m.userData.castShadow !== false;
      o.receiveShadow = on && lit && !far && m.userData.receiveShadow !== false;
    }
    for (const c of o.children) visit(c, dyn, far);
  };
  visit(group, false, false);
}

// ------------------------------------------------------------------ world materials
// World materials (ctx.materials) get an extra shader stage: world-space
// projected procedural textures (walls / floors) and an AO switch.
const worldMats = new Set();
const texUniforms = { world: { value: null } };
let texAniso = 0;
function setupMaterials() {
  texUniforms.world.value = makeWorldTexture();
  for (const m of ctx.materials.values()) patchMaterial(m);
}
function patchMaterial(m) {
  if (!m || worldMats.has(m)) return;
  worldMats.add(m);
  const orig = m.onBeforeCompile;
  const origKey = orig ? orig.toString().length : 0;
  m.onBeforeCompile = function (sh, r) {
    if (orig) orig.call(this, sh, r);
    injectWorld(sh);
  };
  m.customProgramCacheKey = () => 'aimyard-gfx-world-' + origKey;
  m.defines = m.defines || {};
}
function injectWorld(sh) {
  sh.uniforms.gfxWorldTex = texUniforms.world;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGfxWP;\nvarying vec3 vGfxWN;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvGfxWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGfxWN = mat3(modelMatrix) * objectNormal;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGfxWP;\nvarying vec3 vGfxWN;\nuniform sampler2D gfxWorldTex;')
    .replace('vec4 diffuseColor = vec4( diffuse * ao * top, opacity );',
      '#ifdef GFX_NOAO\nao = 1.0; top = 1.0;\n#endif\nvec4 diffuseColor = vec4( diffuse * ao * top, opacity );')
    .replace('#include <map_fragment>', [
      '#include <map_fragment>',
      '#ifdef GFX_TEX',
      '{',
      '  vec3 an = abs(vGfxWN);',
      '  float up = step(max(an.x, an.z), an.y);',
      '  vec2 wuv = mix(mix(vGfxWP.xy, vGfxWP.zy, step(an.z, an.x)), vGfxWP.xz, up) * 0.25;',
      '  vec2 tt = texture2D(gfxWorldTex, wuv).rg;', // R = wall blocks, G = floor slabs
      '  diffuseColor.rgb *= mix(tt.r, tt.g, up);',
      '}',
      '#endif',
    ].join('\n'));
}
function syncMaterial(m) {
  const wantAo = eff.ao(), wantTex = eff.tex();
  const hasNoAo = 'GFX_NOAO' in m.defines, hasTex = 'GFX_TEX' in m.defines;
  let changed = false;
  if (hasNoAo === wantAo) { if (wantAo) delete m.defines.GFX_NOAO; else m.defines.GFX_NOAO = ''; changed = true; }
  if (hasTex !== wantTex) { if (wantTex) m.defines.GFX_TEX = ''; else delete m.defines.GFX_TEX; changed = true; }
  if (changed) m.needsUpdate = true;
}
function applyMaterials() {
  for (const m of ctx.materials.values()) patchMaterial(m);
  for (const m of worldMats) syncMaterial(m);
  const maxA = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;
  const a = Math.max(1, Math.min(maxA, +S.gfxAniso || 1));
  if (a !== texAniso) {
    texAniso = a;
    const t = texUniforms.world.value; t.anisotropy = a;
    // "Bilinear" uses nearest-mip filtering (one bilinear fetch instead of two)
    t.minFilter = a > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearMipmapNearestFilter;
    t.needsUpdate = true;
  }
}

// Procedural textures. Small canvases drawn in code; values sit close to 1.0 so
// they only add gentle structure on top of each map's own colors.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function tileNoise(size, cells, seed) {
  // smooth, tileable value noise
  const r = rng(seed), g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(size * size);
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x / size * cells, fy = y / size * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
    const a = g[(y0 % cells) * cells + x0 % cells], b = g[(y0 % cells) * cells + (x0 + 1) % cells];
    const c = g[((y0 + 1) % cells) * cells + x0 % cells], d = g[((y0 + 1) % cells) * cells + (x0 + 1) % cells];
    out[y * size + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }
  return out;
}
function patternValue(kind, x, y, N, ppm, shade, n1, n2, n3) {
  const i = y * N + x;
  let v;
  if (kind === 'wall') {
    // running-bond stone blocks: 2 m x 1 m, alternate rows offset by 1 m
    const row = Math.floor(y / ppm);
    const bx = (x + (row % 2) * ppm) % N;
    const col = Math.floor(bx / (2 * ppm));
    const lx = bx % (2 * ppm), ly = y % ppm;
    const e = Math.min(Math.min(lx, 2 * ppm - 1 - lx), Math.min(ly, ppm - 1 - ly));
    v = shade[(row * 3 + col * 5) % 64];
    if (e < 1.5) v *= 0.8; else if (e < 3.5) v *= 0.93 + 0.02 * (e - 1.5);
    v *= 0.975 + 0.05 * (n1[i] - 0.5) + 0.035 * (n2[i] - 0.5) + 0.018 * (n3[i] - 0.5);
  } else {
    // 2 m floor slabs with a thin seam and a faint inner border
    const lx = x % (2 * ppm), ly = y % (2 * ppm);
    const e = Math.min(Math.min(lx, 2 * ppm - 1 - lx), Math.min(ly, 2 * ppm - 1 - ly));
    v = shade[(Math.floor(x / (2 * ppm)) * 7 + Math.floor(y / (2 * ppm)) * 3 + 17) % 64];
    if (e < 1.2) v *= 0.78; else if (e < 3) v *= 0.95; else if (e >= 9 && e < 10.5) v *= 0.975;
    v *= 0.98 + 0.04 * (n1[i] - 0.5) + 0.03 * (n2[i] - 0.5) + 0.02 * (n3[i] - 0.5);
  }
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}
// One RGBA texture, two grayscale patterns: R = wall blocks, G = floor slabs, so
// the world shader needs a single fetch. Covers 4 x 4 m.
function makeWorldTexture() {
  const N = 256, ppm = N / 4;
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g2 = cv.getContext('2d');
  const img = g2.createImageData(N, N);
  const r = rng(7);
  const shade = []; for (let i = 0; i < 64; i++) shade.push(0.955 + r() * 0.045);
  const wn = [tileNoise(N, 4, 11), tileNoise(N, 16, 37), tileNoise(N, 64, 59)];
  const fn = [tileNoise(N, 4, 23), tileNoise(N, 16, 41), tileNoise(N, 64, 61)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    img.data[i] = patternValue('wall', x, y, N, ppm, shade, wn[0], wn[1], wn[2]);
    img.data[i + 1] = patternValue('floor', x, y, N, ppm, shade, fn[0], fn[1], fn[2]);
    img.data[i + 2] = 255; img.data[i + 3] = 255;
  }
  g2.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  return t;
}

// ------------------------------------------------------------------ edges
let edgeLines = null, edgeMat = null;
let edgeGeoCache = new WeakMap();
function applyEdges() {
  const group = ctx.build.group && ctx.build.group();
  const want = S.gfxEdges && !!group;
  if (edgeLines && (!want || edgeLines.parent !== group)) {
    if (edgeLines.parent) edgeLines.parent.remove(edgeLines);
    edgeLines.geometry.dispose(); edgeLines = null;
  }
  if (!want || edgeLines) return;
  group.updateMatrixWorld(true);
  const pts = [];
  const p = new THREE.Vector3();
  const visit = (o) => {
    if (o.userData && (o.userData.far || o.userData.dynamic)) return; // skyline / moving parts: no outlines
    if (o.isMesh && worldMats.has(o.material)) {
      let eg = edgeGeoCache.get(o.geometry);
      if (!eg) { eg = new THREE.EdgesGeometry(o.geometry, 30); edgeGeoCache.set(o.geometry, eg); }
      const pos = eg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        pts.push(p.x, p.y, p.z);
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(group);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geo.computeBoundingSphere();
  if (!edgeMat) {
    edgeMat = new THREE.LineBasicMaterial({ color: 0x0a0c10, transparent: true, opacity: 0.32, depthWrite: false });
    // pull the lines 0.3% of their distance toward the camera so they win the depth test against their own faces
    edgeMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = projectionMatrix * vec4(mvPosition.xyz * 0.997, 1.0);');
    };
    edgeMat.customProgramCacheKey = () => 'gfx-edge-bias';
  }
  edgeLines = new THREE.LineSegments(geo, edgeMat);
  edgeLines.name = 'gfxEdges';
  edgeLines.userData.noMerge = true;
  group.add(edgeLines);
}

// ------------------------------------------------------------------ fog + sky
let mapBg = null, mapFog = null;
let ownSky = false; // the current map brings its own sky dome: never cover it with ours
// A map's own sky: an object flagged userData.skyDome, or a large back-faced
// backdrop sphere (userData.far + BackSide material, radius >= 150 m).
function findOwnSky(group) {
  let found = false;
  group.traverse((o) => {
    if (found || o === sky) return;
    if (o.userData && o.userData.skyDome) { found = true; return; }
    if (o.isMesh && o.material && !Array.isArray(o.material) && o.material.side === THREE.BackSide) {
      let far = false;
      for (let p = o; p && !far; p = p.parent) far = !!(p.userData && p.userData.far);
      if (!far) return;
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const sc = o.getWorldScale(new THREE.Vector3());
      if (g.boundingSphere && g.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z) >= 150) found = true;
    }
  });
  return found;
}
let sky = null;
function setupSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunGlow: { value: 0.25 }, uStars: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w; // far plane: only pixels nothing else covered get shaded
      }`,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform float uSunGlow; uniform float uStars;
      varying vec3 vDir;
      float starHash(vec3 p) { p = fract(p * vec3(0.1287, 0.1731, 0.1453)); p += dot(p, p.zxy + 17.31); return fract((p.x + p.y) * p.z * 41.7); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float t = smoothstep(-0.02, 0.6, h);
        vec3 col = mix(uHor, uTop, pow(t, 0.75));
        float s = max(dot(d, uSun), 0.0);
        col += uHor * uSunGlow * (pow(s, 6.0) * 0.5 + pow(s, 64.0));
        if (uStars > 0.0) {
          vec3 p = d * 110.0;
          vec3 cell = floor(p);
          float r = starHash(cell);
          if (r > 0.9965) {
            vec3 sp = cell + 0.5 + (vec3(starHash(cell + 3.1), starHash(cell + 7.7), starHash(cell + 1.9)) - 0.5) * 0.6;
            float px = length(fwidth(p));
            float dist = length(p - sp);
            float mag = fract(r * 91.0);
            float b = smoothstep(max(px * 1.1, 0.07), 0.0, dist) * (0.25 + 0.75 * mag * mag);
            col += vec3(0.95, 0.97, 1.0) * b * uStars * smoothstep(0.02, 0.25, h);
          }
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthWrite: false, depthTest: true, side: THREE.BackSide, fog: false,
  });
  sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  sky.renderOrder = 1000; // after the opaque world
  sky.frustumCulled = false; sky.visible = false;
  sky.name = 'gfxSkyDome';
  scene.add(sky);
}
function lum(c) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }
// clean look: the map's fog hue, mostly desaturated, as a light grey haze
function cleanFogColor(c) {
  const hsl = {}; c.getHSL(hsl, THREE.SRGBColorSpace);
  return new THREE.Color().setHSL(hsl.h, Math.min(0.12, hsl.s * 0.3), 0.6, THREE.SRGBColorSpace);
}

// ------------------------------------------------------------------ clean world
// One shared material for the whole world in the clean look: plain greys shaded
// by surface direction (floors, two wall directions, ceilings) with a faint tint
// of the map's own color. Swapped in when a map is built, before perf.js batches
// it, so one material means very few draw calls.
let cleanMat = null;
const cleanTint = { value: null };
function getCleanMat() {
  if (cleanMat) return cleanMat;
  cleanTint.value = new THREE.Color(1, 1, 1);
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCleanTint = cleanTint;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCleanN;\nvarying float vCleanY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCleanN = normalize(mat3(modelMatrix) * objectNormal);\nvCleanY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCleanN;\nvarying float vCleanY;\nuniform vec3 uCleanTint;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', [
        'vec3 cn = normalize(vCleanN);',
        'float g = cn.y > 0.6 ? 0.36 : (cn.y < -0.6 ? 0.22 : mix(0.33, 0.27, abs(cn.z)));',
        // a little lighter higher up: separates stacked levels at a glance
        'g *= 0.92 + 0.08 * clamp(vCleanY / 12.0, 0.0, 1.0);',
        'vec4 diffuseColor = vec4( diffuse * g * uCleanTint, opacity );',
      ].join('\n'));
  };
  m.customProgramCacheKey = () => 'aimyard-clean-world';
  m.userData.mergeSafe = true; m.userData.noGfxTex = true; m.userData.clean = true;
  cleanMat = m;
  return m;
}
function applyCleanWorld() {
  if (!flat()) return;
  const cm = getCleanMat();
  const base = mapFog ? mapFog.color : new THREE.Color(0x9ba4ae);
  const hsl = {}; base.getHSL(hsl, THREE.SRGBColorSpace);
  cleanTint.value.setHSL(hsl.h, Math.min(0.15, hsl.s * 0.35), 0.5, THREE.SRGBColorSpace).multiplyScalar(2);
  const bm = ctx.botModel && ctx.botModel();
  const skip = new Set([camera, sky]); if (bm) skip.add(bm.g);
  const visit = (o) => {
    if (skip.has(o)) return;
    const ud = o.userData || {};
    if (ud.skyDome) { o.visible = false; return; }
    if (o.isPoints && ud.far) { o.visible = false; return; }
    if (o.isMesh && o.material && !Array.isArray(o.material) && !ud.gfxXray) {
      const m = o.material;
      const glowing = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0 && !m.emissiveMap && !worldMats.has(m);
      if (m.transparent) { if (ud.far) o.visible = false; }
      else if (glowing || (m.isMeshBasicMaterial && !m.map && lum(m.color) > 0.2)) { /* pickups, pad lights, neon edge strips keep their color */ }
      else if (!m.userData.clean) o.material = cm;
    }
    for (const c of o.children) visit(c);
  };
  visit(scene);
}
function applyAtmosphere() {
  if (!mapFog) mapFog = ctx.getMapFog();
  let fogCol = S.gfxFogColOn ? new THREE.Color(S.gfxFogCol) : (mapFog ? mapFog.color.clone() : (mapBg && mapBg.isColor ? mapBg.clone() : new THREE.Color(0x9ba4ae)));
  // a custom gradient sky pulls the fog to its horizon so the world blends into it
  if (!S.gfxFogColOn && eff.sky() === 'custom') fogCol = new THREE.Color(S.gfxSkyHor);
  if (flat() && !S.gfxFogColOn) fogCol = cleanFogColor(fogCol);
  // fog
  if (flat() && eff.fog()) {
    // clean look: a short neutral haze, distant shapes fade to silhouettes
    const den = Math.max(0.05, S.gfxFogDen);
    const far = Math.max(70, Math.min(150, (mapFog ? mapFog.far : 120) * 0.8)) / den;
    if (scene.fog && scene.fog.isFog) { scene.fog.color.copy(fogCol); scene.fog.near = 6 / den; scene.fog.far = far; }
    else scene.fog = new THREE.Fog(fogCol, 6 / den, far);
  } else if (eff.fog() && mapFog) {
    const den = Math.max(0.05, S.gfxFogDen);
    if (scene.fog && scene.fog.isFog) {
      scene.fog.color.copy(fogCol); scene.fog.near = mapFog.near / den; scene.fog.far = mapFog.far / den;
    } else scene.fog = new THREE.Fog(fogCol, mapFog.near / den, mapFog.far / den);
  } else if (scene.fog) {
    scene.fog = null;
  }
  // sky
  const mode = eff.sky();
  const bgIsColor = !mapBg || mapBg.isColor;
  if (flat()) { sky.visible = false; scene.background = fogCol.clone(); return; }
  if (mode === 'map' || !bgIsColor || ownSky) {
    // the map draws its own sky (rooftop themes: art kit sky dome) or wants a flat one
    sky.visible = false;
    if (bgIsColor) scene.background = S.gfxFogColOn ? fogCol.clone() : (mapBg ? mapBg.clone() : scene.background);
    else scene.background = mapBg;
    return;
  }
  const u = sky.material.uniforms;
  if (mode === 'custom') {
    u.uTop.value.set(S.gfxSkyTop); u.uHor.value.set(S.gfxSkyHor);
  } else {
    // auto: horizon = fog color, zenith = a deeper, bluer take on the map's sky
    const base = (S.gfxFogColOn ? fogCol : (mapBg || fogCol)).clone();
    const hsl = {}; base.getHSL(hsl, THREE.SRGBColorSpace);
    const hue = hsl.s < 0.08 ? 0.6 : hsl.h + (0.6 - hsl.h) * 0.25;
    u.uTop.value.setHSL(hue, Math.min(1, hsl.s * 1.2 + 0.18), hsl.l * 0.72, THREE.SRGBColorSpace);
    const hor = fogCol.clone(); hor.getHSL(hsl, THREE.SRGBColorSpace);
    u.uHor.value.setHSL(hsl.h, hsl.s, Math.min(1, hsl.l * 1.03), THREE.SRGBColorSpace);
  }
  const top = u.uTop.value;
  u.uStars.value = S.gfxStars ? Math.max(0, Math.min(1, 1 - lum(top) * 14)) : 0;
  u.uSunGlow.value = Math.min(0.6, lum(u.uHor.value) * 0.9);
  u.uSun.value.copy(sunDir());
  scene.background = u.uHor.value.clone();
  sky.visible = true;
}

// Shadow frustum fitted to what can be seen up close: the map's playable bounds
// (rooftop maps set them) plus headroom for tall casters, else the world
// group's meshes without backdrop / animated pieces.
function shadowBox(info) {
  const b = info.bounds;
  if (b && isFinite(b.x0) && isFinite(b.x1) && isFinite(b.z0) && isFinite(b.z1)) {
    const y0 = isFinite(b.y0) ? b.y0 : 0, y1 = isFinite(b.y1) ? b.y1 : y0 + 10;
    return new THREE.Box3(new THREE.Vector3(b.x0 - 6, y0 - 8, b.z0 - 6), new THREE.Vector3(b.x1 + 6, y1 + 18, b.z1 + 6));
  }
  if (!info.group) return null;
  const box = new THREE.Box3(), tmp = new THREE.Box3();
  info.group.updateMatrixWorld(true);
  const visit = (o) => {
    if (o.userData && (o.userData.far || o.userData.dynamic)) return;
    if (o.isMesh && o.geometry && o.visible) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      box.union(tmp);
    }
    for (const c of o.children) visit(c);
  };
  visit(info.group);
  return box.isEmpty() ? null : box;
}
function onMapBuilt(info) {
  mapBg = scene.background && scene.background.isColor ? scene.background.clone() : scene.background;
  mapFog = info && info.fog ? { color: info.fog.color.clone(), near: info.fog.near, far: info.fog.far } : ctx.getMapFog();
  if (!flat()) baseHemi = { sky: ctx.lights.hemi.color.clone(), ground: ctx.lights.hemi.groundColor.clone() };
  readTheme(info);
  applyCleanWorld();
  // search the whole scene: art kits may keep their backdrop outside the world group
  ownSky = findOwnSky(scene);
  mapBox = info ? shadowBox(info) : null;
  if (edgeLines) { if (edgeLines.parent) edgeLines.parent.remove(edgeLines); edgeLines.geometry.dispose(); edgeLines = null; }
  applyMaterials();
  applyLights();
  applyAtmosphere();
  applyShadows(true);
  if (info && info.group) flagShadows(info.group);
  renderer.shadowMap.needsUpdate = true;
  applyEdges();
  applyEnemy(true);
}

// ------------------------------------------------------------------ enemy
const enemyOrig = new WeakMap();
let enemyModel = null, enemyKey = '';
const enemyLast = [];
const xrayMat = { m: null };
function applyEnemy(force) {
  const bm = ctx.botModel && ctx.botModel();
  if (!bm || !bm.g) return;
  // per-frame check without allocations
  if (!force && bm.g === enemyModel && enemyLast[0] === S.gfxEnemyOn && enemyLast[1] === S.gfxEnemyCol && enemyLast[2] === S.gfxEnemyGlow &&
    enemyLast[3] === S.gfxXray && enemyLast[4] === eff.shadows()) return;
  enemyLast[0] = S.gfxEnemyOn; enemyLast[1] = S.gfxEnemyCol; enemyLast[2] = S.gfxEnemyGlow; enemyLast[3] = S.gfxXray; enemyLast[4] = eff.shadows();
  const key = enemyLast.join('|');
  if (!force && bm.g === enemyModel && key === enemyKey) return;
  enemyModel = bm.g; enemyKey = key;
  const col = new THREE.Color(S.gfxEnemyCol);
  if (!xrayMat.m) {
    xrayMat.m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false });
  }
  xrayMat.m.color.copy(S.gfxEnemyOn ? col : new THREE.Color(0xffa23a));
  const meshes = [];
  bm.g.traverse((o) => { if (o.isMesh && !o.userData.gfxXray && !o.userData.noXray) meshes.push(o); });
  for (const o of meshes) {
    const m = o.material;
    o.castShadow = false;
    if (m && m.isMeshLambertMaterial) {
      if (!enemyOrig.has(m)) enemyOrig.set(m, { color: m.color.clone(), emissive: m.emissive.clone() });
      const orig = enemyOrig.get(m);
      const isLight = lum(orig.color) > 0.25;
      if (S.gfxEnemyOn) m.color.copy(col).multiplyScalar(isLight ? 1 : 0.32);
      else m.color.copy(orig.color);
      if (S.gfxEnemyGlow) m.emissive.copy(S.gfxEnemyOn ? col : orig.color).multiplyScalar(isLight ? 0.55 : 0.18);
      else m.emissive.copy(orig.emissive);
    }
    let xr = o.isSkinnedMesh ? o.parent.children.find((c) => c.userData.xrOf === o) : o.children.find((c) => c.userData.gfxXray);
    if (S.gfxXray && !xr) {
      if (o.isSkinnedMesh) {
        // follow the animated pose: a sibling skinned on the same skeleton
        xr = new THREE.SkinnedMesh(o.geometry, xrayMat.m); xr.bind(o.skeleton, o.bindMatrix); xr.frustumCulled = false;
        xr.userData.gfxXray = true; xr.userData.xrOf = o; xr.renderOrder = 50;
        o.parent.add(xr);
      } else {
        xr = new THREE.Mesh(o.geometry, xrayMat.m); xr.userData.gfxXray = true; xr.renderOrder = 50;
        o.add(xr);
      }
    }
    if (xr) xr.visible = !!S.gfxXray;
  }
}

// ------------------------------------------------------------------ effects
const fxOrig = {};
let extra = null;
function setupFx() {
  const f = ctx.fx;
  fxOrig.beam = f.beamMat.color.clone();
  fxOrig.glow = f.beamGlow.material.color.clone();
  fxOrig.rail = f.FX.railColor;
  fxOrig.sparkSize = f.sparks.material.size;
  // extra impact burst for the High particle setting
  const N = 96;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3).fill(-999);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.11, transparent: true, opacity: 0.9,
    depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false; pts.visible = false;
  scene.add(pts);
  extra = { pts, pos, vel: new Float32Array(N * 3), life: new Float32Array(N), n: N, i: 0, active: 0 };
}
let beamOn = false, railOn = false;
function applyFx() {
  const f = ctx.fx;
  if (S.gfxBeamOn) {
    if (!beamOn) { fxOrig.beam.copy(f.beamMat.color); fxOrig.glow.copy(f.beamGlow.material.color); }
    const c = new THREE.Color(S.gfxBeamCol);
    f.beamMat.color.copy(c);
    const hsl = {}; c.getHSL(hsl, THREE.SRGBColorSpace);
    f.beamGlow.material.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), hsl.l * 0.75, THREE.SRGBColorSpace);
  } else if (beamOn) { f.beamMat.color.copy(fxOrig.beam); f.beamGlow.material.color.copy(fxOrig.glow); }
  beamOn = !!S.gfxBeamOn;
  if (S.gfxRailOn) {
    if (!railOn) fxOrig.rail = f.FX.railColor;
    f.FX.railColor = new THREE.Color(S.gfxRailCol).getHex();
  } else if (railOn) f.FX.railColor = fxOrig.rail;
  railOn = !!S.gfxRailOn;
  const pa = +S.gfxParticles;
  f.sparks.visible = pa > 0;
  f.sparks.material.size = fxOrig.sparkSize * (pa === 1 ? 0.75 : pa >= 3 ? 1.2 : 1);
}
function onHit(e) {
  if (!e) return;
  if (e.weapon === 'rail' && S.gfxShake && ctx.isLive()) shake = 1;
  if (+S.gfxParticles >= 3 && S.hitFx !== false && e.point && extra) {
    const n = e.weapon === 'rail' ? 18 : 3;
    const col = e.weapon === 'rail' ? new THREE.Color(ctx.fx.FX.railColor) : ctx.fx.beamMat.color;
    extra.pts.material.color.copy(col);
    for (let k = 0; k < n; k++) {
      const i = extra.i = (extra.i + 1) % extra.n;
      extra.pos[i * 3] = e.point.x; extra.pos[i * 3 + 1] = e.point.y; extra.pos[i * 3 + 2] = e.point.z;
      const sp = e.weapon === 'rail' ? 6 : 3;
      extra.vel[i * 3] = (Math.random() - 0.5) * sp; extra.vel[i * 3 + 1] = Math.random() * sp * 0.8; extra.vel[i * 3 + 2] = (Math.random() - 0.5) * sp;
      extra.life[i] = 0.25 + Math.random() * 0.25;
    }
    extra.active = 0.6;
  }
}
function updateExtra(dt) {
  if (!extra || extra.active <= 0) { if (extra) extra.pts.visible = false; return; }
  extra.active -= dt;
  extra.pts.visible = true;
  for (let i = 0; i < extra.n; i++) {
    if (extra.life[i] <= 0) { extra.pos[i * 3 + 1] = -999; continue; }
    extra.life[i] -= dt;
    extra.vel[i * 3 + 1] -= 14 * dt;
    extra.pos[i * 3] += extra.vel[i * 3] * dt; extra.pos[i * 3 + 1] += extra.vel[i * 3 + 1] * dt; extra.pos[i * 3 + 2] += extra.vel[i * 3 + 2] * dt;
  }
  extra.pts.geometry.attributes.position.needsUpdate = true;
}

let blob = null;
function makeBlob() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.4, depthWrite: false, color: 0x000000,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.visible = false; m.name = 'gfxBotBlob';
  scene.add(m);
  return m;
}
function updateBlob(dt) {
  const bm = ctx.botModel && ctx.botModel();
  const bot = ctx.bot;
  const want = eff.shadows() && bm && bm.g.visible && bot && bot.alive !== false;
  if (!want) { if (blob) blob.visible = false; return; }
  if (!blob) blob = makeBlob();
  const target = bot.onGround ? 0.4 : 0;
  const m = blob.material;
  m.opacity += (target - m.opacity) * Math.min(1, dt * 12);
  blob.visible = m.opacity > 0.02;
  if (bot.onGround) blob.position.set(bot.pos.x, bot.pos.y + 0.02, bot.pos.z);
}

let shake = 0;
function onFrame(dt, now, state) {
  updateBlob(dt);
  if (sky.visible) sky.position.copy(camera.position);
  applyEnemy(false);
  if (S.gfxBeamOn || S.gfxRailOn) applyFx(); // gun skins may change colors; keep the override
  updateExtra(dt);
  if (shake > 0 && ctx.isLive()) {
    const a = shake * shake;
    camera.position.x += (Math.random() - 0.5) * 0.07 * a;
    camera.position.y += (Math.random() - 0.5) * 0.07 * a;
    camera.rotation.z += (Math.random() - 0.5) * 0.02 * a;
    shake = Math.max(0, shake - dt * 7);
  } else shake = 0;
}

// ------------------------------------------------------------------ render entry
// Frame pacing (VSync / FPS limit) and the FPS counter live in the core loop
// (game.js scheduleFrame). This module renders every frame it is asked to and
// never skips or delays frames.
function renderFrame() { renderScene(); }

// ------------------------------------------------------------------ post-processing
const post = {
  ok: true, dirty: true, scene: null, cam: null, quad: null,
  rt: null, bloomA: null, bloomB: null, w: 0, h: 0, key: '',
  final: null, bright: null, blur: null, halfFloat: false, checked: false,
};
const FS_VERT = 'varying vec2 vUv;\nvoid main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
function setupPost() {
  try {
    post.scene = new THREE.Scene();
    post.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    post.quad = new THREE.Mesh(g, null);
    post.quad.frustumCulled = false;
    post.scene.add(post.quad);
    const ext = renderer.extensions;
    post.halfFloat = !!(ext && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float')));

    post.bright = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, texel: { value: new THREE.Vector2() }, thr: { value: 0.5 }, knee: { value: 0.2 } },
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tSrc; uniform vec2 texel; uniform float thr; uniform float knee;
        varying vec2 vUv;
        void main() {
          // 4 bilinear taps = a 4x4 box of source texels
          vec3 c = texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb
                 + texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
          c *= 0.25;
          float br = max(c.r, max(c.g, c.b));
          float s = clamp(br - thr + knee, 0.0, 2.0 * knee);
          s = s * s / (4.0 * knee + 1e-4);
          float w = max(s, br - thr) / max(br, 1e-4);
          gl_FragColor = vec4(c * w, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    post.blur = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tSrc; uniform vec2 dir;
        varying vec2 vUv;
        void main() {
          // 9-tap gaussian folded into 5 bilinear fetches
          vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270;
          c += (texture2D(tSrc, vUv + dir * 1.3846154).rgb + texture2D(tSrc, vUv - dir * 1.3846154).rgb) * 0.3162162;
          c += (texture2D(tSrc, vUv + dir * 3.2307692).rgb + texture2D(tSrc, vUv - dir * 3.2307692).rgb) * 0.0702703;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    post.mb = new THREE.ShaderMaterial({
      uniforms: {
        tSrc: { value: null }, tDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
        uMBMax: { value: 0.05 }, uSpan: { value: 1 }, uNF: { value: new THREE.Vector2(0.05, 500) },
      },
      defines: { MB_TAPS: '5' },
      vertexShader: FS_VERT,
      fragmentShader: MB_FRAG,
      depthTest: false, depthWrite: false,
    });
    post.final = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null }, tBloom: { value: null }, texel: { value: new THREE.Vector2() },
        uBloom: { value: 0 }, uExposure: { value: 1 }, uContrast: { value: 1 }, uSat: { value: 1 }, uGamma: { value: 1 },
        uWB: { value: new THREE.Vector3(1, 1, 1) }, uVig: { value: 0 }, uSharp: { value: 0 }, uCA: { value: 0 },
        uGrain: { value: 0 }, uTime: { value: 0 },
      },
      vertexShader: FS_VERT,
      fragmentShader: FINAL_FRAG,
      depthTest: false, depthWrite: false,
    });
  } catch (e) {
    console.warn('[graphics] post-processing unavailable', e);
    post.ok = false;
  }
}

// Camera motion blur, two passes. Each pass takes MB_TAPS evenly spaced box
// samples along the screen-space motion; the second pass covers the gaps the
// first one left (span / MB_TAPS), so the streak gets MB_TAPS^2 samples: smooth,
// solid streaks with no ghost copies and no noise. Pixels closer than 0.9 m (the
// gun) are never blurred and never smeared into the background.
const MB_FRAG = `
uniform sampler2D tSrc; uniform sampler2D tDepth; uniform mat4 uInvVP; uniform mat4 uPrevVP;
uniform float uMBMax, uSpan; uniform vec2 uNF;
varying vec2 vUv;
float linDepth(float z) { float n = uNF.x, f = uNF.y; return 2.0 * n * f / (f + n - (z * 2.0 - 1.0) * (f - n)); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(tSrc, px, 0).rgb;
  float dz = min(texelFetch(tDepth, px, 0).r, 0.99999);
  if (linDepth(dz) > 0.9) {
    vec4 wp = uInvVP * vec4(vUv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0); wp /= wp.w;
    vec4 pc = uPrevVP * wp;
    if (pc.w > 0.0) {
      vec2 v = vUv - (pc.xy / pc.w * 0.5 + 0.5);
      float L = length(v);
      if (L > uMBMax) v *= uMBMax / L;
      v *= uSpan;
      if (length(v * vec2(textureSize(tSrc, 0))) > 0.75) {
        vec3 acc = vec3(0.0); float ws = 0.0;
        for (int i = 0; i < MB_TAPS; i++) {
          vec2 su = vUv + v * ((float(i) + 0.5) / float(MB_TAPS) - 0.5);
          float w = step(0.9, linDepth(texture2D(tDepth, su).r));
          acc += texture2D(tSrc, su).rgb * w; ws += w;
        }
        if (ws > 0.5) c = acc / ws;
      }
    }
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const FINAL_FRAG = `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform vec2 texel;
uniform float uBloom, uExposure, uContrast, uSat, uGamma, uVig, uSharp, uCA, uGrain, uTime;
uniform vec3 uWB;
varying vec2 vUv;
#define TS(p) texture2D(tScene, p).rgb
#define TF(o) texelFetch(tScene, clamp(px + o, ivec2(0), pmax), 0).rgb
float lumaOf(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// linear -> sRGB with square roots instead of pow (much cheaper on software GL),
// a least-squares fit that stays within ~0.3% of the exact curve
vec3 linToSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  vec3 s1 = sqrt(c), s2 = sqrt(s1), s3 = sqrt(s2);
  return max(0.6620027 * s1 + 0.6841221 * s2 - 0.3235836 * s3 - 0.0225411 * c, 0.0);
}
float grainHash(vec2 p) { p = fract(p * vec2(0.1373, 0.1871)); p += dot(p, p + 23.17); return fract(p.x * p.y * 95.43); }
void main() {
  vec2 uv = vUv;
  ivec2 px = ivec2(gl_FragCoord.xy), pmax = textureSize(tScene, 0) - 1;
  vec3 c = TF(ivec2(0));
#if defined(EDGE_AA) || defined(SHARPEN)
  // unfiltered neighbour reads (the scene target is exactly screen sized)
  vec3 cn = TF(ivec2(0, 1)), cs = TF(ivec2(0, -1)), ce = TF(ivec2(1, 0)), cw = TF(ivec2(-1, 0));
#endif
#ifdef EDGE_AA
  {
    // edge-directed smoothing: the local edge direction comes from the luma
    // gradient of the 4 neighbours; two extra samples are taken along the edge
    // (never across it) and blended in where the local contrast is high
    float lc = lumaOf(c), ln = lumaOf(cn), ls = lumaOf(cs), le = lumaOf(ce), lw = lumaOf(cw);
    float lo = min(lc, min(min(ln, ls), min(le, lw)));
    float hi = max(lc, max(max(ln, ls), max(le, lw)));
    float range = hi - lo;
    vec2 edge = vec2(ls - ln, le - lw);
    float len = length(edge);
    if (range > max(0.035, hi * 0.11) && len > 1e-4) {
      edge /= len;
      // near-horizontal / near-vertical edges have the longest stair steps
      float reach = mix(0.9, 2.2, smoothstep(0.75, 0.98, max(abs(edge.x), abs(edge.y))));
      vec2 d = edge * texel * reach;
      vec3 r = (TS(uv + d) + TS(uv - d)) * 0.5;
      float lr = lumaOf(r);
      float ok = step(lo, lr) * step(lr, hi);
      float sub = clamp(abs((ln + ls + le + lw) * 0.25 - lc) / range, 0.0, 1.0);
      c = mix(c, r, ok * (0.45 + 0.4 * sub));
    }
  }
#endif
#ifdef SHARPEN
  c = max(c + (4.0 * c - (cn + cs + ce + cw)) * uSharp * 0.25, 0.0);
#endif
#ifdef CHROMA
  {
    vec2 off = (uv - 0.5) * uCA * 0.014;
    c.r = mix(c.r, TS(uv + off).r, 0.85);
    c.b = mix(c.b, TS(uv - off).b, 0.85);
  }
#endif
#ifdef BLOOM
  c += texture2D(tBloom, uv).rgb * uBloom;
#endif
  c *= uExposure * uWB;
#ifdef HDR
  { vec3 x = max(c - 0.75, 0.0); c = min(c, vec3(0.75)) + x / (1.0 + x * 4.0); }
#endif
  float l = lumaOf(c);
  c = max(mix(vec3(l), c, uSat), 0.0);
#ifdef VIGNETTE
  {
    vec2 q = (uv - 0.5) * vec2(1.0, 0.8);
    c *= 1.0 - uVig * smoothstep(0.2, 0.75, length(q));
  }
#endif
  c = linToSrgb(c);
  c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
#ifdef GAMMA
  c = pow(c, vec3(1.0 / uGamma));
#endif
  float n = grainHash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0);
#ifdef GRAIN
  c += (n - 0.5) * uGrain * (1.0 - 0.6 * c);
#endif
  c += (n - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

function postActive() {
  if (!post.ok) return false;
  return +S.gfxMsaa > 0 || S.gfxFxaa || S.gfxMblur > 0.001 || S.gfxBloom || S.gfxHdr || S.gfxVig > 0.001 || S.gfxSharp > 0.001 ||
    S.gfxCA > 0.001 || S.gfxGrain > 0.001 || Math.abs(S.gfxBright - 1) > 0.001 || Math.abs(S.gfxContrast - 1) > 0.001 ||
    Math.abs(S.gfxSat - 1) > 0.001 || Math.abs(S.gfxGamma - 1) > 0.001 || Math.abs(S.gfxTemp) > 0.001 || Math.abs(S.gfxTint) > 0.001;
}
function disposeTargets() {
  if (post.rt && post.rt.depthTexture) post.rt.depthTexture.dispose();
  for (const k of ['rt', 'bloomA', 'bloomB', 'mbA', 'mbB']) if (post[k]) { post[k].dispose(); post[k] = null; }
}
const _sz = { x: 0, y: 0 }, _tk = [0, 0, 0, false, false, 0, false];
let _dbs = null;
function ensureTargets() {
  const v = renderer.getDrawingBufferSize(_dbs || (_dbs = new THREE.Vector2()));
  _sz.x = Math.max(1, v.x); _sz.y = Math.max(1, v.y);
  const maxS = renderer.capabilities.maxSamples || 0;
  const samples = Math.min(+S.gfxMsaa || 0, maxS);
  // half-float when available: more precision than 8 bit and, unlike an sRGB8
  // target, no encode/decode cost on software GL
  const hdr = post.halfFloat;
  const div = +S.gfxBloomRes === 2 ? 2 : 4;
  const bloom = !!S.gfxBloom;
  const mb = S.gfxMblur > 0.001;
  // allocation-free check for the common case (nothing changed)
  if (post.rt && !post.dirty && _tk[0] === _sz.x && _tk[1] === _sz.y && _tk[2] === samples && _tk[3] === hdr && _tk[4] === bloom && _tk[5] === div && _tk[6] === mb) return;
  _tk[0] = _sz.x; _tk[1] = _sz.y; _tk[2] = samples; _tk[3] = hdr; _tk[4] = bloom; _tk[5] = div; _tk[6] = mb;
  const key = _tk.join('|');
  if (key === post.key && post.rt && !post.dirty) return;
  post.dirty = false; post.key = key;
  disposeTargets();
  const opt = { depthBuffer: true, stencilBuffer: false, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  if (hdr) opt.type = THREE.HalfFloatType;
  else { opt.type = THREE.UnsignedByteType; opt.colorSpace = THREE.SRGBColorSpace; }
  // motion blur reads scene depth
  if (mb) { opt.depthTexture = new THREE.DepthTexture(_sz.x, _sz.y); opt.depthTexture.type = THREE.UnsignedIntType; }
  post.rt = new THREE.WebGLRenderTarget(_sz.x, _sz.y, opt);
  post.checked = false;
  if (mb) {
    const mo = { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, type: opt.type };
    if (opt.colorSpace) mo.colorSpace = opt.colorSpace;
    post.mbA = new THREE.WebGLRenderTarget(_sz.x, _sz.y, mo);
    post.mbB = new THREE.WebGLRenderTarget(_sz.x, _sz.y, mo);
  }
  if (S.gfxBloom) {
    const bw = Math.max(1, Math.ceil(_sz.x / div)), bh = Math.max(1, Math.ceil(_sz.y / div));
    const bo = { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
      type: post.halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType };
    post.bloomA = new THREE.WebGLRenderTarget(bw, bh, bo);
    post.bloomB = new THREE.WebGLRenderTarget(bw, bh, bo);
  }
  post.w = _sz.x; post.h = _sz.y;
}
let defineKey = '';
function updateFinalMaterial() {
  const f = post.final; if (!f) return;
  const d = {};
  if (S.gfxFxaa) d.EDGE_AA = '';
  if (S.gfxSharp > 0.001) d.SHARPEN = '';
  if (S.gfxCA > 0.001) d.CHROMA = '';
  if (S.gfxBloom) d.BLOOM = '';
  if (S.gfxHdr) d.HDR = '';
  if (S.gfxVig > 0.001) d.VIGNETTE = '';
  if (S.gfxGrain > 0.001) d.GRAIN = '';
  if (Math.abs(S.gfxGamma - 1) > 0.001) d.GAMMA = '';
  if (post.mb) {
    // quality setting -> taps per pass (total samples = taps^2): 16, 25, 36, 64
    const q = +S.gfxMblurQ || 8, taps = q >= 16 ? 8 : q >= 12 ? 6 : q >= 8 ? 5 : 4;
    if (post.mb.defines.MB_TAPS !== String(taps)) { post.mb.defines.MB_TAPS = String(taps); post.mb.needsUpdate = true; }
  }
  const k = Object.keys(d).map((n) => n + d[n]).join(',');
  if (k !== defineKey) { defineKey = k; f.defines = d; f.needsUpdate = true; }
  const u = f.uniforms;
  u.uBloom.value = S.gfxBloomInt; u.uExposure.value = S.gfxBright; u.uContrast.value = S.gfxContrast;
  u.uSat.value = S.gfxSat; u.uGamma.value = S.gfxGamma; u.uVig.value = S.gfxVig; u.uSharp.value = S.gfxSharp;
  u.uCA.value = S.gfxCA; u.uGrain.value = S.gfxGrain;
  const t = S.gfxTemp, g = S.gfxTint;
  const wb = new THREE.Vector3(1 + 0.14 * t, 1 - 0.12 * g, 1 - 0.14 * t);
  const wl = 0.2126 * wb.x + 0.7152 * wb.y + 0.0722 * wb.z;
  u.uWB.value.copy(wb.multiplyScalar(1 / wl));
  if (post.bright) {
    post.bright.uniforms.thr.value = S.gfxBloomThr;
    post.bright.uniforms.knee.value = Math.max(0.05, S.gfxBloomThr * 0.5);
  }
}
function fsPass(mat, target) {
  post.quad.material = mat;
  renderer.setRenderTarget(target);
  renderer.render(post.scene, post.cam);
}
// motion blur: rotation only, and only for fast turns. Slow tracking, gyro
// micro-corrections and running stay perfectly sharp; flicks and fast turns get
// clean streaks. Turn rates are smoothed over ~40 ms so uneven touch / gyro
// input steps don't make the blur flicker. The "previous" camera is a virtual
// camera rotated back by (turn rate x shutter); shutter = strength x 1/30 s.
const mbs = { prev: null, cur: null, cam: null, t: 0, yaw: 0, pitch: 0, pos: null, vy: 0, vp: 0, amt: 0, valid: false };
function wrapAng(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
const smooth01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function trackCamera() {
  if (!mbs.prev) { mbs.prev = new THREE.Matrix4(); mbs.cur = new THREE.Matrix4(); mbs.pos = new THREE.Vector3(); mbs.cam = new THREE.Object3D(); }
  const now = ctx.clock();
  const dt = mbs.t ? Math.min(0.1, (now - mbs.t) / 1000) : 0;
  mbs.t = now;
  camera.updateMatrixWorld();
  mbs.cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const yaw = camera.rotation.y, pitch = camera.rotation.x, pos = camera.position;
  const playing = ctx.isLive();
  if (!mbs.valid || !playing || dt <= 0 || pos.distanceTo(mbs.pos) > 2.5) {
    mbs.vy = mbs.vp = 0;
  } else {
    const k = 1 - Math.exp(-dt / 0.04);
    mbs.vy += (wrapAng(yaw - mbs.yaw) / dt - mbs.vy) * k;
    mbs.vp += ((pitch - mbs.pitch) / dt - mbs.vp) * k;
  }
  mbs.yaw = yaw; mbs.pitch = pitch; mbs.pos.copy(pos);
  // blur fades in between ~85 and ~260 degrees per second of turning
  const w = Math.hypot(mbs.vy, mbs.vp);
  mbs.amt = smooth01(1.5, 4.5, w);
  const sh = S.gfxMblur * (1 / 30) * mbs.amt;
  const c = mbs.cam;
  c.rotation.order = camera.rotation.order;
  c.rotation.set(pitch - mbs.vp * sh, yaw - mbs.vy * sh, camera.rotation.z);
  c.position.copy(pos);
  c.updateMatrixWorld(true);
  mbs.prev.copy(c.matrixWorld).invert().premultiply(camera.projectionMatrix);
  mbs.valid = true;
}
function renderScene() {
  if (S.gfxMblur > 0.001) trackCamera(); else mbs.valid = false;
  renderScenePost();
}
function renderScenePost() {
  if (!postActive()) { renderer.render(scene, camera); return; }
  const prevAuto = renderer.autoClear;
  try {
    ensureTargets();
    renderer.setRenderTarget(post.rt);
    renderer.render(scene, camera);
    if (!post.checked) {
      post.checked = true;
      const gl = renderer.getContext();
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('render target incomplete');
    }
    renderer.autoClear = false;
    let src = post.rt.texture;
    if (S.gfxMblur > 0.001 && post.rt.depthTexture && post.mbA && mbs.amt > 0.001) {
      const m = post.mb.uniforms;
      m.tDepth.value = post.rt.depthTexture;
      m.uInvVP.value.copy(mbs.cur).invert();
      m.uPrevVP.value.copy(mbs.prev);
      m.uNF.value.set(camera.near, camera.far);
      m.uMBMax.value = 0.03 + 0.07 * S.gfxMblur;
      m.tSrc.value = src; m.uSpan.value = 1; fsPass(post.mb, post.mbA);
      m.tSrc.value = post.mbA.texture; m.uSpan.value = 1 / +post.mb.defines.MB_TAPS; fsPass(post.mb, post.mbB);
      src = post.mbB.texture;
    }
    if (S.gfxBloom && post.bloomA) {
      post.bright.uniforms.tSrc.value = src;
      post.bright.uniforms.texel.value.set(1 / post.w, 1 / post.h);
      fsPass(post.bright, post.bloomA);
      const bw = post.bloomA.width, bh = post.bloomA.height;
      const iters = +S.gfxBloomRes === 2 ? 2 : 1;
      for (let i = 0; i < iters; i++) {
        const r = S.gfxBloomRad * (1 + i);
        post.blur.uniforms.tSrc.value = post.bloomA.texture; post.blur.uniforms.dir.value.set(r / bw, 0);
        fsPass(post.blur, post.bloomB);
        post.blur.uniforms.tSrc.value = post.bloomB.texture; post.blur.uniforms.dir.value.set(0, r / bh);
        fsPass(post.blur, post.bloomA);
      }
    }
    const u = post.final.uniforms;
    u.tScene.value = src;
    u.tBloom.value = post.bloomA ? post.bloomA.texture : null;
    u.texel.value.set(1 / post.w, 1 / post.h);
    u.uTime.value = performance.now() / 1000;
    fsPass(post.final, null);
  } catch (e) {
    console.warn('[graphics] post-processing failed, falling back to direct rendering', e);
    post.ok = false;
    disposeTargets();
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  } finally {
    renderer.autoClear = prevAuto;
  }
}

// ------------------------------------------------------------------ apply
function applyFpsDisplay() {
  const fpsEl = document.getElementById("fps");
  if (fpsEl) fpsEl.style.display = S.gfxShowFps ? "" : "none";
}
function applyAll() {
  applyMaterials();
  applyLights();
  applyAtmosphere();
  applyShadows(false);
  applyEdges();
  applyEnemy(true);
  applyFx();
  updateFinalMaterial();
  applyFpsDisplay();
}

function applyPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  const resChanged = p.res !== S.res;
  const envChanged = p.envDetail !== S.envDetail;
  const flatChanged = !!p.gfxFlat !== !!S.gfxFlat;
  Object.assign(S, p);
  S.gfxPreset = name;
  ctx.saveSettings();
  if (resChanged) { ctx.resize(); syncCoreRes(); }
  applyAll();
  syncUI();
  ctx.emit('setting', 'gfxPreset', name);
  // the clean look swaps world materials at build time: rebuild (this also picks
  // up a new detail level); otherwise rooftops.js rebuilds on the detail change
  if (flatChanged) { if (ctx.rebuildMap) ctx.rebuildMap(); }
  else if (envChanged) ctx.emit('setting', 'envDetail', S.envDetail);
}
function markCustomIfDiffers() {
  const p = PRESETS[S.gfxPreset];
  if (!p) return;
  for (const k of PRESET_KEYS) if (p[k] !== S[k]) { S.gfxPreset = 'custom'; ctx.saveSettings(); return; }
}
function syncCoreRes() {
  const el = document.getElementById('sRes');
  if (!el) return;
  el.value = S.res;
  const o = el.parentElement && el.parentElement.querySelector('output');
  if (o) o.textContent = S.res;
}
function resetGraphics() {
  for (const k in PREF_DEFAULTS) S[k] = PREF_DEFAULTS[k];
  applyPreset('medium');
}

// ------------------------------------------------------------------ UI
let root = null;
function buildUI() {
  root = ctx.ui.tab('tGfx');
  if (!root) return;
  const range = (k, label, min, max, step) =>
    `<label>${label} <input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}"><output></output></label>`;
  const check = (k, label) => `<label>${label} <input type="checkbox" data-k="${k}"></label>`;
  const select = (k, label, opts, num) =>
    `<label>${label} <select data-k="${k}"${num ? ' data-num' : ''}>${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`;
  const color = (k, label, onKey) =>
    `<label>${label} <span class="gfxPair">${onKey ? `<input type="checkbox" data-k="${onKey}">` : ''}<input type="color" data-k="${k}"${onKey ? ` data-on="${onKey}"` : ''}></span></label>`;
  root.innerHTML = `
    <div class="gfxTop">
      <div class="row gfxPresets">
        ${['clean', 'potato', 'low', 'medium', 'high', 'ultra', 'custom'].map((p) => `<button data-preset="${p}">${p.toUpperCase()}</button>`).join('')}
      </div>
      <div class="gfxInfo"><span id="gfxPresetInfo"></span><button id="gfxPeek" class="gfxPeek">HOLD TO PREVIEW</button></div>
    </div>
    <div class="settings gfxSettings">
      <p class="label full">Frame rate</p>
      <label>VSync <input type="checkbox" id="gfxVsync"></label>
      <label>FPS limit <span class="gfxPair"><select id="gfxFpsLimit">${FPS_CHOICES.map((v) => `<option value="${v}">${v ? v : 'Unlimited'}</option>`).join('')}<option value="75" data-custom>Custom</option></select><input type="number" id="gfxFpsCustom" class="gfxNum" min="${FPS_MIN}" max="${FPS_MAX}" step="1" inputmode="numeric"></span></label>
      <p class="gfxHint full">VSync off = render as fast as the device allows; on = match the display refresh. The FPS limit works with both (Unlimited = no cap).</p>
      ${check('gfxShowFps', 'Show FPS counter')}
      ${ctx.native && ctx.native.glStart ? '<label>Engine <select id="gfxEngine"><option value="native">Native (fastest)</option><option value="web">Web</option></select></label><p class="gfxHint full" id="gfxEngineInfo"></p>' : ''}
      <button id="gfxBench" class="gfxReset">SPEED TEST</button>
      <p class="gfxHint full" id="gfxBenchOut">Measures the real frame rate with your settings, without VSync or a limit.</p>

      <p class="label full">Performance</p>
      <label>Render scale <input type="range" id="gfxRes" min="0.5" max="1.5" step="0.05"><output></output></label>
      ${check('dynRes', 'Dynamic resolution')}
      <p class="gfxHint full">Lowers the render scale (down to 60%) only while the frame rate is below your display's refresh rate, and raises it again when there is headroom.</p>
      <label>Environment detail <select id="gfxEnv"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option></select></label>
      ${select('gfxMsaa', 'MSAA', [[0, 'Off'], [2, '2x'], [4, '4x']], true)}
      ${check('gfxFxaa', 'Edge smoothing (FXAA)')}
      ${check('gfxHdr', 'HDR highlight roll-off')}

      <p class="label full">Motion blur</p>
      ${range('gfxMblur', 'Motion blur', 0, 1, 0.05)}
      ${select('gfxMblurQ', 'Motion blur quality', [[6, 'Fast (6 samples)'], [8, 'Normal (8)'], [12, 'Smooth (12)'], [16, 'Ultra (16)']], true)}
      <p class="gfxHint full">Camera blur on fast turns and movement, the same length at any frame rate. Costs nothing while you hold still.</p>

      <p class="label full">Bloom and lens</p>
      ${check('gfxBloom', 'Bloom')}
      ${select('gfxBloomRes', 'Bloom quality', [[4, 'Fast (1/4)'], [2, 'Smooth (1/2)']], true)}
      ${range('gfxBloomInt', 'Bloom intensity', 0, 2, 0.05)}
      ${range('gfxBloomThr', 'Bloom threshold', 0.1, 1, 0.02)}
      ${range('gfxBloomRad', 'Bloom radius', 0.5, 3, 0.1)}
      ${range('gfxVig', 'Vignette', 0, 1, 0.02)}
      ${range('gfxSharp', 'Sharpen', 0, 1, 0.05)}
      ${range('gfxCA', 'Chromatic aberration', 0, 1, 0.05)}
      ${range('gfxGrain', 'Film grain', 0, 0.3, 0.01)}

      <p class="label full">Color grading</p>
      ${range('gfxBright', 'Brightness', 0.5, 1.8, 0.02)}
      ${range('gfxContrast', 'Contrast', 0.6, 1.6, 0.02)}
      ${range('gfxSat', 'Saturation', 0, 2, 0.02)}
      ${range('gfxGamma', 'Gamma', 0.6, 1.8, 0.02)}
      ${range('gfxTemp', 'Temperature', -1, 1, 0.02)}
      ${range('gfxTint', 'Tint (green / magenta)', -1, 1, 0.02)}

      <p class="label full">Lighting and shadows</p>
      ${check('gfxShadows', 'Sun shadows')}
      ${select('gfxShadowRes', 'Shadow resolution', [[512, 'Low (512)'], [1024, 'Medium (1024)'], [2048, 'High (2048)']], true)}
      ${select('gfxShadowType', 'Shadow filter', [['basic', 'Hard (fast)'], ['pcf', 'Soft (PCF)']])}
      ${range('gfxSun', 'Sun intensity', 0, 3, 0.05)}
      ${range('gfxAmb', 'Ambient intensity', 0, 3, 0.05)}
      ${range('gfxSunEl', 'Sun height', 10, 85, 1)}
      ${range('gfxSunAz', 'Sun direction', 0, 360, 5)}
      ${range('gfxWorld', 'World brightness', 0.5, 1.6, 0.02)}
      ${check('gfxAo', 'Ambient occlusion')}

      <p class="label full">Fog and sky</p>
      ${check('gfxFog', 'Fog')}
      ${range('gfxFogDen', 'Fog density', 0.25, 3, 0.05)}
      ${color('gfxFogCol', 'Fog color override', 'gfxFogColOn')}
      ${select('gfxSky', 'Sky', [['map', 'Map default (flat)'], ['auto', 'Gradient (auto)'], ['custom', 'Gradient (custom)']])}
      ${color('gfxSkyTop', 'Sky top color')}
      ${color('gfxSkyHor', 'Sky horizon color')}
      ${check('gfxStars', 'Stars on dark skies')}

      <p class="label full">World look</p>
      ${check('gfxTex', 'Procedural textures')}
      ${select('gfxAniso', 'Texture filtering', [[1, 'Bilinear'], [2, '2x aniso'], [4, '4x aniso'], [8, '8x aniso'], [16, '16x aniso']], true)}
      ${check('gfxFlat', 'Clean flat world (competitive)')}
      ${check('gfxEdges', 'Edge outlines')}

      <p class="label full">Enemy visibility</p>
      ${color('gfxEnemyCol', 'Enemy color', 'gfxEnemyOn')}
      ${check('gfxEnemyGlow', 'Enemy glow')}
      ${check('gfxXray', 'See-through silhouette')}

      <p class="label full">Effects</p>
      ${select('gfxParticles', 'Particles', [[0, 'Off'], [1, 'Low'], [2, 'Normal'], [3, 'High']], true)}
      ${check('gfxShake', 'Screen shake on rail hit')}
      ${color('gfxBeamCol', 'Beam color', 'gfxBeamOn')}
      ${color('gfxRailCol', 'Rail trail color', 'gfxRailOn')}

      <button id="gfxReset" class="gfxReset">RESET GRAPHICS</button>
    </div>`;

  root.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.preset === 'custom') { S.gfxPreset = 'custom'; ctx.saveSettings(); syncUI(); return; }
    applyPreset(b.dataset.preset);
  }));
  root.querySelector('#gfxReset').addEventListener('click', () => { resetGraphics(); ctx.ui.toast('Graphics reset to Medium'); });

  // render scale mirrors core's S.res (bindSetting resizes for us)
  const resEl = root.querySelector('#gfxRes');
  ctx.ui.bindSetting(resEl, 'res', 'num', () => { syncCoreRes(); markCustomIfDiffers(); syncPresetButtons(); });

  // frame pacing: core keys, personal preferences (presets never touch them)
  ctx.ui.bindSetting(root.querySelector('#gfxVsync'), 'vsync', 'bool');
  const limSel = root.querySelector('#gfxFpsLimit'), limNum = root.querySelector('#gfxFpsCustom');
  const customOpt = limSel.querySelector('[data-custom]');
  customOpt.value = String(clampFps(S.gfxFpsCustom));
  ctx.ui.bindSetting(limSel, 'fpsLimit', 'num', (v) => {
    if (limSel.selectedOptions[0] === customOpt) { S.fpsLimit = clampFps(S.gfxFpsCustom); ctx.saveSettings(); }
    syncFrameUI();
  });
  ctx.ui.bindSetting(limNum, 'fpsLimit', 'num', () => {
    const v = clampFps(S.fpsLimit);
    S.fpsLimit = v;
    if (v) { S.gfxFpsCustom = v; customOpt.value = String(v); }
    ctx.saveSettings();
  });
  limNum.addEventListener('change', syncFrameUI);
  const eng = root.querySelector('#gfxEngine');
  if (eng) {
    eng.value = S.engine === 'web' ? 'web' : 'native';
    root.querySelector('#gfxEngineInfo').textContent = ctx.nativeGL ? 'Running on the native engine: same picture, drawn directly by the phone’s GPU.'
      : S.engineError ? 'The native engine stopped with: ' + S.engineError + '. Using the web engine. Choose Native to try again.'
      : S.engine === 'web' ? 'Running on the web engine.' : 'The native engine did not start on this phone, using the web engine.';
    eng.addEventListener('change', () => {
      S.engine = eng.value; S.engineError = ''; ctx.saveSettings();
      if (eng.value === 'native' && ctx.native.glReset) ctx.native.glReset();
      location.reload();
    });
  }
  // environment detail: core key, rooftops.js rebuilds the map on the 'setting' event
  ctx.ui.bindSetting(root.querySelector('#gfxEnv'), 'envDetail', 'str', () => { markCustomIfDiffers(); syncPresetButtons(); });

  root.querySelectorAll('[data-k]').forEach((el) => {
    const k = el.dataset.k;
    const kind = el.type === 'checkbox' ? 'bool' : (el.type === 'range' || 'num' in el.dataset) ? 'num' : 'str';
    el.addEventListener('input', () => {
      S[k] = kind === 'bool' ? el.checked : kind === 'num' ? parseFloat(el.value) : el.value;
      if (el.dataset.on) S[el.dataset.on] = true; // picking a color enables its override
      if (k === 'gfxSkyTop' || k === 'gfxSkyHor') S.gfxSky = 'custom';
      if (PRESET_KEYS.includes(k) || k === 'gfxSkyTop' || k === 'gfxSkyHor') markCustomIfDiffers();
      ctx.saveSettings();
      if (k === 'gfxFlat' && ctx.rebuildMap) ctx.rebuildMap();
      applyAll();
      syncUI();
      ctx.emit('setting', k, S[k]);
    });
  });

  // hold to hide the menu and look at the scene
  const peek = root.querySelector('#gfxPeek');
  const menu = document.getElementById('menu');
  const show = (v) => { if (menu) menu.classList.toggle('gfxPeeking', v); };
  peek.addEventListener('pointerdown', (e) => { e.preventDefault(); show(true); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) peek.addEventListener(ev, () => show(false));
  peek.addEventListener('contextmenu', (e) => e.preventDefault());

  syncUI();
}
function syncFrameUI() {
  if (!root) return;
  const vs = root.querySelector('#gfxVsync'), sel = root.querySelector('#gfxFpsLimit'), num = root.querySelector('#gfxFpsCustom');
  if (!vs || !sel || !num) return;
  vs.checked = !!S.vsync;
  const lim = clampFps(S.fpsLimit);
  const customOpt = sel.querySelector('[data-custom]');
  const isPreset = FPS_CHOICES.includes(lim) && !(sel.selectedOptions[0] === customOpt && document.activeElement === num);
  if (!isPreset) { S.gfxFpsCustom = lim; customOpt.value = String(lim); }
  else customOpt.value = String(clampFps(S.gfxFpsCustom) || 75);
  if (isPreset) sel.value = String(lim); else customOpt.selected = true;
  const custom = sel.selectedOptions[0] === customOpt;
  num.classList.toggle('hidden', !custom);
  if (document.activeElement !== num) num.value = custom ? lim : (clampFps(S.gfxFpsCustom) || 75);
}
function syncPresetButtons() {
  if (!root) return;
  root.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('sel', b.dataset.preset === S.gfxPreset));
  const info = root.querySelector('#gfxPresetInfo');
  if (info) info.textContent = PRESET_INFO[S.gfxPreset] || '';
}
function syncUI() {
  if (!root) return;
  root.querySelectorAll('[data-k]').forEach((el) => {
    const v = S[el.dataset.k];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
    const o = el.parentElement.querySelector('output');
    if (o) o.textContent = fmt(v);
  });
  const resEl = root.querySelector('#gfxRes');
  if (resEl) { resEl.value = S.res; const o = resEl.parentElement.querySelector('output'); if (o) o.textContent = fmt(S.res); }
  const envEl = root.querySelector('#gfxEnv');
  if (envEl) envEl.value = S.envDetail || 'medium';
  syncFrameUI();
  // dim options that the competitive mode overrides
  const f = flat();
  for (const k of ['gfxTex', 'gfxAo', 'gfxFog', 'gfxShadows', 'gfxSky', 'gfxSun', 'gfxAmb']) {
    const el = root.querySelector(`[data-k="${k}"]`);
    if (el) el.closest('label').classList.toggle('gfxOff', f);
  }
  // a rooftop theme draws its own sky: the gradient sky options don't apply there
  for (const k of ['gfxSkyTop', 'gfxSkyHor', 'gfxStars']) {
    const el = root.querySelector(`[data-k="${k}"]`);
    if (el) el.closest('label').classList.toggle('gfxOff', f || ownSky);
  }
  { const el = root.querySelector('[data-k="gfxSky"]'); if (el && ownSky) el.closest('label').classList.add('gfxOff'); }
  const bloomOff = !S.gfxBloom;
  for (const k of ['gfxBloomRes', 'gfxBloomInt', 'gfxBloomThr', 'gfxBloomRad']) {
    const el = root.querySelector(`[data-k="${k}"]`);
    if (el) el.closest('label').classList.toggle('gfxOff', bloomOff);
  }
  syncPresetButtons();
}
