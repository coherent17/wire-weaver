# Wire Weaver

Route the wires. Beat the machine.

**Current focus: Route.** Connect matching pins on a two-layer chip. Wires can't touch, so **drag straight across another wire and it tunnels underneath automatically** (a tunnel costs 4). A real maze router sets par: match it for 3 stars, beat it if you can. Layered levels open in a 3D view of the stacked layers; A **Top / Bottom layer panel** always shows which layer your wire is on (including automatic tunnels) and lets you go up or down yourself; the board tints violet while you are underneath.

Around it: a surprise block that drops in on some levels, a power-on payoff, a daily challenge, challenge-a-friend links, a share-card image, and **"Your chip"**, a die that lights up as you earn stars until it's alive.

Split (partitioning) and Place (placement) are built, tested and parked behind a switch in `www/app.js`; open the app with `?modes=all` to see them.

### Challenges (multiplayer, no server)
After winning, **Challenge** shares an image and a link. A friend opens the link, plays the *same board*, and the game compares costs (cheaper wiring wins). They can watch your route and send a rematch back. Everything lives in the URL: `#duel=1~<pack version>~<level>~<name>~<solution>`. The solution is replayed through the real rules on arrival, so a forged score is rejected (`WW.verifyPaths`). The surprise block is off in duels so both players face the same board. Wins also show "better than N% of simulated players", a stand-in leaderboard that needs no backend.

### Audience and tone
Aimed at a general audience, not chip engineers. Nothing player-facing should need chip-design knowledge or jargon, and there are no characters or jokes about the field; the game should just be fun to pick up and play. (Parked Split/Place and a few code names still use the theme internally.)

### Level pack
Levels are not random. `tools/gen-route-pack.js` draws thousands of candidate boards and keeps those that hit a target difficulty curve, measured with a simulated player. Every layered level is certified **beatable by dragging alone**, and is stored with the machine's routing and a drag-only plan (`www/route-pack.js`, 100 levels). Regenerate with `node tools/gen-route-pack.js 100`. The daily puzzle is a pack level mirrored/rotated by the date.

**Play (web / iPhone):** https://coherent17.github.io/wire-weaver/
On iPhone: open the link in Safari, tap Share, then **Add to Home Screen** for a full-screen offline app.

## Playtesting
About > *Send playtest report* copies a small JSON (platform, levels played, time per win, abandons, a 1-5 rating). It is stored only on the device and sent only if the tester taps Send. No accounts, no network calls. After winning level 3 and level 6 a one-tap "How did that feel?" prompt asks once (low answers get a second tap for the reason); answers stay on the device and appear in the report under `feel`.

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


## Race, Hint, Rush
- **Race the machine** (button under the stats): the machine draws its own wires as dashed ghosts while you play (Relaxed / Fair / Fast). Finish first to win the race.
- **Hint**: shows the machine's route for one wire. Costs a hint; that level then earns 2 stars at most.
- **Rush**: five small boards in a row, scored on tidy wiring plus speed.
- Going live on Google Play with ads: see [docs/STORE.md](docs/STORE.md).
