// Challenge links: play the same board as a friend and compare solutions. Serverless: everything is in the URL hash.
//   #duel=1~<pack version>~<level token>~<name>~<solution>
// The solution is replayed through the real rules on arrival, so a forged score cannot be shown.
const Duel = (function () {
  const clean = s => String(s || '').replace(/[^\w \-À-ɏ]/g, '').trim().slice(0, 16) || 'A friend';
  const tokenOf = (level, daily) => (daily ? 'D' + WW.dailySeed() : 'L' + level);
  function puzzleFor(token) {
    const m = /^([LD])(\d{1,8})$/.exec(token || ''); if (!m) return null;
    if (m[1] === 'L') { const n = +m[2]; return n >= 1 && n <= 100 ? WW.levelFor(n) : null; }
    const s = m[2]; if (s.length !== 8) return null;
    const d = new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); return isNaN(d) ? null : WW.dailyLevel(d);
  }
  const labelOf = token => (token[0] === 'D' ? 'the daily puzzle' : 'level ' + token.slice(1));
  function make(token, paths, name) {
    return location.href.split('#')[0] + '#duel=1~' + WW.packVersion() + '~' + token + '~' + encodeURIComponent(clean(name)) + '~' + WW.encodePaths(paths);
  }
  // Returns { token, name, puzzle, cost, paths } for a valid challenge, or { error } so the UI can say what was wrong.
  function parse(hash) {
    const m = /^#?duel=(.+)$/.exec(hash || ''); if (!m) return null;
    const parts = m[1].split('~'); if (parts.length !== 5 || parts[0] !== '1') return { error: 'This challenge link is incomplete.' };
    if (parts[1] !== WW.packVersion()) return { error: 'This challenge was made on a different version of the levels. Update the app and ask your friend to resend.' };
    const puzzle = puzzleFor(parts[2]); if (!puzzle) return { error: 'This challenge points at a level that does not exist.' };
    const paths = WW.decodePaths(parts[4]); if (!paths) return { error: 'This challenge link is damaged.' };
    const v = WW.verifyPaths(puzzle, paths); if (!v.ok) return { error: 'This challenge does not check out: the solution inside is not valid for this level.' };
    let name = 'A friend'; try { name = clean(decodeURIComponent(parts[3])); } catch (e) {}
    return { token: parts[2], name, puzzle, cost: v.cost, paths: v.paths, label: labelOf(parts[2]) };
  }
  const fromLocation = () => parse(location.hash);
  const clear = () => { try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) {} };
  return { make, parse, fromLocation, clear, tokenOf, puzzleFor, clean };
})();
if (typeof module === 'object' && module.exports) module.exports = Duel;
