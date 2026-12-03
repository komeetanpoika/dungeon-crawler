// The bound captive each Wilds cave holds while the Archer has not joined
// (systems/party-join.js; placed by enterCave in game.js).
import { describe, it, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { liveBoss, placeCaptive, settleCaptive, tickCaptive, joinParty } from '../renderer/systems/party-join.js'
import { TILE } from '../renderer/systems/entities.js'
import { isEnemy, isHittable, isSpellTarget } from '../renderer/systems/factions.js'
import { foeOfParty } from '../renderer/systems/party-aim.js'
import { engaged } from '../renderer/systems/party-brain.js'
import { restoreSurface } from '../renderer/systems/cave.js'
import { gearOf } from '../renderer/systems/inventory.js'
import { leadOf } from '../renderer/systems/party.js'
import { PARTY } from '../renderer/data/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')

// 20 x 11: walls all round; room 1 floor x 5..12, y 3..7; a wall column at
// x 13; room 2 floor x 14..16, y 3..7; stairs at (2, 5).
function mapOf() {
  const map = Array.from({ length: 11 }, () => Array.from({ length: 20 }, () => ({ tile: TILE.WALL })))
  for (let y = 3; y <= 7; y++) {
    for (let x = 5; x <= 12; x++) map[y][x] = { tile: TILE.FLOOR, roomId: 1 }
    for (let x = 14; x <= 16; x++) map[y][x] = { tile: TILE.FLOOR, roomId: 2 }
  }
  map[5][2] = { tile: TILE.STAIRS_UP }
  return map
}
const boss = () => ({ type: 'monster', x: 10, y: 5, isBoss: true, hp: 10, maxHp: 10 })
const stairs = { x: 2, y: 5 }

describe('placeCaptive', () => {
  it("in the boss's room, 2 to 4 tiles from it, as far from the stairs as it can be", () => {
    const map = mapOf()
    const c = placeCaptive(map, [boss()], stairs)
    // room 1 only; x 12 is farthest from the stairs; of (12,3) and (12,7) the smaller y
    assert.deepEqual([c.type, c.x, c.y], ['captive', 12, 3])
    assert.deepEqual([c.px, c.py], [12 * 32 + 16, 3 * 32 + 16])
    assert.equal(map[c.y][c.x].roomId, 1)
  })

  it('a tile an entity stands on is not taken', () => {
    const c = placeCaptive(mapOf(), [boss(), { type: 'chest', x: 12, y: 3 }], stairs)
    assert.deepEqual([c.x, c.y], [12, 7])
  })

  it('no live boss, no captive', () => {
    assert.equal(placeCaptive(mapOf(), [{ ...boss(), hp: 0 }], stairs), null)
    assert.equal(placeCaptive(mapOf(), [{ type: 'monster', x: 10, y: 5, hp: 3 }], stairs), null)
  })
})

describe('settleCaptive', () => {
  it('wanted adds one, unwanted takes it away, a second is never added', () => {
    const entities = [boss()]
    const map = mapOf()
    const added = settleCaptive(entities, map, stairs, { wanted: true })
    assert.equal(added.filter(e => e.type === 'captive').length, 1)
    assert.ok(settleCaptive(added, map, stairs, { wanted: true }) === added)
    const gone = settleCaptive(added, map, stairs, { wanted: false })
    assert.equal(gone.some(e => e.type === 'captive'), false)
    assert.ok(settleCaptive(gone, map, stairs, { wanted: false }) === gone)
    assert.ok(settleCaptive(entities, map, stairs, { wanted: false }) === entities)
  })

  it('a cave kept from before the ranger joined loses its captive', () => {
    const entities = [boss(), { type: 'captive', x: 12, y: 3, px: 400, py: 112 }]
    const out = settleCaptive(entities, mapOf(), stairs, { wanted: false })
    assert.equal(out.some(e => e.type === 'captive'), false)
    assert.ok(out.some(e => e.isBoss))
  })

  it('no live boss: nothing is added', () => {
    const entities = [{ ...boss(), hp: 0 }]
    assert.ok(settleCaptive(entities, mapOf(), stairs, { wanted: true }) === entities)
    assert.equal(liveBoss(entities), false)
    assert.equal(liveBoss([boss()]), true)
  })
})

describe('the captive', () => {
  const cap = { type: 'captive', x: 12, y: 3, px: 400, py: 112 }

  it("is nobody's foe", () => {
    assert.equal(isEnemy(cap), false)
    assert.equal(isHittable(cap), false)
    assert.equal(isSpellTarget(cap), false)
    assert.equal(foeOfParty(cap), false)
    assert.equal(!!engaged(cap), false)
  })

  it('a cave instance holding a captive serialises', () => {
    const back = JSON.parse(JSON.stringify([boss(), cap]))
    assert.deepEqual([back[1].type, back[1].x, back[1].y], ['captive', 12, 3])
  })

  it('a cave whose boss is gone counts as cleared with its captive in it', () => {
    const caveState = {
      cave: { surface: { caveInstances: {} }, mouth: { x: 1, y: 1 }, label: 'c', stairs: { x: 2, y: 5 }, spawn: { x: 2, y: 5 } },
      map: mapOf(), entities: [cap], player: { x: 2, y: 5 },
    }
    assert.equal(restoreSurface(caveState).caveInstances.c.cleared, true)
  })
})

describe('enterCave wiring', () => {
  const at = SRC.indexOf('function enterCave(')
  const body = SRC.slice(at, SRC.indexOf('\nfunction ', at + 1))
  it('both buildCaveState calls pass entities through settleCaptive', () => {
    assert.equal(body.match(/buildCaveState\(/g).length, 2)
    assert.match(body, /entities: settleCaptive\(inst\.entities, inst\.map, inst\.stairs, \{ wanted \}\)/)
    assert.match(body, /entities: settleCaptive\(buildEntities\(entitySpawns, map, depth\), map, playerSpawn, \{ wanted \}\)/)
  })
  it('wanted reads state.wilds and members.ranged', () => {
    assert.match(body, /const wanted = !!state\.wilds && !state\.party\?\.members\.ranged/)
  })
})

// tickCaptive: walking onto the bound captive.
const TS = 32
const mk = bossAlive => {
  const s = mkState(mkHero()); s.mode = 'adventure'
  const captive = { type: 'captive', x: 2, y: 2, px: 2 * TS + 16, py: 2 * TS + 16 }
  s.entities = [captive]
  if (bossAlive !== undefined) s.entities.push({ type: 'boss', isBoss: true, hp: bossAlive ? 5 : 0, x: 4, y: 4 })
  return { s, captive }
}

test('tickCaptive: walking onto the captive while the boss lives frees nobody', () => {
  const { s, captive } = mk(true)
  assert.equal(tickCaptive(s), 'bound')
  assert.ok(s.entities.includes(captive))
  assert.ok(!s.party?.members?.ranged)
})

test('tickCaptive: with the boss dead, the Archer is freed where the captive sat', () => {
  const { s, captive } = mk(false)
  assert.equal(tickCaptive(s), 'freed')
  assert.ok(!s.entities.includes(captive))
  const m = s.party.members.ranged
  assert.ok(m)
  assert.equal(m.x, 2); assert.equal(m.y, 2)
  const lead = leadOf(s)
  assert.equal(gearOf(lead, 'ranged').garb.garbType, 'ranger')
  assert.equal(lead.ranged.weaponType, 'shortbow')
  assert.equal(s.feedback.toasts.at(-1).title, PARTY.join.ranged.title)
})

test('tickCaptive: a follower on the captive\'s tile frees nobody', () => {
  const { s, captive } = mk(false)
  joinParty(s, 'magic', { at: { x: 2, y: 2 } })   // the Mage stands on the captive's tile
  const lead = leadOf(s)
  lead.x = 1; lead.y = 1
  assert.equal(tickCaptive(s), null)
  assert.ok(s.entities.includes(captive))
  assert.ok(!s.party.members.ranged)
})

test('tickCaptive: freed underground, the Archer is on the stashed surface\'s party too', () => {
  const { s } = mk(false)
  s.cave = { surface: {} }
  assert.equal(tickCaptive(s), 'freed')
  assert.ok(s.cave.surface.party === s.party)
  assert.ok(s.party.members.ranged)
})

test('update frees the captive on foot, after the floating-item pickup', () => {
  const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
  const at = SRC.indexOf('// Floating item pickup')
  const call = SRC.indexOf('tickCaptive(state)', at)
  assert.ok(call > at)
  assert.match(SRC.slice(call - 40, call + 400), /if \(onFoot\)[\s\S]*throttledThink\('captive', PARTY\.captiveBound\)[\s\S]*persistRun\(\)/)
})

// ---- The final fix wave: the captive is pointed at ----
test('holdsCaptive: a cave whose entities hold a captive, and one whose do not', async () => {
  const { holdsCaptive } = await import('../renderer/systems/party-join.js')
  const cap = { type: 'captive', x: 12, y: 3, px: 400, py: 112 }
  assert.equal(holdsCaptive([boss(), cap]), true)
  assert.equal(holdsCaptive([{ ...boss(), hp: 0 }, cap]), true, 'still bound once its boss is dead')
  assert.equal(holdsCaptive([boss()]), false)
  assert.equal(holdsCaptive([]), false)
  // a cleared cave kept with its captive, the Archer still to join: the settled list holds it
  const kept = [{ ...boss(), hp: 0 }, cap]
  assert.equal(holdsCaptive(settleCaptive(kept, mapOf(), stairs, { wanted: true })), true)
  assert.equal(holdsCaptive(settleCaptive(kept, mapOf(), stairs, { wanted: false })), false)
})

test('the captive\'s two lines are in PARTY', () => {
  assert.equal(typeof PARTY.captiveCue, 'string')
  assert.equal(typeof PARTY.captiveWaiting, 'string')
  assert.ok(PARTY.captiveCue.length > 0 && PARTY.captiveWaiting.length > 0)
})

test('the boss falling points at a captive still bound: a line on the boss-falls toast, else the banner', () => {
  const at = SRC.indexOf('} else if (state.lastBossTile && !state.dropSpawned) {')
  assert.ok(at > 0, 'the boss-drop block is in game.js')
  const block = SRC.slice(at, SRC.indexOf('// Garb falls where bosses fall', at))
  assert.ok(block.includes('const cue = holdsCaptive(state.entities) ? PARTY.captiveCue : null'), 'the cue reads the cave\'s entities')
  assert.ok(block.includes("lines: [isFinal ? 'Treasure gleams…' : 'It drops a key.', ...(cue ? [cue] : [])]"), 'a line of the toast')
  assert.ok(block.includes("announce(state, cue ?? (isFinal ? 'The dragon falls — treasure gleams!' : 'The boss drops a key!'))"), 'the banner')
  assert.ok(block.indexOf('const cue =') < block.indexOf('queueToast('))
})

test('a cleared cave entered again with its captive still in it says so', () => {
  const at = SRC.indexOf('function enterCave(')
  const body = SRC.slice(at, SRC.indexOf('\nfunction ', at + 1))
  const stored = body.slice(0, body.indexOf('const depth = entrance.caveDepth'))
  const said = stored.indexOf("announce(state, inst.cleared ? (holdsCaptive(state.entities) ? PARTY.captiveWaiting : 'The cave lies silent.') : 'You descend into the dark…')")
  assert.ok(said > 0, 'the stored-instance path asks the settled entities')
  assert.ok(stored.indexOf('state = buildCaveState(') < said, 'after state.entities are the settled ones')
})

test('placeCaptive reads its band from PARTY: 2 to 4 tiles, and a changed band moves the captive', () => {
  assert.equal(PARTY.captiveNear, 2)
  assert.equal(PARTY.captiveFar, 4)
  const was = { near: PARTY.captiveNear, far: PARTY.captiveFar }
  try {
    PARTY.captiveNear = 1; PARTY.captiveFar = 1
    // within one tile of the boss at (10, 5): x 11 is farthest from the stairs, the smaller y
    assert.deepEqual([placeCaptive(mapOf(), [boss()], stairs)].map(c => [c.x, c.y])[0], [11, 4])
    PARTY.captiveNear = 3; PARTY.captiveFar = 4
    // at least three columns off (the room is five rows tall): x 7, the smaller y
    assert.deepEqual([placeCaptive(mapOf(), [boss()], stairs)].map(c => [c.x, c.y])[0], [7, 3])
  } finally { PARTY.captiveNear = was.near; PARTY.captiveFar = was.far }
  assert.deepEqual([placeCaptive(mapOf(), [boss()], stairs)].map(c => [c.x, c.y])[0], [12, 3])
})
