// tools/monster-bench/argv.cjs
// `electron . --bench <name>` opens the game straight into the monster
// bench; main.cjs hands the renderer a query string, as it does --dcdebug.
// CJS so main.cjs can require it.
const NAME_RE = /^[a-z0-9_]+$/

function benchNameFrom(argv) {
  const i = argv.indexOf('--bench')
  const name = i >= 0 ? argv[i + 1] : null
  return typeof name === 'string' && NAME_RE.test(name) ? name : null
}

// `--look <name>` picks a scenery look (renderer/scenery/look.js), passed on as ?look=.
function lookFrom(argv) {
  const i = argv.indexOf('--look')
  const name = i >= 0 ? argv[i + 1] : null
  return typeof name === 'string' && NAME_RE.test(name) ? name : null
}

// The bench also exposes window.__dc (dcdebug) for the test driver.
// `--kaleva` opens the game on the Kalevanlinna map, as ?kaleva does on the web
// (renderer/systems/cheats.js parsePocketFlag); a bench asked for too goes first.
// `--life=off` with it, nobody on that map (lifeOff there).
function benchQuery(argv) {
  const name = benchNameFrom(argv), look = lookFrom(argv)
  const parts = [
    ...(name ? [`bench=${name}`] : []), ...(name || argv.includes('--dcdebug') ? ['dcdebug=1'] : []),
    ...(look ? [`look=${look}`] : []), ...(argv.includes('--kaleva') && !name ? ['kaleva=1'] : []), ...(argv.includes('--life=off') ? ['life=off'] : []),
  ]
  return parts.length ? parts.join('&') : undefined
}

module.exports = { benchNameFrom, benchQuery, lookFrom }
