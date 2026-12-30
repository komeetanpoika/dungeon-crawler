// The Sampo's story on the Kalevanlinna map where a player leaves its path: saved in the middle, the pieces first,
// things put down and lost, blows at those who tell it, falls, and the days after its end. (Its steps: helpers/story.js.)
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { STEPS, ENDS, atLid, beat, building, by, find, besideOf, flags, hall, has, out, seppo, toChurch, toHall, tomorrow, toRoof, toAnvil, until } from './helpers/story.js'
import { addItem, makeItem } from '../renderer/systems/inventory.js'
import { weaponContents } from '../renderer/systems/entities.js'
import { stageOf, JAW, PIECES, SAMPO, GIFT, HERRING, FLOOD, BLOWS, FOUNTAIN_REST, ENDINGS } from '../renderer/wilds/city/sampo.js'
import { LID_BRIGHT, BLOW_GAP } from '../renderer/wilds/city/sampo-end.js'

before(ready)

const story = (opts = {}) => lived({ town: true, sea: 5, ...opts })
const again = w => lived({ town: true, text: w.text() })
const step = name => STEPS.find(([flag]) => flag === name)[1]
// a new game in which the story has come as far as that flag, and nothing is in the bag
const NAMES = STEPS.map(([flag]) => flag)
function told(flag, opts) {
  const w = story(opts)
  for (const name of NAMES.slice(0, NAMES.indexOf(flag) + 1)) flags(w)[name] = true
  w.lead.weapon = weaponContents(GIFT)
  return w.run(0.2)
}
const give = (w, kind) => { assert.ok(addItem(w.lead, makeItem(kind)).ok); return w }
const lose = (w, kind) => { w.lead.inventory.splice(w.lead.inventory.findIndex(i => i.kind === kind), 1); return w }
// how many of a thing there are that nobody sells: in the bag, on every map, and on every floor of the house the party is in
function count(w, kind) {
  const { state } = w, lists = [w.everything()]
  if (state.cave) lists.push(state.cave.surface.entities, ...[...building(w)?.floors ?? []].filter(([id]) => id !== building(w).at).map(([, f]) => f.entities))
  return w.lead.inventory.filter(i => i.kind === kind).length + new Set(lists.flat().filter(e => e.type === 'floating_item' && !e.price && e.contents.type === kind)).size
}

test('saved and gone on with after every flag, it goes on to its end, and is over there', () => {
  let w = story()
  for (const [flag, play] of STEPS) {
    play(w)
    assert.equal(flags(w)[flag], true, flag)
    const v = again(w)
    assert.deepEqual(flags(v), flags(w), flag)
    w = v.run(0.2)
  }
  w = again(ENDS.castle(w)).run(0.2)
  assert.deepEqual([stageOf(w.pocket.town), flags(w).paid, count(w, SAMPO)], ['castle', true, 0])
  assert.ok(find(toHall(w).run(0.1), LID_BRIGHT))
})

test('whoever beats the guardians before anyone has asked has nothing to fetch twice', () => {
  const w = story()
  for (const kind of Object.keys(PIECES)) beat(w, kind)
  const KINDS = [...Object.values(PIECES).map(p => p.item), JAW]
  assert.deepEqual(KINDS.map(kind => has(w, kind)), [true, true, true, true])
  const visits = w.kills
  for (const [flag, play] of STEPS.slice(0, NAMES.indexOf('crack') + 1)) {
    if (!flags(w)[flag]) play(w)   // (Seppo takes all three as he has said his last)
    assert.equal(flags(w)[flag], true, flag)
  }
  assert.equal(w.kills, visits)
  assert.deepEqual(KINDS.map(kind => count(w, kind)), [0, 0, 0, 0])
})

// where its keeper was, or the way by which one sees it
const vault = w => w.pocket.regions.mountain.place.points.find(p => p.label === 'vault')
const lies = (w, kind) => w.state.entities.filter(e => e.type === 'floating_item' && !e.price && e.contents.type === kind)

test('a piece put down in a house lies before its door, and its keeper\'s place has no second one', () => {
  const w = beat(story(), 'mountain'), { item } = PIECES.mountain
  toChurch(w).drop(item)
  assert.equal(count(w, item), 1)
  out(w)
  w.run(0.2)
  assert.equal(count(w, item), 1)
  if (has(w, item)) { w.drop(item); by(w, 'fountain') }
  w.walkIn('mountain').run(0.5)
  assert.equal(count(w, item), 1)
  const v = again(w.walkOut())
  assert.equal(count(v, item), 1)
})

test('a piece put down and forgotten lies where its keeper was as soon as one looks there, and one in sight stays', () => {
  for (const kind of [PIECES.marsh.item, JAW]) {
    const w = beat(story(), 'marsh'), { points } = w.pocket.regions.marsh.place, end = points.find(p => p.label === 'pier end')
    besideOf(w.walkIn('mountain'), vault(w)).drop(kind).walkOut()
    w.walkIn('marsh').run(0.5)
    assert.deepEqual([lies(w, kind).length, count(w, kind)], [0, 1], `${kind}: from the mouth on it stays where it is`)
    besideOf(w, end).frame()
    assert.equal(count(w, kind), 1, kind)
    const [thing] = lies(w, kind)
    assert.ok(has(w, kind) || Math.max(Math.abs(thing.x - end.x), Math.abs(thing.y - end.y)) <= 4, `${kind}: at the pier's end`)
    // put down there, in sight, it is not moved
    if (!has(w, kind)) w.put(thing.x, thing.y).frame()
    w.drop(kind)
    const [left] = lies(w, kind)
    w.run(0.5)
    assert.ok(lies(w, kind)[0] === left && count(w, kind) === 1, `${kind}: in sight`)
  }
})

// ---- the Sampo itself, made and not yet set down for good

const LAID = {
  'in the street': w => { by(w, 'fountain').drop(SAMPO); return by(w, 'smithy-anvil') },
  'in the church': w => { toChurch(w).drop(SAMPO); return by(out(w), 'fountain') },
  'in the great hall': w => { toHall(w).drop(SAMPO); return by(out(w), 'fountain') },
  'by the bowl in the mountain': w => {   // (the land by the mouth is on both maps)
    besideOf(w.walkIn('mountain'), vault(w)).drop(SAMPO)
    return w.walkOut()
  },
}
for (const flag of ['forged', 'eagle']) for (const [where, lay] of Object.entries(LAID)) {
  test(`the Sampo put down ${where} ${flag === 'eagle' ? 'after the eagle' : 'before it is under its lid'} can be had again, and there is one`, () => {
    const w = lay(give(told(flag), SAMPO))
    assert.deepEqual([has(w, SAMPO), count(w, SAMPO)], [false, 1])
    // Seppo has it until it is under its lid, and the roof once the eagle is beaten
    seppo(w).beside('named:seppo').run(1).listen().run(1)
    assert.deepEqual([has(w, SAMPO), count(w, SAMPO)], [flag === 'forged', 1], 'Seppo')
    if (flag === 'eagle') {   // (the way up is barred until it has been stolen)
      toRoof(w).run(0.5)
      assert.equal(count(w, SAMPO), 1, 'the roof')
      assert.ok(has(w, SAMPO) || lies(w, SAMPO).length === 1, 'it is there')   // (from before the keep's door they have it on the way)
      out(w)
    }
    assert.equal(count(again(w), SAMPO), 1, 'gone on with')
  })
}

test('the Sampo put down beside Seppo stays there: it is in sight', () => {
  const w = seppo(give(told('forged'), SAMPO)).drop(SAMPO), [thing] = lies(w, SAMPO)
  w.beside('named:seppo').frame()
  if (has(w, SAMPO)) w.drop(SAMPO)
  const [left] = lies(w, SAMPO)
  w.run(1).listen().run(1)
  assert.ok(thing && lies(w, SAMPO)[0] === left && !has(w, SAMPO) && count(w, SAMPO) === 1)
})

test('and lost it can be had again: from Seppo, or from the roof once the eagle is beaten', () => {
  const w = lose(give(told('forged'), SAMPO), SAMPO)
  assert.equal(count(w, SAMPO), 0)
  seppo(w).beside('named:seppo').run(1).listen()
  assert.deepEqual([has(w, SAMPO), count(w, SAMPO)], [true, 1])

  const v = told('eagle')
  toRoof(v).run(0.2)
  assert.equal(count(v, SAMPO), 1)
  out(v)   // (left there, it lies before the keep's door)
  assert.equal(count(v, SAMPO), 1)
  assert.equal(count(again(v), SAMPO), 1)
})

test('the herring all over the great hall stay in it, and what is paid there does not', () => {
  const w = told('turned'), were = count(w, HERRING)   // (the strand has its own)
  until(atLid(w), () => flags(w).flood, 'herring')
  assert.equal(count(w, HERRING), were + FLOOD)
  out(w)
  assert.equal(w.lying().filter(c => c.type === HERRING).length, 0)
  // (one the party has laid down itself goes before the door as anything does)
  give(w, HERRING)
  hall(w).drop(HERRING)
  out(w)
  assert.equal(count(w, HERRING), were + 1)

  const v = give(told('eagle'), SAMPO), before = v.lying().length
  ENDS.castle(v)
  assert.equal(v.lying().length + v.lead.inventory.length - before, ENDINGS.castle.loot)
})

// ---- blows and falls

test('one of the four struck down in the middle of the tale tells it the next day, when the law has had its way', () => {
  for (const [flag, id, place] of [['heard', 'named:count', toHall], ['smith', 'named:seppo', seppo], ['crack', 'named:vaino', toChurch], ['stolen', 'named:pohjanen', atLid]]) {
    const w = told(NAMES[NAMES.indexOf(flag) - 1] ?? 'none')
    place(w)
    if (id === 'named:pohjanen') until(w, () => w.state.telling, 'Granny')
    else w.talk(id).run(1)
    assert.ok(w.state.telling, id)
    w.strike(w.state.entities.find(e => e.id === id), 99).run(0.2)
    assert.equal(w.state.telling ?? null, null, id)
    assert.notEqual(flags(w)[flag], true, id)
    assert.equal(w.state.cave ?? null, null, `${id}: put out`)
    w.state.arrest = true
    until(w, () => !w.state.arrest && !w.lead.stocks, 'out of the stocks', 200)
    step(flag)(tomorrow(w))
    assert.equal(flags(w)[flag], true, id)
  }
})

test('who falls in the belly or on the roof wakes by a fire, and finds both as at the beginning', () => {
  const w = told('crack')
  toAnvil(w).run(0.1)
  for (let n = 0; n < BLOWS - 1; n++) w.swing().run(BLOW_GAP + 0.1)
  assert.equal(w.state.cave.blows, BLOWS - 1)
  w.fall()
  assert.equal(w.state.cave ?? null, null)
  toAnvil(w.run(0.5)).run(0.1)
  w.swing()
  assert.equal(w.state.cave.blows, 1)
  for (let n = 1; n < BLOWS; n++) w.run(BLOW_GAP + 0.1).swing()
  assert.equal(flags(w).words, true)

  const v = told('stolen')
  until(toRoof(v), () => v.state.entities.some(e => e.type === 'louhi'), 'the eagle', 5)
  v.state.entities.find(e => e.type === 'louhi').hp = 3
  v.fall()
  assert.equal(v.state.cave ?? null, null)
  until(toRoof(v.run(0.5)), () => v.state.entities.some(e => e.type === 'louhi'), 'the eagle', 5)
  const louhi = v.state.entities.find(e => e.type === 'louhi')
  assert.equal(louhi.hp, louhi.maxHp)
  assert.notEqual(flags(v).eagle, true)
})

// ---- after it

test('after either end the days go on: everybody is somewhere once, and the fountain heals or the lid shines', () => {
  for (const end of ['fountain', 'castle']) {
    let w = told('eagle')
    give(w, SAMPO)
    ENDS[end](w)
    w.mortal = true; w.lead.hp = 1
    by(w, 'fountain').run(FOUNTAIN_REST.every * 2.5)
    assert.equal(w.lead.hp, end === 'fountain' ? 3 : 1, end)
    w.mortal = false
    for (const load of [false, true]) {
      if (load) w = again(w)
      w.walkIn('mountain'); w.save.clock += 200; w.frame().walkOut().run(1)
      const ids = [...w.state.cityRun.people.keys()], here = w.state.entities.filter(e => e.type === 'npc' && ids.includes(e.id)).map(e => e.id)
      assert.equal(new Set(here).size, here.length, end)
      assert.ok(ids.length > 90, `${ids.length} people`)
      assert.equal(stageOf(w.pocket.town), end)
      assert.equal(count(w, SAMPO), 0)
    }
  }
})
