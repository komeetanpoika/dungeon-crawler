// What a piece of ground costs to lay, 16 x 16 tiles at once with all that stands and lies on it, by the
// game's own tile layer in a browser: every piece of a region somebody can walk on, the least of two rounds.
//
//   node tools/pocket/strand-cost.mjs [marsh] [mountain] [strand] [case:<file>] … [--slow 4] [--ebb 5]
//
// Without a name the marsh and the strand. case:<file>: land that is not in the game yet, as
// render.mjs has it. --slow: with the processor slowed so many times. --ebb: with the strand's
// sea drawn back so often (without it as it is at first: what the sea covers is not counted). Says for each the
// median, 9 in 10 and 95 in 100 under what, the most, and where the slowest lie.
import { pathToFileURL } from 'node:url'
import { REGIONS } from '../../renderer/pocket/kaleva.js'
import { withLook } from './look-page.mjs'

// { n, median, nine, ninetyfive, most } of a list of ms
export function spread(list) {
  const s = [...list].sort((a, b) => a - b), at = p => s[Math.min(s.length - 1, Math.floor(s.length * p))]
  return { n: s.length, median: at(0.5), nine: at(0.9), ninetyfive: at(0.95), most: s.at(-1) }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), i = args.indexOf('--slow'), slow = i < 0 ? 1 : Number(args.splice(i, 2)[1]), e = args.indexOf('--ebb'), ebb = e < 0 ? 0 : Number(args.splice(e, 2)[1]), names = args.length ? args : ['marsh', 'strand']
  for (const n of names) if (!REGIONS.includes(n) && !n.startsWith('case:')) throw new Error(`no such region: ${n} (${REGIONS.join(', ')}, case:<file>)`)
  await withLook(names, async page => {
    if (slow > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow })
    for (const n of names) {
      const pieces = await page.evaluate(n => window.look.cost(n), n), { n: count, ...ms } = spread(pieces.map(p => p.ms)), f = v => v.toFixed(1)
      const worst = pieces.sort((a, b) => b.ms - a.ms).slice(0, 5).map(p => `${p.x},${p.y} ${f(p.ms)}`).join('  ')
      console.log(`${n}${ebb && n === 'strand' ? `, ${ebb} ebbs` : ''}: ${count} pieces, median ${f(ms.median)} ms, 9 in 10 under ${f(ms.nine)}, 95 in 100 under ${f(ms.ninetyfive)}, most ${f(ms.most)}; the slowest from tile ${worst}`)
    }
  }, { ebb })
}
