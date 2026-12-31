// The birch-bark map of the Kalevanlinna map (what it knows: pocket/bark.js; its picture: bark-art.js): the corner
// one, a canvas of its own in the HUD, and the same picture held up large (ui/bark-panel.js). The side that is up is
// kept as it is until something on it changes; the ember and its sparks go onto a copy of it a few times a second.
import { barkOf, barkLine, chainOf, STEPS } from '../pocket/bark.js'
import { N, citySide, regionSide, onCity, onRegion } from './bark-art.js'
import { classOf, CLASS } from '../wilds/map.js'

const BEATS = 5            // times a second the ember is drawn anew
const TRAIL = 70, JUMP = 3 // tiles: how much of their way in the city stays scorched; further than this at once is no step

let pocketOf = null, side = null, key = '', trail = []
let last = '', watched = null

// Where the party has walked on the outside map; begun anew when it is set down elsewhere.
function tread({ x, y }) {
  const end = trail.at(-1)
  if (end && end[0] === x && end[1] === y) return
  if (end && Math.hypot(end[0] - x, end[1] - y) > JUMP) trail = []
  trail.push([x, y])
  if (trail.length > TRAIL) trail.shift()
}

// The bark as it is now, `t` seconds on: { cells, line }. `hero`: their tile on the map they are on.
export function barkNow(pocket, life, hero, t) {
  if (pocketOf !== pocket) { pocketOf = pocket; key = ''; trail = [] }
  const view = barkOf(pocket, life, hero), { where } = view, chain = where === 'outside' ? null : chainOf(pocket, where).map(m => m.id)
  const now = JSON.stringify([where, view.seen, view.next, view.won, view.wake ?? (view.wake === null ? 0 : 1)])
  if (now !== key) {
    key = now
    const { map } = pocket.outside
    side = chain ? regionSide(chain, view) : citySide((x, y) => !!map[y]?.[x] && (classOf(map[y][x]) === CLASS.water || map[y][x].bed === 'shoal'), view.won)
  }
  if (!chain) tread(hero)
  return { cells: chain ? onRegion(side, chain, view, STEPS, t) : onCity(side, view, trail, t), line: barkLine(view) }
}

export function putBark(canvas, cells) {
  if (canvas.width !== N) canvas.width = N
  if (canvas.height !== N) canvas.height = N
  const g = canvas.getContext('2d'), im = g.createImageData(N, N)
  new Uint32Array(im.data.buffer).set(cells)
  g.putImageData(im, 0, 0)
}

// The corner one, once a frame. `hero` null: there is none. `still`: a device set to less motion.
export function updateBark(pocket, life, hero, show, t, { still = false } = {}) {
  const el = document.getElementById('bark')
  if (!el) return
  const on = !!(show && pocket && life && hero)
  if (el.hidden === on) {
    el.hidden = !on
    document.body.classList.toggle('has-bark', on)
    last = ''
  }
  if (!on) return
  // (a browser that lost its graphics process gives the canvas back blank)
  if (watched !== el) { watched = el; el.addEventListener?.('contextrestored', () => { last = '' }) }
  const beat = still ? 0 : Math.floor(t * BEATS), stamp = `${pocket.where},${hero.x},${hero.y},${beat},${life.count}`
  if (stamp === last) return
  last = stamp
  putBark(el, barkNow(pocket, life, hero, beat / BEATS).cells)
}
