// Lay the Kalevanlinna map's three regions from their rules and store them for
// the game, which fetches them when the map is opened and never lays them itself
// (renderer/pocket/land-file.js, land-store.js, kaleva-session.js).
//
//   npm run lay-land               lay them, say what is new, and write
//                                  renderer/data/pocket/<region>.land, and the
//                                  pictures the strand's rules paint themselves,
//                                  renderer/assets/kaleva/strand-squares.png
//                                  and strand-spray.png
//   npm run lay-land -- --check    only say whether what is stored is what the
//                                  rules lay today; exits 1 if it is not
//
// To be run after any change to what the rules lay (the Wilds' generator, a
// plan, a country, the outside map, the city): test/kaleva-stored.test.js
// fails until it is. A region whose entrance is set tiles (strip.mjs) is laid
// round them: renderer/data/pocket/strip-<region>.json. So are the places kept
// as pictures, the strand's tall rocks and what stands and lies about there:
// renderer/assets/kaleva/. After a picture or its text plan is
// changed, run it too: a slip in one is told by its file and tile, and nothing
// is written. The lock's light is no part of the land, but it is said here when
// the lock was painted anew and its light was not (monuments.mjs lightOff).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync, gunzipSync } from 'node:zlib'
import { REGIONS } from '../../renderer/pocket/kaleva.js'
import { layKaleva } from '../../renderer/pocket/kaleva-lay.js'
import { packLand, sameLand } from '../../renderer/pocket/land-file.js'
import { readPng } from '../png-read.mjs'
import { encodePng } from '../png-write.mjs'
import { lightOff, loadMonuments, loadCliffs, loadRocks, loadThings, loadWaves, lockPictures } from './monuments.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const FILE = name => `renderer/data/pocket/${name}.land`, SHEET = name => `renderer/assets/kaleva/${name}`
const DIR = path.join(ROOT, 'renderer', 'data', 'pocket'), ART = path.join(ROOT, 'renderer', 'assets', 'kaleva')
export const landFile = (name, dir = DIR) => path.join(dir, `${name}.land`)
export const stripFile = (name, dir = DIR) => path.join(dir, `strip-${name}.json`)
// (a folder of somebody's own holds the pictures too)
export const sheetFile = (name, dir = DIR) => path.join(dir === DIR ? ART : dir, name)

// What is stored, unzipped, by region: what kaleva-session.js makeKaleva takes.
const readStored = (name, dir) => new Uint8Array(gunzipSync(fs.readFileSync(landFile(name, dir))))
export const storedLand = () => Object.fromEntries(REGIONS.map(name => [name, readStored(name)]))
// The entrances that are set tiles, by region: what kaleva-lay.js takes.
export const storedStrips = dir => Object.fromEntries(REGIONS.filter(name => fs.existsSync(stripFile(name, dir))).map(name => [name, JSON.parse(fs.readFileSync(stripFile(name, dir), 'utf8'))]))

// All the files the land is laid round, as kaleva-lay.js layKaleva takes them:
// those entrances, the places kept as pictures, the strand's tall rocks and the
// sheet of what stands and lies about there (monuments.mjs).
export const given = () => ({ strips: storedStrips(), monuments: loadMonuments(), rocks: loadRocks(), things: loadThings(), cliffs: loadCliffs(), waves: loadWaves() })

// Every region laid by the rules today and written down, by name, and the pictures
// they paint themselves, { width, height, pixels }, by the name of their file.
export function layAll(strips = storedStrips()) {
  const { lands, deeps, sheets } = layKaleva({ ...given(), strips })
  return { lands: Object.fromEntries(REGIONS.map(name => [name, packLand({ name, land: lands[name], deep: deeps[name] })])), sheets }
}

// Null if the stored land is what the rules lay today, else what to do about it.
export function differs(name, stored, today) {
  const say = why => `${FILE(name)} ${why}. To store what the rules lay: npm run lay-land`
  let d
  try { d = sameLand(stored, today) } catch (e) { return say(`cannot be read (${e.message})`) }
  if (!d) return null
  const [was, is] = [d.was, d.is].map(v => JSON.stringify(v))
  return say(`is out of date: ${d.x === null ? `its ${d.what} is` : `its ${d.what} ${d.x},${d.y} is`} ${was}, and the rules lay ${is}`)
}

// What is new of a region against what is stored, or null; and of a picture, dot for dot.
function news(name, today, dir) {
  try { return differs(name, readStored(name, dir), today) } catch { return `${FILE(name)} is not there` }
}
function sheetNews(name, { width, height, pixels }, dir) {
  let was
  try { was = readPng(sheetFile(name, dir)) } catch { return `${SHEET(name)} is not there` }
  return was.width === width && was.height === height && Buffer.compare(was.pixels, pixels) === 0 ? null : `${SHEET(name)} is out of date. To store what the rules paint: npm run lay-land`
}

// The regions laid (layAll) and their pictures written where they are not what is
// stored already. Hands back a line on each.
export function storeLand({ lands, sheets = {} }, dir = DIR) {
  fs.mkdirSync(dir, { recursive: true })
  const said = REGIONS.map(name => {
    if (!news(name, lands[name], dir)) return `${FILE(name)}: the same land as before`
    const zipped = gzipSync(lands[name], { level: 9 })
    fs.writeFileSync(landFile(name, dir), zipped)
    return `${FILE(name)}: ${(zipped.length / 1024).toFixed(0)} KB (${(lands[name].length / 1024).toFixed(0)} KB unzipped)`
  })
  for (const [name, sheet] of Object.entries(sheets)) {
    if (!sheetNews(name, sheet, dir)) { said.push(`${SHEET(name)}: the same picture as before`); continue }
    const png = encodePng(sheet.width, sheet.height, sheet.pixels, { few: true })
    fs.writeFileSync(sheetFile(name, dir), png)
    said.push(`${SHEET(name)}: ${(png.length / 1024).toFixed(0)} KB, ${sheet.width} x ${sheet.height}`)
  }
  return said
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t = performance.now(), today = layAll()
  console.log(`laid in ${((performance.now() - t) / 1000).toFixed(1)} s`)
  if (process.argv.includes('--check')) {
    const said = [...REGIONS.map(name => [news(name, today.lands[name]), `${FILE(name)} is what the rules lay`]), ...Object.entries(today.sheets).map(([name, sheet]) => [sheetNews(name, sheet), `${SHEET(name)} is what the rules paint`])]
    for (const [off, well] of said) { console.log(off ?? well); if (off) process.exitCode = 1 }
  } else for (const line of storeLand(today)) console.log(line)
  for (const line of lightOff(lockPictures())) console.log(line)
}
