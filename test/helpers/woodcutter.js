// Somebody who walks an endless land (renderer/endless/land.js) as the hero
// does: a cell at a time, felling with the game's own axe (systems/lumber.js)
// what stands in the way. And the way home as anybody would find it on the
// map, worked out here and not asked of the land.
import { TILE } from '../../renderer/systems/entities.js'
import { harvest, resolveHarvest } from '../../renderer/systems/lumber.js'
import { startOf, doorOf, step } from '../../renderer/endless/land.js'

export const SIDES = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] }
const EDGES = Object.values(SIDES)
export const isOpen = (map, x, y) => map[y]?.[x]?.tile === TILE.FLOOR

// The cells from `from` to `to` over open ground, both ends included, or null.
export function pathOver(map, from, to) {
  const w = map[0].length, key = (x, y) => y * w + x
  const came = new Map([[key(from.x, from.y), null]]), queue = [from]
  for (const c of queue) {
    if (c.x === to.x && c.y === to.y) {
      const path = []
      for (let at = c; at; at = came.get(key(at.x, at.y))) path.push(at)
      return path.reverse()
    }
    for (const [dx, dy] of EDGES) {
      const x = c.x + dx, y = c.y + dy
      if (!isOpen(map, x, y) || came.has(key(x, y))) continue
      came.set(key(x, y), c)
      queue.push({ x, y })
    }
  }
  return null
}

// `onMark(view)`: called each time the land was laid anew, with the cells he
// saw a moment before, copied: view[dy + sees][dx + sees], out to `sees`.
export function woodcutter(land, { onMark = null, sees = 24 } = {}) {
  const at = startOf(land)
  const look = () => Array.from({ length: 2 * sees + 1 }, (_, j) => Array.from({ length: 2 * sees + 1 }, (_, i) => ({ ...land.map[at.y + j - sees][at.x + i - sees] })))
  const me = {
    at, steps: 0, felled: 0,
    marks: [],   // the world cells he stood on when the land was laid anew
    world: () => ({ X: land.ox + at.x, Y: land.oy + at.y }),
    wayHome: () => pathOver(land.map, at, doorOf(land)),
    settle() {
      const view = onMark && look()
      const moved = step(land, at.x, at.y)
      if (!moved) return
      at.x += moved.dx; at.y += moved.dy
      me.marks.push(me.world())
      onMark?.(view)
    },
    // One cell over; without the axe only onto open ground. False if he could not.
    go([dx, dy], { axe = true } = {}) {
      const x = at.x + dx, y = at.y + dy
      if (!isOpen(land.map, x, y)) {
        const tree = axe && resolveHarvest(land.map, x, y)
        if (!tree) return false
        while (!isOpen(land.map, x, y)) if (harvest(land.map, tree.x, tree.y, { chop: 2 }).keeps) return false   // (one no axe fells)
        me.felled++
        me.settle()
      }
      at.x = x; at.y = y
      me.steps++
      me.settle()
      return true
    },
    // Fells the tree beside him on that side, as a wide swing does, and stays where he is.
    fell([dx, dy]) {
      const tree = resolveHarvest(land.map, at.x + dx, at.y + dy)
      while (tree && !isOpen(land.map, at.x + dx, at.y + dy)) harvest(land.map, tree.x, tree.y, { chop: 2 })
      me.settle()
    },
    // `n` steps that way, round whatever no axe fells (a lamp) by the side given.
    walk(side, n, round = side[0] ? SIDES.north : SIDES.east) {
      for (let i = 0; i < n; i++) if (!me.go(side) && !me.go(round)) throw new Error(`stuck at ${JSON.stringify(me.world())} after ${me.steps} steps`)
    },
    // One step along the way home, on open ground. False when he is there.
    homeward() {
      const path = me.wayHome()
      if (!path) throw new Error(`no way home from ${JSON.stringify(me.world())} after ${me.steps} steps`)
      if (path.length === 1) return false
      if (!me.go([path[1].x - at.x, path[1].y - at.y], { axe: false })) throw new Error('the way home is shut')
      return true
    },
    // Walks home with the axe on the belt; how many steps it took.
    goHome(limit = 5000) {
      for (let n = 0; n <= limit; n++) if (!me.homeward()) return n
      throw new Error(`not home after ${limit} steps`)
    },
  }
  me.settle()
  return me
}
