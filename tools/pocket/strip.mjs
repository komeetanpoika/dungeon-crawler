// A region's entrance as set tiles, to be painted by hand
// (renderer/pocket/strip.js; the file: renderer/data/pocket/strip-<region>.json).
//
//   npm run entrance -- make mountain    lay it once from the region's plan and
//                                        store it; refused if one is stored
//   npm run entrance -- open mountain    open it in the tile editor. Painting not
//                                        yet taken back is opened as it is
//   npm run entrance -- take mountain    take the painting back: checked, stored,
//                                        and the land laid round it. With --play
//                                        the game is opened on the map
//   npm run entrance -- join mountain    lay its last rows, which belong to the
//                                        land behind, anew: after a change of plan
//
// What is painted lies in renderer/data/strip-cases.generated.json (not in the
// repository) until it is taken back. A painting with something wrong in it is
// refused, each thing named by its cell as the editor counts them, and nothing
// is written. Opened again or taken, it is kept beside as it was, in
// strip-cases.before.generated.json: copied over the other it is the painting
// again.
// Exits 0 when done, 1 when refused, 2 when asked for something it does not know.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { REGIONS } from '../../renderer/pocket/kaleva.js'
import { kalevaMouth } from '../../renderer/pocket/mouth.js'
import { layRegion } from '../../renderer/pocket/kaleva-lay.js'
import { JOIN, checkStrip, inJoin, stripFrom, withJoin } from '../../renderer/pocket/strip.js'
import { caseToStrip, loads, paintedCells, stripToCase } from './strip-case.mjs'
import { given, layAll, storeLand, storedStrips, stripFile } from './lay-land.mjs'
import { writeWhole } from '../tile-editor/map-files.cjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const CASES = path.join(ROOT, 'renderer', 'data', 'strip-cases.generated.json')
const COMMANDS = ['make', 'open', 'take', 'join']
const USAGE = `npm run entrance -- ${COMMANDS.join('|')} <region>   (regions: ${REGIONS.join(', ')})`
// how many things wrong are told of at once
const MOST = 20

// an entrance as its region's rules lay it
const asLaid = name => { const files = given(); return stripFrom(layRegion(name, null, files.monuments, files)) }

// The file's text: a row of cells to a line.
export function stripText({ names, ground, prop, marks, ...head }) {
  const list = (key, items) => `  "${key}": [${items.length ? `\n${items.map(i => `    ${JSON.stringify(i)}`).join(',\n')}\n  ` : ''}]`
  return `{\n${[...Object.entries(head).map(([k, v]) => `  "${k}": ${JSON.stringify(v)}`), list('names', names), list('ground', ground), list('prop', prop), list('marks', marks)].join(',\n')}\n}\n`
}

const many = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`
const LAST = { N: 'rows at the top', S: 'rows at the bottom', W: 'columns on the left' }

// One command. `home` is where things are: `dir` the stored strips and lands,
// `cases` the painting; `own(region)` the entrance as the generator lays it,
// `lay(strips)` the lands laid with those. Hands back { ok, said, faults, usage }:
// whether it was done, what to tell whoever asked, what checkStrip found, and
// whether the command itself was not understood.
export function entrance(command, region, { dir, cases = CASES, own = asLaid, lay = layAll } = {}) {
  const said = [], say = line => said.push(line), done = () => ({ ok: true, said }), no = (line, more) => ({ ok: false, said: [...said, line], ...more })
  if (!COMMANDS.includes(command) || !REGIONS.includes(region)) return no(USAGE, { usage: true })
  const T = kalevaMouth(region), file = stripFile(region, dir), rel = `renderer/data/pocket/${path.basename(file)}`, name = `strip-${region}`
  const strips = storedStrips(dir), strip = strips[region], run = word => `npm run entrance -- ${word} ${region}`
  // laid first: if that fails nothing is written
  const store = next => {
    const today = lay({ ...strips, [region]: next })
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, stripText(next))
    say(`${rel}: stored`)
    for (const line of storeLand(today, dir)) say(line)
  }
  const wrong = next => {
    const faults = checkStrip(next, { T, loads })
    if (!faults.length) return null
    const cell = ({ a, d }) => { const { x, y } = T.cell(a, d); return `cell ${x - next.x}, ${y - next.y}` }
    for (const f of faults.slice(0, MOST)) say(`  ${cell(f)}: ${f.why}${f.name ? ` (${f.name})` : ''}`)
    if (faults.length > MOST) say(`  and ${faults.length - MOST} more`)
    return faults
  }

  if (command === 'make') {
    if (strip) return no(`${rel} is there already, and is not laid over. To paint it: ${run('open')}`)
    store(own(region))
    return done()
  }
  if (!strip) return no(`The ${region} has no entrance of set tiles yet. To lay it from the plan: ${run('make')}`)

  if (command === 'join') {
    const next = withJoin(strip, own(region)), faults = wrong(next)
    if (faults) return no(`With the land's new rows the entrance is not sound; nothing was changed. Put it right with: ${run('open')}`, { faults })
    store(next)
    return done()
  }

  // ---- the painting ----
  let all = {}
  if (fs.existsSync(cases)) {
    try { all = JSON.parse(fs.readFileSync(cases, 'utf8')) } catch (e) { return no(`${cases} cannot be read (${e.message}): the painting in it is left as it is.`) }
  }
  const kase = all[name], painted = kase ? paintedCells(kase) : []
  const write = () => writeWhole(cases, JSON.stringify(all))
  const keep = () => {
    const beside = cases.replace('.generated', '.before.generated')
    fs.copyFileSync(cases, beside)
    say(`A copy of the painting is kept in renderer/data/${path.basename(beside)}.`)
  }
  if (command === 'open') {
    if (painted.length) { say(`${many(painted.length, 'cell')} painted before and not yet taken back: opened as it was left.`); keep() }
    else { all[name] = stripToCase(strip); write() }
    return done()
  }
  if (!kase) return no(`There is no painting to take. To begin: ${run('open')}`)
  const at = (x, y) => T.inStrip(strip.x + x, strip.y + y), last = painted.filter(({ x, y }) => at(x, y) && inJoin(T, strip, x, y)), off = painted.filter(({ x, y }) => !at(x, y))
  say(`${many(painted.length - last.length - off.length, 'cell')} painted.`)
  if (last.length) say(`${many(last.length, 'cell')} painted in the ${JOIN} ${LAST[T.side]} not taken: those are the land's own.`)
  if (off.length) say(`${many(off.length, 'cell')} painted outside the entrance not taken.`)
  if (kase.scenery?.length) say(`${many(kase.scenery.length, 'picture')} placed by hand on the scenery layer not taken: the game places its own.`)
  const next = withJoin(caseToStrip(kase, strip), own(region)), faults = wrong(next)
  if (faults) return no(`Not taken, and nothing was changed: the painting is still there. To put it right: ${run('open')}`, { faults })
  store(next)
  keep()
  delete all[name]
  write()
  return done()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, region] = process.argv.slice(2).filter(a => !a.startsWith('--')), { ok, said, usage } = entrance(command, region)
  for (const line of said) console.log(line)
  const electron = (...args) => spawnSync(createRequire(import.meta.url)('electron'), ['.', ...args], { cwd: ROOT, stdio: 'inherit' })
  if (!ok) process.exitCode = usage ? 2 : 1
  else if (command === 'open') {
    console.log('Opening the tile editor. Close it when done.')
    electron('--editor', '--case', `strip-${region}`)
    console.log(`To take the painting back: npm run entrance -- take ${region} --play`)
  } else if (command === 'take' && process.argv.includes('--play')) electron('--kaleva')
}
