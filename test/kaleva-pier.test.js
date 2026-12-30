// Iku-Turso at the long pier of the Kalevanlinna map's strand: he rises beside whoever walks the planks, takes four and
// goes down again (systems/monsters/lurker.js, the Wilds' own); what the party says of him, and what he leaves when he is
// dead (renderer/pocket/life-ends.js tickEnd); and the whirl off the pier, that goes down with him (kaleva-shore.js).
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { land, lived, ready } from './helpers/life.js'
import { heroHookSpies } from './helpers/hero-state.js'
import { recordingCtx } from './helpers/recording-ctx.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { resolveCharge } from '../renderer/systems/melee.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { isWalkable, weaponContents } from '../renderer/systems/entities.js'
import { drawShore } from '../renderer/render/shore.js'
import { entriesOf } from '../renderer/pocket/life-list.js'
import { deckOf } from '../renderer/pocket/plan-strand.js'

before(ready)
const TURSO = 'strand/pier/ikuturso-1', END = [207, 352], BANK = [192, 352], AWAY = [297, 277]   // (on the bay's floor)
const THICK = 'The water here is thick with salt. Something out there is grinding.', LETS_GO = 'He lets go. Something bright rolls up onto the planks.'
const lairs = () => entriesOf('strand').find(e => e.name === TURSO).lairs
const on = w => lived({ text: w.text() })   // gone on with
const said = w => w.state.feedback.bubble?.text ?? null
const hush = w => { w.state.feedback.bubble = null; return w }
const blade = () => itemFromContents({ type: 'weapon', ...weaponContents('hatchet') })

// The party on `at`, with a hatchet in the lead's hand and nothing in its bag. (After the fourth ebb, whoever comes to the
// pier's end sets off the fifth: it has run its course.)
function pier(at = END, sea = 5) {
  const w = lived({ where: 'strand', at, clock: 200, sea })
  w.lead.weapon = blade()
  w.lead.inventory = []
  if (sea < 5) do w.frame(); while (w.state.ebb)
  return w
}
const turso = w => w.at(TURSO), state = w => turso(w)?.lurk?.state
// until he is up, for at most so long; whether he came
function rises(w, seconds = 4) {
  for (const end = w.t + seconds; w.t < end && state(w) !== 'up';) w.frame()
  return state(w) === 'up'
}
// one stroke his way; what he has left
function strike(w, hero = w.lead) {
  const e = turso(w), dx = e.x - hero.x, dy = e.y - hero.y
  hero.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : dy > 0 ? 'south' : 'north'
  heroSwing(w.state, hero, resolveCharge('hatchet', 0), null, heroHookSpies().hooks)
  return turso(w)?.hp ?? 0
}
const slay = w => { w.kill(TURSO); return w }
const lies = w => w.everything().filter(e => e.type === 'floating_item' && e.contents.type === 'sampo_sea').map(e => [e.x, e.y])
const bagged = w => w.lead.inventory.filter(i => i.kind === 'sampo_sea').length

describe('Iku-Turso', () => {
  it('rises beside whoever walks the planks', () => {
    for (const sea of [4, 5]) for (const [at, up] of [[[207, 352], [208, 352]], [[206, 351], [206, 350]], [[206, 353], [206, 354]], [[202, 351], [202, 350]], [[202, 353], [202, 354]]]) {
      assert.ok(lairs().some(([x, y]) => x === up[0] && y === up[1]))
      const w = pier(at, sea)
      assert.ok(rises(w), `${at} after ebb ${sea}`)
      assert.deepEqual([turso(w).x, turso(w).y], up, `${at} after ebb ${sea}`)
    }
  })

  it('and nowhere else: not by the bank, nor for anybody on the ground the ebbs have bared', () => {
    for (const sea of [4, 5]) for (const at of [BANK, [196, 351], [199, 352]]) assert.ok(!rises(pier(at, sea), 5), `${at} after ebb ${sea}`)
    const deck = new Set(deckOf().map(([x, y]) => `${x},${y}`))
    for (const sea of [4, 5]) {
      const { map } = land(sea).regions.strand
      for (const [x, y] of lairs()) for (let v = y - 2; v <= y + 2; v++) for (let u = x - 2; u <= x + 2; u++) if (isWalkable(map[v][u].tile, map[v][u])) assert.ok(deck.has(`${u},${v}`), `${u},${v} after ebb ${sea}`)
    }
  })

  it('bites who stays beside him, and nobody two steps back', () => {
    for (const [back, bitten] of [[0, true], [2, false]]) {
      const w = pier()
      assert.ok(rises(w))
      w.put(END[0] - back, END[1])
      while (state(w) === 'up') w.frame()
      assert.equal(w.cue('drag') > 0, bitten, `${back} steps back`)   // (the Warrior's steel takes it, but he is thrown)
    }
  })

  it('goes down after four, and is beaten in three risings', () => {
    const w = pier(), left = []
    for (let n = 0; n < 3; n++) {
      assert.ok(rises(w.put(...END)), `rising ${n + 1}`)
      for (let k = 0; k < 9 && turso(w)?.hp > 0 && state(w) === 'up'; k++) left.push(strike(w))
      if (turso(w).hp > 0) assert.equal(strike(w), left.at(-1), 'nothing meets him on his way down')
      w.run(0.8)
    }
    assert.deepEqual([left.filter(hp => hp % 4 === 0), left.at(-1), w.list(TURSO)], [[8, 4, 0], 0, null])
    assert.ok(TURSO in w.life.record.gone)
  })

  it('a helper\'s blade leaves him alone', () => {
    const w = pier()
    assert.ok(rises(w))
    for (const helper of w.party.filter(b => b !== w.lead)) { helper.weapon = blade(); assert.equal(strike(w, helper), 12) }
  })

  it('left or fallen before that, he is whole', () => {
    const hurt = () => { const w = pier(); assert.ok(rises(w)); assert.ok(strike(w) < 12); return w }
    const whole = (w, how) => assert.deepEqual([turso(w).hp, turso(w).maxHp, w.names().filter(n => n === TURSO).length], [12, 12, 1], how)
    whole(hurt().put(...AWAY).run(1), 'away')
    whole(hurt().walkOut().run(0.2), 'off the map')
    const w = hurt()
    w.fall()
    whole(w.run(0.2), 'fallen')
    whole(on(hurt()), 'gone on with')
    const v = on(hurt()).walkIn('strand').put(...END)
    assert.ok(rises(v), 'and there he is again')
  })
})

describe('what the party says of him', () => {
  it('that the water is thick with salt, within ten tiles of the pier, once a visit', () => {
    const w = pier([181, 352]).run(0.2)
    assert.equal(said(w), null)
    assert.equal(said(w.put(182, 352).run(0.2)), THICK)
    assert.equal(said(hush(w).run(2)), null)
    w.walkOut().walkIn('strand').put(...BANK)
    assert.equal(said(hush(w).run(0.2)), THICK)
  })
})

describe('what he leaves', () => {
  it('the wheel, at the end of the pier', () => {
    const w = slay(pier(BANK))
    assert.deepEqual([lies(w), said(w), w.cue('key-pickup')], [[END], LETS_GO, 1])
  })
  it('picked up once, and never laid again', () => {
    let w = slay(pier())
    w.run(0.2).put(...BANK).run(1)
    for (let n = 0; n < 2; n++, w = on(w).run(0.5)) assert.deepEqual([lies(w), bagged(w)], [[], 1])
    assert.notEqual(said(w), LETS_GO)
  })
  it('it lies there while the bag is full, in a game gone on with too', () => {
    const w = pier()
    w.lead.inventory = Array.from({ length: w.lead.maxInventory }, blade)
    slay(w).run(0.5)
    assert.deepEqual([lies(w), bagged(w)], [[END], 0])
    const v = on(w).run(0.5)
    assert.deepEqual([lies(v), bagged(v)], [[END], 0])
    v.lead.inventory.length--
    v.walkIn('strand').put(...END).run(0.2)
    assert.deepEqual([lies(v), bagged(v)], [[], 1])
  })
  it('dropped somewhere else, it lies there until somebody looks at the pier\'s end, and then here and nowhere else', () => {
    const w = slay(pier()).run(0.2)
    w.lead.inventory = []
    w.state.entities.push(...w.life.build([{ kind: 'floating_pickup', contents: { type: 'sampo_sea', count: 1 }, x: AWAY[0], y: AWAY[1] }], w.state.map))
    w.put(...BANK)
    assert.deepEqual([lies(w.run(0.5)), lies(on(w).run(0.5))], [[AWAY], [AWAY]])
    w.put(END[0] - 10, END[1])   // (out on the pier)
    assert.deepEqual([lies(w.run(0.5)), lies(on(w).run(0.5))], [[END], [END]])
  })
  it('it is there too when he died in the moment the party fell and the game was left', () => {
    const w = pier()
    w.fall()   // (it stood at no blue fire yet: it wakes by the city)
    turso(w).hp = 0
    w.run(0.1)
    assert.deepEqual([w.pocket.where, lies(w)], ['outside', []])
    const v = on(w).walkIn('strand').run(0.1)
    assert.deepEqual([lies(v), said(v)], [[END], LETS_GO])
  })
})

describe('the whirl off the pier', () => {
  const drawn = w => {
    const ctx = recordingCtx(), { x, y } = w.state.shore.whirl
    drawShore(ctx, { ...w.state.shore, seals: [], gulls: { seed: 1, fx: { t: 0, flocks: [] } } }, { camX: (x - 10) * 32, camY: (y - 8) * 32, w: 640, h: 512, map: w.state.map, sprites: {}, all: true }, 32)
    return ctx.ops.filter(o => o.name === 'fillRect').length
  }
  it('runs down and is gone when he is dead, and murmurs no more', () => {
    const w = pier().run(2), { a } = w.state.shore.whirl
    assert.ok(a > 1 && drawn(w) > 50)
    slay(w.put(...END)).run(6)
    const still = w.state.shore.whirl.a, heard = w.cue('whirl-murmur')
    assert.ok(heard > 0)
    w.run(4)
    assert.deepEqual([w.state.shore.whirl.a, w.cue('whirl-murmur'), drawn(w)], [still, heard, 0])
  })
  it('is not there when the party comes back, nor in a game gone on with; and turns in a new one', () => {
    const w = slay(pier())
    for (const v of [w.walkOut().walkIn('strand').put(...END).run(0.1), on(w).walkIn('strand').put(...END).run(0.1)]) assert.deepEqual([v.state.shore.whirl.a, drawn(v), v.cue('whirl-murmur') > 1], [0, 0, false])
    const v = pier().run(1)
    assert.ok(v.state.shore.whirl.a > 0.5 && drawn(v) > 50 && v.cue('whirl-murmur') === 1)
  })
})
