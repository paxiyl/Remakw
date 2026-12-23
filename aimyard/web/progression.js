// progression module: XP, levels, ranks, medals, streaks, daily/weekly
// challenges, achievements, career tab and session summary. See CONTRACT.md.
// All names, ranks, medals and announcer words are Aimyard originals.

import { SCENARIOS } from './scenarios.js';
const STORE = 'aimyard.progress';
const DAY_MS = 86400000;

// ------------------------------------------------------------------ level curve
// XP needed to go from level L to L+1.
const need = (L) => Math.round(300 + 100 * (L - 1) + 6 * (L - 1) * (L - 1));
function levelFromXP(xp) {
  let L = 1, rest = xp;
  while (rest >= need(L) && L < 999) { rest -= need(L); L++; }
  return { level: L, into: rest, need: need(L) };
}

// Rank every 5 levels.
const RANKS = [
  { name: 'Rookie', c: '#a7b4c2' },
  { name: 'Spotter', c: '#7ddc6a' },
  { name: 'Tracker', c: '#35e0c4' },
  { name: 'Marksman', c: '#4aa8ff' },
  { name: 'Sharpshooter', c: '#8a84ff' },
  { name: 'Deadeye', c: '#bb6cff' },
  { name: 'Phantom', c: '#ff5fd2' },
  { name: 'Apex', c: '#ff7045' },
  { name: 'Vanguard', c: '#ffad33' },
  { name: 'Paragon', c: '#ffe066' },
  { name: 'Yardmaster', c: '#7ff7ff' },
];
const rankIdx = (L) => Math.min(RANKS.length - 1, Math.floor(L / 5));
function rankName(L) {
  const i = rankIdx(L), r = RANKS[i];
  if (i < RANKS.length - 1) return r.name;
  const stars = Math.floor((L - 50) / 5);
  return stars > 0 ? r.name + ' ' + '\u2605'.repeat(Math.min(5, stars)) : r.name;
}
const rankColor = (L) => RANKS[rankIdx(L)].c;

// ------------------------------------------------------------------ medals
// shape: circle | hex | diamond | shield | star ; g: glyph svg (white strokes)
const MEDALS = {
  twin:    { name: 'Twin Strike', desc: 'Two frags within 4 seconds', xp: 25, c: '#ffb03a', shape: 'hex',
    g: '<path d="M17 14l-4 20M27 14l-4 20" stroke-width="4.5"/><path d="M31 18l5 6-5 6" stroke-width="3"/>' },
  tri:     { name: 'Trifecta', desc: 'Three frags, each within 4 s of the last', xp: 50, c: '#ff7045', shape: 'hex',
    g: '<path d="M14 14l-3 20M22 14l-3 20M30 14l-3 20" stroke-width="4"/><path d="M33 18l4 6-4 6" stroke-width="3"/>' },
  over:    { name: 'Overflow', desc: 'Four or more frags chained within 4 s', xp: 90, c: '#ff3d6e', shape: 'star',
    g: '<path d="M24 11v26M11 24h26M15 15l18 18M33 15L15 33" stroke-width="3"/><circle cx="24" cy="24" r="5" fill="#fff"/>' },
  crown:   { name: 'Crown Shot', desc: 'Rail frag with a headshot', xp: 30, c: '#ffd23f', shape: 'circle',
    g: '<path d="M12 31l2-14 6 7 4-10 4 10 6-7 2 14z" fill="#fff" stroke-width="2"/><path d="M12 35h24" stroke-width="3"/>' },
  sky:     { name: 'Skyshot', desc: 'Rail frag on an airborne bot', xp: 30, c: '#4aa8ff', shape: 'diamond',
    g: '<path d="M24 11l9 11h-5v12h-8V22h-5z" fill="#fff" stroke-width="1.5"/><path d="M11 37c4-3 8-3 13 0s9 3 13 0" stroke-width="2.5"/>' },
  high:    { name: 'Highflyer', desc: 'Frag while you are in the air', xp: 20, c: '#35e0c4', shape: 'circle',
    g: '<path d="M8 26c6-1 11-5 16-12 5 7 10 11 16 12-6 2-11 2-16 0-5 2-10 2-16 0z" fill="#fff" stroke-width="1.5"/><path d="M24 30v8" stroke-width="3"/>' },
  dog:     { name: 'Dogfight', desc: 'Frag with both of you airborne', xp: 45, c: '#8a84ff', shape: 'star',
    g: '<path d="M12 12l24 24M36 12L12 36" stroke-width="3.5"/><path d="M12 12h7M12 12v7M36 12h-7M36 12v7" stroke-width="3"/>' },
  long:    { name: 'Long Haul', desc: 'Frag from more than 25 m away', xp: 30, c: '#7ddc6a', shape: 'diamond',
    g: '<circle cx="30" cy="24" r="7" stroke-width="3"/><circle cx="30" cy="24" r="1.8" fill="#fff"/><path d="M8 24h3M14 24h3M20 24h2" stroke-width="3"/>' },
  untouch: { name: 'Untouched', desc: 'Frag without taking damage since you spawned (bot firing on)', xp: 25, c: '#dfe9f2', shape: 'shield',
    g: '<path d="M16 24l6 6 11-12" stroke-width="4.5"/>' },
  comeback:{ name: 'Comeback', desc: 'Frag with less than 30 health left', xp: 40, c: '#ff4d5e', shape: 'shield',
    g: '<path d="M24 35s-11-7-11-14c0-4 3-7 6-7 2 0 4 1 5 3 1-2 3-3 5-3 3 0 6 3 6 7 0 7-11 14-11 14z" stroke-width="2.5"/><path d="M25 17l-3 7h5l-3 7" stroke-width="2.5"/>' },
  laser:   { name: 'Laser Focus', desc: 'Beam frag with over 60% accuracy', xp: 30, c: '#46e6f0', shape: 'hex',
    g: '<path d="M9 24h30" stroke-width="4"/><circle cx="24" cy="24" r="6" stroke-width="2.5"/><path d="M24 12v4M24 32v4" stroke-width="2.5"/>' },
  pad:     { name: 'Pad Hopper', desc: 'Frag within 3 s of using a jump pad', xp: 25, c: '#b8f03c', shape: 'circle',
    g: '<path d="M14 36h20M16 32l16-3-16-3 16-3" stroke-width="2.5"/><path d="M24 19V9M19 14l5-5 5 5" stroke-width="3"/>' },
  blitz:   { name: 'Blitz', desc: 'Frag within 1.6 s of your first hit', xp: 35, c: '#ffe066', shape: 'diamond',
    g: '<path d="M27 9L15 26h8l-3 13 13-18h-8z" fill="#fff" stroke-width="1.5"/>' },
  rebound: { name: 'Rebound', desc: 'Frag within 10 s of respawning', xp: 20, c: '#ff9de2', shape: 'circle',
    g: '<path d="M33 18a11 11 0 1 0 2 9" stroke-width="3.5"/><path d="M34 10v9h-9" stroke-width="3.5"/>' },
  s5:      { name: 'Hot Hand', desc: '5 frags without dying', xp: 40, c: '#ffad33', shape: 'shield', streak: 5 },
  s10:     { name: 'Untamed', desc: '10 frags without dying', xp: 90, c: '#ff7045', shape: 'shield', streak: 10 },
  s15:     { name: 'Wildfire', desc: '15 frags without dying', xp: 150, c: '#ff3d6e', shape: 'star', streak: 15 },
  s20:     { name: 'Supernova', desc: '20 frags without dying', xp: 240, c: '#bb6cff', shape: 'star', streak: 20 },
  s25:     { name: 'Yard Legend', desc: '25 frags without dying (and every 5 after)', xp: 350, c: '#7ff7ff', shape: 'star', streak: 25 },
};
const FLAME = '<path d="M24 8c2 6 9 9 9 18a9 9 0 0 1-18 0c0-5 3-7 4-11 1 3 3 4 3 4 0-4 0-7 2-11z" stroke-width="2.5"/>';
const ANNOUNCE = { 3: 'WARMED UP', 5: 'HOT HAND', 10: 'UNTAMED', 15: 'WILDFIRE', 20: 'SUPERNOVA', 25: 'YARD LEGEND' };
const MULTI_WORD = { twin: 'DOUBLE DOWN', tri: 'TRIPLE TROUBLE', over: 'OVERFLOW' };

function shapePath(shape) {
  switch (shape) {
    case 'hex': return '<path d="M24 2l19 11v22L24 46 5 35V13z"/>';
    case 'diamond': return '<path d="M24 1l23 23-23 23L1 24z"/>';
    case 'shield': return '<path d="M24 2l19 6v14c0 12-8 20-19 24C13 42 5 34 5 22V8z"/>';
    case 'star': return '<path d="M24 1l6 9 10-3-2 11 9 6-9 6 2 11-10-3-6 9-6-9-10 3 2-11-9-6 9-6-2-11 10 3z"/>';
    default: return '<circle cx="24" cy="24" r="22"/>';
  }
}
let svgUid = 0;
function medalSVG(id, size = 44) {
  const m = MEDALS[id]; const u = 'pgm' + (svgUid++);
  let glyph = m.g;
  if (m.streak) glyph = FLAME + `<text x="24" y="34" text-anchor="middle" font-size="${m.streak >= 10 ? 11 : 13}" font-weight="900" fill="#fff" stroke="none" font-family="system-ui">${m.streak}</text>`;
  return `<svg class="pgsvg" width="${size}" height="${size}" viewBox="0 0 48 48"><defs><linearGradient id="${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${m.c}"/><stop offset="1" stop-color="${shade(m.c, -0.55)}"/></linearGradient></defs>
    <g fill="url(#${u})" stroke="${shade(m.c, 0.5)}" stroke-width="2">${shapePath(m.shape)}</g>
    <g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`;
}
function badgeSVG(L, size = 40) {
  const c = rankColor(L), u = 'pgb' + (svgUid++), ri = rankIdx(L);
  const pips = ri % 5 + 1, top = ri >= 5;
  let deco = '';
  for (let i = 0; i < pips; i++) { const x = 24 + (i - (pips - 1) / 2) * 5.2; deco += `<path d="M${x - 2} 37.5l2 2 2-2" />`; }
  const ring = top ? `<path d="M24 -1l23 13v24L24 49 1 36V12z" fill="none" stroke="${c}" stroke-width="1.6" opacity=".85"/>` : '';
  const fs = L >= 100 ? 13 : 17;
  return `<svg class="pgsvg" width="${size}" height="${size}" viewBox="-2 -2 52 52"><defs><linearGradient id="${u}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${shade(c, 0.15)}"/><stop offset=".55" stop-color="${shade(c, -0.35)}"/><stop offset="1" stop-color="${shade(c, -0.7)}"/></linearGradient></defs>
    ${ring}<path d="M24 3l19 11v20L24 45 5 34V14z" fill="url(#${u})" stroke="${shade(c, 0.55)}" stroke-width="2"/>
    <path d="M24 8l14 8v16l-14 8-14-8V16z" fill="rgba(0,0,0,.28)"/>
    <text x="24" y="${fs === 13 ? 29 : 30}" text-anchor="middle" font-size="${fs}" font-weight="900" font-style="italic" fill="#fff" font-family="system-ui">${L}</text>
    <g fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round">${deco}</g></svg>`;
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
  r = f(r); g = f(g); b = f(b);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ dates / rng
const dayKey = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function weekKey(t = Date.now()) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to monday
  return 'W' + dayKey(d.getTime());
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function untilMidnight() { const d = new Date(); d.setHours(24, 0, 0, 0); return d - Date.now(); }
function untilMonday() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); return d - Date.now(); }
function fmtDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h >= 24) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
  return h ? h + 'h ' + String(m).padStart(2, '0') + 'm' : m + 'm ' + String(s % 60).padStart(2, '0') + 's';
}
function fmtTime(sec) { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? h + 'h ' + m + 'm' : m + 'm ' + Math.floor(sec % 60) + 's'; }

// ------------------------------------------------------------------ challenges
// on(type, data, P) returns an increment; max:true means progress is a best-of value.
const NEW_DAILY = ['sixer', 'micro', 'wide', 'toss', 'comet', 'jink', 'smooth', 'jitter', 'orbit', 'cross', 'hot', 'swarm', 'gonogo', 'skeet', 'dbeam'];
const SCEN_NAMES = { wall: 'Wall Flicks', pin: 'Pinpoint', drift: 'Drifters', strafe: 'Strafe Track', air: 'Air Track', reflex: 'Reflex' };
const SCEN_TARGETS = { wall: 2500, pin: 1500, drift: 2000, strafe: 2000, air: 1400 };
const DAILY_POOL = [
  { id: 'd_kills', tag: 'd', text: 'Frag the bot 20 times', target: 20, xp: 250, on: (t) => t === 'kill' ? 1 : 0 },
  { id: 'd_hs', tag: 'd', text: 'Land 10 rail headshots', target: 10, xp: 300, on: (t, d) => t === 'hit' && d.headshot ? 1 : 0 },
  { id: 'd_air', tag: 'd', text: 'Frag an airborne bot 3 times', target: 3, xp: 300, on: (t, d) => t === 'kill' && d.victimAirborne ? 1 : 0 },
  { id: 'd_sky', tag: 'd', text: 'Earn a Skyshot medal', target: 1, xp: 300, on: (t, d) => t === 'medal' && d === 'sky' ? 1 : 0 },
  { id: 'd_streak', tag: 'd', text: 'Reach a 7-frag streak', target: 7, xp: 350, max: true, on: (t, d) => t === 'streak' ? d : 0 },
  { id: 'd_long', tag: 'd', text: 'Get 3 frags from over 20 m', target: 3, xp: 300, on: (t, d) => t === 'kill' && d.distance > 20 ? 1 : 0 },
  { id: 'd_beam', tag: 'd', text: 'Deal 3000 beam damage', target: 3000, xp: 250, on: (t, d) => t === 'hit' && d.weapon === 'beam' ? d.dmg : 0 },
  { id: 'd_clutch', tag: 'd', text: 'Frag the bot twice with under 50 hp', target: 2, xp: 300, on: (t, d) => t === 'kill' && d.hpLeft < 50 ? 1 : 0 },
  { id: 'd_hard', tag: 'd', text: 'Get 5 frags vs bot skill 4 or higher', target: 5, xp: 350, on: (t, d) => t === 'kill' && d.botSkill >= 4 ? 1 : 0 },
  { id: 'd_medals', tag: 'd', text: 'Earn 12 medals', target: 12, xp: 250, on: (t) => t === 'medal' ? 1 : 0 },
  { id: 'd_twin', tag: 'd', text: 'Earn a Twin Strike (2 frags in 4 s)', target: 1, xp: 350, on: (t, d) => t === 'medal' && (d === 'twin' || d === 'tri' || d === 'over') ? 1 : 0 },
  { id: 'd_highfly', tag: 'd', text: 'Frag 4 times while airborne', target: 4, xp: 300, on: (t, d) => t === 'kill' && d.playerAirborne ? 1 : 0 },
  { id: 'm_health', tag: 'm', text: 'Collect 5 health pickups', target: 5, xp: 200, on: (t, d) => t === 'pickup' && d.who === 'player' && d.kind === 'health' ? 1 : 0 },
  { id: 'm_mega', tag: 'm', text: 'Grab 2 mega health', target: 2, xp: 250, on: (t, d) => t === 'pickup' && d.who === 'player' && d.kind === 'mega' ? 1 : 0 },
  { id: 'm_pads', tag: 'm', text: 'Launch off 15 jump pads', target: 15, xp: 200, on: (t) => t === 'jumpPad' ? 1 : 0 },
  { id: 'm_maps', tag: 'm', text: 'Frag the bot on 2 different maps', target: 2, xp: 250, max: true, on: (t, d, P) => t === 'kill' ? Object.keys(P.dailyMaps || {}).length : 0 },
  { id: 's_runs', tag: 's', text: 'Complete 3 training scenarios', target: 3, xp: 250, on: (t) => t === 'scen' ? 1 : 0 },
  { id: 's_pb', tag: 's', text: 'Set a new personal best', target: 1, xp: 300, on: (t, d) => t === 'scen' && d.isBest ? 1 : 0 },
  { id: 's_reflex', tag: 's', text: 'Average under 330 ms in Reflex', target: 1, xp: 300, on: (t, d) => t === 'scen' && d.id === 'reflex' && d.score < 330 ? 1 : 0 },
  ...Object.keys(SCEN_TARGETS).map((sid) => ({ id: 's_' + sid, tag: 's', text: 'Score ' + SCEN_TARGETS[sid] + '+ in ' + SCEN_NAMES[sid], target: 1, xp: 300,
    on: (t, d) => t === 'scen' && d.id === sid && d.score >= SCEN_TARGETS[sid] ? 1 : 0 })),
  ...NEW_DAILY.map((sid) => { const sc = SCENARIOS[sid], n = sc.tiers[1]; return { id: 's_' + sid, tag: 's', text: `Score ${n}+ in ${sc.name}`, target: 1, xp: 300, on: (t, d) => t === 'scen' && d.id === sid && d.score >= n ? 1 : 0 }; }),
];
const WEEKLY_POOL = [
  { id: 'w_kills', text: 'Frag the bot 150 times', target: 150, xp: 2000, on: (t) => t === 'kill' ? 1 : 0 },
  { id: 'w_hs', text: 'Land 60 rail headshots', target: 60, xp: 2000, on: (t, d) => t === 'hit' && d.headshot ? 1 : 0 },
  { id: 'w_medals', text: 'Earn 100 medals', target: 100, xp: 2000, on: (t) => t === 'medal' ? 1 : 0 },
  { id: 'w_scen', text: 'Complete 20 training scenarios', target: 20, xp: 2000, on: (t) => t === 'scen' ? 1 : 0 },
  { id: 'w_air', text: 'Frag an airborne bot 12 times', target: 12, xp: 2000, on: (t, d) => t === 'kill' && d.victimAirborne ? 1 : 0 },
  { id: 'w_streak', text: 'Reach a 15-frag streak', target: 15, xp: 2000, max: true, on: (t, d) => t === 'streak' ? d : 0 },
];
const DPOOL = Object.fromEntries(DAILY_POOL.map((c) => [c.id, c]));
const WPOOL = Object.fromEntries(WEEKLY_POOL.map((c) => [c.id, c]));

// ------------------------------------------------------------------ achievements
const TIER_NAMES = ['I', 'II', 'III', 'IV'];
const TIER_COLORS = ['#d08a4e', '#c9d4de', '#ffd23f', '#7ff7ff'];
const TIER_XP = [100, 250, 600, 1500];
function scenPlayed(P, ctx) {
  const ids = new Set(Object.keys(P.s.scen).filter((k) => P.s.scen[k] > 0 && SCENARIOS[k]));
  if (ctx && ctx.stats) for (const k in ctx.stats) if (SCENARIOS[k] && ctx.stats[k] && ctx.stats[k].runs && ctx.stats[k].runs.length) ids.add(k);
  return ids.size;
}
const ACH = [
  { id: 'frags', name: 'Fragger', d: 'Total frags', t: [25, 250, 1000, 5000], v: (P) => P.s.kills, ic: 'over' },
  { id: 'crowns', name: 'Crown Collector', d: 'Rail headshot hits', t: [10, 100, 500, 2000], v: (P) => P.s.hsHits, ic: 'crown' },
  { id: 'skyw', name: 'Skywatcher', d: 'Frags on an airborne bot', t: [10, 100, 400, 1500], v: (P) => P.s.airVictim, ic: 'sky' },
  { id: 'wings', name: 'Wings Out', d: 'Frags while airborne', t: [10, 100, 400, 1500], v: (P) => P.s.airSelf, ic: 'high' },
  { id: 'reach', name: 'Long Arm', d: 'Frags from over 20 m', t: [10, 100, 400, 1500], v: (P) => P.s.longKills, ic: 'long' },
  { id: 'clutch', name: 'Clutch Artist', d: 'Frags with under 50 hp', t: [5, 50, 200, 800], v: (P) => P.s.clutch, ic: 'comeback' },
  { id: 'streak', name: 'Chain Reaction', d: 'Best frag streak', t: [5, 10, 20, 30], v: (P) => P.s.bestStreak, ic: 's10' },
  { id: 'rack', name: 'Medal Rack', d: 'Medals earned', t: [25, 250, 1000, 5000], v: (P) => P.s.medals, ic: 'twin' },
  { id: 'variety', name: 'Full Cabinet', d: 'Different medals earned', t: [5, 10, 15, Object.keys(MEDALS).length], v: (P) => Object.keys(P.medals).filter((k) => P.medals[k] > 0).length, ic: 'tri' },
  { id: 'hours', name: 'Yard Time', d: 'Hours played', t: [1, 5, 20, 60], v: (P) => Math.floor(P.s.time / 3600), ic: 'rebound', fmt: (n) => n + ' h' },
  { id: 'tourist', name: 'Tourist', d: 'Maps played', t: [2, 3, 5, 8], v: (P) => Object.keys(P.s.maps).filter((k) => P.s.maps[k].plays > 0).length, ic: 'pad' },
  { id: 'drills', name: 'Drill Sergeant', d: 'Different scenarios played', t: [2, 4, 6], v: (P, ctx) => scenPlayed(P, ctx), ic: 'laser' },
  { id: 'syllabus', name: 'Full Syllabus', d: 'Different drills played', t: [10, 18, 26, Object.keys(SCENARIOS).length], v: (P, ctx) => scenPlayed(P, ctx), ic: 'laser' },
  { id: 'grind', name: 'Grinder', d: 'Scenario runs completed', t: [10, 50, 200, 750], v: (P) => P.s.runs, ic: 'blitz' },
  { id: 'records', name: 'Record Breaker', d: 'Personal bests beaten', t: [5, 25, 100, 300], v: (P) => P.s.pbs, ic: 'crown' },
  { id: 'climb', name: 'Climber', d: 'Reach level', t: [5, 15, 30, 50], v: (P) => levelFromXP(P.xp).level, ic: 's25' },
  { id: 'loyal', name: 'Regular', d: 'Best daily login streak', t: [3, 7, 14, 30], v: (P) => P.login.best, ic: 'rebound' },
  { id: 'burn', name: 'Beam Burner', d: 'Beam damage dealt', t: [10000, 100000, 500000, 2000000], v: (P) => P.s.beamDmg, ic: 'laser', fmt: (n) => n >= 1000 ? Math.floor(n / 1000) + 'k' : String(n) },
  { id: 'ring', name: 'Rail Ringer', d: 'Rail hits', t: [50, 500, 2500, 10000], v: (P) => P.s.railHits, ic: 'long' },
  { id: 'pads', name: 'Pad Pilot', d: 'Jump pads used', t: [50, 500, 2000, 8000], v: (P) => P.s.pads, ic: 'pad' },
  { id: 'medic', name: 'Field Medic', d: 'Health pickups collected', t: [25, 250, 1000, 4000], v: (P) => P.s.health, ic: 'comeback' },
  { id: 'mega', name: 'Mega Mind', d: 'Mega health collected', t: [5, 50, 200, 800], v: (P) => P.s.mega, ic: 'untouch' },
  { id: 'daily', name: 'Challenger', d: 'Daily challenges completed', t: [3, 30, 150, 500], v: (P) => P.s.dailyDone, ic: 'blitz' },
  { id: 'weekly', name: 'Week Warrior', d: 'Weekly challenges completed', t: [1, 5, 20, 52], v: (P) => P.s.weeklyDone, ic: 's15' },
  { id: 'ghost', name: 'Ghost', d: 'Untouched medals', t: [10, 100, 500, 2000], v: (P) => P.medals.untouch || 0, ic: 'untouch' },
  { id: 'focus', name: 'Steady Beam', d: 'Laser Focus medals', t: [10, 100, 500, 2000], v: (P) => P.medals.laser || 0, ic: 'laser' },
  { id: 'hardmode', name: 'Bot Breaker', d: 'Frags vs bot skill 5', t: [10, 100, 500, 2000], v: (P) => P.s.skill5, ic: 'dog' },
  { id: 'multi', name: 'Chainmaker', d: 'Multi-frag medals', t: [10, 100, 400, 1500], v: (P) => (P.medals.twin || 0) + (P.medals.tri || 0) + (P.medals.over || 0), ic: 'twin' },
];

// ------------------------------------------------------------------ state
function fresh() {
  return {
    v: 1, name: 'Player', xp: 0,
    s: { kills: 0, deaths: 0, hsKills: 0, hsHits: 0, railKills: 0, beamKills: 0, beamShots: 0, beamHits: 0, railShots: 0, railHits: 0,
      beamDmg: 0, bestStreak: 0, time: 0, airVictim: 0, airSelf: 0, longKills: 0, clutch: 0, skill5: 0, health: 0, mega: 0, pads: 0,
      runs: 0, pbs: 0, medals: 0, dailyDone: 0, weeklyDone: 0, scen: {}, maps: {} },
    medals: {}, ach: {},
    daily: null, weekly: null, dailyMaps: {},
    login: { last: null, streak: 0, best: 0 },
  };
}
function load() {
  let P;
  try { P = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { P = null; }
  const F = fresh();
  if (!P || typeof P !== 'object' || !P.s) return F;
  for (const k in F) if (!(k in P) || P[k] === undefined) P[k] = F[k];
  for (const k in F.s) if (!(k in P.s)) P.s[k] = F.s[k];
  if (typeof P.xp !== 'number' || !isFinite(P.xp)) P.xp = 0;
  return P;
}

// ------------------------------------------------------------------ init
export function init(ctx) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'progression.css';
  document.head.appendChild(link);

  ctx.addDefaults({ progHud: true, progPopups: true, progAnnouncer: true, progSound: true });
  const S = ctx.S;

  let P = load();
  let dirty = false, saveT = 0;
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(P)); } catch (e) { /* storage full */ } dirty = false; saveT = 0; };
  const touch = () => { dirty = true; };
  addEventListener('pagehide', () => { if (dirty) save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save(); });

  const now = () => performance.now();
  let forceMenu = false; // scenarioDone fires just before the results screen opens
  const runDone = () => { const r = ctx.getRun(); return !!(r && r.phase === 'done'); };
  const playing = () => ctx.getState() === 'play' && !forceMenu && !runDone();
  const snd = (f, d, t, v, s) => { if (S.progSound !== false) ctx.blip(f, d, t, v, s); };
  const seq = (notes) => notes.forEach(([f, d, t, v, s, at]) => setTimeout(() => snd(f, d, t, v, s), at));

  // ---------------------------------------------------------------- public api
  ctx.progress = {
    get level() { return levelFromXP(P.xp).level; },
    get xp() { return P.xp; },
    get rank() { return rankName(levelFromXP(P.xp).level); },
    get name() { return P.name; },
    isUnlocked(id) {
      const u = (ctx.unlockables || []).find((x) => x.id === id);
      return !u || !u.level || levelFromXP(P.xp).level >= u.level;
    },
    addXP(n, reason) { addXP(n, reason, true); },
    levelForXP: (xp) => levelFromXP(xp),
    _state: () => P,
    _reset() { P = fresh(); session = null; rollDaily(); save(); hudDirty = true; hudLevel = 0; renderPlayCard(); sumCard.classList.add('hidden'); if (careerOpen()) renderCareer(); },
  };

  // ---------------------------------------------------------------- DOM: HUD
  const hud = document.getElementById('hud');
  const hudBar = document.createElement('div');
  hudBar.id = 'pgHud';
  hudBar.innerHTML = '<div class="pgBadge"></div><div class="pgTrack"><i class="pgFill"></i></div><span class="pgLv"></span><div class="pgFloats"></div>';
  hud.appendChild(hudBar);
  const hb = { badge: hudBar.querySelector('.pgBadge'), fill: hudBar.querySelector('.pgFill'), lv: hudBar.querySelector('.pgLv'), floats: hudBar.querySelector('.pgFloats') };
  const pop = document.createElement('div'); pop.id = 'pgPop'; hud.appendChild(pop);
  const banner = document.createElement('div'); banner.id = 'pgBanner'; banner.className = 'hidden'; document.body.appendChild(banner);

  let hudDirty = true, hudLevel = 0;
  function updateHud() {
    hudDirty = false;
    hudBar.classList.toggle('hidden', S.progHud === false);
    const L = levelFromXP(P.xp);
    if (L.level !== hudLevel) {
      hb.badge.innerHTML = badgeSVG(L.level, 26);
      hb.lv.textContent = 'LV ' + L.level;
      hudBar.style.setProperty('--rc', rankColor(L.level));
      if (hudLevel) { hb.fill.style.transition = 'none'; hb.fill.style.width = '0%'; void hb.fill.offsetWidth; hb.fill.style.transition = ''; }
      hudLevel = L.level;
    }
    hb.fill.style.width = (L.into / L.need * 100).toFixed(1) + '%';
  }
  function floatXP(n) {
    if (!playing() || S.progHud === false) return;
    const t = now(), last = hb.floats.lastElementChild;
    if (last && t - last._t < 350) { last._n += n; last.textContent = '+' + last._n + ' XP'; last.classList.toggle('big', last._n >= 80); return; }
    const el = document.createElement('div');
    el.className = 'pgFloat' + (n >= 80 ? ' big' : '');
    el.textContent = '+' + n + ' XP'; el._t = t; el._n = n;
    hb.floats.appendChild(el);
    while (hb.floats.children.length > 4) hb.floats.firstChild.remove();
    setTimeout(() => el.remove(), 1300);
    hudBar.classList.remove('pulse'); void hudBar.offsetWidth; hudBar.classList.add('pulse');
  }

  // popup stack (top-center): announcer, medal rows, notes
  function pushPop(el, ms) {
    pop.appendChild(el);
    while (pop.children.length > 3) pop.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 350); }, ms);
  }
  function showMedals(ids) {
    if (!ids.length || S.progPopups === false || !playing()) return;
    const row = document.createElement('div'); row.className = 'pgMedalRow';
    row.innerHTML = ids.slice(0, 4).map((id, i) => `<div class="pgMedal" style="animation-delay:${i * 0.12}s;--mc:${MEDALS[id].c}">
      <div class="pgMIcon">${medalSVG(id, 40)}<i class="pgRing" style="animation-delay:${i * 0.12 + 0.12}s"></i></div><b>${MEDALS[id].name}</b><small>+${MEDALS[id].xp} XP</small></div>`).join('')
      + (ids.length > 4 ? `<div class="pgMore">+${ids.length - 4}<small>more</small></div>` : '');
    pushPop(row, 2600);
    ids.slice(0, 4).forEach((id, i) => setTimeout(() => {
      const m = MEDALS[id]; const base = m.streak ? 520 : 700 + (m.xp > 40 ? 160 : 0);
      snd(base, 0.09, 'triangle', 0.09); setTimeout(() => snd(base * 1.5, 0.16, 'triangle', 0.08, 1.12), 70);
    }, i * 120));
  }
  function announce(text, color) {
    if (S.progAnnouncer === false || !playing()) return;
    const el = document.createElement('div'); el.className = 'pgAnn';
    el.style.setProperty('--ac', color || '#ffad33');
    el.textContent = text;
    pushPop(el, 1900);
    seq([[110, 0.35, 'sawtooth', 0.07, 2.5, 0], [220, 0.3, 'square', 0.05, 2, 60], [880, 0.25, 'triangle', 0.06, 1.3, 160]]);
  }
  function note(html, kind) {
    if (playing()) {
      if (S.progPopups === false) return;
      const el = document.createElement('div'); el.className = 'pgNote ' + (kind || '');
      el.innerHTML = html;
      pushPop(el, 2800);
    } else ctx.ui.toast(html, kind === 'ach' ? 'medal' : 'gold');
  }

  // ---------------------------------------------------------------- XP
  let session = null;
  const newSession = () => ({ xp: 0, kills: 0, deaths: 0, medals: {}, startLevel: levelFromXP(P.xp).level, challenges: 0, ach: 0, runs: 0, t: 0 });
  let inAch = false;
  function addXP(n, reason, show) {
    n = Math.round(n);
    if (!(n > 0)) return;
    const before = levelFromXP(P.xp).level;
    P.xp += n;
    if (session) session.xp += n;
    touch(); hudDirty = true;
    if (show) floatXP(n);
    const after = levelFromXP(P.xp).level;
    if (after > before) levelUp(before, after);
  }

  // level-up banner queue
  const bannerQ = []; let bannerBusy = false, bannerHeld = false;
  const releaseBanner = () => { if (bannerHeld && !bannerBusy && bannerQ.length) { bannerHeld = false; bannerBusy = true; setTimeout(nextBanner, 450); } };
  function levelUp(from, to) {
    bannerQ.push({ from, to });
    if (!bannerBusy) nextBanner();
    if (!inAch) checkAch();
    renderPlayCard();
  }
  function nextBanner() {
    if (!bannerQ.length) { bannerBusy = false; return; }
    if (forceMenu || runDone() || ctx.getState() === 'results') {
      // keep the results screen readable: announce now, play the banner when the player moves on
      const last = bannerQ[bannerQ.length - 1];
      ctx.ui.toast(`<b>LEVEL UP!</b> Level ${last.to} &middot; ${esc(rankName(last.to))}`, 'gold');
      bannerBusy = false; bannerHeld = true; return;
    }
    const b = bannerQ.shift();
    bannerBusy = true;
    const { from, to } = b;
    const rankUp = rankIdx(to) > rankIdx(from);
    const c = rankColor(to);
    const unl = (ctx.unlockables || []).filter((u) => u.level > from && u.level <= to);
    banner.style.setProperty('--rc', c);
    banner.classList.toggle('inplay', playing());
    banner.innerHTML = `<div class="pgBIn"><div class="pgBShine"></div>
      <div class="pgBBadge">${badgeSVG(to, 70)}</div>
      <div class="pgBText"><small>${rankUp ? 'RANK UP' : 'LEVEL UP'}</small><b>LEVEL ${to}</b>
      <span class="pgBRank">${esc(rankName(to))}</span></div>
      ${unl.length ? `<div class="pgBUnl"><small>UNLOCKED</small>${unl.slice(0, 4).map((u) => `<em><i>${esc(u.kind || 'item')}</i>${esc(u.name || u.id)}</em>`).join('')}${unl.length > 4 ? `<em>+${unl.length - 4} more</em>` : ''}</div>` : ''}
      </div>`;
    banner.classList.remove('hidden', 'show'); void banner.offsetWidth; banner.classList.add('show');
    const root = rankUp ? 392 : 523;
    seq([[root, 0.14, 'square', 0.07, 0, 0], [root * 1.26, 0.14, 'square', 0.07, 0, 110], [root * 1.5, 0.14, 'square', 0.07, 0, 220],
      [root * 2, 0.5, 'triangle', 0.09, 1.02, 330], [root * 3, 0.6, 'sine', 0.05, 1.0, 340]]);
    if (rankUp) seq([[root * 2.5, 0.6, 'triangle', 0.06, 1.05, 700], [root * 4, 0.5, 'sine', 0.04, 1, 820]]);
    setTimeout(() => { banner.classList.remove('show'); banner.classList.add('hidden'); nextBanner(); }, unl.length ? 3600 : 3000);
  }

  // ---------------------------------------------------------------- daily / weekly
  function rollDaily() {
    const dk = dayKey();
    if (!P.daily || P.daily.day !== dk) {
      const r = rng(hashStr('aimyard-daily-' + dk));
      const pick = (tags, taken) => {
        const list = DAILY_POOL.filter((c) => tags.includes(c.tag) && !taken.includes(c.id));
        return list[Math.floor(r() * list.length)].id;
      };
      const ids = [];
      ids.push(pick(['d'], ids)); ids.push(pick(['d'], ids)); ids.push(pick(r() < 0.5 ? ['s'] : ['m'], ids));
      P.daily = { day: dk, ids, prog: {}, done: {} };
      P.dailyMaps = {};
      touch();
    }
    const wk = weekKey();
    if (!P.weekly || P.weekly.week !== wk) {
      const r = rng(hashStr('aimyard-weekly-' + wk));
      P.weekly = { week: wk, id: WEEKLY_POOL[Math.floor(r() * WEEKLY_POOL.length)].id, prog: 0, done: false };
      touch();
    }
  }
  function track(type, data) {
    rollDaily();
    for (const id of P.daily.ids) {
      if (P.daily.done[id]) continue;
      const c = DPOOL[id]; if (!c) continue;
      const v = c.on(type, data, P);
      if (!v) continue;
      const cur = P.daily.prog[id] || 0;
      P.daily.prog[id] = c.max ? Math.max(cur, v) : cur + v;
      touch();
      if (P.daily.prog[id] >= c.target) {
        P.daily.done[id] = true; P.s.dailyDone++;
        if (session) session.challenges++;
        note(`<span class="pgChk">&#10003;</span> DAILY DONE &middot; ${esc(c.text)} <b>+${c.xp} XP</b>`, 'daily');
        seq([[660, 0.12, 'sine', 0.09, 0, 0], [990, 0.25, 'sine', 0.09, 1.2, 100]]);
        addXP(c.xp, 'daily', false);
        if (P.daily.ids.every((x) => P.daily.done[x])) {
          setTimeout(() => note('ALL DAILIES CLEARED &middot; <b>+300 XP</b> bonus', 'daily'), 900);
          addXP(300, 'bonus', false);
        }
        renderPlayCard();
      }
    }
    const w = WPOOL[P.weekly.id];
    if (w && !P.weekly.done) {
      const v = w.on(type, data, P);
      if (v) {
        P.weekly.prog = w.max ? Math.max(P.weekly.prog, v) : P.weekly.prog + v; touch();
        if (P.weekly.prog >= w.target) {
          P.weekly.done = true; P.s.weeklyDone++;
          note(`<span class="pgChk">&#10003;</span> WEEKLY DONE &middot; ${esc(w.text)} <b>+${w.xp} XP</b>`, 'daily');
          seq([[523, 0.12, 'sine', 0.09, 0, 0], [784, 0.12, 'sine', 0.09, 0, 110], [1047, 0.35, 'sine', 0.09, 1.1, 220]]);
          addXP(w.xp, 'weekly', false);
        }
      }
    }
  }

  // ---------------------------------------------------------------- achievements
  function checkAch() {
    if (inAch) return;
    inAch = true;
    let guard = 0, changed = true;
    while (changed && guard++ < 5) {
      changed = false;
      for (const a of ACH) {
        const v = a.v(P, ctx), have = P.ach[a.id] || 0;
        let tier = 0;
        for (let i = 0; i < a.t.length; i++) if (v >= a.t[i]) tier = i + 1;
        if (tier > have) {
          P.ach[a.id] = tier; touch(); changed = true;
          let xp = 0; for (let i = have; i < tier; i++) xp += TIER_XP[i];
          if (session) session.ach++;
          note(`<span class="pgTier" style="--tc:${TIER_COLORS[tier - 1]}">${TIER_NAMES[tier - 1]}</span> ACHIEVEMENT &middot; ${esc(a.name)} <b>+${xp} XP</b>`, 'ach');
          seq([[880, 0.1, 'triangle', 0.08, 0, 0], [1175, 0.1, 'triangle', 0.08, 0, 90], [1760, 0.3, 'triangle', 0.07, 1.05, 180]]);
          addXP(xp, 'achievement', false);
        }
      }
    }
    inAch = false;
  }

  // ---------------------------------------------------------------- daily login
  function login() {
    const dk = dayKey();
    if (P.login.last === dk) return;
    const yest = dayKey(Date.now() - DAY_MS);
    P.login.streak = P.login.last === yest ? P.login.streak + 1 : 1;
    P.login.best = Math.max(P.login.best, P.login.streak);
    P.login.last = dk;
    const xp = 75 + 40 * Math.min(P.login.streak - 1, 7);
    touch();
    setTimeout(() => {
      note(`<span class="pgFlame">&#9650;</span> DAY ${P.login.streak} LOGIN STREAK &middot; <b>+${xp} XP</b>`, 'daily');
      addXP(xp, 'login', false); checkAch(); renderPlayCard(); save();
    }, 900);
  }

  // ---------------------------------------------------------------- combat tracking
  let streak = 0, chain = 0, lastKillT = -1e9, padT = -1e9, reboundUntil = 0, hurt = false, engageT = 0;
  let snapS = 0, snapH = 0, dmgAcc = 0, curMap = null, lastDuelMap = null, playMark = 0;
  const inRun = () => !!ctx.getRun();

  ctx.on('playStart', (d) => {
    if (!session) session = newSession();
    curMap = d.map;
    if (d.mode === 'duel') {
      if (d.map !== lastDuelMap) { streak = 0; chain = 0; hurt = false; engageT = 0; snapS = ctx.player.beamShots; snapH = ctx.player.beamHits; }
      lastDuelMap = d.map;
      const mi = ctx.MAP_INFO[d.map];
      if (!mi || !mi.hidden) { const m = P.s.maps[d.map] || (P.s.maps[d.map] = { plays: 0, t: 0, k: 0 }); m.plays++; }
    } else lastDuelMap = null; // scenarios rebuild the map, so the duel restarts fresh
    rollDaily(); touch(); hudDirty = true;
    pop.innerHTML = '';
    releaseBanner();
    checkAch();
  });
  ctx.on('shot', (d) => {
    if (inRun()) return;
    if (d.weapon === 'beam') P.s.beamShots += 4; else P.s.railShots++;
  });
  ctx.on('hit', (d) => {
    track('hit', d);
    if (d.scenario || inRun()) return;
    if (d.weapon === 'beam') { P.s.beamHits++; P.s.beamDmg += d.dmg; } else { P.s.railHits++; if (d.headshot) P.s.hsHits++; }
    if (!engageT) { engageT = now(); snapS = ctx.player.beamShots - 1; snapH = ctx.player.beamHits - 1; }
    dmgAcc += d.dmg;
    let xp = 0;
    while (dmgAcc >= 20) { dmgAcc -= 20; xp++; }
    if (d.weapon === 'rail') xp += d.headshot ? 5 : 2;
    if (xp) addXP(xp, 'hit', false);
    touch();
  });
  ctx.on('damageTaken', () => { hurt = true; });
  ctx.on('death', () => {
    P.s.deaths++;
    if (session) session.deaths++;
    if (streak >= 5) note(`Streak ended at <b>${streak}</b>`, 'end');
    streak = 0; chain = 0; hurt = false; reboundUntil = now() + 10000;
    touch(); checkAch();
  });
  ctx.on('pickup', (d) => {
    if (d.who !== 'player') return;
    if (d.kind === 'mega') P.s.mega++; else P.s.health++;
    track('pickup', d); touch();
    addXP(d.kind === 'mega' ? 10 : 3, '', false);
  });
  ctx.on('jumpPad', () => { padT = now(); P.s.pads++; track('jumpPad'); touch(); });

  ctx.on('kill', (d) => {
    const t = now();
    const s = P.s;
    s.kills++; if (session) session.kills++;
    if (d.weapon === 'rail') { s.railKills++; if (d.headshot) s.hsKills++; } else s.beamKills++;
    if (d.victimAirborne) s.airVictim++;
    if (d.playerAirborne) s.airSelf++;
    if (d.distance > 20) s.longKills++;
    if (d.hpLeft < 50) s.clutch++;
    if (d.botSkill >= 5) s.skill5++;
    const map = d.map || curMap;
    if (map) { const m = s.maps[map] || (s.maps[map] = { plays: 0, t: 0, k: 0 }); m.k++; P.dailyMaps[map] = 1; }
    streak++; s.bestStreak = Math.max(s.bestStreak, streak);
    chain = t - lastKillT < 4000 ? chain + 1 : 1; lastKillT = t;

    // XP: base by bot skill plus style bonuses
    const skill = d.botSkill || 3;
    let xp = 20 + 6 * (skill - 1);
    if (d.headshot) xp += 15;
    if (d.victimAirborne) xp += 10;
    if (d.playerAirborne) xp += 8;
    if (d.distance > 20) xp += 10;
    if (d.hpLeft > 0 && d.hpLeft < 50) xp += 12;

    const medals = [];
    if (chain === 2) medals.push('twin'); else if (chain === 3) medals.push('tri'); else if (chain >= 4) medals.push('over');
    if (d.weapon === 'rail' && d.headshot) medals.push('crown');
    if (d.weapon === 'rail' && d.victimAirborne) medals.push('sky');
    if (d.playerAirborne && d.victimAirborne) medals.push('dog'); else if (d.playerAirborne) medals.push('high');
    if (d.distance > 25) medals.push('long');
    if (S.botFire && !hurt) medals.push('untouch');
    if (d.hpLeft > 0 && d.hpLeft < 30) medals.push('comeback');
    if (d.weapon === 'beam') {
      const ds = ctx.player.beamShots - snapS, dh = ctx.player.beamHits - snapH;
      if (ds >= 20 && dh / ds > 0.6) medals.push('laser');
    }
    if (t - padT < 3000) medals.push('pad');
    if (engageT && t - engageT < 1600) medals.push('blitz');
    if (t < reboundUntil) { medals.push('rebound'); reboundUntil = 0; }
    const sm = streak >= 25 && streak % 5 === 0 ? 's25' : { 5: 's5', 10: 's10', 15: 's15', 20: 's20' }[streak];
    if (sm) medals.unshift(sm);
    engageT = 0; snapS = ctx.player.beamShots; snapH = ctx.player.beamHits;

    for (const id of medals) {
      P.medals[id] = (P.medals[id] || 0) + 1; s.medals++;
      if (session) session.medals[id] = (session.medals[id] || 0) + 1;
      xp += MEDALS[id].xp;
    }
    touch();
    addXP(xp, '', true);
    showMedals(medals);
    const multi = medals.find((m) => MULTI_WORD[m]);
    if (ANNOUNCE[streak] || (streak > 25 && streak % 5 === 0)) {
      announce(ANNOUNCE[streak] || 'LEGEND \u00d7' + (streak / 5 - 4), streak >= 20 ? '#c78bff' : streak >= 10 ? '#ff5f45' : '#ffad33');
    } else if (multi) announce(MULTI_WORD[multi], '#ff7045');
    track('kill', d);
    for (const id of medals) track('medal', id);
    track('streak', streak);
    checkAch();
  });

  ctx.on('scenarioDone', (d) => {
    forceMenu = true;
    try { onScenarioDone(d); } finally { forceMenu = false; }
  });
  function onScenarioDone(d) {
    const s = P.s;
    s.runs++; s.scen[d.id] = (s.scen[d.id] || 0) + 1;
    if (session) session.runs++;
    const st = ctx.stats && ctx.stats[d.id];
    const runs = st && st.runs ? st.runs.length : 1;
    let xp = 80 + Math.round(Math.max(0, Math.min(100, d.acc || 0)) * 0.8);
    let extra = '';
    if (!SCENARIOS[d.id]) xp = Math.round(xp / 2); // custom drills can be made trivial: no bonuses
    else if (runs <= 1) { xp += 100; extra = ' &middot; first run bonus'; } else if (d.isBest) { xp += 200; s.pbs++; extra = ' &middot; NEW BEST bonus'; }
    touch();
    addXP(xp, '', false);
    note(`TRAINING COMPLETE &middot; <b>+${xp} XP</b>${extra}`, 'daily');
    track('scen', d);
    checkAch();
    save();
  }

  ctx.on('frame', (dt, t, state) => {
    if (state === 'play') {
      P.s.time += dt; if (session) session.t += dt;
      if (curMap && !inRun() && P.s.maps[curMap]) P.s.maps[curMap].t += dt;
      playMark += dt;
      if (playMark > 60) { playMark = 0; checkAch(); }
      dirty = true;
      if (hudDirty) updateHud();
    }
    if (dirty) { saveT += dt; if (saveT > 8) save(); }
  });

  // ---------------------------------------------------------------- PLAY tab card + session summary
  const tPlay = document.getElementById('tPlay');
  const playCard = document.createElement('div'); playCard.id = 'pgPlayCard';
  const sumCard = document.createElement('div'); sumCard.id = 'pgSummary'; sumCard.className = 'hidden';
  if (tPlay) { tPlay.insertBefore(sumCard, tPlay.firstChild); tPlay.insertBefore(playCard, tPlay.firstChild); }
  playCard.addEventListener('click', () => { const b = document.querySelector('.tab[data-tab="tProg"]'); if (b) b.click(); });
  function renderPlayCard() {
    rollDaily();
    const L = levelFromXP(P.xp), c = rankColor(L.level);
    const dd = P.daily.ids.filter((x) => P.daily.done[x]).length;
    playCard.style.setProperty('--rc', c);
    playCard.innerHTML = `${badgeSVG(L.level, 32)}<div class="pgPCMain"><div class="pgPCTop"><b>${esc(P.name)}</b><span style="color:${c}">${esc(rankName(L.level))}</span><em>LV ${L.level} &middot; ${L.into.toLocaleString()} / ${L.need.toLocaleString()} XP</em></div>
      <div class="pgBarS"><i style="width:${(L.into / L.need * 100).toFixed(1)}%"></i></div></div>
      <div class="pgPCSide"><span class="pgDots">${P.daily.ids.map((x) => `<i class="${P.daily.done[x] ? 'on' : ''}"></i>`).join('')}</span><small>DAILY ${dd}/3${P.login.streak > 1 ? ` <span class="pgStreakTag">&#9650;${P.login.streak}d</span>` : ''}</small></div><span class="pgGo">&rsaquo;</span>`;
  }
  function renderSummary() {
    const ss = session; session = null;
    if (!ss || (ss.xp <= 0 && ss.kills === 0 && ss.runs === 0)) return;
    const L = levelFromXP(P.xp);
    const medalIds = Object.keys(ss.medals).sort((a, b) => ss.medals[b] - ss.medals[a]);
    const mcount = medalIds.reduce((a, k) => a + ss.medals[k], 0);
    sumCard.innerHTML = `<button class="pgX" aria-label="dismiss">&times;</button>
      <p class="pgSumH">LAST SESSION &middot; ${fmtTime(ss.t)}</p>
      <div class="pgSumRow"><div class="pgSumXP"><b class="pgXPnum">+0</b><small>XP</small></div>
      <div><b>${ss.kills}</b><small>frags</small></div><div><b>${ss.deaths}</b><small>deaths</small></div>
      ${ss.runs ? `<div><b>${ss.runs}</b><small>drills</small></div>` : ''}<div><b>${mcount}</b><small>medals</small></div>
      ${ss.challenges ? `<div><b>${ss.challenges}</b><small>challenges</small></div>` : ''}
      ${L.level > ss.startLevel ? `<div class="pgSumLv"><b>LV ${ss.startLevel}&rarr;${L.level}</b><small>level up!</small></div>` : ''}</div>
      ${medalIds.length ? `<div class="pgSumMedals">${medalIds.slice(0, 10).map((k) => `<span title="${esc(MEDALS[k].name)}">${medalSVG(k, 26)}<i>${ss.medals[k]}</i></span>`).join('')}</div>` : ''}`;
    sumCard.classList.remove('hidden', 'in'); void sumCard.offsetWidth; sumCard.classList.add('in');
    sumCard.querySelector('.pgX').addEventListener('click', (e) => { e.stopPropagation(); sumCard.classList.add('hidden'); });
    const num = sumCard.querySelector('.pgXPnum'), to = ss.xp, t0 = performance.now();
    const tick = () => { const f = Math.min(1, (performance.now() - t0) / 900); num.textContent = '+' + Math.round(to * (1 - Math.pow(1 - f, 3))); if (f < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  ctx.on('menuOpen', () => {
    pop.innerHTML = '';
    releaseBanner();
    renderSummary();
    renderPlayCard();
    checkAch();
    if (dirty) save();
    if (careerOpen()) renderCareer();
  });

  // ---------------------------------------------------------------- CAREER tab
  const tab = ctx.ui.tab('tProg');
  tab.innerHTML = `<div id="pgCareer">
    <div class="pgProfile" id="pgProfile"></div>
    <p class="label full pgH">Lifetime stats</p><div class="pgStats" id="pgStats"></div>
    <p class="label full pgH">Challenges <span class="pgReset" id="pgDailyReset"></span></p><div id="pgDaily"></div>
    <p class="label full pgH">Medal case <span class="pgCount" id="pgMedalCount"></span></p><div class="pgMedalGrid" id="pgMedals"></div>
    <p class="label full pgH">Achievements <span class="pgCount" id="pgAchCount"></span></p><div class="pgAchGrid" id="pgAch"></div>
    <p class="label full pgH">Upcoming unlocks</p><div class="pgUnlocks" id="pgUnlocks"></div>
    <p class="label full pgH">Career options</p>
    <div class="settings pgOpts">
      <label>XP bar in HUD <input type="checkbox" id="pgOHud"></label>
      <label>Medal popups <input type="checkbox" id="pgOPop"></label>
      <label>Streak announcer <input type="checkbox" id="pgOAnn"></label>
      <label>Reward sounds <input type="checkbox" id="pgOSnd"></label>
      <button id="pgResetBtn" class="pgDanger">RESET CAREER</button>
    </div></div>`;
  const $ = (id) => document.getElementById(id);
  ctx.ui.bindSetting($('pgOHud'), 'progHud', 'bool', () => { hudDirty = true; });
  ctx.ui.bindSetting($('pgOPop'), 'progPopups', 'bool');
  ctx.ui.bindSetting($('pgOAnn'), 'progAnnouncer', 'bool');
  ctx.ui.bindSetting($('pgOSnd'), 'progSound', 'bool');
  let resetArm = 0;
  $('pgResetBtn').addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (Date.now() - resetArm < 3000) { ctx.progress._reset(); b.textContent = 'RESET CAREER'; resetArm = 0; ctx.ui.toast('Career reset', ''); return; }
    resetArm = Date.now(); b.textContent = 'TAP AGAIN TO CONFIRM';
    setTimeout(() => { if (resetArm && Date.now() - resetArm >= 2900) b.textContent = 'RESET CAREER'; }, 3100);
  });
  const careerOpen = () => !tab.classList.contains('hidden') && ctx.getState() !== 'play';

  function renderCareer() {
    rollDaily();
    const L = levelFromXP(P.xp), c = rankColor(L.level), s = P.s, ri = rankIdx(L.level);
    const nextRank = ri < RANKS.length - 1 ? RANKS[ri + 1] : null;
    // profile
    $('pgProfile').style.setProperty('--rc', c);
    $('pgProfile').innerHTML = `<div class="pgPBadge">${badgeSVG(L.level, 80)}</div>
      <div class="pgPMain">
        <input id="pgName" maxlength="16" value="${esc(P.name)}" spellcheck="false" autocomplete="off" aria-label="player name">
        <div class="pgPRank" style="color:${c}">${esc(rankName(L.level))} <em>&middot; Level ${L.level}</em></div>
        <div class="pgBarL"><i style="width:${(L.into / L.need * 100).toFixed(1)}%"></i><span>${L.into.toLocaleString()} / ${L.need.toLocaleString()} XP</span></div>
        <div class="pgPMeta"><span>${P.xp.toLocaleString()} total XP</span>${nextRank ? `<span>next rank <b style="color:${nextRank.c}">${nextRank.name}</b> at LV ${(ri + 1) * 5}</span>` : ''}
        <span class="pgStreakTag">&#9650; ${P.login.streak}-day streak <small>(best ${P.login.best})</small></span></div>
      </div>`;
    const nameEl = $('pgName');
    nameEl.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nameEl.blur(); });
    nameEl.addEventListener('keyup', (e) => e.stopPropagation());
    nameEl.addEventListener('change', () => { P.name = nameEl.value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16) || 'Player'; nameEl.value = P.name; save(); renderPlayCard(); });

    // stats
    const kd = s.deaths ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '--';
    let fav = '--', favT = 0;
    for (const k in s.maps) { const mi = ctx.MAP_INFO[k]; if (mi && mi.hidden) continue; if (s.maps[k].t > favT) { favT = s.maps[k].t; fav = mi ? mi.name : k; } }
    const tiles = [['Frags', s.kills.toLocaleString()], ['Deaths', s.deaths.toLocaleString()], ['K/D', kd], ['Best streak', s.bestStreak],
      ['Beam accuracy', pct(s.beamHits, s.beamShots)], ['Rail accuracy', pct(s.railHits, s.railShots)], ['Headshot rail frags', pct(s.hsKills, s.railKills)], ['Medals', s.medals.toLocaleString()],
      ['Time played', fmtTime(s.time)], ['Favorite map', esc(fav)], ['Drills run', s.runs], ['Personal bests', s.pbs]];
    $('pgStats').innerHTML = tiles.map(([k, v]) => `<div><b>${v}</b><small>${k}</small></div>`).join('');

    // challenges
    const row = (c, prog, done, weekly) => {
      const p = Math.min(1, prog / c.target), pr = Math.min(prog, c.target);
      const pv = c.target >= 1000 ? pr.toLocaleString() + ' / ' + c.target.toLocaleString() : pr + ' / ' + c.target;
      return `<div class="pgCh${done ? ' done' : ''}${weekly ? ' weekly' : ''}"><span class="pgChTag">${weekly ? 'WEEK' : 'DAY'}</span>
        <div class="pgChMain"><b>${esc(c.text)}</b><div class="pgBarS"><i style="width:${(p * 100).toFixed(1)}%"></i></div></div>
        <span class="pgChProg">${done ? '&#10003; DONE' : pv}</span><span class="pgChXP">+${c.xp} XP</span></div>`;
    };
    let dh = P.daily.ids.map((id) => DPOOL[id] ? row(DPOOL[id], P.daily.prog[id] || 0, !!P.daily.done[id]) : '').join('');
    const w = WPOOL[P.weekly.id];
    if (w) dh += row(w, P.weekly.prog, P.weekly.done, true);
    dh += `<p class="pgChNote">Clear all three dailies for a <b>+300 XP</b> bonus &middot; weekly resets in <span id="pgWeekReset"></span></p>`;
    $('pgDaily').innerHTML = dh;
    updateCountdown();

    // medals
    const mids = Object.keys(MEDALS);
    $('pgMedalCount').textContent = mids.filter((k) => P.medals[k]).length + ' / ' + mids.length;
    $('pgMedals').innerHTML = mids.map((k) => { const n = P.medals[k] || 0;
      return `<div class="pgMC${n ? '' : ' locked'}">${medalSVG(k, 36)}<b>${MEDALS[k].name}</b><small>${n ? '&times;' + n.toLocaleString() : esc(MEDALS[k].desc)}</small></div>`; }).join('');

    // achievements
    let got = 0, totalT = 0;
    $('pgAch').innerHTML = ACH.map((a) => {
      const tiers = a.t.length, have = P.ach[a.id] || 0, v = a.v(P, ctx);
      got += have; totalT += tiers;
      const next = have < tiers ? a.t[have] : a.t[tiers - 1];
      const prevT = have > 0 ? a.t[have - 1] : 0;
      const p = have >= tiers ? 1 : Math.max(0, Math.min(1, (v - prevT) / (next - prevT)));
      const f = a.fmt || ((n) => n.toLocaleString());
      const tc = have ? TIER_COLORS[have - 1] : '#56616c';
      return `<div class="pgA${have ? '' : ' locked'}${have >= tiers ? ' max' : ''}" style="--tc:${tc}">
        <div class="pgAIc">${medalSVG(a.ic, 30)}</div><div class="pgAM"><b>${esc(a.name)}</b>
        <small>${esc(a.d)} &middot; ${have >= tiers ? 'complete' : f(Math.min(v, next)) + ' / ' + f(next)}</small>
        <div class="pgAFoot"><span class="pgPips">${Array.from({ length: tiers }, (_, i) => `<i class="${i < have ? 'on' : ''}" style="--pc:${TIER_COLORS[i]}"></i>`).join('')}</span>
        <div class="pgBarS"><i style="width:${(p * 100).toFixed(1)}%"></i></div></div></div></div>`;
    }).join('');
    $('pgAchCount').textContent = got + ' / ' + totalT + ' tiers';

    // unlocks
    const ul = (ctx.unlockables || []).filter((u) => u.level).slice().sort((a, b) => a.level - b.level);
    const upcoming = ul.filter((u) => u.level > L.level).slice(0, 8);
    const recent = ul.filter((u) => u.level <= L.level).slice(-3);
    $('pgUnlocks').innerHTML = !ul.length ? '<p class="pgEmpty">Level up to unlock new crosshairs, guns and more.</p>'
      : recent.map((u) => `<div class="pgU got"><span class="pgULv">LV ${u.level}</span><b>${esc(u.name || u.id)}</b><small>${esc(u.kind || '')}</small><em>&#10003;</em></div>`).join('')
        + upcoming.map((u) => `<div class="pgU"><span class="pgULv" style="color:${rankColor(u.level)}">LV ${u.level}</span><b>${esc(u.name || u.id)}</b><small>${esc(u.kind || '')}</small><em class="pgLock"></em></div>`).join('')
        + (upcoming.length ? '' : '<p class="pgEmpty">Everything unlocked. Respect.</p>');
  }
  function updateCountdown() {
    const a = $('pgDailyReset'), b = $('pgWeekReset');
    if (a) a.textContent = 'new dailies in ' + fmtDur(untilMidnight());
    if (b) b.textContent = fmtDur(untilMonday());
  }
  setInterval(() => {
    if (!careerOpen()) return;
    if (P.daily && P.daily.day !== dayKey()) { renderCareer(); renderPlayCard(); return; }
    updateCountdown();
  }, 1000);
  ctx.on('tabOpen', (id) => { if (id === 'tProg') renderCareer(); if (id === 'tPlay') renderPlayCard(); });

  // ---------------------------------------------------------------- boot
  rollDaily();
  login();
  renderPlayCard();
  checkAch();
  save();
}
