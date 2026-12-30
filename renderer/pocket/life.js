// The life of the Kalevanlinna map while it is played: the people, animals, fires and chests of its list
// (data/kaleva-life.js, read by life-list.js) put on the land, and what becomes of them from frame to frame.
// Whoever lives there keeps to a ground round its place (systems/ground.js), so that the safe path stays safe; and
// whoever the party has roused is back at its post, whole and calm, once the party is out of its sight for good.
// `record` is what is kept of it all between two visits (newRecord, life-save.js). DOM-free: the game's builder is
// passed in.
//
//   e.lifeKey   its name in the list
//   e.noRoll    it leaves coins but no roll where it dies: what a place holds lies in its chest
import { LIFE, START } from '../data/kaleva-life.js'
import { DAY_LENGTH } from '../data/weather.js'
import { entriesOf, placeOf, contentsOf, rollChest } from './life-list.js'
import { tickEnd } from './life-ends.js'
import { tickPike } from './life-marsh.js'
import { tickOgre, tickDrum } from './life-mountain.js'
import { tickStrandLife, workRound, owes, noteGiven, riseRound } from './life-strand.js'
import { settleZones, putParty } from './mouth-session.js'
import { noteMarks } from './bark.js'
import { nearestWalkable, unseen } from './common.js'
import { groundAlong, nearestOn } from '../systems/ground.js'
import { settle } from '../systems/brain.js'
import { buildNavGrid, findPath } from '../systems/nav.js'
import { leadOf } from '../systems/party.js'
import { BLUE_REST_TILES, FLARE_SECONDS } from '../systems/campfire.js'
import { sfx } from '../systems/sfx.js'
import { DAWN_AT } from '../systems/weather.js'
import { itemFromContents } from '../systems/inventory.js'
import { WEAPON_TYPES, isWalkable } from '../systems/entities.js'
import { asleep } from '../wilds/session.js'
import { clearOfTops } from '../wilds/over.js'

const S = 32
const GROUND = 14          // steps round its place's first post, unless the list says fewer: nobody of a place goes farther
const CALL_REACH = 8       // tiles within which one who was called looks for who called it
const CALLED_ROAM = 4      // steps its rounds lead from that one's post
const WIZARD_SIGHT = 10 * S
const BESIDE = 8           // tiles from where it was that a thing or the party is set down when a tree stands there again
const DAWN = DAWN_AT * DAY_LENGTH

// What is remembered of the map: what each part is stands at the head of life-save.js. (Where the party stands and what
// lies about is looked up when it is written; in between, `where`, `at` and `lies` are as they were read.)
export const VERSION = 1
export const newRecord = seed => ({ version: VERSION, seed, where: 'outside', at: null, day: 0, sea: 0, fire: null, blue: [], gone: {}, seen: {}, lies: { outside: START.lies.map(({ x, y, holds }) => ({ x, y, contents: contentsOf(holds) })) } })

// Everything of the list on its map, but for who and what is gone, and what lies about beside it. `build(spawns, map)`
// is the game's (game.js buildEntities); the map has just been entered (session.js enterPocket).
export function makeLife(state, pocket, { record, build }) {
  // (`count`: how many of the list were there at the last look; `asked`: something was won or lost for good since the
  // last save, `since` seconds ago; `off`: nothing is saved; `clock`: the hour at the last frame; `due`: who is to come
  // back; `said`: what the party has said once since it came to the map it is on; `later`: those of the list who are not
  // there yet, and not in `by`)
  const life = { pocket, record, build, by: new Map(), grounds: new Map(), where: pocket.where, count: -1, asked: false, since: 0, off: false, clock: Infinity, due: [], said: new Set(), later: [] }
  const { held = {}, hurt = {} } = record
  for (const region of Object.keys(pocket.regions)) {
    if (!LIFE[region]) continue
    for (const entry of entriesOf(region, record.seed)) {
      if (waits(life, entry)) { life.later.push(entry); continue }
      life.by.set(entry.name, entry)
      // (an opened chest stands open; one that bit is no chest any more)
      const gone = entry.name in record.gone
      if (gone && (entry.what !== 'chest' || entry.bites)) continue
      const e = born(life, entry)
      if (gone) Object.assign(e, { opening: true, frame: 2 })
      if (held[entry.name] && known(held[entry.name])) holding(e, held[entry.name])
      if (entry.scars) e.hp = Math.min(e.hp, hurt[entry.name] ?? e.hp)
      pocket.kept[region].push(e)
    }
  }
  for (const [where, things] of Object.entries(record.lies)) {
    const { map } = pocket.regions[where] ?? pocket.outside, list = where === pocket.where ? state.entities : pocket.kept[where]
    for (const { x, y, contents } of things) if (known(contents)) list.push(...build([{ kind: 'floating_pickup', contents, ...(nearestWalkable(map, x, y, BESIDE) ?? { x, y }) }], map))
  }
  // (A way is looked for on the strand once, now: after each ebb nav.js then makes all that a search needs anew, a little a
  // frame, and not in the frame in which somebody first looks for one.)
  const { stand, at } = LIFE.strand.places[0]
  findPath(buildNavGrid(pocket.regions.strand.map), ...stand, ...at)
  settleZones(state, pocket)
  life.due = overdue(life)
  return life
}

// Whether it is not there yet: the sea has still to draw back from its place, or what it waits for is not gone.
const waits = ({ pocket, record: { gone } }, { ebb = 0, after }) => ebb > pocket.regions.strand.tide.level || (!!after && !(after in gone))

// (A thing the game's tables no longer have is not there any more.)
const known = c => c.type === 'coins' || (c.type === 'weapon' ? !!WEAPON_TYPES[c.weaponType] : !!itemFromContents(c))

// One of the list, made as the game makes it, in its region's own tiles.
function born(life, entry) {
  const { map } = life.pocket.regions[entry.region], { holds } = entry
  const contents = holds && (holds.rung ? rollChest(life.record.seed, entry.name, holds.rung) : contentsOf(holds))
  const [e] = life.build([{ ...entry.spawn, ...(contents && { contents }) }], map)
  e.lifeKey = entry.name
  if (entry.what === 'fire' && (entry.blue || life.record.blue.includes(entry.name))) e.blue = true
  if (entry.afar) map[entry.y][entry.x].losBeacon = true   // (systems/entities.js computePlayerFOV)
  if (e.maxHp === undefined) return e
  e.noRoll = true
  if (entry.hp) e.hp = e.maxHp = entry.hp
  if (entry.den) e.den = { ...entry.den }
  if (e.type === 'wizard') e.sight = WIZARD_SIGHT
  // (one that lives in the water goes by its lairs; the pike's: life-marsh.js)
  if (entry.lairs) e.lurkSpots = entry.lairs.map(([x, y]) => ({ x, y }))
  const cell = map[entry.y][entry.x]
  if ((!['beast', 'risen'].includes(entry.what) || e.type === 'rantarapu') && isWalkable(cell.tile, cell)) settle(e, map, groundFor(life, entry), entry.roam)
  // (the walrus and his gong know their ring, and each other, by its middle; he sits down again where he was made)
  if (entry.ring) { const [x, y, ring] = entry.ring; Object.assign(e, { home: { x, y }, ring }) }
  if (e.type === 'mursu') owes(life, e)
  return e
}

// A thief with what it took from the party (systems/monsters/para.js); one that has a den has got there with it.
function holding(e, loot) {
  e.loot = loot
  if (e.den) Object.assign(e, { ...e.den, px: e.den.x * S + S / 2, py: e.den.y * S + S / 2 })
}

// One ground for all of a place, round the post of its first one, or round itself for a chest that bites; one for each
// of the few on the path; for one with two places (the ogre, a thief with a den) round both and all along the way
// between; and for the captain's all along his round, as far off each stretch of it as the list says.
const groundKey = entry => (entry.place ? `${entry.region}/${entry.place}` : entry.name)
function groundFor(life, entry) {
  const key = groundKey(entry)
  if (entry.round && !life.grounds.has(key)) while (!readyRound(life, entry));
  if (!life.grounds.has(key)) {
    const { map } = life.pocket.regions[entry.region], place = placeOf(entry.name), first = place?.who[0]
    const post = first ? first.slice(1, 3) : [entry.x, entry.y], other = entry.den ? [entry.den.x, entry.den.y] : LIFE[entry.region].places.find(p => p.of === entry.name)?.bed
    const way = other ? findPath(buildNavGrid(map), ...post, ...other).map(t => [t.x, t.y]).filter((_, i, all) => i % 7 === 6 || i === all.length - 1) : []
    life.grounds.set(key, groundAlong(map, [post, ...way].map(p => [...p, place?.ground ?? GROUND])))
  }
  return life.grounds.get(key)
}

// A chest that bites has got up (game.js): it keeps its name, and to a ground round where it lay.
export function settleIn(life, e, name) {
  const entry = life.by.get(name)
  if (!entry) return
  e.lifeKey = name
  e.noRoll = true
  settle(e, life.pocket.regions[entry.region].map, groundFor(life, entry), entry.roam ?? 0, entry)
}

// Once a surface frame, after the map under the party is settled (session.js tickPocket).
export function tickLife(state, pocket, life, delta, { clock = 0 } = {}) {
  if (life.where !== pocket.where) {
    rest(state, life, life.where, () => true)
    life.where = pocket.where
    life.said.clear()
  }
  const lead = leadOf(state)
  rest(state, life, pocket.where, e => asleep(e, lead))
  for (const e of state.entities) if (called(e) && !e.ground) join(state, life, e)
  const sea = pocket.regions.strand.tide.level
  if (sea !== life.record.sea) { life.record.sea = sea; life.asked = true }
  if (life.clock < DAWN && clock >= DAWN) { life.record.day++; life.due = overdue(life) }
  if (life.later.length && !pocket.regions.strand.map._navJob) bring(state, pocket, life)
  if (life.due.length) comeBack(state, pocket, life, lead)
  lookRound(state, pocket, life)
  if (pocket.where === 'mountain') { tickOgre(state, life, delta, life.clock, clock); tickDrum(state, life.clock, clock) }
  if (pocket.where === 'marsh') tickPike(state, pocket, life)
  if (pocket.where === 'strand') tickStrandLife(state, life, delta, life.clock, clock)
  tickEnd(state, pocket, life, clock)
  if (noteMarks(pocket, life, lead)) life.asked = true
  life.clock = clock
  standBy(state, life, lead)
}

// Whom an ebb brings, and whoever waited for something else, is there from the next frames on, one a frame: first when the
// view is home, for while it is out the world stands still. (And not before the ways over what it has bared are known:
// nav.js dropNav.) Those who wait for the same thing come together, and round whoever took it. The captain and
// his come last, for his round is worked out before that, a little a frame, and so is his ground.
function bring(state, pocket, life) {
  const due = life.later.filter(entry => !waits(life, entry)), first = due.find(entry => !entry.round) ?? due[0]
  if (!first || !readied(life, first)) return
  const come = first.after ? life.later.filter(entry => entry.after === first.after) : [first]
  life.later = life.later.filter(entry => !come.includes(entry))
  life.count = -1   // (as in comeBack)
  const made = come.map(entry => { life.by.set(entry.name, entry); return born(life, entry) })
  if (first.after) riseRound(state, pocket, made, life.by.get(first.after))
  for (const e of made) takePost(state, pocket, first.region, e)
}

// Whether there is a ground for him to stand on; if not, that is this frame's work.
function readied(life, entry) {
  if (life.grounds.has(groundKey(entry)) || !['who', 'way'].includes(entry.what) || entry.lairs) return true
  if (entry.round) readyRound(life, entry)
  else groundFor(life, entry)
  return false
}
function readyRound(life, entry) {
  const ground = workRound(life, life.pocket.regions[entry.region].map)
  if (ground) life.grounds.set(groundKey(entry), ground)
  return !!ground
}

// Each morning the few on the path, the animals, what is for sale and what lies on the wet sand are there again, those
// who went before it: one a frame, and only where the party cannot see it. (A thief only while the witch lives whom it
// brings things to, and a ware only while its trader does.)
const returns = ({ by, record: { gone } }, name) => !!by.get(name)?.back && !(by.get(name).of in gone)
const overdue = life => Object.keys(life.record.gone).filter(name => returns(life, name) && life.record.gone[name] < life.record.day)
function comeBack(state, pocket, life, lead) {
  const name = life.due.shift(), entry = life.by.get(name), { region } = entry
  if (!returns(life, name)) return
  const eye = pocket.where === region ? lead : pocket.where === 'outside' ? pocket.regions[region].topology.toDeep(lead.x, lead.y) : null
  if (eye && !unseen(eye, entry)) { life.due.push(name); return }
  delete life.record.gone[name]
  life.count = -1   // (somebody else may have died in this frame: then the number is the same)
  takePost(state, pocket, region, born(life, entry))
}
// One made anew stands at its post, on its region's map, or on the outside's where the mouth shows it from there.
function takePost(state, pocket, region, e) {
  (pocket.where === region ? state.entities : pocket.kept[region]).push(e)
  settleZones(state, pocket)
}

// The party has fallen (game.js has set all three on their feet, whole). The great ones it fought and the guardian are
// at their posts again, whole, and whom they called is gone; the others go home, and are whole once it is out of their
// sight (rest). It wakes by the last blue fire it stood at, or where it began if there was none. Returns what is said.
const isGreat = ({ great, place, region, name }) => great || (['seat', 'end'].includes(placeOf(name)?.kind) && name === `${region}/${place}/${placeOf(name).who[0][0]}`)
export function wakeParty(state, pocket, life) {
  rest(state, life, pocket.where, e => called(e) || isGreat(life.by.get(e.lifeKey)))
  life.asked = true
  return toFire(state, pocket, life)
}

// The party of a game gone on with, set down on the tile it stood on, or the nearest it can stand on; if there is none,
// as it wakes.
export function goOn(state, pocket, life) {
  const { where, at } = life.record
  if (!at) return
  const to = nearestWalkable((pocket.regions[where] ?? pocket.outside).map, at.x, at.y, BESIDE)
  if (to) putParty(state, pocket, where, to)
  else toFire(state, pocket, life)
}

function toFire(state, pocket, life) {
  const fire = life.by.get(life.record.fire)
  if (!fire) { putParty(state, pocket, 'outside', pocket.outside.spawn); return START.wakes }
  // (before the fire, or else beside it)
  putParty(state, pocket, fire.region, nearestWalkable(pocket.regions[fire.region].map, fire.x, fire.y + 1, 2) ?? fire)
  return placeOf(fire.name).wakes
}

// The cheat `next`: the places one after the other, in the list's order and round again, each from where one sees it; in
// a region the last one was not of, from that region's first. `ebb`: how many must have run on the strand. From the first
// one on nothing of this game is saved.
export function nextPlace(life) {
  const all = Object.entries(LIFE).flatMap(([region, { places }]) => places.map(({ stand, title, ebb = 0 }) => ({ region, at: stand, title, ebb })))
  const { where } = life.pocket, here = all.findIndex(p => p.region === where), last = all[life.next]
  life.off = true
  life.next = here >= 0 && last?.region !== where ? here : ((life.next ?? -1) + 1) % all.length
  return all[life.next]
}

// Who of the list is gone since the last look. They are counted every frame, and looked for by name, on every map, only
// when the number has changed. Whoever is falling is dead already, and an opened chest (it stays, open) is empty.
const there = e => e.lifeKey !== undefined && !e.opening && (e.maxHp === undefined || (e.hp > 0 && !(e.dying > 0)))
export function lookRound(state, pocket, life) {
  noteGiven(state.entities, life)
  let count = 0
  for (const e of state.entities) if (there(e)) count++
  if (count === life.count) return
  life.count = count
  const left = new Set()
  for (const list of [state.entities, ...Object.values(pocket.kept)]) for (const e of list) if (there(e)) left.add(e.lifeKey)
  for (const name of life.by.keys()) if (!left.has(name) && !(name in life.record.gone)) fell(state, pocket, life, name)
}

// One of the list is gone: dead, or a chest opened. The fire of a camp burns blue when nobody of it is left.
export function fell(state, pocket, life, name) {
  const { record } = life, { region } = life.by.get(name)
  record.gone[name] = record.day
  life.asked = true
  for (const p of LIFE[region].places) {
    const people = p.of ? [p.of] : p.who.map(([id]) => `${region}/${p.id}/${id}`), key = `${region}/${p.id}/fire`
    if (!p.fire || p.blue || !people.includes(name) || !people.every(n => n in record.gone) || record.blue.includes(key)) continue
    record.blue.push(key)
    for (const list of [state.entities, ...Object.values(pocket.kept)]) {
      const fire = list.find(e => e.lifeKey === key)
      if (!fire) continue
      fire.blue = true
      if (list === state.entities) flare(state, fire)
    }
  }
}

// The blue fire the driven hero stands by is where the party wakes when it falls.
function standBy(state, life, lead) {
  if (!(lead.hp > 0)) return
  const fire = state.entities.find(e => e.blue && e.lifeKey && Math.max(Math.abs(e.x - lead.x), Math.abs(e.y - lead.y)) <= BLUE_REST_TILES)
  if (!fire || fire.lifeKey === life.record.fire) return
  life.record.fire = fire.lifeKey
  life.asked = true
  flare(state, fire)
}

// It says so by flaring up once, with a sound and a ring over the ground.
function flare(state, fire) {
  fire.flare = FLARE_SECONDS
  sfx(state, 'fire-flare', { px: fire.px, py: fire.py })
  state.shockwaves.push({ px: fire.px, py: fire.py, t: 0, dur: 0.6, maxRadius: 2 * S, color: '#c4e2ff' })
}

// One that somebody called (the wizard's bats, the King's trolls, a witch's thieves) belongs to the ground of the place's
// people, and is set in the middle of the nearest tile of it: the wizard throws his out round him, over the edge or half
// into a wall.
const called = e => !!(e.summoned || e.summonedBy)
function join(state, life, e) {
  let by = null, near = CALL_REACH * S
  for (const o of state.entities) {
    const d = Math.hypot(o.px - e.px, o.py - e.py)
    if (o.ground && life.by.get(o.lifeKey)?.what === 'who' && d <= near) { by = o; near = d }
  }
  if (!by) return
  const { x, y } = nearestOn(by.ground, Math.floor(e.px / S), Math.floor(e.py / S))
  Object.assign(e, { x, y, px: x * S + S / 2, py: y * S + S / 2 })
  e.noRoll = true
  settle(e, state.map, by.ground, CALLED_ROAM, by.home)
}

// Everybody on map `where` who was after the party, or hurt, or one of the seal folk or of the risen who is not where it
// belongs, and is `far` from the party, is made anew at its post, and whoever was called is gone. (The post is on its own
// region's map: an animal has no ground, and may have come out by the mouth.)
// One with `scars` keeps its wounds, and stays as it is.
// What a thief has of the party's stays with it, but one with a den does not turn up there before the party's eyes: it
// is left where it is till they look away. What one held who was called lies where it stood.
function rest(state, life, where, far) {
  const { pocket } = life, list = where === pocket.where ? state.entities : pocket.kept[where], { map } = pocket.regions[where] ?? pocket.outside
  const roused = e => {
    if (e.maxHp === undefined || !(e.hp > 0) || e.dying > 0) return false
    if (called(e)) return true
    const entry = life.by.get(e.lifeKey)
    return !!entry && !entry.scars && (e.hp < e.maxHp || e.inCombat || (e.ai?.mode ?? 'patrol') !== 'patrol' || entry.what === 'chest' || ((!!e.post || entry.what === 'risen') && (e.x !== entry.x || e.y !== entry.y)))
  }
  const seen = e => e.den && e.loot && where === pocket.where && !unseen(leadOf(state), e.den)
  const goes = e => roused(e) && far(e) && !seen(e)
  noteGiven(list, life)
  if (!list.some(goes)) return
  const strays = []
  const left = list.flatMap(e => {
    if (!goes(e)) return [e]
    if (called(e)) return e.loot ? life.build([{ kind: 'floating_pickup', contents: e.loot, ...clearOfTops(map, e.x, e.y, e) }], map) : []
    const entry = life.by.get(e.lifeKey), anew = born(life, entry)
    if (e.loot && entry.what !== 'chest') holding(anew, e.loot)
    if (entry.region === where) return [anew]
    strays.push([entry.region, anew])
    return []
  })
  if (where === pocket.where) state.entities = left; else pocket.kept[where] = left
  for (const [region, e] of strays) takePost(state, pocket, region, e)
}
