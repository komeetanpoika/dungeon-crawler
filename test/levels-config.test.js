import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { LEVEL_CONFIG, FINAL_DEPTH, DEPTH_THEMES, OVERWORLD_DEPTH } from '../renderer/data/levels.js'
import { WORLD_W, WORLD_H } from '../renderer/systems/overworld.js'

describe('LEVEL_CONFIG (5-level run)', () => {
  it('has 5 playable levels (depths 1..5) plus the depth-0 debug arena', () => {
    const playable = LEVEL_CONFIG.filter(c => c.depth >= 1 && c.depth <= FINAL_DEPTH)
    assert.equal(playable.length, 5)
    assert.deepEqual(playable.map(c => c.depth), [1, 2, 3, 4, 5])
    assert.ok(LEVEL_CONFIG.some(c => c.depth === 0), 'depth-0 debug arena present')
  })

  it('L1 is 50x32 and L2 is 64x40, L3-4 are 80x50, and the cave under them (L5) is 104x64', () => {
    const byDepth = Object.fromEntries(LEVEL_CONFIG.map(c => [c.depth, c]))
    assert.deepEqual([byDepth[1].mapW, byDepth[1].mapH], [50, 32])
    assert.deepEqual([byDepth[2].mapW, byDepth[2].mapH], [64, 40])
    for (const d of [3, 4]) assert.deepEqual([byDepth[d].mapW, byDepth[d].mapH], [80, 50])
    assert.deepEqual([byDepth[5].mapW, byDepth[5].mapH, byDepth[5].caves], [104, 64, true])
  })

  it('maps each level to its boss lair / arena', () => {
    const byDepth = Object.fromEntries(LEVEL_CONFIG.map(c => [c.depth, c]))
    assert.equal(byDepth[1].landmark, 'CRAB_LAIR')
    assert.equal(byDepth[2].landmark, 'WIZARD_SANCTUM')
    assert.equal(byDepth[3].cyclopsArena, true)
    assert.equal(byDepth[4].landmark, 'DRAGON_LAIR')
    assert.equal(byDepth[5].landmark, 'GREAT_LAIR')
  })

  it('no scattered crab/wizard counts remain', () => {
    for (const c of LEVEL_CONFIG) {
      assert.equal(c.crabCount, undefined)
      assert.equal(c.wizardCount, undefined)
    }
  })

  it('FINAL_DEPTH is 5', () => assert.equal(FINAL_DEPTH, 5))

  it('DEPTH_THEMES covers depths 1..5', () => {
    for (let d = 1; d <= 5; d++)
      assert.ok(DEPTH_THEMES.some(t => t.depths.includes(d)), `no theme for depth ${d}`)
  })
})

describe('boss test arena (depth 0)', () => {
  it('has a depth-0 config sized 26x18 with no enemies', () => {
    const cfg = LEVEL_CONFIG.find(c => c.depth === 0)
    assert.ok(cfg, 'depth-0 config exists')
    assert.equal(cfg.mapW, 26)
    assert.equal(cfg.mapH, 18)
    assert.equal(cfg.guardCount, 0)
    assert.equal(cfg.monsterDensity, 0)
  })

  it('resolves a theme for depth 0', () => {
    const theme = DEPTH_THEMES.find(t => t.depths.includes(0))
    assert.ok(theme, 'a theme includes depth 0')
  })
})

describe('overworld (depth 6)', () => {
  it('sizes the depth-6 slot for the overworld, outside normal progression', () => {
    const cfg = LEVEL_CONFIG.find(c => c.depth === 6)
    assert.ok(cfg, 'depth-6 config exists')
    assert.ok(cfg.depth > FINAL_DEPTH, 'stays outside the 1..5 run')
    // Was a 40x26 castle-ruleset sandbox; the overworld reuses the slot.
    assert.deepEqual([cfg.mapW, cfg.mapH], [WORLD_W, WORLD_H])
    assert.equal(cfg.landmark, null, 'the overworld places its own landmarks')
  })

  it('is the depth OVERWORLD_DEPTH names', () => {
    assert.equal(OVERWORLD_DEPTH, 6)
  })

  it('themes depth 6 with the castle ruleset', () => {
    const theme = DEPTH_THEMES.find(t => t.depths.includes(6))
    assert.ok(theme, 'a theme includes depth 6')
    assert.equal(theme.ruleset, 'castle')
  })

  it('keeps every depth 0..5 on a theme separate from the depth-6 test theme', () => {
    for (let d = 0; d <= 5; d++)
      assert.ok(DEPTH_THEMES.some(t => t.depths.includes(d) && !t.depths.includes(6)),
        `theme for depth ${d} is separate from the test theme`)
  })
})

describe('adventure depth themes follow the biome after the leap-map insertion', () => {
  it('every open map depth 7-18 has a theme, grouped forest / desert / sea', () => {
    const themeOf = d => DEPTH_THEMES.find(t => t.depths.includes(d))
    for (let d = 7; d <= 18; d++) assert.ok(themeOf(d), `depth ${d} has no theme`)
    const bg = d => themeOf(d).bgColor
    for (const d of [8, 9, 10, 11, 12]) assert.equal(bg(d), bg(7), `depth ${d} should share the forest backdrop`)
    for (const d of [14, 15]) assert.equal(bg(d), bg(13), `depth ${d} should share the desert backdrop`)
    for (const d of [17, 18]) assert.equal(bg(d), bg(16), `depth ${d} should share the sea backdrop`)
    assert.notEqual(bg(7), bg(13)); assert.notEqual(bg(13), bg(16))
  })
})
