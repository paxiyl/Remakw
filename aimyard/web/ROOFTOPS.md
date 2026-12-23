# Aimyard rooftop maps: contract

Aimyard is an ORIGINAL fast arena FPS. Every map, building, sign, logo, name and
texture must be our own design. Do not recreate maps, landmarks or branding from
any other game (Quake/Quake Live, Mirror's Edge, Titanfall, CS, Valorant,
Overwatch, Apex, ...) or real companies. Billboard text uses invented words or
abstract graphics.

## Pipeline (do not change; integrator owns these)
- `web/rooftops.js`: glue. For each entry of `LAYOUTS` it registers a map
  (`mode: 'rooftop'`), creates all colliders, jump pads, pickups and spawns,
  installs the bot's nav graph, then calls the art kit
  `buildCity(ctx, layout, opts)`. If the art kit throws, a greybox is drawn.
- `web/game.js`: core (physics, bot, loop). `ctx` API in `web/CONTRACT.md`.
- Test hooks: `window.__aimyard` (`startGame`, `openMenu`, `S`, `player`, `bot`,
  `setMove(f,s)`, `setJump(bool)`, `dash()`, `simStep(n, withBot)`, `getBoxes()`,
  `getNav()`, `getKillY()`, `getSpawns()`, `getPads()`, `getFps()`),
  `window.__aimyardRoof` (`layouts`, `expand(L)`, `active()`), `window.__aimyardCtx`.

## File ownership
| file | owner |
|---|---|
| `web/rooftops/layouts.js` | Level designer (gameplay data only) |
| `web/rooftops/cityart.js` (+ optional `web/rooftops/art/*.js`) | Environment artist (visuals only) |
| `web/graphics.js`, `web/perf.js` (new) | Rendering & performance engineer |
| `web/game.js`, `web/rooftops.js`, `index.html`, `style.css`, docs | Integrator (main agent) |
| QA scripts in `/tmp/claude-0/s/865026842169/scratchpad/qa/` | QA |

Never edit a file you don't own. Report needed core changes to the integrator.

## Coordinates
Meters. +y up. North = -z, south = +z, west = -x, east = +x. Roof surfaces are
the playable floors, mostly y = 0 .. 16. Street level (visual) y = -60. Falling
below the layout's `killY` (default -12) kills you (the bot too).

## Movement facts (measured with the real physics, 125 Hz fixed step)
Player box: radius 0.42, height 1.75, eye 1.55. Ground max speed 10 m/s
(bunny-hopping/air-strafing can reach ~12-14). Step-up 0.56 on the ground.
Jump: v=8.4, g=25, apex +1.38 m, airtime 0.67 s on flat.
**Air dash** (new, one per airtime, recharges on landing, 0.35 s cooldown): sets
horizontal speed to max(13, current) toward the move input (or the look direction
without input) and vertical speed to max(vy, 2.6). Adds about +0.12 m height at apex.

Horizontal distance from the takeoff edge to the landing point, starting at
10 m/s ground speed (same height = 0, up = landing higher, down = lower):

| move | +1.0 up | same | -3 | -6 | -10 |
|---|---|---|---|---|---|
| standing jump (0 m/s) | 1.3 | 2.2 | 4.3 | 6.1 | 7.9 |
| running jump | 5.1 | 6.6 | 9.3 | 11.0 | 12.9 |
| run + jump + dash at apex | 7.3 | 9.2 | 12.5 | 14.8 | 17.2 |
| run + jump + late dash (best) | 8.0 | 10.1 | 13.5 | 15.9 | 18.3 |
| bhop 14 m/s + dash at apex | 9.0 | 11.0 | 14.6 | 17.0 | 19.6 |

Design rules derived from these (the landing roof edge counts; leave 0.5 m margin):
- Walkable climb onto something from standing still: <= 1.2 m. Steps <= 0.5 m.
- Quick hop gaps: 2-4 m (any jump). Running-jump gaps: <= 5.5 m same height.
- **Dash gaps**: 6.5-8.5 m same height (needs jump + dash). Risky/expert gaps:
  9-9.5 m same height or longer when dropping. Never longer than the "best" row.
- Going up: max +1.2 m per jump. Use stairs, pads or dash-assisted drops elsewhere.
- Jump pads: `vel [vx, vy, vz]`; vy 12-16 gives 2.9-5.1 m height. Pads must land on a roof.

## Layout format (`web/rooftops/layouts.js`)
```js
export const LAYOUTS = {
  neon: {
    name: 'Neon District', desc: 'one line', theme: 'neon',  // theme key for the art kit
    killY: -12,
    sky: 0x0b0f1e, fogNear: 60, fogFar: 260, fogColor: 0x1a1430,  // fallback; art kit may override
    bounds: { x0, z0, x1, z1 },        // optional: playable area (computed if omitted)
    buildings: [ { id: 'A', x0, z0, x1, z1, h, style: 'glass'|'office'|'residential'|'industrial'|'construction'|'tower'|'hotel'|'parking'|'greenhouse',
                   parapet: 0.35, parapetT: 0.3, open: ['n','e'] /* edges without parapet */,
                   roof: 'flat'|'gravel'|'deck'|'garden'|'pool'|'helipad'|'steel'|'unfinished', facade?: string, accent?: color, base?: y } ],
    solids: [   // every collider ON roofs. Axis-aligned boxes only.
      { kind: 'ac'|'vent'|'watertower'|'billboard'|'skylight'|'bridge'|'walkway'|'platform'|'wall'|'crate'|'tank'|'greenhouse'|'planter'|'pool_edge'|'girder'|'scaffold'|'container'|'kiosk'|'antenna_base'|'stairhouse'|'pipe'|'machine'|'generic',
        x0, y0, z0, x1, y1, z1, id?, variant?, color? },
      { kind: 'stairs', id, x0, z0, x1, z1, y0, y1, rise: '+x'|'-x'|'+z'|'-z' },  // expanded to 0.4 m steps
    ],
    decor: [    // NON-colliding visual hints the designer wants at a spot (art decides the look)
      { kind: 'billboard_face'|'neon_sign'|'antenna'|'crane'|'tree'|'pool_water'|'fan'|'light'|'banner'|'string_lights', x, y, z, w, h, d, rot, variant } ],
    pads: [ { x, y, z, w: 2.2, d: 2.2, vel: [vx, vy, vz], color? } ],
    pickups: [ { kind: 'health'|'mega', x, y, z } ],
    spawns: [ [x, y, z, yaw] ],        // yaw radians, 0 = facing -z (north)
    nav: { nodes: [[x, y, z], ...], links: [[a, b, 'walk'|'jump'|'dash'|'pad'|'drop'], ...] },
  },
};
```
Buildings are solid from `base` (default -60) up to `h`. Parapets are generated
on the roof edges (height `parapet`, default none). A parapet <= 0.45 can be
stepped over; > 0.6 blocks running and must be jumped.

### Nav graph rules (the bot uses it)
- Nodes sit on walkable surfaces (y = surface height). Links are directional;
  add both directions when traversal works both ways.
- `walk`: straight line on the same surface (or via stairs), nothing in between.
- `jump`/`dash`: node `a` at the takeoff edge (0.3-0.6 m inside the edge), node `b` at the
  landing point (1.5-3 m inside the far edge). The bot runs to `a`, jumps toward
  `b`, and air-dashes when needed. Gap distance must follow the table.
- `pad`: node `a` on the pad center, `b` where the pad lands you.
- `drop`: walk off an edge to a lower surface.
- Every roof the player can reach must be reachable by the bot (connected graph).

## Readability rules (competitive)
- Roof edges get a high-contrast lip/trim (art kit). Landing surfaces are lighter
  than walls. The bot/players must pop against the background (no bright magenta
  or red walls behind common fight lines; keep big emissives above eye level or far away).
- Decorations at body height on walkable roofs must be colliders (solids).
  Non-colliding decor only: far away, above 3 m, flush on walls (< 0.15 m deep),
  or below the roof level. Never place a fake walkable surface.
- Keep central combat spaces open; cover breaks lines of sight but no mazes.

## Art kit API (`web/rooftops/cityart.js`)
```js
export function buildCity(ctx, layout, opts) // opts: { id, detail, expanded, bounds, streetY }
  // expanded = { buildings:[...with base], parapets:[...], solids:[...incl. steps], stairs:[...] }
  // add meshes with ctx.build.add(obj) (world group, removed on map change)
  // must call ctx.build.setSky(...) for the theme, may set ctx.lights colors
  // return { update(dt, t) {...}, dispose() {...} } — update runs every frame while the map is active
```
- `opts.detail`: 'low' | 'medium' | 'high' | 'ultra' (setting `S.envDetail`;
  changing it rebuilds the map). Collision is identical at every level: only
  decoration density, skyline size, window lights, animated items and particles vary.
- Flags on objects: `obj.userData.dynamic = true` (animated: never batched/merged),
  `obj.userData.far = true` (skyline/backdrop: no shadows, can be LOD-culled),
  `material.userData.noGfxTex = true` (graphics.js must not replace its texture).
- Prefer few materials + vertex colors + texture atlases + merged geometry +
  InstancedMesh for repeats. Budget at 'medium': <= 120 draw calls, <= 250k triangles,
  textures <= 1024², total texture memory <= 24 MB.

## Performance budget
Mobile mid-range GPU at 'medium' must run >= 60 fps, ideally 90+.
Headless swiftshader (our test proxy, CPU rendering, much slower) at 915x412:
'medium' >= 45 fps, 'low' >= 60 fps.
