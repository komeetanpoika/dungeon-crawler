// The Kalevanlinna map's regions laid ahead of time and stored
// (renderer/pocket/land-file.js, land-store.js; renderer/data/pocket/): a land
// written down and read back is the same land, the map built from it is the map
// the rules lay, and what is stored is what they lay today; so are the lists of
// what each ebb changes in the strand, and the sheet of its squares. The game gets
// it once, says in words when it cannot, builds nothing for someone who has left,
// and does not carry the code that lays it.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { REGIONS, fieldAt } from '../renderer/pocket/kaleva.js'
import { STAMPS } from '../renderer/pocket/kaleva-kit.js'
import { layKaleva, layRegion } from '../renderer/pocket/kaleva-lay.js'
import { setKind, kindAt } from '../renderer/pocket/kaleva-land.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { MARGIN } from '../renderer/pocket/mouth.js'
import { packLand, readLand, sameLand, wholeLand } from '../renderer/pocket/land-file.js'
import { makeLandStore } from '../renderer/pocket/land-store.js'
import { makeKaleva, openKaleva } from '../renderer/pocket/kaleva-session.js'
import { turnTiles } from '../renderer/pocket/kaleva-tide.js'
import { harvest, resolveTree } from '../renderer/systems/lumber.js'
import { TILE } from '../renderer/systems/entities.js'
import { given, landFile, storedLand, differs, sheetFile } from '../tools/pocket/lay-land.mjs'
import { readPng } from '../tools/png-read.mjs'
import { bundleWeb } from '../tools/web-bundle.mjs'

// the map the rules lay, and each region of it written down
const files = given()
let laid, packed
before(() => {
  laid = layKaleva(files)
  packed = Object.fromEntries(REGIONS.map(name => [name, packLand({ name, land: laid.lands[name], deep: laid.deeps[name] })]))
})
const own = (T, x, y) => { const o = T.toOutside(x, y); return !T.zone(o.X, o.Y) }

for (const name of REGIONS) test(`the ${name} packed and read back is the same region`, () => {
  const was = laid.deeps[name], got = readLand(packed[name]), T = got.field.T, is = got.inside(laid.outside)
  assert.equal(got.name, name)
  const { map, laid: chain, tides, ...rest } = is, { map: map0, laid: chain0, tides: tides0, ...rest0 } = was
  assert.deepEqual(rest, rest0)
  assert.deepEqual(chain, chain0)
  // (a landmark kept as a picture has no stamp: the marsh's four, the strand's four)
  for (const m of chain.marks) assert.ok('stamp' in m === m.id in STAMPS && m.stamp === STAMPS[m.id], `${m.id}: the kit's own stamp, or none`)
  assert.equal(chain.marks.filter(m => m.stamp).length, name === 'mountain' ? 3 : 0)
  assert.equal(map.length, map0.length)
  const cells = new Set()
  let zone = 0
  for (let y = 0; y < map0.length; y++) for (let x = 0; x < map0[0].length; x++) {
    const c = map[y][x], c0 = map0[y][x]
    if (own(T, x, y)) { cells.add(c); if (c === c0 || JSON.stringify(c) !== JSON.stringify(c0)) assert.fail(`${x},${y}: ${JSON.stringify(c)} for ${JSON.stringify(c0)}`) }
    else { const o = T.toOutside(x, y); zone++; assert.ok(c === laid.outside.map[o.Y][o.X], `${x},${y}: the outside's own cell`) }
  }
  assert.ok(cells.size === map0.length * map0[0].length - zone, 'every cell a new one, none twice')
  assert.equal(sameLand(packed[name], packLand({ name, land: got.field, deep: is })), null)
})

for (const name of REGIONS) test(`the ${name}'s field is kept as it was laid, before its edges were drawn`, () => {
  const { T, b } = layRegion(name, files.strips[name], files.monuments, files), { b: f } = readLand(packed[name]).field
  const at = (m, x, y) => [m.palette[m.ground[y][x]], kindAt(m, x, y), m.prop[y][x] < 0 ? null : m.palette[m.prop[y][x]], m.walkG[y][x]].join(' ')
  let n = 0
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) {
    const o = T.toOutside(x, y)
    if (!fieldAt(name, o.X, o.Y)) continue
    if (at(f, x, y) !== at(b, x, y)) assert.fail(`${x},${y}: ${at(f, x, y)} for ${at(b, x, y)}`)
    n++
  }
  assert.ok(n > 8000, `${n} cells`)
})

// Peat and moss in the mouth's field (data/kaleva-tones.js), by hand: the marsh's
// own, some of each in bands across it.
test('a field with peat and moss is kept with both, and both maps draw it in one tone', () => {
  const name = 'marsh', land = layRegion(name, files.strips[name], files.monuments), { T, b } = land, put = []
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) {
    const o = T.toOutside(x, y), g = b.palette[b.ground[y][x]]
    if (!fieldAt(name, o.X, o.Y) || !/^ow_(dirt|grass)/.test(g) || (x + y) % 9 < 3) continue
    const k = (x + y) % 18 < 9 ? 1 : 2
    b.g(x, y, k === 1 ? 'ow_dirt_0' : 'ow_grass_0')
    setKind(b, x, y, k); put.push([x, y, k])
  }
  for (const k of [1, 2]) assert.ok(put.filter(p => p[2] === k).length > 1000)
  const o = layKalevaOutside({ [name]: land })
  joinLand(land, o)
  const raw = { ...land, b: { ...b, palette: b.palette.slice(), ground: b.ground.map(r => r.slice()), prop: b.prop.map(r => r.slice()), kinds: b.kinds.map(r => r.slice()) } }
  const outside = finishKalevaOutside(o), deep = finishKalevaDeep(land, outside)
  const { field } = readLand(packLand({ name, land: raw, deep }))
  for (const [x, y, k] of put) assert.ok(kindAt(field.b, x, y) === k && field.b.palette[field.b.ground[y][x]] === raw.b.palette[raw.b.ground[y][x]], `${x}, ${y}`)
  assert.ok(!field.b.palette.some(n => n.includes('~')), 'the ground goes by its own name again')
  // the outside laid round the field read back is the outside laid round the field itself, tones and all
  const again = finishKalevaOutside(layKalevaOutside({ [name]: field })).map
  let toned = 0
  for (let y = 0; y < again.length; y++) for (let x = 0; x < again[0].length; x++) if (JSON.stringify(again[y][x]) !== JSON.stringify(outside.map[y][x])) assert.fail(`${x}, ${y}: ${JSON.stringify(again[y][x])} for ${JSON.stringify(outside.map[y][x])}`)
  // and wherever a screen can show the one map or the other they have the same tone
  const z = T.zoneBox
  for (let Y = z.Y0 - MARGIN; Y <= z.Y1 + MARGIN; Y++) for (let X = z.X0 - MARGIN; X <= z.X1 + MARGIN; X++) {
    const p = T.toDeep(X, Y), a = outside.map[Y]?.[X], c = deep.map[p.y]?.[p.x]
    if (!a || !c) continue
    if (a.tone) toned++
    assert.ok(a.tone === c.tone, `${X}, ${Y}: ${a.tone} outside, ${c.tone} in the marsh`)
  }
  assert.ok(toned > 1000, `${toned}`)
})

test('the map built from the stored regions is the map the rules lay', () => {
  const p = makeKaleva(packed)
  assert.deepEqual(Object.keys(p.regions), REGIONS)
  for (const [name, map, map0] of [['outside', p.outside.map, laid.outside.map], ...REGIONS.map(n => [n, p.regions[n].map, laid.deeps[n].map])])
    for (let y = 0; y < map0.length; y++) for (let x = 0; x < map0[0].length; x++)
      if (JSON.stringify(map[y][x]) !== JSON.stringify(map0[y][x])) assert.fail(`${name} ${x},${y}: ${JSON.stringify(map[y][x])} for ${JSON.stringify(map0[y][x])}`)
})

test('two lands are told apart by the first cell that differs, or by what else does', () => {
  const name = 'mountain', { field, inside } = readLand(packed[name]), T = field.T, deep = inside(laid.outside)
  const pack = (land, d) => packLand({ name, land, deep: d })
  const at = { x: 200, y: 300 }, map = deep.map.map(row => row.slice())
  assert.ok(own(T, at.x, at.y))
  map[at.y][at.x] = { ...map[at.y][at.x], overlay: 'ow_boat', tile: TILE.WALL }
  const cell = sameLand(packed[name], pack(field, { ...deep, map }))
  assert.deepEqual([cell.x, cell.y, cell.is.overlay], [at.x, at.y, 'ow_boat'])
  assert.ok(cell.was.overlay !== 'ow_boat')
  // the cells numbered in another order are the same cells
  const turned = { ...deep, map: deep.map.map((row, y) => row.map((c, x) => own(T, x, y) ? Object.fromEntries(Object.entries(c).reverse()) : c)) }
  assert.equal(sameLand(packed[name], pack(field, turned)), null)
  // a field's raw cell, and a find moved
  const c = T.cell(T.mouth.a0 + 20, 20), prop = field.b.prop.slice()
  prop[c.y] = prop[c.y].slice(); prop[c.y][c.x] = 0
  const raw = sameLand(packed[name], pack({ ...field, b: { ...field.b, prop } }, deep))
  assert.deepEqual([raw.x, raw.y], [c.x, c.y])
  const [first, ...finds] = deep.finds
  assert.ok(sameLand(packed[name], pack(field, { ...deep, finds: [{ ...first, x: first.x + 1 }, ...finds] })))
})

for (const name of REGIONS) test(`the stored ${name} is what the rules lay today`, () => {
  assert.equal(differs(name, storedLand()[name], packed[name]), null)
})

// ---- what each ebb changes ----
const W = 480, xy = tile => `${tile % W},${Math.floor(tile / W)}`

test('every tile an ebb changes is kept with the strand, and what it is after', () => {
  const was = laid.deeps.strand.tides, { tides } = readLand(packed.strand).inside(laid.outside)
  assert.deepEqual([was.length, tides.length], [5, 5])
  for (const [k, list] of was.entries()) {
    const { at, cell } = tides[k]
    assert.ok(list.length > 2000 && at.length === list.length, `ebb ${k + 1}: ${at.length} of ${list.length}`)
    list.forEach(([tile, c], i) => { if (at[i] !== tile || JSON.stringify(cell(i)) !== JSON.stringify(c) || (i && tile <= list[i - 1][0])) assert.fail(`ebb ${k + 1}, entry ${i}: ${xy(at[i])} ${JSON.stringify(cell(i))} for ${xy(tile)} ${JSON.stringify(c)}`) })
  }
})

test('an ebb turns water into land and never the reverse, or changes only what is seen; and nothing at the mouth', () => {
  const { tides } = laid.deeps.strand, { T } = laid.lands.strand, map = laid.deeps.strand.map.map(row => row.slice()), dried = []
  for (const [k, list] of tides.entries()) {
    let n = 0, more = 0
    for (const [tile, c] of list) {
      const x = tile % W, y = Math.floor(tile / W), before = map[y][x], o = T.toOutside(x, y)
      if (!own(T, x, y) || T.inField(x, y) || T.adOf(x, y).d < T.mouth.length + 8) assert.fail(`ebb ${k + 1} changes ${x},${y} (outside ${o.X},${o.Y})`)
      if (c.tile !== before.tile) {
        if (c.tile !== TILE.FLOOR) assert.fail(`ebb ${k + 1} shuts ${x},${y}: ${JSON.stringify(before)} to ${JSON.stringify(c)}`)
        if (before.bed === 'sea') n++
        else more++
      }
      if (c.bed === 'sea' && before.bed !== 'sea') assert.fail(`ebb ${k + 1} floods ${x},${y}`)
      if (JSON.stringify(c) === JSON.stringify(before)) assert.fail(`ebb ${k + 1} ${x},${y}: nothing changed`)
      map[y][x] = c
    }
    // (a patch the water had cut off, too small to be let onto by itself, or a tile below a ledge that is gone)
    assert.ok(more < 8, `ebb ${k + 1} opens ${more} tiles that were dry before`)
    dried.push(n)
  }
  assert.ok(dried.every(n => n > 1500), `tiles walked on after each ebb that were sea: ${dried}`)
})

test('a land with no ebbs is written as it was before there were any', () => {
  const now = storedLand()
  for (const name of ['mountain', 'marsh']) {
    const bytes = packed[name], from = 4 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, from)))
    assert.ok(!('tides' in head) && !('tides' in readLand(bytes).inside(laid.outside)))
    assert.equal(bytes.length, from + 2 * (head.w * head.h + head.field.w * head.field.h))
    assert.ok(Buffer.compare(bytes, now[name]) === 0, `${name}: the stored file has it in other words (sameLand says whether it is the same land)`)
  }
})

test('a strand whose ebbs are cut short, gone or told otherwise is another land', () => {
  const bytes = packed.strand, { field, inside } = readLand(bytes), deep = inside(laid.outside), pack = d => packLand({ name: 'strand', land: field, deep: d })
  for (const n of [1, 2, 4, 4000]) assert.throws(() => wholeLand(bytes.subarray(0, bytes.length - n), 'strand'), /not whole/)
  assert.equal(sameLand(bytes, pack(deep)), null)
  const { tides, ...dry } = deep, gone = sameLand(bytes, pack(dry))
  assert.deepEqual([gone.what, gone.is], ['tides', undefined])
  const lists = tides.map(t => [...t]), [tile, c] = lists[2][100]
  lists[2][100] = [tile, { ...c, overlay: 'ow_boat' }]
  const told = sameLand(bytes, pack({ ...deep, tides: lists }))
  assert.deepEqual([told.what, told.x, told.y, told.is.overlay], ['ebb 3', tile % W, Math.floor(tile / W), 'ow_boat'])
  assert.deepEqual(told.was, c)
  // (and one tile that is not in the list any more)
  lists[2].splice(100, 1)
  const left = sameLand(bytes, pack({ ...deep, tides: lists }))
  assert.deepEqual([left.what, left.x, left.y], ['ebb 3', tile % W, Math.floor(tile / W)])
})

test('the stored squares of the strand are those its rules paint', () => {
  const now = readPng(sheetFile('strand-squares.png')), { width, height, pixels } = laid.sheets['strand-squares.png']
  assert.deepEqual([now.width, now.height], [width, height])
  let off = 0
  for (let i = 0; i < pixels.length; i++) if (now.pixels[i] !== pixels[i]) off++
  assert.equal(off, 0)
})

test('a stored land that is out of date is said so, with the cell and the command', () => {
  const { field, inside } = readLand(packed.marsh), deep = inside(laid.outside), map = deep.map.map(row => row.slice())
  map[240][250] = { ...map[240][250], skin: 'ow_road_sand_0' }
  const said = differs('marsh', packLand({ name: 'marsh', land: field, deep: { ...deep, map } }), packed.marsh)
  for (const what of ['renderer/data/pocket/marsh.land', '250,240', 'ow_road_sand_0', 'npm run lay-land']) assert.ok(said.includes(what), said)
})

// ---- the game gets it ----
const SORRY = 'The map could not be loaded. Check the connection and try again.'
const between = async () => {}
const onDisk = name => fs.promises.readFile(landFile(name))
// a store on the files (or on what `answer` gives in a file's place), and what was asked of it
function store(answer = () => null, how) {
  const asked = []
  return { asked, store: makeLandStore(async name => { asked.push(name); return await answer(name, asked.length) ?? onDisk(name) }, how) }
}
// the map opened, its pictures (kaleva-art.js) at hand
const opened = opts => openKaleva({ pictures: async () => ({}), colour: () => {}, alive: () => true, between, ...opts })

test('a land that cannot be fetched: said in words, and the next try works', async () => {
  const said = [], { asked, store: s } = store((name, n) => { if (n === 2) throw new Error('offline') })
  const open = () => opened({ store: s, say: line => said.push(line) })
  assert.ok(await open() === null)
  assert.deepEqual(said, [SORRY])
  const p = await open()
  assert.deepEqual(Object.keys(p.regions), REGIONS)
  assert.equal(said.length, 1)
  assert.deepEqual(asked, [...REGIONS, REGIONS[1]], 'what had come whole is not asked for again')
})

test('a land cut short is a land that could not be loaded', async () => {
  for (const cut of [bytes => bytes.subarray(0, bytes.length >> 1), bytes => bytes.subarray(0, bytes.length - 4), () => new Uint8Array(0)]) {
    const said = [], { store: s } = store(async (name, n) => n === 3 ? cut(await onDisk(name)) : null)
    assert.ok(await opened({ store: s, say: line => said.push(line) }) === null)
    assert.deepEqual(said, [SORRY])
    assert.deepEqual(Object.keys(await s.get()), REGIONS, 'and the next try has it')
  }
})

// (a second of theirs is 20 ms here)
test('a connection that goes quiet is a land that could not be loaded, and the next try asks again', async () => {
  const said = [], { asked, store: s } = store((name, n) => n === 2 ? new Promise(() => {}) : null, { second: 20 })
  const open = () => opened({ store: s, say: line => said.push(line) })
  assert.ok(await open() === null)
  assert.deepEqual(said, [SORRY])
  const p = await open()
  assert.deepEqual(Object.keys(p.regions), REGIONS)
  assert.deepEqual(asked, [...REGIONS, REGIONS[1]])
})

// (on the web the game's pictures can hold the page up for half a minute)
test('a land that came in while the page was held up is not late', async () => {
  const { asked, store: s } = store(undefined, { second: 20 }), lands = s.get(), t = Date.now()
  while (Date.now() - t < 1500);
  assert.deepEqual(Object.keys(await lands), REGIONS)
  assert.deepEqual(asked, REGIONS)
})

// (a page opened before a deploy, the file from after it; a file under another's name)
test('a land of another form, or another region\'s, is a land that could not be loaded', async () => {
  const later = Buffer.from(packed.marsh)
  later.write('{"format":9,', 4)
  assert.ok(Buffer.from(packed.marsh).toString('latin1', 4, 16) === '{"format":1,', 'the form stands first')
  for (const wrong of [later, packed.strand, Buffer.from('<!doctype html><p>Sign in to this network</p>')]) {
    const said = [], { store: s } = store((name, n) => n === 2 ? gzipSync(wrong) : null)
    assert.ok(await opened({ store: s, say: line => said.push(line) }) === null)
    assert.deepEqual(said, [SORRY])
    assert.deepEqual(Object.keys(await s.get()), REGIONS, 'and the next try has it')
  }
})

test('opened with the sea at a level it is the land on which so many ebbs have run, and no more', async () => {
  const { map, tide } = (await opened({ store: store().store, say: assert.fail, sea: 3 })).regions.strand, q = makeKaleva(packed).regions.strand
  for (const n of [1, 2, 3]) turnTiles(q.tide, n)
  assert.equal(tide.level, 3)
  let cells = 0
  for (const { at } of tide.tides) for (const i of at) {
    const x = i % tide.w, y = Math.floor(i / tide.w)
    cells++
    if (JSON.stringify(map[y][x]) !== JSON.stringify(q.map[y][x])) assert.fail(`${x},${y}: ${JSON.stringify(map[y][x])} for ${JSON.stringify(q.map[y][x])}`)
  }
  assert.ok(cells > 1000, `${cells}`)
})

test('Restart: whole again, nothing fetched twice', async () => {
  const { asked, store: s } = store(), open = () => opened({ store: s, say: assert.fail })
  const first = (await open()).regions.mountain, { topology: T, map } = first
  let at = null
  for (let y = 0; y < map.length && !at; y++) for (let x = 0; x < map[0].length && !at; x++) if (own(T, x, y) && resolveTree(map, x, y)) at = { x, y }
  assert.ok(at, 'a tree in the deep')
  for (let i = 0; i < 9 && !harvest(map, at.x, at.y, { chop: 1 }).felled; i++);
  assert.equal(map[at.y][at.x].tile, TILE.FLOOR, 'felled')
  const again = (await open()).regions.mountain
  assert.ok(again.map !== map && again.map[at.y][at.x].tile === TILE.WALL && resolveTree(again.map, at.x, at.y), 'it stands again')
  assert.deepEqual(asked, REGIONS)
})

test('left while the land is coming: nothing is built, and nothing is said', async () => {
  for (const fails of [false, true]) {
    let here = true, steps = 0
    const { store: s } = store(async () => { here = false; if (fails) throw new Error('offline') })
    assert.ok(await opened({ store: s, alive: () => here, between: async () => { steps++ }, say: assert.fail }) === null)
    assert.equal(steps, 0)
  }
})

test('without its pictures it is not opened: said in words, and the next try works', async () => {
  const said = [], { asked, store: s } = store()
  let tries = 0
  const pictures = async () => { if (++tries === 1) throw new Error(SORRY); return {} }
  const open = () => opened({ store: s, pictures, say: line => said.push(line) })
  assert.ok(await open() === null)
  assert.deepEqual(said, [SORRY])
  assert.deepEqual(Object.keys((await open()).regions), REGIONS)
  assert.deepEqual([said.length, tries, asked], [1, 2, REGIONS])
})

test('its pictures come in while it is built, and its ground gets its colours when both are there', async () => {
  for (const late of [false, true]) {
    const { store: s } = store(), done = []
    let come = () => {}
    const pictures = async () => { done.push('asked for'); if (late) await new Promise(r => { come = r }); done.push('there') }
    const colour = pocket => { done.push('coloured'); assert.deepEqual(Object.keys(pocket.regions), REGIONS); given = pocket }
    let given = null
    const p = opened({ store: s, pictures, colour, between: async () => { done.push('a step') } })
    if (late) { while (done.filter(d => d === 'a step').length < REGIONS.length + 2) await new Promise(r => setTimeout(r, 5)); await new Promise(r => setTimeout(r, 50)); come() }
    assert.ok(await p === given)
    const steps = Array(REGIONS.length + 2).fill('a step')
    assert.deepEqual(done, late ? ['asked for', ...steps, 'there', 'coloured'] : ['asked for', 'there', ...steps, 'coloured'])
  }
})

test('neither its land nor its pictures to be had: said once', async () => {
  const said = [], { store: s } = store(() => { throw new Error('offline') })
  assert.ok(await opened({ store: s, pictures: async () => { throw new Error(SORRY) }, say: line => said.push(line) }) === null)
  await new Promise(r => setTimeout(r, 20))   // (a refusal nobody waits for would end the run here)
  assert.deepEqual(said, [SORRY])
})

test('left while its pictures are coming: it is not opened, and nothing is said', async () => {
  for (const fails of [false, true]) {
    let here = true
    const pictures = async () => { here = false; if (fails) throw new Error(SORRY); return {} }
    assert.ok(await opened({ store: store().store, pictures, alive: () => here, say: assert.fail }) === null)
  }
})

test('the game does not carry the code that lays the land', async () => {
  const renderer = new URL('../renderer/', import.meta.url), { inputs } = await bundleWeb(fileURLToPath(renderer))
  for (const f of ['pocket/kaleva-session.js', 'pocket/land-file.js']) assert.ok(inputs.includes(f), `${f} is in the game`)
  for (const f of ['pocket/kaleva-lay.js', 'pocket/planned-deep.js', 'pocket/deep-parts.js', 'pocket/kaleva-growth.js',
    'pocket/plan.js', 'pocket/plan-land.js', 'pocket/few.js', 'pocket/plan-ground.js', 'pocket/plan-mountain.js', 'pocket/plan-marsh.js', 'pocket/maze.js', 'pocket/marsh-dress.js', 'pocket/monuments.js', 'pocket/kaleva-mountain.js', 'pocket/kaleva-marsh.js', 'pocket/kaleva-strand.js',
    'pocket/plan-strand.js', 'pocket/strand-land.js', 'pocket/strand-heights.js', 'pocket/strand-sides.js', 'pocket/strand-rocks.js', 'pocket/strand-dress.js', 'pocket/strand-wood.js', 'pocket/strip.js',
    'wilds/planned-piece.js']) {
    assert.ok(fs.existsSync(new URL(f, renderer)), `${f} is there`)
    assert.ok(!inputs.includes(f), `${f} is not in the game`)
  }
})
