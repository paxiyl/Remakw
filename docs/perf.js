// perf module (rendering & performance engineer). See ROOFTOPS.md / CONTRACT.md.
//
// Runs LAST of all modules (its 'mapBuilt' handler sees the finished world,
// after graphics.js flagged shadows), and provides:
//   * an automatic static-geometry batcher: every static mesh of the map group
//     is merged with the others that share its material and vertex layout,
//     per spatial cell (so frustum culling keeps working), into one draw call.
//     Opt-outs: `userData.dynamic`, `userData.lod`, `userData.noMerge` on the
//     object or any ancestor, invisible objects, meshes with children,
//     instanced / skinned / morphed meshes, per-object render callbacks, and
//     custom shaders (onBeforeCompile / ShaderMaterial) unless the material is
//     a core world material or is marked `material.userData.mergeSafe = true`
//     (= its shader only uses world-space data, not object-space positions).
//   * distance visibility: `userData.lod = [near, far]` (visible while the
//     camera is within [near, far) metres of the object's bounds) and
//     `userData.far` backdrop pieces hidden once they are completely inside
//     the fog (they would be drawn in flat fog colour anyway).
//   * frees the previous map's geometry buffers (core never disposes them).
//   * a stats API: window.__aimyardPerf = { stats(), bench(seconds), ... }.
//
// Settings (personal, not touched by presets): perfBatch (auto-batching),
// perfCull (distance culling of far / LOD objects).

let THREE, ctx, renderer, scene, camera, S;

const CELL = 40;           // m, batch cell for normal objects (bigger = fewer calls, coarser culling)
const CELL_FAR = 72;       // m, batch cell for backdrop (userData.far) objects
const MAX_VERTS = 1 << 20; // per batch (split beyond that)

// ------------------------------------------------------------------ stats
const RING = 2048;
const st = {
  t: new Float64Array(RING),   // frame timestamps (ms, end of render)
  r: new Float32Array(RING),   // CPU time inside ctx.render (ms)
  n: 0,                        // frames recorded (total)
  calls: 0, tris: 0, points: 0, lines: 0,
};
let lastBatch = null;          // report of the last batching pass
const batchLog = {};           // map id -> report (for tests)

export function init(c) {
  ctx = c; THREE = c.THREE; renderer = c.renderer; scene = c.scene; camera = c.camera; S = c.S;
  ctx.addDefaults({ perfBatch: true, perfCull: true });

  // per-frame counters: renderer.info is reset once per frame instead of per
  // render() call, so post-processing passes don't hide the scene's numbers
  renderer.info.autoReset = false;
  const inner = ctx.render;
  ctx.render = function perfRender(dt) {
    const info = renderer.info;
    info.reset();
    const t0 = performance.now();
    inner(dt);
    const t1 = performance.now();
    const i = st.n++ % RING;
    st.t[i] = t1; st.r[i] = t1 - t0;
    st.calls = info.render.calls; st.tris = info.render.triangles; st.points = info.render.points; st.lines = info.render.lines;
  };

  ctx.on('mapBuilt', onMapBuilt);
  ctx.on('frame', onFrame);
  ctx.on('setting', (k) => { if (k === 'perfCull' && S.perfCull === false) for (const e of cullList) e.o.visible = e.vis0; });

  window.__aimyardPerf = {
    stats, bench, lastBatch: () => lastBatch, batchLog,
    // rebuild the current map with / without the batcher (tests)
    setBatching(v) { S.perfBatch = !!v; ctx.saveSettings(); ctx.rebuildMap(); },
    cullList: () => cullList.map((e) => ({ name: e.o.name, kind: e.kind, visible: e.o.visible })),
  };
}

function frameWindow(ms, maxFrames = RING) {
  const n = Math.min(st.n, RING, maxFrames + 1);
  if (n < 2) return null;
  const tEnd = st.t[(st.n - 1) % RING];
  const dts = [], rs = [];
  for (let k = 1; k < n; k++) {
    const i = (st.n - 1 - k) % RING, j = (st.n - k) % RING;
    if (tEnd - st.t[i] > ms) break;
    dts.push(st.t[j] - st.t[i]); rs.push(st.r[j]);
  }
  return dts.length ? { dts, rs } : null;
}
function summarize(w) {
  const info = renderer.info;
  const v = renderer.getDrawingBufferSize(new THREE.Vector2());
  const out = {
    fps: 0, frameMs: 0, frameP95: 0, frameP99: 0, frameMax: 0, renderMs: 0, renderMedMs: 0, frames: 0,
    calls: st.calls, triangles: st.tris, points: st.points, lines: st.lines,
    textures: info.memory.textures, geometries: info.memory.geometries, programs: info.programs ? info.programs.length : 0,
    pixelRatio: +renderer.getPixelRatio().toFixed(3), drawingBuffer: v.x + 'x' + v.y,
    vsync: !!S.vsync, fpsLimit: +S.fpsLimit || 0, preset: S.gfxPreset, envDetail: S.envDetail, map: ctx.getMapName(),
  };
  if (!w) return out;
  const d = w.dts.slice().sort((a, b) => a - b);
  const sum = w.dts.reduce((a, b) => a + b, 0);
  const q = (f) => +d[Math.min(d.length - 1, Math.floor(d.length * f))].toFixed(2);
  out.frames = w.dts.length;
  out.fps = +(w.dts.length / (sum / 1000)).toFixed(1);
  out.frameMs = +(sum / w.dts.length).toFixed(2);
  out.frameP95 = q(0.95); out.frameP99 = q(0.99); out.frameMax = +d[d.length - 1].toFixed(2);
  out.renderMs = +(w.rs.reduce((a, b) => a + b, 0) / w.rs.length).toFixed(3);
  { const r = w.rs.slice().sort((a, b) => a - b); out.renderMedMs = +r[Math.floor(r.length / 2)].toFixed(3); }
  return out;
}
// snapshot over the last second
function stats() { return summarize(frameWindow(1000)); }
// measure for `seconds` (default 3) from now; resolves with the same fields
function bench(seconds = 3) {
  const startN = st.n;
  return new Promise((resolve) => {
    setTimeout(() => resolve(summarize(frameWindow(seconds * 1000 + 50, st.n - startN - 1))), seconds * 1000);
  });
}

// ------------------------------------------------------------------ map hooks
let prevGroup = null;
let myGeos = [];
function onMapBuilt(d) {
  const group = d && d.group;
  // free the previous map's GPU buffers (anything not used by the new scene)
  try { disposeOld(group); } catch (e) { console.warn('[perf] dispose', e); }
  prevGroup = group || null;
  cullList = [];
  if (!group) return;
  // the map group plus backdrop groups an art kit keeps directly in the scene
  // (scene children flagged userData.far, e.g. the rooftop skyline / street)
  const roots = [group].concat(scene.children.filter((c) => c !== group && c.userData && c.userData.far));
  let rep = null;
  if (S.perfBatch !== false) {
    for (const r of roots) {
      try {
        const one = batchGroup(r);
        if (!rep) rep = one;
        else for (const k of ['meshesBefore', 'candidates', 'merged', 'batches', 'meshesAfter', 'failed', 'ms']) rep[k] = +(rep[k] + one[k]).toFixed(1);
        if (rep !== one) for (const k in one.skipped) rep.skipped[k] = (rep.skipped[k] || 0) + one.skipped[k];
      } catch (e) { console.warn('[perf] batching skipped', e); }
    }
    if (rep) rep.roots = roots.length;
  }
  lastBatch = rep;
  if (rep) batchLog[d.name] = rep;
  try { collectCull(roots); } catch (e) { console.warn('[perf] cull setup', e); cullList = []; }
  cullT = 0;
  // compile every material of the new map now (not when it first enters the
  // view while turning around, which would hitch mid-fight)
  if (S.perfPrecompile !== false) { try { renderer.compile(scene, camera); } catch (e) { console.warn('[perf] precompile', e); } }
}

function liveGeometries() {
  const live = new Set();
  scene.traverse((o) => { if (o.geometry) live.add(o.geometry); });
  return live;
}
function disposeOld(newGroup) {
  const old = prevGroup, mine = myGeos;
  myGeos = [];
  if (!old || old === newGroup) return;
  const live = liveGeometries();
  const seen = new Set();
  const drop = (g) => { if (g && g.isBufferGeometry && !live.has(g) && !seen.has(g)) { seen.add(g); g.dispose(); } };
  for (const g of mine) drop(g);
  old.traverse((o) => drop(o.geometry));
}

// ------------------------------------------------------------------ batching
function mergeableMaterial(m, worldSet) {
  if (!m || !m.isMaterial) return false;
  if (m.userData && m.userData.noMerge) return false;
  if (m.userData && m.userData.mergeSafe) return true;
  if (m.isShaderMaterial || m.isRawShaderMaterial) return false;
  // custom shader code may depend on object-space positions / the model matrix:
  // only the core world materials (world-space shading only) are known safe
  if (m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && !worldSet.has(m)) return false;
  return true;
}
const arrOf = (a) => (a.isInterleavedBufferAttribute ? a.data.array : a.array);
function attrSig(g) {
  return Object.keys(g.attributes).sort().map((n) => {
    const a = g.attributes[n];
    return n + ':' + a.itemSize + ':' + arrOf(a).constructor.name + ':' + (a.normalized ? 1 : 0);
  }).join(',');
}
function meshSkipReason(o, worldSet) {
  if (o.isInstancedMesh) return 'instanced';
  if (o.isSkinnedMesh || o.isBatchedMesh) return 'skinned';
  if (o.children.length) return 'has-children';
  const g = o.geometry, m = o.material;
  if (!g || !g.isBufferGeometry || !g.attributes.position) return 'geometry';
  if (Array.isArray(m)) return 'multi-material';
  if (!mergeableMaterial(m, worldSet)) return 'material';
  if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || o.onAfterRender !== THREE.Object3D.prototype.onAfterRender) return 'callbacks';
  if (Object.keys(g.morphAttributes || {}).length) return 'morph';
  const total = g.index ? g.index.count : g.attributes.position.count;
  if (g.drawRange.start !== 0 || (g.drawRange.count !== Infinity && g.drawRange.count < total)) return 'drawrange';
  if (g.attributes.position.itemSize !== 3) return 'geometry';
  for (const n of ['position', 'normal', 'tangent']) {
    const a = g.attributes[n];
    if (a && arrOf(a).constructor !== Float32Array) return 'quantized';
  }
  return null;
}

function batchGroup(group) {
  const t0 = performance.now();
  group.updateMatrixWorld(true);
  const worldSet = new Set(ctx.materials.values());
  const buckets = new Map();
  const rep = { map: ctx.getMapName(), meshesBefore: 0, candidates: 0, merged: 0, batches: 0, meshesAfter: 0, skipped: {}, failed: 0, ms: 0 };
  const skipAll = (o, why) => o.traverse((x) => { if (x.isMesh) { rep.meshesBefore++; rep.skipped[why] = (rep.skipped[why] || 0) + 1; } });
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const box = new THREE.Box3(), ctr = new THREE.Vector3(), size = new THREE.Vector3();

  const visit = (o, far) => {
    const ud = o.userData || {};
    if (o !== group && (ud.dynamic || ud.lod || ud.noMerge)) { skipAll(o, 'flagged'); return; }
    if (!o.visible) { skipAll(o, 'hidden'); return; }
    const isFar = far || !!ud.far;
    if (o !== group && o.isMesh) {
      const why = meshSkipReason(o, worldSet);
      if (why) { skipAll(o, why); return; } // its children stay with it
      rep.meshesBefore++;
      const g = o.geometry, m = o.material;
      if (!g.boundingBox) g.computeBoundingBox();
      box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      box.getCenter(ctr); box.getSize(size);
      const cs = isFar ? CELL_FAR : CELL;
      const big = Math.max(size.x, size.z) > cs * 1.5;
      const cell = big ? 'big' : Math.floor(ctr.x / cs) + ',' + Math.floor(ctr.z / cs);
      const key = [m.uuid, attrSig(g), o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, o.renderOrder, o.frustumCulled ? 1 : 0,
        o.layers.mask, isFar ? 'F' : '', cell].join('|');
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: m, parts: [], far: isFar, src: o }));
      b.parts.push(o);
      rep.candidates++;
      return;
    }
    for (const ch of o.children.slice()) visit(ch, isFar);
  };
  visit(group, false);

  const swaps = [];
  for (const b of buckets.values()) {
    if (b.parts.length < 2) continue;
    const chunks = [];
    let cur = [], nv = 0;
    for (const o of b.parts) {
      const c = o.geometry.attributes.position.count;
      if (cur.length && nv + c > MAX_VERTS) { chunks.push(cur); cur = []; nv = 0; }
      cur.push(o); nv += c;
    }
    if (cur.length) chunks.push(cur);
    for (const parts of chunks) {
      if (parts.length < 2) continue;
      try {
        const geo = mergeParts(parts, inv);
        const s = b.src;
        const mesh = new THREE.Mesh(geo, b.mat);
        mesh.name = 'perfBatch';
        mesh.castShadow = s.castShadow; mesh.receiveShadow = s.receiveShadow;
        mesh.renderOrder = s.renderOrder; mesh.frustumCulled = s.frustumCulled;
        mesh.layers.mask = s.layers.mask;
        mesh.userData.perfBatch = parts.length;
        if (b.far) mesh.userData.far = true;
        swaps.push({ mesh, parts });
      } catch (e) {
        rep.failed++;
        console.warn('[perf] batch failed, keeping originals', e);
      }
    }
  }
  // swap: originals leave the scene graph only for batches that were built
  const removedGeos = new Set();
  for (const { mesh, parts } of swaps) {
    for (const o of parts) { if (o.parent) o.parent.remove(o); removedGeos.add(o.geometry); }
    group.add(mesh);
    mesh.updateMatrixWorld(true);
    myGeos.push(mesh.geometry);
    rep.merged += parts.length; rep.batches++;
  }
  // free merged-away geometries nobody else uses (a disposed geometry that is
  // used again later is simply re-uploaded by three.js)
  if (removedGeos.size) {
    const live = liveGeometries();
    for (const g of removedGeos) if (!live.has(g)) g.dispose();
  }
  group.traverse((o) => { if (o.isMesh) rep.meshesAfter++; });
  rep.ms = +(performance.now() - t0).toFixed(1);
  return rep;
}

function mergeParts(parts, inv) {
  const first = parts[0].geometry;
  const names = Object.keys(first.attributes);
  let nv = 0, ni = 0;
  for (const o of parts) {
    const g = o.geometry;
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const out = {};
  for (const n of names) out[n] = new (arrOf(first.attributes[n]).constructor)(nv * first.attributes[n].itemSize);
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const mat = new THREE.Matrix4(), nmat = new THREE.Matrix3(), v = new THREE.Vector3();
  let vo = 0, io = 0;
  for (const o of parts) {
    const g = o.geometry;
    mat.multiplyMatrices(inv, o.matrixWorld);
    nmat.getNormalMatrix(mat);
    const flip = mat.determinant() < 0; // mirrored: reverse the winding
    const cnt = g.attributes.position.count;
    for (const n of names) {
      const a = g.attributes[n], dst = out[n], isz = a.itemSize;
      if (n === 'position' || n === 'normal' || n === 'tangent') {
        for (let i = 0; i < cnt; i++) {
          v.set(a.getX(i), a.getY(i), a.getZ(i));
          if (n === 'position') v.applyMatrix4(mat);
          else if (n === 'normal') v.applyMatrix3(nmat).normalize();
          else v.transformDirection(mat);
          const k = (vo + i) * isz;
          dst[k] = v.x; dst[k + 1] = v.y; dst[k + 2] = v.z;
          if (isz === 4) dst[k + 3] = (n === 'tangent' && flip) ? -a.getW(i) : a.getW(i);
        }
      } else if (!a.isInterleavedBufferAttribute) {
        dst.set(a.array.subarray(0, cnt * isz), vo * isz);
      } else {
        const src = a.data.array, stride = a.data.stride, off = a.offset;
        for (let i = 0; i < cnt; i++) for (let c = 0; c < isz; c++) dst[(vo + i) * isz + c] = src[i * stride + off + c];
      }
    }
    if (g.index) {
      const ix = g.index.array, n = g.index.count;
      if (!flip) for (let i = 0; i < n; i++) index[io++] = ix[i] + vo;
      else for (let i = 0; i + 2 < n; i += 3) { index[io++] = ix[i] + vo; index[io++] = ix[i + 2] + vo; index[io++] = ix[i + 1] + vo; }
    } else if (!flip) for (let i = 0; i < cnt; i++) index[io++] = vo + i;
    else for (let i = 0; i + 2 < cnt; i += 3) { index[io++] = vo + i; index[io++] = vo + i + 2; index[io++] = vo + i + 1; }
    vo += cnt;
  }
  const geo = new THREE.BufferGeometry();
  for (const n of names) geo.setAttribute(n, new THREE.BufferAttribute(out[n], first.attributes[n].itemSize, first.attributes[n].normalized));
  geo.setIndex(new THREE.BufferAttribute(io === index.length ? index : index.slice(0, io), 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geo.userData.perfBatch = true;
  return geo;
}

// ------------------------------------------------------------------ distance visibility
let cullList = [];
let cullT = 0;
function collectCull(roots) {
  const list = [];
  const sph = new THREE.Sphere(), box = new THREE.Box3();
  for (const r of roots) r.updateMatrixWorld(true);
  const add = (o, kind) => {
    box.setFromObject(o);
    if (box.isEmpty()) return;
    box.getBoundingSphere(sph);
    const wp = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    list.push({ o, kind, c: sph.center.clone(), off: sph.center.clone().sub(wp), r: sph.radius, lod: o.userData.lod, vis0: o.visible,
      dyn: !!o.userData.dynamic, fogOk: fogFriendly(o) });
  };
  const visit = (o, dyn) => {
    const ud = o.userData || {};
    const d = dyn || !!ud.dynamic;
    if (Array.isArray(ud.lod) && ud.lod.length >= 2) { add(o, 'lod'); if (d) list[list.length - 1].dyn = true; return; }
    if (ud.far) { add(o, 'far'); if (d && list.length) list[list.length - 1].dyn = true; return; }
    for (const ch of o.children) visit(ch, d);
  };
  for (const r of roots) {
    // a backdrop root itself is never hidden as a whole: its pieces are
    if (r.userData && r.userData.far) { for (const ch of r.children) visit(ch, !!r.userData.dynamic); } else for (const ch of r.children) visit(ch, false);
  }
  cullList = list;
}
function fogFriendly(o) {
  // only objects whose every material is fogged can disappear into the fog
  let ok = true;
  o.traverse((x) => { if (x.material) for (const m of [].concat(x.material)) if (m.fog === false || m.isShaderMaterial || m.isRawShaderMaterial) ok = false; });
  return ok;
}
function onFrame(dt) {
  if (!cullList.length || S.perfCull === false) return;
  cullT -= dt;
  if (cullT > 0) return;
  cullT = 0.1;
  const p = camera.position;
  const fog = scene.fog && scene.fog.isFog ? scene.fog : null;
  for (const e of cullList) {
    let cx = e.c.x, cy = e.c.y, cz = e.c.z;
    if (e.dyn) { const w = e.o.matrixWorld.elements; cx = w[12] + e.off.x; cy = w[13] + e.off.y; cz = w[14] + e.off.z; }
    const d = Math.max(0, Math.hypot(cx - p.x, cy - p.y, cz - p.z) - e.r);
    let vis;
    if (e.kind === 'lod') vis = d >= (+e.lod[0] || 0) && d < (e.lod[1] == null ? Infinity : +e.lod[1]);
    else vis = !(fog && e.fogOk && d > fog.far * 1.02);
    vis = vis && e.vis0;
    if (e.o.visible !== vis) e.o.visible = vis;
  }
}
