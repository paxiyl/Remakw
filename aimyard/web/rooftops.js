// rooftops module (core glue, owned by the integrator).
// Turns rooftop LAYOUTS (gameplay data: rooftops/layouts.js) into colliders,
// pads, pickups, spawns and the bot's navigation graph, then hands the layout
// to the environment art kit (rooftops/cityart.js) for visuals. If the art kit
// is missing or throws, a readable greybox is drawn instead, so gameplay
// geometry never depends on art. See ROOFTOPS.md.
import * as LAY from './rooftops/layouts.js';
import * as ART from './rooftops/cityart.js';

const STREET_Y = -60;      // visual street level / bottom of building colliders
const STEP_RISE = 0.4;     // stairs step height (core step-up is 0.56)

let active = null, activeId = null;

export function init(ctx) {
  const layouts = LAY.LAYOUTS || {};
  for (const id in layouts) {
    const L = layouts[id];
    ctx.addMap(id, { name: L.name, desc: L.desc, mode: 'rooftop', killY: L.killY !== undefined ? L.killY : -12, hidden: !!L.hidden },
      () => buildLayout(ctx, id, L));
  }
  // the old rooftop arena is superseded by the rooftop set
  const firstRoof = Object.keys(layouts).find((k) => !layouts[k].hidden);
  if (firstRoof && ctx.MAP_INFO.kilowatt) {
    ctx.MAP_INFO.kilowatt.hidden = true;
    if (ctx.S.map === 'kilowatt') ctx.S.map = layouts.neon ? 'neon' : firstRoof;
  }
  ctx.on('frame', (dt, now) => {
    if (active && active.update && ctx.getMapName() === activeId) {
      try { active.update(dt, now / 1000); } catch (e) { console.error('cityart update', e); active.update = null; }
    }
  });
  ctx.on('mapBuilt', (d) => { if (d.name !== activeId) { if (active && active.dispose) active.dispose(); active = null; activeId = null; } });
  ctx.on('setting', (k) => { if (k === 'envDetail' && activeId && ctx.getMapName() === activeId) ctx.rebuildMap(); });
  // test hook: register an extra layout at runtime (not shown in the menu) — for art/QA test scenes
  const register = (id, L) => { ctx.addMap(id, { name: L.name || id, desc: L.desc || '', mode: 'rooftop', killY: L.killY !== undefined ? L.killY : -12, hidden: true }, () => buildLayout(ctx, id, L)); };
  window.__aimyardRoof = { layouts, expand: (L) => expandLayout(L), active: () => active, register };
}

// Expand a layout into flat collider records (shared by gameplay and art).
export function expandLayout(L) {
  const out = { buildings: [], parapets: [], solids: [], stairs: [] };
  for (const b of L.buildings || []) {
    const base = b.base !== undefined ? b.base : STREET_Y;
    out.buildings.push({ ...b, base });
    const ph = b.parapet || 0;
    if (ph > 0) {
      const t = b.parapetT || 0.3, open = b.open || [];
      const y0 = b.h, y1 = b.h + ph;
      if (!open.includes('n')) out.parapets.push({ b: b.id, edge: 'n', x0: b.x0, y0, z0: b.z0, x1: b.x1, y1, z1: b.z0 + t });
      if (!open.includes('s')) out.parapets.push({ b: b.id, edge: 's', x0: b.x0, y0, z0: b.z1 - t, x1: b.x1, y1, z1: b.z1 });
      if (!open.includes('w')) out.parapets.push({ b: b.id, edge: 'w', x0: b.x0, y0, z0: b.z0 + t, x1: b.x0 + t, y1, z1: b.z1 - t });
      if (!open.includes('e')) out.parapets.push({ b: b.id, edge: 'e', x0: b.x1 - t, y0, z0: b.z0 + t, x1: b.x1, y1, z1: b.z1 - t });
    }
  }
  for (const s of L.solids || []) {
    if (s.kind === 'stairs') {
      // {x0,z0,x1,z1, y0 (bottom), y1 (top), rise: '+x'|'-x'|'+z'|'-z'} — rises toward the given direction
      const n = Math.max(1, Math.ceil((s.y1 - s.y0) / STEP_RISE - 1e-6));
      const steps = [];
      const ax = s.rise[1], pos = s.rise[0] === '+';
      const a0 = ax === 'x' ? s.x0 : s.z0, a1 = ax === 'x' ? s.x1 : s.z1, span = a1 - a0;
      for (let i = 0; i < n; i++) {
        const top = s.y0 + (s.y1 - s.y0) * (i + 1) / n;
        // each step box runs from its front edge to the high end of the flight
        const lo = pos ? a0 + span * i / n : a0, hi = pos ? a1 : a1 - span * i / n;
        const r = ax === 'x' ? { x0: lo, x1: hi, z0: s.z0, z1: s.z1 } : { x0: s.x0, x1: s.x1, z0: lo, z1: hi };
        steps.push({ kind: 'step', stair: s.id, ...r, y0: s.base !== undefined ? s.base : s.y0 - 0.01, y1: top });
      }
      out.stairs.push({ ...s, steps });
      out.solids.push(...steps);
    } else out.solids.push(s);
  }
  return out;
}

function boundsOf(L, X) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const b of X.buildings) { x0 = Math.min(x0, b.x0); z0 = Math.min(z0, b.z0); x1 = Math.max(x1, b.x1); z1 = Math.max(z1, b.z1); y0 = Math.min(y0, b.h); y1 = Math.max(y1, b.h); }
  for (const s of X.solids) { if (s.noCollide) continue; x0 = Math.min(x0, s.x0); z0 = Math.min(z0, s.z0); x1 = Math.max(x1, s.x1); z1 = Math.max(z1, s.z1); y1 = Math.max(y1, s.y1); }
  return L.bounds || { x0, z0, x1, z1, y0, y1 };
}

function buildLayout(ctx, id, L) {
  const B = ctx.build;
  const X = expandLayout(L);
  for (const b of X.buildings) B.addSolid(b.x0, b.base, b.z0, b.x1, b.h, b.z1);
  for (const p of X.parapets) B.addSolid(p.x0, p.y0, p.z0, p.x1, p.y1, p.z1);
  for (const s of X.solids) if (!s.noCollide) B.addSolid(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1);
  for (const p of L.pads || []) B.addJumpPad(p.x, p.y, p.z, p.w || 2.2, p.d || 2.2, p.vel, p.color);
  for (const k of L.pickups || []) B.addPickup(k.kind, k.x, k.y, k.z);
  B.setSpawns(L.spawns || [[0, 0, 0]]);
  const bounds = boundsOf(L, X);
  ctx.setMapBounds(bounds);
  ctx.setNav(L.nav || null);
  B.setSky(L.sky !== undefined ? L.sky : 0x1a2030, L.fogNear || 60, L.fogFar || 260, L.fogColor);

  const detail = ctx.S.envDetail || 'medium';
  if (active && active.dispose) { try { active.dispose(); } catch (e) { console.error('cityart dispose', e); } }
  active = null; activeId = id;
  let ok = false;
  if (typeof ART.buildCity === 'function') {
    try { active = ART.buildCity(ctx, L, { id, detail, expanded: X, bounds, streetY: STREET_Y }) || {}; ok = true; }
    catch (e) { console.error('cityart.buildCity failed, using greybox', e); }
  }
  if (!ok) greybox(ctx, L, X);
}

// Readable fallback visuals: building masses, parapets and props, colored by kind.
const KIND_COL = { ac: 0x8d949c, vent: 0x7b838c, watertower: 0x8a6a4c, billboard: 0x30343a, skylight: 0x9fd8ff, bridge: 0x5c6670,
  walkway: 0x66707a, platform: 0x6a7480, step: 0x8c939b, crate: 0x9a7a52, wall: 0x7d848c, tank: 0x9aa2aa, greenhouse: 0xa8e0c0,
  planter: 0x5f8a4a, pool: 0x3aa0d8, girder: 0xc07a2a, scaffold: 0xb0a070, container: 0x3c7a9a, kiosk: 0x777f88 };
function greybox(ctx, L, X) {
  const B = ctx.build;
  const STYLE = { glass: 0x6d8fa8, office: 0x8a8f96, residential: 0x9a8f86, industrial: 0x7a7570, construction: 0x8f8a7a, tower: 0x7f8794 };
  for (const b of X.buildings) {
    B.addBox(b.x0, Math.max(b.base, b.h - 40), b.z0, b.x1, b.h - 0.02, b.z1, STYLE[b.style] || 0x878d94, false);
    B.addBox(b.x0 + 0.02, b.h - 0.02, b.z0 + 0.02, b.x1 - 0.02, b.h, b.z1 - 0.02, 0xa4aab0, false);
  }
  for (const p of X.parapets) B.addBox(p.x0, p.y0, p.z0, p.x1, p.y1, p.z1, 0xc8ccd0, false);
  for (const s of X.solids) B.addBox(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, KIND_COL[s.kind] || 0x8a9098, false);
}
