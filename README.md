# Wire Weaver

Tiny puzzles from the world of chip design, playable by anyone.

- **Route** (routing): connect matching pins on a two-layer chip. Wires can't cross on one layer, so dive through a **via** (cost 2) to pass under another wire. Par is set by a machine maze router; match it for 3 stars, beat it for bragging rights. Tap **3D** to spin the chip and see your vias.
- **Split** (partitioning): seat guests at two tables and keep friends together. Balanced min-cut with an exact optimum, so stars are fair.
- Daily challenge for each mode, saved progress, sound and haptics, works offline.

**Play (web / iPhone):** https://coherent17.github.io/wire-weaver/
On iPhone: open the link in Safari, tap Share, then **Add to Home Screen** for a full-screen offline app.

## Develop
```
npm test                     # headless logic tests (needs Node)
npx cap sync android         # copy www/ into the Android project
cd android && ./gradlew assembleDebug   # APK at android/app/build/outputs/apk/debug/
```
Pure, tested logic: `www/logic.js` (Route) and `www/partition.js` (Split). UI: `route-ui.js`, `split-ui.js`, `app.js`, `style.css`.
Bump `CACHE` in `www/sw.js` on each release so installed copies update.

## License
See LICENSE.
