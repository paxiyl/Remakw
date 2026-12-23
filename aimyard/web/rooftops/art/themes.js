// Theme palettes for the rooftop city. One cohesive look per theme; all values are
// art direction knobs consumed by the builders and shaders.
export const THEMES = {
  // Night above a rain-washed megacity: deep blue/violet sky, cyan/magenta/amber
  // neon, wet reflective roofs, thousands of lit windows.
  neon: {
    night: 1,
    light: { dir: [-0.35, 0.78, -0.52], sun: 0.6, hemi: 0.95 }, // moonlight
    sky: { top: 0x04050d, mid: 0x14103a, hor: 0x3b2a6e, glow: 0xb04a9a, sun: 0xcfd8ff, sunSize: 0.9, sunGlow: 0.25, stars: 1, cloud: 0x2a2050, cloudLit: 0x6a4a9a, cloudAmt: 0.5 },
    fog: 0x2a2050, fogNear: 70, fogFar: 330,
    hemi: [0x7f86c0, 0x3c2c58], sun: 0xa9b6ff,
    winLit: 0.3, winCols: [[1.0, 0.72, 0.42], [1.0, 0.86, 0.62], [0.78, 0.88, 1.0], [0.55, 0.9, 1.0]], winGlow: 1.0,
    neon: [0x3ff4ff, 0xff3fb4, 0xffb23f, 0x8a6bff], trim: 0x48f0ff, trimDay: 0xc8d4e0,
    wet: 0.9, refl: 0.5, emis: 1.0,
    street: { base: 0x0c0a16, road: 0x1a1428, glowA: 0xff9a3a, glowB: 0x6ae8ff, glow: 1.0 },
    skyline: { body: 0x141428, lit: 0.26, haze: 0x3a2a6a, win: [0.85, 0.68, 0.5] },
    particles: 'rain', tint: { glass: 0x6a7ab8, office: 0x8c8aa6, residential: 0x9a8ca0, industrial: 0x8a7a8a, construction: 0x8a8a96, tower: 0x8a90b0, hotel: 0xa696a0, parking: 0x8a8a98, greenhouse: 0x7ab0c0 },
    roofTint: 0xb0b4c8, parapet: 0x585c74, cap: 0xd0d8e8,
  },
  // Overcast dusk over the old manufacturing district: rust, steel and concrete,
  // sodium street light, smoke stacks and cranes.
  industrial: {
    night: 0.45,
    light: { dir: [-0.78, 0.3, -0.55], sun: 0.85, hemi: 1.0 }, // low dusk sun behind the cloud deck
    sky: { top: 0x2a3140, mid: 0x5a5560, hor: 0xc08a64, glow: 0xff9a50, sun: 0xffc080, sunSize: 1.4, sunGlow: 0.55, stars: 0, cloud: 0x4a4650, cloudLit: 0xd08a5a, cloudAmt: 0.85 },
    fog: 0x8a7266, fogNear: 60, fogFar: 300,
    hemi: [0xbcb0a8, 0x4c4038], sun: 0xffb070,
    winLit: 0.3, winCols: [[1.0, 0.68, 0.35], [1.0, 0.82, 0.55], [0.9, 0.9, 0.82]], winGlow: 0.95,
    neon: [0xffa030, 0xff6a2a, 0x7fd8ff, 0xffe080], trim: 0xffb040, trimDay: 0xe0c060,
    wet: 0.25, refl: 0.3, emis: 0.8,
    street: { base: 0x1a1612, road: 0x2a221a, glowA: 0xffa040, glowB: 0xffd080, glow: 0.7 },
    skyline: { body: 0x3a3438, lit: 0.18, haze: 0x9a7a6a, win: [1.0, 0.7, 0.4] },
    particles: 'embers', tint: { glass: 0x7a8a90, office: 0xa09a90, residential: 0xa89282, industrial: 0xb0907a, construction: 0x9a958a, tower: 0x8a8c90, hotel: 0xb0a088, parking: 0x9a968e, greenhouse: 0x8ab0a0 },
    roofTint: 0xc4beb4, parapet: 0x6a625a, cap: 0xd8d0c0,
  },
  // Golden hour over the garden terraces: warm low sun, greenery, glass and pools.
  gardens: {
    night: 0.08,
    light: { dir: [0.72, 0.34, -0.6], sun: 1.1, hemi: 0.95 }, // warm golden-hour sun
    sky: { top: 0x3f74b8, mid: 0x8cb0d8, hor: 0xffd29a, glow: 0xffb060, sun: 0xfff0c8, sunSize: 2.2, sunGlow: 0.9, stars: 0, cloud: 0xe8d0c0, cloudLit: 0xffe0b0, cloudAmt: 0.55 },
    fog: 0xe6c8a4, fogNear: 80, fogFar: 360,
    hemi: [0xd8e0f0, 0x7a6a50], sun: 0xffd8a0,
    winLit: 0.04, winCols: [[1.0, 0.8, 0.55]], winGlow: 0.45,
    neon: [0xffc070, 0x7fffd0, 0xff8a70, 0xfff0c0], trim: 0xfff2dc, trimDay: 0xf4efe6,
    wet: 0.0, refl: 0.6, emis: 0.55,
    street: { base: 0x3a3a34, road: 0x4a4840, glowA: 0xffe0a0, glowB: 0xffffff, glow: 0.15 },
    skyline: { body: 0x6f7c90, lit: 0.0, haze: 0xd6c2ae, win: [1.0, 0.85, 0.6] },
    particles: 'pollen', tint: { glass: 0x9ab8d0, office: 0xe4dccc, residential: 0xeadcc8, industrial: 0xc8a890, construction: 0xd0ccc0, tower: 0xb0b8c4, hotel: 0xf0e4d0, parking: 0xd4d0c8, greenhouse: 0xb0e0d0 },
    roofTint: 0xf0ebe0, parapet: 0xb8b0a0, cap: 0xfaf6ee,
  },
  // Hazy late afternoon on a district under construction: raw concrete, orange
  // steel, safety yellow, scaffolds, tower cranes and work lights.
  construction: {
    night: 0.15,
    light: { dir: [0.4, 0.8, 0.45], sun: 1.0, hemi: 1.05 }, // hazy midday
    sky: { top: 0x5a7aa0, mid: 0xa8b4bc, hor: 0xe8c8a0, glow: 0xffc080, sun: 0xfff4e0, sunSize: 1.8, sunGlow: 0.7, stars: 0, cloud: 0xd8ccc0, cloudLit: 0xfff0d8, cloudAmt: 0.4 },
    fog: 0xcdb8a0, fogNear: 60, fogFar: 300,
    hemi: [0xd8dce0, 0x6a6050], sun: 0xfff0d8,
    winLit: 0.03, winCols: [[1.0, 0.9, 0.7], [0.9, 0.95, 1.0]], winGlow: 0.45,
    neon: [0xffd020, 0xff8020, 0x40d0ff, 0xffffff], trim: 0xffd020, trimDay: 0xffd020,
    wet: 0.0, refl: 0.4, emis: 0.6,
    street: { base: 0x3a3630, road: 0x4a443a, glowA: 0xffd080, glowB: 0xffffff, glow: 0.2 },
    skyline: { body: 0x6a7078, lit: 0.0, haze: 0xcab8a4, win: [1.0, 0.9, 0.7] },
    particles: 'dust', tint: { glass: 0x6a86a4, office: 0x8e949c, residential: 0xa8785c, industrial: 0x946a56, construction: 0x86847e, tower: 0x667888, hotel: 0xb08a68, parking: 0x84807a, greenhouse: 0x80b0a0 },
    // walkable roofs clearly lighter than the darker / more saturated facades
    roofTint: 0xf8f4ec, parapet: 0x6c6862, cap: 0xfaf6ee,
  },
};
export function theme(key) { return THEMES[key] || THEMES.neon; }

// detail level knobs
export const DETAIL = {
  low: { lvl: 0, street: 0, skyline: 70, fillers: 18, fillerRing: 150, particles: 0, traffic: 0, blink: 40, props: 0, facadeExtras: 0, anim: 0, haze: 0, clouds: 0, train: 0, bbFlip: 0 },
  medium: { lvl: 1, street: 1, skyline: 120, fillers: 34, fillerRing: 190, particles: 140, traffic: 0, blink: 90, props: 1, facadeExtras: 1, anim: 1, haze: 0, clouds: 1, train: 1, bbFlip: 1 },
  high: { lvl: 2, street: 2, skyline: 230, fillers: 52, fillerRing: 220, particles: 520, traffic: 90, blink: 140, props: 2, facadeExtras: 2, anim: 2, haze: 1, clouds: 2, train: 1, bbFlip: 1 },
  ultra: { lvl: 3, street: 2, skyline: 320, fillers: 72, fillerRing: 250, particles: 900, traffic: 160, blink: 200, props: 3, facadeExtras: 3, anim: 3, haze: 1, clouds: 2, train: 1, bbFlip: 1 },
};
