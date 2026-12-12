# Wire Weaver

A relaxing connect-the-pins routing puzzle. Drag wires between matching pins without overlapping.
Shorter wiring earns more stars. Includes a daily challenge.

**Play (web / iPhone):** https://coherent17.github.io/wire-weaver/
On iPhone: open the link in Safari, tap Share, then **Add to Home Screen** for a full-screen offline app.

## Develop
```
npm test                     # headless logic tests (needs Node)
npx cap sync android         # copy www/ into the Android project
cd android && ./gradlew assembleDebug   # APK at android/app/build/outputs/apk/debug/
```
Game logic lives in `www/logic.js` (pure, tested); UI in `www/index.html`.
Bump `CACHE` in `www/sw.js` on each release so installed copies update.

## License
See LICENSE.
