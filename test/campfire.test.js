import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  CAMPFIRE_COST, CAMPFIRE_DURATION, canBuildCampfire, buildSpot, makeCampfire, spendLumber,
  tickCampfires, campfireAlpha, cookMeat, isDeadwoodFire, FLARE_SECONDS, flareScale,
} from '../renderer/systems/campfire.js'
import { makeItem } from '../renderer/systems/inventory.js'
import { TILE } from '../renderer/systems/entities.js'
import { createMap } from '../renderer/systems/map.js'

const mkPlayer = (inventory = []) => ({ x: 3, y: 3, px: 112, py: 112, inventory, maxInventory: 10 })
function grass() {
  const m = createMap(7, 7)
  for (const row of m) for (const c of row) c.tile = TILE.FLOOR
  return m
}

describe('building', () => {
  it('needs three lumber', () => {
    assert.equal(CAMPFIRE_COST, 3)
    assert.deepEqual(canBuildCampfire(mkPlayer([makeItem('lumber', 2)])), { ok: false, reason: 'lumber' })
    assert.deepEqual(canBuildCampfire(mkPlayer([makeItem('lumber', 3)])), { ok: true })
  })
  it('spendLumber removes exactly the cost and drops an emptied stack', () => {
    const p = mkPlayer([makeItem('lumber', 4)])
    spendLumber(p)
    assert.equal(p.inventory[0].count, 1)
    const q = mkPlayer([makeItem('lumber', 3)]); spendLumber(q)
    assert.deepEqual(q.inventory, [])
  })
  it('spendLumber takes an explicit count, leaving CAMPFIRE_COST as the default', () => {
    const p = mkPlayer([makeItem('lumber', 8)])
    spendLumber(p, 'lumber', 6)
    assert.equal(p.inventory[0].count, 2)
    const q = mkPlayer([makeItem('lumber', 4)]); spendLumber(q)
    assert.equal(q.inventory[0].count, 4 - CAMPFIRE_COST)
  })
  it('buildSpot picks the first free orthogonal walkable tile, skipping occupied ones', () => {
    const m = grass(); const p = mkPlayer()
    assert.deepEqual(buildSpot(m, [], p), { x: 2, y: 3 })
    assert.deepEqual(buildSpot(m, [{ x: 2, y: 3 }], p), { x: 4, y: 3 })
    m[3][2].tile = TILE.WALL; m[3][4].tile = TILE.WALL; m[2][3].tile = TILE.WALL; m[4][3].tile = TILE.WALL
    assert.equal(buildSpot(m, [], p), null)
  })
  it('buildSpot never picks a cell that is walked under', () => {
    const m = grass(); const p = mkPlayer()
    m[3][2].over = true
    assert.deepEqual(buildSpot(m, [], p), { x: 4, y: 3 })
  })
  it('buildSpot never treats the Echo as an occupant blocking the tile', () => {
    const m = grass(); const p = mkPlayer()
    assert.deepEqual(buildSpot(m, [{ type: 'echo', x: 2, y: 3 }], p), { x: 2, y: 3 })
  })
  it('makeCampfire is a fresh fire centred on its tile', () => {
    assert.deepEqual(makeCampfire(2, 3), { type: 'campfire', x: 2, y: 3, px: 80, py: 112, t: 0 })
  })
  it('makeCampfire only stamps eternal onto the shape when true', () => {
    assert.deepEqual(makeCampfire(2, 3, { eternal: true }), { type: 'campfire', x: 2, y: 3, px: 80, py: 112, t: 0, eternal: true })
    assert.deepEqual(makeCampfire(2, 3, { eternal: false }), { type: 'campfire', x: 2, y: 3, px: 80, py: 112, t: 0 })
  })
})

describe('burning out', () => {
  it('fires age and vanish after a minute; other entities are untouched', () => {
    assert.equal(CAMPFIRE_DURATION, 60)
    const guard = { type: 'guard', hp: 3 }
    const r1 = tickCampfires([guard, makeCampfire(1, 1)], 59)
    assert.equal(r1.entities.length, 2)
    assert.deepEqual(r1.expired, [])
    const r2 = tickCampfires(r1.entities, 1.5)
    assert.deepEqual(r2.entities, [guard])
    assert.equal(r2.expired.length, 1)
    assert.equal(r2.expired[0].type, 'campfire')
  })
  it('the flame dims over the last ten seconds', () => {
    assert.equal(campfireAlpha({ t: 0 }), 1)
    assert.equal(campfireAlpha({ t: 50 }), 1)
    const late = campfireAlpha({ t: 55 })
    assert.ok(late < 1 && late > 0.3, `alpha ${late}`)
    assert.ok(campfireAlpha({ t: 60 }) <= 0.3 + 1e-9)
  })
  it('an eternal fire never expires, even long past the usual duration', () => {
    const guard = { type: 'guard', hp: 3 }
    const r = tickCampfires([guard, makeCampfire(1, 1, { eternal: true })], 61)
    assert.equal(r.entities.length, 2)
    assert.deepEqual(r.expired, [])
    assert.equal(r.entities.find(e => e.type === 'campfire').t, 61)
  })
  it('an eternal fire is always alpha 1, regardless of age', () => {
    assert.equal(campfireAlpha({ t: 0, eternal: true }), 1)
    assert.equal(campfireAlpha({ t: 61, eternal: true }), 1)
  })
})

describe('cooking', () => {
  it('turns every raw meat into cooked meat and reports the count', () => {
    const p = mkPlayer([makeItem('lumber'), makeItem('meat', 3)])
    assert.equal(cookMeat(p), 3)
    assert.deepEqual(p.inventory.map(i => [i.kind, i.count]), [['lumber', 1], ['cooked_meat', 3]])
  })
  it('cooks every raw stack, not just the first', () => {
    const p = mkPlayer([makeItem('meat', 2), makeItem('lumber'), makeItem('meat', 1)])
    assert.equal(cookMeat(p), 3)
    assert.deepEqual(p.inventory.map(i => [i.kind, i.count]), [['lumber', 1], ['cooked_meat', 3]])
  })
  it('stacks onto cooked meat already carried', () => {
    const p = mkPlayer([makeItem('cooked_meat', 2), makeItem('meat', 1)])
    assert.equal(cookMeat(p), 1)
    assert.deepEqual(p.inventory.map(i => [i.kind, i.count]), [['cooked_meat', 3]])
  })
  it('is a no-op without raw meat', () => {
    const p = mkPlayer([makeItem('potion')])
    assert.equal(cookMeat(p), 0)
    assert.equal(p.inventory.length, 1)
  })
})

describe('deadwood fuel', () => {
  it('builds from three deadwood and stamps fuel on the fire', () => {
    const p = { inventory: [makeItem('deadwood', 3)], maxInventory: 10 }
    assert.equal(canBuildCampfire(p, 'deadwood').ok, true)
    assert.equal(canBuildCampfire(p, 'lumber').ok, false)
    spendLumber(p, 'deadwood')
    assert.equal(p.inventory.length, 0)
    const f = makeCampfire(2, 3, { fuel: 'deadwood' })
    assert.equal(f.fuel, 'deadwood')
    assert.equal(isDeadwoodFire(f), true)
    assert.equal('fuel' in makeCampfire(2, 3), false)
    assert.equal(isDeadwoodFire(makeCampfire(2, 3)), false)
  })
})

describe('hearth fires', () => {
  it("a hearth fire never burns out but is not eternal, so the wraith can still snuff it", () => {
    const f = makeCampfire(1, 1, { hearth: true })
    assert.equal(f.hearth, true)
    assert.equal('eternal' in f, false)
    const r = tickCampfires([f], 61)
    assert.equal(r.entities.length, 1)
    assert.deepEqual(r.expired, [])
    assert.equal(campfireAlpha({ t: 61, hearth: true }), 1)
    assert.equal('hearth' in makeCampfire(1, 1), false)
  })
})

// ---- grey wood and the blue fire (the Wilds' flame-thief tale) --------------------------------
import { tickBlueRest, isBlueFire } from '../renderer/systems/campfire.js'
describe('grey wood, and sinituli', () => {
  it('a grey-wood fire is the wraith\'s bane like a deadwood one; a talent-blue fire is not', () => {
    const grey = makeCampfire(1, 1, { fuel: 'greywood' }), dead = makeCampfire(1, 1, { fuel: 'deadwood' }), plain = makeCampfire(1, 1)
    const blue = Object.assign(makeCampfire(1, 1), { blue: true })
    assert.deepEqual([grey, dead, plain, blue].map(isDeadwoodFire), [true, true, false, false])
    assert.deepEqual([grey, dead, plain, blue].map(isBlueFire), [true, true, false, true])
  })
  it('standing in a blue fire\'s light heals one health every three seconds, to the brim and no further', () => {
    const fire = Object.assign(makeCampfire(10, 10), { blue: true })
    const state = { entities: [fire], player: { x: 12, y: 11, hp: 5, maxHp: 7 } }
    tickBlueRest(state, 2.9)
    assert.equal(state.player.hp, 5)
    tickBlueRest(state, 0.2)
    assert.equal(state.player.hp, 6)
    tickBlueRest(state, 9)
    assert.equal(state.player.hp, 7)
    state.player.hp = 3; state.player.x = 13
    tickBlueRest(state, 30)
    assert.equal(state.player.hp, 3, 'healed from three tiles away')
    state.player.x = 11; fire.blue = false
    tickBlueRest(state, 30)
    assert.equal(state.player.hp, 3, 'an ordinary fire healed')
  })
})

describe('sinituli and death', () => {
  it('a blue fire does not lift the dead', () => {
    const fire = Object.assign(makeCampfire(10, 10), { blue: true })
    const state = { entities: [fire], player: { x: 10, y: 11, hp: 0, maxHp: 7, blueRestT: 2.9 } }
    tickBlueRest(state, 5)
    assert.equal(state.player.hp, 0)
  })
})

// a fire that says something (the Kalevanlinna map's blue ones: pocket/life.js) flares up once
describe('a flare', () => {
  it('is over in 0.7 s: up to half as big again within the first third, and back', () => {
    const fire = Object.assign(makeCampfire(2, 3, { eternal: true }), { flare: FLARE_SECONDS }), sizes = [flareScale(fire)]
    for (let n = 0; n < 24; n++) { tickCampfires([fire], 1 / 30); sizes.push(flareScale(fire)) }
    const most = Math.max(...sizes)
    assert.equal(FLARE_SECONDS, 0.7)
    assert.deepEqual([sizes[0], sizes.at(-1), fire.flare], [1, 1, 0])
    assert.ok(most > 1.45 && most <= 1.5 && sizes.indexOf(most) <= 7, sizes.map(s => s.toFixed(2)).join(' '))
    assert.ok(sizes.every((s, i) => i === 0 || (i <= sizes.indexOf(most) ? s > sizes[i - 1] : s <= sizes[i - 1])), 'one swell')
  })
  it('is on no other fire', () => {
    const fire = makeCampfire(2, 3)
    tickCampfires([fire], 1 / 30)
    assert.deepEqual([flareScale(fire), 'flare' in fire], [1, false])
  })
})
