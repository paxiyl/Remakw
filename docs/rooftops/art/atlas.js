// Procedural texture atlases for the rooftop city (all drawn in code, original art).
// Generated once per page and cached across map rebuilds.
//   world atlas  1024²  8x8 grid of 128 px cells; facades use 2x2 (256 px) cells.
//                RGB = albedo, A = "special" mask (window glass on facades, puddles /
//                gloss on roofs, light panels on props).
//   billboard    1024²  8 invented ads (512x256), shown on billboards + holo screens
//   neon         1024²  8 horizontal (512x128) + 8 vertical (128x512) neon signs on black
//   cloud        256²   tileable fbm noise (sky clouds, haze)
import * as THREE from '../../three.module.js';
import { rng } from './util.js';

const N = 1024, CELL = 128, PAD = 8;
export const CELLS = {
  // facades (2x2 cells): [col,row,size]
  f_glass: [0, 0, 2], f_office: [2, 0, 2], f_resi: [4, 0, 2], f_brick: [6, 0, 2],
  f_tower: [0, 2, 2], f_constr: [2, 2, 2], f_hotel: [4, 2, 2], f_park: [6, 2, 2],
  // roofs
  gravel: [0, 4, 1], deck: [1, 4, 1], grass: [2, 4, 1], steel: [3, 4, 1], concrete: [4, 4, 1], asphalt: [5, 4, 1], pooltile: [6, 4, 1], membrane: [7, 4, 1],
  // props
  louvre: [0, 5, 1], fan: [1, 5, 1], corrug: [2, 5, 1], crate: [3, 5, 1], panel: [4, 5, 1], hazard: [5, 5, 1], door: [6, 5, 1], brick: [7, 5, 1],
  foliage: [0, 6, 1], soil: [1, 6, 1], unfinished: [2, 6, 1], rust: [3, 6, 1], net: [4, 6, 1], grating: [5, 6, 1], white: [6, 6, 1], darkmetal: [7, 6, 1],
  glasspanel: [0, 7, 1], machine: [1, 7, 1], stone: [2, 7, 1], concwall: [3, 7, 1], container: [4, 7, 1], shopfront: [5, 7, 1], sign: [6, 7, 1], tiles: [7, 7, 1],
};
// atlas rect (inner, padded) per cell: [u0, v0, du, dv] in texture coords (v measured from the canvas top)
export const C = {};
for (const k in CELLS) {
  const [c, r, s] = CELLS[k];
  C[k] = [(c * CELL + PAD) / N, (r * CELL + PAD) / N, (s * CELL - 2 * PAD) / N, (s * CELL - 2 * PAD) / N];
}
// facade metrics: tile width (one window bay) and floor height in meters
export const FACADE = {
  glass: { cell: 'f_glass', tw: 1.8, fh: 3.6 },
  office: { cell: 'f_office', tw: 3.0, fh: 3.8 },
  residential: { cell: 'f_resi', tw: 3.4, fh: 3.1 },
  industrial: { cell: 'f_brick', tw: 4.0, fh: 5.0 },
  tower: { cell: 'f_tower', tw: 1.5, fh: 3.6 },
  construction: { cell: 'f_constr', tw: 4.0, fh: 3.6 },
  hotel: { cell: 'f_hotel', tw: 3.0, fh: 3.4 },
  parking: { cell: 'f_park', tw: 5.0, fh: 3.0 },
  greenhouse: { cell: 'f_glass', tw: 1.5, fh: 3.0 },
};

const CACHE = {};

// ------------------------------------------------------------ helpers
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function speckle(g, w, h, R, n, cols, smin, smax, alpha = 1) {
  for (let i = 0; i < n; i++) {
    const s = smin + R() * (smax - smin);
    g.globalAlpha = alpha * (0.3 + R() * 0.7);
    g.fillStyle = cols[(R() * cols.length) | 0];
    const x = R() * w, y = R() * h;
    // wrap so the tile stays seamless
    for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
      if (x + ox + s < 0 || x + ox > w || y + oy + s < 0 || y + oy > h) continue;
      g.fillRect(x + ox, y + oy, s, s);
    }
  }
  g.globalAlpha = 1;
}
function blobs(g, w, h, R, n, col, rmin, rmax, alpha) {
  for (let i = 0; i < n; i++) {
    const r = rmin + R() * (rmax - rmin), x = R() * w, y = R() * h;
    g.globalAlpha = alpha * (0.4 + R() * 0.6); g.fillStyle = col;
    for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
      g.beginPath(); g.ellipse(x + ox, y + oy, r, r * (0.6 + R() * 0.6), R() * 3, 0, Math.PI * 2); g.fill();
    }
  }
  g.globalAlpha = 1;
}
function vgrad(g, x, y, w, h, stops) {
  const gr = g.createLinearGradient(x, y, x, y + h);
  for (const [t, c] of stops) gr.addColorStop(t, c);
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}
function hgrad(g, x, y, w, h, stops) {
  const gr = g.createLinearGradient(x, y, x + w, y);
  for (const [t, c] of stops) gr.addColorStop(t, c);
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}
function rect(g, c, x, y, w, h) { g.fillStyle = c; g.fillRect(x, y, w, h); }

// ------------------------------------------------------------ facade tiles (drawn in meters: tile tw x fh, y down from ceiling)
const FT = {
  f_glass(g, m, W, H, R) {
    // curtain wall: spandrel + vision glass, slim mullions at the tile edges
    vgrad(g, 0, 0, W, H, [[0, '#2c3a4c'], [1, '#1a2230']]);
    // vision glass 0.25..2.7 (from ceiling), spandrel 2.7..3.6
    vgrad(g, 0.04, 0.22, W - 0.08, 2.5, [[0, '#5d7896'], [0.12, '#3c5470'], [0.6, '#283a52'], [1, '#22324a']]);
    // interior ceiling light band + blinds variation
    g.globalAlpha = 0.35; rect(g, '#9fb6cc', 0.04, 0.22, W - 0.08, 0.12); g.globalAlpha = 1;
    // diagonal reflection streak
    g.save(); g.beginPath(); g.rect(0.04, 0.22, W - 0.08, 2.5); g.clip();
    g.globalAlpha = 0.12; g.fillStyle = '#d8ecff';
    g.beginPath(); g.moveTo(0.2, 2.72); g.lineTo(0.9, 0.22); g.lineTo(1.25, 0.22); g.lineTo(0.55, 2.72); g.fill(); g.restore(); g.globalAlpha = 1;
    vgrad(g, 0, 2.72, W, H - 2.72, [[0, '#33465c'], [1, '#26354a']]);
    // frit dots on spandrel
    g.globalAlpha = 0.18; g.fillStyle = '#9ab0c8';
    for (let y = 2.82; y < H - 0.05; y += 0.09) for (let x = 0.06 + ((y * 11) % 2) * 0.045; x < W - 0.04; x += 0.09) g.fillRect(x, y, 0.035, 0.035);
    g.globalAlpha = 1;
    // mullions + transoms (light aluminium)
    rect(g, '#9aa6b2', 0, 0, 0.035, H); rect(g, '#9aa6b2', W - 0.035, 0, 0.035, H);
    rect(g, '#7d8996', 0, 2.70, W, 0.05); rect(g, '#aab6c2', 0, 0.18, W, 0.05); rect(g, '#5a6674', 0, H - 0.03, W, 0.03);
    m.fillStyle = '#fff'; m.fillRect(0.05, 0.24, W - 0.1, 2.44);
  },
  f_office(g, m, W, H, R) {
    // limestone spandrel bands with ribbon windows, piers at the tile edges
    rect(g, '#b8b2a6', 0, 0, W, H);
    speckle(g, W, H, R, 260, ['#a49e92', '#c9c3b8', '#9a9488'], 0.01, 0.04, 0.6);
    // window band 0.5..2.7
    vgrad(g, 0.22, 0.5, W - 0.44, 2.2, [[0, '#53687c'], [0.15, '#3a4c60'], [1, '#26323f']]);
    g.globalAlpha = 0.3; rect(g, '#c8d8e8', 0.22, 0.5, W - 0.44, 0.1); g.globalAlpha = 1;
    rect(g, '#6c737a', W / 2 - 0.03, 0.5, 0.06, 2.2); // center mullion
    rect(g, '#d8d2c6', 0.18, 2.70, W - 0.36, 0.07); // sill
    rect(g, '#8e887c', 0.18, 0.46, W - 0.36, 0.04);
    // horizontal reveal lines
    rect(g, '#97917f', 0, H - 0.04, W, 0.04); rect(g, '#cfc9bd', 0, 3.2, W, 0.03);
    // pier shadows
    hgrad(g, 0, 0, 0.22, H, [[0, '#a49e92'], [1, '#bcb6aa']]); hgrad(g, W - 0.22, 0, 0.22, H, [[0, '#bcb6aa'], [1, '#a49e92']]);
    m.fillStyle = '#fff'; m.fillRect(0.25, 0.52, W / 2 - 0.3, 2.15); m.fillRect(W / 2 + 0.05, 0.52, W / 2 - 0.3, 2.15);
  },
  f_resi(g, m, W, H, R) {
    // plaster with a tall window and a shallow painted balcony rail
    rect(g, '#cdbfae', 0, 0, W, H);
    speckle(g, W, H, R, 300, ['#bfb09e', '#d9ccbb', '#b3a493'], 0.01, 0.05, 0.5);
    // window (balcony door) 0.95 wide
    const x0 = W / 2 - 0.55;
    rect(g, '#6f6558', x0 - 0.06, 0.42, 1.22, 2.36);
    vgrad(g, x0, 0.48, 1.1, 2.26, [[0, '#4a5a68'], [0.3, '#36434f'], [1, '#2a333c']]);
    // curtain
    g.globalAlpha = 0.5; rect(g, '#d8c8a8', x0 + 0.05, 0.5, 0.28, 2.2); g.globalAlpha = 1;
    rect(g, '#e6dccd', x0 + 0.53, 0.48, 0.05, 2.26);
    // balcony slab line + rail
    rect(g, '#9d9284', 0, 2.82, W, 0.14);
    rect(g, '#e4dacb', 0, 2.78, W, 0.05);
    g.fillStyle = '#4a4e54';
    rect(g, '#4a4e54', 0.1, 1.86, W - 0.2, 0.05);
    for (let x = 0.12; x < W - 0.1; x += 0.13) g.fillRect(x, 1.9, 0.025, 0.9);
    // small AC unit on the wall
    rect(g, '#d0d4d6', W - 0.62, 1.2, 0.48, 0.38); rect(g, '#8a9094', W - 0.58, 1.26, 0.4, 0.26);
    m.fillStyle = '#fff'; m.fillRect(x0 + 0.02, 0.5, 1.06, 2.22);
  },
  f_brick(g, m, W, H, R) {
    // industrial brick with a large steel-framed multi-pane window
    rect(g, '#7c4a36', 0, 0, W, H);
    for (let y = 0, row = 0; y < H; y += 0.075, row++) {
      for (let x = (row % 2) * 0.115 - 0.115; x < W; x += 0.23) {
        const v = R();
        g.fillStyle = v < 0.3 ? '#8a5440' : v < 0.6 ? '#74432f' : v < 0.85 ? '#83503b' : '#6a3c2a';
        g.fillRect(x + 0.006, y + 0.006, 0.218, 0.063);
      }
    }
    g.globalAlpha = 0.25; vgrad(g, 0, 0, W, H, [[0, '#000'], [0.2, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']]); g.globalAlpha = 1;
    const wx = 0.7, ww = W - 1.4, wy = 0.7, wh = 3.4;
    rect(g, '#b8ad9a', wx - 0.08, wy - 0.12, ww + 0.16, 0.12); // lintel
    rect(g, '#a89c88', wx - 0.08, wy + wh, ww + 0.16, 0.1); // sill
    rect(g, '#2b2f33', wx, wy, ww, wh);
    const cols = 4, rows = 6;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const px = wx + 0.05 + i * (ww - 0.1) / cols, py = wy + 0.05 + j * (wh - 0.1) / rows;
      const pw = (ww - 0.1) / cols - 0.05, ph = (wh - 0.1) / rows - 0.05;
      const v = R();
      vgrad(g, px, py, pw, ph, [[0, v < 0.15 ? '#7e8e88' : '#55666a'], [1, v < 0.15 ? '#5e6e68' : '#38464a']]);
      m.fillStyle = '#fff'; m.fillRect(px, py, pw, ph);
    }
  },
  f_tower(g, m, W, H, R) {
    // dark metal panel cladding with a narrow vertical window
    vgrad(g, 0, 0, W, H, [[0, '#3c4048'], [1, '#30343b']]);
    rect(g, '#4c525b', 0, 0, W, 0.06); rect(g, '#22252a', 0, H - 0.04, W, 0.04);
    rect(g, '#262a30', 0, 0, 0.03, H); rect(g, '#555b64', W - 0.03, 0, 0.03, H);
    vgrad(g, 0.45, 0.3, 0.6, 2.9, [[0, '#56708e'], [0.2, '#34465c'], [1, '#222e3e']]);
    rect(g, '#7d8794', 0.42, 0.27, 0.66, 0.04); rect(g, '#7d8794', 0.42, 3.2, 0.66, 0.04);
    // panel seams
    rect(g, '#2a2e34', 0, 1.8, 0.45, 0.02); rect(g, '#2a2e34', 1.05, 1.8, 0.45, 0.02);
    m.fillStyle = '#fff'; m.fillRect(0.46, 0.32, 0.58, 2.86);
  },
  f_constr(g, m, W, H, R) {
    // exposed concrete frame: slab edge, columns, dark interior with formwork and safety net
    vgrad(g, 0, 0, W, H, [[0, '#2a2622'], [1, '#3a342c']]);
    // interior props: props/shoring posts, formwork panels
    g.fillStyle = '#5a4a38'; for (let x = 0.5; x < W - 0.3; x += 0.7) g.fillRect(x, 0.3, 0.06, H - 0.6);
    rect(g, '#6e5a40', 0.3, H - 0.9, 1.2, 0.5); rect(g, '#4c5054', 2.2, H - 1.4, 1.1, 1.0);
    // slab edge (bottom) + soffit (top)
    rect(g, '#a8a59e', 0, H - 0.34, W, 0.34); speckle(g, W, 0.34, R, 60, ['#8f8c85', '#bab7b0'], 0.01, 0.04, 0.7);
    rect(g, '#8a8780', 0, 0, W, 0.24);
    // columns at the tile edges
    rect(g, '#9e9b94', 0, 0, 0.22, H); rect(g, '#b4b1aa', W - 0.22, 0, 0.22, H);
    // orange safety net across the opening (part of tiles)
    g.globalAlpha = 0.55; g.strokeStyle = '#e8762a'; g.lineWidth = 0.02;
    for (let x = 0.22; x < W - 0.22; x += 0.12) { g.beginPath(); g.moveTo(x, 0.24); g.lineTo(x, H - 0.34); g.stroke(); }
    for (let y = 0.3; y < H - 0.34; y += 0.12) { g.beginPath(); g.moveTo(0.22, y); g.lineTo(W - 0.22, y); g.stroke(); }
    g.globalAlpha = 1;
    rect(g, '#f0c020', 0.22, H - 1.25, W - 0.44, 0.06); // safety rail
    m.fillStyle = '#888'; m.fillRect(0.24, 0.26, W - 0.48, H - 0.62);
  },
  f_hotel(g, m, W, H, R) {
    // warm stone with arched windows and a string course
    rect(g, '#d6c7ab', 0, 0, W, H);
    speckle(g, W, H, R, 300, ['#c9b99c', '#e2d4ba', '#bfae90'], 0.01, 0.05, 0.5);
    for (let y = 0.4; y < H; y += 0.42) rect(g, 'rgba(120,100,70,0.25)', 0, y, W, 0.015);
    const x0 = W / 2 - 0.5;
    g.fillStyle = '#8a7a60';
    g.beginPath(); g.moveTo(x0 - 0.1, 2.85); g.lineTo(x0 - 0.1, 1.0); g.arc(W / 2, 1.0, 0.6, Math.PI, 0); g.lineTo(x0 + 1.1, 2.85); g.fill();
    const gr = g.createLinearGradient(0, 0.4, 0, 2.8); gr.addColorStop(0, '#5a6670'); gr.addColorStop(1, '#2c343c');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0, 2.8); g.lineTo(x0, 1.0); g.arc(W / 2, 1.0, 0.5, Math.PI, 0); g.lineTo(x0 + 1.0, 2.8); g.fill();
    rect(g, '#e8dcc4', x0 - 0.15, 2.8, 1.3, 0.08);
    rect(g, '#efe4cf', 0, 3.1, W, 0.1); rect(g, '#b4a486', 0, 3.2, W, 0.04);
    g.strokeStyle = '#d9cdb5'; g.lineWidth = 0.04; g.beginPath(); g.moveTo(W / 2, 0.5); g.lineTo(W / 2, 2.8); g.moveTo(x0, 1.6); g.lineTo(x0 + 1, 1.6); g.stroke();
    m.fillStyle = '#fff'; m.beginPath(); m.moveTo(x0, 2.8); m.lineTo(x0, 1.0); m.arc(W / 2, 1.0, 0.5, Math.PI, 0); m.lineTo(x0 + 1.0, 2.8); m.fill();
  },
  f_park(g, m, W, H, R) {
    // parking deck: slab edge, low wall with stripe, open dark gap with columns
    vgrad(g, 0, 0, W, H, [[0, '#1d1f22'], [1, '#2a2c30']]);
    // distant columns + car silhouettes
    rect(g, '#3c3e42', 1.2, 0.3, 0.25, 1.8); rect(g, '#3c3e42', 3.6, 0.3, 0.25, 1.8);
    g.fillStyle = '#34373c'; g.beginPath(); g.ellipse(2.4, 1.85, 0.8, 0.28, 0, Math.PI, 0); g.fill();
    rect(g, '#9a9790', 0, 0, W, 0.3);
    vgrad(g, 0, 1.9, W, H - 1.9, [[0, '#a19e96'], [1, '#8c8982']]);
    rect(g, '#e0b030', 0, 2.25, W, 0.08);
    speckle(g, W, 1.1, R, 50, ['#7f7c76'], 0.02, 0.05, 0.4);
    m.fillStyle = '#bbb'; m.fillRect(0, 0.32, W, 1.56);
  },
};

// ------------------------------------------------------------ small tiles (drawn in pixels of the inner square)
const ST = {
  gravel(g, m, S, R) {
    rect(g, '#b4b0a8', 0, 0, S, S);
    speckle(g, S, S, R, 2200, ['#9c988f', '#c8c4bb', '#8a867e', '#d4d0c6', '#a8a39a'], 1, 3);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
    blobs(m, S, S, R, 3, '#fff', 8, 22, 0.8);
  },
  deck(g, m, S, R) {
    for (let i = 0; i < 8; i++) {
      const y = i * S / 8, v = R();
      rect(g, v < 0.3 ? '#b89068' : v < 0.7 ? '#c49c72' : '#ad8660', 0, y, S, S / 8);
      g.globalAlpha = 0.15; for (let k = 0; k < 6; k++) rect(g, '#6e5038', R() * S, y + R() * S / 8, 10 + R() * 30, 1); g.globalAlpha = 1;
      rect(g, '#5e4430', 0, y + S / 8 - 1.5, S, 1.5);
      const sx = (R() * S) | 0; rect(g, '#6e5038', sx, y, 1.5, S / 8);
    }
    m.fillStyle = '#222'; m.fillRect(0, 0, S, S);
  },
  grass(g, m, S, R) {
    rect(g, '#5e8c3e', 0, 0, S, S);
    blobs(g, S, S, R, 14, '#6e9c48', 8, 20, 0.5);
    blobs(g, S, S, R, 10, '#4e7a34', 6, 16, 0.5);
    g.lineWidth = 1;
    for (let i = 0; i < 900; i++) {
      const x = R() * S, y = R() * S, v = R();
      g.strokeStyle = v < 0.4 ? '#7aac52' : v < 0.7 ? '#4a7230' : '#8cbc5e'; g.globalAlpha = 0.7;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - 2 - R() * 3); g.stroke();
    }
    g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  steel(g, m, S, R) {
    rect(g, '#a7adb3', 0, 0, S, S);
    for (let y = 0; y < S; y += 14) for (let x = (y / 14 % 2) * 7; x < S; x += 14) {
      g.fillStyle = '#c3c9cf'; g.save(); g.translate(x + 4, y + 4); g.rotate(((x + y) / 14 % 2) ? 0.8 : -0.8); g.fillRect(-4, -1.2, 8, 2.4); g.restore();
    }
    g.globalAlpha = 0.25; blobs(g, S, S, R, 6, '#7e858c', 10, 30, 0.5); g.globalAlpha = 1;
    rect(g, '#6f767d', 0, 0, S, 1.5); rect(g, '#6f767d', 0, 0, 1.5, S);
    m.fillStyle = '#333'; m.fillRect(0, 0, S, S);
  },
  concrete(g, m, S, R) {
    rect(g, '#bcbab4', 0, 0, S, S);
    blobs(g, S, S, R, 12, '#aeaca6', 10, 30, 0.4);
    speckle(g, S, S, R, 700, ['#a6a49e', '#cac8c2', '#98968f'], 1, 2);
    rect(g, '#8e8c86', 0, 0, S, 2); rect(g, '#8e8c86', 0, 0, 2, S);
    rect(g, '#c8c6c0', 0, 2, S, 1); rect(g, '#c8c6c0', 2, 0, 1, S);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); blobs(m, S, S, R, 2, '#fff', 10, 26, 0.6);
  },
  asphalt(g, m, S, R) {
    rect(g, '#4a4c50', 0, 0, S, S);
    speckle(g, S, S, R, 1500, ['#3e4044', '#5a5c60', '#36383c', '#64666a'], 1, 2);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); blobs(m, S, S, R, 3, '#fff', 8, 20, 0.7);
  },
  pooltile(g, m, S, R) {
    const n = 8, s = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = R(); rect(g, v < 0.5 ? '#e8f0f2' : v < 0.8 ? '#dce8ec' : '#cfe0e6', i * s, j * s, s, s); }
    g.fillStyle = '#a8b8bc'; for (let i = 0; i <= n; i++) { g.fillRect(i * s - 0.75, 0, 1.5, S); g.fillRect(0, i * s - 0.75, S, 1.5); }
    m.fillStyle = '#444'; m.fillRect(0, 0, S, S);
  },
  membrane(g, m, S, R) {
    rect(g, '#c4c6c8', 0, 0, S, S);
    speckle(g, S, S, R, 600, ['#b6b8ba', '#d0d2d4'], 1, 2);
    rect(g, '#a4a6a8', 0, S / 2 - 1, S, 3); rect(g, '#d8dadc', 0, S / 2 + 2, S, 1);
    rect(g, '#a4a6a8', 0, 0, S, 2);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); blobs(m, S, S, R, 3, '#fff', 10, 24, 0.7);
  },
  louvre(g, m, S, R) {
    rect(g, '#8e959c', 0, 0, S, S);
    for (let y = 0; y < S; y += 10) { vgrad(g, 0, y, S, 10, [[0, '#c6ccd2'], [0.5, '#9aa1a8'], [0.55, '#3c4046'], [1, '#5a6066']]); }
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  fan(g, m, S, R) {
    rect(g, '#a8aeb4', 0, 0, S, S);
    const c = S / 2, r = S * 0.44;
    g.fillStyle = '#2a2e33'; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5c636a';
    for (let i = 0; i < 5; i++) { g.save(); g.translate(c, c); g.rotate(i * Math.PI * 2 / 5); g.beginPath(); g.ellipse(r * 0.5, 0, r * 0.45, r * 0.16, 0.3, 0, Math.PI * 2); g.fill(); g.restore(); }
    g.fillStyle = '#80878e'; g.beginPath(); g.arc(c, c, r * 0.15, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c4cad0'; g.lineWidth = 1.2;
    for (let k = 1; k <= 5; k++) { g.beginPath(); g.arc(c, c, r * k / 5, 0, Math.PI * 2); g.stroke(); }
    for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(i * 0.785) * r, c + Math.sin(i * 0.785) * r); g.stroke(); }
    g.strokeStyle = '#6a7178'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, r + 2, 0, Math.PI * 2); g.stroke();
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  corrug(g, m, S, R) {
    for (let x = 0; x < S; x += 8) hgrad(g, x, 0, 8, S, [[0, '#7a8288'], [0.3, '#c0c6cc'], [0.6, '#9aa1a8'], [1, '#666d74']]);
    g.globalAlpha = 0.25; blobs(g, S, S, R, 5, '#6a5040', 6, 18, 0.5); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  crate(g, m, S, R) {
    for (let i = 0; i < 6; i++) { const v = R(); rect(g, v < 0.5 ? '#a8885c' : '#b89668', 0, i * S / 6, S, S / 6); rect(g, '#6a5236', 0, (i + 1) * S / 6 - 1, S, 1); }
    g.fillStyle = '#8a6c44'; g.fillRect(0, 0, S, 10); g.fillRect(0, S - 10, S, 10); g.fillRect(0, 0, 10, S); g.fillRect(S - 10, 0, 10, S);
    g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4); g.fillRect(-S * 0.7, -5, S * 1.4, 10); g.restore();
    g.fillStyle = '#4a3a28'; g.font = 'bold 14px sans-serif'; g.globalAlpha = 0.5; g.fillText('KV-07', 18, S - 18); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  panel(g, m, S, R) {
    rect(g, '#a4aab0', 0, 0, S, S);
    vgrad(g, 0, 0, S, S, [[0, '#b2b8be'], [1, '#989ea4']]);
    rect(g, '#6c7278', 0, 0, S, 2); rect(g, '#6c7278', 0, 0, 2, S); rect(g, '#6c7278', 0, S / 2, S, 1.5);
    g.fillStyle = '#7c8288'; for (const x of [6, S - 8]) for (const y of [6, S / 2 - 6, S / 2 + 6, S - 8]) { g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); }
    g.globalAlpha = 0.3; blobs(g, S, S, R, 4, '#7a7064', 6, 14, 0.5); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  hazard(g, m, S, R) {
    rect(g, '#f2c018', 0, 0, S, S);
    g.fillStyle = '#1c1c1e';
    for (let k = -S; k < S * 2; k += S / 2) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + S / 4, 0); g.lineTo(k + S / 4 - S, S); g.lineTo(k - S, S); g.fill(); }
    g.globalAlpha = 0.2; speckle(g, S, S, R, 300, ['#000', '#fff'], 1, 2); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  door(g, m, S, R) {
    rect(g, '#7a8088', 0, 0, S, S);
    rect(g, '#4a4e54', S * 0.22, S * 0.08, S * 0.56, S * 0.92);
    vgrad(g, S * 0.26, S * 0.12, S * 0.48, S * 0.88, [[0, '#8e969e'], [1, '#6e767e']]);
    rect(g, '#2e3a46', S * 0.38, S * 0.2, S * 0.24, S * 0.18);
    rect(g, '#c8ccd0', S * 0.66, S * 0.56, S * 0.06, S * 0.03);
    rect(g, '#d4b020', S * 0.26, S * 0.9, S * 0.48, S * 0.04);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); m.fillStyle = '#fff'; m.fillRect(S * 0.38, S * 0.2, S * 0.24, S * 0.18);
  },
  brick(g, m, S, R) {
    rect(g, '#6e4434', 0, 0, S, S);
    for (let y = 0, r = 0; y < S; y += 8, r++) for (let x = (r % 2) * 12 - 12; x < S; x += 24) { const v = R(); g.fillStyle = v < 0.4 ? '#8a5440' : v < 0.8 ? '#7a4836' : '#94604a'; g.fillRect(x + 1, y + 1, 22, 6); }
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  foliage(g, m, S, R) {
    rect(g, '#2e5426', 0, 0, S, S);
    for (let i = 0; i < 140; i++) {
      const x = R() * S, y = R() * S, r = 3 + R() * 7, v = R();
      g.fillStyle = v < 0.3 ? '#4a7a34' : v < 0.6 ? '#3a6a2c' : v < 0.85 ? '#5e8e40' : '#78a84e';
      for (const ox of [0, -S, S]) for (const oy of [0, -S, S]) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.7, R() * 3, 0, 7); g.fill(); }
    }
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  soil(g, m, S, R) {
    rect(g, '#4a3a2c', 0, 0, S, S);
    speckle(g, S, S, R, 1400, ['#3a2c20', '#5c4a38', '#2e241a', '#6a5a46'], 1, 3);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  unfinished(g, m, S, R) {
    rect(g, '#a6a39c', 0, 0, S, S);
    blobs(g, S, S, R, 14, '#97948d', 8, 26, 0.5);
    speckle(g, S, S, R, 800, ['#8c8982', '#b8b5ae'], 1, 2);
    g.strokeStyle = '#7a5a40'; g.lineWidth = 1.5; g.globalAlpha = 0.6;
    for (let k = 0; k < S; k += 28) { g.beginPath(); g.moveTo(k + 3, 0); g.lineTo(k + 3, S); g.stroke(); g.beginPath(); g.moveTo(0, k + 9); g.lineTo(S, k + 9); g.stroke(); }
    g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); blobs(m, S, S, R, 2, '#fff', 8, 20, 0.6);
  },
  rust(g, m, S, R) {
    rect(g, '#7a5038', 0, 0, S, S);
    blobs(g, S, S, R, 20, '#94603c', 6, 20, 0.5); blobs(g, S, S, R, 14, '#5a3a28', 4, 14, 0.5); blobs(g, S, S, R, 8, '#6e7478', 6, 16, 0.4);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  net(g, m, S, R) {
    rect(g, '#c8601e', 0, 0, S, S);
    g.strokeStyle = '#f08a3a'; g.lineWidth = 1.5;
    for (let k = 0; k < S; k += 8) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, S); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(S, k); g.stroke(); }
    g.globalAlpha = 0.3; blobs(g, S, S, R, 6, '#8a3a10', 10, 24, 0.5); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  grating(g, m, S, R) {
    rect(g, '#2a2c30', 0, 0, S, S);
    g.fillStyle = '#8e949a'; for (let x = 0; x < S; x += 7) g.fillRect(x, 0, 2.5, S);
    g.fillStyle = '#767c82'; for (let y = 0; y < S; y += 28) g.fillRect(0, y, S, 3);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  white(g, m, S) { rect(g, '#ffffff', 0, 0, S, S); m.fillStyle = '#fff'; m.fillRect(0, 0, S, S); },
  darkmetal(g, m, S, R) {
    rect(g, '#3c4046', 0, 0, S, S); speckle(g, S, S, R, 300, ['#34383e', '#464a50'], 1, 3);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  glasspanel(g, m, S, R) {
    rect(g, '#d4dade', 0, 0, S, S);
    vgrad(g, 6, 6, S - 12, S - 12, [[0, '#6e8aa0'], [1, '#34485a']]);
    g.globalAlpha = 0.25; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(10, S - 10); g.lineTo(S * 0.5, 6); g.lineTo(S * 0.65, 6); g.lineTo(26, S - 10); g.fill(); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); m.fillStyle = '#fff'; m.fillRect(6, 6, S - 12, S - 12);
  },
  machine(g, m, S, R) {
    vgrad(g, 0, 0, S, S, [[0, '#8a949c'], [1, '#6e7880']]);
    rect(g, '#4a5258', 8, 8, S - 16, 36);
    for (let i = 0; i < 3; i++) { g.fillStyle = '#d8dcd8'; g.beginPath(); g.arc(24 + i * 32, 26, 10, 0, 7); g.fill(); g.strokeStyle = '#c03020'; g.lineWidth = 2; g.beginPath(); g.moveTo(24 + i * 32, 26); g.lineTo(24 + i * 32 + 7 * Math.cos(i * 2 + 1), 26 - 7 * Math.sin(i * 2 + 1)); g.stroke(); }
    for (let y = 56; y < S - 8; y += 6) rect(g, '#5a636a', 8, y, S - 16, 3);
    rect(g, '#20e070', S - 22, 50, 8, 4); rect(g, '#f0a020', S - 34, 50, 8, 4);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); m.fillStyle = '#fff'; m.fillRect(S - 34, 50, 20, 4);
  },
  stone(g, m, S, R) {
    rect(g, '#d8d4cc', 0, 0, S, S); speckle(g, S, S, R, 500, ['#c8c4bc', '#e6e2da', '#bcb8b0'], 1, 2);
    rect(g, '#aaa69e', 0, 0, 2, S);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  concwall(g, m, S, R) {
    rect(g, '#9c9a94', 0, 0, S, S); blobs(g, S, S, R, 10, '#8e8c86', 10, 30, 0.4);
    speckle(g, S, S, R, 500, ['#8a8882', '#aeaca6'], 1, 2);
    rect(g, '#7e7c76', 0, 0, S, 1.5); rect(g, '#7e7c76', 0, 0, 1.5, S);
    g.fillStyle = '#6e6c66'; for (const x of [S * 0.25, S * 0.75]) for (const y of [S * 0.25, S * 0.75]) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
    g.globalAlpha = 0.2; vgrad(g, 0, S * 0.6, S, S * 0.4, [[0, 'rgba(60,50,40,0)'], [1, '#3c3228']]); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  container(g, m, S, R) {
    for (let x = 0; x < S; x += 10) hgrad(g, x, 0, 10, S, [[0, '#d0d0d0'], [0.2, '#ffffff'], [0.5, '#e6e6e6'], [0.8, '#bcbcbc'], [1, '#a8a8a8']]);
    rect(g, '#909090', 0, 0, S, 5); rect(g, '#909090', 0, S - 5, S, 5);
    g.globalAlpha = 0.18; blobs(g, S, S, R, 6, '#5a3a20', 6, 16, 0.5); g.globalAlpha = 1;
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  shopfront(g, m, S, R) {
    rect(g, '#2a2c30', 0, 0, S, S);
    const cols = ['#ffcf80', '#80e8ff', '#ff90d0', '#fff2d8', '#a0ffb0'];
    for (let i = 0; i < 2; i++) {
      const x = 4 + i * S / 2, c = cols[(R() * cols.length) | 0];
      rect(g, c, x, 8, S / 2 - 8, 14);
      vgrad(g, x, 30, S / 2 - 8, S - 40, [[0, '#ffe8c0'], [1, '#806848']]);
      g.globalAlpha = 0.5; rect(g, '#302820', x + 6, 50, 10, S - 62); rect(g, '#302820', x + 24, 60, 12, S - 72); g.globalAlpha = 1;
    }
    m.fillStyle = '#fff'; m.fillRect(0, 0, S, S);
  },
  sign(g, m, S, R) {
    rect(g, '#f2f2ee', 0, 0, S, S);
    rect(g, '#1e6aa8', 0, 0, S, S * 0.3); rect(g, '#d83a2a', 0, S * 0.82, S, S * 0.18);
    g.fillStyle = '#20242a'; for (let i = 0; i < 4; i++) g.fillRect(10, S * 0.38 + i * 11, S * (0.4 + R() * 0.5), 5);
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  },
  tiles(g, m, S, R) {
    const n = 4, s = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = R(); rect(g, v < 0.5 ? '#c8bca8' : v < 0.8 ? '#bcb09c' : '#d4c8b4', i * s, j * s, s, s); }
    g.fillStyle = '#8e8474'; for (let i = 0; i <= n; i++) { g.fillRect(i * s - 1, 0, 2, S); g.fillRect(0, i * s - 1, S, 2); }
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); blobs(m, S, S, R, 2, '#fff', 8, 18, 0.5);
  },
};

// ------------------------------------------------------------ world atlas
export function worldAtlas() {
  if (CACHE.world) return CACHE.world;
  const col = mk(N, N), msk = mk(N, N);
  const gc = col.getContext('2d'), gm = msk.getContext('2d');
  gc.fillStyle = '#808080'; gc.fillRect(0, 0, N, N); gm.fillStyle = '#000'; gm.fillRect(0, 0, N, N);
  const R = rng(1337);
  for (const k in CELLS) {
    const [c, r, s] = CELLS[k];
    const full = s * CELL, inner = full - 2 * PAD;
    const tc = mk(inner, inner), tm = mk(inner, inner);
    const g = tc.getContext('2d'), m = tm.getContext('2d');
    m.fillStyle = '#000'; m.fillRect(0, 0, inner, inner);
    if (FT[k]) {
      const fm = Object.values(FACADE).find((f) => f.cell === k);
      g.save(); m.save();
      g.scale(inner / fm.tw, inner / fm.fh); m.scale(inner / fm.tw, inner / fm.fh);
      FT[k](g, m, fm.tw, fm.fh, R);
      g.restore(); m.restore();
    } else if (ST[k]) ST[k](g, m, inner, R);
    // copy with wrapped padding
    const x0 = c * CELL, y0 = r * CELL;
    for (const [dst, src] of [[gc, tc], [gm, tm]]) {
      dst.save(); dst.beginPath(); dst.rect(x0, y0, full, full); dst.clip();
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) dst.drawImage(src, x0 + PAD + ox * inner, y0 + PAD + oy * inner);
      dst.restore();
    }
  }
  const a = gc.getImageData(0, 0, N, N).data, b = gm.getImageData(0, 0, N, N).data;
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { data[i * 4] = a[i * 4]; data[i * 4 + 1] = a[i * 4 + 1]; data[i * 4 + 2] = a[i * 4 + 2]; data[i * 4 + 3] = b[i * 4]; }
  // Mip chain stops at level 4 (texStorage allocates exactly these levels, so the
  // sampler can never go coarser): the 8 px cell padding then never bleeds and the
  // shader can use plain implicit-derivative sampling, whose huge derivatives at the
  // fract() tile seams just land on level 4 of the same cell. Distant surfaces fade
  // to the exact per-cell average (worldAtlasAvg) instead.
  const mips = [{ data, width: N, height: N }];
  for (let l = 1; l <= 4; l++) {
    const src = mips[l - 1], w = src.width >> 1, sd = src.data, sw = src.width;
    const d = new Uint8Array(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const i0 = ((y * 2) * sw + x * 2) * 4, i1 = i0 + sw * 4;
      for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = (sd[i0 + c] + sd[i0 + 4 + c] + sd[i1 + c] + sd[i1 + 4 + c] + 2) >> 2;
    }
    mips.push({ data: d, width: w, height: w });
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.mipmaps = mips;
  t.colorSpace = THREE.NoColorSpace; // sRGB-encoded bytes, decoded in the shader (hardware decode is slow on software GL)
  t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.flipY = false; t.needsUpdate = true;
  CACHE.world = t;
  // per-cell averages (inner rect) painted over each cell's area of a 64² texture
  const A = 64, k = N / A, avg = new Uint8Array(A * A * 4);
  for (const key in CELLS) {
    const [c, r, sz] = CELLS[key];
    const x0 = c * CELL + PAD, y0 = r * CELL + PAD, x1 = (c + sz) * CELL - PAD, y1 = (r + sz) * CELL - PAD;
    const sum = [0, 0, 0, 0]; let n = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * N + x) * 4; for (let q = 0; q < 4; q++) sum[q] += data[i + q]; n++; }
    for (let y = r * CELL / k; y < (r + sz) * CELL / k; y++) for (let x = c * CELL / k; x < (c + sz) * CELL / k; x++) for (let q = 0; q < 4; q++) avg[(y * A + x) * 4 + q] = Math.round(sum[q] / n);
  }
  const ta = new THREE.DataTexture(avg, A, A, THREE.RGBAFormat);
  ta.colorSpace = THREE.NoColorSpace; ta.minFilter = ta.magFilter = THREE.NearestFilter; ta.generateMipmaps = false;
  ta.flipY = false; ta.needsUpdate = true;
  CACHE.worldAvg = ta;
  return t;
}
export function worldAtlasAvg() { worldAtlas(); return CACHE.worldAvg; }

// ------------------------------------------------------------ billboards (invented brands only)
const ADS = [
  { bg: ['#0b1a3a', '#2a0f4a'], word: 'NOVA KOI', sub: 'midnight noodle bar', acc: '#ff5fa8', fg: '#7ff7ff', shape: 'circle' },
  { bg: ['#ff7a18', '#ff2a6a'], word: 'VYRE', sub: 'charge your reflexes', acc: '#fff3b0', fg: '#1a0a20', shape: 'bolt' },
  { bg: ['#06312e', '#0a5a4a'], word: 'HALCYON AIR', sub: 'skyports · every 4 min', acc: '#9fffd8', fg: '#eafff8', shape: 'wing' },
  { bg: ['#1a1a1f', '#36363f'], word: 'AIMYARD', sub: 'rooftop league · season 3', acc: '#ffb52e', fg: '#ffffff', shape: 'ring' },
  { bg: ['#2b0a3d', '#7a1fa2'], word: 'LUMEN-9', sub: 'see further', acc: '#ffd166', fg: '#ffffff', shape: 'eye' },
  { bg: ['#d8f3ff', '#7fc8ff'], word: 'ZEPHYRA', sub: 'clean wind · clean sky', acc: '#0a3a6a', fg: '#062440', shape: 'waves' },
  { bg: ['#3a0b0b', '#a8241f'], word: 'KAIRO DYNAMICS', sub: 'exo-frames for work', acc: '#ffcf4a', fg: '#ffffff', shape: 'hex' },
  { bg: ['#0e1f12', '#1f4a2a'], word: 'SOLACE', sub: 'sleep pods · 9 levels', acc: '#c6ff7a', fg: '#f2ffe8', shape: 'moon' },
];
function drawShape(g, s, x, y, r, c) {
  g.fillStyle = c; g.strokeStyle = c; g.lineWidth = r * 0.16;
  g.beginPath();
  switch (s) {
    case 'circle': g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(x + r * 0.3, y - r * 0.2, r * 0.55, 0, 7); g.fill(); break;
    case 'bolt': g.moveTo(x - r * 0.2, y - r); g.lineTo(x + r * 0.5, y - r); g.lineTo(x + r * 0.05, y - r * 0.1); g.lineTo(x + r * 0.55, y - r * 0.1); g.lineTo(x - r * 0.4, y + r); g.lineTo(x - r * 0.05, y + r * 0.1); g.lineTo(x - r * 0.5, y + r * 0.1); g.closePath(); g.fill(); break;
    case 'wing': for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(x - i * r * 0.18, y + i * r * 0.22, r * (1 - i * 0.15), r * 0.12, -0.35, 0, 7); g.fill(); } break;
    case 'ring': g.arc(x, y, r * 0.85, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, r * 0.35, 0, 7); g.fill(); break;
    case 'eye': g.ellipse(x, y, r, r * 0.5, 0, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill(); break;
    case 'waves': for (let i = 0; i < 3; i++) { g.beginPath(); for (let k = 0; k <= 20; k++) { const px = x - r + k * r / 10, py = y - r * 0.4 + i * r * 0.4 + Math.sin(k * 0.8) * r * 0.12; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); } break;
    case 'hex': for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; i ? g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : g.moveTo(x + r, y); } g.closePath(); g.stroke(); g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill(); break;
    case 'moon': g.arc(x, y, r, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x + r * 0.45, y - r * 0.25, r * 0.85, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over'; break;
  }
}
export function billboardAtlas() {
  if (CACHE.bill) return CACHE.bill;
  const c = mk(1024, 1024), g = c.getContext('2d');
  ADS.forEach((ad, i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 256;
    g.save(); g.beginPath(); g.rect(x, y, 512, 256); g.clip();
    const gr = g.createLinearGradient(x, y, x + 512, y + 256); gr.addColorStop(0, ad.bg[0]); gr.addColorStop(1, ad.bg[1]);
    g.fillStyle = gr; g.fillRect(x, y, 512, 256);
    // graphic backdrop: diagonal bands
    g.globalAlpha = 0.12; g.fillStyle = ad.acc;
    for (let k = -2; k < 8; k++) { g.beginPath(); g.moveTo(x + k * 90, y + 256); g.lineTo(x + k * 90 + 40, y + 256); g.lineTo(x + k * 90 + 200, y); g.lineTo(x + k * 90 + 160, y); g.fill(); }
    g.globalAlpha = 1;
    drawShape(g, ad.shape, x + 420, y + 118, 62, ad.acc);
    g.fillStyle = ad.fg; g.textBaseline = 'alphabetic';
    let fs = 78; g.font = `900 ${fs}px system-ui, sans-serif`;
    while (g.measureText(ad.word).width > 330 && fs > 30) { fs -= 4; g.font = `900 ${fs}px system-ui, sans-serif`; }
    g.fillText(ad.word, x + 26, y + 120);
    g.font = '600 24px system-ui, sans-serif'; g.globalAlpha = 0.85; g.fillText(ad.sub, x + 28, y + 162); g.globalAlpha = 1;
    g.fillStyle = ad.acc; g.fillRect(x + 28, y + 182, 120, 8);
    // ticker strip (bottom, scrolled in the shader)
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, y + 216, 512, 40);
    g.fillStyle = ad.acc; g.font = '700 22px system-ui, sans-serif';
    g.fillText(('  ' + ad.word + ' · ' + ad.sub.toUpperCase() + ' ·').repeat(2), x + 6, y + 244);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  CACHE.bill = t;
  return t;
}

// ------------------------------------------------------------ neon signs (glow drawn on black; additive)
const NEON_H = [['OPEN', '#ff4fb0'], ['YOKU', '#4ff0ff'], ['RAMEN 24', '#ffb340'], ['HOTEL', '#ff5050'], ['ZEN·BAR', '#b070ff'], ['>>>', '#6fff9a'], ['LUMO', '#4fa8ff'], ['ARCADE', '#ff6fe0']];
const NEON_V = [['KAIDO', '#4ff0ff'], ['BAR', '#ff4fb0'], ['NOVA', '#ffb340'], ['SKY', '#b070ff'], ['RYU', '#ff5050'], ['MIRA', '#6fff9a'], ['TAKO', '#4fa8ff'], ['OSU', '#ffe14f']];
function neonText(g, txt, x, y, size, col, vertical) {
  g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const draw = (fn) => {
    if (!vertical) { fn(txt, x, y); return; }
    const chars = [...txt], step = size * 1.05, y0 = y - (chars.length - 1) * step / 2;
    chars.forEach((ch, i) => fn(ch, x, y0 + i * step));
  };
  g.shadowColor = col; g.shadowBlur = size * 0.45; g.strokeStyle = col; g.lineWidth = size * 0.12;
  draw((t, a, b) => g.strokeText(t, a, b)); draw((t, a, b) => g.strokeText(t, a, b));
  g.shadowBlur = size * 0.12; g.strokeStyle = '#ffffff'; g.lineWidth = size * 0.04;
  draw((t, a, b) => g.strokeText(t, a, b));
  g.shadowBlur = 0;
}
export function neonAtlas() {
  if (CACHE.neon) return CACHE.neon;
  const c = mk(1024, 1024), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  NEON_H.forEach(([t, col], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
    g.save(); g.beginPath(); g.rect(x, y, 512, 128); g.clip();
    // tube frame
    g.shadowColor = col; g.shadowBlur = 10; g.strokeStyle = col; g.globalAlpha = 0.5; g.lineWidth = 3;
    g.strokeRect(x + 14, y + 14, 484, 100); g.globalAlpha = 1;
    let fs = 78; g.font = `800 ${fs}px system-ui, sans-serif`;
    while (g.measureText(t).width > 430 && fs > 30) { fs -= 4; g.font = `800 ${fs}px system-ui, sans-serif`; }
    neonText(g, t, x + 256, y + 66, fs, col, false);
    g.restore();
  });
  NEON_V.forEach(([t, col], i) => {
    const x = i * 128, y = 512;
    g.save(); g.beginPath(); g.rect(x, y, 128, 512); g.clip();
    g.shadowColor = col; g.shadowBlur = 10; g.strokeStyle = col; g.globalAlpha = 0.45; g.lineWidth = 3;
    g.strokeRect(x + 12, y + 12, 104, 488); g.globalAlpha = 1;
    neonText(g, t, x + 64, y + 256, Math.min(84, 440 / t.length), col, true);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  CACHE.neon = t;
  return t;
}
export const NEON_COUNT = { h: NEON_H.length, v: NEON_V.length };
export const AD_COUNT = ADS.length;

// ------------------------------------------------------------ tileable cloud noise
export function cloudTex() {
  if (CACHE.cloud) return CACHE.cloud;
  const S = 256, R = rng(99);
  const oct = [[4, 0.5], [8, 0.25], [16, 0.15], [32, 0.1]];
  const out = new Float32Array(S * S);
  for (const [cells, amp] of oct) {
    const gv = new Float32Array(cells * cells); for (let i = 0; i < gv.length; i++) gv[i] = R();
    const sm = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const fx = x / S * cells, fy = y / S * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
      const a = gv[(y0 % cells) * cells + x0 % cells], b = gv[(y0 % cells) * cells + (x0 + 1) % cells];
      const c = gv[((y0 + 1) % cells) * cells + x0 % cells], d = gv[((y0 + 1) % cells) * cells + (x0 + 1) % cells];
      out[y * S + x] += ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty) * amp;
    }
  }
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { const v = Math.max(0, Math.min(255, Math.round(out[i] * 255))); data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  CACHE.cloud = t;
  return t;
}
