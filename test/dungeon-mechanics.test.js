import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateLevel } from '../renderer/systems/map.js'
import { TILE, isWalkable } from '../renderer/systems/entities.js'
import { LEVEL_CONFIG } from '../renderer/data/levels.js'
import { SPIKES, SPIKE_CYCLE } from '../renderer/systems/dungeon-features.js'
import { tickDungeon, spikeFrame, bonesOf, leaveBones, wakeMimic, glowSight, RISE, ROCK, GLOW, SPIKE_DAMAGE } from '../renderer/systems/dungeon-mechanics.js'
import { THING_TILES, THING_TYPES } from '../renderer/render/dungeon-things.js'
import { kindOf, kitFor, KITS } from '../renderer/data/dungeon-kits.js'
import { cullDead, tickDying, DEATH_TIME } from '../renderer/systems/dying.js'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const mulberry = seed => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function level(depth, seed) {
  const real = Math.random, cfg = LEVEL_CONFIG.find(c => c.depth === depth)
  Math.random = mulberry(seed)
  try { return { depth, seed, cfg, ...generateLevel(depth, cfg.mapW, cfg.mapH, {}) } } finally { Math.random = real }
}
const SEEDS = [3, 17, 29, 41, 58, 73, 96, 110]
const LEVELS = Object.fromEntries([1, 2, 3, 4, 5].map(d => [d, SEEDS.map(s => level(d, s * d))]))
const of = (l, kind) => l.entitySpawns.filter(e => e.kind === kind)

// ── what a kind of place is ────────────────────────────────────────────────
test('the five depths: keep, crypt, keep, crypt, cavern, each dressed in its own kit', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(kindOf), ['keep', 'crypt', 'keep', 'crypt', 'cavern'])
  for (const d of [1, 2, 3, 4, 5]) assert.equal(kitFor(d), KITS[kindOf(d)])
  assert.equal(kindOf(0), null)
  assert.equal(kitFor(0), null)
  assert.equal(kitFor(3, 'none'), null)
  assert.equal(kitFor(3, 'cavern'), KITS.cavern)
})

test('the markers that did nothing are no longer strewn about', () => {
  for (const d of [1, 2, 3, 4, 5]) for (const l of LEVELS[d]) { assert.equal(of(l, 'trap').length, 0); assert.equal(of(l, 'puzzle').length, 0) }
})

test('the tiles of what the dungeons hold are on disk', () => {
  for (const name of THING_TILES) assert.ok(fs.existsSync(path.join(TILES, `${name}.png`)), name)
  assert.deepEqual([...THING_TYPES].sort(), ['bones', 'crystal', 'rockfall', 'spikes', 'tomb'])
})

// ── where things are laid out ──────────────────────────────────────────────
test('a keep\'s spike plates lie right across its corridors, wall to wall, away from the way in', () => {
  for (const d of [1, 3]) {
    let total = 0
    for (const l of LEVELS[d]) {
      const spikes = of(l, 'spikes'), at = new Set(spikes.map(s => `${s.x},${s.y}`))
      total += spikes.length
      assert.equal(at.size, spikes.length)
      const solid = (x, y) => !l.map[y]?.[x] || l.map[y][x].tile === TILE.WALL
      for (const s of spikes) {
        const c = l.map[s.y][s.x]
        assert.ok(c.tile === TILE.FLOOR || c.tile === TILE.SAND, `depth ${d} seed ${l.seed}: a plate on ${c.tile}`)
        assert.equal(c.roomId, null, 'a plate in a room')
        assert.ok(Math.abs(s.x - 2) + Math.abs(s.y - 1) > 8)
        // across or down, the run of plates it belongs to ends in wall at both ends
        const run = (dx, dy) => { let a = 0, b = 0; while (at.has(`${s.x - dx * (a + 1)},${s.y - dy * (a + 1)}`)) a++; while (at.has(`${s.x + dx * (b + 1)},${s.y + dy * (b + 1)}`)) b++; return solid(s.x - dx * (a + 1), s.y - dy * (a + 1)) && solid(s.x + dx * (b + 1), s.y + dy * (b + 1)) }
        assert.ok(run(1, 0) || run(0, 1), `depth ${d} seed ${l.seed}: a plate one can walk round at ${s.x},${s.y}`)
        assert.ok(Number.isFinite(s.off))
      }
      // they come before whoever walks over them
      const first = l.entitySpawns.findIndex(e => e.kind !== 'spikes')
      assert.ok(l.entitySpawns.slice(first).every(e => e.kind !== 'spikes'))
    }
    assert.ok(total >= SEEDS.length * 2, `depth ${d}: ${total} plates in ${SEEDS.length} levels`)
  }
  assert.ok(LEVELS[3].reduce((n, l) => n + of(l, 'spikes').length, 0) > LEVELS[1].reduce((n, l) => n + of(l, 'spikes').length, 0))
})

test('some of a keep\'s chests are mimics, and only a keep\'s', () => {
  const mimics = d => LEVELS[d].reduce((n, l) => n + of(l, 'chest').filter(c => c.mimic).length, 0)
  const chests = d => LEVELS[d].reduce((n, l) => n + of(l, 'chest').length, 0)
  assert.ok(mimics(3) > 0 && mimics(3) < chests(3) * 0.4, `${mimics(3)} of ${chests(3)}`)
  for (const d of [2, 4, 5]) assert.equal(mimics(d), 0)
})

test('a crypt\'s tombs stand in its rooms with their heads to a wall; some hold the dead', () => {
  for (const d of [2, 4]) {
    const holds = { dead: 0, loot: 0 }
    for (const l of LEVELS[d]) {
      const tombs = of(l, 'tomb')
      assert.ok(tombs.length >= 3 && tombs.length <= l.cfg.tombs, `depth ${d} seed ${l.seed}: ${tombs.length} tombs`)
      for (const t of tombs) {
        assert.ok(l.map[t.y][t.x].roomId != null)
        assert.equal(l.map[t.y - 1][t.x].tile, TILE.WALL)
        assert.ok(isWalkable(l.map[t.y + 1][t.x].tile))
        assert.equal(l.entitySpawns.filter(e => e.x === t.x && e.y === t.y).length, 1, 'something else on a tomb')
        holds[t.holds]++
      }
    }
    assert.ok(holds.dead > 0 && holds.loot > 0 && holds.dead < (holds.dead + holds.loot) * 0.62, JSON.stringify(holds))
  }
  for (const d of [1, 3, 5]) for (const l of LEVELS[d]) assert.equal(of(l, 'tomb').length, 0)
})

test('a cavern: loose roof over its tunnels, crystals at the foot of its chambers\' walls, bats in flocks', () => {
  for (const l of LEVELS[5]) {
    const hall = l.rooms.find(r => r.hall)
    const falls = of(l, 'rockfall'), crystals = of(l, 'crystal')
    assert.ok(falls.length >= 6 && falls.length <= l.cfg.rockfalls, `seed ${l.seed}: ${falls.length} rockfalls`)
    for (const f of falls) { assert.equal(l.map[f.y][f.x].roomId, null); assert.ok(isWalkable(l.map[f.y][f.x].tile)) }
    for (let i = 0; i < falls.length; i++) for (let j = i + 1; j < falls.length; j++) assert.ok(Math.abs(falls[i].x - falls[j].x) + Math.abs(falls[i].y - falls[j].y) >= 7)
    assert.ok(crystals.length >= 3 && crystals.length <= l.cfg.crystals)
    for (const c of crystals) { assert.equal(l.map[c.y - 1][c.x].tile, TILE.WALL); assert.notEqual(l.map[c.y][c.x].roomId, hall.id) }
    assert.equal(new Set(crystals.map(c => l.map[c.y][c.x].roomId)).size, crystals.length, 'two crystals in one chamber')
    const flocks = new Map()
    for (const b of of(l, 'monster').filter(m => m.flock != null)) { assert.equal(b.variant, 'weak'); flocks.set(b.flock, (flocks.get(b.flock) ?? 0) + 1) }
    assert.ok(flocks.size >= 2 && flocks.size <= l.cfg.flocks, `seed ${l.seed}: ${flocks.size} flocks`)
    for (const [room, n] of flocks) { assert.ok(n >= 2 && n <= 4, `a flock of ${n}`); assert.notEqual(room, hall.id) }
  }
})

// ── what they do ───────────────────────────────────────────────────────────
function world(kind, entities, { party = null } = {}) {
  const player = { x: 5, y: 5, px: 5.5 * 32, py: 5.5 * 32, hp: 10, maxHp: 10 }
  const state = { theme: kind ? { kind } : {}, player, entities, level: 3 }
  const log = { hero: [], foe: [], sfx: [], said: [], built: [] }
  const api = {
    members: () => party ?? [state.player],
    hurtHero: (hero, n) => { log.hero.push([hero, n]); hero.hp -= n },
    hurtFoe: (e, n) => { log.foe.push([e, n]); e.hp -= n },
    sfx: name => log.sfx.push(name),
    say: key => log.said.push(key),
    loot: () => ({ type: 'potion', amount: 4 }),
    build: spawns => { log.built.push(...spawns); return spawns.map(s => (s.kind === 'floating_pickup' ? { type: 'floating_item', contents: s.contents, x: s.x, y: s.y } : { type: s.kind, variant: s.variant, x: s.x, y: s.y, hp: s.hp ?? 2, maxHp: 4 })) },
    dust: () => log.sfx.push('dust'),
  }
  const step = (secs, dt = 0.05) => { for (let t = 0; t < secs - 1e-9; t += dt) tickDungeon(state, dt, api) }
  const put = (who, x, y) => { who.x = x; who.y = y; who.px = (x + 0.5) * 32; who.py = (y + 0.5) * 32 }
  return { state, player, log, api, step, put }
}

test('a plate is down, shows its points, then stands up, in a cycle; a band\'s offset shifts it', () => {
  assert.equal(spikeFrame(0), 0)
  assert.equal(spikeFrame(SPIKES.down + 0.01), 1)
  assert.equal(spikeFrame(SPIKES.down + SPIKES.warn + 0.01), 2)
  assert.equal(spikeFrame(SPIKE_CYCLE + 0.01), 0)
  assert.equal(spikeFrame(0, SPIKES.down + SPIKES.warn + 0.01), 2)
  assert.ok(SPIKES.warn >= 0.4, 'time to see the points and step off')
})

test('a plate standing up under the driven hero takes one life once a rise; a helper is spared; a foe is not', () => {
  const plate = { type: 'spikes', x: 5, y: 5, off: 0, frame: 0 }
  const helper = { x: 5, y: 5, px: 176, py: 176, hp: 10 }
  const foe = { type: 'guard', x: 5, y: 5, px: 176, py: 176, hp: 4, maxHp: 4 }
  const w = world('keep', [plate, foe])
  w.api.members = () => [w.player, helper]
  w.step(SPIKES.down + SPIKES.warn - 0.1)
  assert.equal(w.log.hero.length, 0, 'bitten while the plate was down')
  assert.equal(plate.frame, 1)
  w.step(SPIKES.up)
  assert.equal(plate.frame, 2)
  assert.deepEqual(w.log.hero, [[w.player, SPIKE_DAMAGE]])
  assert.deepEqual(w.log.foe, [[foe, SPIKE_DAMAGE]])
  assert.equal(helper.hp, 10)
  assert.equal(w.log.sfx.filter(s => s === 'spikes').length, 1)
  w.step(SPIKE_CYCLE)
  assert.equal(w.log.hero.length, 2, 'once each time it stands up')
  // off the plate, nothing
  w.put(w.player, 6, 5)
  w.step(SPIKE_CYCLE * 2)
  assert.equal(w.log.hero.length, 2)
})

test('walking onto a plate that is up hurts too; a plate far from the hero leaves its foes be', () => {
  const plate = { type: 'spikes', x: 5, y: 5, off: SPIKES.down + SPIKES.warn + 0.05 }
  const w = world('keep', [plate])
  w.put(w.player, 4, 5)
  w.step(0.1)
  assert.equal(w.log.hero.length, 0)
  w.put(w.player, 5, 5)
  w.step(0.1)
  assert.equal(w.log.hero.length, 1)
  const far = { type: 'spikes', x: 40, y: 5, off: SPIKES.down + SPIKES.warn + 0.05 }, foe = { type: 'guard', x: 40, y: 5, hp: 4, maxHp: 4 }
  const v = world('keep', [far, foe])
  v.step(0.3)
  assert.equal(v.log.foe.length, 0)
})

test('loose roof: somebody near and it comes down after a breath, on whoever is still under it, once', () => {
  const rock = { type: 'rockfall', x: 5, y: 7, state: 'idle', t: 0 }
  const foe = { type: 'monster', x: 5, y: 7, px: 176, py: 240, hp: 2, maxHp: 2 }
  const w = world('cavern', [rock, foe])
  w.step(0.2)
  assert.equal(rock.state, 'idle', 'two cells off does not loosen it')
  w.put(w.player, 5, 6)
  w.step(0.1)
  assert.equal(rock.state, 'falling')
  assert.deepEqual(w.log.sfx, ['rock-crack'])
  w.put(w.player, 5, 4)
  w.step(ROCK.fall + 0.1)
  assert.equal(rock.state, 'spent')
  assert.equal(w.log.hero.length, 0, 'the hero stepped away')
  assert.deepEqual(w.log.foe, [[foe, ROCK.foe]])
  w.put(w.player, 5, 7)
  w.step(3)
  assert.equal(w.log.hero.length, 0, 'it fell twice')
  // and one who stays under it
  const again = { type: 'rockfall', x: 5, y: 5, state: 'idle', t: 0 }, v = world('cavern', [again])
  v.step(ROCK.fall + 0.2)
  assert.deepEqual(v.log.hero, [[v.player, ROCK.hero]])
  assert.ok(ROCK.fall >= 0.8, 'time to get out from under it')
})

test('a glow crystal breaks under anybody of the party and lends its light a while', () => {
  const crystal = { type: 'crystal', x: 8, y: 5, broken: false }, helper = { x: 8, y: 5, px: 272, py: 176, hp: 5 }
  const w = world('cavern', [crystal], {})
  assert.equal(glowSight(w.state), 0)
  w.step(0.1)
  assert.equal(crystal.broken, false)
  w.api.members = () => [w.player, helper]
  w.step(0.1)
  assert.equal(crystal.broken, true)
  assert.equal(glowSight(w.state), GLOW.sight)
  assert.deepEqual(w.log.said, ['glow'])
  w.step(GLOW.time + 0.2, 0.25)
  assert.equal(glowSight(w.state), 0)
  assert.deepEqual(w.log.said, ['glow', 'glow-end'])
})

test('a tomb walked onto opens: loot in one, the dead out of another; the restless one stirs first', () => {
  const rich = { type: 'tomb', x: 5, y: 5, holds: 'loot', opened: false }, grim = { type: 'tomb', x: 7, y: 5, holds: 'dead', opened: false }
  const w = world('crypt', [rich, grim])
  w.step(0.1)
  assert.equal(rich.opened, true)
  assert.equal(w.state.entities.filter(e => e.type === 'floating_item').length, 1)
  assert.equal(grim.opened, false)
  assert.equal(grim.stir, true, 'two cells off, it stirs')
  assert.ok(!rich.stir)
  w.put(w.player, 7, 5)
  w.step(0.1)
  assert.equal(grim.opened, true)
  const out = w.state.entities.filter(e => e.type === 'monster')
  assert.equal(out.length, 1)
  assert.equal(out[0].risen, true, 'what climbs out does not rise again from its bones')
  assert.deepEqual(w.log.said, ['tomb-dead'])
  w.step(1)
  assert.equal(w.state.entities.filter(e => e.type === 'monster').length, 1, 'opened twice')
})

test('in a crypt the dead leave bones: walked over, they stay dead; left alone, they get up once at half their life', () => {
  const crypt = { theme: { kind: 'crypt' } }
  const guard = { type: 'guard', x: 9, y: 5, hp: 0, maxHp: 4 }
  assert.equal(bonesOf({ theme: { kind: 'keep' } }, guard), null)
  assert.equal(bonesOf({ theme: {} }, guard), null)
  assert.equal(bonesOf(crypt, { ...guard, isBoss: true }), null)
  assert.equal(bonesOf(crypt, { ...guard, risen: true }), null)
  assert.equal(bonesOf(crypt, { ...guard, type: 'npc' }), null)
  assert.equal(bonesOf(crypt, guard, () => false), null)
  const bones = bonesOf(crypt, guard)
  assert.deepEqual(bones, { type: 'bones', x: 9, y: 5, t: RISE.after, spawn: { kind: 'guard', hp: 2 } })
  assert.deepEqual(bonesOf(crypt, { type: 'monster', variant: 'medium', x: 1, y: 1, hp: 0, maxHp: 2 }).spawn, { kind: 'monster', variant: 'medium', hp: 1 })
  // left alone
  const w = world('crypt', [bones])
  w.step(RISE.after - RISE.rattle - 0.5)
  assert.ok(!bones.rattle)
  w.step(1)
  assert.equal(bones.rattle, true)
  w.step(RISE.rattle)
  assert.equal(w.state.entities.filter(e => e.type === 'bones').length, 0)
  const up = w.state.entities.filter(e => e.type === 'guard')
  assert.equal(up.length, 1)
  assert.equal(up[0].hp, 2)
  assert.equal(up[0].risen, true)
  assert.equal(up[0].dropped, true)
  assert.equal(bonesOf(crypt, { ...up[0], hp: 0 }), null, 'it rose twice')
  // walked over
  const other = bonesOf(crypt, guard), v = world('crypt', [other])
  v.put(v.player, 9, 5)
  v.step(0.1)
  assert.equal(v.state.entities.length, 0)
  assert.deepEqual(v.log.sfx, ['bones-scatter'])
  v.step(RISE.after + 1)
  assert.equal(v.state.entities.length, 0)
})

test('a mimic gets up on its chest\'s cell carrying what the chest held', () => {
  const contents = { type: 'potion', amount: 4 }
  assert.deepEqual(wakeMimic({ type: 'chest', x: 3, y: 4, contents, mimic: true }), { kind: 'monster', variant: 'mimic', x: 3, y: 4, loot: contents })
})

test('a place of no kind does nothing', () => {
  const plate = { type: 'spikes', x: 5, y: 5, off: SPIKES.down + SPIKES.warn + 0.05 }
  const w = world(null, [plate])
  w.step(1)
  assert.equal(w.log.hero.length, 0)
  assert.equal(w.state.dungeonT, undefined)
})

// game.js cullEntities puts a dead foe's bones at the head of state.entities.
// Doing that while walking the same list moves the dead foe one place on, so
// the walk meets it again, for ever: the first kill in a crypt froze the game.
test('a crypt kill ends: the cull walks a copy of the list it adds bones to', () => {
  const src = fs.readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
  const at = src.indexOf('function cullEntities() {')
  const cull = src.slice(at, src.indexOf('\n}\n', at))
  assert.ok(cull.includes('state.entities.unshift('), 'the bones go to the head of the list')
  assert.match(cull, /for \(const e of \[\.\.\.state\.entities\]\)/, 'and the walk is over a copy')
})

test('a crypt kill ends: one dead foe leaves one heap of bones', () => {
  const state = { theme: { kind: 'crypt' }, entities: [{ type: 'bat', hp: 3, maxHp: 3 }, { type: 'monster', hp: 0, maxHp: 4, x: 5, y: 5 }, { type: 'guard', hp: 2, maxHp: 2 }] }
  let steps = 0
  for (const e of [...state.entities]) {
    steps++
    if (!(e.hp <= 0) || e.maxHp === undefined) continue
    const bones = bonesOf(state, e)
    if (bones) state.entities.unshift(bones)
  }
  assert.equal(steps, 3)
  assert.equal(state.entities.filter(e => e.type === 'bones').length, 1)
  assert.equal(state.entities.length, 4)
})

// A monster with a death pose stays in the list at 0 hp for DEATH_TIME, and
// the frame culls again for as long as a dead foe is in it: without a mark the
// same foe left a heap of bones every frame of its pose, and forty got up.
test('a crypt kill leaves one heap of bones, also from a foe that plays a death pose', () => {
  const crypt = { theme: { kind: 'crypt' } }
  const foe = { type: 'klovni', x: 5, y: 5, hp: 0, maxHp: 6 }
  const first = leaveBones(crypt, foe)
  assert.deepEqual(first, bonesOf(crypt, { ...foe }))
  assert.equal(leaveBones(crypt, foe), null, 'the same dead foe left bones twice')
  assert.equal(leaveBones(crypt, { ...foe, isBoss: true }), null)
  assert.equal(leaveBones({ theme: { kind: 'keep' } }, { ...foe }), null)
  const kept = { type: 'guard', x: 1, y: 1, hp: 0, maxHp: 2 }
  assert.equal(leaveBones(crypt, kept, () => false), null)
  assert.ok(leaveBones(crypt, kept), 'a foe refused bones once is not marked')

  // the frame as game.js runs it, for the whole pose and a little more
  const state = { ...crypt, entities: [{ type: 'klovni', x: 7, y: 7, hp: 0, maxHp: 6 }, { type: 'monster', x: 2, y: 2, hp: 0, maxHp: 4 }] }
  const hasPose = e => e.type === 'klovni'
  let frames = 0
  for (let t = 0; t < DEATH_TIME + 0.2; t += 1 / 60) {
    frames++
    if (state.entities.some(e => e.hp <= 0 && e.maxHp !== undefined)) {
      for (const e of [...state.entities]) {
        if (!(e.hp <= 0) || e.maxHp === undefined) continue
        const bones = leaveBones(state, e)
        if (bones) state.entities.unshift(bones)
      }
      state.entities = cullDead(state.entities, hasPose)
    }
    state.entities = tickDying(state.entities, 1 / 60)
  }
  assert.ok(frames > 40)
  assert.deepEqual(state.entities.map(e => `${e.type}@${e.x},${e.y}`).sort(), ['bones@2,2', 'bones@7,7'])
})

test('the cull leaves bones through leaveBones, which marks the foe', () => {
  const src = fs.readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
  const at = src.indexOf('function cullEntities() {')
  const cull = src.slice(at, src.indexOf('\n}\n', at))
  assert.match(cull, /const bones = leaveBones\(state, e, /)
  assert.ok(!cull.includes('bonesOf('), 'bonesOf alone has no memory of the foe')
})
