// What the next move of the window will ask, asked ahead of it. When the
// window re-centres, new land may become a tale's place (tales.js admit) or
// the place of a piece of the Sampo (city/sampo-places.js admitSampo), and
// whether a place can be walked into is only known by building it (world.js
// placeWalkable). The piece worker goes through the four moves the hero may
// make next, on a copy of what the world remembers, and sends back every such
// answer, the pieces of the places taken, and what it worked out of the seed
// on the way (facts.js), the road each village will speak of among it. Nothing is decided here: the game goes through the
// real move itself and finds its questions answered.
// DOM-free; runs in the worker (piece-worker.js) but for scoutNote.
import { makeWorld, admitTales, pieceArgs, GEN } from './world.js'
import { admitSampo } from './city/sampo-places.js'
import { exportSampo } from './city/sampo.js'
import { generatePiece } from './piece.js'
import { WIN } from './window.js'
import { noteFacts } from './facts.js'
import { firstRoad } from './roads.js'
import { villageAt, pieceKey } from './layout.js'

const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1]]

// What the worker has to know of the world: plain data.
export function scoutNote(world) {
  return {
    origin: { ...world.origin },
    saved: {
      seed: world.seed, gen: GEN, deals: Object.fromEntries(world.deals),
      records: Object.fromEntries([...world.records.keys()].map(k => [k, {}])),
      tales: Object.fromEntries([...world.tales].map(([k, t]) => [k, { ...t, flags: { ...t.flags } }])),
      places: Object.fromEntries([...world.places].map(([k, p]) => [k, { ...p }])),
      sampo: exportSampo(world.sampo),
    },
    barred: [...(world.barred ?? [])],
  }
}
// Changes when the answers may: where the window lies and what is remembered of the land.
export const scoutMark = world => `${world.origin.wx},${world.origin.wy}:${world.records.size}:${world.places.size}:${world.deals.size}:${world.barred?.size ?? 0}`

// { walks: [[key, bool]], facts: [[key, answer]], pieces: [{ args, piece }] }.
// `memo` (a Map) keeps the answers from one call to the next.
export function scout(note, memo = new Map()) {
  const facts = new Map()
  noteFacts(facts)
  try { return { ...moves(note, memo), facts: [...facts] } } finally { noteFacts(null) }
}
function moves({ origin, saved, barred }, memo) {
  const walks = new Map(), pieces = new Map()
  for (const [dx, dy] of MOVES) {
    const world = makeWorld(saved)
    world.origin = { wx: origin.wx + dx, wy: origin.wy + dy }
    world.barred = new Set(barred)
    world.source = {
      take: () => null,
      walk(key) { const known = memo.get(key); if (known !== undefined) walks.set(key, known); return known },
      noteWalk(key, ok) { memo.set(key, ok); walks.set(key, ok) },
    }
    const nine = Array.from({ length: WIN * WIN }, (_, i) => ({ wx: world.origin.wx + i % WIN, wy: world.origin.wy + Math.floor(i / WIN) }))
    for (const { wx, wy } of nine) if (villageAt(world.seed, wx, wy)) firstRoad(world.seed, pieceKey(wx, wy))
    for (const key of [...admitTales(world, nine), ...admitSampo(world, nine)]) {
      const args = pieceArgs(world, ...key.split(',').map(Number)), name = JSON.stringify(args)
      if (pieces.has(name)) continue
      const last = world._tried
      pieces.set(name, { args, piece: last?.key === name ? last.piece : generatePiece(...args) })
    }
  }
  return { walks: [...walks], pieces: [...pieces.values()] }
}
