// The desert's dry washes (desert-art.js washAt, GEN 16): a winding bed of
// hardpan, kept clear, and what grows tall in the desert gathered on its
// banks and by water instead of scattered over the open sand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generatePiece } from '../renderer/wilds/piece.js'
import { makeTerrain, DESERT_FLORA } from '../renderer/wilds/terrain.js'
import { PIECE, biomeAt } from '../renderer/wilds/layout.js'
import { washAt, WASH, isHardpanSkin, nearCity, setDesertDress } from '../renderer/wilds/desert-art.js'
import { looseSand } from '../renderer/wilds/sand.js'
import { GEN } from '../renderer/wilds/world.js'

const SEED = 7
// seed 7's desert, east of home: pieces a wash runs through, and one of open dunes
const AT = [[6, -2], [8, -2], [5, -4], [9, -3], [11, -6]]
const pieces = AT.map(([wx, wy]) => ({ wx, wy, cells: generatePiece(SEED, wx, wy).cells }))
const each = (p, f) => { for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) f(x, y, p.cells[y][x], p.wx * PIECE + x, p.wy * PIECE + y) }
const TALL = /^ow_(cactus$|cactus_column$|tree_palm$)/
const waterNear = (p, x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (/^ow_(water|pond)/.test(p.cells[y + dy]?.[x + dx]?.skin ?? '')) return true; return false }

test('the generator is at 16: the washes and where the desert grows changed its output', () => {
  assert.equal(GEN, 16)
})

test('a wash is the same asked twice, runs as a line and not as a field, and keeps off Kalevanlinna', () => {
  let bed = 0, bank = 0, all = 0
  for (let Y = -6 * PIECE; Y < PIECE; Y += 3) for (let X = 4 * PIECE; X < 12 * PIECE; X += 3) {
    const d = washAt(SEED, X, Y)
    assert.ok(d === washAt(SEED, X, Y))
    assert.ok(d === Infinity || (d >= 0 && d < WASH.bank), `${d}`)
    all++
    if (d < WASH.bed) bed++; else if (d < WASH.bank) bank++
    if (nearCity(X, Y)) assert.ok(d === Infinity)
  }
  assert.ok(bed > all * 0.015 && bed < all * 0.08, `${(bed / all).toFixed(3)} of the land is a wash's bed`)
  assert.ok(bank > bed && bank < bed * 4, `${bank} bank tiles to ${bed} of bed`)
  assert.ok(washAt(SEED + 1, 6 * PIECE + 20, -2 * PIECE + 22) !== washAt(SEED, 6 * PIECE + 20, -2 * PIECE + 22) || washAt(SEED + 1, 500, -300) !== washAt(SEED, 500, -300), 'another world, other washes')
})

test('a wash\'s bed is hardpan where nothing was built on it, and nothing grows on it', () => {
  let bed = 0, clay = 0
  for (const p of pieces) each(p, (x, y, c, X, Y) => {
    if (biomeAt(SEED, X, Y) !== 'desert' || !(washAt(SEED, X, Y) < WASH.bed)) return
    bed++
    if (isHardpanSkin(c.skin)) clay++
    assert.ok(!DESERT_FLORA.includes(c.overlay), `${c.overlay} grows on the bed at ${p.wx},${p.wy} ${x},${y}`)
  })
  assert.ok(bed > 1500, `${bed} bed cells on five pieces`)
  assert.ok(clay > bed * 0.8, `${clay} of ${bed} bed cells are clay`)   // the rest: ways, sites and their ground
})

test('a bed is firm ground: the sand worm cannot come up through it', () => {
  const p = pieces[0]
  let firm = 0
  each(p, (x, y, c, X, Y) => { if (washAt(SEED, X, Y) < WASH.bed && isHardpanSkin(c.skin)) { firm++; assert.ok(!looseSand(p.cells, x, y), `loose sand on the bed at ${x},${y}`) } })
  assert.ok(firm > 100)
})

test('what grows tall stands on a wash\'s bank, by water, or where somebody planted it: never loose in the open sand', () => {
  // terrain alone, before villages, oases and camps plant their own
  let tall = 0, banked = 0, low = 0
  for (const [wx, wy] of AT) {
    const t = makeTerrain(SEED, wx, wy)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      const prop = t.propAt(x, y)
      if (!prop || t.biome(x, y) !== 'desert') continue
      if (TALL.test(prop)) {
        tall++
        const d = washAt(SEED, wx * PIECE + x, wy * PIECE + y)
        let wet = d < WASH.bank
        for (let dy = -3; dy <= 3 && !wet; dy++) for (let dx = -3; dx <= 3; dx++) if (t.rawKind(x + dx, y + dy) === 'water') { wet = true; break }
        assert.ok(wet, `${prop} in the open sand at ${wx},${wy} ${x},${y}`)
        if (d < WASH.bank) banked++
      } else if (/^ow_(cactus_(barrel|pear)|shrub_dry)/.test(prop)) low++
    }
  }
  assert.ok(tall > 150 && banked > tall * 0.8, `${tall} tall plants, ${banked} on banks`)
  assert.ok(low > 100, `${low} low plants`)
})

test('in the game\'s pieces the open sand holds all but no saguaro or organ pipe, and few palms', () => {
  let cacti = 0, palms = 0, stray = 0, lone = 0
  for (const p of pieces) each(p, (x, y, c, X, Y) => {
    if (!TALL.test(c.overlay ?? '')) return
    const wet = washAt(SEED, X, Y) < WASH.bank || waterNear(p, x, y, 3)
    if (c.overlay === 'ow_tree_palm') { palms++; if (!wet) stray++ } else { cacti++; if (!wet) lone++ }
  })
  assert.ok(cacti > 60 && palms > 60, `${cacti} tall cacti, ${palms} palms`)
  // (a cactus by water the land filled in again where two countries meet: all but none)
  assert.ok(lone <= cacti * 0.03, `${lone} of ${cacti} tall cacti away from a wash and from water`)
  assert.ok(stray < palms * 0.25, `${stray} of ${palms} palms away from a wash and from water (a village's, a well's)`)
})

test('the washes are the land\'s, not the dress\'s: with the dress off the bed is the plain hardpan', () => {
  setDesertDress(false)
  try {
    const t = makeTerrain(SEED, 8, -2)
    let clay = 0, bed = 0
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (washAt(SEED, 8 * PIECE + x, -2 * PIECE + y) < WASH.bed && t.biome(x, y) === 'desert') { bed++; if (isHardpanSkin(t.groundAt(x, y) ?? '')) clay++ }
    assert.ok(bed > 300 && clay > bed * 0.8, `${clay} of ${bed}`)
  } finally { setDesertDress(true) }
})
