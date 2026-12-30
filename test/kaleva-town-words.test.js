// What the city's people say on the Kalevanlinna map beside the town's own lines (renderer/data/kaleva-town.js): a word
// about the three regions, what has been done there, and the crier's news of it. By the game's own code (helpers/life.js).
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LOCAL, NEWS, TALE, localLine, newsOf, GATE_SIGNS, COACH_LINE } from '../renderer/data/kaleva-town.js'
import { CHAINS } from '../renderer/pocket/kaleva-chain.js'
import { REGIONS } from '../renderer/pocket/kaleva.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { linesFor } from '../renderer/wilds/city/lines.js'
import { crierNews } from '../renderer/wilds/city/crier.js'
import { tellingFor, namedLines, questKey, GIFT_TOAST } from '../renderer/wilds/city/sampo.js'
import { moodOf } from '../renderer/wilds/city/runtime.js'
import { drainToasts, sayDuration, SAY_MAX } from '../renderer/systems/feedback.js'
import { cityFor } from '../renderer/wilds/city/build.js'
import { cityCtx } from '../renderer/wilds/city/walkers.js'
import { DAY_LENGTH } from '../renderer/data/weather.js'

const NOON = 0.5 * DAY_LENGTH, NIGHT = 0.9 * DAY_LENGTH
const GUARDIANS = { mountain: 'mountain/bowl/pohjanvahti-1', marsh: 'marsh/pond/hauki-1', strand: 'strand/pier/ikuturso-1' }
const folk = cityCtx(cityFor(7), 7).folk
const grown = folk.filter(p => p.age !== 'child' && p.job !== 'watch' && !p.id.startsWith('named:') && !p.id.startsWith('watch:'))
const regionOf = line => REGIONS.find(r => [...LOCAL[r].open, ...LOCAL[r].won].includes(line))
before(ready)

test('one in three of the grown has a word about a region, and each region is named by five at least, before and after', () => {
  for (const gone of [{}, { [GUARDIANS.marsh]: 0 }, Object.fromEntries(Object.values(GUARDIANS).map(n => [n, 0]))]) {
    const said = grown.map(p => localLine(p, gone)).filter(Boolean)
    assert.ok(Math.abs(said.length / grown.length - 1 / 3) < 0.1, `${said.length} of ${grown.length}`)
    for (const r of REGIONS) assert.ok(said.filter(l => regionOf(l) === r).length >= 5, r)
  }
  for (const p of folk) if (!grown.includes(p)) assert.equal(localLine(p, {}), null, p.id)
})

test('every way they tell of begins at a landmark on that region\'s signpost, or at its gate', () => {
  const ways = { mountain: /\bNorth gate\b/, marsh: /\bWest gate\b/, strand: /\bharbour\b/ }
  for (const r of REGIONS) {
    const names = [...CHAINS[r].marks.map(([, name]) => name), CHAINS[r].place].map(n => n.replace(/^the /, ''))
    assert.ok(LOCAL[r].open.some(l => ways[r].test(l)), `${r}: nobody says which gate`)
    for (const line of LOCAL[r].open) assert.ok(names.some(n => line.includes(n)) || /hermit|pond/.test(line), `${r}: ${line}`)
    // and all the landmarks are named by somebody
    for (const [, name] of CHAINS[r].marks) assert.ok(LOCAL[r].open.some(l => l.includes(name.replace(/^the /, ''))), `${r}: nobody names ${name}`)
  }
})

test('with its guardian dead nobody sends the party to a region any more', () => {
  for (const r of REGIONS) {
    const said = new Set(grown.map(p => localLine(p, { [GUARDIANS[r]]: 3 })).filter(Boolean))
    assert.deepEqual([...said].filter(l => LOCAL[r].open.includes(l)), [], r)
    assert.ok([...said].some(l => LOCAL[r].won.includes(l)), r)
    for (const o of REGIONS) if (o !== r) assert.ok([...said].some(l => LOCAL[o].open.includes(l)), `${r} done, and nobody tells of ${o}`)
  }
})

test('the crier calls a deed when it is done, and not before; each is somebody of the list', () => {
  const names = REGIONS.flatMap(r => LIFE[r].places.flatMap(p => p.who.map(([id]) => `${r}/${p.id}/${id}`)))
  assert.equal(Object.keys(NEWS).length, 6)
  assert.deepEqual(newsOf({}), [])
  for (const name of Object.keys(NEWS)) {
    assert.ok(names.includes(name), name)
    assert.deepEqual(newsOf({ [name]: 2 }), [NEWS[name]])
  }
  for (const n of Object.values(GUARDIANS)) assert.ok(n in NEWS, n)
})

test('in the game: by day in the street and behind a door, by night and to one the watch is after not', () => {
  const lines = w => [...w.state.cityRun.people.values()].flatMap(p => p.lines).filter(l => regionOf(l))
  const w = lived({ town: true, clock: NOON }).run(0.2)
  assert.ok(lines(w).length >= 25, `${lines(w).length}`)
  assert.ok(w.state.entities.filter(e => e.cityKey !== undefined).some(e => e.lines?.some(regionOf)), 'nobody near says any')
  w.state.cityRun.crime.level = 'wanted'; w.run(0.2)
  assert.deepEqual(lines(w), [])
  assert.deepEqual(lines(lived({ town: true, clock: NIGHT }).run(0.2)), [])
  // a resident says his own at home too
  const v = lived({ town: true, clock: NOON }), at = [...v.state.cityRun.people.values()].find(p => p.mode === 'indoors' && p.lines.some(regionOf))
  const said = at.lines.find(regionOf)
  v.enter(at.door)
  assert.ok(v.state.entities.find(e => e.id === at.id).lines.includes(said))
})

test('in the game: the word changes in the moment the guardian falls, and the crier has it', () => {
  const w = lived({ town: true, clock: NOON }).run(0.2), said = () => new Set([...w.state.cityRun.people.values()].flatMap(p => p.lines).filter(regionOf))
  const calls = () => crierNews(w.pocket.town, 7, 0)
  assert.ok([...said()].some(l => LOCAL.marsh.open.includes(l)))
  assert.ok(!calls().includes(NEWS[GUARDIANS.marsh]))
  w.save.life.gone[GUARDIANS.marsh] = 0
  w.run(0.1)
  assert.ok(![...said()].some(l => LOCAL.marsh.open.includes(l)) && [...said()].some(l => LOCAL.marsh.won.includes(l)))
  assert.ok(calls().includes(NEWS[GUARDIANS.marsh]))
})

test('the Wilds\' own lines and news are what they were', () => {
  const p = grown[0], mood = { night: false, crime: 'calm' }
  assert.ok(linesFor(p, mood) === linesFor(p, { ...mood, local: null }), 'the shared list itself')
  assert.ok(linesFor(p, mood) === linesFor(p, { ...mood, local: () => null }))
  assert.deepEqual(linesFor(p, { ...mood, local: () => 'x' }), [...linesFor(p, mood), 'x'])
  assert.deepEqual(crierNews({}, 7, 3).length, 3)
})

test('every word is short enough to be read, and none names a place of the Wilds', () => {
  const all = [...REGIONS.flatMap(r => [...LOCAL[r].open, ...LOCAL[r].won]), ...Object.values(NEWS), ...Object.values(GATE_SIGNS).flat(), COACH_LINE]
  assert.equal(new Set(all).size, all.length - (Object.values(GATE_SIGNS).flat().length - new Set(Object.values(GATE_SIGNS).flat()).size))
  for (const line of all) {
    assert.ok(sayDuration(line) < SAY_MAX, `too long: ${line}`)
    assert.doesNotMatch(line, /Koivula|Lehtomäki|Päivölä|Sampo|Louhi|village|Wilds/, line)
  }
})

// ---- the Sampo's story: where its three pieces are

const MARKS = { sea: ['the long pier', /south/], mountain: ['the copper bowl', /north/], marsh: ['the stone faces', /west/] }
const read = 15 * 7   // letters: as long as a bubble stays up (systems/feedback.js SAY_MAX)

test('Seppo tells where the pieces are by this map\'s landmarks, says it again of those still wanted, and so does the note', () => {
  for (const [kind, [name]] of Object.entries(MARKS)) {
    const { marks, place } = CHAINS[{ sea: 'strand' }[kind] ?? kind]
    assert.ok([place, ...marks.map(([, n]) => n)].includes(name), name)
  }
  const w = lived({ town: true, clock: NOON }).run(0.2), { town } = w.pocket, f = town.sampo.flags
  const seppo = () => w.state.cityRun.people.get('named:seppo').lines[0].toLowerCase()
  Object.assign(f, { heard: true, mark: true })
  const told = tellingFor('named:seppo', town).lines
  for (const l of told) assert.ok(l.length <= read, l)
  for (const [name, side] of Object.values(MARKS)) assert.ok(told.some(l => l.includes(name) && side.test(l)), name)
  // (and what else he says is what he says in the Wilds)
  const wilds = tellingFor('named:seppo', { sampo: { flags: f } }).lines
  assert.deepEqual(told.filter(l => !wilds.includes(l)), TALE.pieces)
  assert.deepEqual(wilds.filter(l => !told.includes(l)).length, 1)

  f.smith = true
  w.run(0.2)
  const [note] = drainToasts(w.state).filter(t => t.title === GIFT_TOAST.title)
  for (const [name, side] of Object.values(MARKS)) { assert.ok(note.lines.join(' ').includes(name), name); assert.match(note.lines.join(' '), side) }
  for (const l of note.lines) assert.ok(l.length <= 52, l)
  for (const had of [[], ['sea'], ['sea', 'marsh']]) {
    for (const kind of had) f[kind] = true
    w.state.cityRun.quest = questKey(town)
    w.run(0.2)
    for (const [kind, [name, side]] of Object.entries(MARKS)) {
      assert.equal(seppo().includes(name) && side.test(seppo()), !had.includes(kind), `${name}, with ${had}`)
    }
    assert.ok(seppo().length <= read + 2, seppo())
  }
  // in the Wilds he has no such word, though the same lines were asked for here before
  assert.match(linesFor(w.state.cityRun.people.get('named:seppo').person, { quest: 'pieces' })[0], /^The sea, south of here\. The copper mountain, north\. The marsh, west\./)
})

test('indoors he says it too', () => {
  const w = lived({ town: true, clock: NOON }).run(0.2), f = w.pocket.town.sampo.flags
  Object.assign(f, { heard: true, mark: true, smith: true, gift: true })
  w.run(0.2)
  assert.ok(namedLines('seppo', questKey(w.pocket.town), moodOf(w.state.cityRun).tale)[0].includes('The copper bowl'))
})
