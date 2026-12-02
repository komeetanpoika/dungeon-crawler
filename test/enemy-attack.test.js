import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  WEAPONS, ENEMY_MELEE, ATTACK_COOLDOWN,
  getEnemyWeapon, tryStartEnemyAttack, stepEnemyAttack,
} from '../renderer/systems/enemy-attack.js'
import { makeShieldContents, makePlayer } from '../renderer/systems/entities.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { BLOCK_SHOVE } from '../renderer/systems/shield.js'
import { makeParty, joinMember } from '../renderer/systems/party.js'

function makeState(player) {
  return { player }
}

function makeEnemy(type, px = 100, py = 100) {
  return { type, px, py, x: 3, y: 3, hp: 5, maxHp: 5, inCombat: false, damageCooldown: 0 }
}

describe('getEnemyWeapon', () => {
  it('resolves the type default', () => {
    const w = getEnemyWeapon(makeEnemy('guard'))
    assert.equal(w.id, 'sword')
    assert.equal(w.damage, 1)
    assert.equal(w.style, 'arc')
  })

  it('per-entity weaponId overrides the type default', () => {
    const e = makeEnemy('guard')
    e.weaponId = 'club'
    const w = getEnemyWeapon(e)
    assert.equal(w.id, 'club')
    assert.equal(w.damage, 3)
  })

  it('weaponOverrides tweaks individual stats', () => {
    const e = makeEnemy('guard')
    e.weaponOverrides = { damage: 9, windup: 0.5 }
    const w = getEnemyWeapon(e)
    assert.equal(w.id, 'sword')
    assert.equal(w.damage, 9)
    assert.equal(w.windup, 0.5)
  })

  it('npc type defaults to fists', () => {
    const w = getEnemyWeapon(makeEnemy('npc'))
    assert.equal(w.id, 'fists')
    assert.equal(w.damage, 1)
  })

  it('returns null for enemies with no melee weapon', () => {
    assert.equal(getEnemyWeapon(makeEnemy('wizard')), null)
    assert.equal(getEnemyWeapon(makeEnemy('dragon_boss')), null)
  })
})

describe('tryStartEnemyAttack — windup 0 (seeded behavior)', () => {
  it('strikes instantly: damage, cooldown, swing animation, angle toward player', () => {
    const e = makeEnemy('guard', 100, 100)
    const state = makeState({ px: 110, py: 100, hp: 10 })
    const started = tryStartEnemyAttack(e, state)
    assert.equal(started, true)
    assert.equal(state.player.hp, 9)
    assert.equal(e.damageCooldown, ATTACK_COOLDOWN)
    assert.equal(e.attack.phase, 'swing')
    assert.equal(e.attack.weaponId, 'sword')
    assert.ok(Math.abs(e.attack.angle) < 0.01, 'angle points east toward the player')
    assert.equal(e.inCombat, true)
  })

  it('deals the seeded per-type damage values', () => {
    const cases = [
      ['guard', 1], ['monster', 1], ['dragon', 2], ['crab', 1], ['cyclops', 3],
    ]
    for (const [type, dmg] of cases) {
      const e = makeEnemy(type, 100, 100)
      const state = makeState({ px: 110, py: 100, hp: 10 })
      tryStartEnemyAttack(e, state)
      assert.equal(state.player.hp, 10 - dmg, `${type} deals ${dmg}`)
    }
  })

  it('does not start out of reach — the guard sword bites to 34px', () => {
    const e = makeEnemy('guard', 100, 100)
    const state = makeState({ px: 140, py: 100, hp: 10 })
    assert.equal(tryStartEnemyAttack(e, state), false)
    assert.equal(state.player.hp, 10)
    assert.equal(e.attack ?? null, null)
  })

  it('the guard reaches a player who has backed off just over a tile', () => {
    const e = makeEnemy('guard', 100, 100)
    const state = makeState({ px: 130, py: 100, hp: 10 })
    assert.equal(tryStartEnemyAttack(e, state), true)
    assert.equal(state.player.hp, 9)
  })

  it('the cyclops club swings further than a human sword, but not forever', () => {
    const near = makeEnemy('cyclops', 100, 100)
    const hit = makeState({ px: 148, py: 100, hp: 10 })
    assert.equal(tryStartEnemyAttack(near, hit), true)
    assert.equal(hit.player.hp, 7)

    const far = makeEnemy('cyclops', 100, 100)
    const miss = makeState({ px: 156, py: 100, hp: 10 })
    assert.equal(tryStartEnemyAttack(far, miss), false)
    assert.equal(miss.player.hp, 10)
  })

  it('every enemy weapon reaches at least as far as its wielder stops walking', () => {
    // The AI walks each chaser to its stopRange and attacks from there; a
    // weapon that bit shorter than that would leave the enemy whiffing forever.
    const stopRange = { guard: 20, monster: 20, dragon: 20, cyclops: 40, crab: 0 }
    for (const [type, weaponId] of Object.entries(ENEMY_MELEE))
      assert.ok(WEAPONS[weaponId].reach >= (stopRange[type] ?? 0),
        `${type}'s ${weaponId} (reach ${WEAPONS[weaponId].reach}) cannot reach where the ${type} stands`)
  })

  it('does not start while damageCooldown is running', () => {
    const e = makeEnemy('guard', 100, 100)
    e.damageCooldown = 0.5
    const state = makeState({ px: 110, py: 100, hp: 10 })
    assert.equal(tryStartEnemyAttack(e, state), false)
    assert.equal(state.player.hp, 10)
  })

  it('i-framed strike cancels silently: no damage, no cooldown, no animation', () => {
    const e = makeEnemy('guard', 100, 100)
    const state = makeState({ px: 110, py: 100, hp: 10, invulnTimer: 0.5 })
    tryStartEnemyAttack(e, state)
    assert.equal(state.player.hp, 10)
    assert.equal(e.damageCooldown, 0)
    assert.equal(e.attack ?? null, null)
    assert.equal(e.inCombat, false)
  })
})

describe('windup > 0 (telegraph framework)', () => {
  it('telegraphs first, then strikes when the windup elapses', () => {
    const e = makeEnemy('guard', 100, 100)
    e.weaponOverrides = { windup: 0.3 }
    const state = makeState({ px: 110, py: 100, hp: 10 })
    tryStartEnemyAttack(e, state)
    assert.equal(e.attack.phase, 'windup')
    assert.equal(state.player.hp, 10, 'no damage during windup')

    stepEnemyAttack(e, state, 0.15)
    assert.equal(e.attack.phase, 'windup')
    assert.equal(state.player.hp, 10)

    stepEnemyAttack(e, state, 0.2)
    assert.equal(e.attack.phase, 'swing')
    assert.equal(state.player.hp, 9)
    assert.equal(e.damageCooldown, ATTACK_COOLDOWN)
  })

  it('whiffs when the player sidesteps out of the swing arc during the windup', () => {
    // The swing is committed to the angle it started at, so stepping around the
    // enemy dodges it even from point-blank range.
    const e = makeEnemy('guard', 100, 100)
    e.weaponOverrides = { windup: 0.3 }
    const state = makeState({ px: 110, py: 100, hp: 10 })
    tryStartEnemyAttack(e, state)
    state.player.px = 95; state.player.py = 110   // behind the swing, still 11px away
    stepEnemyAttack(e, state, 0.4)
    assert.equal(state.player.hp, 10, 'sidestepped — no damage')
    assert.equal(e.damageCooldown, ATTACK_COOLDOWN, 'attack is still spent')
  })

  it('whiffs when the player leaves range during the windup: no damage, cooldown still set', () => {
    const e = makeEnemy('guard', 100, 100)
    e.weaponOverrides = { windup: 0.3 }
    const state = makeState({ px: 110, py: 100, hp: 10 })
    tryStartEnemyAttack(e, state)
    state.player.px = 300
    stepEnemyAttack(e, state, 0.4)
    assert.equal(state.player.hp, 10, 'dodged — no damage')
    assert.equal(e.damageCooldown, ATTACK_COOLDOWN, 'attack is still spent')
    assert.equal(e.attack.phase, 'swing', 'the swing plays out')
    assert.equal(e.inCombat, false)
  })
})

describe('a stun during the windup (Ruling 8)', () => {
  it('pauses it: no strike and no clock while stunned; it resumes and strikes once the stun ends', () => {
    const e = makeEnemy('guard', 100, 100)
    e.weaponOverrides = { windup: 0.3 }
    const state = makeState({ px: 110, py: 100, hp: 10 })
    tryStartEnemyAttack(e, state)
    stepEnemyAttack(e, state, 0.1)
    e.stunTimer = 0.5                                     // frozen with 0.2 s of windup left
    stepEnemyAttack(e, state, 0.4)
    stepEnemyAttack(e, state, 0.4)
    assert.equal(e.attack.phase, 'windup')
    assert.ok(Math.abs(e.attack.timer - 0.2) < 1e-9, 'the windup clock held')
    assert.equal(state.player.hp, 10, 'a frozen monster lands no blow')
    assert.equal(e.damageCooldown, 0)
    e.stunTimer = 0                                       // thawed
    stepEnemyAttack(e, state, 0.1)
    assert.equal(e.attack.phase, 'windup')
    assert.equal(state.player.hp, 10)
    stepEnemyAttack(e, state, 0.15)
    assert.equal(e.attack.phase, 'swing')
    assert.equal(state.player.hp, 9)
  })

  it('a swing (every windup-0 weapon swings at once) plays out under a stun as before', () => {
    const e = makeEnemy('guard', 100, 100)
    const state = makeState({ px: 110, py: 100, hp: 10 })
    tryStartEnemyAttack(e, state)
    assert.equal(e.attack.phase, 'swing')
    e.stunTimer = 1
    stepEnemyAttack(e, state, 0.1)
    assert.ok(Math.abs(e.attack.timer - 0.15) < 1e-9)
    stepEnemyAttack(e, state, 0.2)
    assert.equal(e.attack ?? null, null)
  })
})

describe('stepEnemyAttack — swing lifecycle', () => {
  it('clears the attack when the swing finishes', () => {
    const e = makeEnemy('guard', 100, 100)
    const state = makeState({ px: 110, py: 100, hp: 10 })
    tryStartEnemyAttack(e, state)
    stepEnemyAttack(e, state, 0.1)
    assert.ok(e.attack, 'still swinging (sword duration 0.25)')
    stepEnemyAttack(e, state, 0.2)
    assert.equal(e.attack ?? null, null, 'swing over, state cleared')
  })

  it('is a safe no-op without an active attack', () => {
    const e = makeEnemy('guard', 100, 100)
    const state = makeState({ px: 110, py: 100, hp: 10 })
    stepEnemyAttack(e, state, 0.016)
    assert.equal(e.attack ?? null, null)
  })
})

describe('animal weapons', () => {
  it('a bear mauls for 2; a per-entity weaponId beats the npc default', () => {
    assert.equal(WEAPONS.maul.damage, 2)
    assert.equal(getEnemyWeapon({ type: 'npc', weaponId: 'maul' }).id, 'maul')
    assert.equal(getEnemyWeapon({ type: 'npc', weaponId: 'claw' }).id, 'claw')
  })
})

describe('a blocked strike', () => {
  const shielded = () => {
    const p = { ...makePlayer(1, 1), px: 100, py: 100, hp: 10, facing: 'east', stamina: 100, blocking: true, invulnTimer: 0 }
    const { type, ...b } = makeShieldContents('buckler'); p.gear.melee.off = { kind: 'shield', ...b }
    return p
  }
  it('is spent on the shield: no damage, cooldown set, attacker shoved back', () => {
    const player = shielded()
    const e = { type: 'guard', px: 120, py: 100, x: 3, y: 3, hp: 4, damageCooldown: 0 }
    const state = { player, entities: [e], feedback: makeFeedback(), sfx: makeSfx() }
    tryStartEnemyAttack(e, state)
    while (e.attack?.phase === 'windup') stepEnemyAttack(e, state, 0.05)
    assert.equal(player.hp, 10)
    assert.equal(player.blockedHit, false)
    assert.ok(e.damageCooldown > 0)
    assert.equal(e.attack?.phase, 'swing')
    assert.ok(e.knockback || e.kvx !== undefined, 'attacker was shoved')
    assert.equal(e.inCombat, true, 'a guard the player is only blocking still shows its HP bar')
    assert.deepEqual(state.sfx.cues.map(c => c.name).filter(n => n === 'shield-block'), ['shield-block'])
  })
  it('an i-framed strike still retries next frame', () => {
    const player = { ...shielded(), blocking: false, invulnTimer: 0.5 }
    const e = { type: 'guard', px: 120, py: 100, x: 3, y: 3, hp: 4, damageCooldown: 0 }
    const state = { player, entities: [e], feedback: makeFeedback(), sfx: makeSfx() }
    tryStartEnemyAttack(e, state)
    while (e.attack?.phase === 'windup') stepEnemyAttack(e, state, 0.05)
    assert.equal(e.attack, null)
  })
  it('a stale blockedHit from an earlier hit this frame is not misread as this swing landing on the shield', () => {
    const player = { ...shielded(), blocking: false, invulnTimer: 0.5, blockedHit: true }
    const e = { type: 'guard', px: 120, py: 100, x: 3, y: 3, hp: 4, damageCooldown: 0 }
    const state = { player, entities: [e], feedback: makeFeedback(), sfx: makeSfx() }
    tryStartEnemyAttack(e, state)
    while (e.attack?.phase === 'windup') stepEnemyAttack(e, state, 0.05)
    assert.equal(e.attack, null, 'i-framed: retries next frame, not spent as a block')
    assert.equal(e.damageCooldown, 0)
    assert.equal(e.knockback ?? null, null, 'no shove — this swing never touched the shield')
  })
})

describe('a swing in a party', () => {
  // e at (100,100) swings west; the lead stands in its wedge, the archer beside the lead, the mage behind e
  const scene = (over = {}) => {
    const lead = { ...makePlayer(3, 3), px: 80, py: 100, hp: 10, facing: 'east', stamina: 100, invulnTimer: 0 }
    const state = { player: lead, entities: [], feedback: makeFeedback(), sfx: makeSfx(), party: makeParty(lead) }
    const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
    Object.assign(archer, { px: 82, py: 108, hp: 10, invulnTimer: 0 })
    Object.assign(mage, { px: 130, py: 100, hp: 10, invulnTimer: 0 })
    const e = { type: 'guard', px: 100, py: 100, x: 3, y: 3, hp: 4, damageCooldown: 0, ...over }
    return { state, lead, archer, mage, e }
  }
  const swing = (e, state) => { tryStartEnemyAttack(e, state); while (e.attack?.phase === 'windup') stepEnemyAttack(e, state, 0.05) }
  it('lands on every conscious member in its wedge, and not on one outside it or fainted', () => {
    const { state, lead, archer, mage, e } = scene()
    swing(e, state)
    assert.equal(lead.hp, 9)
    assert.equal(archer.hp, 9)
    assert.equal(mage.hp, 10)
    const b = scene()
    b.archer.fainted = true
    swing(b.e, b.state)
    assert.equal(b.lead.hp, 9)
    assert.equal(b.archer.hp, 10)
  })
  it("a city watchman's swing lands only on the driven member", () => {
    const { state, lead, archer, e } = scene({ type: 'npc', cityKey: 1 })
    swing(e, state)
    assert.equal(lead.hp, 9)
    assert.equal(archer.hp, 10)
  })
  it('one member blocking does not spare another in the wedge', () => {
    const { state, lead, archer, e } = scene()
    lead.blocking = true
    const { type, ...b } = makeShieldContents('buckler'); lead.gear.melee.off = { kind: 'shield', ...b }
    e.px = 100
    lead.px = 80; lead.facing = 'east'
    swing(e, state)
    assert.equal(lead.hp, 10, 'the shield took it')
    assert.equal(archer.hp, 9, 'the archer beside him was hit')
    assert.equal(e.attack?.phase, 'swing')
    // the swing is spent as one that landed: the blade bit the Archer, so it does not skid off the shield
    assert.equal(e.knockback ?? null, null, 'no shove when another member was hit')
    assert.equal(e.kvx, undefined)
    assert.ok(e.damageCooldown > 0, 'spent: its cooldown runs')
    // blocked and nobody else hit: the blade skids off
    const c = scene(); c.archer.fainted = true; c.lead.blocking = true
    c.lead.gear.melee.off = { kind: 'shield', ...b }
    swing(c.e, c.state)
    assert.equal(c.lead.hp, 10)
    assert.ok(c.e.knockback || c.e.kvx !== undefined, 'attacker was shoved')
  })
})
