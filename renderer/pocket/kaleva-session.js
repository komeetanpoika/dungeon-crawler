// The Kalevanlinna map in the running game: its outside and its three
// deeps made into one pocket (mouth-session.js makeMouths, the regions in
// kaleva.js REGIONS order, each entered through its fixed mouth, mouth.js),
// from the regions stored ahead of time (land-file.js: the code that lays them
// is not in the game), and what game.js asks of it besides: the signs he can
// read where he stands. And the Wilds' country he stands in (landAt:
// none is desert, so game.js's sight rule is the Wilds' outside the desert).
// DOM-free.
import { KALEVA_SEED, REGIONS } from './kaleva.js'
import { makeMouths } from './mouth-session.js'
import { layKalevaOutside, finishKalevaOutside } from './kaleva-outside.js'
import { readLand } from './land-file.js'
import { makeTide, turnTiles } from './kaleva-tide.js'
import { readyCity } from '../wilds/city/runtime.js'

// The map opened: the regions got from `store` (land-store.js makeLandStore),
// then built in steps (buildInSteps, `between` and `alive`). What it is drawn
// with (`pictures()`: kaleva-art.js) is asked for at once and comes in while it
// is built; when both are there its ground gets its other colours
// (`colour(pocket)`: render/tones.js). Null if any of it could
// not be had, which `say` is told in words for the player, or once he has left
// (`alive()` no longer holds), and then nothing is built and nothing is said. `sea`: how many
// ebbs have run on its strand.
export async function openKaleva({ store, pictures, colour, alive, between, say, sea = 0 }) {
  const had = async get => {
    try { return await get() } catch (e) {
      console.warn('The Kalevanlinna map:', e.cause ?? e)
      if (alive()) say(e.message)
      return null
    }
  }
  const coming = pictures()
  coming.catch(() => {})   // (a refusal is told when it is their turn, or not at all)
  const stored = await had(store.get)
  const pocket = stored && await buildInSteps(kalevaSteps(stored, { sea }), { between, alive })
  const drawn = pocket && await had(async () => { await coming; colour(pocket); return true })
  return drawn && alive() ? pocket : null
}

// The pocket from the stored regions (by name, unzipped) in one go, for Node
// and the tests.
export function makeKaleva(stored, { sea = 0 } = {}) {
  const steps = kalevaSteps(stored, { sea })
  for (let s = steps.next(); ; s = steps.next()) if (s.done) return s.value
}

// The same build in steps, named as they are done: 'city' (its cells), 'outside'
// (its own country laid round the city and the regions' fields), then each deep
// (REGIONS order), the outside's cells in it where the two are one; it returns
// the pocket, every map's path grids and followers' fields made (makeMouths).
// The game lets a frame through between steps (game.js beginRun), so the build
// runs behind the loading line while the pictures come in. Every step is pure.
export function* kalevaSteps(stored, { sea = 0 } = {}) {
  readyCity(KALEVA_SEED)   // (its cells, kept for the outside; and its people's ways and days, so that no frame has to)
  yield 'city'
  const lands = REGIONS.map(name => readLand(stored[name]))
  const outside = finishKalevaOutside(layKalevaOutside(Object.fromEntries(lands.map(l => [l.name, l.field]))))
  yield 'outside'
  const regions = []
  for (const { name, field, inside } of lands) {
    const deep = inside(outside)
    // (a region the sea draws back from, and it has: before the path grids are made)
    if (deep.tides) {
      deep.tide = makeTide({ ...deep, w: field.T.w, h: field.T.h })
      for (let n = 1; n <= sea; n++) turnTiles(deep.tide, n)
    }
    regions.push({ name, topology: field.T, inside: deep })
    yield name
  }
  return makeMouths({ seed: KALEVA_SEED, outside, regions })
}

// Run a build's steps (kalevaSteps) with `between()` awaited after each, for
// as long as `alive()` holds: the pocket, or null once it does not, and then
// no further step is run (a build left behind builds nothing for nobody).
export async function buildInSteps(steps, { between, alive }) {
  for (;;) {
    if (!alive()) { steps.return?.(); return null }
    const s = steps.next()
    if (s.done) return s.value
    await between()
  }
}

// The signs he can read: the outside's while he is on it; none in a deep
// (the outside's lie at outside cells, which mean other places there).
export const signsFor = pocket => pocket.where === 'outside' ? pocket.outside.signs ?? [] : []

// The Wilds' country (wilds/layout.js BIOMES) for where he stands: the
// region he is in, and the wood round the city outside.
const LANDS = { outside: 'forest', mountain: 'mountain', marsh: 'marsh', strand: 'sea' }
export const landAt = pocket => LANDS[pocket.where] ?? 'forest'
