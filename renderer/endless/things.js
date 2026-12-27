// What a place of an endless land holds: a clearing of the wood (woods.js), a
// spot on the plain (plains.js). Pure in the seed, the place and the toughness.
// The foes are the packs of the Wilds at that toughness (wilds/features.js),
// their rare ones left out, and the beasts are its forest's.
import { weaponContents } from '../systems/entities.js'
import { hashInt, mulberry32 } from '../wilds/rand.js'
import { PACKS, RARE, ANIMALS } from '../wilds/features.js'

// A hatchet lying at map cell (x, y), as buildEntities takes it.
export const hatchetAt = (x, y) => ({ kind: 'floating_pickup', x, y, contents: { type: 'weapon', ...weaponContents('hatchet') } })

// The spawns of place `c` ({ id, X, Y }), each on a cell of `floor` ([{ X, Y }],
// its open cells) and no two on one, as game.js buildEntities takes them but
// for the world cells. `holds`: [[kind, weight], ...], one of which is dealt:
//   mushrooms, animals, hoard (a chest under guard), pack (foes on their own),
//   fire (one somebody left), quiet (nothing)
export function thingsAt(seed, c, tier, floor, holds) {
  const rng = mulberry32(hashInt(seed, c.X, c.Y, 8120 + tier))
  const pick = a => a[Math.floor(rng() * a.length)]
  // from the middle out, roughly
  const cells = floor.map(({ X, Y }) => ({ X, Y, d: Math.hypot(X - c.X, Y - c.Y) + rng() })).sort((a, b) => a.d - b.d)
  const out = []
  const put = s => { const at = cells.shift(); if (at) out.push({ ...s, X: at.X, Y: at.Y }) }
  const animal = species => put({ kind: 'npc', species, id: `npc:endless:${c.id}:${out.length}` })
  const foes = () => { for (const f of pick(PACKS[tier].filter(p => !RARE.has(p)))) f.npc ? animal(f.npc) : put(f) }

  let r = rng() * holds.reduce((sum, [, w]) => sum + w, 0)
  const [kind] = holds.find(([, w]) => (r -= w) < 0) ?? holds.at(-1)
  if (kind === 'mushrooms') for (let n = 2 + Math.floor(rng() * 3); n > 0; n--) put({ kind: 'wild_mushroom' })
  else if (kind === 'animals') for (let n = 1 + Math.floor(rng() * 3); n > 0; n--) animal(pick(ANIMALS.forest))
  else if (kind === 'hoard') { put({ kind: 'chest' }); foes() }
  else if (kind === 'pack') foes()
  else if (kind === 'fire') put({ kind: 'campfire' })
  return out
}
