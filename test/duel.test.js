const assert = require('assert');
global.WW = require('../www/logic.js');
global.location = { href: 'https://example.github.io/wire-weaver/index.html', hash: '' };
const Duel = require('../www/duel.js');

// ---- encode / decode / verify
for (const L of [6, 9, 21, 40, 75, 100]) {
  const P = WW.levelFor(L), enc = WW.encodePaths(P.machine), dec = WW.decodePaths(enc);
  assert.deepStrictEqual(dec, P.machine, `L${L} round trip`);
  assert(/^[A-Za-z0-9_-]+$/.test(enc), 'url-safe');
  const v = WW.verifyPaths(P, dec); assert(v.ok && v.cost === P.par, `L${L} verifies and the cost is recomputed`);
  assert(enc.length < 400, `L${L} link payload is small (${enc.length})`);
}
{ // tampering is caught
  const P = WW.levelFor(21), bad = P.machine.map(p => p.slice());
  bad[0][1] = (bad[0][1] + 1) % (P.size * P.size);                       assert(!WW.verifyPaths(P, bad).ok, 'moved node');
  const short = P.machine.map(p => p.slice()); short[1].pop();           assert(!WW.verifyPaths(P, short).ok, 'wire that stops early');
  assert(!WW.verifyPaths(P, P.machine.slice(1)).ok, 'missing wire');
  const swap = P.machine.map(p => p.slice()); [swap[0], swap[1]] = [swap[1], swap[0]]; assert(!WW.verifyPaths(P, swap).ok, 'wires belonging to the wrong pins');
  const lie = WW.verifyPaths(P, P.machine); assert.strictEqual(lie.cost, P.par, 'cost is computed, never read from the link');
  assert(!WW.verifyPaths(WW.levelFor(22), P.machine).ok, 'a solution for another level is rejected');
}
assert.strictEqual(WW.decodePaths('!!!'), null); assert.strictEqual(WW.decodePaths(''), null); assert.strictEqual(WW.decodePaths(WW.encodePaths([[1, 2]]).slice(0, -2)), null);
console.log('encode, decode and verify ok');

// ---- links
{
  const P = WW.levelFor(37), url = Duel.make('L37', P.machine, 'Alex');
  assert(url.startsWith('https://example.github.io/wire-weaver/index.html#duel=1~'));
  const c = Duel.parse(url.slice(url.indexOf('#')));
  assert(c && !c.error && c.name === 'Alex' && c.cost === P.par && c.token === 'L37' && c.label === 'level 37', 'valid link parses');
  assert.strictEqual(Duel.parse('#settings'), null, 'other hashes are ignored');
  const hash = url.slice(url.indexOf('#'));
  assert(Duel.parse(hash.replace(/~[^~]+$/, '~AAAA')).error, 'garbage solution');
  assert(Duel.parse(hash.replace(/duel=1~[^~]+/, 'duel=1~zzzzzz')).error.includes('different version'), 'wrong pack version');
  assert(Duel.parse(hash.replace('~L37~', '~L999~')).error, 'unknown level');
  assert(Duel.parse(hash.replace('~L37~', '~Lx~')).error, 'bad token');
  assert(Duel.parse('#duel=1~a~b').error, 'too few parts');
  assert.strictEqual(Duel.clean('  Bob<script>alert(1)</script>  '), 'Bobscriptalert1s', 'names are sanitised and capped at 16');
  assert.strictEqual(Duel.parse(Duel.make('L37', P.machine, 'a~b#c').replace(/^[^#]*/, '')).name, 'abc', 'separators cannot be smuggled in through the name');
  // the daily puzzle: the link carries the date, so it opens the same board later
  const key = WW.dailySeed(new Date(2026, 11, 13)), d = WW.dailyLevel(new Date(2026, 11, 13)), du = Duel.make('D' + key, d.machine, 'Sam');
  const cd = Duel.parse(du.slice(du.indexOf('#'))); assert(cd && !cd.error && cd.cost === d.par && cd.label === 'the daily puzzle', 'daily link works');
}
console.log('challenge links ok');

// ---- percentile: a stand-in leaderboard that needs no server
for (const L of [9, 21, 40, 70, 95]) {
  const P = WW.levelFor(L), best = WW.percentile(P, P.par), worse = WW.percentile(P, P.par + 6), awful = WW.percentile(P, P.par * 3);
  assert(best >= worse && worse >= awful, `L${L} percentile never rises with a higher cost (${best}, ${worse}, ${awful})`);
  assert(best >= 0.5, `L${L} matching the machine beats at least half of simulated players`);
  assert(awful < best || best === awful, `L${L} a bad score never ranks above the machine's`);   // failed simulated players count as beaten, so on hard levels even a poor full solution ranks well
  assert.strictEqual(WW.percentile(P, P.par), best, 'deterministic');
}
console.log('percentile ok');
assert.strictEqual(WW.packVersion(), WW.packVersion()); assert(WW.packVersion().length >= 4);
