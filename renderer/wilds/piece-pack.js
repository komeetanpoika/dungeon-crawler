// A Wilds piece made small enough to hand from one thread to another
// (piece-worker.js makes them, piece-source.js takes them in). A piece is
// 6400 cells but only some hundreds of different ones, so the cells go as a
// list of the different ones and one number a cell; the rest of the piece is
// small and goes as it is. DOM-free.
import { PIECE } from './layout.js'

// { rest, kinds: [cell], ix: Uint16Array }. Every value of a cell must be a
// plain one (no object inside a cell): unpackPiece copies a cell one level deep.
export function packPiece(piece) {
  const { cells, ...rest } = piece
  const kinds = [], byKey = new Map(), ix = new Uint16Array(PIECE * PIECE)
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
    const c = cells[y][x], key = JSON.stringify(c)
    let i = byKey.get(key)
    if (i === undefined) { byKey.set(key, i = kinds.length); kinds.push(c) }
    ix[y * PIECE + x] = i
  }
  return { rest, kinds, ix, order: Object.keys(piece) }
}

// The piece again, every cell an object of its own (the game writes on them).
export function unpackPiece(packed) {
  const steps = unpackSteps(packed)
  for (;;) { const s = steps.next(); if (s.done) return s.value }
}
// The same some rows at a time: 6400 objects are a good part of a frame on a phone.
const ROWS = 20
export function* unpackSteps({ rest, kinds, ix, order }) {
  const cells = new Array(PIECE)
  for (let y = 0; y < PIECE; y++) {
    if (y && y % ROWS === 0) yield
    const row = cells[y] = new Array(PIECE)
    for (let x = 0; x < PIECE; x++) row[x] = { ...kinds[ix[y * PIECE + x]] }
  }
  const piece = {}
  for (const k of order) piece[k] = k === 'cells' ? cells : rest[k]
  return piece
}
