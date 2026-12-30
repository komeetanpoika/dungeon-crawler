import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { caseFromPiece, serializeGrid, extraOf, CASES, casesAsStore, casesOfStore, applyMap, getActive, getMap } from '../tools/tile-editor/painter-maps.js'
import { makeCase, freeName, parseSize } from '../tools/scenery-lab/handover.mjs'
import { readPatch } from '../tools/scenery-lab/read-patch.mjs'
import { SEED, spotById } from '../tools/scenery-lab/spots.mjs'
import { PIECE } from '../renderer/wilds/layout.js'
import { breaksOff } from './helpers/breaks-off.js'

const { makeMapFiles, caseNameFrom, caseAsked } = createRequire(import.meta.url)('../tools/tile-editor/map-files.cjs')

// a piece of 5x4 cells, each named by where it is; a tree on every other cell
const cells = Array.from({ length: 4 }, (_, y) => Array.from({ length: 5 }, (_, x) => ({
  tile: 1, skin: `ground_${x}_${y}`, overlay: (x + y) % 2 ? `tree_${x}_${y}` : null, explored: false,
})))

test('a case cut from a piece keeps the ground and overlay names', () => {
  const rec = caseFromPiece(cells, 1, 1, 3, 2)
  assert.equal(rec.w, 3)
  assert.equal(rec.h, 2)
  assert.deepEqual(rec.base, [['ground_1_1', 'ground_2_1', 'ground_3_1'], ['ground_1_2', 'ground_2_2', 'ground_3_2']])
  assert.deepEqual(rec.overlay, [[null, 'tree_2_1', null], ['tree_1_2', null, 'tree_3_2']])
  assert.deepEqual(rec.props, [[null, null, null], [null, null, null]])
  // it is a painter map: the painter's own serialiser gives the same record back
  assert.deepEqual(serializeGrid(rec.base, rec.overlay, rec.props), rec)
})

test('a cut reaching past the piece is empty there', () => {
  const rec = caseFromPiece(cells, 3, 3, 3, 2)
  assert.deepEqual(rec.base, [['ground_3_3', 'ground_4_3', null], [null, null, null]])
  assert.deepEqual(rec.overlay, [[null, 'tree_4_3', null], [null, null, null]])
})

test('what a case carries beside its cells survives the painter saving it', () => {
  const rec = { ...caseFromPiece(cells, 0, 0, 2, 2), note: 'thicker here', look: 'oldwood', spot: 'deep', world: { offX: -53, offY: 108, seed: 7 } }
  const extra = extraOf(rec)
  assert.deepEqual(extra, { note: 'thicker here', look: 'oldwood', spot: 'deep', world: { offX: -53, offY: 108, seed: 7 } })
  const saved = { ...serializeGrid(rec.base, rec.overlay, rec.props, [{ pic: 'pine_a', x: 3, y: 4, flip: false }]), ...extra }
  assert.equal(saved.note, 'thicker here')
  assert.equal(saved.world.offX, -53)
  assert.equal(saved.scenery.length, 1)
  // a plain painted map carries nothing more, and is saved as it always was
  assert.deepEqual(extraOf(serializeGrid([['a']], [[null]])), {})
  assert.deepEqual(extraOf(null), {})
})

test('a case session keeps its cases in a store of their own shape, and gives them back', () => {
  const cases = { deep: caseFromPiece(cells, 0, 0, 2, 2), edge: caseFromPiece(cells, 1, 1, 2, 2) }
  const store = casesAsStore(cases, 'edge')
  assert.deepEqual(Object.keys(store), [CASES])
  assert.equal(getActive(store, CASES), 'edge')
  assert.equal(getMap(store, CASES, 'deep'), cases.deep)
  applyMap(store, CASES, 'edge', { ...cases.edge, scenery: [{ pic: 'pine_a', x: 1, y: 2, flip: false }] })
  const back = casesOfStore(store)
  assert.deepEqual(Object.keys(back), ['deep', 'edge'])
  assert.equal(back.edge.scenery.length, 1)
  // a name that is no case is not made up
  assert.equal(casesAsStore(cases, 'nowhere')[CASES].active, null)
  assert.deepEqual(casesOfStore({}), {})
})

// --- the files (main.cjs hands these to the editor) ---

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scenery-handover-'))
  const painterFile = path.join(dir, 'painter-maps.json'), casesFile = path.join(dir, 'scenery-cases.json')
  // the user's own map, in a layout no program would write, so any rewrite shows
  const bytes = Buffer.from('{ "catacombs":{"active":"main",\n\t"maps":{"main":{"w":1,"h":1,"base":[["tile_0048"]],"overlay":[[null]],"props":[[null]]}}}}\n\n')
  fs.writeFileSync(painterFile, bytes)
  return { dir, painterFile, casesFile, bytes, done: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

test('saving a case leaves painter-maps.json byte-identical', () => {
  const f = fixture()
  try {
    const files = makeMapFiles({ painterFile: f.painterFile, casesFile: f.casesFile, caseName: 'deep' })
    assert.deepEqual(files.loadCases(), {}, 'no cases file yet')
    const cases = { deep: { ...caseFromPiece(cells, 0, 0, 2, 2), scenery: [{ pic: 'pine_a', x: 3, y: 4, flip: true }] } }
    files.saveCases(cases)
    assert.ok(fs.readFileSync(f.painterFile).equals(f.bytes))
    assert.deepEqual(files.loadCases(), cases)
    assert.deepEqual(fs.readdirSync(f.dir).sort(), ['painter-maps.json', 'scenery-cases.json'])
  } finally { f.done() }
})

test('a case session neither reads nor writes painter-maps.json', () => {
  const f = fixture()
  try {
    const files = makeMapFiles({ painterFile: f.painterFile, casesFile: f.casesFile, caseName: 'deep' })
    assert.throws(() => files.savePainterMaps({ catacombs: { active: null, maps: {} } }), /case session/)
    assert.throws(() => files.loadPainterMaps(), /case session/)
    assert.ok(fs.readFileSync(f.painterFile).equals(f.bytes))
    // even with the file gone it is not made
    fs.unlinkSync(f.painterFile)
    assert.throws(() => files.savePainterMaps({}), /case session/)
    assert.ok(!fs.existsSync(f.painterFile))
  } finally { f.done() }
})

test('without --case the painter\'s maps are read and written as before', () => {
  const f = fixture()
  try {
    const files = makeMapFiles({ painterFile: f.painterFile, casesFile: f.casesFile, caseName: null })
    const maps = files.loadPainterMaps()
    assert.equal(maps.catacombs.maps.main.base[0][0], 'tile_0048')
    files.savePainterMaps(maps)
    assert.equal(fs.readFileSync(f.painterFile, 'utf8'), JSON.stringify(maps, null, 2))
    assert.ok(!fs.existsSync(f.casesFile), 'and the cases file is not touched')
    // a file that is not JSON reads as no maps, as before
    fs.writeFileSync(f.painterFile, 'not json')
    assert.deepEqual(files.loadPainterMaps(), {})
  } finally { f.done() }
})

test('a save that breaks off leaves what was saved before', () => {
  const f = fixture()
  try {
    const own = makeMapFiles({ painterFile: f.painterFile, casesFile: f.casesFile }), deep = makeMapFiles({ painterFile: f.painterFile, casesFile: f.casesFile, caseName: 'deep' })
    breaksOff(f.painterFile, () => assert.throws(() => own.savePainterMaps({ catacombs: { active: null, maps: {} } }), /ENOSPC/))
    assert.ok(fs.readFileSync(f.painterFile).equals(f.bytes), 'the painter\'s maps')
    const cases = { deep: caseFromPiece(cells, 0, 0, 2, 2) }
    deep.saveCases(cases)
    breaksOff(f.casesFile, () => assert.throws(() => deep.saveCases({ deep: caseFromPiece(cells, 0, 0, 1, 1) }), /ENOSPC/))
    assert.deepEqual(deep.loadCases(), cases, 'the cases')
    assert.deepEqual(fs.readdirSync(f.dir).sort(), ['painter-maps.json', 'scenery-cases.json'], 'and no half of either is left')
  } finally { f.done() }
})

// (a region's entrance, tools/pocket/strip.mjs: a case whose name begins strip-)
test('an entrance is painted in a file of its own: the handover cases and the painter\'s maps are neither read nor written', () => {
  const f = fixture(), stripsFile = path.join(f.dir, 'strip-cases.generated.json')
  try {
    const own = Buffer.from('{ "deep":\t{} }\n')   // (a layout no program would write)
    fs.writeFileSync(f.casesFile, own)
    const files = makeMapFiles({ painterFile: f.painterFile, casesFile: f.casesFile, stripsFile, caseName: 'strip-mountain' })
    assert.deepEqual(files.loadCases(), {}, 'not the handover cases')
    const cases = { 'strip-mountain': caseFromPiece(cells, 0, 0, 2, 2) }
    files.saveCases(cases)
    assert.deepEqual(files.loadCases(), cases)
    assert.throws(() => files.loadPainterMaps(), /case session/)
    assert.throws(() => files.savePainterMaps({}), /case session/)
    assert.ok(fs.readFileSync(f.casesFile).equals(own) && fs.readFileSync(f.painterFile).equals(f.bytes))
    // and any other case keeps out of it
    const deep = makeMapFiles({ painterFile: f.painterFile, casesFile: f.casesFile, stripsFile, caseName: 'deep' })
    assert.deepEqual(deep.loadCases(), { deep: {} })
    const was = fs.readFileSync(stripsFile)
    deep.saveCases({ deep: cases['strip-mountain'] })
    assert.ok(fs.readFileSync(stripsFile).equals(was))
  } finally { f.done() }
})

test('the case is named after --case, and only with --editor', () => {
  assert.equal(caseNameFrom(['electron', '.', '--editor', '--case', 'deep']), 'deep')
  assert.equal(caseNameFrom(['electron', '.', '--editor', '--case', 'deep-2']), 'deep-2')
  assert.equal(caseNameFrom(['electron', '.', '--editor']), null)
  assert.equal(caseNameFrom(['electron', '.', '--case', 'deep']), null)
  assert.equal(caseNameFrom(['electron', '.', '--editor', '--case']), null)
  assert.equal(caseNameFrom(['electron', '.', '--editor', '--case', '../x']), null)
  // a case asked for by a bad name is known as such: main.cjs stops instead of opening the painter's maps
  assert.equal(caseAsked(['electron', '.', '--editor', '--case', '../x']), true)
  assert.equal(caseAsked(['electron', '.', '--editor', '--case']), true)
  assert.equal(caseAsked(['electron', '.', '--editor']), false)
  assert.equal(caseAsked(['electron', '.', '--case', 'deep']), false)
})

// --- the command ---

test('a case is cut round its spot, inside the piece, and knows where it lies in the world', () => {
  const spot = spotById('deep')
  const rec = makeCase(spot, { w: 24, h: 16, note: 'thicker here', look: 'oldwood' })
  assert.equal(rec.w, 24)
  assert.equal(rec.h, 16)
  assert.equal(rec.base.length, 16)
  assert.equal(rec.base[0].length, 24)
  assert.ok(rec.base.every(row => row.every(n => typeof n === 'string')), 'ground everywhere')
  const trees = rec.overlay.flat().filter(n => typeof n === 'string' && n.startsWith('ow_tree_')).length
  assert.ok(trees > 24 * 16 * 0.3, `deep wood has trees (${trees})`)
  assert.equal(rec.note, 'thicker here')
  assert.equal(rec.look, 'oldwood')
  assert.equal(rec.spot, 'deep')
  // the spot is the middle of the cut: its world tile is the cut's corner plus half the size
  assert.deepEqual(rec.world, { offX: spot.wx * PIECE + spot.x - 12, offY: spot.wy * PIECE + spot.y - 8, seed: SEED })
  // nothing is placed by hand yet
  assert.equal(readPatch(rec).items, 0)
})

test('a cut wider than the room round the spot is moved to stay inside the piece', () => {
  const rec = makeCase({ id: 't', wx: 0, wy: 0, x: 3, y: 78 }, { w: 24, h: 16 })
  assert.deepEqual(rec.world, { offX: 0, offY: PIECE - 16, seed: SEED })
  assert.ok(rec.base.every(row => row.every(n => typeof n === 'string')))
  assert.ok(!('note' in rec) && !('look' in rec))
})

test('a case never takes the name of one that is there', () => {
  assert.equal(freeName({}, 'deep'), 'deep')
  assert.equal(freeName({ deep: {} }, 'deep'), 'deep-2')
  assert.equal(freeName({ deep: {}, 'deep-2': {} }, 'deep'), 'deep-3')
})

test('a size is WxH cells, within what the Build tab holds', () => {
  assert.deepEqual(parseSize('24x16'), { w: 24, h: 16 })
  assert.deepEqual(parseSize('60x40'), { w: 60, h: 40 })
  assert.equal(parseSize('61x16'), null)
  assert.equal(parseSize('1x16'), null)
  assert.equal(parseSize('wide'), null)
})

test('the repository\'s cases file reads as cases', () => {
  // (the user's to fill with handover.mjs: whatever it holds must be an object of records)
  const json = JSON.parse(fs.readFileSync(new URL('../renderer/data/scenery-cases.json', import.meta.url), 'utf8'))
  assert.ok(json && typeof json === 'object' && !Array.isArray(json))
})
