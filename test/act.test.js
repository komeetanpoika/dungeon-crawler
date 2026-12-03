import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createMap } from '../renderer/systems/map.js'
import { TILE } from '../renderer/systems/entities.js'
import { act, getPlayerField } from '../renderer/systems/act.js'
import { makeParty, joinMember, withHero } from '../renderer/systems/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const S = 32
function columnMap() {
  const map = createMap(12, 9)
  for (let y = 1; y < 8; y++) for (let x = 1; x < 11; x++) map[y][x].tile = TILE.FLOOR
  map[4][6].tile = TILE.COLUMN
  return map
}
function makeState(map, playerTile, enemies = []) {
  const player = { type: 'player', x: playerTile.x, y: playerTile.y,
    px: playerTile.x * S + S / 2, py: playerTile.y * S + S / 2, maxHp: 10, hp: 10 }
  return { map, player, entities: enemies }
}
function enemyAt(x, y) {
  return { type: 'monster', variant: 'weak', maxHp: 2, hp: 2, x, y,
    px: x * S + S / 2, py: y * S + S / 2, ai: {}, aiHalf: 4 }
}

describe('act approach (flow field)', () => {
  it('walks an enemy around the column to the player', () => {
    const map = columnMap()
    const e = enemyAt(4, 4)
    const state = makeState(map, { x: 8, y: 4 }, [e])
    for (let i = 0; i < 600; i++) {
      act(e, state, 1 / 60, { mode: 'approach', speed: 80, stopRange: 20 })
      if (Math.hypot(e.px - state.player.px, e.py - state.player.py) <= 24) break
    }
    assert.ok(Math.hypot(e.px - state.player.px, e.py - state.player.py) <= 24,
      `enemy should reach the player, ended at (${e.px},${e.py})`)
  })

  it('stops inside stopRange', () => {
    const map = columnMap()
    const e = enemyAt(7, 2)
    const state = makeState(map, { x: 8, y: 2 }, [e])
    const moved = act(e, state, 1 / 60, { mode: 'approach', speed: 80, stopRange: 40 })
    assert.equal(moved, false)
  })
})

describe('act approach (A* target)', () => {
  it('follows a path to a fixed tile and flags unreachable targets', () => {
    const map = columnMap()
    const e = enemyAt(2, 2)
    const state = makeState(map, { x: 9, y: 7 }, [e])
    act(e, state, 1 / 60, { mode: 'approach', speed: 80, target: { x: 9, y: 2 } })
    assert.ok(Array.isArray(e.ai.path), 'path cached on e.ai')
  })

  it('sets e.ai.path = null when the target is sealed off (brain reads this to give up)', () => {
    const map = columnMap()
    // seal a 1-tile pocket at (9,6): wall off ALL 8 neighbours (before nav caches)
    for (const [x, y] of [[8, 5], [9, 5], [10, 5], [8, 6], [10, 6], [8, 7], [9, 7], [10, 7]]) {
      map[y][x].tile = TILE.WALL
    }
    const e = enemyAt(2, 2)
    const state = makeState(map, { x: 9, y: 7 }, [e])
    act(e, state, 1 / 60, { mode: 'approach', speed: 80, target: { x: 9, y: 6 } })
    assert.equal(e.ai.path, null)
  })
})

describe('act separation', () => {
  it('two stacked enemies drift apart while approaching', () => {
    const map = columnMap()
    const a = enemyAt(3, 4), b = enemyAt(3, 4)
    b.px += 1 // tiny offset so the push direction is defined
    const state = makeState(map, { x: 9, y: 4 }, [a, b])
    for (let i = 0; i < 120; i++) {
      act(a, state, 1 / 60, { mode: 'approach', speed: 60 })
      act(b, state, 1 / 60, { mode: 'approach', speed: 60 })
    }
    assert.ok(Math.hypot(a.px - b.px, a.py - b.py) > 8, 'separation pushes them apart')
  })
})

describe('act escape', () => {
  it('an enemy wedged in a wall walks back out', () => {
    const map = columnMap()
    const e = enemyAt(6, 4) // on the column tile
    const state = makeState(map, { x: 9, y: 4 }, [e])
    for (let i = 0; i < 120; i++) act(e, state, 1 / 60, { mode: 'approach', speed: 60 })
    const tile = map[e.y][e.x].tile
    assert.notEqual(tile, TILE.COLUMN, 'escaped the column tile')
  })
})

describe('getPlayerField cache', () => {
  it('reuses the field until the player changes tile', () => {
    const map = columnMap()
    const state = makeState(map, { x: 8, y: 4 })
    const f1 = getPlayerField(state, 1)
    assert.equal(getPlayerField(state, 1), f1)
    state.player.x = 7
    assert.notEqual(getPlayerField(state, 1), f1)
  })

  it('two members chased in turn keep one field each', () => {
    const lead = mkHero({ x: 2, y: 2, px: 2 * S + S / 2, py: 2 * S + S / 2 })
    const state = { ...mkState(lead), map: columnMap() }
    state.party = makeParty(lead)
    const archer = joinMember(state, 'ranged')
    Object.assign(archer, { x: 8, y: 4, px: 8 * S + S / 2, py: 4 * S + S / 2 })
    const a = withHero(state, lead, () => getPlayerField(state, 1))
    const b = withHero(state, archer, () => getPlayerField(state, 1))
    const c = withHero(state, lead, () => getPlayerField(state, 1))
    assert.ok(a === c, 'the lead\'s field is kept while the archer\'s is built')
    assert.ok(a !== b)
    assert.equal(b.dist[4 * 12 + 8], 0)
    assert.equal(a.dist[2 * 12 + 2], 0)
  })

  it('in the Wilds a member\'s field is rebuilt in its own array', () => {
    const map = createMap(60, 60)
    for (let y = 1; y < 59; y++) for (let x = 1; x < 59; x++) map[y][x].tile = TILE.FLOOR
    const lead = mkHero({ x: 10, y: 10, px: 10 * S + S / 2, py: 10 * S + S / 2 })
    const state = { ...mkState(lead), map, wilds: true }
    state.party = makeParty(lead)
    const f1 = getPlayerField(state, 1)
    Object.assign(lead, { x: 11, px: 11 * S + S / 2 })
    const f2 = getPlayerField(state, 1)
    assert.ok(f2.dist === f1.dist)
    assert.equal(f2.dist[10 * 60 + 11], 0)
    // a plain body keeps its old key
    const plain = makeState(columnMap(), { x: 8, y: 4 })
    getPlayerField(plain, 1)
    assert.deepEqual(Object.keys(plain._flowFields), ['1'])
  })
})

describe('act flee and kite', () => {
  it('flee moves away from the player; cornered flee returns false', () => {
    // dead-end corridor: floor at y=4, x=1..5
    const map = createMap(8, 8)
    for (let x = 1; x <= 5; x++) map[4][x].tile = TILE.FLOOR
    const e = enemyAt(3, 4)
    const state = makeState(map, { x: 5, y: 4 }, [e])
    const d0 = Math.hypot(e.px - state.player.px, e.py - state.player.py)
    for (let i = 0; i < 60; i++) act(e, state, 1 / 60, { mode: 'flee', speed: 80 })
    assert.ok(Math.hypot(e.px - state.player.px, e.py - state.player.py) > d0, 'moved away')
    // pin it at the closed end: no uphill neighbour left
    const cornered = enemyAt(1, 4)
    const state2 = makeState(map, { x: 5, y: 4 }, [cornered])
    assert.equal(act(cornered, state2, 1 / 60, { mode: 'flee', speed: 80 }), false)
  })

  it('kite backs off when too close and closes when too far', () => {
    const map = columnMap()
    const close = enemyAt(8, 2) // player right next door
    const state = makeState(map, { x: 9, y: 2 }, [close])
    for (let i = 0; i < 60; i++) act(close, state, 1 / 60, { mode: 'kite', band: [70, 120], speed: 80 })
    assert.ok(Math.hypot(close.px - state.player.px, close.py - state.player.py) > 40, 'backed away')

    const far = enemyAt(2, 6)
    const state2 = makeState(map, { x: 9, y: 2 }, [far])
    const d0 = Math.hypot(far.px - state2.player.px, far.py - state2.player.py)
    for (let i = 0; i < 60; i++) act(far, state2, 1 / 60, { mode: 'kite', band: [70, 120], speed: 80 })
    assert.ok(Math.hypot(far.px - state2.player.px, far.py - state2.player.py) < d0, 'closed in')
  })
})

describe('act strafe', () => {
  it('orbits without net approach when inward is 0, and flips when blocked', () => {
    const map = columnMap()
    const e = enemyAt(5, 2)
    e.ai.strafeDir = 1
    const state = makeState(map, { x: 5, y: 5 }, [e])
    const d0 = Math.hypot(e.px - state.player.px, e.py - state.player.py)
    for (let i = 0; i < 30; i++) act(e, state, 1 / 60, { mode: 'strafe', speed: 60, inward: 0 })
    const d1 = Math.hypot(e.px - state.player.px, e.py - state.player.py)
    assert.ok(Math.abs(d1 - d0) < 24, 'roughly constant orbit distance')
    // fully blocked strafe flips direction immediately: 1-wide corridor,
    // strafe dir 1 pushes due south into the corridor wall; x-component is ~0
    const corridor = createMap(8, 8)
    for (let x = 1; x <= 5; x++) corridor[4][x].tile = TILE.FLOOR
    const wallHugger = enemyAt(1, 4) // closed end: can't move west into wall
    wallHugger.ai.strafeDir = 1
    wallHugger.ai.strafeTimer = 999 // pin the periodic flip; only blocking may flip
    const s2 = makeState(corridor, { x: 5, y: 4 }, [wallHugger])
    // high speed hits the wall immediately: fully blocked, triggers flip
    act(wallHugger, s2, 1 / 60, { mode: 'strafe', speed: 960, inward: 0 })
    assert.equal(wallHugger.ai.strafeDir, -1, 'strafeDir flipped at the wall')
  })
})

describe('act approach with a wide body (clearance 2)', () => {
  it('a wide enemy closes on the player in open space but never enters a 1-tile door', () => {
    // two rooms joined by a 1-tile door at x=8 (as in the nav tests)
    const map = createMap(16, 11)
    for (let y = 1; y < 10; y++) for (let x = 1; x < 15; x++) map[y][x].tile = TILE.FLOOR
    for (let y = 1; y < 10; y++) if (y !== 5) map[y][8].tile = TILE.WALL
    const wide = { type: 'cyclops', maxHp: 30, hp: 30, x: 3, y: 5, px: 3 * 32 + 16, py: 5 * 32 + 16, ai: {}, aiHalf: 28 }
    const state = makeState(map, { x: 12, y: 5 }, [wide])
    for (let i = 0; i < 300; i++) act(wide, state, 1 / 60, { mode: 'approach', speed: 40 })
    // it cannot fit through the door: it must still be in the left room
    assert.ok(wide.x < 8, `stayed in the left room (x=${wide.x})`)
    // in open space the same body closes distance
    const open = createMap(16, 11)
    for (let y = 1; y < 10; y++) for (let x = 1; x < 15; x++) open[y][x].tile = TILE.FLOOR
    const wide2 = { type: 'cyclops', maxHp: 30, hp: 30, x: 3, y: 5, px: 3 * 32 + 16, py: 5 * 32 + 16, ai: {}, aiHalf: 28 }
    const state2 = makeState(open, { x: 12, y: 5 }, [wide2])
    const e0 = Math.hypot(wide2.px - state2.player.px, wide2.py - state2.player.py)
    for (let i = 0; i < 120; i++) act(wide2, state2, 1 / 60, { mode: 'approach', speed: 40 })
    assert.ok(Math.hypot(wide2.px - state2.player.px, wide2.py - state2.player.py) < e0 - 30, 'closed distance in the open room')
  })
})

describe('act status effects', () => {
  it('a slowed enemy covers slowMul of the distance a normal enemy covers in one tick', () => {
    const map = columnMap()
    const e = enemyAt(3, 4)
    e.slowTimer = 1
    e.slowMul = 0.4
    const state = makeState(map, { x: 9, y: 4 }, [e])
    const start = { px: e.px, py: e.py }
    act(e, state, 1 / 60, { mode: 'approach', speed: 60 })
    const slowedDist = Math.hypot(e.px - start.px, e.py - start.py)

    const full = enemyAt(3, 4)
    const state2 = makeState(map, { x: 9, y: 4 }, [full])
    act(full, state2, 1 / 60, { mode: 'approach', speed: 60 })
    const fullDist = Math.hypot(full.px - start.px, full.py - start.py)

    assert.ok(fullDist > 0, 'sanity: unslowed enemy actually moved')
    assert.ok(Math.abs(slowedDist / fullDist - 0.4) < 0.01,
      `slowed enemy should cover ~40% of the distance, got ${slowedDist / fullDist}`)
  })

  it('a stirred enemy covers hasteMul of the distance, and haste and slow multiply', () => {
    const map = columnMap()
    const step = over => {
      const e = Object.assign(enemyAt(3, 4), over)
      const state = makeState(map, { x: 9, y: 4 }, [e])
      act(e, state, 1 / 60, { mode: 'approach', speed: 60 })
      return Math.hypot(e.px - (3 * S + S / 2), e.py - (4 * S + S / 2))
    }
    const full = step({})
    assert.ok(full > 0)
    assert.ok(Math.abs(step({ hasteTimer: 1, hasteMul: 1.3 }) / full - 1.3) < 0.01)
    assert.ok(Math.abs(step({ hasteTimer: 0, hasteMul: 1.3 }) / full - 1) < 0.01, 'a haste that has run out is none')
    assert.ok(Math.abs(step({ hasteTimer: 1, hasteMul: 1.3, slowTimer: 1, slowMul: 0.4 }) / full - 0.52) < 0.01)
  })

  it('a rooted enemy does not move', () => {
    const map = columnMap()
    const e = enemyAt(3, 4)
    e.rootTimer = 1
    const state = makeState(map, { x: 9, y: 4 }, [e])
    const start = { px: e.px, py: e.py }
    const moved = act(e, state, 1 / 60, { mode: 'approach', speed: 80 })
    assert.equal(moved, false)
    assert.equal(e.px, start.px)
    assert.equal(e.py, start.py)
  })

  it('an enemy with no status fields set moves at full speed (behaviour unchanged)', () => {
    const map = columnMap()
    const e = enemyAt(3, 4)
    const state = makeState(map, { x: 9, y: 4 }, [e])
    const moved = act(e, state, 1 / 60, { mode: 'approach', speed: 60 })
    assert.equal(moved, true)
  })
})

describe('act charge', () => {
  it('dashes in a straight line and reports a wall hit as false', () => {
    const map = columnMap()
    const e = enemyAt(2, 2)
    const state = makeState(map, { x: 9, y: 7 }, [e])
    assert.equal(act(e, state, 1 / 60, { mode: 'charge', angle: 0, speed: 300 }), true)
    assert.ok(e.px > 2 * 32 + 16)
    // charge due east until the wall stops it
    let blocked = false
    for (let i = 0; i < 240 && !blocked; i++) {
      blocked = !act(e, state, 1 / 60, { mode: 'charge', angle: 0, speed: 300 })
    }
    assert.ok(blocked, 'charge reported the wall')
  })
})

describe('act patrol past a corner', () => {
  // The village well: a 2-tall blocker. A walker whose body straddles the
  // tile boundary beside it must not be talked into a "visible" diagonal
  // that clips the well — that deadlocked the hermit episode's villagers.
  it('a walker straddling a tile edge beside a 2-tall wall still gets round it to a tile below', () => {
    const map = createMap(12, 9)
    for (let y = 1; y < 8; y++) for (let x = 1; x < 11; x++) map[y][x].tile = TILE.FLOOR
    map[4][6].tile = TILE.WALL; map[5][6].tile = TILE.WALL
    const e = enemyAt(6, 3)
    e.px = 6 * S + 31
    const state = makeState(map, { x: 1, y: 1 }, [e])
    const target = { x: 6, y: 7 }
    for (let i = 0; i < 600; i++) {
      act(e, state, 1 / 60, { mode: 'patrol', target, speed: 80 })
      if (Math.hypot(e.px - (target.x * S + S / 2), e.py - (target.y * S + S / 2)) <= S * 0.6) break
    }
    assert.ok(Math.hypot(e.px - (target.x * S + S / 2), e.py - (target.y * S + S / 2)) <= S * 0.6,
      `walker should reach the tile below the wall, ended at (${e.px},${e.py})`)
  })
})
