// The Kalevanlinna map's own save (renderer/pocket/life-save.js, and what game.js does with it): what was won is there
// again the next time and what was lost is not, each thing is there once, and a record that cannot be read or cannot be
// kept stops nobody. A run is begun and gone on with by the game's own code (helpers/life.js).
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { ready, lived, land } from './helpers/life.js'
import { gameParts } from './helpers/game-parts.js'
import { readLife, saveDue, askSave } from '../renderer/pocket/life-save.js'
import { tickStrand, due } from '../renderer/pocket/kaleva-ebb.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { findPath, buildNavGrid } from '../renderer/systems/nav.js'
import { isWalkable, makeWornContents, weaponContents } from '../renderer/systems/entities.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { getInitialMeta } from '../renderer/systems/meta.js'
import { KALEVA_DEPTH } from '../renderer/data/levels.js'

before(ready)

const all = id => LIFE.mountain.places.find(p => p.id === id).who.map(([who]) => `mountain/${id}/${who}`)
const worn = key => { const { type, ...payload } = makeWornContents(key); return payload }
// gone on with, after `change` to what was written. (What `w` shows from then on is the new game: look at the old one before.)
const on = (w, change = () => {}) => { const r = JSON.parse(w.text()); change(r.life, r); return lived({ text: JSON.stringify(r) }) }
const open = (map, x, y) => isWalkable(map[y]?.[x]?.tile, map[y]?.[x])
const TIDE = w => w.pocket.regions.strand.tide

describe('a new game', () => {
  it('has a hatchet lying where it begins, for a warrior whose hands are empty, and only the one', () => {
    const w = lived(), blades = g => [g.lead.weapon?.weaponType ?? null, g.lying().map(c => c.weaponType)]
    assert.deepEqual(blades(w), [null, ['hatchet']])
    const v = on(w)
    assert.deepEqual(blades(v), [null, ['hatchet']], 'left lying, and gone on with')
    v.walkTo(191, 158)   // (the well and the flowers leave no other way out than south)
    assert.deepEqual(blades(v), ['hatchet', []], 'picked up')
    assert.deepEqual(blades(on(v)), ['hatchet', []], 'picked up, and gone on with')
  })
})

describe('a game gone on with', () => {
  it('is where it was left: a camp beaten, a chest emptied, a fire stood by, an ebb run', () => {
    const w = lived({ where: 'mountain' })
    w.kill(...all('graves')).kill(...all('outpost')); w.open('mountain/mine/chest'); w.standBy('mountain/stone/fire'); w.ebb(1)
    const v = on(w)
    assert.deepEqual([...all('graves'), ...all('outpost')].map(v.at), [null, null, null, null, null])
    assert.deepEqual(['mine', 'keep'].map(p => !!v.at(`mountain/${p}/chest`).opening), [true, false])
    assert.deepEqual(['outpost', 'quarry'].map(p => !!v.at(`mountain/${p}/fire`).blue), [true, false])
    assert.equal(v.life.record.fire, 'mountain/stone/fire')
    assert.deepEqual([TIDE(v).level, v.pocket.where, v.lead.x, v.lead.y], [1, 'mountain', 246, 300])
    assert.deepEqual(v.party.map(b => Math.max(Math.abs(b.x - 246), Math.abs(b.y - 300)) <= 2), [true, true, true])
    // none of it is won a second time
    v.run(1)
    assert.deepEqual([v.life.asked, v.cue('fire-flare')], [false, 0])
  })

  it('has the ground that ebb laid bare to walk on', () => {
    const w = lived(), tide = TIDE(w), W = tide.w, was = tide.map.map(row => row.map(c => isWalkable(c.tile, c)))
    w.ebb(1)
    const i = tide.tides[0].at.find(k => !was[Math.floor(k / W)][k % W] && open(tide.map, k % W, Math.floor(k / W)))
    const v = on(w), { map } = v.pocket.regions.strand, T = v.pocket.regions.strand.topology, c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, T.lines.in)
    assert.ok(map !== tide.map && open(map, i % W, Math.floor(i / W)))
    assert.ok(findPath(buildNavGrid(map), c.x, c.y, i % W, Math.floor(i / W), 1), 'a way there from the mouth')
  })

  it('has the party as it was, its gear, bag, coins, arrows, talents, and the hour', () => {
    const w = lived({ where: 'mountain', at: [234, 446] }), { lead } = w
    Object.assign(lead, { coins: 37, weapon: weaponContents('maul'), ranged: null })
    lead.gear.melee.armor = null
    lead.gear.magic.ring = worn('miser')
    lead.ammo.arrow = 23
    lead.inventory.push(itemFromContents(makeWornContents('trophy')), itemFromContents({ type: 'mushroom', count: 3 }))
    lead.talents.push('lumberjack')
    w.save.clock = 200
    const v = on(w)
    assert.deepEqual([v.lead.coins, v.lead.weapon.weaponType, v.lead.ranged, v.lead.ammo.arrow, v.save.clock], [37, 'maul', null, 23, 200])
    // (what the party had taken off or thrown away is not handed out anew)
    assert.deepEqual([v.lead.gear.melee.armor, v.lead.gear.melee.head.gearType, v.lead.gear.magic.ring.gearType], [null, 'helm', 'miser'])
    assert.deepEqual(v.lead.inventory.map(i => [i.kind, i.payload?.gearType ?? i.count]), [['armor', 'trophy'], ['mushroom', 3]])
    assert.deepEqual([...v.lead.talents].sort(), [...lead.talents].sort())
    assert.deepEqual(Object.keys(v.state.party.members), ['melee', 'ranged', 'magic'])
    assert.deepEqual(v.party.map(b => b.hp === b.maxHp && b.hp > 0), [true, true, true])
  })

  it('rolls the same thing for a chest that is still shut', () => {
    const held = v => ['graves', 'outpost', 'statue'].map(p => v.at(`mountain/${p}/chest`).contents), w = lived({ where: 'mountain', seed: 77 }), was = held(w)
    assert.deepEqual(held(on(w)), was)
    assert.notDeepEqual(held(lived({ where: 'mountain', seed: 78 })), was)
  })
})

describe('each thing', () => {
  // wherever it may be: in a shut chest, in the belly of one that bites, on the ground of any map, in the bag, worn or in hand
  const NAMES = LIFE.mountain.places.flatMap(p => (p.holds && !p.holds.rung ? Object.values(p.holds) : []))
  const have = w => {
    const { lead } = w, there = w.everything()
    const chests = there.filter(e => e.type === 'chest' && !e.opening), lying = there.filter(e => e.type === 'floating_item')
    return [...[...chests, ...lying].map(e => e.contents), ...there.map(e => e.loot), ...lead.inventory.map(i => i.payload), lead.weapon, lead.ranged, lead.wand,
      ...Object.values(lead.gear).flatMap(g => Object.values(g))].map(c => c?.gearType ?? c?.weaponType)
  }
  const once = (w, when) => { const got = have(w); for (const n of NAMES) assert.equal(got.filter(k => k === n).length, 1, `${n}, ${when}`) }

  it('is there once: its chest opened and it not picked up yet, then picked up', () => {
    const w = lived({ where: 'mountain' })
    once(w, 'at the start')
    w.open('mountain/mine/chest')
    assert.ok(w.lying()[0].gearType === 'miser')
    once(w, 'in the air')
    const v = on(w)
    once(v, 'gone on with')
    const ring = v.state.entities.find(e => e.type === 'floating_item')
    assert.deepEqual([ring.contents.gearType, ring.progress, Math.abs(ring.x - 326) + Math.abs(ring.y - 300)], ['miser', 1, 1])
    v.put(ring.x, ring.y).frame()
    assert.deepEqual([v.lying(), v.lead.gear.melee.ring.gearType], [[], 'miser'])
    once(v, 'picked up'); once(on(v), 'picked up, and gone on with')
  })

  it('is there once when the bag had no room for it: it lies where it fell', () => {
    const w = lived({ where: 'mountain' }), { lead } = w
    lead.gear.melee.ring = worn('jackdaw')
    while (lead.inventory.length < lead.maxInventory) lead.inventory.push(itemFromContents({ type: 'weapon', ...weaponContents('dagger') }))
    w.open('mountain/mine/chest').run(1)
    const ring = w.state.entities.find(e => e.contents?.gearType === 'miser')
    w.put(ring.x, ring.y).run(0.5)
    assert.ok(w.state.entities.includes(ring), 'the bag is full')
    const v = on(w), again = v.state.entities.find(e => e.contents?.gearType === 'miser')
    assert.deepEqual([again.x, again.y], [ring.x, ring.y])
    once(v, 'gone on with')
  })

  // the lone statue's chest is one that bites: a roll at rung 3
  it('is there once when it was in a chest that bites: fled from it is shut again, killed it is gone and what it held lies there', () => {
    const w = lived({ where: 'mountain' }), name = 'mountain/statue/chest', { contents } = w.at(name)
    w.open(name)
    assert.ok(w.at(name).type !== 'chest', 'it has got up')
    const v = on(w)
    assert.deepEqual([v.at(name).type, !!v.at(name).opening, v.at(name).contents], ['chest', false, contents])
    v.open(name).kill(name); v.put(414, 247).run(2)
    const u = on(v)
    assert.equal(u.list(name), null)
    assert.deepEqual(u.lying().filter(c => c.type !== 'coins'), [contents])
  })

  it('that lies about lies there again, on whichever map; a ware is not such a thing', () => {
    const w = lived({ where: 'mountain', at: [300, 372] }), lay = (x, y, contents, more) => ({ type: 'floating_item', contents, x, y, px: x * 32 + 16, py: y * 32 + 16, progress: 1, duration: 1, ...more })
    w.state.entities.push(lay(302, 372, { type: 'coins', count: 9 }), lay(303, 372, { type: 'potion', amount: 4 }, { price: { item: 'coins', count: 10 } }))
    w.pocket.kept.outside.push(lay(191, 156, { type: 'lumber', count: 2 }))
    w.pocket.kept.marsh.push(lay(348, 243, { type: 'ammo', ammoKind: 'bolt', count: 5 }))
    const v = on(w), lies = map => v.listOf(map).filter(e => e.type === 'floating_item' && !e.lifeKey).map(e => [e.x, e.y, e.contents])
    assert.deepEqual(lies('mountain'), [[302, 372, { type: 'coins', count: 9 }]])
    assert.deepEqual(lies('outside').filter(([, , c]) => c.weaponType !== 'hatchet'), [[191, 156, { type: 'lumber', count: 2 }]])   // (the new game's own)
    assert.deepEqual(lies('marsh'), [[348, 243, { type: 'ammo', ammoKind: 'bolt', count: 5 }]])
  })
})

describe('a game left at an odd moment', () => {
  it('in the middle of an ebb: the sea is as before it, the party on dry land, and the ebb comes again', () => {
    const w = lived({ where: 'strand' }), tide = TIDE(w), { x0, x1, y0, y1 } = tide.zones[0]
    let at = null
    for (let y = Math.ceil(y0); y <= y1 && !at; y++) for (let x = Math.ceil(x0); x <= x1 && !at; x++) if (open(tide.map, x, y)) at = [x, y]
    w.put(...at)
    for (let n = 0; n < 40 && !tide.turned; n++) tickStrand(w.state, tide, 1 / 30, {})
    assert.ok(tide.turned > 0 && tide.level === 0, 'half run')
    const v = on(w)
    assert.deepEqual([v.pocket.where, TIDE(v).level, TIDE(v).turned, v.lead.x, v.lead.y], ['strand', 0, 0, ...at])
    assert.ok(open(v.state.map, ...at) && due(TIDE(v), ...at))
    assert.ok(tickStrand(v.state, TIDE(v), 1 / 30, {}) && v.state.ebb.to === 1)
  })

  it('in the very frame somebody died: he is dead, and what he left is there once', () => {
    const w = lived({ where: 'mountain', at: [300, 372] })
    const last = w.at('mountain/outpost/louhija-1')
    last.hp = 0
    w.state.entities = w.state.entities.filter(e => e !== last)   // (buried; the next look round has not come yet)
    const v = on(w)
    assert.equal(v.list('mountain/outpost/louhija-1'), null)
  })

  // The leaning stone's fire is at 246,299 and the city's start at 191,154.
  it('on a tile that cannot be stood on any more: the nearest one, else by the last fire, else where all begins', () => {
    const w = lived({ where: 'mountain', at: [234, 446] }), { map } = w.state, H = map.length, W = map[0].length
    const near = (x, y, r) => { for (let b = y - r; b <= y + r; b++) for (let a = x - r; a <= x + r; a++) if (open(map, a, b)) return true; return false }
    let edge = null, deep = null
    for (let y = 60; y < H - 60 && !(edge && deep); y++) for (let x = 60; x < W - 60; x++) {
      if (open(map, x, y)) continue
      if (!edge && near(x, y, 1)) edge = { x, y }
      if (!deep && !near(x, y, 12)) deep = { x, y }
    }
    const v = on(w, life => { life.at = edge })
    assert.ok(open(v.state.map, v.lead.x, v.lead.y) && Math.max(Math.abs(v.lead.x - edge.x), Math.abs(v.lead.y - edge.y)) === 1)
    const u = on(w, life => { life.at = deep; life.fire = 'mountain/stone/fire' })
    assert.deepEqual([u.pocket.where, u.lead.x, u.lead.y], ['mountain', 246, 300])
    const t = on(w, life => { life.at = { x: 9999, y: 3 }; life.fire = null })
    assert.deepEqual([t.pocket.where, t.lead.x, t.lead.y], ['outside', 191, 154])
  })

  it('what lay where a tree stands again lies beside it', () => {
    const w = lived({ where: 'mountain', at: [234, 446] }), { map } = w.state
    let tree = null
    for (let y = 400; y < 446 && !tree; y++) for (let x = 200; x < 260 && !tree; x++) if (!open(map, x, y) && open(map, x, y + 1)) tree = { x, y }
    const v = on(w, life => { life.lies = { mountain: [{ ...tree, contents: { type: 'lumber', count: 2 } }] } })
    const [e] = v.listOf('mountain').filter(e => e.type === 'floating_item')
    assert.ok(open(v.state.map, e.x, e.y) && Math.max(Math.abs(e.x - tree.x), Math.abs(e.y - tree.y)) === 1 && e.px === e.x * 32 + 16)
  })
})

describe('an old record', () => {
  it('and a changed list: who is no more in the list is passed over, who is new is there, who is dead stays dead', () => {
    const w = lived({ where: 'mountain' })
    w.kill('mountain/graves/ghost-1')
    const v = on(w, life => {
      Object.assign(life.gone, { 'mountain/graves/ghost-9': 0, 'mountain/nowhere/chest': 0 })
      life.blue.push('mountain/nowhere/fire'); life.fire = 'mountain/nowhere/fire'
      life.lies = { mountain: [{ x: 234, y: 446, contents: { type: 'weapon', weaponType: 'no such blade' } }, { x: 234, y: 447, contents: { type: 'ring', gearType: 'no such ring' } }] }
    })
    v.run(1)
    assert.deepEqual([v.list('mountain/graves/ghost-1'), v.list('mountain/graves/ghost-2')], [null, 'mountain'])
    assert.deepEqual(v.lying(), [])
    assert.equal(v.fall(), 'You wake by the city, where you began.')
  })

  it('that is none: nothing, and nothing broken', () => assert.deepEqual(readLife(null), { save: null, broken: false }))

  it('that is broken is known as broken, whatever is wrong with it', () => {
    const text = lived({ where: 'mountain' }).kill('mountain/graves/ghost-1').text()
    assert.equal(readLife(text).broken, false)
    const spoil = change => { const r = JSON.parse(text); change(r, r.life); return JSON.stringify(r) }
    const BAD = {
      'cut short': text.slice(0, -20), 'empty': '', 'nothing': 'null', 'a list': '[]', 'a word': '"x"',
      'no life': spoil(r => { delete r.life }), 'another version': spoil((r, l) => { l.version = 2 }), 'no adventure in it': spoil(r => { delete r.progress }),
      'the hour': spoil(r => { r.clock = 'noon' }), 'the body': spoil(r => { r.body.inventory = 7 }), 'no body': spoil(r => { r.body = 3 }),
      'the seed': spoil((r, l) => { l.seed = 'x' }), 'the map': spoil((r, l) => { l.where = 'moon' }), 'the tile': spoil((r, l) => { l.at = { x: 'a', y: 1 } }),
      'the day': spoil((r, l) => { l.day = -1 }), 'the sea': spoil((r, l) => { l.sea = 6 }), 'the fire': spoil((r, l) => { l.fire = 4 }),
      'the blue ones': spoil((r, l) => { l.blue = 'all' }), 'the gone': spoil((r, l) => { l.gone = 7 }), 'one gone': spoil((r, l) => { l.gone['mountain/mine/chest'] = 'yes' }),
      'what lies': spoil((r, l) => { l.lies = [] }), 'one that lies': spoil((r, l) => { l.lies = { mountain: [{ x: 1 }] } }), 'where it lies': spoil((r, l) => { l.lies = { moon: [] } }),
    }
    for (const [what, bad] of Object.entries(BAD)) assert.deepEqual(readLife(bad), { save: null, broken: true }, what)
  })
})

describe('a save', () => {
  const WON = {
    'a fire stood by': w => w.standBy('mountain/stone/fire'),
    'a camp\'s last foe dead': w => w.kill('mountain/graves/ghost-2'),
    'a chest emptied': w => w.open('mountain/graves/chest'),
    'an ebb run': w => w.ebb(1).frame(),
    'a guardian beaten': w => w.kill('mountain/bowl/pohjanvahti-1'),
  }
  for (const [what, win] of Object.entries(WON)) it(`is asked for by ${what}, once`, () => {
    const w = lived({ where: 'mountain', at: [234, 440] })
    w.kill('mountain/graves/ghost-1').run(1); w.life.asked = false; w.run(1)
    assert.equal(w.life.asked, false, 'nothing won, nothing asked')
    win(w); w.frame()   // (a chest is seen to be open in the frame after)
    assert.equal(w.life.asked, true)
    w.life.asked = false; w.run(1)
    assert.equal(w.life.asked, false)
  })

  it('is due at once when it is asked for, but no sooner than a second after the last, and every 20 s of its own accord', () => {
    const { life } = lived(), at = []
    const pass = (seconds, asks = () => {}) => { at.length = 0; for (let n = 1; n <= seconds * 4; n++) { asks(n / 4); if (saveDue(life, 0.25)) at.push(n / 4) } return [...at] }
    assert.deepEqual(pass(60), [20, 40, 60])
    assert.deepEqual(pass(10, t => { if (t === 5) askSave(life) }), [5])
    assert.deepEqual(pass(10, () => askSave(life)), [0.25, 1.25, 2.25, 3.25, 4.25, 5.25, 6.25, 7.25, 8.25, 9.25])
    life.off = true
    assert.deepEqual(pass(60, () => askSave(life)), [])
  })
})

// What game.js does with it, run out of its own text; the page, the pictures and the disk left out, and the land not
// built anew each time (kaleva-stored.test.js has openKaleva).
describe('in the game', () => {
  const none = () => {}
  let G, world, screens, disk
  const start = async (kept = null) => {
    screens = []; disk = { text: kept, aside: null, writes: 0, full: false, shut: 0, locked: false }   // (`shut`: so many times it cannot be read)
    world = {
      state: null, runMode: 'wilds', bench: null, wildsWorld: null, npcDirty: false, activeSave: null, pocketRun: null, kalevaBuilt: null, kalevaSaved: null, kalevaText: null, kalevaRefused: false,
      meta: getInitialMeta(), rulesets: {}, structures: {}, renderer: null, location: { search: '' }, wildsFog: true, arriveOnMap: none, enterWilds: none, updateHUD: none, console: { warn: none },
      beginning: false, kalevaLoad: null, wildsSprites: true, startKalevaLoad: () => (world.kalevaLoad = { alive: () => world.alive() }), alive: () => true, dropKalevaLoad: none,
      nextFrame: async () => {}, kalevaLand: null, openKaleva: async ({ sea, alive }) => (alive() ? land(sea) : null),
      menu: { setSubtitle: none, hide: none, showPause: o => screens.push(o), showChoice: o => screens.push(o) }, setPhase: none, resumeGame: none, goTitle: none, openSound: none, openControls: none, coarsePointer: () => false,
      keys: {}, pulses: null, clearPulses: none, PHASE: { PLAYING: 1, PAUSED: 2 },
      window: { saveAPI: {
        loadKaleva: async () => { if (disk.shut-- > 0) throw new Error('EBUSY'); return disk.text },
        saveKaleva: async text => { if (disk.full) throw new Error('ENOSPC'); disk.text = text; disk.writes++ },
        asideKaleva: async () => { if (disk.locked) throw new Error('EBUSY'); disk.aside = disk.text; disk.text = null },
      } },
    }
    G = await gameParts(['beginRun', 'keepKaleva', 'pauseGame', 'persistRun', 'nextCheat'], world, {
      saveFrame: ['delta', '  // The Kalevanlinna map is written down when', '  // Hit flashes fade out over their HIT_LIFE'],
      struckFrame: ['', '  // Flush NPC deaths and wrath.', '  if (pendingDrops.length)'],
    })
  }
  const begin = async (...more) => { await G.beginRun(KALEVA_DEPTH, 'pocket', ...more); return world.pocketRun.life }
  const toasts = () => world.state.feedback.toasts

  it('the map goes on with what is kept, and begins anew when there is nothing', async () => {
    await start(lived({ where: 'mountain' }).kill('mountain/graves/ghost-1').put(234, 446).ebb(1).text())
    let life = await begin()
    assert.equal(world.pocketRun.regions.strand.tide.level, 1)
    assert.deepEqual([world.pocketRun.where, world.state.player.x, world.state.player.y, 'mountain/graves/ghost-1' in life.record.gone], ['mountain', 234, 446, true])
    assert.deepEqual(world.state.signs, [], 'the signs of the outside are not read in here')
    await start()
    life = await begin()
    assert.deepEqual([world.pocketRun.where, world.state.player.x, world.state.player.y, life.record.gone], ['outside', 191, 154, {}])
    assert.ok(world.state.signs.length > 0)
  })

  it('a broken record is put aside and a new game begun, which is said, and kept', async () => {
    await start('{"half":')
    const life = await begin()
    assert.deepEqual([disk.aside, disk.text, life.record.gone], ['{"half":', null, {}])
    assert.deepEqual(toasts(), [{ title: 'Your saved game was damaged.', lines: ['It has been put aside, and a new one begun.'] }])
    G.pauseGame(); await null
    assert.deepEqual([readLife(disk.text).save.life.gone, disk.aside], [{}, '{"half":'])
  })

  const played = () => lived({ where: 'mountain' }).kill('mountain/graves/ghost-1').text()
  it('a record that cannot be read for a moment is read again', async () => {
    await start(played())
    disk.shut = 2
    const life = await begin()
    assert.deepEqual([Object.keys(life.record.gone), disk.aside, toasts()], [['mountain/graves/ghost-1'], null, []])
  })

  // nothing is written over what may be a good save, and nothing is moved away
  const SHUT = [{ title: 'Your saved game cannot be read.', lines: ['It stays as it is, and nothing of this new one is saved.', 'Quit to the title and open the map again to try once more.'] }]
  for (const [what, text, trouble, over] of [['that cannot be read at all', played, { shut: 1000 }, { shut: 0 }], ['that is broken and cannot be put aside', () => '{"half":', { locked: true }, { locked: false }]]) {
    it(`a record ${what} stays as it is: a new game is played and not saved, which is said, and the next visit tries again`, async () => {
      const old = text()
      await start(old)
      Object.assign(disk, trouble)
      const life = await begin()
      G.persistRun(); G.saveFrame(30); G.keepKaleva(); G.pauseGame(); await null
      assert.deepEqual([life.record.gone, disk.text === old, disk.writes, disk.aside, toasts()], [{}, true, 0, null, SHUT])
      Object.assign(disk, over)
      const again = await begin()
      G.pauseGame(); await null
      assert.deepEqual([again.record.gone, disk.writes], [readLife(old).save?.life.gone ?? {}, 1])
      assert.ok(!toasts().some(t => t.title === SHUT[0].title))
    })
    it(`Start over puts a new game in the place of one ${what}`, async () => {
      await start(text())
      Object.assign(disk, trouble)
      await begin()
      G.pauseGame(); screens.at(-1).onRestart()
      await screens.at(-1).buttons[0].onSelect(); await null
      assert.deepEqual([readLife(disk.text).save.life.gone, disk.writes, toasts()], [{}, 1, []])
    })
  }

  it('writes at a pause, and whenever a save is due', async () => {
    await start()
    const life = await begin()
    G.saveFrame(1); assert.equal(disk.writes, 0)
    world.npcDirty = true; G.struckFrame()
    assert.deepEqual([life.asked, world.npcDirty], [false, false], 'an animal struck is nothing to keep')
    G.persistRun(); assert.equal(disk.writes, 0)   // (asked, not written: no frame waits for it)
    G.saveFrame(1); await null
    assert.equal(disk.writes, 1)
    G.pauseGame(); await null
    assert.equal(disk.writes, 2)
    assert.equal(readLife(disk.text).save.life.seed, life.record.seed)
  })

  it('what cannot be kept is said once a visit, and is gone on with as long as the game is open', async () => {
    await start()
    const life = await begin(), ghost = world.pocketRun.kept.mountain.find(e => e.lifeKey === 'mountain/graves/ghost-1')
    disk.full = true
    world.pocketRun.kept.mountain = world.pocketRun.kept.mountain.filter(e => e !== ghost)
    G.keepKaleva(); await new Promise(r => setTimeout(r)); G.keepKaleva(); await new Promise(r => setTimeout(r))
    const said = [{ title: 'This game cannot be kept here.', lines: ['You can play on. It is forgotten when you close it.'] }]
    assert.deepEqual(toasts(), said)
    const again = await begin()
    assert.ok(again !== life && 'mountain/graves/ghost-1' in again.record.gone)
    // (the first time it may have been said at a pause from which the player left, and not have been seen)
    G.pauseGame(); await new Promise(r => setTimeout(r)); G.pauseGame(); await new Promise(r => setTimeout(r))
    assert.deepEqual(toasts(), said)
  })

  it('Start over asks first, begins on the harmless answer, and then the new game stands in the old one\'s place', async () => {
    const old = lived({ where: 'mountain' }).kill('mountain/graves/ghost-1').text()
    await start(old)
    await begin()
    G.pauseGame()
    const pause = screens.at(-1)
    assert.equal(pause.restartLabel, 'Start over')
    pause.onRestart()
    const ask = screens.at(-1)
    assert.deepEqual([ask.title, ask.lines, ask.buttons.map(b => b.label), ask.selected], ['Start over?', ['Everything won on this map is lost.'], ['Start over', 'Keep playing'], 1])
    // thought better of while the map is still being built: the old game is as it was
    world.alive = () => false
    await ask.buttons[0].onSelect()
    assert.ok('mountain/graves/ghost-1' in world.pocketRun.life.record.gone && 'mountain/graves/ghost-1' in readLife(disk.text).save.life.gone)
    world.alive = () => true
    await ask.buttons[0].onSelect(); await null
    assert.deepEqual([world.pocketRun.life.record.gone, readLife(disk.text).save.life.gone, world.pocketRun.where], [{}, {}, 'outside'])
  })

  it('with ?life=off nobody is there, nothing is read and nothing written, and Restart is Restart', async () => {
    const old = lived({ where: 'mountain' }).kill('mountain/graves/ghost-1').ebb(1).text()
    await start(old)
    world.location.search = '?life=off'
    assert.equal(await begin(), null)
    assert.deepEqual([world.pocketRun.regions.strand.tide.level, world.pocketRun.where], [0, 'outside'])
    G.persistRun(); G.saveFrame(30); G.keepKaleva(); G.pauseGame(); await null
    assert.deepEqual([disk.text, disk.writes, screens.at(-1).restartLabel ?? 'Restart', world.state.entities.length], [old, 0, 'Restart', 0])
  })

  it('the cheat next leads from place to place; the game is written down once before it and not after, and that is said once', async () => {
    await start()
    const life = await begin(), stands = () => [world.pocketRun.where, world.state.player.x, world.state.player.y, world.state.feedback.banner.text]
    G.nextCheat(); await null
    assert.deepEqual(stands(), ['mountain', 234, 446, 'The first fire'])
    assert.deepEqual(world.state.signs, [], 'the signs of the outside are not read in here')
    assert.deepEqual(readLife(disk.text).save.life.where, 'outside', 'what is kept is from before it')
    G.nextCheat(); life.asked = true
    G.persistRun(); G.saveFrame(30); G.keepKaleva(); G.pauseGame(); await null
    assert.deepEqual([stands(), disk.writes], [['mountain', 247, 302, 'The leaning stone'], 1])
    assert.deepEqual(toasts(), [{ title: 'From here on nothing is saved.', lines: ['Your save is as it was.', 'Quit to the title and open the map again to go on with it.'] }])
    // and that is so
    const again = await begin()
    assert.deepEqual([world.pocketRun.where, world.state.player.x, world.state.player.y, again.off], ['outside', 191, 154, false])
  })

  it('the Wilds\' own save is another: this map neither reads nor writes it, and a run in the Wilds writes none of this', async () => {
    await start()
    await begin()   // (its saveAPI knows the three of this map alone: anything else asked of it throws)
    G.persistRun(); G.saveFrame(1); await null
    assert.equal(disk.writes, 1)
    world.runMode = 'wilds'
    G.keepKaleva(); G.saveFrame(30); await null
    assert.equal(disk.writes, 1)
  })
})
