# Aimyard 3.0 source

Original arena aim game (three.js). Runs in any browser and as an Android app (WebView with native gyro aiming).

## Folders
- `web/` the whole game. `game.js` is the core; `maps.js`, `graphics.js`, `crosshair.js`, `viewmodel.js`,
  `progression.js`, `perf.js`, `rooftops*`, `botai.js` (opponent), `botnav.js` (automatic navigation grid),
  `training.js` + `scenarios.js` (drills, ranks, playlists, custom drills) are modules (see `web/CONTRACT.md`).
  Multiplayer: `net.js` (client, menu, HUD), `room.js` (match logic: HP, frags, respawns, pickups, clock),
  `peerjs.min.js` (WebRTC library, MIT, see `PEERJS-LICENSE.txt`).
- `android/` the APK wrapper: `MainActivity.java` (WebView, gyro bridge), `NetHost.java`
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

## Settings and saves
Everything lives in localStorage (`aimyard.settings`, `aimyard.stats`, `aimyard.progress`, `aimyard.chPresets`,
`aimyard.customDrills`). Old saves load as they are; the first start of 3.0 also keeps an untouched copy of the
2.x settings in `aimyard.settings.v2`. SETTINGS > Backup turns all of it into one `AYCFG1-` code and back.

## Tools
Both need Playwright with Chromium and the `web/` folder being served:
    node tools/check.mjs 8080            (functional checks: saves, toggles, matches, drills, every map)
    node tools/calibrate.mjs 8080 5      (simulated players on every drill; prints the rank thresholds)
The rank thresholds come from simulated players, not from real ones. Adjust `TIERS` in `web/scenarios.js`
once there are real scores to compare with.

## Multiplayer
HOST MATCH gives a 6-character code; players anywhere join with it (WebRTC, introduced through the
free PeerJS service). On the same Wi-Fi, the Android app also finds matches automatically
(4/5/7-character local codes). `server/server.mjs` hosts local-network matches from a PC:
    node server/server.mjs        (serves the game on port 8777)
