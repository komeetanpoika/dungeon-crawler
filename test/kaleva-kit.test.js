// The Kalevanlinna map's kit (renderer/pocket/kaleva-kit.js): the landmarks
// and finds as named stamps of tile art, each region's pointers and marker,
// and the names the map loads on top of the Wilds' own.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { readPng } from '../tools/png-read.mjs'
import { STAMPS, POINTERS, MARKER, KALEVA_SKINS, DRESSING_SKINS, stampSkins } from '../renderer/pocket/kaleva-kit.js'

const TILES = new URL('../renderer/assets/tiles/', import.meta.url).pathname
const REQUIRED = ['boulder', 'leaning', 'slag', 'hermit', 'camp', 'graves', 'shrine', 'cutter', 'statue']
// the regions whose landmarks point on to the next (the marsh's and the strand's are places kept as pictures)
const REGIONS = ['mountain']
const kitSkins = () => [
  ...Object.values(STAMPS).flatMap(stampSkins),
  ...REGIONS.flatMap(r => [...Object.values(POINTERS[r]), MARKER[r]]),
]

test('every skin the kit names has a picture', () => {
  for (const name of new Set(kitSkins())) assert.ok(fs.existsSync(`${TILES}${name}.png`), `${name}.png is missing`)
})

test('every stamp is a rectangle', () => {
  for (const name of REQUIRED) assert.ok(STAMPS[name], `no stamp "${name}"`)
  for (const [name, s] of Object.entries(STAMPS)) {
    assert.ok(s.w > 0 && s.h > 0, `${name}: has no size`)
    assert.equal(s.rows.length, s.h, `${name}: ${s.rows.length} rows, not ${s.h}`)
    s.rows.forEach((row, y) => assert.equal(row.length, s.w, `${name}: row ${y} is ${row.length} wide, not ${s.w}`))
    assert.equal(typeof s.solid, 'boolean', `${name}: solid is not a boolean`)
    for (const cell of s.rows.flat()) {
      if (cell === null || typeof cell === 'string') continue
      assert.equal(typeof cell.skin, 'string', `${name}: a cell object without a skin`)
      assert.ok(!(cell.ground && 'on' in cell), `${name}: ${cell.skin} is the ground, and ${cell.on} under it`)
    }
    // its box is its own: nothing of it is an empty row or column at an edge
    const used = (x, y) => s.rows[y][x] !== null
    assert.ok(s.rows[0].some((_, x) => used(x, 0)) && s.rows[s.h - 1].some((_, x) => used(x, s.h - 1)), `${name}: an empty row at its top or foot`)
    assert.ok(s.rows.some((_, y) => used(0, y)) && s.rows.some((_, y) => used(s.w - 1, y)), `${name}: an empty column at a side`)
  }
})

test('KALEVA_SKINS holds only names WILDS_SKINS lacks, and all of those the kit uses', () => {
  const wilds = new Set(WILDS_SKINS), extra = new Set(KALEVA_SKINS)
  for (const name of KALEVA_SKINS) assert.ok(!wilds.has(name), `${name} is the Wilds' already`)
  assert.equal(extra.size, KALEVA_SKINS.length, 'a name listed twice')
  const used = new Set(kitSkins())
  for (const name of used) assert.ok(wilds.has(name) || extra.has(name), `${name} is loaded by neither`)
  // (and the dressing's few: the countries' tests hold every skin they lay to being loaded)
  for (const name of KALEVA_SKINS) assert.ok(used.has(name) || DRESSING_SKINS.includes(name), `${name} is listed but the kit never uses it`)
})

// (its landmarks were stamps once, with poles that leaned from one to the next)
test('nothing is left of the strand\'s old landmarks, nor of its poles', () => {
  assert.deepEqual(Object.keys(STAMPS).sort(), [...REQUIRED].sort())
  assert.deepEqual([Object.keys(POINTERS), Object.keys(MARKER)], [REGIONS, REGIONS])
  const old = /^ow_kaleva_(boats|pole)/
  assert.deepEqual([...KALEVA_SKINS, ...fs.readdirSync(TILES)].filter(n => old.test(n)), [], 'nor their pictures')
})

// keyed by the compass way each leans on the screen
const KEYS = { mountain: ['w', 'e'] }
test("a pointer's two ways are different pictures of one size", () => {
  for (const r of REGIONS) {
    assert.deepEqual(Object.keys(POINTERS[r]).sort(), [...KEYS[r]].sort(), `${r}: its keys`)
    const [one, two] = KEYS[r].map(k => POINTERS[r][k])
    const a = fs.readFileSync(`${TILES}${one}.png`), b = fs.readFileSync(`${TILES}${two}.png`)
    assert.ok(!a.equals(b), `${r}: its two ways are the same picture`)
    const pa = readPng(`${TILES}${one}.png`), pb = readPng(`${TILES}${two}.png`)
    assert.ok(pa.width === pb.width && pa.height === pb.height, `${r}: its two ways differ in size`)
    assert.ok(MARKER[r] !== one && MARKER[r] !== two, `${r}: the marker is a pointer`)
  }
})
