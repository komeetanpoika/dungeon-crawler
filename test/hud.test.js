import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { updateHUD, armorPips } from '../renderer/render/hud.js'
import { makeWornContents } from '../renderer/systems/entities.js'
import { gearWearing } from './helpers/garb.js'

function fakeDom() {
  const nodes = {}
  globalThis.document = { getElementById: (id) => (nodes[id] ??= { textContent: '', style: {}, dataset: {}, innerHTML: '' }) }
  return nodes
}

function state(playerOver = {}) {
  return {
    level: 1, log: ['hi'],
    player: {
      hp: 10, maxHp: 10, stamina: 100, maxStamina: 100, inventory: [], weapon: null, ranged: null, wand: null,
      ammo: { arrow: 0, bolt: 0, stone: 0 }, attackMode: 'melee',
      gear: gearWearing('ranger', 'robe'),
      ...playerOver,
    },
  }
}

describe('armor shields after the hearts', () => {
  const shields = nodes => [...nodes['hud-hearts'].innerHTML.matchAll(/data-armor="(\w+)"/g)].map(m => m[1])
  const worn = key => { const { type, ...p } = makeWornContents(key); return p }
  it('one shield for every two points, the odd one a half', () => {
    assert.deepEqual([...armorPips(7, 7).matchAll(/data-armor="(\w+)"/g)].map(m => m[1]), ['full', 'full', 'full', 'half'])
    assert.deepEqual([...armorPips(7, 4).matchAll(/data-armor="(\w+)"/g)].map(m => m[1]), ['full', 'full', 'empty', 'empty'])
    assert.deepEqual([...armorPips(4, 1).matchAll(/data-armor="(\w+)"/g)].map(m => m[1]), ['half', 'empty'])
    assert.equal(armorPips(0, 0), '')
  })
  it('a hero with no armor has hearts and nothing else', () => {
    const nodes = fakeDom()
    updateHUD(state())
    assert.deepEqual(shields(nodes), [])
  })
  it('shows the armor of the character being played, less its dents', () => {
    const nodes = fakeDom()
    const s = state()
    s.player.gear.melee.armor = worn('plate'); s.player.gear.melee.head = worn('helm')   // 7
    updateHUD(s)
    assert.deepEqual(shields(nodes), ['full', 'full', 'full', 'half'])
    s.player.dents = 3
    updateHUD(s)
    assert.deepEqual(shields(nodes), ['full', 'full', 'empty', 'empty'])
    s.player.attackMode = 'magic'
    updateHUD(s)
    assert.deepEqual(shields(nodes), [])
    // the hearts are still five, whatever is worn
    assert.equal([...nodes['hud-hearts'].innerHTML.matchAll(/data-state="(\w+)"/g)].length, 5)
  })
})

describe('updateHUD hearts', () => {
  const hearts = nodes => [...nodes['hud-hearts'].innerHTML.matchAll(/data-state="(\w+)"/g)].map(m => m[1])
  it('renders maxHp/2 hearts, half a heart per hitpoint', () => {
    const nodes = fakeDom()
    updateHUD(state({ hp: 7, maxHp: 10 }))
    assert.deepEqual(hearts(nodes), ['full', 'full', 'full', 'half', 'empty'])
  })
  it('full and empty extremes', () => {
    const nodes = fakeDom()
    updateHUD(state({ hp: 10, maxHp: 10 }))
    assert.deepEqual(hearts(nodes), ['full', 'full', 'full', 'full', 'full'])
    updateHUD(state({ hp: 0, maxHp: 10 }))
    assert.deepEqual(hearts(nodes), ['empty', 'empty', 'empty', 'empty', 'empty'])
  })
})

describe('updateHUD offhand slot', () => {
  it('shows the pointed consumable with its count and publishes the badge attribute', () => {
    const nodes = fakeDom()
    updateHUD(state({ inventory: [{ kind: 'potion', emoji: '🧪', stackable: true, count: 3 }] }))
    assert.match(nodes['hud-offhand'].innerHTML, /assets\/tiles\/.*\.png/)
    assert.match(nodes['hud-offhand'].innerHTML, /×3/)
    assert.equal(nodes['hud-offhand'].dataset.offhand, 'consumable')
  })
  it('an empty stack renders the pointed kind dimmed, no count, badge cleared', () => {
    const nodes = fakeDom()
    updateHUD(state())
    assert.match(nodes['hud-offhand'].innerHTML, /hud-icon-empty/)
    assert.doesNotMatch(nodes['hud-offhand'].innerHTML, /hud-count/)
    assert.equal(nodes['hud-offhand'].dataset.offhand, '')
  })
  it('an empty offhand renders the dimmed potion silhouette', () => {
    const nodes = fakeDom()
    const s = state(); s.player.gear.melee.off = null
    updateHUD(s)
    assert.match(nodes['hud-offhand'].innerHTML, /hud-icon-empty/)
    assert.equal(nodes['hud-offhand'].dataset.offhand, '')
  })
  it('follows the active loadout', () => {
    const nodes = fakeDom()
    const s = state({ inventory: [{ kind: 'mushroom', emoji: '🍄', stackable: true, count: 1 }], attackMode: 'magic' })
    s.player.gear.magic.off = { kind: 'consumable', item: 'mushroom' }
    updateHUD(s)
    assert.match(nodes['hud-offhand'].innerHTML, /ow_mushroom/)
  })
  it('shows a shield with no count, dimmed when it cannot be raised', () => {
    const nodes = fakeDom()
    const s = state({ stamina: 100 })
    s.player.gear.melee.off = { kind: 'shield', weaponType: 'buckler', name: 'Buckler', blockCost: 8 }
    updateHUD(s)
    assert.match(nodes['hud-offhand'].innerHTML, /tile_0102/)
    assert.doesNotMatch(nodes['hud-offhand'].innerHTML, /hud-count|hud-icon-empty/)
    assert.equal(nodes['hud-offhand'].dataset.offhand, 'shield')
    s.player.stamina = 3
    updateHUD(s)
    assert.match(nodes['hud-offhand'].innerHTML, /hud-icon-empty/)
    assert.equal(nodes['hud-offhand'].dataset.offhand, '')
    s.player.stamina = 100; s.player.shieldDropT = 0.5
    updateHUD(s)
    assert.match(nodes['hud-offhand'].innerHTML, /hud-icon-empty/)
  })
  it('shows an offhand wand dimmed below its tap cost, and a blade never dimmed', () => {
    const nodes = fakeDom()
    const s = state({ attackMode: 'magic', stamina: 5 })
    s.player.gear.magic.off = { kind: 'wand', weaponType: 'sparkwand', name: 'Spark Wand', spell: 'spark' }
    updateHUD(s)
    assert.match(nodes['hud-offhand'].innerHTML, /hud-icon-empty/)
    assert.equal(nodes['hud-offhand'].dataset.offhand, '')
    const t = fakeDom()
    const u = state({ stamina: 0 })
    u.player.gear.melee.off = { kind: 'weapon', weaponType: 'dagger', name: 'Dagger', damage: 1 }
    updateHUD(u)
    assert.match(t['hud-offhand'].innerHTML, /tile_0103/)
    assert.doesNotMatch(t['hud-offhand'].innerHTML, /hud-icon-empty/)
    assert.equal(t['hud-offhand'].dataset.offhand, 'weapon')
  })
})

describe('updateHUD tool slot', () => {
  // #hud-ammo is the shared "tool" slot: which hand it shows follows the
  // stance (magic -> wand, ranged/melee -> bow), not merely what's carried.
  const bow = { weaponType: 'shortbow', name: 'Shortbow', ammoKind: 'arrow' }
  const wand = { weaponType: 'sparkwand', name: 'Spark Wand' }

  it('stays hidden in ranged/melee stance with no bow in hand', () => {
    const nodes = fakeDom()
    updateHUD(state({ attackMode: 'melee' }))
    assert.equal(nodes['hud-ammo'].hidden, true)
    updateHUD(state({ attackMode: 'ranged' }))
    assert.equal(nodes['hud-ammo'].hidden, true)
  })
  it('stays hidden in magic stance with no wand in hand', () => {
    const nodes = fakeDom()
    updateHUD(state({ attackMode: 'magic', wand: null }))
    assert.equal(nodes['hud-ammo'].hidden, true)
  })
  it('shows the bow with the pooled ammo count in ranged stance', () => {
    const nodes = fakeDom()
    updateHUD(state({ ranged: bow, ammo: { arrow: 9, bolt: 0, stone: 0 }, attackMode: 'ranged' }))
    assert.equal(nodes['hud-ammo'].hidden, false)
    assert.match(nodes['hud-ammo'].innerHTML, /assets\/tiles\/weapon_shortbow\.png/)
    assert.match(nodes['hud-ammo'].innerHTML, /×9/)
    assert.doesNotMatch(nodes['hud-ammo'].innerHTML, /hud-icon-empty/)
    assert.equal(nodes['hud-ammo'].dataset.active, '1')
  })
  it('dims the bow icon when its ammo pool is empty', () => {
    const nodes = fakeDom()
    updateHUD(state({ ranged: bow, ammo: { arrow: 0, bolt: 0, stone: 0 }, attackMode: 'ranged' }))
    assert.match(nodes['hud-ammo'].innerHTML, /hud-icon-empty/)
    assert.match(nodes['hud-ammo'].innerHTML, /×0/)
  })
  it('still shows the bow in melee stance, but not flagged active', () => {
    const nodes = fakeDom()
    updateHUD(state({ ranged: bow, ammo: { arrow: 9, bolt: 0, stone: 0 }, attackMode: 'melee' }))
    assert.equal(nodes['hud-ammo'].hidden, false)
    assert.equal(nodes['hud-ammo'].dataset.active, '')
  })
  it('shows the wand with no count in magic stance, active, dimmed below the tap cost', () => {
    const nodes = fakeDom()
    updateHUD(state({ wand, stamina: 100, attackMode: 'magic' }))
    assert.equal(nodes['hud-ammo'].hidden, false)
    assert.match(nodes['hud-ammo'].innerHTML, /assets\/tiles\/tile_0130\.png/)
    assert.doesNotMatch(nodes['hud-ammo'].innerHTML, /hud-count/)
    assert.doesNotMatch(nodes['hud-ammo'].innerHTML, /hud-icon-empty/)
    assert.equal(nodes['hud-ammo'].dataset.active, '1')
    // Spark Wand taps at 8 stamina (SPELLS.spark.cost.tap) — below that, dim.
    updateHUD(state({ wand, stamina: 1, attackMode: 'magic' }))
    assert.match(nodes['hud-ammo'].innerHTML, /hud-icon-empty/)
  })
})

describe('updateHUD stamina bar', () => {
  it('fills proportionally', () => {
    const nodes = fakeDom()
    updateHUD(state({ stamina: 45, maxStamina: 100 }))
    assert.equal(nodes['hud-stamina-fill'].style.width, '45%')
  })
  it('flags the refusal flash while staminaRefusedT is live', () => {
    const nodes = fakeDom()
    updateHUD(state({ staminaRefusedT: 0.3 }))
    assert.equal(nodes['hud-stamina'].dataset.refused, '1')
    updateHUD(state({ staminaRefusedT: 0 }))
    assert.equal(nodes['hud-stamina'].dataset.refused, '')
  })
})

describe('updateHUD DOM churn', () => {
  // innerHTML setters counted per element: the HUD runs every frame, and a
  // rewrite re-parses markup and re-lays out the overlay even when identical.
  function countingDom() {
    const nodes = {}, writes = {}
    globalThis.document = { getElementById: (id) => (nodes[id] ??= {
      textContent: '', style: {}, dataset: {}, _html: '',
      get innerHTML() { return this._html }, set innerHTML(v) { this._html = v; writes[id] = (writes[id] ?? 0) + 1 },
    }) }
    return { nodes, writes }
  }
  it('writes each slot once for an unchanged state', () => {
    const { writes } = countingDom()
    const s = state({ hp: 7, inventory: [{ kind: 'potion', emoji: '🧪', stackable: true, count: 3 }],
      ranged: { weaponType: 'shortbow', name: 'Shortbow', ammoKind: 'arrow' },
      ammo: { arrow: 9, bolt: 0, stone: 0 }, attackMode: 'ranged' })
    updateHUD(s); updateHUD(s); updateHUD(s)
    assert.deepEqual(writes, { 'hud-hearts': 1, 'hud-offhand': 1, 'hud-ammo': 1 })
  })
  it('rewrites only the slot whose state changed', () => {
    const { writes, nodes } = countingDom()
    const s = state({ hp: 7 })
    updateHUD(s)
    s.player.hp = 5
    updateHUD(s)
    assert.equal(writes['hud-hearts'], 2)
    assert.equal(writes['hud-offhand'], 1)
    assert.match(nodes['hud-hearts'].innerHTML, /half/)
  })
})

describe('updateHUD purse', () => {
  it('shows no purse to a hero who never had coin', () => {
    const nodes = fakeDom()
    updateHUD(state())
    assert.equal(nodes['hud-purse'].hidden, true)
    assert.equal(nodes['hud-purse'].innerHTML, '')
  })

  it('shows the coin and the count, an empty purse too', () => {
    const nodes = fakeDom()
    updateHUD(state({ coins: 37 }))
    assert.equal(nodes['hud-purse'].hidden, false)
    assert.match(nodes['hud-purse'].innerHTML, /item_coin\.png/)
    assert.match(nodes['hud-purse'].innerHTML, /<span>37<\/span>/)
    updateHUD(state({ coins: 0 }))
    assert.equal(nodes['hud-purse'].hidden, false)
    assert.match(nodes['hud-purse'].innerHTML, /<span>0<\/span>/)
  })
})

describe('the party row', () => {
  it('one entry per follower with half-size hearts, nothing alone', async () => {
    const { makeParty, joinMember } = await import('../renderer/systems/party.js')
    const { mkHero, mkState } = await import('./helpers/hero-state.js')
    const { partyRowHtml } = await import('../renderer/render/hud.js')
    const s = mkState(mkHero({ maxHp: 10, hp: 10 }))
    assert.equal(partyRowHtml(s), '')
    s.party = makeParty(s.player)
    assert.equal(partyRowHtml(s), '')
    const archer = joinMember(s, 'ranged'); joinMember(s, 'magic')
    archer.hp = 5
    const html = partyRowHtml(s)
    assert.equal((html.match(/class="hud-member"/g) ?? []).length, 2)
    assert.ok(html.indexOf('data-member="ranged"') < html.indexOf('data-member="magic"'))
    const first = html.split('</span>')[0]
    assert.equal((first.match(/width="9"/g) ?? []).length, 5)
    assert.deepEqual([...first.matchAll(/data-state="(\w+)"/g)].map(m => m[1]), ['full', 'full', 'half', 'empty', 'empty'])
    const nodes = fakeDom()
    updateHUD(s)
    assert.ok(nodes['hud-party'].innerHTML.includes('data-member="ranged"'))
  })

  it('a fainted follower\'s row is greyed and tipped', async () => {
    const { makeParty, joinMember } = await import('../renderer/systems/party.js')
    const { mkHero, mkState } = await import('./helpers/hero-state.js')
    const { partyRowHtml } = await import('../renderer/render/hud.js')
    const s = mkState(mkHero({ maxHp: 10, hp: 10 }))
    s.party = makeParty(s.player)
    const archer = joinMember(s, 'ranged'); joinMember(s, 'magic')
    assert.ok(!partyRowHtml(s).includes('fainted'))
    archer.hp = 0; archer.fainted = true
    const html = partyRowHtml(s)
    assert.equal((html.match(/class="hud-member fainted"/g) ?? []).length, 1)
    assert.equal((html.match(/class="hud-member"/g) ?? []).length, 1)
  })
})
