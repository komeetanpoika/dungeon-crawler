import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { parseLevelCheat, cheatDecision, CHEAT_HOLD_MS, cheatStep, parsePocketFlag, lifeOff } from '../renderer/systems/cheats.js'
import { WILDS_DEPTH, POCKET_DEPTH, MIRAGE_DEPTH, KALEVA_DEPTH } from '../renderer/data/levels.js'

describe('parseLevelCheat', () => {
  it('matches level1 through level5', () => {
    for (let d = 1; d <= 5; d++) {
      assert.equal(parseLevelCheat(`level${d}`), d)
    }
  })

  it('accepts level0 as the boss test arena', () => {
    assert.equal(parseLevelCheat('level0'), 0)
  })

  it('accepts level6 (castle ruleset sandbox)', () => {
    assert.equal(parseLevelCheat('level6'), 6)
  })

  it('accepts the adventure chain, level7 through level18', () => {
    for (let d = 7; d <= 18; d++) assert.equal(parseLevelCheat(`level${d}`), d)
  })

  it('ignores depths with no LEVEL_CONFIG entry', () => {
    assert.equal(parseLevelCheat('level19'), null)
    assert.equal(parseLevelCheat('level24'), null)
  })

  it('accepts level21 and "pocket", the pocket test map', () => {
    assert.equal(parseLevelCheat('level21'), POCKET_DEPTH)
    assert.equal(parseLevelCheat('xxpocket'), POCKET_DEPTH)
    assert.equal(POCKET_DEPTH, 21)
    assert.deepEqual(cheatDecision('pocket'), { depth: 21, wait: false })
  })

  it('accepts level20, the Wilds', () => {
    assert.equal(parseLevelCheat('level20'), 20)
  })

  it('returns null for partial or empty input', () => {
    assert.equal(parseLevelCheat(''), null)
    assert.equal(parseLevelCheat('lev'), null)
    assert.equal(parseLevelCheat('level'), null)
  })

  it('matches a valid code at the end of a junk-prefixed buffer', () => {
    assert.equal(parseLevelCheat('xqlevel3'), 3)
  })

  it('is case-insensitive', () => {
    assert.equal(parseLevelCheat('LEVEL4'), 4)
  })
})

describe('parseGearCheat', () => {
  it('matches the gear suffix, whatever was typed before', async () => {
    const { parseGearCheat } = await import('../renderer/systems/cheats.js')
    assert.equal(parseGearCheat('xxgear'), true)
    assert.equal(parseGearCheat('GEAR'), true)
    assert.equal(parseGearCheat('gea'), false)
    assert.equal(parseGearCheat('gears'), false)
  })
  it('the wardrobe it hands out is every piece once', async () => {
    const { gearCheatContents } = await import('../renderer/systems/cheats.js')
    const { WORN_TYPES } = await import('../renderer/systems/entities.js')
    const got = gearCheatContents()
    assert.deepEqual(got.map(c => c.gearType).sort(), Object.keys(WORN_TYPES).sort())
    for (const c of got) assert.equal(c.type, WORN_TYPES[c.gearType].slot)
  })
})

describe('parseLightCheat', () => {
  it('matches the lux suffix, whatever was typed before', async () => {
    const { parseLightCheat } = await import('../renderer/systems/cheats.js')
    assert.equal(parseLightCheat('xxlux'), true)
    assert.equal(parseLightCheat('LUX'), true)
    assert.equal(parseLightCheat('lu'), false)
    assert.equal(parseLightCheat('luxe'), false)
  })
  // The cheat buffer reads keys only while the game plays: a letter bound
  // to the bag or the map pauses it, and the rest of the word is lost.
  it('holds no letter the game binds', async () => {
    const { ACTIONS } = await import('../renderer/systems/bindings.js')
    for (const ch of 'lux') assert.ok(!ACTIONS.some(a => a.native.includes(ch)), ch)
  })
})

describe('parseSpeedCheat', () => {
  it('matches the speed suffix, whatever was typed before', async () => {
    const { parseSpeedCheat } = await import('../renderer/systems/cheats.js')
    assert.equal(parseSpeedCheat('xxspeed'), true)
    assert.equal(parseSpeedCheat('SPEED'), true)
    assert.equal(parseSpeedCheat('spee'), false)
    assert.equal(parseSpeedCheat('speedy'), false)
  })
  // (its "s" and "d" walk a step as they are typed, which does not pause the game)
  it('holds no letter that does more than walk', async () => {
    const { ACTIONS } = await import('../renderer/systems/bindings.js')
    const walks = new Set(['up', 'down', 'left', 'right'])
    for (const ch of 'speed') assert.ok(!ACTIONS.some(a => !walks.has(a.id) && a.native.includes(ch)), ch)
  })
})

describe('parseWeaponCheat', () => {
  it('matches the mauno suffix regardless of earlier keystrokes', async () => {
    const { parseWeaponCheat } = await import('../renderer/systems/cheats.js')
    assert.equal(parseWeaponCheat('xxmauno'), 'maunonmiekka')
    assert.equal(parseWeaponCheat('MAUNO'), 'maunonmiekka')
    assert.equal(parseWeaponCheat('maun'), null)
    assert.equal(parseWeaponCheat('level3'), null)
  })
})

// The level cheat is suffix-matched, so "level1" matches the moment the 1
// lands even though the player may be halfway through typing "level18".
// cheatDecision says whether to fire now or hold for another digit.
describe('cheatDecision', () => {
  it('holds a depth that a further digit could extend', () => {
    assert.deepEqual(cheatDecision('level1'), { depth: 1, wait: true })   // 10..18 extend it
  })

  it('fires immediately for a depth nothing can extend', () => {
    assert.deepEqual(cheatDecision('level10'), { depth: 10, wait: false }) // no depth 100+
    assert.deepEqual(cheatDecision('level18'), { depth: 18, wait: false })
    assert.deepEqual(cheatDecision('level5'), { depth: 5, wait: false })   // no depth 50+
    assert.deepEqual(cheatDecision('level0'), { depth: 0, wait: false })   // no depth 0N
  })

  it('is null wherever parseLevelCheat is', () => {
    assert.equal(cheatDecision('levelx'), null)
    assert.equal(cheatDecision('level19'), null)
    assert.equal(cheatDecision(''), null)
  })

  it('declares a hold window the menu can arm a timer with', () => {
    assert.ok(CHEAT_HOLD_MS >= 300 && CHEAT_HOLD_MS <= 1500)
  })
})

// cheatStep folds one key at a time, the way the menu's key handler receives
// them — the point is that "host" still resolves even though its "s" is also
// the down-nav key, because folding no longer competes with navigating.
describe('cheatStep', () => {
  const typeSeq = keys => {
    let buffer = ''
    const steps = []
    for (const key of keys) { const step = cheatStep(buffer, key); buffer = step.buffer; steps.push(step) }
    return steps
  }

  it('types "host" letter by letter and fires net:"host" only on the final key', () => {
    const steps = typeSeq(['h', 'o', 's', 't'])
    assert.deepEqual(steps.map(s => s.net), [null, null, null, 'host'])
  })

  it('types "join" letter by letter and fires net:"join" only on the final key', () => {
    const steps = typeSeq(['j', 'o', 'i', 'n'])
    assert.deepEqual(steps.map(s => s.net), [null, null, null, 'join'])
  })

  it('types "pvp" letter by letter and fires pvp:true only on the final key', () => {
    const steps = typeSeq(['p', 'v', 'p'])
    assert.deepEqual(steps.map(s => s.pvp), [false, false, true])
  })

  it('types "level12" and fires the level cheat (unextendable) only on the final key', () => {
    const steps = typeSeq(['l', 'e', 'v', 'e', 'l', '1', '2'])
    assert.deepEqual(steps.map(s => s.level), [null, null, null, null, null, { depth: 1, wait: true }, { depth: 12, wait: false }])
  })
})

describe('parsePocketFlag', () => {
  it('?pocket starts the pocket test map, ?pocket=debug with its readout on', () => {
    assert.deepEqual(parsePocketFlag('?pocket'), { debug: false, depth: POCKET_DEPTH })
    assert.deepEqual(parsePocketFlag('?light=plain&pocket=debug'), { debug: true, depth: POCKET_DEPTH })
    assert.deepEqual(parsePocketFlag('?pocket=1'), { debug: false, depth: POCKET_DEPTH })
  })
  it('is null without the flag', () => {
    assert.equal(parsePocketFlag(''), null)
    assert.equal(parsePocketFlag('?depth=3'), null)
    assert.equal(parsePocketFlag('?pocketful=1'), null)
  })
  it('?mirage starts the pocket\'s second test map, ?mirage=debug with its readout on', () => {
    assert.deepEqual(parsePocketFlag('?mirage'), { debug: false, depth: MIRAGE_DEPTH })
    assert.deepEqual(parsePocketFlag('?mirage=debug&light=plain'), { debug: true, depth: MIRAGE_DEPTH })
  })
  it('"mirage" typed on the title is level22, at once', () => {
    assert.equal(parseLevelCheat('xmirage'), MIRAGE_DEPTH)
    assert.equal(parseLevelCheat('level22'), MIRAGE_DEPTH)
    assert.deepEqual(cheatDecision('mirage'), { depth: 22, wait: false })
  })
  it('?kaleva starts the Kalevanlinna map, ?kaleva=debug with its readout on', () => {
    assert.deepEqual(parsePocketFlag('?kaleva'), { debug: false, depth: 23 })
    assert.deepEqual(parsePocketFlag('?kaleva=debug'), { debug: true, depth: 23 })
    assert.equal(KALEVA_DEPTH, 23)
  })
  it('?life=off leaves the map to itself: nobody on it, and nothing saved', () => {
    assert.deepEqual(['?kaleva&life=off', '?kaleva', '', '?life=on', '?life'].map(lifeOff), [true, false, false, false, false])
  })
  it('?kaleva wins over ?mirage and ?pocket', () => {
    assert.deepEqual(parsePocketFlag('?pocket&mirage&kaleva'), { debug: false, depth: KALEVA_DEPTH })
  })
  it('"kaleva" typed on the title is level23, at once', () => {
    assert.equal(parseLevelCheat('xkaleva'), KALEVA_DEPTH)
    assert.equal(parseLevelCheat('level23'), KALEVA_DEPTH)
    assert.deepEqual(cheatDecision('kaleva'), { depth: 23, wait: false })
  })
  it('"wilds" typed on the title is level20, at once', () => {
    assert.equal(parseLevelCheat('xwilds'), WILDS_DEPTH)
    assert.equal(parseLevelCheat('level20'), WILDS_DEPTH)
    assert.deepEqual(cheatDecision('wilds'), { depth: 20, wait: false })
  })
})

describe('parseCoveCheat', () => {
  it('matches the cove suffix, whatever was typed before, and no letter of it does anything else', async () => {
    const { parseCoveCheat } = await import('../renderer/systems/cheats.js')
    const { ACTIONS } = await import('../renderer/systems/bindings.js')
    for (const typed of ['cove', 'xxCOVE']) assert.equal(parseCoveCheat(typed), true)
    for (const typed of ['cov', 'cover', '']) assert.equal(parseCoveCheat(typed), false)
    for (const ch of 'cove') assert.ok(!ACTIONS.some(a => a.native.includes(ch)), ch)
  })
})

describe('parseEbbCheat', () => {
  it('matches the word ebb, whatever was typed before, and no letter of it does anything else', async () => {
    const { parseEbbCheat } = await import('../renderer/systems/cheats.js')
    const { ACTIONS } = await import('../renderer/systems/bindings.js')
    for (const typed of ['ebb', 'xxEBB', 'ebbebb']) assert.equal(parseEbbCheat(typed), true)
    for (const typed of ['eb', 'ebbs', '']) assert.equal(parseEbbCheat(typed), false)
    for (const ch of 'eb') assert.ok(!ACTIONS.some(a => a.native.includes(ch)), ch)
  })
})

describe('parseNextCheat', () => {
  it('matches the word next, whatever was typed before, and no letter of it does anything else', async () => {
    const { parseNextCheat } = await import('../renderer/systems/cheats.js')
    const { ACTIONS } = await import('../renderer/systems/bindings.js')
    for (const typed of ['next', 'xxNEXT', 'nextnext']) assert.equal(parseNextCheat(typed), true)
    for (const typed of ['nex', 'nexts', '']) assert.equal(parseNextCheat(typed), false)
    for (const ch of 'next') assert.ok(!ACTIONS.some(a => a.native.includes(ch)), ch)
  })
})

describe('parsePlotCheat', () => {
  it('matches the word plot, whatever was typed before, and no letter of it does anything else', async () => {
    const { parsePlotCheat } = await import('../renderer/systems/cheats.js')
    const { ACTIONS } = await import('../renderer/systems/bindings.js')
    for (const typed of ['plot', 'xxPLOT', 'plotplot']) assert.equal(parsePlotCheat(typed), true)
    for (const typed of ['plo', 'plots', '']) assert.equal(parsePlotCheat(typed), false)
    for (const ch of 'plot') assert.ok(!ACTIONS.some(a => a.native.includes(ch)), ch)
  })
})

describe('parseGroveCheat', () => {
  it('matches the grove suffix, whatever was typed before', async () => {
    const { parseGroveCheat } = await import('../renderer/systems/cheats.js')
    assert.equal(parseGroveCheat('grove'), true)
    assert.equal(parseGroveCheat('xxGROVE'), true)
    assert.equal(parseGroveCheat('grov'), false)
    assert.equal(parseGroveCheat('grover'), false)
  })

  it('has no letter that also walks, strikes or opens anything', async () => {
    const { ACTIONS } = await import('../renderer/systems/bindings.js')
    for (const ch of 'grove') assert.ok(!ACTIONS.some(a => a.native.includes(ch)), ch)
  })
})
