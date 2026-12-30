// The Kalevanlinna map's own save. It is a text: an adventure's save (systems/adventure.js: what the body carries, the
// talents, the party, the clock), and beside it, under `life`, what is remembered of the map (life.js newRecord), where
// the party stands and what lies about. It has nothing to do with the Wilds' save. DOM-free: game.js knows where the
// text is kept (saveAPI).
//
//   life: { version, seed, where, at, day, sea, fire, blue, gone, lies, held, hurt, stocks }
//     seed         the new game's: what its chests hold comes from it
//     where, at    the map the party stands on (`outside` or a region) and its tile there; null: where all begins
//     day, sea     the mornings there have been; the ebbs that have run on the strand
//     fire, blue   the last blue fire the party stood by; the camps' fires that have turned blue
//     gone         who is dead and what is taken, by its name in the list, each with the day it went
//     seen         the landmarks the party has come to, by region (bark.js); a save from before the bark map has none
//     lies         what lies on the ground of each map, but for what the list has there: [{ x, y, contents }]
//     held         what each thief has of the party's, by its name
//     hurt         the health of each who keeps its wounds and has some (a save of the mountain's time has neither)
//     stocks       the city's day on which the party sat in the stocks (kaleva-town.js), if it ever did
//     sampo        how far the city's long story has come: { flags } (wilds/city/sampo.js)
import { REGIONS } from './kaleva.js'
import { newRecord, lookRound, VERSION } from './life.js'
import { normalizeAdventureSave, bodyRecord } from '../systems/adventure.js'
import { partyRecord } from '../systems/party.js'
import { surfaceOf } from './kaleva-indoors.js'

const EVERY = 20, LEAST = 1   // seconds from one save to the next: of its own accord, and when it is asked for

export const freshSave = seed => Object.assign(normalizeAdventureSave(null), { life: newRecord(seed) })

// All of it as it is at this moment. (Whoever has died since the last look round is noted first: he must not live on in
// the save while what he left lies there.) What somebody carries who will not be there again, one dead and not yet
// buried or one who was called, lies where he is; a chest that bites is a chest again, and holds it.
export function writeLife(now, pocket, life, save) {
  const state = surfaceOf(now)   // (in a house of the city: as if the party stood before its door)
  lookRound(state, pocket, life)
  // (the driven one is `state.player`: in the frame of a door the party has not taken the new body in yet, party.js adoptLead)
  const lead = state.player, lies = {}, held = {}, hurt = {}
  for (const [map, list] of Object.entries({ ...pocket.kept, [pocket.where]: state.entities })) {
    const here = []
    for (const { type, x, y, contents, price, lifeKey, hp, maxHp, loot, lootDropped } of list) {
      if (type === 'floating_item' && !price && !lifeKey) here.push({ x, y, contents })
      if (hp > 0 && hp < maxHp && life.by.get(lifeKey)?.scars) hurt[lifeKey] = hp
      if (!loot || lootDropped) continue
      if (!(hp > 0) || !lifeKey) here.push({ x, y, contents: loot })
      else if (life.by.get(lifeKey)?.what !== 'chest') held[lifeKey] = loot
    }
    if (here.length) lies[map] = here
  }
  return JSON.stringify({ ...save, body: bodyRecord(lead), talents: lead.talents ?? [], party: state.party ? partyRecord(state.party) : null,
    life: { ...life.record, where: pocket.where, at: { x: lead.x, y: lead.y }, sea: pocket.regions.strand.tide.level, lies, held, hurt } })
}

// The save a text holds. No text: none. One that cannot be read, or of which any part is not what it should be: none
// either, and `broken`, so that the text is put aside and not written over.
export function readLife(text) {
  if (text === null) return { save: null, broken: false }
  try {
    const raw = JSON.parse(text)
    if (sound(raw)) return { save: normalizeAdventureSave(raw), broken: false }
  } catch { /* (broken) */ }
  return { save: null, broken: true }
}

const MAPS = ['outside', ...REGIONS], EBBS = 5
const whole = n => Number.isInteger(n) && n >= 0
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v)
const tile = v => plain(v) && whole(v.x) && whole(v.y)
const LIFE = {
  version: v => v === VERSION,
  seed: Number.isFinite,
  where: v => MAPS.includes(v),
  at: v => v === null || tile(v),
  day: whole,
  sea: v => whole(v) && v <= EBBS,
  fire: v => v === null || typeof v === 'string',
  blue: v => Array.isArray(v) && v.every(name => typeof name === 'string'),
  gone: v => plain(v) && Object.values(v).every(whole),
  lies: v => plain(v) && Object.entries(v).every(([map, list]) => MAPS.includes(map) && list.every(e => tile(e) && typeof e.contents.type === 'string')),
  held: v => v === undefined || (plain(v) && Object.values(v).every(c => typeof c.type === 'string')),
  seen: v => v === undefined || (plain(v) && Object.entries(v).every(([map, list]) => REGIONS.includes(map) && Array.isArray(list) && list.every(id => typeof id === 'string'))),
  hurt: v => v === undefined || (plain(v) && Object.values(v).every(n => Number.isInteger(n) && n > 0)),
  stocks: v => v === undefined || whole(v),
  sampo: v => v === undefined || (plain(v) && plain(v.flags)),
}
const sound = raw => plain(raw) && plain(raw.progress) && Number.isFinite(raw.clock) && (raw.body === null || plain(raw.body)) &&
  plain(raw.life) && Object.entries(LIFE).every(([key, fits]) => fits(raw.life[key]))

// Something was won or lost for good: it is written as soon as may be. Whether it is time to write is asked once a frame.
export const askSave = life => { life.asked = true }
export function saveDue(life, delta) {
  life.since += delta
  if (life.off || life.since < (life.asked ? LEAST : EVERY)) return false
  life.since = 0
  life.asked = false
  return true
}
