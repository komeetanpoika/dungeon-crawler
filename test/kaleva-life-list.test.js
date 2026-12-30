// The list of who lives on the Kalevanlinna map (renderer/data/kaleva-life.js, renderer/pocket/life-list.js), by
// itself and held against the real land: everybody stands on open ground one can walk to, nobody is hidden behind
// something tall, and no camp sees the safe path from any tile of its rounds. Region by region.
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { START, NAMED, LIFE } from '../renderer/data/kaleva-life.js'
import { entriesOf, placeOf, contentsOf, rollChest } from '../renderer/pocket/life-list.js'
import { stepsFrom } from '../renderer/systems/ground.js'
import { getAIConfig } from '../renderer/data/enemy-ai.js'
import { isWalkable, hasLineOfSight } from '../renderer/systems/entities.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { isWaterSkin } from '../renderer/terrain/lib.js'
import { behindShare } from '../renderer/render/see-behind.js'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { storedLand } from '../tools/pocket/lay-land.mjs'
import { pathOf, seesPath } from '../tools/pocket/life-checks.mjs'
import { readPng } from '../tools/png-read.mjs'
import { turnTiles } from '../renderer/pocket/kaleva-tide.js'
import { due } from '../renderer/pocket/kaleva-ebb.js'
import { buildNavGrid, findPath, dropNav } from '../renderer/systems/nav.js'
import { WARES } from '../renderer/data/tribes.js'
import { STRAND } from '../renderer/pocket/plan-strand.js'

// What the regions differ in. `band`: how many steps beside the path count as path; `path`: its length in tiles, and
// where it `ends` (the strand's way home is part of it: it ends at the mouth again); `camps`: how many people are a camp's
const REGIONS = {
  mountain: { band: 6, path: 266, ends: [224, 234], camps: 41, count: { who: 44, fire: 10, chest: 15, way: 3, beast: 7, thing: 0 } },
  marsh: { band: 4, path: 653, ends: [231, 238], camps: 28, count: { who: 30, fire: 8, chest: 10, way: 4, beast: 11, thing: 4 } },
  strand: { band: 6, path: 878, ends: [239, 92], camps: 11, count: { who: 24, fire: 3, chest: 7, way: 5, beast: 2, thing: 19, ware: 3, risen: 3 } },
}
const NAMES = Object.keys(REGIONS), LIST = Object.fromEntries(NAMES.map(r => [r, entriesOf(r)])), all = Object.values(LIST).flat()
const by = new Map(all.map(e => [e.name, e])), of = (what, list = all) => list.filter(e => e.what === what)
const keyOf = c => `${c.type}:${c.gearType ?? c.weaponType}`
const PEACEFUL = ['hermit', 'villager', 'hauki', 'norppakauppias', 'norppalaulaja', 'norppavahti', 'mursu', 'kumistin']   // (the pike harms nobody who is off its pier)
const LURKS = ['marsh/pond/hauki-1', 'strand/pier/ikuturso-1']   // in the water
const kindOf = e => e.spawn.species ?? e.spawn.kind

describe('the list', () => {
  it('names everything once, by region, place and thing', () => {
    assert.equal(by.size, all.length)
    for (const r of NAMES) assert.deepEqual(Object.fromEntries(Object.keys(REGIONS[r].count).map(what => [what, of(what, LIST[r]).length])), REGIONS[r].count, r)
    for (const name of ['mountain/graves/ghost-1', 'mountain/graves/ghost-2', 'mountain/graves/chest', 'mountain/stone/fire', 'mountain/way/bat-2', 'mountain/beasts/deer-3',
      'marsh/graves/ghost-1', 'marsh/birch/fire', 'marsh/way/para-2', 'marsh/beasts/boar-5', 'marsh/wallow/boar-4', 'marsh/faces/mushroom-2',
      'strand/whale/rantarapu-1', 'strand/way/rantarapu-5', 'strand/shore/herring-15', 'strand/boats/potion-1', 'strand/gate/rimeblade-1', 'strand/gate/ghost-3', 'strand/captain/chest-3']) assert.ok(by.has(name), name)
    assert.deepEqual(['mountain/graves/ghost-2', 'marsh/graves/ghost-2', 'marsh/wallow/boar-1'].map(n => placeOf(n).title), ['The old graves', 'The graves over the water', 'The boars\' wallow'])
    assert.deepEqual(['mountain/way/bat-2', 'marsh/way/para-1', 'marsh/beasts/boar-1'].map(placeOf), [null, null, null])
  })

  it('asks the game for each by the name the game knows it by', () => {
    assert.deepEqual(by.get('mountain/graves/ghost-1').spawn, { kind: 'monster', variant: 'medium', x: 157, y: 223 })
    assert.deepEqual(by.get('mountain/mine/bat-1').spawn, { kind: 'monster', variant: 'weak', x: 321, y: 303 })
    assert.deepEqual(by.get('mountain/way/wolf-1').spawn, { kind: 'npc', species: 'wolf', id: 'mountain/way/wolf-1', x: 266, y: 338 })
    assert.deepEqual(by.get('mountain/outpost/louhija-1').spawn, { kind: 'louhija', x: 312, y: 362 })
    assert.deepEqual(by.get('mountain/keep/fire').spawn, { kind: 'campfire', x: 158, y: 383 })
    assert.deepEqual(by.get('mountain/statue/chest').spawn, { kind: 'chest', x: 412, y: 242, mimic: true })
    assert.deepEqual(by.get('mountain/keep/chest').spawn, { kind: 'chest', x: 161, y: 377 })
    assert.deepEqual(by.get('marsh/coven/noita-1').spawn, { kind: 'noita', x: 204, y: 228 })
  })

  it('and for what lies at a find, and for the animals there', () => {
    assert.deepEqual(by.get('marsh/stacks/potion-1'), { name: 'marsh/stacks/potion-1', region: 'marsh', place: 'stacks', what: 'thing', x: 210, y: 112, spawn: { kind: 'floating_pickup', x: 210, y: 112, contents: { type: 'potion', amount: 4 } } })
    assert.deepEqual(of('thing', LIST.marsh).map(e => e.spawn.contents).slice(1), [{ type: 'mushroom', count: 1 }, { type: 'mushroom', count: 1 }, { type: 'herring', count: 1 }])
    assert.deepEqual(by.get('strand/spit/herring-2').spawn.contents, { type: 'herring', count: 1 })
    for (const { spawn: { contents } } of of('thing')) assert.ok(itemFromContents(contents), contents.type)
    assert.deepEqual(by.get('marsh/wallow/boar-1').spawn, { kind: 'npc', species: 'boar', id: 'marsh/wallow/boar-1', x: 163, y: 225 })
  })

  it('makes traders of the friends, each with goods of his own and a place he keeps to', () => {
    assert.deepEqual(by.get('mountain/hermit/hermit-1').spawn, { kind: 'npc', species: 'hermit', id: 'mountain/hermit/hermit-1', x: 160, y: 322, vendor: 'hermit', safe: true })
    assert.deepEqual(by.get('marsh/hut/villager-1').spawn, { kind: 'npc', species: 'villager', id: 'marsh/hut/villager-1', x: 169, y: 304, vendor: 'marsh_hunter', safe: true, roam: 1 })
  })

  it('gives each thief of the path a witch, and a den at her fire', () => {
    const thieves = of('way').filter(e => kindOf(e) === 'para')
    assert.deepEqual(thieves.map(e => [e.name, e.of]), [['marsh/way/para-1', 'marsh/thieves/noita-1'], ['marsh/way/para-2', 'marsh/coven/noita-1']])
    for (const { name, of: witch, den } of thieves) {
      assert.equal(kindOf(by.get(witch)), 'noita')
      const fire = by.get(`${witch.slice(0, witch.lastIndexOf('/'))}/fire`)
      assert.ok(Math.hypot(den.x - fire.x, den.y - fire.y) <= 3, `${name}: ${den.x},${den.y}`)
    }
    assert.ok(all.every(e => !!e.den === thieves.includes(e)))
  })

  it('marks the great ones, and gives the lords of the dead and the pike a health of their own', () => {
    assert.deepEqual(all.filter(e => e.great).map(e => e.name).sort(),
      ['marsh/graves/ghost-1', ...['barrow/ghost-1', 'den/bear-1', 'keep/guard-1', 'mine/spider-1', 'smelter/ogre-1', 'wolves/wolf-1'].map(n => `mountain/${n}`), 'strand/captain/ghost-1', 'strand/oldcrab/rantarapu-1'])
    assert.ok(all.filter(e => e.great).every(e => e.spawn.champion === true))
    assert.deepEqual(all.filter(e => e.hp).map(e => [e.name, e.hp]), [['mountain/barrow/ghost-1', 18], ['marsh/graves/ghost-1', 16], ['marsh/pond/hauki-1', 5], ['strand/captain/ghost-1', 24]])
  })

  it('lets only the pike keep its wounds', () => {
    assert.deepEqual(all.filter(e => e.scars).map(e => e.name), ['marsh/pond/hauki-1'])
  })

  it('brings back the few on the path, the animals, what the sea leaves and what is sold, and nobody and nothing else', () => {
    for (const e of all) assert.equal(!!e.back, ['way', 'beast', 'ware'].includes(e.what) || e.name.startsWith('strand/shore/'), e.name)
  })

  it('burns blue from the start where the design says', () => {
    assert.deepEqual(of('fire').filter(e => e.blue).map(e => e.name).sort(), ['marsh/birch/fire', 'marsh/hut/fire', 'marsh/shrine/fire', 'mountain/fire/fire', 'mountain/hermit/fire', 'mountain/shrine/fire', 'mountain/stone/fire', 'strand/boats/fire', 'strand/tower/fire'])
  })

  it('holds each named thing in one chest, and the game knows every one of them', () => {
    const held = of('chest').filter(e => !e.holds.rung).map(e => keyOf(contentsOf(e.holds)))
    assert.deepEqual(held.sort(), ['armor:bearskin', 'armor:runecloak', 'armor:trophy', 'boots:bog', 'boots:clogs', 'boots:ember', 'head:circlet', 'head:fool', 'head:horned', 'head:mask', 'head:wolf', 'ranged:repeater', 'ring:breath', 'ring:glass', 'ring:miser', 'ring:moon', 'shield:mirror', 'shield:tower',
      'wand:bramblewand', 'wand:sleepwand', 'weapon:fang', 'weapon:leechblade', 'weapon:maul', 'weapon:scythe'])
    for (const k of held) assert.ok(NAMED.has(k), k)
    assert.equal(NAMED.size, 26, 'the three tables\' 25 and the Wand of Trading Places')
    for (const k of NAMED) { const [type, key] = k.split(':'); assert.equal(keyOf(contentsOf({ [type]: key }) ?? {}), k) }
    assert.deepEqual(by.get('strand/gate/rimeblade-1').spawn.contents, contentsOf({ weapon: 'rimeblade' }))
    assert.deepEqual(of('chest').filter(e => e.holds.rung && e.place !== 'captain').map(e => [e.name, e.holds.rung, !!e.bites]), [['mountain/graves/chest', 2, false], ['mountain/outpost/chest', 2, false], ['mountain/statue/chest', 3, true],
      ['marsh/wallow/chest', 2, false], ['marsh/chest/chest', 3, true], ['strand/runnel/chest', 3, false]])
  })

  it('has a line to wake with for each fire, no two alike', () => {
    const lines = [START.wakes, ...of('fire').map(e => placeOf(e.name).wakes)]
    assert.ok(lines.every(l => /^You wake by .+\.$/.test(l)), lines.join(' '))
    assert.equal(new Set(lines).size, 22)
  })

  it('says of everything on the strand from which ebb on it is there, and whom somebody\'s death or a theft calls', () => {
    const ebbs = Object.fromEntries(LIFE.strand.places.map(p => [p.id, [...new Set(LIST.strand.filter(e => e.place === p.id).map(e => e.ebb ?? 0))]]))
    assert.deepEqual(ebbs, { boats: [0], whale: [1], court: [2], wreckers: [2], tower: [3], gate: [4], oldcrab: [4], spit: [4], captain: [5], runnel: [5], pier: [4] })
    assert.deepEqual(of('way', LIST.strand).map(e => e.ebb), [1, 2, 3, 3, 4])
    assert.deepEqual([1, 2, 3, 4, 5].map(n => LIST.strand.filter(e => e.name.startsWith('strand/shore/') && e.ebb === n).length), [3, 3, 3, 3, 3])
    assert.ok([...LIST.mountain, ...LIST.marsh].every(e => e.ebb === undefined))
    assert.deepEqual(all.filter(e => e.after).map(e => [e.name, e.what, e.after]), [1, 2, 3].map(n => [`strand/gate/ghost-${n}`, 'risen', 'strand/gate/rimeblade-1']))
  })

  it('has the seal folk\'s wares at the prices of the Wilds', () => {
    const wares = of('ware')
    assert.deepEqual(wares.map(e => [e.name, e.of]), ['potion', 'herring', 'arrows'].map(id => [`strand/boats/${id}-1`, 'strand/boats/norppakauppias-1']))
    for (const { name, spawn: { kind, tribe, contents, price } } of wares) {
      const ware = WARES.find(w => name.endsWith(`/${w.id}-1`))
      assert.deepEqual([kind, tribe, contents, price], ['ware', 'norpat', ware.contents, ware.price])
    }
  })

  it('deals the captain\'s chests anew with each game: one shield, one roll, one that bites', () => {
    const chests = seed => entriesOf('strand', seed).filter(e => e.what === 'chest' && e.place === 'captain'), orders = new Set()
    for (let seed = 1; seed <= 300; seed++) {
      const three = chests(seed)
      assert.deepEqual(three.map(e => e.name), [1, 2, 3].map(n => `strand/captain/chest-${n}`))
      assert.deepEqual(three.map(e => `${JSON.stringify(e.holds)}${e.bites ? ' bites' : ''}${e.spawn.mimic ? ' as a mimic' : ''}`).sort(), ['{"rung":3} bites as a mimic', '{"rung":4}', '{"shield":"mirror"}'])
      assert.deepEqual(chests(seed), three, 'the same for the same seed')
      orders.add(three.map(e => e.holds.rung ?? 0).join())
    }
    assert.equal(orders.size, 6)
  })
})

describe('a chest\'s roll', () => {
  it('gives none of the named things, whatever the seed', () => {
    for (let seed = 1; seed <= 1500; seed++) for (const rung of [1, 2, 3, 4]) {
      const c = rollChest(seed, 'mountain/graves/chest', rung)
      assert.ok(!NAMED.has(keyOf(c)), `${seed}, rung ${rung}: ${keyOf(c)}`)
    }
  })

  it('is the same for a seed and a name, and another for another name', () => {
    let other = 0
    for (let seed = 1; seed <= 200; seed++) {
      const one = JSON.stringify(rollChest(seed, 'mountain/graves/chest', 2))
      assert.equal(JSON.stringify(rollChest(seed, 'mountain/graves/chest', 2)), one)
      if (JSON.stringify(rollChest(seed, 'mountain/outpost/chest', 2)) !== one) other++
    }
    assert.ok(other > 120, `${other} of 200`)
  })

  it('suits a party of three: arrows and no bolts or stones, and things of every class', () => {
    const got = new Set()
    for (let seed = 1; seed <= 600; seed++) { const c = rollChest(seed, 'mountain/outpost/chest', 2); got.add(c.type === 'ammo' ? c.ammoKind : c.type) }
    assert.ok(got.has('arrow') && !got.has('bolt') && !got.has('stone'), [...got].join(' '))
    for (const type of ['potion', 'weapon', 'ranged', 'wand', 'armor', 'head', 'boots']) assert.ok(got.has(type), type)
  })
})

const pocket = {}
before(() => { Object.assign(pocket, makeKaleva(storedLand())) })

for (const region of NAMES) describe(`on the real land: the ${region}`, () => {
  const W = REGIONS[region], list = LIST[region], who = () => of('who', list)
  let map, path, T
  const at = (x, y) => `${x},${y}`, off = (x, y) => path.off[y * path.w + x], open = (x, y) => isWalkable(map[y][x].tile, map[y][x])
  const stands = () => LIFE[region].places.map(p => [p.id, ...p.stand])
  before(() => { ({ map, topology: T } = pocket.regions[region]); path = pathOf(pocket, region) })

  it('finds the path: from the mouth, by the landmarks, to the end', () => {
    assert.ok(Math.abs(path.way.length - W.path) <= 4, `${path.way.length} tiles`)
    const [first, last] = [path.way[0], path.way.at(-1)]
    assert.ok(Math.abs(T.adOf(...first).d - T.lines.in) <= 3 && Math.hypot(last[0] - W.ends[0], last[1] - W.ends[1]) <= 3, `${first} to ${last}`)
    assert.ok(path.way.every(([x, y]) => open(x, y) && off(x, y) === 0))
    // (and what is asked below can be answered with yes: one who stands by the path sees it)
    const [x, y] = path.way[130]
    assert.ok(seesPath(map, path, x, y, { band: W.band, far: 10 }))
  })

  it('stands everybody and everything on open ground one can walk to, each on a tile of its own', () => {
    const tiles = [...list, ...list.filter(e => e.den).map(e => ({ name: `the den of ${e.name}`, ...e.den }))]
    const wrong = tiles.filter(e => !open(e.x, e.y) || off(e.x, e.y) < 0).map(e => e.name)
    assert.deepEqual(wrong, LURKS.filter(n => n.startsWith(`${region}/`)))
    assert.equal(new Set(tiles.map(e => at(e.x, e.y))).size, tiles.length)
    if (region === 'marsh') { const { x, y } = by.get('marsh/pond/hauki-1'); assert.ok(isWaterSkin(map[y][x].skin), 'the pike is in the water') }
  })

  it('hides nobody and nothing behind something tall', () => {
    const hidden = [...list.map(e => [e.name, e.x, e.y]), ...list.filter(e => e.den).map(e => [e.of, e.den.x, e.den.y]), ...stands()].filter(([name, x, y]) => behindShare(map, x * 32 + 16, y * 32 + 16, 32) > (name.startsWith('strand/whale/') ? 0.35 : 0.12))
    assert.deepEqual(hidden, [])
  })

  it('lets no camp see the path from any tile of its rounds', () => {
    const sees = [], camps = who().filter(e => (e.roam > 0 || kindOf(e) === 'rantarapu') && !PEACEFUL.includes(kindOf(e)))
    assert.equal(camps.length, W.camps, 'all but the friends, those who go by the clock and the guardians')
    for (const e of camps) for (const i of stepsFrom(map, e.x, e.y, e.roam).keys()) {
      const x = i % path.w, y = (i - x) / path.w
      // (a crab sees no farther than 7 tiles)
      if (seesPath(map, path, x, y, { band: W.band, far: kindOf(e) === 'rantarapu' ? 7 : 10 })) sees.push(`${e.name} from ${x},${y}`)
    }
    assert.deepEqual(sees, [])
  })

  it('keeps everybody hostile 40 tiles from the mouth, and the few on the path 75 tiles apart', () => {
    for (const e of [...who(), ...of('way', list)]) assert.ok(T.adOf(e.x, e.y).d >= 40, `${e.name} is ${T.adOf(e.x, e.y).d} tiles in`)
    const near = e => path.way.reduce((best, [x, y], i) => { const d = Math.hypot(x - e.x, y - e.y); return d < best[0] ? [d, i] : best }, [Infinity, 0])
    const along = of('way', list).map(near)
    for (const [d] of along) assert.ok(d <= 6, `${d} tiles beside the path`)
    for (let i = 1; i < along.length; i++) assert.ok(along[i][1] - along[i - 1][1] >= 75, `${along[i - 1][1]} and ${along[i][1]}`)
  })

  // whoever wakes there must not wake among those who felled them: a ground is 14 steps, so nobody 22 tiles off comes
  // nearer than 8
  it('has nobody hostile live near a fire of another place', () => {
    const near = of('fire', list).flatMap(f => [...who(), ...of('way', list)]
      .filter(e => e.place !== f.place && placeOf(f.name).of !== e.name && !PEACEFUL.includes(kindOf(e)))
      .map(e => [Math.max(Math.abs(e.x - f.x), Math.abs(e.y - f.y)), `${e.name} and ${f.name}`]).filter(([d]) => d < 22))
    assert.deepEqual(near, [])
  })

  it('has before each place a tile to stand on, the place on the screen and nobody who sees him from his rounds', () => {
    const file = k => new URL(`../renderer/data/monsters/${k}.json`, import.meta.url)
    const sight = ({ spawn: s }) => (s.kind === 'wizard' ? 320 : s.kind === 'para' ? 256 : existsSync(file(s.kind)) ? JSON.parse(readFileSync(file(s.kind), 'utf8')).behavior?.sightRange ?? 200 : getAIConfig({ ...s, type: s.kind }).sightRange) / 32
    for (const [id, x, y] of stands()) {
      const p = placeOf(`${region}/${id}/`), [wide, high] = id === 'sabbath' ? [17, 17] : [15, 9]   // (the view: 32 by 21.6 tiles; no tile so near her is out of Syöjätär's sight)
      assert.ok(open(x, y) && off(x, y) >= 0, `${id}: ${x},${y}`)
      assert.ok(Math.abs(p.at[0] - x) <= wide && Math.abs(p.at[1] - y) <= high, `${id}: off the screen`)
      for (const e of who().filter(e => e.place === id && !PEACEFUL.includes(kindOf(e)))) for (const i of stepsFrom(map, e.x, e.y, e.roam).keys()) {
        const u = i % path.w, v = (i - u) / path.w
        assert.ok(Math.hypot(u - x, v - y) > sight(e) || !hasLineOfSight(map, v, u, y, x), `${e.name} sees him from ${u},${v}`)
      }
    }
  })
})

describe('on the strand, ebb by ebb', () => {
  let map, tide, w, path, strand
  before(() => { strand = makeKaleva(storedLand()).regions.strand; ({ map, tide } = strand); w = strand.topology.w; path = pathOf(makeKaleva(storedLand()), 'strand') })
  const list = LIST.strand, at = e => e.y * w + e.x, reach = () => stepsFrom(map, path.way[0][0], path.way[0][1], Infinity)

  it('puts everything where it can be walked to at its own ebb, and no place sooner', () => {
    const wrong = []
    for (let n = 0; n <= 5; n++) {
      if (n) while (turnTiles(tide, n, Infinity)) ;
      const there = reach()
      for (const e of list.filter(e => !LURKS.includes(e.name))) {
        const ebb = e.ebb ?? 0, open = there.has(at(e))
        if (ebb <= n && !open) wrong.push(`${e.name} is not reached at ${n}`)
        // (what stands on old ground, the tower's rock, may be in reach before its ebb lays the way to it)
        if (ebb > n && open && (e.what !== 'fire')) wrong.push(`${e.name} is reached at ${n} already`)
      }
    }
    assert.deepEqual(wrong, [])
  })

  it('has before each place a tile to stand on where the next ebb does not run by itself', () => {
    let level = 0
    const off = LIFE.strand.places.filter(p => { level = Math.max(level, p.ebb ?? 0); return due({ ...tide, level }, ...p.stand) })
    assert.deepEqual(off.map(p => p.id), [])
  })

  it('gives Iku-Turso five lairs in the water one step off the planks, after the fourth ebb and after the fifth', () => {
    const { lairs, x, y } = by.get('strand/pier/ikuturso-1'), wet = ([x, y]) => map[y][x].bed === 'sea' && !isWalkable(map[y][x].tile, map[y][x])
    assert.equal(lairs.length, 5)
    assert.ok(lairs.some(([a, b]) => a === x && b === y))
    const fourth = makeKaleva(storedLand()).regions.strand
    for (let n = 1; n <= 4; n++) while (turnTiles(fourth.tide, n, Infinity)) ;
    for (const m of [fourth.map, map]) for (const l of lairs) {
      const [a, b] = l
      assert.ok(m[b][a].bed === 'sea' && !isWalkable(m[b][a].tile, m[b][a]), `${l}`)
      assert.ok([[-1, 0], [1, 0], [0, -1], [0, 1]].some(([u, v]) => isWalkable(m[b + v][a + u].tile, m[b + v][a + u])), `${l}: no planks beside it`)
    }
    assert.ok(lairs.every(wet))
  })

  it('keeps the captain\'s ground, all along his round, out of sight of the path', () => {
    dropNav(map)
    const { round } = by.get('strand/captain/ghost-1'), nav = buildNavGrid(map), ground = new Set(), all = [round[0]]
    for (const [i, [x, y, steps]] of round.entries()) {
      const [u, v] = round[(i + 1) % round.length], leg = findPath(nav, x, y, u, v)
      assert.ok(leg?.length, `no way from ${x},${y} to ${u},${v}`)
      assert.ok(leg.length <= 12, `${x},${y}: ${leg.length} tiles to the next`)   // (each is looked for in one frame)
      for (const t of leg) all.push([t.x, t.y, steps])
    }
    for (let k = 0; k < all.length; k += 7) for (const t of stepsFrom(map, ...all[k]).keys()) ground.add(t)
    const near = Math.min(...[...ground].map(i => path.off[i]))
    assert.ok(ground.size > 2000 && near >= 14, `${ground.size} tiles, the nearest ${near} steps off`)
    for (const e of list.filter(e => e.place === 'captain')) assert.ok(ground.has(at(e)), e.name)
    assert.deepEqual([...ground].filter(i => seesPath(map, path, i % w, Math.floor(i / w), { band: 6, far: 10 })), [])
  })

  it('lays three herring for each ebb on the wet sand beside the way it has bared', () => {
    const herring = list.filter(e => e.name.startsWith('strand/shore/'))
    for (const e of herring) {
      const z = tide.zones[e.ebb - 1], off = path.off[at(e)]
      assert.equal(map[e.y][e.x].bed, 'wet', e.name)
      assert.ok(off >= 3 && off <= 12, `${e.name}: ${off} steps off`)
      assert.ok(Math.hypot(e.x - (z.x0 + z.x1) / 2, e.y - (z.y0 + z.y1) / 2) >= 25, `${e.name} comes where he sees it come`)
      for (const o of herring) if (o !== e) assert.ok(Math.hypot(o.x - e.x, o.y - e.y) >= 8, `${e.name} and ${o.name}`)
    }
  })

  it('rings the walrus\'s ring round the stones that are drawn', () => {
    const [x, y, r] = by.get('strand/court/mursu-1').ring, { at: [x0, y0] } = STRAND.places.rings, { width, pixels } = readPng('renderer/assets/kaleva/rings-ground.png')
    const row = Math.round((y + 0.5 - y0) * 16), stones = Array.from({ length: width }, (_, i) => i).filter(i => pixels[(row * width + i) * 4 + 3]).map(i => (i + 0.5) / 16 + x0 - x - 0.5)
    for (const edge of [-Math.min(...stones), Math.max(...stones)]) assert.ok(Math.abs(edge - r) < 1, `${edge.toFixed(1)} tiles, the ring ${r}`)
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.hypot(a, b) <= r) assert.ok(isWalkable(map[y + b][x + a].tile, map[y + b][x + a]), `${x + a},${y + b}`)
    assert.deepEqual(by.get('strand/court/kumistin-1').ring, [x, y, r])
    for (const e of list.filter(e => e.place === 'court')) assert.ok(Math.hypot(e.x - x, e.y - y) > r, `${e.name} stands in the ring`)
  })
})
