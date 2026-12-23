// Atmosphere of the rooftop city: sky dome (gradient, sun/moon, drifting clouds,
// stars), distant skyline ring (instanced, procedural lit windows, haze), glowing
// street level, street haze, particles, flying traffic, blinking aviation lights.
// Almost everything animates on the GPU from one time uniform (no per-frame CPU work).
import * as THREE from '../../three.module.js';
import { cloudTex } from './atlas.js';
import { rng } from './util.js';

const HASH = `float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }`;
const col = (h) => new THREE.Color(h);

// ------------------------------------------------------------ sky dome
export function makeSky(T, U, D) {
  const s = T.sky;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uSunDir: U.uSunDir, uCloud: { value: cloudTex() },
      uTop: { value: col(s.top) }, uMid: { value: col(s.mid) }, uHor: { value: col(s.hor) }, uGlow: { value: col(s.glow) },
      uFog: { value: col(T.fog) }, uSunC: { value: col(s.sun) }, uSunSize: { value: s.sunSize }, uSunGlow: { value: s.sunGlow },
      uStars: { value: s.stars }, uCloudC: { value: col(s.cloud) }, uCloudL: { value: col(s.cloudLit) }, uCloudAmt: { value: s.cloudAmt },
      uNight: { value: T.night }, uLayers: { value: D.clouds },
    },
    vertexShader: `
      uniform float uSunGlow, uNight;
      uniform vec3 uSunDir, uTop, uMid, uHor, uGlow, uFog, uSunC;
      varying vec3 vDir; varying vec3 vBase;
      void main() {
        vDir = position;
        // the smooth part of the sky (gradient, horizon glow, haze band, broad sun
        // glow) per vertex: the dome covers half the screen, so this saves a lot
        vec3 d = normalize(position);
        float h = d.y;
        vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.22, h));
        c = mix(c, uTop, smoothstep(0.18, 0.85, h));
        c += uGlow * exp(-abs(h) * 9.0) * (0.25 + 0.5 * uNight);
        c = mix(c, uFog, (1.0 - smoothstep(-0.02, 0.09, h)) * 0.85);
        float sdot = max(dot(d, normalize(uSunDir)), 0.0);
        c += uSunC * uSunGlow * pow(sdot, 6.0) * 0.35;
        vBase = c;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w * 0.999999; // behind everything, in front of graphics.js' far-plane dome
      }`,
    fragmentShader: `
      uniform float uTime, uSunSize, uSunGlow, uStars, uCloudAmt, uNight, uLayers;
      uniform vec3 uSunDir, uGlow, uSunC, uCloudC, uCloudL;
      uniform sampler2D uCloud;
      varying vec3 vDir; varying vec3 vBase;
      ${HASH}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = vBase;
        float sdot = max(dot(d, normalize(uSunDir)), 0.0);
        float disc = 0.0;
        if (sdot > 0.9) {
          float s2 = sdot * sdot; float s4 = s2 * s2; float s8 = s4 * s4; float s16 = s8 * s8; float s32 = s16 * s16;
          c += uSunC * uSunGlow * s32 * s16 * 0.6;
          disc = smoothstep(cos(uSunSize * 0.0175), cos(uSunSize * 0.0175 * 0.82), sdot);
        }
        float cover = 0.0;
        if (h > 0.0 && uLayers > 0.5) {
          vec2 uv = d.xz / (h + 0.12) * 0.11;
          float n = texture2D(uCloud, uv + vec2(uTime * 0.0016, uTime * 0.0007)).r;
          if (uLayers > 1.5) n = n * 0.7 + texture2D(uCloud, uv * 2.3 - vec2(uTime * 0.0023, 0.0)).r * 0.3;
          cover = smoothstep(1.0 - uCloudAmt, 1.0 - uCloudAmt + 0.38, n) * smoothstep(0.0, 0.16, h);
          float lit = sdot * sdot * sdot * sdot * 0.8 + (n - 0.5) * 0.6 + 0.25;
          vec3 cc = mix(uCloudC, uCloudL, clamp(lit, 0.0, 1.0));
          cc += uGlow * (1.0 - smoothstep(0.0, 0.35, h)) * 0.35 * uNight;
          // stars (night only)
          if (uStars > 0.0) {
            vec3 p = d * 120.0; vec3 cell = floor(p); float r = hash13(cell);
            if (r > 0.9955) {
              vec3 sp = cell + 0.5 + (vec3(hash13(cell + 3.1), hash13(cell + 7.7), hash13(cell + 1.9)) - 0.5) * 0.6;
              float px = length(fwidth(p));
              float b = smoothstep(max(px * 1.2, 0.08), 0.0, length(p - sp)) * (0.3 + 0.7 * fract(r * 91.0));
              b *= 0.75 + 0.25 * sin(uTime * (1.0 + fract(r * 37.0) * 3.0) + r * 50.0);
              c += vec3(0.9, 0.94, 1.0) * b * uStars * smoothstep(0.05, 0.3, h) * (1.0 - cover);
            }
          }
          c = mix(c, cc, cover * 0.9);
        }
        c += uSunC * disc * (1.0 - cover * 0.85) * 1.6;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: true, fog: false,
  });
  mat.userData.noGfxTex = true;
  const m = new THREE.Mesh(new THREE.SphereGeometry(360, 48, 32), mat);
  m.frustumCulled = false; m.renderOrder = 999; m.userData.far = true; m.userData.dynamic = true; m.userData.skyDome = true;
  m.name = 'cityartSky';
  return m;
}

// ------------------------------------------------------------ skyline ring (instanced towers, compressed depth)
export function makeSkyline(T, U, D, center, rad, seed) {
  const R = rng(seed);
  const n = D.skyline;
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const sk = T.skyline;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uBody: { value: col(sk.body) }, uHaze: { value: col(sk.haze) }, uLit: { value: sk.lit }, uWin: { value: new THREE.Vector3(...sk.win) },
      uSkyHor: U.uSkyHor, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uNight: U.uNight, uCenter: { value: new THREE.Vector2(center.x, center.z) }, uRim: { value: col(T.neon[0]) }, uRim2: { value: col(T.neon[1]) } },
    vertexShader: `
      attribute vec4 aS; varying vec3 vWP; varying vec3 vN; varying vec4 vS; varying vec3 vLoc;
      void main() {
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWP = wp.xyz; vN = normal; vS = aS; vLoc = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
        float dist = length(wp.xyz - cameraPosition);
        gl_Position.z = (0.99993 + 0.00006 * clamp(dist / 1600.0, 0.0, 1.0)) * gl_Position.w;
      }`,
    fragmentShader: `
      uniform float uTime, uLit, uNight; uniform vec3 uBody, uHaze, uWin, uSkyHor, uSunDir, uSunCol, uRim, uRim2; uniform vec2 uCenter;
      varying vec3 vWP; varying vec3 vN; varying vec4 vS; varying vec3 vLoc;
      ${HASH}
      void main() {
        vec3 N = normalize(vN);
        float up = step(0.5, N.y);
        float u = dot(vWP.xz, vec2(-N.z, N.x));
        vec2 cell = vec2(floor(u / vS.y), floor((vWP.y + 60.0) / 3.8));
        vec2 f = vec2(fract(u / vS.y), fract((vWP.y + 60.0) / 3.8));
        float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.22, f.y) * step(f.y, 0.85) * (1.0 - up);
        float h = hash12(cell + vS.x * 113.0);
        float hf = hash12(vec2(cell.y, vS.x * 71.0));
        float lit = step(h, uLit * (0.3 + 1.4 * hf)) * win;
        float shade = 0.75 + 0.25 * abs(N.x) + 0.15 * dot(N, normalize(uSunDir));
        vec3 body = uBody * shade * (0.85 + 0.3 * vS.z);
        body = mix(body, uSkyHor * 0.55 + uBody * 0.25, win * 0.55 * (1.0 - uNight));
        body *= 1.0 - 0.12 * step(0.5, fract((vWP.y + 60.0) / 30.4)) * (1.0 - up);
        vec3 c = body;
        c += lit * uWin * (0.6 + 0.8 * hash12(cell.yx + 3.0)) * 1.3;
        // vertical rim light strips on some towers (night)
        float ec = abs(N.x) > 0.5 ? abs(vLoc.z) : abs(vLoc.x);
        float rim = step(0.7, vS.z) * (1.0 - up) * smoothstep(0.47, 0.495, ec) * uNight;
        c += mix(uRim, uRim2, step(0.85, vS.z)) * rim * 1.2;
        // crown band
        c += uRim * uNight * step(0.55, vS.w) * step(0.985, vLoc.y) * (1.0 - up) * 0.9;
        float dist = length(vWP.xz - cameraPosition.xz);
        float hz = clamp((dist - 120.0) / 900.0, 0.0, 1.0);
        hz = 0.18 + 0.55 * hz + 0.3 * (1.0 - smoothstep(-60.0, 60.0, vWP.y));
        hz = clamp(hz * mix(0.72, 1.0, uNight), 0.0, 0.9);
        vec3 lights = lit * uWin;
        c = mix(c, uHaze, hz) + lights * (1.0 - hz) * 0.35;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    fog: false,
  });
  mat.userData.noGfxTex = true;
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const aS = new Float32Array(n * 4);
  const m4 = new THREE.Matrix4();
  const tops = [];
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const big = R() < 0.12;
    const r = rad + 60 + Math.pow(R(), 0.7) * 750;
    const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
    const w = 18 + R() * 40 + (big ? 20 : 0), d = 18 + R() * 40 + (big ? 20 : 0);
    const h = 60 + Math.pow(R(), 1.6) * 260 + (big ? 160 : 0) + Math.max(0, 300 - r * 0.25) * R() * 0.3;
    list.push({ r, x, z, w, d, h, s: [R(), 2.5 + R() * 2, R(), R()] });
    if (h > 200 || R() < 0.15) tops.push([x, -60 + h + 1, z, big]);
  }
  // nearest first: the depth test then rejects most of the towers behind
  list.sort((p, q) => p.r - q.r);
  list.forEach((t, i) => {
    m4.makeScale(t.w, t.h, t.d); m4.setPosition(t.x, -60, t.z);
    mesh.setMatrixAt(i, m4);
    aS.set(t.s, i * 4);
  });
  geo.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 4));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false; mesh.userData.far = true;
  mesh.name = 'cityartSkyline';
  return { mesh, tops, geo, mat };
}

// ------------------------------------------------------------ street level (60 m below the roofs)
export function makeStreet(T, U, center, streetY, q = 2) {
  // q: 0 = roads + edge strips only (low), 1 = + traffic streaks, 2 = + plaza light pools
  const st = T.street;
  const mat = new THREE.ShaderMaterial({
    defines: { SQ: q },
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
      uTime: U.uTime, uBase: { value: col(st.base) }, uRoad: { value: col(st.road) }, uA: { value: col(st.glowA) }, uB: { value: col(st.glowB) }, uGlow: { value: st.glow },
    }),
    vertexShader: `varying vec3 vWP;
      #include <fog_pars_vertex>
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, uGlow; uniform vec3 uBase, uRoad, uA, uB; varying vec3 vWP;
      #include <fog_pars_fragment>
      ${HASH}
      void main() {
        vec2 p = vWP.xz;
        vec2 blk = floor(p / 56.0); vec2 f = mod(p, 56.0);
        float rx = 1.0 - step(10.0, f.x), rz = 1.0 - step(10.0, f.y);
        float road = max(rx, rz);
        vec3 c = mix(uBase, uRoad, road);
        #if SQ >= 2
        // plaza light pools inside blocks
        float hb = hash12(blk);
        vec2 pc = f - vec2(33.0);
        c += uA * uGlow * 0.25 * exp(-dot(pc, pc) / (120.0 + hb * 200.0)) * step(0.4, hb);
        #endif
        #if SQ >= 1
        // traffic streaks along the roads
        float lane = rx * step(2.0, f.x) * step(f.x, 8.0);
        float laneZ = rz * step(2.0, f.y) * step(f.y, 8.0);
        float dirX = f.x < 5.0 ? 1.0 : -1.0, dirZ = f.y < 5.0 ? 1.0 : -1.0;
        float carsZ = step(0.86, fract((p.y + uTime * 16.0 * dirX) / 9.0 + hash12(vec2(blk.x, floor(f.x))) * 7.0));
        float carsX = step(0.86, fract((p.x + uTime * 14.0 * dirZ) / 9.0 + hash12(vec2(blk.y, floor(f.y))) * 7.0));
        c += (dirX > 0.0 ? uB : uA) * lane * carsZ * uGlow * 1.6;
        c += (dirZ > 0.0 ? uB : uA) * laneZ * carsX * uGlow * 1.6;
        #endif
        // road edge light strips
        float edge = (step(9.5, f.x) * rx + step(9.5, f.y) * rz);
        c += uA * edge * uGlow * 0.6;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true,
  });
  mat.userData.noGfxTex = true;
  const g = new THREE.PlaneGeometry(1400, 1400); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(Math.round(center.x / 56) * 56, streetY, Math.round(center.z / 56) * 56);
  m.userData.far = true; m.name = 'cityartStreet';
  m.matrixAutoUpdate = false; m.updateMatrix();
  return m;
}

// ------------------------------------------------------------ haze layer between street and roofs
export function makeHaze(T, U, center, y) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uTex: { value: cloudTex() }, uCol: { value: col(T.fog) }, uGlow: { value: col(T.street.glowA) }, uNight: U.uNight },
    vertexShader: `varying vec3 vWP; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime, uNight; uniform sampler2D uTex; uniform vec3 uCol, uGlow; varying vec3 vWP;
      void main() {
        float n = texture2D(uTex, vWP.xz * 0.004 + vec2(uTime * 0.002, uTime * 0.001)).r;
        float n2 = texture2D(uTex, vWP.xz * 0.011 - vec2(uTime * 0.003, 0.0)).r;
        float a = smoothstep(0.35, 0.8, n * 0.65 + n2 * 0.35) * 0.55;
        float dc = length(vWP.xz - cameraPosition.xz);
        a *= smoothstep(10.0, 60.0, dc) * (1.0 - smoothstep(250.0, 380.0, dc));
        vec3 c = uCol * 1.05 + uGlow * 0.25 * uNight;
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: false,
  });
  mat.userData.noGfxTex = true;
  const g = new THREE.PlaneGeometry(800, 800); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(center.x, y, center.z); m.renderOrder = 3;
  m.userData.far = true; m.name = 'cityartHaze';
  m.matrixAutoUpdate = false; m.updateMatrix();
  return m;
}

// ------------------------------------------------------------ points: shared shader for particles / traffic / blink lights
function pointsMat(U, vs, fs, extra = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uTime: U.uTime, uScale: { value: 400 } }, extra),
    vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  m.userData.noGfxTex = true;
  return m;
}

// ambient particles wrapped around the camera: 'rain' | 'embers' | 'pollen' | 'dust'
export function makeParticles(T, U, count, seed) {
  if (!count) return null;
  const R = rng(seed);
  const P = new Float32Array(count * 3), S = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { P[i * 3] = R() * 90; P[i * 3 + 1] = R() * 40; P[i * 3 + 2] = R() * 90; S[i * 2] = R(); S[i * 2 + 1] = R(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(S, 2));
  const kind = T.particles;
  const K = { rain: [0, -14, 0.6, 0x9fdcff, 1.4, 0.0], embers: [0.6, 1.2, 0.3, 0xff8a30, 2.0, 1.0], pollen: [0.4, 0.15, 0.25, 0xb0a070, 1.1, 0.6], dust: [0.7, 0.1, 0.35, 0x9a8a78, 1.2, 0.4] }[kind] || [0, -10, 0.5, 0xffffff, 1.4, 0];
  const mat = pointsMat(U, `
    attribute vec2 aS; uniform float uTime, uScale; uniform vec3 uVel; uniform float uSwirl, uSize; varying float vA; varying float vS;
    void main() {
      vec3 box = vec3(90.0, 40.0, 90.0);
      vec3 p = position + uVel * uTime * (0.6 + 0.8 * aS.x);
      p.x += sin(uTime * 0.7 + aS.y * 40.0) * uSwirl * 2.0; p.z += cos(uTime * 0.5 + aS.x * 30.0) * uSwirl * 2.0;
      vec3 c = cameraPosition - box * 0.5;
      p = mod(p - c, box) + c;
      vec4 mv = viewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float d = -mv.z;
      gl_PointSize = clamp(uSize * uScale / max(d, 1.0) * (0.6 + aS.y * 0.8), 1.0, 6.0);
      vA = smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(30.0, 45.0, d));
      vS = aS.x;
    }`, `
    uniform float uTime, uFlick; uniform vec3 uCol; varying float vA; varying float vS;
    void main() {
      vec2 q = gl_PointCoord - 0.5; float r = dot(q, q);
      float a = smoothstep(0.25, 0.0, r) * vA * (1.0 - uFlick * 0.6 * (0.5 + 0.5 * sin(uTime * 6.0 + vS * 60.0)));
      gl_FragColor = vec4(uCol * a * 0.8, 1.0);
    }`, { uVel: { value: new THREE.Vector3(K[0], K[1], K[2] * 0.7) }, uSwirl: { value: K[2] }, uCol: { value: col(K[3]) }, uSize: { value: K[4] * 0.06 }, uFlick: { value: K[5] } });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.userData.dynamic = true; pts.userData.far = true; pts.renderOrder = 5;
  pts.name = 'cityartParticles';
  return pts;
}

// flying traffic: pairs of lights moving along straight sky lanes
export function makeTraffic(T, U, count, center, rad, seed) {
  if (!count) return null;
  const R = rng(seed);
  const P = new Float32Array(count * 3), A = new Float32Array(count * 4), B = new Float32Array(count * 3);
  const lanes = [];
  for (let l = 0; l < 10; l++) {
    const a = R() * Math.PI, off = (R() - 0.5) * 2 * (rad + 120), y = 8 + R() * 70;
    const dx = Math.cos(a), dz = Math.sin(a);
    // keep lanes away from the playable area
    const offs = Math.abs(off) < rad + 50 ? Math.sign(off || 1) * (rad + 50 + R() * 80) : off;
    lanes.push([center.x - dz * offs, y, center.z + dx * offs, dx, dz]);
  }
  for (let i = 0; i < count; i++) {
    const L = lanes[i % lanes.length];
    const side = R() < 0.5 ? 1 : -1;
    P[i * 3] = L[0] + -L[4] * side * 3; P[i * 3 + 1] = L[1] + (side > 0 ? 0 : 4); P[i * 3 + 2] = L[2] + L[3] * side * 3;
    A[i * 4] = L[3] * side; A[i * 4 + 1] = L[4] * side; A[i * 4 + 2] = 18 + R() * 22; A[i * 4 + 3] = R() * 700;
    B[i * 3] = side > 0 ? 1 : 0; B[i * 3 + 1] = R(); B[i * 3 + 2] = 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aA', new THREE.BufferAttribute(A, 4));
  g.setAttribute('aB', new THREE.BufferAttribute(B, 3));
  const mat = pointsMat(U, `
    attribute vec4 aA; attribute vec3 aB; uniform float uTime, uScale; varying vec3 vC; varying float vA;
    void main() {
      float s = mod(uTime * aA.z + aA.w, 700.0) - 350.0;
      vec3 p = position + vec3(aA.x, 0.0, aA.y) * s;
      vec4 mv = viewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float d = -mv.z;
      gl_PointSize = clamp(2.2 * uScale / max(d, 1.0), 1.5, 5.0);
      vec3 head = vec3(1.0, 0.95, 0.85), tail = vec3(1.0, 0.25, 0.2);
      vC = mix(tail, head, aB.x) * mix(vec3(1.0), vec3(0.6, 0.9, 1.0), step(0.7, aB.y));
      vA = (1.0 - smoothstep(330.0, 390.0, d)) * smoothstep(320.0, 300.0, abs(s));
    }`, `
    varying vec3 vC; varying float vA;
    void main() { vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.25, 0.02, dot(q, q)) * vA; gl_FragColor = vec4(vC * a, 1.0); }`);
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.userData.dynamic = true; pts.userData.far = true; pts.renderOrder = 5;
  pts.name = 'cityartTraffic';
  return pts;
}

// blinking lights: list of [x, y, z, colorHex, rate, size]
export function makeBlinkers(U, list) {
  if (!list.length) return null;
  const n = list.length;
  const P = new Float32Array(n * 3), C = new Float32Array(n * 3), A = new Float32Array(n * 4);
  const c = new THREE.Color();
  list.forEach((l, i) => {
    P[i * 3] = l[0]; P[i * 3 + 1] = l[1]; P[i * 3 + 2] = l[2];
    c.set(l[3]); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    A[i * 4] = l[4]; A[i * 4 + 1] = Math.random() * 10; A[i * 4 + 2] = l[5] || 1; A[i * 4 + 3] = l[6] === undefined ? 1 : l[6];
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aA', new THREE.BufferAttribute(A, 4));
  const mat = pointsMat(U, `
    attribute vec3 color; attribute vec4 aA; uniform float uTime, uScale; varying vec3 vC; varying float vA;
    void main() {
      vec4 mv = viewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float d = -mv.z;
      if (d > 360.0) gl_Position.z = gl_Position.w * 0.99996;
      float ps = aA.z * 3.0 * uScale / max(d, 1.0);
      gl_PointSize = clamp(ps, 2.0, 9.0);
      float ph = fract(uTime * aA.x + aA.y);
      // aviation lights blink and stay visible far away; steady lamps dim once they are
      // smaller than ~4 px (their sprite stays >= 2 px), so rows of them never merge into streaks
      vA = aA.x > 0.0 ? smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.12, 0.3, ph)) : min(1.0, ps * ps * 0.0625);
      // string-light bulbs (tiny) are near-field decoration: gone by ~45 m, so a run seen
      // end-on never piles up into a bright streak on the aim line
      if (aA.x <= 0.0 && aA.z < 0.6) vA *= 1.0 - smoothstep(20.0, 42.0, d);
      vA *= aA.w;
      vC = color;
    }`, `
    varying vec3 vC; varying float vA;
    void main() { vec2 q = gl_PointCoord - 0.5; float r = dot(q, q); float a = (smoothstep(0.25, 0.0, r) * 0.5 + smoothstep(0.04, 0.0, r) * 0.8) * vA; gl_FragColor = vec4(vC * a * 1.25, 1.0); }`);
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.userData.dynamic = true; pts.renderOrder = 6;
  pts.name = 'cityartBlinkers';
  return pts;
}
