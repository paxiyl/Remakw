# Aimyard module contract

Aimyard is an ORIGINAL arena aim trainer. Every map, model, skin, name, icon and
sound must be original. Do not recreate maps, models, HUDs, announcer lines or
branding from Quake, Quake Live, Counter-Strike, Valorant or any other game.

`game.js` is the core. It imports five modules and calls `init(ctx)` on each, in
this order, before the first map is built:

    maps.js  ->  graphics.js  ->  crosshair.js  ->  viewmodel.js  ->  progression.js

Each module owns **only its own file** (plus an optional `<module>.css` it loads
itself by creating a `<link rel="stylesheet">` in `init`). Do not edit
`game.js`, `index.html`, `style.css` or another module. If you truly need a core
change, describe it in your final report instead.

Import three.js as `import * as THREE from './three.module.js'` (same instance as
the core) or use `ctx.THREE`. Addons from three/examples are NOT shipped; write
what you need yourself.

## ctx

| field | what |
|---|---|
| `THREE, scene, camera, renderer, canvas` | three.js objects. `renderer.setPixelRatio` is set by core `resize()` from `S.res`. |
| `isTouch`, `native` | touch device flag, Android bridge (`AimyardNative`) or null |
| `S`, `DEFAULTS`, `saveSettings()` | settings object (persisted to localStorage). Never rename existing keys. |
| `addDefaults(obj)` | register your own setting keys + defaults. **Prefix your keys** (`gfx*`, `ch*`, `gun*`, `prog*`). |
| `on(name, fn)`, `emit(name, ...args)` | event bus (see events) |
| `player`, `bot` | live entities: `pos`, `vel` (Vector3), `hp`, `onGround`, `weapon` ('beam' / 'rail'), `railCd`, `kills`, `deaths`; `bot.alive`, `bot.model` (Group) |
| `getRun()`, `getState()` | current scenario run or null; `'menu' | 'play' | 'edit'` |
| `constants` | `{ MAXHP, EYE, PH, PR, RAIL_CD, BEAM_RANGE, MAXSPEED }` |
| `render(dt)` | **replaceable**. Default `renderer.render(scene, camera)`. graphics.js may replace it with a post-processing pipeline. |
| `resize()` | core resize (calls `emit('resize', w, h)`) |
| `MAPS`, `MAP_INFO` | map registry |
| `addMap(id, {name, desc, hidden}, buildFn)` | register a map. Menu list is built after all inits. |
| `build.*` | world helpers usable **inside a build function**: `addBox(x0,y0,z0,x1,y1,z1,color,solid=true)`, `addStairs(axis,x0,x1,s0,s1,h0,h1,color)`, `addArchWall`, `addArchWallZ`, `addSpire`, `addTower`, `addCrenels`, `addJumpPad(x,y,z,w,d,[vx,vy,vz],color)`, `addPickup('health'|'mega', x,y,z)`, `mat(color)`, `add(obj3d)`, `group()`, `setSpawns([[x,y,z],...])`, `setSky(bgColor, fogNear, fogFar, fogColor?)`, `addSolid(x0,y0,z0,x1,y1,z1)` (invisible collider) |
| `materials` | Map color -> MeshLambertMaterial cache for world materials |
| `lights` | `{ hemi, sun }` |
| `getMapFog()` | `{color, near, far}` the current map set, or null |
| `viewmodel` | `{ group, guns: {beam, rail}, muzzleLocal, update(dt, now), setGun(kind, obj3d) }`. `update` is replaceable. Default respects `S.showGun`. |
| `fx` | `{ FX: { railColor }, beamMat, beamGlow, sparks }` mutable effect objects |
| `ui.tab(id)` | returns the empty `<section>` for your tab: `tCross`, `tGun`, `tGfx`, `tProg` |
| `ui.toast(html, kind)` | kind: `''`, `'gold'`, `'medal'` |
| `ui.feed(text)` | kill-feed line |
| `ui.bindSetting(elOrId, key, kind, onChange)` | two-way bind an input to `S[key]`. kind `'num'|'bool'|'str'`. Range inputs show value in a sibling `<output>`. |
| `sfx`, `blip(freq, dur, type, vol, slide)`, `audio()` | sounds (WebAudio; `audio()` is the AudioContext or null before first touch) |
| `unlockables` | array; viewmodel/crosshair push `{ id, kind, name, level }`; progression decides |
| `progress` | set by progression.js: `{ level, xp, isUnlocked(id) }` |
| `stats` | scenario best scores object |

## Map conventions
World units ≈ meters. Player is 1.75 tall, radius .42, jumps ~1.4 high, runs 10 m/s.
Floor at y=0. Keep arenas ~40-70 m across, with 6-10 spawns, cover, height levels
and stairs/ramps (step-up is 0.45). A build function must call `build.setSky(...)`
and `build.setSpawns(...)`.

## Events
- `frame (dt, now, state)` every rendered frame, before render
- `resize (w, h)`
- `mapBuilt ({ name, group, boxes, fog })`
- `materialCreated (material, color)`
- `playStart ({ mode: 'duel'|'scenario', map, scenario })`, `menuOpen ()`, `tabOpen (tabId)`
- `shot ({ weapon })`
- `hit ({ weapon, dmg, headshot, point, distance, scenario })`
- `kill ({ weapon, headshot, distance, playerAirborne, victimAirborne, hpLeft, botSkill, map })`
- `death ({ map })`, `damageTaken ({ dmg, hp })`
- `pickup ({ kind, who })`, `jumpPad ()`
- `scenarioDone ({ id, name, score, isBest, acc, higherIsBetter, unit })`, `runEnd ({ id })`
- `setting (key, value)`

## UI style
Menu panel is dark translucent, accent cyan `#7ff7ff`, font system-ui. Use the
existing classes: `.settings` (2-col grid of `<label>`s), `.settings.one`,
`.label` / `.label.full` section headers, `button`, `button.sel`, `.wide`.
Must work on a 915x412 landscape phone. Tabs scroll vertically inside the panel.

## Testing
Each agent serves the web folder on its own port:
`python3 -m http.server <port> --directory /home/user/aimyard/web` (background)
and drives it with Playwright Chromium:
`chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] })`,
viewport 915x412, `hasTouch: true, isMobile: true`. `window.__aimyard` and
`window.__aimyardCtx` are test hooks (`__aimyard.startGame()`, `.openMenu()`,
`.startScenario(id)`, `.S`). Zero page errors is required. Keep 60 fps on swiftshader at
default settings.

## 3.0 modules
- `botai.js`: `createBotAI(core)` returns `{ think, spawn, record, onFrag, level, ... }`. The core calls `record()` and
  `think(dt)` once per tick. Settings: `skill, botStyle, botJump, botRail (0 never, 1 fair, 2 free), botRailTell,
  botRetreat, botDash, botAdapt`. Drill bots always play at skill 3 so that scores compare.
- `botnav.js`: `buildGrid(boxes, spawns, pads, C)`, used on every map without a hand-made nav graph.
- `scenarios.js`: data only. A new drill is one entry in `SCENARIOS` plus a line in `TIERS` (print it with
  `tools/calibrate.mjs`). Never reuse or rename an id: personal bests are stored under it.
- `training.js`: runs drills, results, ranks, playlists and custom drills (`AYD1-` codes).
- Effects must respect their switch: `hitCircle, hitX, wallFx, hitFx, killFx, dmgNums, beamVis, enemyBeamVis,
  railVis, enemyRailVis`. Use `wallSparks / hitSparks / killSparks` instead of `emitSparks`.

## 3.5 modules
- `nativegl.js`: the renderer may run on the native engine (`ctx.nativeGL` is set, `S.engine === 'native'`). Never read
  back from the GPU per frame (`readPixels`, queries): reads have no answer there. New WebGL calls need an op in both
  `nativegl.js` and `GlEngine.java`; unknown calls stop the engine with an error and the game returns to web.
- The page is transparent in native mode (`html.native`): full-screen backgrounds hide the game.
- `character.js`: `makeModel()` and `createAnimator()`. `model.muzzle(out)` is where shots start.
- `coach.js` is pure (runs in Node); `coachui.js` hooks `frame` and `aimShot { rail, hit, run }`. Its report must only
  claim what was measured; new findings need a simulated player with that fault in `tools/coachtest.mjs`.
- HUD writes go through `txt / sty / cls` in game.js: an unchanged value must not touch the page.

## 3.6 modules
- `replaycore.js` is pure data: `Recorder`, `Reader`, `pack()/unpack()`. `replay.js` owns the player, `replayvideo.js` the
  export. In `game.js`, `rp` captures one sample (`rp.capture`) and draws one (`rp.apply`, `rp.step`).
- `getState() === 'replay'` while watching. The match behind it stays as it was; use `ctx.isLive()` for "play or replay" and
  `ctx.clock()` instead of `performance.now()` for anything that is animated, or videos will show it at the wrong speed.
- Never re-emit counted events (`hit`, `shot`, `kill` ...) in a replay: XP, statistics and the coach would count them again.
  Effects listen to `r:hit`, `r:shot`, `r:dash` and `r:playerJump` as well.
- New things that should be in replays need a value in the sample (`C`, `E`, `EV` in `replaycore.js`; raise the file
  version) and a line in `rp`. `capture` must not allocate: it runs in every frame of the match.
- App only: `vidStart(json)`, `vidAudio(base64)`, `vidEnd()`, `vidState()`, `vidLog()`, `vidStats()`, `vidCancel()`, `vidOpen(share)`, `displayFps(n)`.
