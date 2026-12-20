// Environment art kit for rooftop maps. Owned by the environment artist. See ROOFTOPS.md.
//
//   buildCity(ctx, layout, opts) -> { update(dt, t), dispose() }
//
// Renders the gameplay layout (buildings, parapets, every collider solid, stairs,
// decor hints) as a cohesive futuristic megacity, plus atmosphere: sky dome,
// filler city blocks, distant skyline ring, glowing street level, haze, particles,
// flying traffic, aviation lights, an elevated train and animated machinery.
// Four themes keyed by layout.theme: neon (night), industrial (overcast dusk),
// gardens (golden hour), construction (hazy afternoon). Unknown -> neon.
//
// Performance: everything static is merged per material into spatial buckets
// (world / glow / glass / water / billboards / neon), all textures are procedural
// atlases generated once per page (rooftops/art/atlas.js), animation runs on the
// GPU from one time uniform; only fans, dishes, cranes and the train touch CPU
// matrices. Gameplay geometry is identical at every detail level.
//
// Far scenery (sky, skyline, street, fillers, cranes, train, particles) lives in a
// separate group under ctx.scene so the world group's bounds stay tight (graphics.js
// fits the shadow frustum to the world group).
import * as THREE from '../three.module.js';
import { theme, THEMES, DETAIL } from './art/themes.js';
import { Batch, geos } from './art/util.js';
import { makeShared, worldMaterial, glowMaterial, glassMaterial, waterMaterial, boardMaterial, neonMaterial } from './art/materials.js';
import { makeSky, makeSkyline, makeStreet, makeHaze, makeParticles, makeTraffic, makeBlinkers } from './art/sky.js';
import { palette, building, parapet, stairs, fillers, fillerBuilding } from './art/buildings.js';
import { prop } from './art/props.js';
import { decor, installBuilders, autoDecor, makeTrain } from './art/decor.js';

let LIVE = null;          // the active city (a same-map rebuild does not call dispose)
let hooked = null;        // ctx we registered our mapBuilt listener on
const DEFAULT_LIGHTS = { sky: 0xe4ebf3, ground: 0x44474c, sun: 0xfff8f0 };

function applyLights(ctx, T) {
  const L = ctx.lights; if (!L || !L.hemi) return;
  // the clean (flat) look uses neutral light, set by graphics.js
  const clean = !!(ctx.S && ctx.S.gfxFlat);
  if (!clean) {
    L.hemi.color.setHex(T.hemi[0]); L.hemi.groundColor.setHex(T.hemi[1]);
    if (L.sun) L.sun.color.setHex(T.sun);
  } else if (L.sun) L.sun.color.setHex(0xffffff);
  // graphics.js hooks (read once per rooftop build): intensity multipliers on the
  // user's preset values, and the theme's sun / moon direction
  const lt = T.light || {};
  L.hemi.userData.intensityScale = lt.hemi || 1;
  if (L.sun) { L.sun.userData.intensityScale = lt.sun || 1; L.sun.userData.themeDir = lt.dir || undefined; }
}

export function buildCity(ctx, layout, opts = {}) {
  if (LIVE) { try { LIVE.dispose(); } catch (e) { console.warn('cityart: dispose of previous city failed', e); } LIVE = null; }
  const themeKey = THEMES[layout.theme] ? layout.theme : 'neon';
  const T = theme(themeKey);
  const D = DETAIL[opts.detail] || DETAIL.medium;
  const X = opts.expanded || { buildings: [], parapets: [], solids: [], stairs: [] };
  const streetY = opts.streetY !== undefined ? opts.streetY : -60;
  const bounds = opts.bounds || { x0: -40, z0: -40, x1: 40, z1: 40 };
  const center = new THREE.Vector3((bounds.x0 + bounds.x1) / 2, 0, (bounds.z0 + bounds.z1) / 2);
  const rad = Math.hypot(bounds.x1 - bounds.x0, bounds.z1 - bounds.z0) / 2;

  const U = makeShared(T);
  { // bilinear (nearest-mip) atlas filtering below high detail: half the texel reads
    const at = U.uAtlas.value, mf = D.lvl >= 2 ? THREE.LinearMipmapLinearFilter : THREE.LinearMipmapNearestFilter;
    if (at.minFilter !== mf) { at.minFilter = mf; at.needsUpdate = true; }
  }
  const worldMat = worldMaterial(U, false, D.lvl < 1), worldFarMat = worldMaterial(U, true, D.lvl < 1), glowMat = glowMaterial(), glassMat = glassMaterial(U, D.lvl < 1), waterMat = waterMaterial(U, D.lvl < 1);
  const boardMat = boardMaterial(U, D.bbFlip), neonMat = neonMaterial(U);
  const mats = [worldMat, worldFarMat, glowMat, glassMat, waterMat, boardMat, neonMat];
  const disposeList = [];
  const far = new THREE.Group(); far.name = 'cityartFar'; far.userData.far = true;
  ctx.scene.add(far);
  const add = (o) => ctx.build.add(o);
  const addFar = (o) => far.add(o);

  // ---------------------------------------------------------------- build context
  const boards = { P: [], U: [], B: [], I: [], n: 0 };
  const neons = { P: [], U: [], N: [], F: [], I: [], n: 0 };
  const K = {
    ctx, T, D, themeKey, X, killY: layout.killY !== undefined ? layout.killY : -12, center, seed: 0,
    pal: palette(T), worldMat,
    W: new Batch('world', 40), FW: new Batch('world', 160), G: new Batch('basic', 60), FG: new Batch('basic', 200),
    GL: new Batch('glass', 0), WA: new Batch('basic', 0),
    fans: [], dishes: [], cranes: [], craneTips: [], blink: [], smoke: [], facades: [], fillerTops: [], adIdx: 0,
    disposeList, addFar,
    groundAt(x, z, yMax) {
      let g = streetY;
      for (const b of X.buildings) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.h <= yMax + 0.01) g = Math.max(g, b.h);
      for (const s of X.solids) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.y1 <= yMax + 0.01) g = Math.max(g, s.y1);
      return g;
    },
    nearestFace(x, y, z, r) {
      let best = null, bd = r;
      for (const s of X.solids.concat(X.parapets)) {
        if (s.y1 < y - 0.2 || s.y0 > y + 0.2) continue;
        const px = Math.max(s.x0, Math.min(x, s.x1)), pz = Math.max(s.z0, Math.min(z, s.z1));
        const dd = Math.hypot(px - x, pz - z);
        if (dd < bd && dd > 0.01) { bd = dd; best = [px, Math.min(y + 0.2, s.y1 - 0.05), pz]; }
      }
      return best;
    },
    buildingAt(x, z) { let best = null; for (const b of X.buildings) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && (!best || b.h > best.h)) best = b; return best; },
    hasDecorNear(kind, x, z, r) { return (layout.decor || []).some((d) => d.kind === kind && Math.abs(d.x - x) <= r && Math.abs(d.z - z) <= r); },
    onBillboardSolid(d) {
      return X.solids.some((s) => s.kind === 'billboard' && d.x >= s.x0 - 0.3 && d.x <= s.x1 + 0.3 && d.z >= s.z0 - 0.3 && d.z <= s.z1 + 0.3 && d.y >= s.y0 - 0.5 && d.y <= s.y1 + 0.5);
    },
    boardQuad(a, b, c, d, adA, adB, phase, bright) {
      const o = boards.n;
      boards.P.push(...a, ...b, ...c, ...d); boards.U.push(0, 0, 1, 0, 1, 1, 0, 1);
      for (let i = 0; i < 4; i++) boards.B.push(adA % 8, adB % 8, phase, bright);
      boards.I.push(o, o + 1, o + 2, o, o + 2, o + 3); boards.n += 4;
    },
    neonQuad(c, orient, idx, seed, inten) {
      const o = neons.n;
      const r = orient === 'v' ? [idx * 0.125, 0, 0.125, 0.5] : [(idx % 2) * 0.5, 1 - (Math.floor(idx / 2) * 128 + 128) / 1024, 0.5, 0.125];
      neons.P.push(...c[0], ...c[1], ...c[2], ...c[3]); neons.U.push(0, 0, 1, 0, 1, 1, 0, 1);
      for (let i = 0; i < 4; i++) { neons.N.push(...r); neons.F.push(seed, inten); }
      neons.I.push(o, o + 1, o + 2, o, o + 2, o + 3); neons.n += 4;
    },
  };
  installBuilders(K);

  // ---------------------------------------------------------------- gameplay geometry
  X.buildings.forEach((b, i) => building(K, b, i));
  X.parapets.forEach((p, i) => parapet(K, p, i));
  for (const s of X.stairs) stairs(K, s);
  X.solids.forEach((s, i) => { if (s.kind !== 'step') prop(K, s, i); });
  (layout.decor || []).forEach((d, i) => decor(K, d, i));
  // pool water fallback: pool roofs without a pool_water decor get water inside their pool_edge ring
  for (const b of X.buildings) {
    if (b.roof !== 'pool' || K.hasDecorNear('pool_water', (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Math.max(b.x1 - b.x0, b.z1 - b.z0))) continue;
    const edges = X.solids.filter((s) => s.kind === 'pool_edge' && s.x0 >= b.x0 - 0.1 && s.x1 <= b.x1 + 0.1 && s.z0 >= b.z0 - 0.1 && s.z1 <= b.z1 + 0.1);
    if (edges.length < 2) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const s of edges) { x0 = Math.min(x0, s.x0); z0 = Math.min(z0, s.z0); x1 = Math.max(x1, s.x1); z1 = Math.max(z1, s.z1); }
    K.WA.flat(x0 + 0.05, z0 + 0.05, x1 - 0.05, z1 - 0.05, b.h + 0.02, [1, 1, 1]);
  }

  // ---------------------------------------------------------------- surrounding city
  K.seed = Math.round(Math.abs(center.x * 13 + center.z * 7)) + themeKey.length * 101;
  const fl = fillers(K, bounds, X.buildings);
  fl.forEach((f, i) => fillerBuilding(K, f, i));
  autoDecor(K, X, layout);
  if (D.train) makeTrain(K, bounds);

  // ---------------------------------------------------------------- flush batches into meshes
  const put = (list, toFar, renderOrder) => {
    for (const m of list) {
      if (renderOrder) m.renderOrder = renderOrder;
      if (toFar) { m.userData.far = true; addFar(m); } else add(m);
      disposeList.push(m.geometry);
    }
  };
  put(K.W.build(worldMat), false);
  put(K.G.build(glowMat), false);
  put(K.GL.build(glassMat), false, 2);
  put(K.WA.build(waterMat), false);
  // far scenery after the playable world (opaque sort is renderOrder first): the
  // depth test then rejects whatever the near buildings already cover
  put(K.FW.build(worldFarMat), true, 1);
  put(K.FG.build(glowMat), true, 1);
  if (boards.n) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(boards.P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(boards.U, 2));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(boards.B, 4));
    g.setIndex(boards.I); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, boardMat); m.userData.dynamic = true; m.name = 'cityartBoards';
    add(m); disposeList.push(g);
  }
  if (neons.n) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(neons.P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(neons.U, 2));
    g.setAttribute('aN', new THREE.Float32BufferAttribute(neons.N, 4));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(neons.F, 2));
    g.setIndex(neons.I); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, neonMat); m.renderOrder = 4; m.userData.dynamic = true; m.name = 'cityartNeon';
    add(m); disposeList.push(g);
  }

  // ---------------------------------------------------------------- dynamic machinery (instanced, CPU-animated)
  const dummy = new THREE.Object3D();
  let fanMesh = null, dishMesh = null;
  if (K.fans.length) {
    const bb = new Batch('world', 0);
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3;
      bb.mesh(geos().box, new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0.5, 0, 0)).multiply(new THREE.Matrix4().makeRotationX(0.35)).multiply(new THREE.Matrix4().makeScale(0.95, 0.02, 0.26)), [0.2, 0.21, 0.23]);
    }
    bb.mesh(geos().cyl8, new THREE.Matrix4().makeScale(0.14, 0.06, 0.14), [0.3, 0.31, 0.33]);
    const fg = bb.build(worldMat)[0].geometry;
    const fm = new THREE.MeshLambertMaterial({ vertexColors: true }); fm.userData.noGfxTex = true; mats.push(fm);
    fanMesh = new THREE.InstancedMesh(fg, fm, K.fans.length);
    fanMesh.userData.dynamic = true; fanMesh.name = 'cityartFans'; fanMesh.frustumCulled = false;
    add(fanMesh); disposeList.push(fg);
  }
  if (K.dishes.length) {
    const dm = new THREE.MeshLambertMaterial({ color: 0xe2e4e6, side: THREE.DoubleSide }); dm.userData.noGfxTex = true; mats.push(dm);
    dishMesh = new THREE.InstancedMesh(geos().dish, dm, K.dishes.length);
    dishMesh.userData.dynamic = true; dishMesh.frustumCulled = false; dishMesh.name = 'cityartDishes';
    add(dishMesh);
  }

  // ---------------------------------------------------------------- atmosphere
  const sky = makeSky(T, U, D); addFar(sky); disposeList.push(sky.geometry); mats.push(sky.material);
  const sl = makeSkyline(T, U, D, center, rad + D.fillerRing, 777 + themeKey.length);
  sl.mesh.renderOrder = 2; addFar(sl.mesh); disposeList.push(sl.geo); mats.push(sl.mat);
  const street = makeStreet(T, U, center, streetY, D.street); street.renderOrder = 3; addFar(street); disposeList.push(street.geometry); mats.push(street.material);
  if (D.haze) { const hz = makeHaze(T, U, center, streetY + 22); addFar(hz); disposeList.push(hz.geometry); mats.push(hz.material); }
  const parts = makeParticles(T, U, D.particles, 99); if (parts) { addFar(parts); disposeList.push(parts.geometry); mats.push(parts.material); }
  const traffic = makeTraffic(T, U, D.traffic, center, rad + 30, 55); if (traffic) { addFar(traffic); disposeList.push(traffic.geometry); mats.push(traffic.material); }
  // aviation lights: props first, then skyline tops up to the budget
  const blinkList = K.blink.slice();
  for (const t of sl.tops) { if (blinkList.length >= D.blink) break; blinkList.push([t[0], t[1], t[2], 0xff2a2a, 0.4 + Math.abs(t[0] * 13 % 7) / 20, t[3] ? 7 : 4]); }
  const blinkers = makeBlinkers(U, blinkList);
  if (blinkers) { addFar(blinkers); disposeList.push(blinkers.geometry); mats.push(blinkers.material); }
  let smoke = null;
  if (K.smoke.length && D.lvl >= 1) { smoke = makeSmoke(U, K.smoke, T); addFar(smoke); disposeList.push(smoke.geometry); mats.push(smoke.material); }

  // ---------------------------------------------------------------- sky + lights
  ctx.build.setSky(T.fog, T.fogNear, T.fogFar, T.fog);
  applyLights(ctx, T);
  if (hooked !== ctx && ctx.on) {
    hooked = ctx;
    // maps.js restores its saved lights on mapBuilt (after we set ours): re-apply
    ctx.on('mapBuilt', (d) => { if (LIVE && d && d.name === LIVE.id) applyLights(ctx, LIVE.T); });
  }

  // ---------------------------------------------------------------- per-frame update
  const sunDir = new THREE.Vector3(), camPos = new THREE.Vector3();
  const pointMats = [parts, traffic, blinkers, smoke].filter(Boolean).map((p) => p.material);
  let fanA = 0;
  const update = (dt, t) => {
    U.uTime.value = t % 3600;
    const cam = ctx.camera;
    cam.getWorldPosition(camPos);
    sky.position.copy(camPos);
    const L = ctx.lights;
    if (L && L.sun) { sunDir.copy(L.sun.position).sub(L.sun.target.position); if (sunDir.lengthSq() > 1e-6) U.uSunDir.value.copy(sunDir.normalize()); }
    const scale = (ctx.renderer.domElement.height * 0.5) / Math.tan(THREE.MathUtils.degToRad(cam.fov * 0.5));
    for (const m of pointMats) m.uniforms.uScale.value = scale;
    if (fanMesh) {
      fanA += Math.min(dt, 0.1);
      K.fans.forEach((f, i) => {
        const a = fanA * f.speed;
        dummy.position.set(f.x, f.y, f.z);
        if (f.ax === 'y') dummy.rotation.set(0, a, 0); else dummy.rotation.set(Math.PI / 2, f.rot, a, 'YXZ');
        dummy.scale.set(f.r, f.r, f.r); dummy.updateMatrix();
        fanMesh.setMatrixAt(i, dummy.matrix);
      });
      fanMesh.instanceMatrix.needsUpdate = true;
    }
    if (dishMesh) {
      K.dishes.forEach((d, i) => {
        const a = t * d.speed;
        dummy.position.set(d.x + Math.sin(a) * d.off, d.y, d.z + Math.cos(a) * d.off);
        dummy.rotation.set(Math.PI / 2 - 0.25, a, 0, 'YXZ');
        dummy.scale.set(d.r, d.r, d.r); dummy.updateMatrix();
        dishMesh.setMatrixAt(i, dummy.matrix);
      });
      dishMesh.instanceMatrix.needsUpdate = true;
    }
    if (D.anim >= 1) for (const c of K.cranes) c.g.rotation.y = c.base + Math.sin(t * c.speed + c.ph) * c.amp;
    if (K.train) {
      const tr = K.train, span = tr.x1 - tr.x0 + tr.len;
      tr.g.position.x = tr.x0 + ((t * tr.speed) % span) - tr.len;
    }
  };

  const city = {
    id: opts.id, T,
    update,
    dispose() {
      if (far.parent) far.parent.remove(far);
      for (const g of disposeList) if (g && g.dispose) g.dispose();
      for (const m of mats) m.dispose();
      if (fanMesh) fanMesh.dispose();
      if (dishMesh) dishMesh.dispose();
      const Lt = ctx.lights;
      if (Lt && Lt.hemi) {
        Lt.hemi.color.setHex(DEFAULT_LIGHTS.sky); Lt.hemi.groundColor.setHex(DEFAULT_LIGHTS.ground); delete Lt.hemi.userData.intensityScale;
        if (Lt.sun) { Lt.sun.color.setHex(DEFAULT_LIGHTS.sun); delete Lt.sun.userData.intensityScale; delete Lt.sun.userData.themeDir; }
      }
      if (LIVE === city) LIVE = null;
    },
    stats: () => ({ tris: K.W.tris + K.FW.tris, fillers: fl.length, fans: K.fans.length, dishes: K.dishes.length, cranes: K.cranes.length, blink: blinkList.length, boards: boards.n / 4, neons: neons.n / 4 }),
  };
  LIVE = city;
  update(0, performance.now() / 1000);
  return city;
}

// smoke plumes from industrial stacks: large soft points rising and fading
function makeSmoke(U, stacks, T) {
  const per = 16, n = stacks.length * per;
  const P = new Float32Array(n * 3), A = new Float32Array(n);
  stacks.forEach((s, k) => { for (let i = 0; i < per; i++) { const j = k * per + i; P[j * 3] = s[0]; P[j * 3 + 1] = s[1]; P[j * 3 + 2] = s[2]; A[j] = i / per; } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aP', new THREE.BufferAttribute(A, 1));
  const c = new THREE.Color(T.fog).lerp(new THREE.Color(0x9a9590), 0.5);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uScale: { value: 400 }, uCol: { value: c } },
    vertexShader: `attribute float aP; uniform float uTime, uScale; varying float vA;
      void main() {
        float life = fract(uTime * 0.05 + aP);
        vec3 p = position + vec3(life * 22.0 + sin(aP * 40.0) * 2.0, life * 30.0, sin(aP * 23.0 + uTime * 0.1) * 3.0 * life);
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((3.0 + life * 14.0) * uScale / max(-mv.z, 1.0), 2.0, 160.0);
        vA = (1.0 - life) * smoothstep(0.0, 0.08, life) * 0.45;
      }`,
    fragmentShader: `uniform vec3 uCol; varying float vA;
      void main() { vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.25, 0.0, dot(q, q)) * vA; gl_FragColor = vec4(uCol, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  m.userData.noGfxTex = true;
  const p = new THREE.Points(g, m);
  p.frustumCulled = false; p.userData.dynamic = true; p.renderOrder = 4;
  return p;
}
