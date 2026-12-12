# Wire Weaver

Tiny puzzles from the world of chip design, playable by anyone.

- **Route** (routing): connect matching pins on a two-layer chip. Wires can't touch, so **drag straight across another wire and it tunnels underneath automatically** (a tunnel is two vias and costs 4; it surfaces again as soon as the top is free). Par is set by a machine maze router: match it for 3 stars, beat it for bragging rights. Layered levels open in a **3D view** with the two layers stacked (you drag over the top board; Rotate spins the chip), or switch to flat **2D** any time. Dive/Surface is an expert control that keeps a wire on the bottom layer on purpose. Your manager comments as you work, change requests (ECOs) land mid-level, and finished chips power on.
- **Split** (partitioning): a seating-chart comedy. Seat named guests at two equal tables: friends want to share one, feuding guests (amber lightning) must be kept apart. Balanced min-cut with an exact brute-force optimum, so stars are fair. Guests react in speech bubbles and you get a gossip recap.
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
