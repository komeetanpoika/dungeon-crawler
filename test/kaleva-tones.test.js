// Ground in other colours (renderer/data/kaleva-tones.js): a finished cell of
// the Kalevanlinna map may carry a `tone`, and its ground, its edges and its
// water are then drawn in that tone's colours. The names and the colours; the
// tiles made in them (renderer/render/tones.js); and the look, which goes by the
// game's own rules and puts the tone on the pictures they ask for
// (renderer/data/scenery-tones.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { named, splitTone, coloursOf, SHADES } from '../renderer/data/kaleva-tones.js'
import { LAYERS } from '../renderer/render/beds.js'
import { addTones } from '../renderer/render/tones.js'
import { KALEVA_PICTURES, TONED_PICTURES, kalevaLook } from '../renderer/data/scenery-kaleva.js'
import { LOOKS, DEFAULT_LOOK, PICTURES, pictureTiles } from '../renderer/data/scenery.js'
import { sceneryOf, nearOf, artOf } from '../renderer/scenery/place.js'
import { toneCells } from '../renderer/pocket/kaleva-land.js'
import { mulberry32 } from '../renderer/terrain/lib.js'
import { readPng } from '../tools/png-read.mjs'
import { pixelCanvas } from './helpers/pixel-canvas.js'

const TILES = fileURLToPath(new URL('../renderer/assets/tiles', import.meta.url))
const tile = name => { const { width, height, pixels } = readPng(`${TILES}/${name}.png`); return { width, height, data: pixels } }
// a tile's mean colour, in a tone or as it is
function mean(name, tone = null) {
  const { data } = tile(name), to = tone ? coloursOf(tone) : new Map(), sum = [0, 0, 0]
  let n = 0
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const c = to.get(data[i] << 16 | data[i + 1] << 8 | data[i + 2]) ?? [...data.subarray(i, i + 3)]
    c.forEach((v, k) => { sum[k] += v }); n++
  }
  return sum.map(v => v / n)
}
const apart = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]))
const light = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
const KINDS = ['ow_dirt_0', 'ow_dirt_1', 'ow_dirt_2', 'ow_dirt_3'], GREENS = ['ow_grass_0', 'ow_grass_1', 'ow_grass_2']

test('a name and its tone, there and back', () => {
  assert.equal(named('ow_dirt_2', 'p'), 'ow_dirt_2~p')
  assert.equal(named('ow_dirt_2', null), 'ow_dirt_2')
  for (const [skin, tone] of [['ow_dirt_2', 'p'], ['ow_pond_n', 'w2pm'], ['ow_grass_0', null]]) assert.deepEqual(splitTone(named(skin, tone)), { skin, tone })
})

test('peat is dark brown and moss no lawn: far from the trail, the grass and each other', () => {
  for (const d of KINDS) for (const g of GREENS) {
    const peat = mean(d, 'p'), moss = mean(g, 'm')
    for (const [what, a, b] of [['peat and a trail', peat, mean(d)], ['peat and a lawn', peat, mean(g)], ['peat and moss', peat, moss]]) assert.ok(apart(a, b) >= 60, `${what}: ${apart(a, b).toFixed(0)}`)
    // (moss is a duller, yellower green: it is told from a lawn by its hue, not its lightness)
    assert.ok(apart(moss, mean(g)) >= 30, `moss and a lawn: ${apart(moss, mean(g)).toFixed(0)}`)
    assert.ok(light(peat) < light(mean(d)) - 60)
  }
})

test('the strand\'s grounds as the tile editor shows them are in the colours the game paints them in', () => {
  // (a row of the sheet to each ground, 16 dots high)
  const sheet = readPng(fileURLToPath(new URL('../renderer/assets/kaleva/strand-grounds.png', import.meta.url))), long = sheet.width * 16
  const own = tone => { const from = LAYERS.indexOf(tone) * long, out = new Set(); for (let i = from; i < from + long; i++) out.add('#' + [0, 1, 2].map(k => sheet.pixels[4 * i + k].toString(16).padStart(2, '0')).join('')); return out }
  for (const [name, tone] of [['ow_sand_0', 'dry'], ['ow_sand_flat', 'wet'], ['ow_sand_flat', 'shoal'], ...GREENS.map(g => [g, 'heath'])]) {
    const { data } = tile(name), to = coloursOf(tone), seen = new Set()
    for (let i = 0; i < data.length; i += 4) { const c = data[i] << 16 | data[i + 1] << 8 | data[i + 2]; seen.add('#' + (to.get(c) ?? [...data.subarray(i, i + 3)]).map(v => v.toString(16).padStart(2, '0')).join('')) }
    assert.deepEqual([...seen].filter(c => !own(tone).has(c)), [], `${name}~${tone}`)
  }
})

test('eight shades, each darker than the last, evenly, and no step so big that it shows by itself', () => {
  // (four were tried: along a shore, where no edge is ragged, their steps stood there as squares)
  const steps = Array.from({ length: SHADES + 1 }, (_, n) => light(mean('ow_water_0', n ? `w${n}` : null)))
  const down = steps.slice(1).map((v, i) => steps[i] - v), even = (steps[0] - steps.at(-1)) / SHADES
  assert.ok(steps[0] - steps.at(-1) > 60 && even < 12, `${even}`)
  for (const d of down) assert.ok(Math.abs(d - even) < 2, down.map(v => v.toFixed(1)).join(' '))
})

test('every colour of the pack\'s ground and banks is turned, so no edge keeps a bright one', () => {
  const has = (name, c) => { const { data } = tile(name); for (let i = 0; i < data.length; i += 4) if (data[i + 3] && (data[i] << 16 | data[i + 1] << 8 | data[i + 2]) === c) return true; return false }
  for (const c of [0xeaa56c, 0xcf8254, 0xfec99c]) { assert.ok(coloursOf('p').has(c)); assert.ok(KINDS.some(n => has(n, c)), c.toString(16)) }
  for (const n of KINDS) { const { data } = tile(n), to = coloursOf('p'); let left = 0; for (let i = 0; i < data.length; i += 4) if (!to.has(data[i] << 16 | data[i + 1] << 8 | data[i + 2])) left++; assert.ok(left <= 256 * 0.2, `${n}: ${left} pixels as they were`) }
  for (const n of ['ow_water_0', 'ow_water_1']) { const { data } = tile(n), to = coloursOf('w1'); for (let i = 0; i < data.length; i += 4) assert.ok(to.has(data[i] << 16 | data[i + 1] << 8 | data[i + 2]), n) }
})

const loaded = names => Object.fromEntries(names.map(n => [n, tile(n)]))

test('the tiles are made once, on one sheet, and a second opening makes none', () => {
  const made = [], canvas = (w, h) => { const c = pixelCanvas(w, h); made.push(c); return c }
  const sprites = loaded(['ow_dirt_0', 'ow_grass_0']), names = ['ow_dirt_0~p', 'ow_grass_0~m', 'ow_water_0~w2']
  // (the plain water is not loaded yet)
  assert.equal(addTones(sprites, names, canvas), 2)
  const peat = sprites['ow_dirt_0~p'], moss = sprites['ow_grass_0~m']
  assert.ok(peat.sheet === moss.sheet && (peat.sx !== moss.sx || peat.sy !== moss.sy) && !sprites['ow_water_0~w2'])
  assert.equal(addTones(sprites, names, canvas), 0)
  assert.ok(sprites['ow_dirt_0~p'] === peat && sprites['ow_grass_0~m'] === moss)
  const before = made.length
  sprites.ow_water_0 = tile('ow_water_0')
  assert.equal(addTones(sprites, names, canvas), 1)
  assert.ok(made.length > before && sprites['ow_dirt_0~p'] === peat && sprites['ow_water_0~w2'].sheet)
  // and each square is its plain tile in the tone's colours, pixel for pixel
  for (const [name, plain] of [['ow_dirt_0~p', 'ow_dirt_0'], ['ow_grass_0~m', 'ow_grass_0'], ['ow_water_0~w2', 'ow_water_0']]) {
    const { sheet, sx, sy } = sprites[name], to = coloursOf(splitTone(name).tone), { data } = sprites[plain]
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 4, was = [...data.subarray(i, i + 3)], want = data[i + 3] ? [...(to.get(was[0] << 16 | was[1] << 8 | was[2]) ?? was), 255] : [0, 0, 0, 0]
      assert.deepEqual(sheet.pixel(sx + x, sy + y), want, `${name} ${x},${y}`)
    }
  }
})

test('a browser that will not let its pixels be read draws the plain colours, and nothing is missing', () => {
  // (Tor, resistFingerprinting: what is read back is not what was drawn)
  const canvas = (w, h) => { const c = pixelCanvas(w, h), g = c.getContext(), read = g.getImageData; g.getImageData = (...a) => { const d = read(...a); d.data.fill(255); return d }; return c }
  const sprites = loaded(['ow_dirt_0']), was = console.warn, said = []
  console.warn = (...a) => said.push(a.join(' '))
  try { assert.equal(addTones(sprites, ['ow_dirt_0~p'], canvas), 1) } finally { console.warn = was }
  assert.ok(sprites['ow_dirt_0~p'] === sprites.ow_dirt_0)
  assert.equal(said.length, 1)
})

// ---- the look ----------------------------------------------------------------
const BANKS = readdirSync(TILES).filter(n => /^ow_(pond_|shore_|mud_|bank_|water_k_)/.test(n)).map(n => n.slice(0, -4))
const STANDS = ['ow_tree_small_0', 'ow_bush_0', 'ow_deadtree_bog', 'ow_deco_reeds_0', 'ow_mushroom', 'ow_tree_pine_trunk']
const pick = (rnd, a) => a[Math.floor(rnd() * a.length)]
// A field of 7 x 7 cells drawn by chance, its tones set as the land's finish sets them
function field(rnd, { toned = true } = {}) {
  const kinds = [], shades = [], shade = Math.floor(rnd() * (SHADES + 1))
  // (three grounds or so to a field: a patchwork of all of them has hardly an edge that runs on)
  const few = Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => pick(rnd, ['grass', 'moss', 'peat', 'trail', 'road', 'water', 'water', 'bank']))
  const map = Array.from({ length: 7 }, (_, y) => {
    kinds.push(new Uint8Array(7)); shades.push(new Uint8Array(7))
    return Array.from({ length: 7 }, (_, x) => {
      const g = pick(rnd, few), c = { skin: null }
      if (g === 'grass' || g === 'moss') { c.skin = pick(rnd, GREENS); if (g === 'moss' && toned) kinds[y][x] = 2 }
      else if (g === 'peat' || g === 'trail') { c.skin = pick(rnd, KINDS); if (g === 'peat' && toned) kinds[y][x] = 1 }
      else if (g === 'road') c.skin = `ow_road_${pick(rnd, ['grass', 'marsh', 'mtn'])}_${Math.floor(rnd() * 4)}`
      else { c.skin = g === 'water' ? pick(rnd, ['ow_water_0', 'ow_water_1']) : pick(rnd, BANKS); if (toned) shades[y][x] = Math.max(0, Math.min(SHADES, shade + Math.floor(rnd() * 3) - 1)) }
      return c
    })
  })
  if (toned) toneCells(map, { kinds, shades })
  if (rnd() < 1 / 3) for (const c of map.flat()) if (rnd() < 0.2) c.overlay = pick(rnd, STANDS)
  return map
}
// every picture the look may ask for on the middle cell, whatever its dice say
function askedFor(look, map, X, Y, seed) {
  const at = artOf(map), out = (look.ground?.(nearOf(at, 3, 3), map[3][3].skin, X, Y, seed) ?? []).flatMap(s => s.pics)
  for (const it of sceneryOf(look, at, 3, 3, X, Y, seed)) out.push(it.pic)
  return out
}

test('whatever lies beside whatever, the look asks only for pictures there are', () => {
  const look = kalevaLook(LOOKS[DEFAULT_LOOK]), asked = new Set()
  const all = (l, map, X, Y) => { for (const p of askedFor(l, map, X, Y, 7)) { asked.add(p); assert.ok(KALEVA_PICTURES[p] || PICTURES[p], p) } }
  const run = (l, times, rnd) => { for (let i = 0; i < times; i++) all(l, field(rnd), i % 97, Math.floor(i / 97)) }
  run(look, 4000, mulberry32(11))
  // (and on a lake in every shade: far out, two tiles off a shore, and where one shade meets the next)
  const lake = (tone, shore = 0) => Array.from({ length: 7 }, () => Array.from({ length: 7 }, (_, x) => (x < shore ? { skin: 'ow_grass_0' } : { skin: 'ow_water_0', ...(tone(x) && { tone: `w${tone(x)}` }) })))
  for (let n = 1; n <= SHADES; n++) for (let i = 0; i < 60; i++) for (const l of [lake(() => n), lake(() => n, 2), lake(x => (x < 3 ? n - 1 : n))]) all(look, l, i, 9 * i)
  // (and on a bog that is all moss: a drift of colour lies on nothing smaller)
  for (let i = 0; i < 3600; i++) all(look, laid(rows('m', 'm')), i % 60, Math.floor(i / 60))
  // (and in the looks one may choose by the address)
  for (const l of Object.values(LOOKS)) run(kalevaLook(l), 200, mulberry32(12))
  // each of them is asked for somewhere: none is made for nothing
  const idle = Object.keys(TONED_PICTURES).filter(p => !asked.has(p) && !/^gr_(nw|ne|sw|se)_/.test(p))
  assert.deepEqual(idle, [])
})

test('the pictures in other colours are the game\'s own, their tiles in the tone', () => {
  assert.ok(Object.keys(TONED_PICTURES).length > 100)
  for (const [name, def] of Object.entries(TONED_PICTURES)) {
    const { skin, tone } = splitTone(name)
    assert.ok(tone && KALEVA_PICTURES[name] === def, name)
    assert.deepEqual(def, { ...PICTURES[skin], tiles: PICTURES[skin].tiles.map(row => row.map(t => named(t, tone))) }, name)
  }
  const tiles = pictureTiles(TONED_PICTURES)
  assert.ok(tiles.length < 700, `${tiles.length} tiles`)
})

test('on ground without a tone the look asks for what it asked for before', () => {
  const plain = LOOKS[DEFAULT_LOOK], look = kalevaLook(plain), rnd = mulberry32(5)
  for (let i = 0; i < 2000; i++) {
    const map = field(rnd, { toned: false }), at = artOf(map), X = i % 60, Y = Math.floor(i / 60)
    assert.deepEqual(look.ground(nearOf(at, 3, 3), map[3][3].skin, X, Y, 7), plain.ground(nearOf(at, 3, 3), map[3][3].skin, X, Y, 7))
    if (map[3][3].overlay !== 'ow_deadtree_bog') assert.deepEqual(sceneryOf(look, at, 3, 3, X, Y, 7), sceneryOf(plain, at, 3, 3, X, Y, 7))
  }
})

// a field of rows of letters: g grass, m moss, p peat, t trail
const WHAT = { g: ['ow_grass_0'], m: ['ow_grass_0', 'm'], p: ['ow_dirt_0', 'p'], t: ['ow_dirt_0'] }
const laid = rows => rows.map(r => [...r].map(l => ({ skin: WHAT[l][0], ...(WHAT[l][1] && { tone: WHAT[l][1] }) })))
const pics = (rows, x = 3, y = 3) => { const map = laid(rows), at = artOf(map); return kalevaLook(LOOKS[DEFAULT_LOOK]).ground(nearOf(at, x, y), map[y][x].skin, 40, 40, 7).map(s => s.pics[0]) }
const rows = (left, right, at = 3) => Array(7).fill(left.repeat(at) + right.repeat(7 - at))

test('a trail keeps its edge through peat and moss, in their colours', () => {
  // the middle cell the first of the trail, peat, moss or grass west of it
  const edge = left => pics(rows(left, 't')).filter(p => /^gr_(nw|sw)_/.test(p))
  assert.deepEqual(edge('g'), ['gr_nw_sb0', 'gr_sw_sb0'])
  assert.deepEqual(edge('p'), ['gr_nw_sb0~G', 'gr_sw_sb0~G'])
  assert.deepEqual(edge('m'), ['gr_nw_sb0~m', 'gr_sw_sb0~m'])
})

test('a trail laid in steps runs slanted through peat, as it does through a lawn', () => {
  // the trail comes down from the left in steps; each cell beside a step gives up a corner to it
  const steps = l => ['tt' + l.repeat(5), 'ttt' + l.repeat(4), 'tttt' + l.repeat(3), 'ttttt' + l.repeat(2), 'tttttt' + l, 'ttttttt', 'ttttttt']
  const corner = l => pics(steps(l), 4, 2).filter(p => /^gr_.._wedge/.test(p))
  assert.deepEqual(corner('g'), ['gr_sw_wedge0'])
  assert.deepEqual(corner('p'), ['gr_sw_wedge0~G'])
  assert.deepEqual(corner('m'), ['gr_sw_wedge0~m'])
})

test('peat has an edge of its own against a lawn, and moss hangs over peat', () => {
  assert.deepEqual(pics(rows('g', 'p')).filter(p => /^gr_(nw|sw)_/.test(p)), ['gr_nw_sb0~p', 'gr_sw_sb0~p'])
  // the last cell of moss carries the patch that covers the line; the peat beside it draws no second edge there
  assert.ok(pics(rows('m', 'p', 4)).includes('gr_lite_0~M'))
  assert.deepEqual(pics(rows('m', 'p')).filter(p => /^gr_(nw|sw)_/.test(p)), [])
  // where something stands there is no room for that patch: then it does
  const map = laid(rows('m', 'p'))
  for (const row of map) row[2].overlay = 'ow_house_door'
  const got = kalevaLook(LOOKS[DEFAULT_LOOK]).ground(nearOf(artOf(map), 3, 3), 'ow_dirt_0', 40, 40, 7).map(s => s.pics[0])
  assert.deepEqual(got.filter(p => /^gr_(nw|sw)_/.test(p)), ['gr_nw_sb0~pm', 'gr_sw_sb0~pm'])
})

test('beside a place kept as pictures the line is ragged too: what stands there is drawn over the ground', () => {
  const map = laid(rows('m', 'p', 4))
  for (const row of map) row[4].overlay = 'mn_landing_s_31_10'
  const at = (x, skin) => kalevaLook(LOOKS[DEFAULT_LOOK]).ground(nearOf(artOf(map), x, 3), skin, 40, 40, 7).map(s => s.pics[0])
  assert.ok(at(3, 'ow_grass_0').includes('gr_lite_0~M'))
  assert.deepEqual(at(4, 'ow_dirt_0').filter(p => /^gr_(nw|sw)_/.test(p)), [])
})

test('bare stone has a rim of what lies beside it: peat, moss, or the pack\'s own green by a lawn', () => {
  // two columns of ground, the stone's rim open to them on its west side, bare stone behind
  const rim = (left, right = left) => {
    const kind = { g: 0, p: 1, m: 2 }, kinds = Array.from({ length: 5 }, () => Uint8Array.from([kind[left], kind[left], 0, 0, kind[right]]))
    const map = Array.from({ length: 5 }, () => ['ground', 'ground', 'ow_mtn_edge_8_0_0', 'ow_mtn_ground_0', 'ground'].map((s, x) => ({ skin: s === 'ground' ? WHAT[x < 2 ? left : right][0] : s })))
    toneCells(map, { kinds })
    return map[2][2].tone ?? null
  }
  assert.deepEqual([rim('p'), rim('m'), rim('g'), rim('p', 'g')], ['G', 'm', null, 'G'])
  // the pack's lawn green is all the green such a rim has, and no tone leaves any of it
  const lawn = 0x84c669, rims = readdirSync(TILES).filter(n => n.startsWith('ow_mtn_edge_')).map(n => tile(n.slice(0, -4)).data)
  const greens = new Set(rims.flatMap(d => { const out = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i + 1] > d[i] + 20 && d[i + 1] > d[i + 2] + 20) out.push(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return [...new Set(out)] }))
  assert.deepEqual([...greens], [lawn])
  for (const tone of ['G', 'm']) assert.ok(coloursOf(tone).has(lawn), tone)
})

test('a tree felled, or a rock broken, leaves the ground round it in its colours', () => {
  const look = kalevaLook(LOOKS[DEFAULT_LOOK]), beside = [-1, 0, 1].flatMap(v => [-1, 0, 1].map(u => [3 + u, 3 + v])).filter(([x, y]) => x !== 3 || y !== 3)
  let patches = 0
  for (const [was, left] of [['ow_tree_spruce', 'ow_stump'], ['ow_tree_birch', 'ow_stump'], ['ow_rock_gray_0', null]]) for (const ground of [rows('m', 'm'), rows('m', 'p'), rows('p', 'p'), rows('g', 'm')]) {
    const map = laid(ground), near = artOf(map)
    // (many places on the map: a drift of coloured moss lies on some)
    const seen = (X, Y) => beside.map(([x, y]) => look.ground(nearOf(near, x, y), map[y][x].skin, X + x, Y + y, 7).flatMap(s => s.pics).filter(p => /~/.test(p)))
    for (let i = 0; i < 400; i++) {
      const X = 7 * (i % 20), Y = 7 * Math.floor(i / 20)
      map[3][3].overlay = was
      const before = seen(X, Y)
      map[3][3].overlay = left
      assert.deepEqual(seen(X, Y), before, `${was} on ${ground[0]} at ${X},${Y}`)
      patches += before.flat().filter(p => /^gr_lite_/.test(p)).length
    }
  }
  assert.ok(patches > 1000, `${patches} patches`)
})

test('no meadow on a bog: neither flowers nor lawn on moss or peat', () => {
  for (const l of ['m', 'p']) for (let i = 0; i < 400; i++) {
    const map = laid(rows(l, l)), specs = kalevaLook(LOOKS[DEFAULT_LOOK]).ground(nearOf(artOf(map), 3, 3), map[3][3].skin, i, i * 3, 7)
    for (const s of specs) for (const p of s.pics) assert.ok(p.includes('~') || !p.startsWith('gr_'), p)
  }
})

test('a drift of coloured moss is never a lone round spot, whatever stands in it', () => {
  const rnd = mulberry32(3), N = 60, look = kalevaLook(LOOKS[DEFAULT_LOOK]), map = laid(Array(N).fill('m'.repeat(N)))
  for (const c of map.flat()) if (rnd() < 0.05) c.overlay = 'ow_house_door'
  const at = artOf(map), hue = map.map((row, y) => row.map((c, x) => look.ground(nearOf(at, x, y), c.skin, 300 + x, 500 + y, 7).map(s => /^gr_lite_0~([rod])$/.exec(s.pics[0])?.[1]).find(Boolean)))
  let n = 0
  hue.forEach((row, y) => row.forEach((h, x) => {
    if (!h || !x || !y || x === N - 1 || y === N - 1) return
    n++
    assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => hue[y + dy][x + dx] === h).length >= 2, `${h} at ${x},${y}`)
  }))
  assert.ok(n > 100, `${n} tiles of coloured moss`)
})

test('open water is drawn in its shade, and where it darkens the darker one has the ragged edge', () => {
  const map = Array.from({ length: 7 }, () => Array.from({ length: 7 }, (_, x) => ({ skin: 'ow_water_0', tone: x < 3 ? 'w1' : 'w2' })))
  const at = (x, y = 3) => kalevaLook(LOOKS[DEFAULT_LOOK]).ground(nearOf(artOf(map), x, y), 'ow_water_0', x, y, 7).map(s => s.pics[0])
  assert.ok(at(3).includes('gr_lite_0~W2') && !at(2).some(p => p.startsWith('gr_lite')))
  for (const x of [2, 3]) for (const p of at(x)) assert.ok(/~[wW][12]$/.test(p) || !/^wt_(mid|deep|glint|stone)/.test(p), p)
})

// ---- which tone a finished cell has --------------------------------------------
test('peat, moss and the shade of water, cell by cell; a bank by what lies round it', () => {
  const S = { d: 'ow_dirt_1', g: 'ow_grass_0', w: 'ow_water_0', b: 'ow_pond_n', s: 'ow_bank_grass_ne_1', c: 'ow_road_grass_0' }
  const lay = (text, kinds, shades) => { const map = text.map(r => [...r].map(l => ({ skin: S[l] }))); const num = a => a?.map(r => Uint8Array.from([...r], Number)); toneCells(map, { ...(kinds && { kinds: num(kinds) }), ...(shades && { shades: num(shades) }) }); return map.map(r => r.map(c => c.tone ?? '-').join(' ')) }
  assert.deepEqual(lay(['dgc', 'dgc']), ['- - -', '- - -'], 'no kinds, no shades: no tone')
  assert.deepEqual(lay(['dgcd', 'dgcd'], ['1210', '0010']), ['p m - -', '- - - -'], 'earth is peat and grass is moss only where the land says so, and nothing else is either')
  assert.deepEqual(lay(['ggg', 'bbb', 'www'], ['222', '000', '000'], ['000', '333', '333']), ['m m m', 'w3m w3m w3m', 'w3 w3 w3'])
  assert.deepEqual(lay(['ddd', 'bbb', 'www'], ['111', '000', '000'], ['000', '222', '222']), ['p p p', 'w2p w2p w2p', 'w2 w2 w2'])
  assert.deepEqual(lay(['ggg', 'bbb', 'www'], ['200', '000', '000'], null), ['m - -', '- - -', '- - -'], 'one of moss to two of grass')
  assert.deepEqual(lay(['sbw'], null, ['012']), ['w1 w1 w2'], 'a slanted bank takes its water\'s shade')
  assert.deepEqual(lay(['gcbw', 'gcbw'], ['2000', '2000'], ['0044', '0044']), ['m - w4m w4', 'm - w4m w4'], 'paving between: the ground behind it')
})
