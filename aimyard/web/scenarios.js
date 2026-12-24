// Scenario library for the training mode (data only; the engine is training.js).
//
// kind     'targets' tap-fire spheres | 'orbs' beam on moving spheres (tracking and
//          target switching) | 'track' beam on the bot | 'skeet' tap-fire on the bot |
//          'reflex' | 'gonogo' | 'duel' real fight against the bot
// motion   how spheres move (see MOTION in training.js)
// area     spawn volume { x:[a,b], y:[a,b], z:[a,b] } or arc: degrees left/right of the player
// life     seconds before a sphere shrinks away (counts as missed)
// hp       orbs: beam ticks needed to pop one (0 = endless tracking)
// dwell    seconds the crosshair has to stay on a sphere to pop it (nothing is shot). Every arrival
//          counts as a try, so accuracy = how often you stopped at the first attempt
// lock     the player cannot walk
// tiers    score needed for each rank (see RANKS)
//
// wall, pin, drift, strafe, air and reflex are the original drills: same ids and
// same rules, so personal bests from older versions stay valid.

export const CATS = [
  { id: 'click', name: 'Flicking', hint: 'Static targets: snap, stop, click.' },
  { id: 'dyn', name: 'Moving clicks', hint: 'Read the motion, then click.' },
  { id: 'track', name: 'Tracking', hint: 'Keep the beam glued to one target.' },
  { id: 'switch', name: 'Switching', hint: 'Finish one, snap to the next.' },
  { id: 'react', name: 'Reaction', hint: 'Pure speed and decision making.' },
  { id: 'arena', name: 'Arena', hint: 'Move, fight and aim at the same time.' },
];

export const RANKS = [
  { name: 'Bronze', c: '#c98a55' }, { name: 'Silver', c: '#b9c4ce' }, { name: 'Gold', c: '#f2c14e' },
  { name: 'Platinum', c: '#5fd6c4' }, { name: 'Diamond', c: '#6fa8ff' }, { name: 'Nova', c: '#d06bff' },
];

const click = (o) => Object.assign({ kind: 'targets', time: 60, count: 1, radius: 0.42, spread: 1, lock: true, higher: true, unit: 'pts' }, o);
const orbs = (o) => Object.assign({ kind: 'orbs', time: 45, count: 1, radius: 0.5, spread: 1, hp: 0, lock: true, higher: true, unit: 'pts' }, o);
const vsBot = (o) => Object.assign({ kind: 'track', time: 45, higher: true, unit: 'pts' }, o);

export const SCENARIOS = {
  // ---- flicking
  wall: click({ cat: 'click', name: 'Wall Flicks', desc: 'Three targets on the wall. Pop one and a new one appears.', count: 3 }),
  pin: click({ cat: 'click', name: 'Pinpoint', desc: 'One tiny target at a time, spread wide. Precision over speed.', radius: 0.2, spread: 1.5 }),
  sixer: click({ cat: 'click', name: 'Six Up', desc: 'Six big targets at once. Find a rhythm and never stop.', count: 6, radius: 0.5, spread: 1.15 }),
  micro: click({ cat: 'click', name: 'Micro Shift', desc: 'Small targets packed tightly together. Tiny, clean corrections.', count: 3, radius: 0.19, gapK: 3, area: { x: [-1.9, 1.9], y: [0.9, 3.1], z: [-10, -10] } }),
  wide: click({ cat: 'click', name: 'Wide Swing', desc: 'Targets up to 70 degrees to each side. Big, confident flicks.', count: 2, radius: 0.5, arc: 70, dist: 10 }),
  headline: click({ cat: 'click', name: 'Headline', desc: 'Everything sits at head height. Keep the crosshair level.', count: 2, radius: 0.24, area: { x: [-9, 9], y: [1.5, 1.7], z: [-12, -6] } }),
  ladder: click({ cat: 'click', name: 'Ladder', desc: 'Up and down only: the axis everybody forgets to train.', count: 2, radius: 0.32, gapK: 3, area: { x: [-0.9, 0.9], y: [0.5, 7.5], z: [-9, -9] } }),
  blink: click({ cat: 'click', name: 'Blink', desc: 'Each target shrinks away in moments. Hesitate and it is gone.', count: 2, radius: 0.5, spread: 1.1, life: 1.5 }),

  plant: click({ cat: 'click', name: 'Stop and Hold', desc: 'No shooting. Flick onto the target, stop dead and stay on it until it pops. Slip off and it starts again.', radius: 0.42, dwell: 0.35 }),
  anchor: click({ cat: 'click', name: 'Anchor', desc: 'Smaller targets and a longer hold. The crosshair has to stand like a rock.', radius: 0.27, dwell: 0.6 }),
  chain: click({ cat: 'click', name: 'Stop and Switch', desc: 'Four targets, no shooting. Land, hold for a moment, go to the next. Learn the stop, not the click.', count: 4, radius: 0.36, spread: 1.2, dwell: 0.22 }),

  // ---- moving clicks
  drift: click({ cat: 'dyn', name: 'Drifters', desc: 'Targets slide across the wall. Flick, then correct.', count: 2, radius: 0.38, spread: 1.1, moving: true }),
  toss: click({ cat: 'dyn', name: 'Popcorn', desc: 'Targets are thrown up from the floor. Catch them at the top.', count: 2, radius: 0.42, motion: 'toss' }),
  comet: click({ cat: 'dyn', name: 'Comets', desc: 'Fast crossers from both sides. Lead your click.', count: 2, radius: 0.48, motion: 'comet', speed: [9, 15] }),
  rise: click({ cat: 'dyn', name: 'Balloons', desc: 'Wobbling targets float up. Clear them before they escape.', count: 4, radius: 0.36, motion: 'rise', speed: [1.4, 2.8] }),
  bounce: click({ cat: 'dyn', name: 'Ricochet', desc: 'Small targets bouncing around the whole room.', count: 3, radius: 0.36, motion: 'bounce', speed: [4, 7], area: { x: [-7, 7], y: [0.8, 5], z: [-12, -7] } }),
  jink: click({ cat: 'dyn', name: 'Jinkers', desc: 'Targets strafe and reverse without warning. Click on the turn.', count: 2, radius: 0.4, motion: 'strafe', speed: [4, 6], hold: [0.25, 0.9] }),

  // ---- tracking
  strafe: vsBot({ cat: 'track', name: 'Strafe Track', desc: 'Keep the beam on a strafing bot. You score while you are on target.', bot: { want: 10, adad: 1 } }),
  air: vsBot({ cat: 'track', name: 'Air Track', desc: 'Track a bot that never stops bunny-hopping.', bot: { want: 10, adad: 0.4, hop: true } }),
  smooth: orbs({ cat: 'track', name: 'Glide', desc: 'One orb on a long smooth curve. Match its speed, stay relaxed.', radius: 0.45, motion: 'smooth', speed: [1, 1], area: { x: [-6.5, 6.5], y: [0.9, 5], z: [-12, -7] } }),
  thread: orbs({ cat: 'track', name: 'Thread', desc: 'A tiny orb moving slowly. Steady hands only.', radius: 0.2, motion: 'smooth', speed: [0.6, 0.6], area: { x: [-3.5, 3.5], y: [1, 3.4], z: [-9, -9] } }),
  jitter: orbs({ cat: 'track', name: 'Jitterbug', desc: 'Sudden direction changes in every direction. React, do not predict.', radius: 0.5, motion: 'react', speed: [5, 8], hold: [0.22, 0.75], area: { x: [-6, 6], y: [0.8, 4.6], z: [-10, -9] } }),
  orbit: orbs({ cat: 'track', name: 'Full Circle', desc: 'The orb runs all the way around you. Turn with it.', radius: 0.5, motion: 'orbit', speed: [0.5, 1.3], start: [0, -2.5] }),
  dive: orbs({ cat: 'track', name: 'Dive Bomb', desc: 'Steep climbs and dives. Vertical tracking under pressure.', radius: 0.5, motion: 'dive', speed: [5, 8], hold: [0.35, 0.9], area: { x: [-3.5, 3.5], y: [0.7, 7], z: [-9, -8] } }),
  close: vsBot({ cat: 'track', name: 'Point Blank', desc: 'A bot in your face, circling fast. Huge angles.', bot: { want: 4, adad: 0.8, speed: 1 } }),
  juke: vsBot({ cat: 'track', name: 'Juke', desc: 'Short strafes, dashes and the odd jump. The hardest bot to hold.', bot: { want: 9, adad: 2.2, speed: 1, dash: [1.6, 3.6], jumps: [1.5, 4] } }),

  // ---- target switching
  cross: orbs({ cat: 'switch', name: 'Crossfire', desc: 'Three strong targets. Burn one down, switch, repeat.', time: 60, count: 3, radius: 0.55, hp: 14, motion: 'strafe', speed: [1.5, 3], hold: [0.8, 2], spread: 1.1 }),
  hot: orbs({ cat: 'switch', name: 'Hot Swap', desc: 'Six weak targets. The switch is everything.', time: 60, count: 6, radius: 0.5, hp: 4, motion: 'none', spread: 1.25 }),
  swarm: orbs({ cat: 'switch', name: 'Swarm', desc: 'Five flyers crossing each other. Pick one and commit.', time: 60, count: 5, radius: 0.45, hp: 8, motion: 'bounce', speed: [3, 5.5], area: { x: [-7, 7], y: [0.8, 5.5], z: [-12, -7] } }),
  call: orbs({ cat: 'switch', name: 'Call Out', desc: 'Only the lit target takes damage. Find it, burn it, find the next.', time: 60, count: 5, radius: 0.5, hp: 7, motion: 'strafe', speed: [1, 2.2], hold: [0.8, 2], only: true, spread: 1.25 }),

  // ---- reaction
  reflex: { cat: 'react', name: 'Reflex', desc: 'Shoot the moment the target turns green. 10 rounds, average time.', rounds: 10, kind: 'reflex', lock: true, higher: false, unit: 'ms' },
  gonogo: { cat: 'react', name: 'Red Light', desc: 'Shoot green, never red. Speed is worthless without control.', time: 45, kind: 'gonogo', radius: 0.6, spread: 0.75, lock: true, higher: true, unit: 'pts' },
  snap: click({ cat: 'react', name: 'Quick Draw', desc: 'One target flashes up for a moment, then a random pause.', time: 45, radius: 0.6, life: 1.15, pause: [0.35, 1.3], spread: 0.95 }),

  // ---- arena
  skeet: { cat: 'arena', name: 'Sky Rail', desc: 'The bot is launched again and again. Hit it before it lands.', kind: 'skeet', time: 60, cd: 0.55, lock: true, higher: true, unit: 'pts', bot: { sky: [11, 15] } },
  sweep: click({ cat: 'arena', name: 'Run and Gun', desc: 'Targets all around a small arena. Keep moving, keep popping.', count: 5, radius: 0.5, map: 'pit', lock: false, roam: true }),
  dbeam: { cat: 'arena', name: 'Beam Duel', desc: 'Beam only, no cover to hide behind for long. Damage dealt minus damage taken.', kind: 'duel', weapon: 'beam', map: 'pit', time: 60, higher: true, unit: 'pts', bot: { duel: 'beam', want: 10 } },
  drail: { cat: 'arena', name: 'Rail Duel', desc: 'Rail only. Watch the sight line, dodge, answer.', kind: 'duel', weapon: 'rail', map: 'pit', time: 60, higher: true, unit: 'pts', bot: { duel: 'rail', want: 18 } },
  dall: { cat: 'arena', name: 'All Out', desc: 'Both weapons, full speed. The closest thing to a real match.', kind: 'duel', weapon: 'both', map: 'pit', time: 90, higher: true, unit: 'pts', bot: { duel: 'both' } },
};

// Playlists: run a set of drills back to back.
export const PLAYLISTS = [
  { id: 'warm', name: 'Warm-up', mins: 5, ids: ['smooth', 'wall', 'strafe', 'cross', 'reflex'] },
  { id: 'bench', name: 'Yard Benchmark', mins: 11, ids: ['wall', 'pin', 'wide', 'drift', 'toss', 'smooth', 'jitter', 'strafe', 'cross', 'swarm', 'gonogo', 'dbeam'] },
  { id: 'clicker', name: 'Click Day', mins: 7, ids: ['sixer', 'micro', 'wide', 'pin', 'comet', 'jink', 'snap'] },
  { id: 'tracker', name: 'Tracking Day', mins: 6, ids: ['smooth', 'thread', 'strafe', 'jitter', 'orbit', 'dive', 'juke'] },
  { id: 'arena', name: 'Arena Pro', mins: 6, ids: ['skeet', 'sweep', 'close', 'dbeam', 'drail', 'dall'] },
];

// ---- custom scenarios
export const CUSTOM_FIELDS = [
  // key, label, min, max, step, default
  ['count', 'Targets', 1, 10, 1, 3], ['size', 'Target size', 10, 120, 2, 42], ['speed', 'Speed', 0, 15, 0.5, 0],
  ['dist', 'Distance', 5, 21, 1, 16], ['w', 'Width', 1, 14, 0.5, 7], ['h', 'Height', 0.5, 8, 0.5, 4],
  ['hp', 'Health (beam)', 0, 40, 1, 0], ['life', 'Vanish after (s)', 0, 5, 0.1, 0], ['time', 'Length (s)', 15, 180, 15, 60],
];
export const CUSTOM_MOTIONS = ['none', 'slide', 'strafe', 'smooth', 'react', 'bounce', 'toss', 'comet', 'rise'];
export function cleanCustom(c) {
  const o = { name: String((c && c.name) || 'My drill').replace(/[\u0000-\u001f<>&"]/g, '').trim().slice(0, 22) || 'My drill', beam: !!(c && c.beam), motion: CUSTOM_MOTIONS.includes(c && c.motion) ? c.motion : 'none' };
  for (const [k, , a, b, st, d] of CUSTOM_FIELDS) { const v = +(c && c[k]); o[k] = c && c[k] !== undefined && isFinite(v) ? Math.min(b, Math.max(a, Math.round(v / st) * st)) : d; o[k] = Math.round(o[k] * 100) / 100; }
  return o;
}
export function customToScenario(c0) {
  const c = cleanCustom(c0), z = 6 - c.dist, r = c.size / 100;
  const y0 = Math.max(r + 0.1, 1.9 - c.h / 2);
  const sp = Math.max(0.5, c.speed);
  return Object.assign(c.beam ? orbs({}) : click({}), {
    cat: 'custom', custom: true, name: c.name, desc: `${c.count} x ${c.size} cm, ${c.motion === 'none' || !c.speed ? 'static' : c.motion + ' ' + c.speed + ' m/s'}, ${c.dist} m, ${c.beam ? (c.hp ? 'switching' : 'tracking') : 'clicking'}`,
    time: c.time, count: c.count, radius: r, hp: c.hp, life: c.life || undefined, gapK: 2.4,
    motion: c.speed > 0 ? (c.motion === 'slide' ? 'comet2' : c.motion) : 'none',
    speed: c.motion === 'smooth' ? [sp / 4, sp / 4] : [sp * 0.8, sp * 1.2], hold: [0.3, 1.1],
    area: { x: [-c.w, c.w], y: [y0, y0 + c.h], z: [z, z] },
  });
}

// Rank thresholds, printed by tools/calibrate.mjs (simulated players of six skill
// levels, not real people). reflex runs on the real clock and is set by hand.
export const TIERS = {
  wall: [6300, 8600, 11000, 13000, 16000, 18000],
  pin: [2100, 3200, 4300, 5900, 7300, 9100],
  sixer: [7800, 10000, 12000, 15000, 17000, 20000],
  micro: [3600, 6100, 9100, 13000, 16000, 20000],
  wide: [4400, 6000, 7800, 9600, 12000, 14000],
  headline: [3200, 5000, 6200, 8400, 10000, 12000],
  ladder: [6200, 8500, 12000, 14000, 17000, 20000],
  blink: [930, 2800, 6800, 9600, 14000, 17000],
  plant: [3800, 5000, 6600, 7200, 8600, 9300],
  anchor: [430, 1400, 2900, 4900, 5600, 6500],
  chain: [5500, 7400, 9100, 11000, 12000, 13000],
  drift: [3800, 5600, 7400, 9800, 13000, 15000],
  toss: [2300, 6100, 8800, 11000, 13000, 17000],
  comet: [950, 2200, 4200, 7600, 9700, 12000],
  rise: [3800, 6300, 8900, 11000, 14000, 17000],
  bounce: [3700, 5300, 7400, 10000, 13000, 16000],
  jink: [3800, 5500, 7800, 10000, 13000, 16000],
  strafe: [800, 1000, 1200, 1600, 1900, 2300],
  air: [470, 800, 1200, 1700, 2100, 2900],
  smooth: [1100, 1600, 2300, 3900, 4600, 5600],
  thread: [250, 450, 600, 960, 1400, 2200],
  jitter: [600, 970, 1400, 2000, 2800, 4000],
  dive: [410, 610, 830, 1500, 2100, 2900],
  close: [900, 1000, 1400, 1700, 2000, 2500],
  juke: [660, 890, 1200, 1500, 1900, 2300],
  cross: [1800, 2600, 3900, 5300, 6800, 8000],
  hot: [1800, 2700, 3700, 5100, 7000, 8700],
  swarm: [1300, 2200, 2900, 4400, 5300, 7000],
  call: [1300, 2100, 2700, 3600, 4700, 5700],
  gonogo: [1000, 2100, 2800, 3000, 3300, 3600],
  snap: [1200, 2200, 3300, 3700, 4100, 4400],
  skeet: [2900, 4400, 6000, 7400, 8500, 9500],
  sweep: [4700, 5400, 6400, 8400, 9300, 10000],
  dbeam: [640, 1100, 1400, 1800, 2100, 2300],
  drail: [1600, 1900, 2100, 2300, 2500, 2700],
  dall: [1200, 1700, 2100, 2700, 3300, 3700],
  orbit: [2200, 3100, 4200, 4900, 6100, 6600],
  reflex: [480, 420, 370, 330, 295, 265], // ms, lower is better
};
for (const id in SCENARIOS) SCENARIOS[id].tiers = TIERS[id] || null;
