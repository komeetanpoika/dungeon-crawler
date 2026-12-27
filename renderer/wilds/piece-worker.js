// Makes Wilds pieces on a thread of its own, so the frame never waits for one
// (piece-source.js asks). A message in is { id, args }, args being
// generatePiece's own, answered by { id, packed }; or { id, note }, a
// scout's (scout.js), answered by { id, walks, facts, pieces: [{ args, packed }] },
// each fact told once.
// What goes wrong is answered by { id, error }.
import { generatePiece } from './piece.js'
import { packPiece } from './piece-pack.js'
import { scout } from './scout.js'

const memo = new Map()   // the scout's answers so far
const told = new Set()   // the facts the game has

self.onmessage = ({ data: { id, args, note } }) => {
  try {
    if (note) {
      if (memo.size > 4000) memo.clear()
      const { walks, facts, pieces } = scout(note, memo)
      if (told.size > 8000) told.clear()
      const news = facts.filter(([key]) => !told.has(key))
      for (const [key] of news) told.add(key)
      const out = pieces.map(p => ({ args: p.args, packed: packPiece(p.piece) }))
      self.postMessage({ id, walks, facts: news, pieces: out }, out.map(p => p.packed.ix.buffer))
      return
    }
    const packed = packPiece(generatePiece(...args))
    self.postMessage({ id, packed }, [packed.ix.buffer])
  } catch (e) {
    self.postMessage({ id, error: String(e?.message ?? e) })
  }
}
