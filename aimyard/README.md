# Aimyard

Original arena aim game (three.js) for Android (WebView APK with gyro aiming) and PC browsers.

- `../docs/` the game itself (also published with GitHub Pages: https://paxiyl.github.io/Remakw/)
- `android/` the APK wrapper. `android/build.sh` packs the game from `../docs` into the APK, without Gradle.
- `server/` optional Aimyard Server for local-network matches (Node, no dependencies).

Multiplayer: free-for-all, phones and PCs together, up to 8 players. HOST MATCH gives a
6-character match code; players anywhere join with it (WebRTC, signalling through the free
PeerJS service). On the same Wi-Fi, matches are also found automatically.
