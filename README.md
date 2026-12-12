# Wire Weaver

Design a chip: **split it, place it, route it.** Three puzzles from the real chip-design flow, playable by anyone, each racing a *machine* opponent that sets par.

1. **Split** (partitioning): a seating-chart comedy. Seat named guests at two equal tables: friends want to share one, feuding guests (amber lightning) must be kept apart. Exact brute-force optimum, so stars are fair.
2. **Place** (placement): drag chip blocks around a grid so the wires between them get short. Total half-perimeter wirelength vs a simulated-annealing placer (verified optimal on the small levels).
3. **Route** (routing): connect pins on a two-layer chip. Drag across a wire and it **tunnels underneath automatically** (a tunnel costs 4). Layered levels open in a 3D view of the stacked layers. Par comes from a maze router.

Around them: a manager who comments on your work, mid-level change requests (ECOs), a power-on payoff, daily challenges, a Wordle-style **share card image**, and **"Your chip"**, a die that lights up as you earn stars until tape-out.

**Play (web / iPhone):** https://coherent17.github.io/wire-weaver/
On iPhone: open the link in Safari, tap Share, then **Add to Home Screen** for a full-screen offline app.

## Playtesting
About > *Send playtest report* copies a small JSON (platform, levels played, time per win, abandons, a 1-5 rating). It is stored only on the device and sent only if the tester taps Send. No accounts, no network calls.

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
