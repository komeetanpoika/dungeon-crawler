// The Sampo's story on the Kalevanlinna map: what is kept of it, what the three regions leave for it, and the whole of it
// played from the crier's first call to either end, by the game's own code (helpers/life.js) on the real land.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { isWalkable, weaponContents } from '../renderer/systems/entities.js'
import { DAY_LENGTH } from '../renderer/data/weather.js'
import { lived, ready } from './helpers/life.js'
import { readLife } from '../renderer/pocket/life-save.js'
import { STEPS, ENDS as ENDINGS, flags, has, out, pick, toHall, toAnvil, until } from './helpers/story.js'
import { stageOf, JAW, PIECES, SAMPO, GIFT, crierDeeds, crierItem, BELLY } from '../renderer/wilds/city/sampo.js'
import { crierNews } from '../renderer/wilds/city/crier.js'
import { NEWS } from '../renderer/data/kaleva-town.js'

// (the sea as far out as it goes: Iku-Turso comes with the last ebb but one)
const story = (opts = {}) => lived({ town: true, sea: 5, ...opts })
// what the town knows after a step
const TOLD = { heard: 'heard', mark: 'mark', smith: 'pieces', mountain: 'pieces', three: 'words', words: 'forge', whole: 'whole', stolen: 'eagle', eagle: 'choice' }
// each region: who keeps its piece, what lies there when he is dead, and the flag that says that it has been handed over
const ENDS = [
  ['mountain', 'mountain/bowl/pohjanvahti-1', PIECES.mountain.item, 'mountain'],
  ['marsh', 'marsh/pond/hauki-1', PIECES.marsh.item, 'marsh'],
  ['marsh', 'marsh/pond/hauki-1', JAW, 'jaw'],
  ['strand', 'strand/pier/ikuturso-1', PIECES.sea.item, 'sea'],
]
const lies = (w, kind) => w.everything().filter(e => e.type === 'floating_item' && e.contents.type === kind).length
before(ready)

// ---- what is kept

test('a new game has the story at its beginning, and one without the townsfolk has none', () => {
  assert.equal(stageOf(story().pocket.town), 'luck')
  const w = lived({})
  assert.equal(w.pocket.town, null)
  assert.equal(readLife(w.text()).save.life.sampo, undefined)
})

test('how far it has come is in the save, and nothing is taken from there that the story does not know', () => {
  const w = story()
  flags(w).heard = true; flags(w).mark = true
  assert.deepEqual(readLife(w.text()).save.life.sampo.flags, { heard: true, mark: true })
  const raw = JSON.parse(w.text())
  Object.assign(raw.life.sampo.flags, { nonsense: true, smith: 'yes' })
  const g = story({ text: JSON.stringify(raw) })
  assert.deepEqual({ ...flags(g) }, { heard: true, mark: true })
  flags(g).smith = true
  assert.equal(readLife(g.text()).save.life.sampo.flags.smith, true, 'what comes after is not kept')
})

test('a save without it is sound, and one in which it is broken is not', () => {
  const raw = JSON.parse(story().text())
  delete raw.life.sampo
  assert.equal(stageOf(story({ text: JSON.stringify(raw) }).pocket.town), 'luck')
  for (const bad of [null, 3, [], {}, { flags: null }, { flags: [] }]) {
    raw.life.sampo = bad
    assert.deepEqual(readLife(JSON.stringify(raw)), { save: null, broken: true }, JSON.stringify(bad))
  }
})

// ---- what the regions leave

test('what its keeper leaves lies at the end of the region until Seppo or Väinö has it, and not after', () => {
  for (const [region, who, kind, flag] of ENDS) {
    const w = story().walkIn(region)
    w.kill(who).run(0.2)
    assert.equal(lies(w, kind), 1, `${kind}: not there`)
    // lost: it is there again
    w.state.entities = w.state.entities.filter(e => e.contents?.type !== kind); w.run(0.2)
    assert.equal(lies(w, kind), 1, `${kind}: lost for good`)
    // handed over: it is not
    w.state.entities = w.state.entities.filter(e => e.contents?.type !== kind)
    flags(w)[flag] = true
    w.run(0.2).walkOut().walkIn(region).run(0.2)
    assert.equal(lies(w, kind), 0, `${kind}: there a second time`)
    const g = story({ text: w.text() }); g.run(0.2)
    assert.equal(lies(g, kind), 0, `${kind}: there a second time in the game gone on with`)
  }
})

test('the crier calls the deeds of this map, and not the Wilds\' words for the same ones beside them', () => {
  const w = story(), { town } = w.pocket
  for (const [region, who] of ENDS) { w.walkIn(region); if (w.at(who)) w.kill(who); w.run(0.2).walkOut() }
  const calls = crierNews(town, 7, 3)
  for (const [, who] of ENDS) assert.equal(calls.filter(c => c === NEWS[who]).length, 1, who)
  assert.deepEqual(crierDeeds(town), [])
})

// ---- the whole of it

test('the story can be played from the first call to either end', () => {
  for (const end of ['fountain', 'castle']) {
    const w = story()
    assert.equal(crierNews(w.pocket.town, 7, 3)[0], crierItem(w.pocket.town))
    for (const [flag, play] of STEPS) {
      play(w)
      assert.equal(flags(w)[flag], true, `${end}: ${flag}`)
      if (TOLD[flag]) assert.equal(stageOf(w.pocket.town), TOLD[flag], `after ${flag}`)
    }
    assert.ok(has(w, SAMPO))
    ENDINGS[end](w)
    assert.deepEqual([stageOf(w.pocket.town), flags(w).paid, has(w, SAMPO), !!w.state.cave], [end, true, false, false])
    assert.deepEqual(Object.values(PIECES).map(p => has(w, p.item)), [false, false, false])
    assert.ok(has(w, GIFT) || w.lead.weapon.weaponType === GIFT || w.everything().some(e => e.contents?.weaponType === GIFT), 'Seppo\'s sword')
  }
})

test('the smith\'s sword never lies in a doorway, where taking it would lead into the house', () => {
  const w = story(), door = w.pocket.outside.doors.find(d => d.kind === 'smithy')
  w.put(door.x, door.y + 1).frame()
  Object.assign(flags(w), { heard: true, mark: true, smith: true })   // (they stand on his doorstep as he has said his last)
  w.run(0.2)
  const gift = w.state.entities.find(e => e.contents?.weaponType === GIFT)
  assert.ok(flags(w).gift && gift)
  assert.notDeepEqual([gift.x, gift.y], [door.x, door.y])
})

test('whichever of the three is driven is told, brings and sets down', () => {
  const w = story()
  for (const [flag, play] of STEPS.slice(0, 14)) {   // (as far as the Sampo under its lid: each step by the next of them)
    play(w)
    assert.equal(flags(w)[flag], true, flag)
    w.change()
  }
})

test('changing over in the middle of a telling does not end it', () => {
  const w = toHall(story().run(0.5))
  w.talk('named:count').run(1)
  const said = w.state.telling
  assert.ok(said)
  w.change().frame()
  assert.ok(w.state.telling === said)
  assert.equal(flags(w.listen()).heard, true)
})

test('beside the anvil an Archer or a Mage knows whose work it is, and a Warrior without a weapon what is missing', () => {
  const told = { heard: true, mark: true, smith: true, gift: true, mountain: true, marsh: true, sea: true, three: true, jaw: true, crack: true }
  for (const [mode, armed, line] of [['ranged', true, BELLY.blade], ['magic', true, BELLY.blade], ['melee', false, BELLY.unarmed], ['melee', true, null]]) {
    const w = story()
    Object.assign(flags(w), told)
    if (armed) w.lead.weapon = weaponContents(GIFT)
    while (w.lead.attackMode !== mode) w.change()
    toAnvil(w)
    const said = new Set()
    w.run(12, () => said.add(w.state.feedback.bubble?.text))
    assert.deepEqual([said.has(BELLY.blade), said.has(BELLY.unarmed)], [line === BELLY.blade, line === BELLY.unarmed], `${mode}, ${armed ? 'armed' : 'unarmed'}`)
  }
})

// ---- the cheat `plot`

test('typed again and again, the cheat leads through every scene, each ready to be played', () => {
  const w = story({ clock: 0.9 * DAY_LENGTH }), said = [], scenes = ['heard', 'mark', 'smith', 'three', 'crack', 'words', 'whole', 'stolen', 'eagle', 'fountain']
  // (first without playing any of them: each time another place, where the party can stand)
  for (const flag of scenes) {
    w.plot().run(0.2)
    const { x, y } = w.lead, cell = w.state.map[y][x]
    assert.ok(isWalkable(cell.tile, cell) && !w.state.cave, flag)
    assert.notEqual(flags(w)[flag], true, flag)
    said.push(w.state.feedback.banner?.text)
  }
  assert.equal(new Set(said).size, scenes.length, String(said))
  ENDINGS.fountain(w)
  assert.equal(stageOf(w.pocket.town), 'fountain')
  const { x, y } = w.lead
  w.plot()
  assert.deepEqual([w.lead.x, w.lead.y], [x, y], 'it is over')

  // and played, each from where the cheat has led
  const v = story()
  const play = { three: ['sea', 'mountain', 'marsh', 'three'], crack: ['jaw', 'crack'], whole: ['whole', 'forged'], stolen: ['set', 'turned', 'flood', 'stolen'] }
  for (const flag of scenes.slice(0, -1)) {
    v.plot().run(0.2)
    if (flag === 'words') pick(v, GIFT)
    for (const f of play[flag] ?? [flag]) { if (!flags(v)[f]) STEPS.find(([name]) => name === f)[1](v); assert.equal(flags(v)[f], true, `${flag}: ${f}`) }
    if (v.state.cave) out(v)
  }
})

test('the cheat keeps the save as it was before it, and leads out of a house, a region and the hands of the watch', () => {
  const w = story()
  toHall(w)
  w.plot()
  assert.ok(w.life.off)
  assert.equal(w.state.cave ?? null, null)
  w.walkIn('marsh').plot()
  assert.equal(w.pocket.where, 'outside')
  w.state.arrest = true
  until(w, () => w.lead.stocks, 'the stocks', 20)
  w.plot().run(0.5)
  assert.deepEqual([!!w.lead.stocks, w.state.cityRun.crime.level], [false, 'calm'])
})
