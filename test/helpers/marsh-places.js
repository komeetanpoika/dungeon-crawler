// The marsh's places as the design has them, for its tests.
import { STAMPS } from '../../renderer/pocket/kaleva-kit.js'
import { stampCells } from '../../renderer/pocket/kaleva-chain.js'

// The five: north-west tile and size, in the order he comes by them; `near`: how
// many tiles off everybody passes at most.
const place = (id, x, y, w, h, near) => ({ id, x, y, w, h, near, box: [x, y, x + w - 1, y + h - 1] })
export const MARSH_PLACES = [
  place('birch', 332, 244, 17, 14, 9), place('peat', 203, 115, 24, 13, 0), place('sunken', 119, 233, 19, 16, 0),
  place('faces', 235, 295, 15, 10, 5), place('landing', 222, 230, 18, 16, 4),
]
// The five small things: each one's middle, and the tip of the wrong turn it lies by.
export const MARSH_SMALL = { camp: [[315, 296], [313, 305]], graves: [[185, 263], [175, 262]], shrine: [[127, 180], [115, 177]], cutter: [[167, 299], [170, 305]], statue: [[263, 274], [274, 265]] }
export const smallCells = () => Object.entries(MARSH_SMALL).flatMap(([id, [[x, y]]]) => stampCells(STAMPS[id], x, y).map(c => [c.x, c.y]))
