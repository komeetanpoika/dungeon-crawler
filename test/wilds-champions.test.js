// Champions in the Wilds (features.js, desert-cast.js): lairs, some camps and
// a rare wanderer hold the mark; the home country, villages and tribes never do.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generatePiece } from '../renderer/wilds/piece.js'
import { mainKind, CAMPS } from '../renderer/wilds/features.js'
import { tierAt, PIECE } from '../renderer/wilds/layout.js'
import { DESERT_CAMPS } from '../renderer/wilds/desert-cast.js'
import { tribeAt } from '../renderer/wilds/tribes-cast.js'
import { shiftDeep } from '../renderer/wilds/shift.js'
import { GEN } from '../renderer/wilds/world.js'
import { eligible, crown } from '../renderer/systems/champion.js'
import { CHAMPION } from '../renderer/data/champion.js'

const SEEDS = [3, 7, 11, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89]
const record = f => f.npc ? { kind: 'npc', species: f.npc } : f

// Pieces whose main thing is a camp, a lair, a tower or a village, from
// toughness 2 on, built once and shared by every test.
let cache = null
function sample() {
  if (cache) return cache
  cache = { camps: [], lairs: [], villages: [], towers: [], others: [], all: [] }
  for (const seed of SEEDS) for (let wy = -8; wy <= 8; wy++) for (let wx = -8; wx <= 8; wx++) {
    const tier = tierAt(wx, wy)
    if (tier < 2) continue
    const kind = mainKind(seed, wx, wy)
    const bucket = kind === 'camp' ? 'camps' : kind === 'boss' ? 'lairs' : kind === 'village' ? 'villages' : kind === 'tower' ? 'towers' : ['ruin', 'landmark', 'cave'].includes(kind) ? 'others' : null
    if (!bucket) continue
    if (bucket === 'villages' && cache.villages.length >= 6) continue
    if (bucket === 'towers' && cache.towers.length >= 10) continue
    if (bucket === 'lairs' && cache.lairs.length >= 15) continue
    if (bucket === 'others' && cache.others.length >= 50) continue
    if (bucket === 'camps' && (tier > 2 ? cache.camps.filter(p => p.tier > 2).length >= 12 : cache.camps.filter(p => p.tier === 2 && !p.main.tribe).length >= 66)) continue
    const piece = generatePiece(seed, wx, wy)
    piece.seed = seed
    cache[bucket].push(piece)
    cache.all.push(piece)
  }
  return cache
}
const crowned = p => p.spawns.filter(s => s.champion)

test('GEN is bumped: champions were placed (14)', () => assert.ok(GEN >= 14, `GEN ${GEN}`))

test('every camp\'s champ names an eligible foe of its own', () => {
  for (const [name, table] of [['CAMPS', CAMPS], ['DESERT_CAMPS', DESERT_CAMPS]]) for (const c of table) {
    const has = c.foes.some(f => eligible(record(f)))
    if (c.champ == null) assert.ok(!has, `${name} ${c.name} has an eligible foe but no champ`)
    else assert.ok(eligible(record(c.foes[c.champ])), `${name} ${c.name}: champ is not eligible`)
  }
})

test('no champion in the home country (toughness 1)', () => {
  let n = 0
  for (const seed of SEEDS) for (let wy = -2; wy <= 2; wy++) for (let wx = -2; wx <= 2; wx++) {
    if (tierAt(wx, wy) !== 1 || n >= 12) continue
    n++
    assert.ok(crowned(generatePiece(seed, wx, wy)).length === 0, `champion at ${seed} ${wx},${wy}`)
  }
  assert.ok(n >= 12)
})

test('every lair from toughness 2 holds one champion, its ogre (a boarhound if the ogre found no room), homed on the lair', () => {
  const { lairs } = sample()
  assert.ok(lairs.length >= 5)
  let checked = 0
  for (const p of lairs) {
    if (p.main.kind !== 'boss' || p.main.tribe) continue
    checked++
    const champs = crowned(p).filter(s => s.home)
    assert.ok(champs.length === 1, `lair ${p.key}: ${champs.length} champions`)
    assert.ok(champs[0].kind === 'ogre' || champs[0].kind === 'boarhound')
    assert.ok(champs[0].home.x === p.main.x && champs[0].home.y === p.main.y)
  }
  assert.ok(checked >= 5)
})

test('camp champions are the camp\'s named foe, homed at the camp, at about the camp odds', () => {
  const at2 = sample().camps.filter(p => p.tier === 2 && !p.main.tribe)
  assert.ok(at2.length >= 60, `only ${at2.length} camps at toughness 2`)
  let held = 0
  for (const p of at2) {
    const champs = crowned(p).filter(s => s.home)
    assert.ok(champs.length <= 1)
    if (!champs.length) continue
    held++
    assert.ok(champs[0].home.x === p.main.x && champs[0].home.y === p.main.y)
    assert.ok(eligible(champs[0]))
    const named = [...CAMPS, ...DESERT_CAMPS].filter(c => c.champ != null).map(c => record(c.foes[c.champ]))
    assert.ok(named.some(f => f.kind === champs[0].kind && f.species === champs[0].species && f.variant === champs[0].variant))
  }
  const rate = held / at2.length
  console.log(`camp champions at toughness 2: ${held}/${at2.length} = ${rate.toFixed(3)}`)
  assert.ok(rate > 0.2 && rate < 0.5, `rate ${rate}`)
})

test('towers may hold a champion homed at the tower door', () => {
  for (const p of sample().towers) for (const s of crowned(p).filter(c => !c.wander)) assert.ok(s.home && Math.hypot(s.home.x - p.main.x, s.home.y - p.main.y) < 12)
})

test('no tribe camp or seat, village piece or story creature holds a champion', () => {
  const { all, villages } = sample()
  assert.ok(villages.length > 0)
  for (const p of all) {
    const tribal = !!p.main.tribe || p.main.kind === 'village'
    for (const s of crowned(p)) {
      assert.ok(eligible(s), `an ineligible champion in ${p.key}`)
      assert.ok(!s.tale && s.kind !== 'story')
      assert.ok(!tribal, `a champion at a tribe or village in ${p.key}`)
    }
  }
})

test('a wanderer: about one wild piece in eight from toughness 2, no home, the piece\'s last spawn, 12 or more tiles from its main thing, off paths', () => {
  const wild = sample().all.filter(p => p.main.kind !== 'village' && !p.main.tribe && !tribeAt(p.biome))
  let n = 0
  for (const p of wild) {
    const w = p.spawns.filter(s => s.wander)
    assert.ok(w.length <= 1)
    if (!w.length) continue
    n++
    const s = w[0]
    assert.ok(s.champion === true && !s.home)
    assert.ok(p.spawns[p.spawns.length - 1] === s, 'not the last spawn')
    assert.ok(Math.hypot(s.x - p.main.x, s.y - p.main.y) >= CHAMPION.wanderApart)
    assert.ok(!/path|road/.test(p.cells[s.y][s.x].skin ?? ''), `on a path: ${p.cells[s.y][s.x].skin}`)
  }
  const rate = n / wild.length
  console.log(`wanderers: ${n}/${wild.length} = ${rate.toFixed(3)}`)
  assert.ok(rate > 0.06 && rate < 0.2, `rate ${rate}`)
})

test('the same piece twice gives the same champions', () => {
  for (const p of sample().all.slice(0, 8)) {
    const again = generatePiece(p.seed, p.wx, p.wy)
    assert.ok(again.spawns.length === p.spawns.length)
    p.spawns.forEach((s, i) => {
      const o = again.spawns[i]
      assert.ok(!!s.champion === !!o.champion && !!s.wander === !!o.wander)
      assert.ok(s.home?.x === o.home?.x && s.home?.y === o.home?.y)
    })
  }
})

test('re-centring the window moves a champion\'s home with it', () => {
  const spawn = { kind: 'ogre', champion: true, x: 10, y: 20, home: { x: 12, y: 22 } }
  const e = crown({ kind: 'ogre', x: 10, y: 20, maxHp: 10, hp: 10 }, spawn, 3)
  assert.ok(e.champion === true && e.home.x === 12)
  shiftDeep(e, 80, -80)
  assert.ok(e.x === 90 && e.y === -60)
  assert.ok(e.home.x === 92 && e.home.y === -58)
})

test('a desert piece\'s landmark props are the same with and without its wanderer', () => {
  let compared = 0
  for (const seed of [3, 11, 7]) for (let wy = -8; wy <= 8 && compared < 2; wy++) for (let wx = -8; wx <= 8 && compared < 2; wx++) {
    if (tierAt(wx, wy) < 2 || mainKind(seed, wx, wy) !== 'landmark') continue
    const withIt = generatePiece(seed, wx, wy)
    if (withIt.biome !== 'desert' || !withIt.spawns.some(s => s.wander)) continue
    const odds = CHAMPION.wanderOdds
    let without
    try { CHAMPION.wanderOdds = 0; without = generatePiece(seed, wx, wy) } finally { CHAMPION.wanderOdds = odds }
    assert.ok(!without.spawns.some(s => s.wander))
    // (the ground's shading beside the wanderer's held cell may differ; no prop does)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) assert.ok(withIt.cells[y][x].overlay === without.cells[y][x].overlay, `prop at ${x},${y} of ${seed} ${wx},${wy}`)
    compared++
  }
  assert.ok(compared >= 1)
})
