// The lagoon round the strand's islet on the Kalevanlinna map's outside (renderer/pocket/lagoon.js), on the stored land:
// one goes round on its beach and through its shallows, deep water lies between it and the islet, and what moves on its
// shores is the same on both maps where both hold them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { wavesOn, strandSight } from '../renderer/pocket/kaleva-coast.js'
import { bodyAt, axesOf } from '../renderer/pocket/kaleva.js'
import { makeLagoon } from '../renderer/pocket/lagoon.js'
import { seaAt } from '../renderer/pocket/kaleva-land.js'
import { SIGHT } from '../renderer/wilds/desert.js'
import { storedLand } from '../tools/pocket/lay-land.mjs'

const world = makeKaleva(storedLand()), { outside, regions: { strand } } = world, T = strand.topology, { lines } = T
const box = { x0: 140, y0: 246, x1: 243, y1: 335 }, lagoon = makeLagoon(seaAt)
const cells = of => { const out = []; for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) if (of(x, y)) out.push([x, y]); return out }

test('what lies there is the strand\'s ground, and its water shallow where one wades and nowhere else', () => {
  for (const [x, y] of cells((x, y) => lagoon(x, y) && !T.zone(x, y))) {
    const c = outside.map[y][x]
    assert.equal(c.bed, lagoon(x, y), `${x},${y}`)
    if (c.bed === 'sea') assert.notEqual(c.tile, 1, `${x},${y}: deep water, walked on`)
  }
  const count = bed => cells((x, y) => !bodyAt('strand', x, y) && outside.map[y][x].bed === bed).length
  assert.ok(count('dry') > 400 && count('wet') > 200 && count('shoal') > 600 && count('sea') > 600, ['dry', 'wet', 'shoal', 'sea'].map(count).join(' '))
})

test('past the line nobody wades over to the islet: no shallows of it touch the lagoon\'s', () => {
  const wades = (x, y) => outside.map[y]?.[x]?.tile === 1
  for (const [x, y] of cells((x, y) => bodyAt('strand', x, y) && axesOf('strand', x, y).d >= lines.in && wades(x, y)))
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]]) assert.ok(bodyAt('strand', x + u, y + v) || !wades(x + u, y + v), `${x},${y} to ${x + u},${y + v}`)
})

test('the same waves come ashore on both maps where both hold the shore, and some on the rest of the lagoon', () => {
  const on = wavesOn(world), { dx, dy } = T.offset, z = T.zoneBox
  const all = (map, mx, my) => { const out = [], at = on(map).at; for (let cy = 0; cy < 64; cy++) for (let cx = 0; cx < 64; cx++) for (const [column, x, y, late] of at(cx, cy) ?? []) out.push([column, x - mx, y - my, late].join()); return out }
  const inside = s => { const [, x, y] = s.split(',').map(Number); return x > z.X0 && x < z.X1 && y > z.Y0 && y < z.Y1 - 1 }
  const out = all(outside.map, 0, 0), deep = all(strand.map, dx, dy)
  assert.deepEqual(out.filter(inside).sort(), deep.filter(inside).sort())
  assert.ok(out.filter(inside).length > 30 && out.filter(s => +s.split(',')[2] > z.Y1).length > 30, `${out.length} ${out.filter(inside).length}`)
})

test('he sees no further just past the line than before it, on the islet\'s beach and in its shallows too', () => {
  for (const bed of [undefined, 'heath', 'dry', 'wet', 'shoal']) for (let d = 0; d < 38; d++) assert.equal(strandSight(SIGHT.base, { bed }, 82 + d, 1), SIGHT.base, `${bed}, ${d}`)
  assert.ok(strandSight(SIGHT.base, { bed: 'dry' }, 150, 1) > SIGHT.base)
})
