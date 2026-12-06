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
function benchQuery(argv) {
  const name = benchNameFrom(argv), look = lookFrom(argv)
  const base = name ? `bench=${name}&dcdebug=1` : argv.includes('--dcdebug') ? 'dcdebug=1' : undefined
  if (!look) return base
  return base ? `${base}&look=${look}` : `look=${look}`
}

module.exports = { benchNameFrom, benchQuery, lookFrom }
