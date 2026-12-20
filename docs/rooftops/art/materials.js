// Materials of the rooftop city. Few materials, everything else is vertex data.
//  world : MeshLambertMaterial + atlas sampling (per-vertex atlas cell, world-scaled
//          tiling uv with seam-free gradients and distance fade to the cell average),
//          procedural lit windows, sky reflections on glass and wet-roof sheen.
//  glow  : MeshBasicMaterial with vertex colors (neon strips, lamps, trims)
//  glass : cheap fresnel glass (transparent)
//  water : animated pool water
//  board : animated billboard faces (ad flips, ticker scroll, scanlines)
//  neon  : additive neon signs with rare flicker
import * as THREE from '../../three.module.js';
import { worldAtlas, worldAtlasAvg, billboardAtlas, neonAtlas } from './atlas.js';

const HASH = `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

export function makeShared(T) {
  // uniforms shared by every material of one city build
  const c = (h) => new THREE.Color(h);
  const wc = T.winCols.slice(0, 4); while (wc.length < 4) wc.push(wc[0]);
  return {
    uTime: { value: 0 },
    uAtlas: { value: worldAtlas() },
    uAvg: { value: worldAtlasAvg() },
    uLit: { value: T.winLit },
    uWinGlow: { value: T.winGlow },
    uWinCols: { value: wc.map((v) => new THREE.Vector3(v[0], v[1], v[2])) },
    uNight: { value: T.night },
    uWet: { value: T.wet },
    uRefl: { value: T.refl },
    uEmis: { value: T.emis },
    uSkyTop: { value: c(T.sky.mid) },
    uSkyHor: { value: c(T.sky.hor) },
    uNeonA: { value: c(T.neon[0]) },
    uNeonB: { value: c(T.neon[1]) },
    uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2) },
    uSunCol: { value: c(T.sun) },
  };
}

export function worldMaterial(U, far = false, lite = false) {
  // far = backdrop variant (filler blocks, distant machinery): flat per-cell average
  // colour instead of the tiled texture, no reflections
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.defines = {};
  if (far) m.defines.CA_FAR = '';
  if (lite) m.defines.CA_LITE = ''; // low detail: no sky reflections / wet sheen
  m.userData.noGfxTex = true; m.userData.cityartWorld = true;
  // world-space shading only (vertex attributes + world position): perf.js may batch it
  m.userData.mergeSafe = true;
  m.onBeforeCompile = (sh) => {
    for (const k of ['uTime', 'uAtlas', 'uAvg', 'uLit', 'uWinGlow', 'uWinCols', 'uWet', 'uRefl', 'uEmis', 'uSkyTop', 'uSkyHor', 'uNeonA', 'uNeonB']) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aT; attribute vec2 aM;
uniform sampler2D uAvg;
varying vec4 vT; varying vec2 vM; varying vec2 vTu; varying vec3 vWPos; varying vec4 vAvg; varying vec4 vR;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vT = aT; vM = aM; vTu = uv;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
// exact average of the atlas cell, fetched per vertex
vAvg = aT.z > 1e-4 ? textureLod(uAvg, aT.xy + 0.5 * aT.zw, 0.0) : vec4(1.0);
// world-space reflection of the (unnormalised) view vector and -dot(v, n): both are
// linear in the vertex position, so they interpolate exactly across flat faces
{
  vec3 wn = normalize(mat3(modelMatrix) * objectNormal);
  vec3 vv = vWPos - cameraPosition;
  float dn = dot(vv, wn);
  vR = vec4(vv - 2.0 * dn * wn, -dn);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vT; varying vec2 vM; varying vec2 vTu; varying vec3 vWPos; varying vec4 vAvg; varying vec4 vR;
uniform sampler2D uAtlas; uniform float uTime, uLit, uWinGlow, uWet, uRefl, uEmis;
uniform vec3 uWinCols[4]; uniform vec3 uSkyTop, uSkyHor, uNeonA, uNeonB;
${HASH}`)
      .replace('#include <map_fragment>', `
vec4 texel = vAvg;
float lodT = 0.0;
{
  // tiled sampling inside the atlas cell. The atlas mip chain stops at level 4, so
  // plain implicit-derivative sampling is seam-safe (and much cheaper than
  // textureGrad/textureLod on software rasterisers); the tile fades to the per-vertex
  // cell average once it is only a few pixels on screen.
  vec2 gx = dFdx(vTu) * vT.zw, gy = dFdy(vTu) * vT.zw;
  lodT = log2(max(max(dot(gx, gx), dot(gy, gy)), 1e-12) * 1048576.0) * 0.5;
#ifndef CA_FAR
  vec2 fu = fract(vTu);
  vec4 tx = texture2D(uAtlas, vT.xy + vec2(fu.x, 1.0 - fu.y) * vT.zw);
  texel = mix(tx, vAvg, min(1.0, step(vT.z, 1e-4) + smoothstep(4.6, 6.6, lodT)));
#else
  // backdrop: the window mask comes from a procedural rectangle instead of the atlas
  vec2 wf = fract(vTu);
  float wr = step(0.16, wf.x) * step(wf.x, 0.84) * step(0.2, wf.y) * step(wf.y, 0.86);
  texel.a = mix(wr, vAvg.a, smoothstep(5.6, 7.0, lodT));
#endif
  // the atlas holds sRGB-encoded bytes in a linear texture (hardware sRGB decode is
  // slow on software rasterisers); cheap polynomial decode
  texel.rgb = texel.rgb * (texel.rgb * (texel.rgb * 0.305306 + 0.682171) + 0.012523);
}
diffuseColor.rgb *= texel.rgb;
float mode = vM.x;
float winOn = 0.0;
`)
      .replace('#include <emissivemap_fragment>', `
if (abs(mode - 1.0) < 0.5) {
  // procedural lit windows: one tile of the facade cell = one window
  vec2 wid = floor(vTu);
  float h = hash12(wid + vM.y * 131.7);
  float hf = hash12(vec2(wid.y * 1.7, vM.y * 97.0));
  float on = step(h, uLit * (0.35 + 1.3 * hf));
  float flip = step(0.985, hash12(wid + floor(uTime * 0.05 + h * 20.0)));
  on = abs(on - flip);
  float h2 = fract(h * 37.31 + hf * 3.7);
  float ci = floor(h2 * 4.0);
  vec3 wc = ci < 1.0 ? uWinCols[0] : (ci < 2.0 ? uWinCols[1] : (ci < 3.0 ? uWinCols[2] : uWinCols[3]));
  float br = 0.55 + 0.9 * fract(h * 71.13);
  // windows smaller than ~2 px fade to the average so distant facades do not sparkle
  float far = smoothstep(-2.5, -0.8, lodT - log2(max(vT.z, 1e-3) * 1024.0));
  float onA = mix(on * br, uLit * 0.8, far);
  vec3 col = mix(wc, (uWinCols[0] + uWinCols[1]) * 0.5, far);
  winOn = onA;
  float fy = fract(vTu.y);
  float blind = fract(h * 13.7 + 0.3) * 0.6;
  float interior = mix((0.45 + 0.55 * fy) * mix(1.0, 0.3, step(1.0 - blind, fy)), 0.7, far);
  totalEmissiveRadiance += texel.a * onA * col * uWinGlow * interior;
} else if (abs(mode - 2.0) < 0.5) {
  totalEmissiveRadiance += diffuseColor.rgb * uEmis * 0.9;
}
`)
      .replace('#include <opaque_fragment>', `
#if !defined(CA_FAR) && !defined(CA_LITE)
if (mode > 0.5 && abs(mode - 2.0) > 0.5) {
  float il = inversesqrt(max(dot(vR.xyz, vR.xyz), 1e-8));
  float ndv = clamp(vR.w * il, 0.0, 1.0);
  float f1 = 1.0 - ndv; float f2 = f1 * f1; float fres = f2 * f2;
  vec3 skyR = mix(uSkyHor, uSkyTop, smoothstep(0.0, 0.7, vR.y * il));
  if (mode < 1.5) {
    float kr = texel.a * (0.12 + 0.88 * fres) * uRefl * (1.0 - clamp(winOn, 0.0, 1.0));
    outgoingLight = mix(outgoingLight, skyR, kr);
  } else {
    float wet = uWet * (0.3 + 0.7 * texel.a);
    vec3 neonR = uNeonA * pow(0.5 + 0.5 * sin(vWPos.x * 0.21 + vWPos.z * 0.05), 10.0) + uNeonB * pow(0.5 + 0.5 * sin(vWPos.z * 0.17 - vWPos.x * 0.07 + 1.3), 10.0);
    outgoingLight += (skyR * 0.9 + neonR * 0.5) * wet * (0.08 + 0.9 * fres);
  }
}
#endif
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'aimyard-cityart-world-v4' + (far ? '-far' : '') + (lite ? '-lite' : '');
  return m;
}

export function glowMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.userData.noGfxTex = true; 
  return m;
}

const FOG_V = '\n#include <fog_pars_vertex>\n', FOG_F = '\n#include <fog_pars_fragment>\n';
function fogUniforms() { return THREE.UniformsUtils.clone(THREE.UniformsLib.fog); }

export function glassMaterial(U, lite = false) {
  const m = new THREE.ShaderMaterial({
    defines: lite ? { LITE: '' } : {},
    uniforms: Object.assign(fogUniforms(), { uSkyTop: U.uSkyTop, uSkyHor: U.uSkyHor, uSunDir: U.uSunDir, uSunCol: U.uSunCol }),
    vertexShader: `
      attribute vec3 color; varying vec3 vCol; varying vec3 vN; varying vec3 vWP;
      ${FOG_V}
      void main() {
        vCol = color; vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uSkyTop, uSkyHor, uSunDir, uSunCol; varying vec3 vCol; varying vec3 vN; varying vec3 vWP;
      ${FOG_F}
      void main() {
        vec3 V = normalize(cameraPosition - vWP); vec3 N = normalize(vN);
        if (dot(N, V) < 0.0) N = -N;
        float f1 = 1.0 - clamp(dot(N, V), 0.0, 1.0); float fres = f1 * f1 * f1;
        vec3 r = reflect(-V, N);
        vec3 sky = mix(uSkyHor, uSkyTop, smoothstep(0.0, 0.7, r.y));
        vec3 col = mix(vCol * 0.55, sky * 1.15, 0.3 + 0.6 * fres);
        #ifndef LITE
        col += uSunCol * pow(max(dot(r, normalize(uSunDir)), 0.0), 80.0) * 1.5;
        #endif
        gl_FragColor = vec4(col, mix(0.32, 0.9, fres));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
  });
  m.userData.noGfxTex = true;
  return m;
}

export function waterMaterial(U, lite = false) {
  const m = new THREE.ShaderMaterial({
    defines: lite ? { LITE: '' } : {},
    uniforms: Object.assign(fogUniforms(), { uTime: U.uTime, uSkyTop: U.uSkyTop, uSkyHor: U.uSkyHor, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uNight: U.uNight }),
    vertexShader: `
      varying vec3 vWP; ${FOG_V}
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uNight; uniform vec3 uSkyTop, uSkyHor, uSunDir, uSunCol; varying vec3 vWP; ${FOG_F}
      #ifdef LITE
      float wv(vec2 p, float t) { return sin(p.x * 1.6 + t * 1.2) * 0.5 + sin(p.y * 1.9 - t * 0.9) * 0.5; }
      #else
      float wv(vec2 p, float t) { return sin(p.x * 1.6 + t * 1.2) * 0.5 + sin(p.y * 1.9 - t * 0.9) * 0.5 + sin((p.x + p.y) * 3.3 + t * 2.1) * 0.25 + sin((p.x - p.y) * 4.7 - t * 2.6) * 0.15; }
      #endif
      void main() {
        vec2 p = vWP.xz; float t = uTime;
        float e = 0.05;
        float h0 = wv(p, t), hx = wv(p + vec2(e, 0.0), t), hz = wv(p + vec2(0.0, e), t);
        vec3 N = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));
        vec3 V = normalize(cameraPosition - vWP);
        float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
        vec3 r = reflect(-V, N);
        vec3 sky = mix(uSkyHor, uSkyTop, smoothstep(0.0, 0.6, r.y));
        // caustic web on the pool floor
        #ifdef LITE
        float c = 0.0;
        #else
        vec2 q = p * 1.3;
        float c = abs(sin(q.x + sin(q.y * 1.3 + t) * 1.2 + t * 0.7) * sin(q.y + sin(q.x * 1.1 - t * 0.8) * 1.2));
        c = pow(1.0 - c, 6.0);
        #endif
        vec3 deep = mix(vec3(0.05, 0.42, 0.55), vec3(0.03, 0.12, 0.22), uNight);
        vec3 col = deep + vec3(0.35, 0.55, 0.55) * c * (1.0 - uNight * 0.6);
        col = mix(col, sky, fres);
        float sp = pow(max(dot(r, normalize(uSunDir)), 0.0), 220.0);
        col += uSunCol * sp * 3.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true, side: THREE.DoubleSide,
  });
  m.userData.noGfxTex = true;
  return m;
}

// billboard faces: uv 0..1 on the face, aB = (adA, adB, phase, brightness)
export function boardMaterial(U, flip) {
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign(fogUniforms(), { uTime: U.uTime, uTex: { value: billboardAtlas() }, uEmis: U.uEmis, uFlip: { value: flip ? 1 : 0 } }),
    vertexShader: `
      attribute vec4 aB; varying vec2 vUv; varying vec4 vB; ${FOG_V}
      void main() { vUv = uv; vB = aB; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D uTex; uniform float uTime, uEmis, uFlip; varying vec2 vUv; varying vec4 vB; ${FOG_F}
      ${HASH}
      vec3 ad(float i, vec2 uv) {
        float ix = mod(i, 2.0), iy = floor(i / 2.0);
        vec2 a = vec2(ix * 0.5 + uv.x * 0.5, 1.0 - iy * 0.25 - 0.25 + uv.y * 0.25);
        return texture2D(uTex, a).rgb;
      }
      void main() {
        float t = uTime + vB.z * 17.0;
        float cyc = floor(t / 7.0) * uFlip;
        float which = mod(cyc, 2.0);
        float local = fract(t / 7.0) * 7.0;
        vec2 uv = vUv;
        // ticker strip scrolls
        if (uv.y < 0.156) uv.x = fract(uv.x + t * 0.04 * uFlip);
        // short glitch while switching
        float gl = uFlip * step(local, 0.25) * step(0.5, hash12(vec2(floor(uv.y * 24.0), floor(t * 30.0))));
        uv.x = fract(uv.x + gl * 0.06);
        vec3 col = ad(which < 0.5 ? vB.x : vB.y, uv);
        float scan = 0.9 + 0.1 * sin(vUv.y * 380.0);
        col *= scan * (0.95 + 0.05 * sin(t * 3.0));
        // edge vignette like a lit panel
        vec2 d = abs(vUv - 0.5) * 2.0; col *= 1.0 - 0.25 * pow(max(d.x, d.y), 6.0);
        gl_FragColor = vec4(col * vB.w * (0.55 + uEmis * 0.75), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true,
  });
  m.userData.noGfxTex = true;
  return m;
}

// neon signs: uv 0..1 in the sign, aN = atlas rect (u0, v0, du, dv), aF = (seed, intensity)
export function neonMaterial(U) {
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign(fogUniforms(), { uTime: U.uTime, uTex: { value: neonAtlas() } }),
    vertexShader: `
      attribute vec4 aN; attribute vec2 aF; varying vec2 vUv; varying vec4 vN; varying vec2 vF; ${FOG_V}
      void main() { vUv = uv; vN = aN; vF = aF; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D uTex; uniform float uTime; varying vec2 vUv; varying vec4 vN; varying vec2 vF; ${FOG_F}
      ${HASH}
      void main() {
        vec3 col = texture2D(uTex, vN.xy + vUv * vN.zw).rgb;
        float fl = 1.0 - 0.85 * step(0.97, hash12(vec2(vF.x * 61.0, floor(uTime * 14.0)))) * step(0.6, fract(vF.x * 7.3));
        col *= vF.y * fl;
        #ifdef USE_FOG
          float depth = vFogDepth;
          float ff = smoothstep(fogNear, fogFar, depth);
          col *= 1.0 - ff;
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
  });
  m.userData.noGfxTex = true;
  return m;
}
