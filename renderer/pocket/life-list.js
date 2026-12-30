// The list of who lives on the Kalevanlinna map (renderer/data/kaleva-life.js) as the game takes it: one entry for
// every creature, fire, chest and thing, under the name the save knows it by, with what the game's builder is asked
// for. Pure.
import { LIFE, NAMED } from '../data/kaleva-life.js'
import { NPC_SPECIES } from '../data/npcs.js'
import { WARES } from '../data/tribes.js'
import { wareSpawn } from '../wilds/tribes-cast.js'
import { rollChestLoot } from '../systems/loot.js'
import { weaponContents, makeRangedContents, makeWandContents, makeShieldContents, makeWornContents, defaultGear } from '../systems/entities.js'
import { itemFromContents } from '../systems/inventory.js'
import { mulberry32, hashStr } from '../interior/rng.js'

// the list's words for the classic `monster` kind's variants; every other kind is the game's own name for it
const VARIANTS = { bat: 'weak', ghost: 'medium', spider: 'strong' }
const kindOf = id => id.slice(0, id.lastIndexOf('-'))

function spawnOf(name, id, x, y, { great, friend, trades, roam }) {
  // (a friend trades in what `trades` says, or else in what their kind does, and nothing harms them: data/coin.js,
  // systems/factions.js)
  const kind = kindOf(id), more = great ? { champion: true } : friend ? { vendor: trades ?? kind, safe: true, ...(roam && { roam }) } : {}
  if (VARIANTS[kind]) return { kind: 'monster', variant: VARIANTS[kind], x, y, ...more }
  if (kind in NPC_SPECIES) return { kind: 'npc', species: kind, id: name, x, y, ...more }
  return { kind, x, y, ...more }
}

// Everything of a region, in the list's order. `name` is region/place/thing, the few on the path under `way`, the
// animals under `beasts` and what the sea leaves under `shore`; `what` is who, fire, chest, thing, way or beast (those
// at a find are beasts too), and on the strand ware or risen; `back`: it comes back in the morning; `of` and `den`
// ({ x, y }): a thief's witch, and its tile at her fire, and `of` a ware's trader. `ebb`: how many ebbs it waits for;
// `after`: the name it waits for the going of; `round`, `ring` and `lairs` as the list has them.
// `seed`: a new game's, by which the captain's chests are dealt.
export function entriesOf(region, seed = 0) {
  const { places, way, beasts, shore = [] } = LIFE[region], out = []
  const add = (name, ebb, e, more) => out.push({ name, region, ...e, ...more, ...(ebb && { ebb }) })
  const someone = (what, p, id, x, y, { roam = 0, great, hp, scars, friend, trades, of, den, ebb } = {}, more) => {
    const name = `${region}/${p?.id ?? (what === 'way' ? 'way' : 'beasts')}/${id}`, first = p?.who[0]?.[0] === id
    add(name, ebb ?? p?.ebb, { place: p?.id ?? null, what, x, y, roam, spawn: spawnOf(name, id, x, y, { great, friend, trades, roam }), ...(great && { great }), ...(hp && { hp }), ...(scars && { scars }),
      ...(den && { of, den: { x: den[0], y: den[1] } }), ...(p?.ring && ['mursu', 'kumistin'].includes(kindOf(id)) && { ring: p.ring }), ...(p?.round && { round: p.round, rank: p.who.findIndex(w => w[0] === id) }), ...(p?.lairs && first && { lairs: p.lairs }) }, more)
  }
  const chest = (p, id, [x, y], { bites, ...holds }) => add(`${region}/${p.id}/${id}`, p.ebb, { place: p.id, what: 'chest', x, y, holds, spawn: { kind: 'chest', x, y, ...(bites && { mimic: true }) }, ...(bites && { bites }) })
  const thing = (place, id, x, y, holds, ebb, more) => add(`${region}/${place ?? 'shore'}/${id}`, ebb, { place, what: 'thing', x, y, spawn: { kind: 'floating_pickup', x, y, contents: holds ? contentsOf(holds) : thingOf(kindOf(id)) } }, more)
  for (const p of places) {
    const wild = p.kind === 'find'
    for (const [id, x, y, more] of p.who) someone(wild ? 'beast' : 'who', p, id, x, y, { roam: p.roam, friend: p.kind === 'friend' && !p.tribe, ...more }, wild && { back: true })
    if (p.fire) add(`${region}/${p.id}/fire`, p.ebb, { place: p.id, what: 'fire', x: p.fire[0], y: p.fire[1], spawn: { kind: 'campfire', x: p.fire[0], y: p.fire[1] }, ...(p.blue && { blue: true }), ...(p.afar && { afar: true }) })
    if (p.chest) chest(p, 'chest', p.chest, { ...p.holds, ...(p.bites && { bites: true }) })
    if (p.chests) { const dealt = dealtOut(p.deals, mulberry32(hashStr(`${seed} ${region}/${p.id}/chests`))); p.chests.forEach((at, i) => chest(p, `chest-${i + 1}`, at, dealt[i])) }
    for (const [id, x, y, holds] of p.lies ?? []) thing(p.id, id, x, y, holds, p.ebb)
    for (const [id, x, y] of p.rise ?? []) someone('risen', p, id, x, y, {}, { after: `${region}/${p.id}/${p.lies[0][0]}` })
    for (const [id, x, y] of p.wares ?? []) add(`${region}/${p.id}/${id}`, p.ebb, { place: p.id, what: 'ware', x, y, spawn: wareSpawn(p.tribe, WARES.find(w => w.id === kindOf(id)), x, y), of: `${region}/${p.id}/${p.who[0][0]}`, back: true })
  }
  for (const [id, x, y, more] of way) someone('way', null, id, x, y, more, { back: true })
  for (const [id, x, y] of beasts) someone('beast', null, id, x, y, {}, { back: true })
  for (const [id, x, y, ebb] of shore) thing(null, id, x, y, null, ebb, { back: true })
  return out
}

// The same things in another order.
function dealtOut(things, rng) {
  const left = [...things]
  return things.map(() => left.splice(Math.floor(rng() * left.length), 1)[0])
}

const thingOf = type => (type === 'potion' ? { type, amount: 4 } : { type, count: 1 })

// The place a name belongs to; null for one on the path, for an animal, and for a name the list does not know.
export function placeOf(name) {
  const [region, id] = name.split('/')
  return LIFE[region]?.places.find(p => p.id === id) ?? null
}

// What a chest holds, as the game's chests hold it: { ring: 'miser' } → that ring.
const MAKERS = {
  weapon: key => ({ type: 'weapon', ...weaponContents(key) }), ranged: makeRangedContents, wand: makeWandContents, shield: makeShieldContents,
  head: makeWornContents, armor: makeWornContents, boots: makeWornContents, ring: makeWornContents,
}
export function contentsOf(holds) {
  const [type, key] = Object.entries(holds)[0]
  return MAKERS[type](key)
}

// Whom a rolled chest is rolled for: a party of three with Heavy steel and a Shortbow, whatever the party has when it
// gets there, so that what lies in a chest is settled when a new game begins.
const PARTY = {
  attackMode: 'melee', joinedClasses: ['melee', 'ranged', 'magic'], talents: ['heavy_steel'], gear: defaultGear(),
  weapon: null, ranged: null, wand: null, inventory: [itemFromContents(makeRangedContents('shortbow'))],
}
const DEPTH = { 1: 1, 2: 3, 3: 4, 4: 5 }   // a depth of the game whose chests are rolled at that rung
const idOf = c => `${c.type}:${c.gearType ?? c.weaponType}`

// The game's own chest roll at a rung (1 to 4), the same for one seed and one name; never one of the named things.
export function rollChest(seed, name, rung) {
  const rng = mulberry32(hashStr(`${seed} ${name}`))
  for (let n = 0; n < 50; n++) {
    const contents = rollChestLoot(DEPTH[rung], rng, PARTY)
    if (!NAMED.has(idOf(contents))) return contents
  }
  return { type: 'potion', amount: 4 }
}
