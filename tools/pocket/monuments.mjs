// The places kept as pictures (renderer/pocket/monuments.js) read from disk, for
// the tools that lay the Kalevanlinna map's regions and for the tests.
import { readFileSync } from 'node:fs'
import { readPng } from '../png-read.mjs'
import { MONUMENTS } from '../../renderer/data/monuments.js'
import { readMonument } from '../../renderer/pocket/monuments.js'
import { readRocks } from '../../renderer/pocket/strand-rocks.js'
import { COPPER_ROCK } from '../../renderer/data/scenery-kaleva.js'
import { SQUARE } from '../../renderer/render/sheet.js'
import { MEASURED } from '../../renderer/render/lock.js'
import { FIRES } from '../../renderer/pocket/kaleva-mountain.js'

const DIR = new URL('../../renderer/assets/kaleva', import.meta.url).pathname, TILES = new URL('../../renderer/assets/tiles', import.meta.url).pathname

// { id: monument } for the ids asked for; a slip in one throws, naming its file.
export const loadMonuments = (ids = Object.keys(MONUMENTS), dir = DIR) => Object.fromEntries(ids.map(id =>
  [id, readMonument(id, readFileSync(`${dir}/${id}.txt`, 'utf8'), { ground: readPng(`${dir}/${id}-ground.png`), stands: readPng(`${dir}/${id}-stands.png`) })]))

// The tall rocks of the strand.
export const loadRocks = (dir = DIR) => readRocks(readFileSync(`${dir}/strand-rocks.txt`, 'utf8'), readPng(`${dir}/strand-rocks.png`))

// What stands and lies about on the strand, the sheet of it (renderer/data/strand-things.js).
export const loadThings = (dir = DIR) => readPng(`${dir}/strand-things.png`)
// The sides of its cliffs, in pieces (renderer/pocket/kaleva-strand.js), and the bushes for their edges (strand-edge.js).
export const loadCliffs = (dir = DIR) => readPng(`${dir}/strand-cliffs.png`)
// Its waves: the foam at the foot of rock is painted from four columns of it (strand-edge.js).
export const loadWaves = (dir = DIR) => readPng(`${dir}/strand-waves.png`)

// The lock's five pictures: its painting, and the three its light is painted in.
export const lockPictures = (dir = DIR) => Object.fromEntries(['ground', 'stands', 'shine', 'bloom', 'fire'].map(n => [n, readPng(`${dir}/lock-${n}.png`)]))

// Its light is painted by itself, and some of it is in numbers (render/lock.js).
// A line for each part of it that no longer lies on the painting (`pics`: those
// five): whoever moved the door in the one would find it shining in the dark
// where it was. Another colour of the same door is no such thing.
export function lightOff(pics) {
  const { ground, stands, shine, bloom, fire } = pics, { door, foot, bowl, flame, eyes, eye } = MEASURED
  const sizes = { shine: [ground.width, ground.height], bloom: [ground.width / 4, ground.height / 4], fire: [bowl.w + flame.n * flame.w, 40] }
  const wrong = Object.entries(sizes).filter(([n, [w, h]]) => pics[n].width !== w || pics[n].height !== h)
  if (wrong.length) return wrong.map(([n, [w, h]]) => `lock-${n}.png is ${pics[n].width} x ${pics[n].height}, not ${w} x ${h}`)

  const at = (pic, x, y) => pic.pixels.subarray((y * pic.width + x) * 4, (y * pic.width + x) * 4 + 4)
  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
  const said = []
  // where it shines the floor is gold, much more red than blue: 88 of 100 pixels, 66 at most when the two lie one pixel apart
  let shines = 0, gold = 0
  for (let y = 0; y < shine.height; y++) for (let x = 0; x < shine.width; x++) {
    if (at(shine, x, y)[3] < 128) continue
    shines++
    const [r, , b] = at(ground, x, y)
    if (r - b > 70) gold++
  }
  if (gold < 0.75 * shines) said.push('lock-ground.png: the door is not where it shines: its light is painted in lock-shine.png and, a quarter of the size, in lock-bloom.png')
  // the embers are drawn in a band across the cold bowl: right above it and right under, the lit bowl is the cold one
  for (const [dx, dy] of FIRES) {
    const x0 = door.x + dx * SQUARE - bowl.foot.x, y0 = door.y + dy * SQUARE + foot - bowl.foot.y
    let off = 0
    for (const y of [bowl.y - 1, bowl.y + bowl.h, bowl.y + bowl.h + 1]) for (let x = 0; x < bowl.w; x++) {
      if (at(fire, x, y)[3] && !same(at(fire, x, y), at(stands, x0 + x, y0 + y))) off++
    }
    if (off) said.push(`lock-stands.png: the fire bowl at ${Math.floor(door.x / SQUARE) + dx},${Math.floor(door.y / SQUARE) + dy} is not the one that is lit there: that is painted in lock-fire.png`)
  }
  const gleam = [1, 3, 5].map(i => parseInt(eye.slice(i, i + 2), 16))
  if (!eyes.every(([x, y, w]) => Array.from({ length: w }, (_, i) => same(at(stands, x + i, y), gleam)).every(Boolean))) said.push('lock-stands.png: the eagle\'s eyes are not where they gleam in the dark: that is EYES in renderer/render/lock.js')
  return said
}

// Where a square of one of them is cut from, { file, sx, sy }, one of the strand's own two sheets, and where copper
// rock's tile is, the plain rock's; null for the name of a plain tile.
export function squareAt(name) {
  if (COPPER_ROCK[name]) return { file: `${TILES}/${COPPER_ROCK[name]}.png` }
  const [, n, c, r] = /^(?:tide_(\d+)|shore_(\d+)_(\d+))$/.exec(name) ?? []
  if (n) return { file: `${DIR}/strand-squares.png`, sx: (n & 127) * SQUARE, sy: (n >> 7) * SQUARE }
  if (c) return { file: `${DIR}/strand-things.png`, sx: c * SQUARE, sy: r * SQUARE }
  const [, id, layer, col, row] = /^mn_(\w+)_([gs])_(\d+)_(\d+)$/.exec(name) ?? []
  return id ? { file: `${DIR}/${id}-${layer === 'g' ? 'ground' : 'stands'}.png`, sx: col * SQUARE, sy: row * SQUARE } : null
}
