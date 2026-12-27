// The track a hero treads over an endless plain, as it is drawn
// (renderer/render/track.js): one strip that runs on from cell to cell, straight
// where he went slantwise, and trees stand in front of it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jointsOf, shapeOf, makeTrackLayer } from '../renderer/render/track.js'
import { keyOf } from '../renderer/endless/land.js'
import { TILE } from '../renderer/systems/entities.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'

const C = 16
// The sides of each cell somebody has gone over (land.js `to`: north, east, south
// and west, a bit each) who walked those `ways`, each a list of cells side by side.
function walked(...ways) {
  const to = new Map(), over = ([x, y], bit) => to.set(`${x},${y}`, (to.get(`${x},${y}`) ?? 0) | bit)
  for (const way of ways) way.forEach((c, i) => {
    over(c, 0)
    if (!i) return
    const [px, py] = way[i - 1], side = [[0, -1], [1, 0], [0, 1], [-1, 0]].findIndex(([dx, dy]) => dx === c[0] - px && dy === c[1] - py)
    over(way[i - 1], 1 << side); over(c, 1 << (side + 2) % 4)
  })
  return to
}
const line = (x0, y0, x1, y1) => { const n = Math.abs(x1 - x0) + Math.abs(y1 - y0); return Array.from({ length: n + 1 }, (_, i) => [x0 + Math.sign(x1 - x0) * i, y0 + Math.sign(y1 - y0) * i]) }
// The art pixels trodden, as one picture.
function picture(...ways) {
  const to = walked(...ways), out = new Set()
  for (const key of to.keys()) {
    const [x, y] = key.split(',').map(Number), shape = shapeOf(jointsOf((dx, dy) => to.get(`${x + dx},${y + dy}`) ?? 0))
    for (let py = 0; py < C; py++) for (let px = 0; px < C; px++) if (shape[py * C + px]) out.add(`${x * C + px},${y * C + py}`)
  }
  return { has: (x, y) => out.has(`${x},${y}`), size: out.size, all: [...out].map(k => k.split(',').map(Number)) }
}
const inOnePiece = pic => {
  const seen = new Set([pic.all[0].join()]), stack = [pic.all[0]]
  while (stack.length) { const [x, y] = stack.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + dx},${y + dy}`; if (pic.has(x + dx, y + dy) && !seen.has(k)) { seen.add(k); stack.push([x + dx, y + dy]) } } }
  return seen.size === pic.size
}

test('straight on it is a strip down the middle of the cells, as wide everywhere', () => {
  const pic = picture(line(0, 0, 4, 0))
  for (let x = 12; x < 68; x++) assert.deepEqual([...Array(C).keys()].filter(y => pic.has(x, y)), [5, 6, 7, 8, 9, 10], `at ${x}`)
  assert.ok(inOnePiece(pic))
  assert.equal(picture(line(0, 0, 0, 2)).size, picture(line(0, 0, 2, 0)).size)
})

test('slantwise it is a straight line too, not a stair', () => {
  const pic = picture([[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4]])
  assert.ok(inOnePiece(pic))
  // (from the middle of the first bend's side to the last one's: x - y stays 8)
  for (const [x, y] of pic.all) if (x > 24 && y > 16 && x < 64 && y < 56) assert.ok(Math.abs(x - y - 8) <= 5, `${x},${y} sticks out`)
  for (let y = 20; y < 52; y++) for (let off = -3; off <= 3; off++) assert.ok(pic.has(y + 8 + off, y), `a hole at ${y + 8 + off},${y}`)
})

test('two tracks side by side stay two, and a sharp turn is no patch', () => {
  const two = picture(line(0, 0, 4, 0), line(0, 1, 4, 1))
  for (let x = 0; x < 80; x++) assert.ok(!two.has(x, 15) && !two.has(x, 16), 'they run into one another')
  // up, a cell over, and down again
  const turn = picture([...line(0, 4, 0, 0), ...line(1, 0, 1, 4)])
  assert.ok(inOnePiece(turn) && !turn.has(15, 40) && !turn.has(16, 24))
})

test('where he went round and round it is one trodden patch, without a grid of holes', () => {
  const rows = [0, 1, 2].map(y => line(0, y, 3, y)), columns = [0, 1, 2, 3].map(x => line(x, 0, x, 2)), pic = picture(...rows, ...columns)
  for (let y = 8; y < 40; y++) for (let x = 8; x < 56; x++) assert.ok(pic.has(x, y), `a hole at ${x},${y}`)
  assert.ok(inOnePiece(picture(line(0, 0, 0, 2), line(2, 0, 2, 2), line(0, 1, 2, 1))))
  assert.ok(picture([[0, 0]]).size > 20, 'a single step leaves a mark too')
})

// ---- the layer --------------------------------------------------------------------
function canvas() {
  const calls = [], ctx = new Proxy({ calls, globalCompositeOperation: 'source-over' }, {
    get: (t, p) => p in t ? t[p] : p === 'drawImage' ? (img, ...a) => calls.push({ img, at: a, op: t.globalCompositeOperation }) : p === 'clearRect' ? () => { calls.length = 0; layerClears++ } : () => {},
    set(t, p, v) { t[p] = v; return true } })
  return { width: 0, height: 0, getContext: () => ctx, ctx }
}
let layerClears = 0
const S = 32
function plain() {
  const map = Array.from({ length: 64 }, () => Array.from({ length: 64 }, () => ({ tile: TILE.FLOOR, skin: 'ow_grass_0', explored: true, visible: true })))
  const land = { ox: 160, oy: -48, map, track: new Map() }
  const tread = (x, y, to = 10) => land.track.set(keyOf(x + land.ox, y + land.oy), { X: x + land.ox, Y: y + land.oy, fx: 1, fy: 0, to })
  return { land, tread }
}
const trees = { items: [], standing() { return this.items }, scenery: { pictures: { tree: { canvas: 'crown', w: 16, h: 40, fx: 8, fy: 39 } } } }
function draw(layer, land, tiles = trees, [camX, camY] = [8 * S, 8 * S]) {
  const out = []
  layerClears = 0
  layer.draw({ drawImage: (img, ...a) => out.push({ img, at: a }) }, land, tiles, S, camX, camY, 26 * S, 12 * S)
  return out
}

test('what of it is on the screen is laid down as pictures of sixteen cells a side, made once', () => {
  const { land, tread } = plain(), layer = makeTrackLayer(canvas)
  for (let x = 10; x <= 20; x++) tread(x, 12)
  tread(60, 60)
  const drawn = draw(layer, land)
  assert.deepEqual(drawn.map(d => d.at), [[0 - 8 * S, 0 - 8 * S, 512, 512], [512 - 8 * S, 0 - 8 * S, 512, 512]])
  assert.ok(layerClears === 2 && drawn.every(d => d.img.ctx.calls.length > 0))
  assert.equal((draw(layer, land), layerClears), 0, 'nothing is new: nothing is made again')
  // a step more: only the chunk he is in
  tread(21, 12)
  assert.equal((draw(layer, land), layerClears), 1)
  // and where he crosses what he trod before
  tread(12, 12, 15)
  assert.equal((draw(layer, land), layerClears), 1)
  // land he has not seen yet shows no track, and does once he has
  land.map[12][22].explored = false
  tread(22, 12)
  assert.equal((draw(layer, land), layerClears), 0)
  land.map[12][22].explored = true
  assert.equal((draw(layer, land), layerClears), 1)
})

test('it goes along when the land is laid anew, and is made again where a tree fell', () => {
  const { land, tread } = plain(), layer = makeTrackLayer(canvas)
  for (let x = 10; x <= 20; x++) tread(x, 12)
  const [first] = draw(layer, land)
  // (the same world cells, on a map that begins sixteen cells further west)
  land.map = land.map.map(row => [...row]); land.ox -= 16
  for (const row of land.map) row.unshift(...row.splice(-16))
  const [again] = draw(layer, land, trees, [24 * S, 8 * S])
  assert.deepEqual(again.at, first.at)
  markTileDirty(land.map, 30, 13)
  draw(layer, land, trees, [24 * S, 8 * S])
  assert.ok(layerClears > 0)
})

test('on ground that is a copy of another place it looks as it would there', () => {
  // which picture each cell of it has: the first cell that has the same one
  const looks = (east, copy) => {
    const { land } = plain(), layer = makeTrackLayer(canvas)
    land.ox += east
    for (let x = 17; x <= 30; x++) {
      const X = x + land.ox, Y = 12 + land.oy
      land.track.set(keyOf(X, Y), { X, Y, fx: 1, fy: 0, to: 10 })
      if (copy) land.map[12][x].place = { X: X + copy, Y }
    }
    const [{ img }] = draw(layer, land), calls = img.ctx.calls
    return calls.map(c => calls.findIndex(o => o.img === c.img)).join()
  }
  assert.notEqual(looks(0), looks(320), 'it looks the same everywhere: that would prove nothing')
  assert.equal(looks(0, 320), looks(320))
})

test('a crown that hangs over it hides it', () => {
  const { land, tread } = plain(), layer = makeTrackLayer(canvas)
  for (let x = 10; x <= 14; x++) tread(x, 12)
  // (a tree two cells south of the middle of it: its foot at the cell's foot, its top a cell above the track)
  // (and two that hang over none of it: the wood by the gap has a hundred of those)
  const tiles = { ...trees, items: [{ pic: 'tree', x: 12 * 16 + 8, y: 14 * 16 + 15 }, { pic: 'tree', x: 12 * 16 + 8, y: 15 * 16 + 15 }, { pic: 'tree', x: 8 * 16 + 8, y: 13 * 16 + 15 }] }
  const [{ img }] = draw(layer, land, tiles)
  const cut = img.ctx.calls.filter(c => c.op === 'destination-out')
  assert.ok(cut.length === 1 && cut[0].img === 'crown', `${cut.length} crowns cut out`)
  assert.deepEqual(cut[0].at, [12 * 16, 14 * 16 + 15 - 39, 16, 40])
  assert.ok(img.ctx.calls.findLastIndex(c => c.op !== 'destination-out') < img.ctx.calls.indexOf(cut[0]), 'after all of the strip is laid')
})
