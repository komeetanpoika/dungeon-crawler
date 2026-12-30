// The page behind `render.mjs --look` and `strand-cost.mjs`: the Kalevanlinna maps as their
// rules lay them now round the files they are laid round (lay-land.mjs `given`), and land that is
// not in the game yet (`add`), drawn by the game's own tile layer in the game's look. Served by the
// scenery lab's server (tools/scenery-lab/serve.mjs), driven through window.look (look-page.mjs).
import { makeTileLayer, CHUNK } from '../../renderer/render/tile-layer.js'
import { loadMoreSprites } from '../../renderer/render/sprites.js'
import { addSquares, loadPicture } from '../../renderer/render/sheet.js'
import { readGrounds, makePainter } from '../../renderer/render/beds.js'
import { bedsOn, makeTide, turnTiles } from '../../renderer/pocket/kaleva-tide.js'
import { rankOf } from '../../renderer/data/strand-beds.js'
import { tideSquare } from '../../renderer/data/strand-things.js'
import { LOOKS, DEFAULT_LOOK, PICTURES, pictureTiles } from '../../renderer/data/scenery.js'
import { buildPictures, pictureDefsFromFile, wholeDefs } from '../../renderer/scenery/pictures.js'
import { KALEVA_SEED, REGIONS } from '../../renderer/pocket/kaleva.js'
import { kalevaMouth } from '../../renderer/pocket/mouth.js'
import { layKaleva } from '../../renderer/pocket/kaleva-lay.js'
import { loadKalevaArt } from '../../renderer/pocket/kaleva-art.js'
import { KALEVA_PICTURES, TONED_PICTURES, COPPER_ROCK, kalevaLook } from '../../renderer/data/scenery-kaleva.js'
import { tonedGround } from '../../renderer/data/kaleva-tones.js'
import { addTones } from '../../renderer/render/tones.js'

const S = 32   // the game's own pixels a tile: every chunk is drawn at that and brought to size
const canvas = (w, h) => { const c = document.createElement('canvas'); if (w) { c.width = w; c.height = h } return c }
const json = async url => { const r = await fetch(url); return r.ok ? r.json() : null }
const look = kalevaLook(LOOKS[DEFAULT_LOOK])
const maps = {}, sprites = {}
let pictures = null, paint = null

// every cell of the map seen, and the pictures its cells name loaded
function use(name, map, more) {
  const names = new Set()
  for (const row of map) for (const c of row) {
    c.explored = c.visible = true
    // (a place's squares come from its big pictures, the strand's and a case's from theirs, copper rock's tile is the plain rock's)
    for (const n of [c.skin, c.overlay, c.deco]) if (n && !/^(mn|tide|shore)_/.test(n)) names.add(COPPER_ROCK[n] ?? n)
  }
  maps[name] = { map, ...more }
  return names
}
// the squares the strand's rules paint themselves
const addTides = img => addSquares(sprites, img, tideSquare)
// `files`: what the regions are laid round, and `wanted` those to lay ('outside' is all of them); null when none is (a case alone).
// `ebb`: how often the sea has drawn back
async function build(files, wanted, ebb = 0) {
  const names = new Set(), own = pictureDefsFromFile(await json('../../renderer/data/scenery-pictures.json') ?? {})
  let sheets = {}
  if (files) {
    const regions = wanted.includes('outside') ? REGIONS : REGIONS.filter(n => wanted.includes(n)), laid = layKaleva(files, regions), { outside, deeps } = laid
    sheets = laid.sheets
    let field = () => null
    if (deeps.strand) {
      // (as the game has it: kaleva-session.js; there an ebb's list comes from the stored land)
      const { map, w, h, place, tides } = deeps.strand, tide = makeTide({ map, w, h, place, tides: tides.map(list => ({ at: list.map(t => t[0]), cell: i => list[i][1] })) })
      for (let k = 1; k <= ebb; k++) turnTiles(tide, k)
      field = bedsOn({ outside, regions: { strand: { map, tide, topology: kalevaMouth('strand') } } })
    }
    // (a region's scenery is scattered by the outside's cells: mouth-session.js mouthSceneryAt)
    for (const [name, map, off] of [['outside', outside.map, { X: 0, Y: 0 }], ...regions.map(n => [n, deeps[n].map, kalevaMouth(n).toOutside(0, 0)])]) for (const n of use(name, map, { off, field: field(map) })) names.add(n)
  }
  for (const t of [...pictureTiles(), ...pictureTiles(own)]) names.add(t)
  await loadMoreSprites(sprites, [...names])
  const art = await loadKalevaArt(sprites)
  // (the squares of the land as it was laid just now, over the stored ones)
  for (const { width, height, pixels } of Object.values(sheets)) {
    const c = canvas(width, height)
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0)
    addTides(c)
  }
  addTones(sprites, [...pictureTiles(TONED_PICTURES), ...tonedGround(Object.values(maps).map(m => m.map))], canvas)
  const build = (defs, how) => buildPictures(sprites, () => canvas(), defs, S / 16, how)
  pictures = { ...build({ ...PICTURES, ...wholeDefs(own, sprites) }), ...build(KALEVA_PICTURES, { oneSheet: true }) }
  const grounds = readGrounds(art.grounds, canvas)
  paint = grounds && makePainter(grounds)
  return Object.fromEntries(Object.entries(maps).map(([n, { map }]) => [n, [map[0].length, map.length]]))
}
// Land that is not in the game yet, under `name`, from the file at `url`: { x0, y0, cells, sea, squares }, (x0, y0) the
// strand's tile of its first cell, its cells as the game has them, `sea` { depth, ink, calm } a list each,
// a number a cell, and `squares` a picture (its address) of what its cells carry: 'tide_<n>', in place of the strand's.
async function add(name, url) {
  const { x0 = 0, y0 = 0, cells, sea, squares = null } = await json(url)
  const h = cells.length, w = cells[0].length, all = { w: x0 + w, h: y0 + h }
  for (const n of ['depth', 'ink', 'calm']) { all[n] = new Float32Array(all.w * all.h); for (let y = 0; y < h; y++) all[n].set(sea[n].slice(y * w, y * w + w), (y0 + y) * all.w + x0) }
  const field = { rank: (x, y) => rankOf(cells[y]?.[x]), bed: (x, y) => cells[y]?.[x]?.bed ?? null, sea: all, dx: x0, dy: y0 }
  // (on the outside map the strand's tile (x, y) is (x - 48, y + 176))
  const names = use(name, cells, { off: { X: x0 - 48, Y: y0 + 176 }, field })
  if (squares) addTides(await loadPicture(squares))
  await loadMoreSprites(sprites, [...names])
}
function layerFor(name, make = () => canvas()) {
  const { off, field } = maps[name], layer = makeTileLayer(make)
  layer.setScenery({ look, pictures, offX: off.X, offY: off.Y, seed: KALEVA_SEED })
  if (field && paint) layer.setBeds({ paint, field: () => field, key: name })
  return layer
}
// `w` x `h` tiles from (x0, y0) of a map, `px` pixels a tile, on the page as #view
function draw(name, x0, y0, w, h, px) {
  const { map } = maps[name], layer = layerFor(name), out = canvas(w * px, h * px), o = out.getContext('2d')
  const big = canvas(CHUNK * S, CHUNK * S), g = big.getContext('2d')
  o.imageSmoothingEnabled = px < S; o.imageSmoothingQuality = 'high'; g.imageSmoothingEnabled = false
  for (let y = y0; y < y0 + h; y += CHUNK) for (let x = x0; x < x0 + w; x += CHUNK) {
    g.fillStyle = '#000'; g.fillRect(0, 0, big.width, big.height)
    layer.draw(g, map, sprites, S, x * S, y * S, big.width, big.height, 0)
    layer.drawOver(g, map, sprites, S, x * S, y * S, big.width, big.height, 0)
    o.drawImage(big, (x - x0) * px, (y - y0) * px, CHUNK * px, CHUNK * px)
  }
  out.id = 'view'; document.body.replaceChildren(out)
  return out.toDataURL('image/png')
}
// What it costs to lay each piece of a map (16 x 16 tiles) somebody can walk on, 24 tiles of it at least:
// { x, y, ms } by its first tile, the least of `rounds`
async function cost(name, rounds = 2) {
  // (a few canvases over and over: those thrown away are not cleared up in time)
  const few = Array.from({ length: 8 }, () => canvas())
  let turn = 0
  const { map } = maps[name], layer = layerFor(name, () => few[turn++ % few.length]), view = canvas(CHUNK * S, CHUNK * S), v = view.getContext('2d'), one = canvas(1, 1).getContext('2d', { willReadFrequently: true }), out = new Map()
  let t = 0
  layer.clock = () => (t += 100)   // (next to nothing is laid ahead)
  for (let y = 0; y < map.length; y += CHUNK) for (let x = 0; x < map[0].length; x += CHUNK) {
    let floor = 0
    for (let j = y; j < Math.min(map.length, y + CHUNK); j++) for (let i = x; i < Math.min(map[0].length, x + CHUNK); i++) if (map[j][i].tile === 1) floor++
    if (floor >= 24) out.set(`${x},${y}`, { x, y, ms: Infinity })
  }
  for (let r = 0; r < rounds; r++) for (const p of out.values()) {
    layer.drop()
    const t0 = performance.now()
    layer.draw(v, map, sprites, S, p.x * S, p.y * S, CHUNK * S, CHUNK * S, 0)
    one.drawImage(view, 0, 0, 1, 1, 0, 0, 1, 1); one.getImageData(0, 0, 1, 1)   // (what is asked of a canvas is done when it is read)
    p.ms = Math.min(p.ms, performance.now() - t0)
    if ((p.x + p.y) % 112 === 0) await new Promise(f => setTimeout(f, 0))
  }
  return [...out.values()]
}
window.look = { build, add, draw, cost }
document.title = 'ready'
