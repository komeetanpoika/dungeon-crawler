// When the Build tab draws its map again, and how much of it. A map of a few
// hundred cells could be drawn whole at every painted cell and once more for
// every tile image that arrived; one of 140 x 64 cells cannot. No DOM.
import { sceneryOf, rootOf, backToFront, REACH, BOX } from '../../renderer/scenery/place.js'
import { splitTone } from '../../renderer/data/kaleva-tones.js'

// One draw a frame at most: of the box of the cells touched since the last one
// ({ x0, y0, x1, y1 }, both ends in it), or of everything (null) if everything
// was asked for.
export function makeRedraw({ draw, frame = requestAnimationFrame }) {
  let box = null, whole = false, asked = false
  const ask = () => {
    if (asked) return
    asked = true
    frame(() => {
      const now = whole ? null : box
      box = null; whole = asked = false
      draw(now)
    })
  }
  return {
    touch(x, y) {
      box = box ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) } : { x0: x, y0: y, x1: x, y1: y }
      ask()
    },
    all() { whole = true; ask() },
  }
}

// How far from its own cell a look's recipe may read. The game's tile layer
// mends within REACH of a changed cell, as nothing read from farther off
// changes in play (scenery/place.js near.corner: a house's corner, eight cells
// from one within REACH; near.steps: ten along a road). Here all of it can be
// painted.
const SIGHT = REACH + 8

// A painted map's names as scenery/place.js reads them. Ground in other colours
// (moss, peat: 'ow_grass_0~m') the look is told nothing of: it would lay lawn on it
// and the edge of a trail round it. Its edges the game draws, on the finished land.
export function namesOf({ base, overlay }) {
  const nameAt = (x, y) => overlay[y]?.[x] ?? null
  nameAt.ground = (x, y) => { const name = base[y]?.[x] ?? null; return name && splitTone(name).tone ? null : name }
  return nameAt
}

// What a look makes of a map, kept cell by cell from one draw to the next:
// whether the cell still shows its own overlay tile, and the pictures rooted
// in it. So after painting only the cells that came out differently are drawn.
export function makeStanding() {
  let kept = []
  const cell = ({ look, nameAt, offX, offY, seed }, x, y) => ({
    own: !!nameAt(x, y) && !rootOf(look, nameAt, x, y),
    items: sceneryOf(look, nameAt, x, y, offX + x, offY + y, seed),
  })
  return {
    // Work it out for a map ({ look, nameAt, w, h, offX, offY, seed }: names as
    // scenery/place.js reads them): all of it, or what the cells of `box` can
    // have changed since the last time. Hands back the box of cells to draw.
    work(map, box) {
      const { w, h } = map
      if (!box) {
        kept = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => cell(map, x, y)))
        return { x0: 0, y0: 0, x1: w - 1, y1: h - 1 }
      }
      const at = { x0: w, y0: h, x1: -1, y1: -1 }
      // a cell's pictures stand out of it by BOX at most
      const take = (x0, y0, x1, y1) => {
        at.x0 = Math.max(0, Math.min(at.x0, x0 - BOX.side)); at.x1 = Math.min(w - 1, Math.max(at.x1, x1 + BOX.side))
        at.y0 = Math.max(0, Math.min(at.y0, y0 - BOX.up)); at.y1 = Math.min(h - 1, Math.max(at.y1, y1 + BOX.down))
      }
      take(box.x0, box.y0, box.x1, box.y1)
      for (let y = Math.max(0, box.y0 - SIGHT); y <= Math.min(h - 1, box.y1 + SIGHT); y++) for (let x = Math.max(0, box.x0 - SIGHT); x <= Math.min(w - 1, box.x1 + SIGHT); x++) {
        const now = cell(map, x, y)
        if (JSON.stringify(now) === JSON.stringify(kept[y][x])) continue
        kept[y][x] = now
        take(x, y, x, y)
      }
      return at
    },
    own: (x, y) => kept[y][x].own,
    // every picture that can reach into the cells of `at`, back to front
    items(at) {
      const out = []
      for (let y = Math.max(0, at.y0 - BOX.down); y <= Math.min(kept.length - 1, at.y1 + BOX.up); y++)
        for (let x = Math.max(0, at.x0 - BOX.side); x <= Math.min(kept[0].length - 1, at.x1 + BOX.side); x++) out.push(...kept[y][x].items)
      return out.sort(backToFront)
    },
  }
}
