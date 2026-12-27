// The way into the endless wood by its door: a thicket eleven cells across in
// the first piece west of the home village, with a gap in it between two
// lamps. It is far larger inside. (Set into the finished piece: plot.js.)
import { plotFor, plant, put, mendBeside } from './plot.js'

export const hasMouth = (wx, wy) => wx === -1 && wy === 0

const LAMP = 'ow_prop_city_lamp_lit', STONE = 'ow_cobble_green'
const SIGN = { title: 'Metsänpeitto', lines: ['Bring an axe. Nobody walks in here but where he cuts.', 'Go as far as you like: it has no other side.', 'The way out is never far behind you.'] }

// Its cells about the mouth, (0, 0): the trees of an oval that lies north of
// it, the lamps, and the stones that lead up to it from the south.
const TREES = [], STONES = [[0, 0], [0, 1], [0, 2]], LAMPS = [[-1, 0], [1, 0]], SIGN_AT = [1, 2]
for (let dy = -7; dy <= 1; dy++) for (let dx = -5; dx <= 5; dx++) {
  if ((dx / 5.4) ** 2 + ((dy + 3) / 4.4) ** 2 > 1) continue
  if (![...STONES, ...LAMPS].some(([x, y]) => x === dx && y === dy)) TREES.push([dx, dy])
}
// (the cell he comes up from was open before, and is let be)
const SHAPE = { solid: [...TREES, ...LAMPS, SIGN_AT], opened: STONES, foot: [0, 3] }

// Sets the thicket into the piece. Returns its mouth, now among the piece's
// ways down (`caves`), or null if there was no room for it.
export function openMouth(piece, seed) {
  const at = plotFor(piece, SHAPE)
  if (!at) return null
  const { cells } = piece, { x, y } = at
  plant(cells, TREES, x, y, seed)
  for (const [dx, dy] of STONES) put(cells, x + dx, y + dy, null, true, STONE)
  for (const [dx, dy] of LAMPS) put(cells, x + dx, y + dy, LAMP)
  put(cells, x + SIGN_AT[0], y + SIGN_AT[1], 'ow_sign')
  mendBeside(cells, [...SHAPE.solid, ...SHAPE.opened], x, y)
  const mouth = { x, y, endless: 'woods', label: `wood:${piece.key}` }
  piece.caves.push(mouth)
  piece.signs.push({ x: x + SIGN_AT[0], y: y + SIGN_AT[1], title: SIGN.title, lines: [...SIGN.lines] })
  return mouth
}
