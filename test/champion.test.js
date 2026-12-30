// Stage 2's champion mark (systems/champion.js): which spawns may carry it,
// and what crowning does. game.js needs a DOM, so its half is read as text.
// Entities are compared by field or identity, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { eligible, crown, numbers, scaleOf, lootDepthUp, championDrops, crownOne, parseChampionCheat } from '../renderer/systems/champion.js'
import { CHAMPION } from '../renderer/data/champion.js'
import { PARTY } from '../renderer/data/party.js'
import { TRIBE_KINDS } from '../renderer/wilds/tribes-cast.js'
import { makeMonster } from '../renderer/systems/entities.js'
import { makeNpc } from '../renderer/systems/npc.js'

const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const fn = name => {
  const at = SRC.indexOf(`function ${name}(`)
  assert.ok(at >= 0, `function ${name} is in game.js`)
  return SRC.slice(at, SRC.indexOf('\nfunction ', at + 1))
}

test('eligible: the listed kinds, medium and strong spiders, hostile wolves, bears and jackals', () => {
  for (const kind of CHAMPION.eligible.kinds) assert.ok(eligible({ kind }), kind)
  assert.ok(eligible({ kind: 'monster', variant: 'medium' }))
  assert.ok(eligible({ kind: 'monster', variant: 'strong' }))
  for (const species of ['wolf', 'bear', 'jackal']) {
    assert.ok(eligible({ kind: 'npc', species }), species)
    assert.ok(eligible({ kind: 'npc', species, hostile: true }), species)
  }
})

test('not eligible: weak spiders, the small scorpion, klovni, story and tribe kinds, the dragon boss, a tame wolf', () => {
  assert.ok(!eligible({ kind: 'monster', variant: 'weak' }))
  assert.ok(!eligible({ kind: 'monster' }))
  assert.ok(!eligible({ kind: 'skorpioni' }))
  assert.ok(!eligible({ kind: 'klovni' }))
  assert.ok(!eligible({ kind: 'dragon_boss' }))
  assert.ok(!eligible({ kind: 'npc', species: 'wolf', hostile: false }))
  assert.ok(!eligible({ kind: 'npc', species: 'deer' }))
  for (const kind of PARTY.storyTypes) assert.ok(!eligible({ kind }), kind)
  for (const kind of TRIBE_KINDS) assert.ok(!eligible({ kind }), kind)
  assert.ok(!eligible(null))
})

const spawn = { kind: 'monster', variant: 'strong', champion: true, home: { x: 4, y: 5 } }

test('crown: four times the health, the mark, the loot depth, and the home and leash its spawn names', () => {
  const e = crown(makeMonster(1, 1, 'strong'), spawn, 3)
  assert.equal(e.maxHp, 12)
  assert.equal(e.hp, 12)
  assert.equal(e.champion, true)
  assert.equal(e.lootDepth, 3)
  assert.equal(e.leash, CHAMPION.leash)
  assert.equal(e.leash, 10)
  assert.equal(e.home.x, 4)
  assert.equal(e.home.y, 5)
  assert.ok(e.home !== spawn.home)
  assert.equal(e.wanderPatrol, undefined)
})

test('crown keeps a loot depth the monster already has', () => {
  const m = { ...makeMonster(1, 1, 'strong'), lootDepth: 7 }
  assert.equal(crown(m, spawn, 3).lootDepth, 7)
})

test('crown leaves a monster of an ineligible or unmarked spawn as it was', () => {
  const weak = crown(makeMonster(1, 1, 'weak'), { kind: 'monster', variant: 'weak', champion: true }, 1)
  assert.equal(weak.hp, 1)
  assert.equal(weak.champion, undefined)
  const plain = crown(makeMonster(1, 1, 'strong'), { kind: 'monster', variant: 'strong' }, 1)
  assert.equal(plain.hp, 3)
  assert.equal(plain.champion, undefined)
  assert.equal(plain.leash, undefined)
})

test('crown leaves a wolf built calm as it was', () => {
  const s = { kind: 'npc', species: 'wolf', champion: true }
  const calm = crown(makeNpc({ species: 'wolf', id: 'w', x: 1, y: 1, hostile: false }), s, 1)
  assert.equal(calm.champion, undefined)
  assert.equal(calm.hp, calm.maxHp)
  const wild = makeNpc({ species: 'wolf', id: 'w', x: 1, y: 1 })
  const hp = wild.maxHp
  assert.equal(crown(wild, s, 1).maxHp, hp * 4)
})

test('a wanderer gets a wide patrol and no leash', () => {
  const e = crown(makeMonster(1, 1, 'strong'), { kind: 'monster', variant: 'strong', champion: true, wander: true }, 1)
  assert.equal(e.wanderPatrol, CHAMPION.wanderPatrol)
  assert.equal(e.leash, undefined)
  assert.equal(e.champion, true)
})

test('a per-kind override wins over the defaults', () => {
  const saved = CHAMPION.kinds.ogre
  try {
    CHAMPION.kinds.ogre = { hp: 2, scale: 1.1 }
    const n = numbers({ type: 'ogre' })
    assert.equal(n.hp, 2)
    assert.equal(n.scale, 1.1)
    assert.equal(n.damage, CHAMPION.damage)
    assert.equal(scaleOf({ type: 'ogre', champion: true }), 1.1)
    assert.equal(scaleOf({ type: 'ogre' }), 1)
  } finally {
    if (saved === undefined) delete CHAMPION.kinds.ogre
    else CHAMPION.kinds.ogre = saved
  }
  assert.equal(numbers({ type: 'ogre' }).hp, 4)
})

test('buildEntities crowns every foe built from a champion spawn', () => {
  assert.match(fn('buildEntities'), /crown\(/)
})

import { awake } from '../renderer/systems/party-aim.js'
import { tryStartEnemyAttack } from '../renderer/systems/enemy-attack.js'

test('awake is false while a champion walks home, even after a blow', () => {
  const e = { inCombat: true, ai: { mode: 'return' } }
  assert.ok(awake(e) === false)
  assert.ok(awake({ inCombat: true, ai: { mode: 'chase' } }) === true)
})

test('a champion walking home winds up no blow at a hero in reach', () => {
  const e = { type: 'guard', px: 100, py: 100, x: 3, y: 3, hp: 5, maxHp: 5, damageCooldown: 0, champion: true, ai: { mode: 'return' } }
  const player = { px: 105, py: 100, hp: 10 }
  assert.ok(tryStartEnemyAttack(e, { player }) === false)
  assert.ok(e.attack == null)
  assert.ok(player.hp === 10)
})

test('the medium spider spits only when it is not walking home', () => {
  const body = fn('stepFoe')
  assert.ok(/shootCooldown <= 0 && !homing\(e\)/.test(body), 'the spit asks homing(e)')
  assert.ok(/import \{[^}]*\bhoming\b[^}]*\} from '\.\/systems\/brain\.js'/.test(SRC))
})

import { damagePlayer } from '../renderer/systems/player-damage.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { stampShots } from '../renderer/systems/champion.js'

const foe = extra => ({ type: 'guard', hp: 5, maxHp: 5, px: 0, py: 0, ...extra })
const hero = () => ({ player: { px: 40, py: 60, hp: 10 }, feedback: makeFeedback() })

test('a champion\'s blow named as its source lands doubled', () => {
  const plain = hero()
  damagePlayer(plain, 2, 'hit', foe())
  assert.ok(plain.player.hp === 8)
  const s = hero()
  damagePlayer(s, 2, 'hit', foe({ champion: true }))
  assert.ok(s.player.hp === 6)
})

test('a blow during a champion\'s step that names only a position lands doubled', () => {
  const s = hero()
  s.striker = foe({ champion: true })
  damagePlayer(s, 2, 'hit', { px: 1, py: 1 })
  assert.ok(s.player.hp === 6)
})

test('a champion named both ways is doubled once', () => {
  const s = hero()
  const c = foe({ champion: true })
  s.striker = c
  damagePlayer(s, 2, 'hit', c)
  assert.ok(s.player.hp === 6)
})

test('stampShots doubles the hostile shots a champion\'s step launched, and leaves friendly and earlier ones', () => {
  const state = { projectiles: [{ damage: 1 }, { damage: 1 }, { damage: 1, friendly: true }, { damage: 3 }] }
  stampShots(state, foe({ champion: true }), 1)
  assert.ok(state.projectiles[0].damage === 1)
  assert.ok(state.projectiles[1].damage === 2)
  assert.ok(state.projectiles[2].damage === 1)
  assert.ok(state.projectiles[3].damage === 6)
})

test('stampShots does nothing for a plain monster', () => {
  const state = { projectiles: [{ damage: 1 }] }
  stampShots(state, foe(), 0)
  assert.ok(state.projectiles[0].damage === 1)
})

test('the enemy loop stamps a champion\'s shots after its step', () => {
  assert.match(SRC, /stampShots\(state, e, shots\)/)
  assert.match(SRC, /import \{[^}]*\bstampShots\b[^}]*\} from '\.\/systems\/champion\.js'/)
})

// A champion's reward
import { applyBurst } from '../renderer/systems/fire.js'

test('lootDepthUp climbs one rung: 1→3, 3→4, 4→5, 5→5, the Wilds surface 20→3', () => {
  assert.ok(lootDepthUp(1) === 3)
  assert.ok(lootDepthUp(3) === 4)
  assert.ok(lootDepthUp(4) === 5)
  assert.ok(lootDepthUp(5) === 5)
  assert.ok(lootDepthUp(20) === 3)
})

test('a dead champion leaves one chest roll a rung up and, in the Wilds, 10 to 20 coins', () => {
  const asked = []
  const rollLoot = d => { asked.push(d); return { type: 'potion' } }
  const e = { champion: true, hp: 0, x: 4, y: 5, lootDepth: 3 }
  const drops = championDrops(e, { rollLoot, wilds: true, rng: () => 0 })
  assert.ok(asked.length === 1 && asked[0] === 4)
  assert.ok(drops.length === 2)
  assert.ok(drops[0].kind === 'floating_pickup' && drops[0].x === 4 && drops[0].y === 5)
  assert.ok(drops[1].contents.type === 'coins' && drops[1].contents.count === 10)
  const top = championDrops({ champion: true, hp: 0, x: 0, y: 0 }, { rollLoot, wilds: true, rng: () => 0.999999 })
  assert.ok(top[1].contents.count === 20)
  const cave = championDrops({ champion: true, hp: 0, x: 0, y: 0 }, { rollLoot, wilds: false })
  assert.ok(cave.length === 1)
})

test('a champion that rolls nothing (the Kalevanlinna map\'s: what they guard lies in chests) leaves its purse alone', () => {
  const rollLoot = () => { throw new Error('rolled') }
  const drops = championDrops({ champion: true, noRoll: true, hp: 0, x: 4, y: 5 }, { rollLoot, wilds: true, rng: () => 0 })
  assert.deepEqual(drops.map(d => d.contents), [{ type: 'coins', count: 10 }])
})

test('it drops once', () => {
  const e = { champion: true, hp: 0, x: 0, y: 0 }
  const rollLoot = () => ({ type: 'potion' })
  assert.ok(championDrops(e, { rollLoot, wilds: true }).length === 2)
  assert.ok(championDrops(e, { rollLoot, wilds: true }).length === 0)
})

test('a living champion or a dead plain monster drops nothing', () => {
  const rollLoot = () => { throw new Error('rolled') }
  assert.ok(championDrops({ champion: true, hp: 3 }, { rollLoot, wilds: true }).length === 0)
  assert.ok(championDrops({ hp: 0 }, { rollLoot, wilds: true }).length === 0)
})

test('fire leaves a dead champion for the frame\'s cull, still marked', () => {
  const c = { type: 'monster', px: 48, py: 48, hp: 1, champion: true }
  const plain = { type: 'monster', px: 48, py: 48, hp: 1 }
  const { entities } = applyBurst([c, plain], { px: 48, py: 48 }, [{ x: 1, y: 1 }])
  assert.ok(entities.length === 1)
  assert.ok(entities[0].champion === true && entities[0].hp <= 0)
})

test('cullEntities adds a champion\'s drops', () => {
  const body = fn('cullEntities')
  assert.match(body, /championDrops\(e, \{ rollLoot: depth => rollChestLoot\(depth, Math\.random, leadOf\(state\)\), wilds: purses\(\) \}\)/)
})

test('plainFoes counts no champion, so fire credits a champion\'s kill once', () => {
  assert.match(SRC, /const plainFoes = \(\) => state\.entities\.filter\(e => e\.hp > 0 && !leaves\(e\)/)
})

test('both fire sites cull right after crediting, so a burned champion cannot act', () => {
  const sites = SRC.match(/creditBurned\(foesBefore\)\n\s*cullEntities\(\)/g) ?? []
  assert.ok(sites.length === 2)
})

test('crownOne marks one eligible spawn from floor 3, homed on its own tile, never a boss', () => {
  const mk = () => [{ kind: 'ogre', x: 4, y: 7, isBoss: true }, { kind: 'klovni', x: 1, y: 1 }, { kind: 'guard', x: 5, y: 6 }]
  const spawns = mk()
  const out = crownOne(spawns, CHAMPION.rushFrom, () => 0)
  assert.ok(out === spawns)
  const marked = spawns.filter(s => s.champion)
  assert.equal(marked.length, 1)
  assert.ok(marked[0] === spawns[2])
  assert.equal(marked[0].home.x, 5)
  assert.equal(marked[0].home.y, 6)
  assert.ok(!spawns[0].champion && !spawns[1].champion)
})

test('crownOne marks none on floors 1 and 2, nor when nothing is eligible', () => {
  for (const depth of [1, 2]) {
    const spawns = [{ kind: 'guard', x: 1, y: 1 }]
    crownOne(spawns, depth, () => 0)
    assert.ok(!spawns[0].champion, `floor ${depth}`)
  }
  const none = [{ kind: 'klovni', x: 1, y: 1 }, { kind: 'ogre', x: 2, y: 2, isBoss: true }]
  crownOne(none, 5, () => 0)
  assert.ok(!none.some(s => s.champion))
})

test('parseChampionCheat', () => {
  assert.ok(parseChampionCheat('xxcrown'))
  assert.ok(parseChampionCheat('CROWN'))
  assert.ok(!parseChampionCheat('crowns'))
  assert.ok(!parseChampionCheat(''))
})

test('Rush floors are crowned before they are built', () => {
  for (const name of ['startNewRun', 'descendLevel']) {
    const body = fn(name)
    const at = body.indexOf('crownOne(')
    assert.ok(at >= 0, `${name} crowns`)
    assert.ok(at < body.indexOf('buildEntities('), `${name} crowns before building`)
    assert.match(body, /runMode === 'rush'/)
  }
  assert.match(fn('startNewRun'), /!arenaCfg/)
})

test('the champion cheat is typed like the party cheat', () => {
  assert.match(SRC, /if \(parseChampionCheat\(gameCheatBuffer\)\) \{\s*gameCheatBuffer = ''\s*championCheat\(\)/)
  const body = fn('championCheat')
  assert.match(body, /kind: 'ogre', champion: true/)
  assert.match(body, /home:/)
  assert.match(body, /announce\(/)
})

test('a champion whose walk home gains no ground gives up after RETURN_STALL, one that gains is left alone', async () => {
  const { updateBrain, RETURN_STALL } = await import('../renderer/systems/brain.js')
  const { createMap } = await import('../renderer/systems/map.js')
  const { TILE } = await import('../renderer/systems/entities.js')
  const S = 32
  const map = createMap(40, 12)
  for (let y = 1; y < 11; y++) for (let x = 1; x < 39; x++) map[y][x].tile = TILE.FLOOR
  const mk = () => {
    const e = { ...makeNpc('guard', 20, 5), type: 'guard', x: 20, y: 5, px: 20 * S + 16, py: 5 * S + 16, hp: 2, maxHp: 16, champion: true, home: { x: 8, y: 5 }, leash: 10 }
    return { e, state: { map, player: { x: 21, y: 5, px: 21 * S + 16, py: 5 * S + 16, hp: 10, maxHp: 10 }, entities: [e], party: undefined } }
  }
  const stuck = mk()
  const dt = 1 / 10
  let t = 0
  for (; t < RETURN_STALL - 0.5; t += dt) updateBrain(stuck.e, stuck.state, dt)
  assert.equal(stuck.e.ai.mode, 'return')
  assert.equal(stuck.e.hp, 2)
  
  for (; t < RETURN_STALL + 1.5 && stuck.e.ai.mode === 'return'; t += dt) updateBrain(stuck.e, stuck.state, dt)
  assert.equal(stuck.e.ai.mode, 'patrol')
  assert.equal(stuck.e.hp, 16)
  assert.deepEqual(stuck.e.home, { x: 20, y: 5 })

  const walker = mk()
  for (let i = 0; i < 12 * 20 && walker.e.ai?.mode !== 'patrol'; i++) {
    updateBrain(walker.e, walker.state, dt)
    if (walker.e.ai.mode === 'return') { walker.e.px -= 3; walker.e.x = Math.round((walker.e.px - 16) / S) }
  }
  assert.equal(walker.e.ai.mode, 'patrol')
  assert.deepEqual(walker.e.home, { x: 8, y: 5 })
})
