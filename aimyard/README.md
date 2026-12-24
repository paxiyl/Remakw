# Aimyard 3.8 source

Original arena aim game (three.js). Runs in any browser and as an Android app (native OpenGL ES engine, WebView for the menus, native gyro aiming).

## Folders
- `web/` the whole game. `game.js` is the core; `maps.js`, `graphics.js`, `crosshair.js`, `viewmodel.js`,
  `progression.js`, `perf.js`, `rooftops*`, `botai.js` (opponent), `botnav.js` (automatic navigation grid),
  `training.js` + `scenarios.js` (drills, ranks, playlists, custom drills) are modules (see `web/CONTRACT.md`).
  `character.js` is the opponent model and its animation. `nativegl.js` is the page half of the native engine,
  `bench.js` the speed test. `coach.js` (analysis) + `coachui.js` (recording, report) are the AI aim coach. `course.js` is the Steady Hands course, `steady.js` the optional input filter.
  `replaycore.js` (recorder and file format), `replay.js` (player, list, saving) and `replayvideo.js` (video export) are the replays.
  Multiplayer: `net.js` (client, menu, HUD), `room.js` (match logic: HP, frags, respawns, pickups, clock),
  `peerjs.min.js` (WebRTC library, MIT, see `PEERJS-LICENSE.txt`).
- `android/` the APK wrapper: `MainActivity.java` (WebView, gyro bridge), `GlView.java` (window and GPU thread),
  `GlEngine.java` (replays the drawing commands), `VideoOut.java` (MP4 encoder for replay videos), `NetHost.java`
  (phone hosting relay + Wi-Fi match discovery). `build.sh` builds the APK without Gradle
  (needs Android SDK build-tools 35 and platform 35).
- `server/server.mjs` optional local-network server for PCs (plain Node, no dependencies).

## Run in a browser
Serve the `web` folder with any static web server, for example:
    python3 -m http.server 8080 --directory web
then open http://localhost:8080. (Opening index.html directly from disk does not work: ES modules need a server.)
To publish it, upload `web/` to any static host (GitHub Pages, Netlify, Cloudflare Pages ...).

## Build the APK
    cd android && ./build.sh
It signs with ~/.aimyard-release.jks (created if missing). Keep that file: Android only accepts
updates signed with the same key. An app signed with another key cannot replace the installed one,
and uninstalling deletes its settings. To install a test build next to the real app:
    APP_ID=com.aimyard.game3 APP_LABEL="Aimyard 3" ./build.sh

## Native engine
In the app three.js still builds the scene, but it talks to `nativegl.js`, a stand-in for WebGL2 that writes every call
into a compact command stream. Once per frame the stream crosses the bridge and `GlEngine.java` runs it on its own thread
with OpenGL ES 3. The browser's compositor is out of the way: frames are rendered as fast as the phone can, the newest one
is shown at every display refresh, and at most two are in flight. If the engine reports an error or the app dies twice
while starting, the game goes back to the web renderer by itself (GRAPHICS > Engine switches by hand).
GRAPHICS > SPEED TEST measures the real frame rate on the device.

## Replays
While you play, the state of the match (about 64 numbers: camera, opponents, weapons, targets, HUD) is written 120 times a
second into memory that is allocated ahead of time; no picture is captured, so it costs about a microsecond per frame and
2 MB per minute. If the game runs slower than 120 fps the samples in between are blended. Watching draws the match again
from that data at 30, 60, 90 or 120 fps. Saved replays are in the browser database `aimyard-replays`; unsaved ones are gone
when the game closes. A video is made after the match, picture by picture with exact times: in the app the native engine
draws straight into the phone's H.264 encoder (`Movies/Aimyard`), in a browser it is recorded in real time.
If an encoder refuses, or gives up after the first pictures, the video starts again with plainer settings, then at 720p, then
with Android's software encoder. The encoder is asked to run at full speed, and what worked and how fast it was is kept for the next video. A way that makes
fewer than 20 pictures a second is dropped after 5 seconds; the report says where the time went (tests: `fallback`, `slow`). When all of them fail the player gets the reason and a report to copy (`vidLog`).

## Steady Hands course
AI COACH > STEADY HANDS (`course.js`) trains the player's own stop, always on raw input. A test compares thumb only, gyro
only and both; 15 levels follow (targets get smaller, farther and quicker). Every target gets a verdict from `judge()`:
dead stop, too far, drifted off (phone or thumb), too short, shot too early. Data: `aimyard.course`.

## Aim help (steady aim, off by default since 3.8)
`steady.js` sits between the gyro / thumb and the view (never the mouse). Near standstill the view is held by a small
radius, faster movement passes 1:1, right after a flick and around a tap the hold is stronger, and while the thumb swipes
fast the gyro counts less. With the beam on the hold is half as strong. It does not know where targets are: this is input
filtering, not aim assist. SETTINGS > Aiming: `steady` 0 to 10 (0 = raw input as in 3.6), `steadySwipe`, `steadyTap`.
In simulation level 5 costs a player 25 to 90 ms on the last correction before a shot; the flick itself is not delayed.

## AI aim coach
It records gyro, thumb and the resulting aim separately, so it can tell which of them floats after a flick (`wob`, `wobG`,
`wobT`). Findings can carry `set`: settings applied with one tap, compared with the shots before, with undo.

Records the aim path (125 samples a second) around every click and while the beam is held, reduces each shot to about
25 numbers and keeps the last 1200 shots in `aimyard.aim`. Direct statistics find habits (overshoot, weak directions,
reaction, tracking delay ...); three small neural networks trained on the device from the player's own shots predict
hit or miss and answer the "what if" and timing questions. Their quality is measured on shots they were not trained on
and shown in the report. Nothing leaves the device. It is not a language model.

## Settings and saves
Everything lives in localStorage (`aimyard.settings`, `aimyard.stats`, `aimyard.progress`, `aimyard.chPresets`,
`aimyard.customDrills`, `aimyard.coach`, `aimyard.course`; raw shots in `aimyard.aim` are not part of backups). Old saves load as they are; the first start of 3.0 also keeps an untouched copy of the
2.x settings in `aimyard.settings.v2`. SETTINGS > Backup turns all of it into one `AYCFG1-` code and back.

## Tools
These need Playwright with Chromium and the `web/` folder being served:
    node tools/check.mjs 8080            (functional checks: saves, toggles, matches, drills, every map)
    node tools/calibrate.mjs 8080 5      (simulated players on every drill; prints the rank thresholds)
    OLD=8081 node tools/check.mjs 8080 "" upgrade3   (settings of a 3.0 `web/` folder served on 8081 survive the update)
    node tools/coachgame.mjs 8080        (a scripted player with known habits plays; the coach has to find them)
    node tools/coachtest.mjs             (the analysis alone, no browser: simulated players with one fault each)
    node tools/coursetest.mjs            (Steady Hands without a browser: verdicts, diagnosis, levels)
    node tools/coursegame.mjs 8080       (the whole course in the real game, played by a shaking phone)
    node tools/steadytest.mjs            (steady aim against simulated shaky hands: steadiness and what it costs)
    node tools/steadygame.mjs 8080       (shaky hands in the real game; the coach names it, its button fixes it)
    node tools/replaytest.mjs 8080 OUTDIR  (replay equals the match, drills, saving, cost, browser video, encoder fallbacks, slow encoders)
    tools/enginetest/                    (runs GlEngine.java on a PC driver and compares the pictures with the browser)
The rank thresholds come from simulated players, not from real ones. Adjust `TIERS` in `web/scenarios.js`
once there are real scores to compare with.

## Multiplayer
HOST MATCH gives a 6-character code; players anywhere join with it (WebRTC, introduced through the
free PeerJS service). On the same Wi-Fi, the Android app also finds matches automatically
(4/5/7-character local codes). `server/server.mjs` hosts local-network matches from a PC:
    node server/server.mjs        (serves the game on port 8777)
