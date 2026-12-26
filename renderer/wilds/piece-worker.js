// Makes Wilds pieces on a thread of its own, so the frame never waits for one
// (piece-source.js asks). A message in is { id, args }, args being
// generatePiece's own, answered by { id, packed }; or { id, note }, a
// scout's (scout.js), answered by { id, walks, pieces: [{ args, packed }] }.
// What goes wrong is answered by { id, error }.
import { generatePiece } from './piece.js'
import { packPiece } from './piece-pack.js'
import { scout } from './scout.js'

const memo = new Map()   // the scout's answers so far

self.onmessage = ({ data: { id, args, note } }) => {
  try {
    if (note) {
      if (memo.size > 4000) memo.clear()
      const { walks, pieces } = scout(note, memo)
      const out = pieces.map(p => ({ args: p.args, packed: packPiece(p.piece) }))
      self.postMessage({ id, walks, pieces: out }, out.map(p => p.packed.ix.buffer))
      return
    }
    const packed = packPiece(generatePiece(...args))
    self.postMessage({ id, packed }, [packed.ix.buffer])
  } catch (e) {
    self.postMessage({ id, error: String(e?.message ?? e) })
  }
}
