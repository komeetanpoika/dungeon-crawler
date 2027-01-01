// The party falls on the Kalevanlinna map and wakes by the last blue fire it stood at (renderer/pocket/life.js
// wakeParty), and is set down on any of the four maps (mouth-session.js putParty), on the real land.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { putParty } from '../renderer/pocket/mouth-session.js'
import { buildNavGrid } from '../renderer/systems/nav.js'
import { addItem, makeItem } from '../renderer/systems/inventory.js'
import { isWalkable } from '../renderer/systems/entities.js'
import { grabPlayer } from '../renderer/systems/player-bind.js'
import { SPAWN } from '../renderer/pocket/kaleva.js'

const PLACE = Object.fromEntries(LIFE.mountain.places.map(p => [p.id, p]))
const off = (a, [x, y]) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y))
const mapOf = (w, name) => (name === 'outside' ? w.pocket.outside.map : w.pocket.regions[name].map)
before(ready)

describe('all three down', () => {
  it('they wake by the last blue fire, whole, on their feet, with everything they carried', () => {
    const w = lived({ where: 'mountain', at: [246, 300] })
    w.run(0.2); w.put(161, 324).run(0.2); w.put(...PLACE.wolves.stand)
    addItem(w.lead, makeItem('meat', 3)); w.lead.coins = 37
    const { inventory, weapon, ranged, wand, gear, talents, ammo } = w.lead, had = structuredClone({ inventory, weapon, ranged, wand, gear, talents, ammo })
    assert.equal(w.fall(), 'You wake by the hermit\'s fire.')
    assert.equal(w.pocket.where, 'mountain')
    assert.equal(w.party.length, 3)
    for (const b of w.party) {
      assert.deepEqual([b.hp, !!b.fainted, b.dents ?? 0], [b.maxHp, false, 0])
      assert.ok(off(b, PLACE.hermit.fire) <= 3 && isWalkable(w.state.map[b.y][b.x].tile, w.state.map[b.y][b.x]), `${b.x},${b.y}`)
    }
    const { lead } = w
    assert.ok(off(lead, PLACE.hermit.fire) <= 2 && off(lead, PLACE.hermit.fire) > 0)
    assert.equal(lead.coins, 37)
    assert.deepEqual({ inventory: lead.inventory, weapon: lead.weapon, ranged: lead.ranged, wand: lead.wand, gear: lead.gear, talents: lead.talents, ammo: lead.ammo }, had)
    w.run(1)
    assert.ok(w.party.every(b => b.hp === b.maxHp && !b.fainted))
  })

  it('before the first fire they wake by the city, where they began', () => {
    const w = lived({ where: 'mountain', at: [243, 430] })
    assert.equal(w.fall(), 'You wake by the city, where you began.')
    assert.deepEqual([w.pocket.where, w.lead.x, w.lead.y], ['outside', SPAWN.x, SPAWN.y])
    assert.ok(w.state.map === w.pocket.outside.map)
  })

  it('on another map than they fell on, if the fire is there', () => {
    const w = lived({ where: 'mountain', at: [246, 300] })
    w.run(0.2); w.walkOut(); w.walkIn('strand').run(0.5)
    assert.equal(w.fall(), 'You wake by the fire at the leaning stone.')
    assert.ok(w.pocket.where === 'mountain' && w.state.map === w.pocket.regions.mountain.map)
    assert.ok(off(w.lead, PLACE.stone.fire) <= 2)
    assert.equal(w.list('mountain/hall/vuorenkuningas-1'), 'mountain')
  })

  it('by every fire there is a tile to stand on that is not in it, and a word for where they are', () => {
    const w = lived({ where: 'mountain' }), fires = LIFE.mountain.places.filter(p => p.fire)
    for (const p of fires) {
      w.life.record.fire = `mountain/${p.id}/fire`
      assert.equal(w.fall(), p.wakes)
      assert.ok(off(w.lead, p.fire) >= 1 && off(w.lead, p.fire) <= 2, p.id)
      assert.ok(w.party.every(b => isWalkable(w.state.map[b.y][b.x].tile, w.state.map[b.y][b.x])), p.id)
    }
  })

  it('time does not jump, the dead stay dead, and what lies about lies there still', () => {
    const w = lived({ where: 'mountain', at: [246, 300] })
    w.run(0.2); w.put(...PLACE.graves.stand); w.kill('mountain/graves/ghost-1').open('mountain/graves/chest').run(0.5)
    const { clock } = w.save, lies = w.lying()
    assert.ok(lies.some(c => c.gearType === 'leather'))
    w.life.asked = false
    w.fall()
    assert.ok(w.save.clock - clock < 0.1)
    assert.equal(w.list('mountain/graves/ghost-1'), null)
    assert.deepEqual(w.lying(), lies)
    assert.equal(w.life.asked, true)
  })

  // The keep's own fire, though its people live: no great one has a blue fire within 34 tiles on the mountain.
  it('the great ones are whole again at once, and whom they called is gone; the others once out of sight', () => {
    const w = lived({ where: 'mountain', at: [162, 389] }), [great, other] = ['guard-1', 'guard-3'].map(n => `mountain/keep/${n}`)
    w.life.record.fire = 'mountain/keep/fire'
    w.at(great).hp = 3; w.at(other).hp = 2
    w.fall()
    assert.deepEqual([w.at(great).hp, w.at(great).x, w.at(great).y], [16, 160, 380])
    assert.equal(w.at(other).hp, 2)
    w.put(...PLACE.fire.stand).frame()
    assert.equal(w.at(other).hp, 4)
    // the King, half beaten, his trolls called
    const h = lived({ where: 'mountain', at: [407, 321] }), king = 'mountain/hall/vuorenkuningas-1'
    h.life.record.fire = 'mountain/hall/fire'
    h.at(king).hp = 20; h.run(6)
    assert.ok(h.state.entities.some(e => e.summoned))
    h.fall()
    assert.deepEqual([h.at(king).hp, h.state.entities.some(e => e.summoned)], [40, false])
  })

  it('nothing holds or throws them any longer, and nothing is in the air', () => {
    const w = lived({ where: 'mountain', at: [246, 300] })
    w.run(0.2); w.put(...PLACE.wolves.stand)
    w.lead.knockback = { vx: 400, vy: 0, t: 1 }; grabPlayer(w.party[1], w.at('mountain/wolves/wolf-2')); grabPlayer(w.lead, w.at('mountain/wolves/wolf-1'))
    w.state.zones.push({ x: 1, y: 1 }); w.state.fireZones.push({ tiles: [], age: 0 })
    w.fall()
    assert.deepEqual(w.party.map(b => [b.knockback ?? null, b.held ?? null]), [[null, null], [null, null], [null, null]])
    assert.deepEqual([w.state.zones, w.state.fireZones], [[], []])
  })
})

describe('the party set down on any map', () => {
  const jumps = w => [() => w.walkOut(), () => w.walkIn(), () => putParty(w.state, w.pocket, 'marsh', { x: 348, y: 243 }), () => putParty(w.state, w.pocket, 'outside', w.pocket.outside.spawn),
    () => w.walkIn('strand'), () => putParty(w.state, w.pocket, 'mountain', { x: 234, y: 440 }), () => putParty(w.state, w.pocket, 'mountain', { x: 173, y: 374 }), () => w.walkOut()]

  it('has everything of a mouth once, on the side it is seen from', () => {
    // (nothing of the list lies in the mouth: the mouse is put there, 25 tiles in)
    const w = lived({ where: 'mountain' }), before = w.names(), name = 'mountain/beasts/mouse-1'
    Object.assign(w.at(name), { x: 239, y: 460, px: 239 * 32 + 16, py: 460 * 32 + 16 })
    assert.equal(before.filter(n => n.startsWith('mountain/')).length, 79)
    for (const go of jumps(w)) {
      go()
      assert.deepEqual(w.names(), before)
      const home = w.pocket.where === 'mountain' ? 'mountain' : 'outside', { x, y } = w.at(name)
      assert.equal(w.list(name), home)
      assert.deepEqual([x, y], home === 'mountain' ? [239, 460] : [239 - 48, 460 - 400])
      assert.equal(w.list('mountain/fire/fire'), 'mountain', 'the first fire lies farther in than one sees from outside')
      assert.equal(w.list('mountain/keep/guard-1'), 'mountain')
    }
  })

  it('keeps its followers beside it', () => {
    const w = lived({ where: 'mountain' })
    for (const go of jumps(w)) {
      go()
      for (const b of w.party) assert.ok(off(b, [w.lead.x, w.lead.y]) <= 2 && isWalkable(w.state.map[b.y][b.x].tile, w.state.map[b.y][b.x]), `${w.pocket.where}: ${b.x},${b.y}`)
    }
  })

  it('is held by nothing and thrown by nothing there', () => {
    const w = lived({ where: 'mountain', at: PLACE.wolves.stand })
    for (const b of w.party) { grabPlayer(b, w.at('mountain/wolves/wolf-1')); b.knockback = { vx: 400, vy: 0, t: 1 } }
    putParty(w.state, w.pocket, 'mountain', { x: 234, y: 440 })
    assert.deepEqual(w.party.map(b => [b.knockback, b.held]), [[null, null], [null, null], [null, null]])
  })

  // (a map's fields are megabytes, made once when the map is opened and filled again from then on)
  it('leaves every map the followers\' and the chase fields that are its own', () => {
    const w = lived({ where: 'mountain' }), partyOf = name => (name === w.pocket.where ? w.state._partyField : w.pocket.fields[name].party)
    w.run(0.2)
    const first = Object.fromEntries(['outside', 'mountain', 'marsh', 'strand'].map(n => [n, partyOf(n).field.dist]))
    for (const go of jumps(w)) {
      go(); w.run(0.2)
      for (const name of ['outside', 'mountain', 'marsh', 'strand']) {
        const nav = buildNavGrid(mapOf(w, name)), here = name === w.pocket.where, { chase } = w.pocket.fields[name] ?? {}
        assert.ok(partyOf(name).nav === nav && partyOf(name).field.dist === first[name], `${name}, on ${w.pocket.where}`)
        for (const c of Object.values((here ? w.state._flowFields : chase) ?? {})) assert.ok(c.nav === nav, `${name}'s chase, on ${w.pocket.where}`)
      }
    }
  })
})
