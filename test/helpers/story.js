// The Sampo's story on the Kalevanlinna map, step by step: what a player does for each of its flags, by the game's own
// code (helpers/life.js). Each step begins and ends out of doors, by day, and ends when its flag is set.
import { LID_TILE, PIECES, JAW, SAMPO, BLOWS, GIFT } from '../../renderer/wilds/city/sampo.js'
import { ANVIL_TILE, LID_BRIGHT, BLOW_GAP } from '../../renderer/wilds/city/sampo-end.js'
import { CRACK } from '../../renderer/interior/buildings/church.js'
import { BATTLEMENTS } from '../../renderer/interior/buildings/castle.js'
import { DAY_LENGTH, DAY_START } from '../../renderer/data/weather.js'
import { occupantsOf } from '../../renderer/wilds/city/runtime.js'
import { cityFor } from '../../renderer/wilds/city/build.js'
import { CITY_AT, KALEVA_SEED } from '../../renderer/pocket/kaleva.js'
import { nextTo } from './life.js'

const GUARDIANS = { mountain: ['mountain', 'mountain/bowl/pohjanvahti-1'], marsh: ['marsh', 'marsh/pond/hauki-1'], sea: ['strand', 'strand/pier/ikuturso-1'] }
export const flags = w => w.pocket.town.sampo.flags
export const has = (w, kind) => w.lead.inventory.some(i => i.kind === kind)
export const until = (w, ok, what, most = 60) => { for (let n = most * 30; !ok(); n--) { if (n < 0) throw new Error(`never: ${what}`); w.frame() } return w }
export const building = w => w.state.cave.building
const floor = w => building(w).floors.get(building(w).at)
export const find = (w, ...tiles) => { for (const [y, row] of w.state.map.entries()) for (const [x, c] of row.entries()) if (tiles.includes(c.overlay)) return { x, y }; throw new Error(`no ${tiles}`) }

// The hours in which everybody is at work. Outside them the party is off in the mountain until the next morning; as it
// comes back, everyone is where the clock says, as in play.
export function byDay(w) {
  return w.save.clock >= DAY_START - 5 && w.save.clock < DAY_START + 12 ? w : tomorrow(w)
}
export function tomorrow(w) {
  const { save } = w
  w.walkIn('mountain')
  if (save.clock >= DAY_START - 5) { save.clock = DAY_LENGTH - 0.01; w.frame().frame() }   // (over midnight as the game goes over it)
  save.clock = DAY_START
  return w.frame().walkOut().run(0.6)
}
// into that house, when the person is in it (the day's clock stands still under a roof)
function into(w, kind, id) {
  const door = w.pocket.outside.doors.find(d => d.kind === kind && !d.closed)
  const isIn = () => occupantsOf(w.state, door.label).some(p => p.id === id)
  if (!isIn()) until(by(w, 'fountain'), isIn, `${id} in the ${kind}`, 200)   // (nobody comes in past a party on the doorstep)
  w.enter(door)
  if (!w.state.cave) throw new Error(`the ${kind} is shut`)
  return w
}
// onto a stair or a shut door of this floor, and off it on the other side
const step = (w, { x, y }) => { w.frame().put(x, y).frame(); return w }
export const stairTo = (w, to) => step(w, floor(w).stairs.find(s => s.to.floor === to))
const through = (w, line) => step(w, floor(w).shut.find(s => s.line === line))
export const out = w => { while (building(w).at !== building(w).ground) stairTo(w, building(w).at === 'battlements' ? 'count' : building(w).ground); return w.leave() }
export const besideOf = (w, at) => w.put(...nextTo(w.state.map, at))
// (a piece by its name, a weapon by its kind)
export const pick = (w, kind) => { const e = w.state.entities.find(o => o.type === 'floating_item' && [o.contents.type, o.contents.weaponType].includes(kind)); if (!e) throw new Error(`no ${kind} here`); return w.put(e.x, e.y).frame() }
export const toHall = w => into(byDay(w), 'castle', 'named:count')
export const toChurch = w => into(byDay(w), 'church', 'named:vaino')
export const by = (w, spot) => { const { x, y } = cityFor(KALEVA_SEED).spots[spot]; return w.put(...nextTo(w.state.map, { x: x + CITY_AT.x, y: y + CITY_AT.y })) }
export const seppo = w => { by(byDay(w), 'smithy-anvil').run(0.5); return until(w, () => w.state.entities.some(e => e.id === 'named:seppo'), 'Seppo at his anvil') }

export const beat = (w, kind) => { const [region, who] = GUARDIANS[kind]; w.walkIn(region).kill(who).run(0.2); pick(w, PIECES[kind].item); if (kind === 'marsh') pick(w, JAW); return w.walkOut() }
const hand = kind => w => { seppo(w.listen()); w.beside('named:seppo'); until(w, () => flags(w)[kind], `Seppo takes the ${kind}`, 5); return w.listen() }

// into the great hall from out of doors, or down to it from the keep's roof
export function hall(w) {
  if (!w.state.cave) return toHall(w).listen()
  if (building(w).at === 'battlements') stairTo(w, 'count')
  return building(w).at === 'hall' ? w : stairTo(w, 'hall')
}
export const atLid = w => { hall(w); return besideOf(w, find(w, LID_TILE, LID_BRIGHT)) }
export const toRoof = w => { stairTo(toHall(w).listen(), 'count'); return through(w.listen(), BATTLEMENTS) }

// down through the crack, between the cold forge and the anvil
export function toAnvil(w) {
  stairTo(toChurch(w), 'crypt'); through(w.listen(), CRACK)
  const { x, y } = find(w, ANVIL_TILE)
  return w.put(x - 1, y)
}

// [flag, what is done for it], in the order in which they are told
export const STEPS = [
  ['heard', w => toHall(w).talk('named:count').listen().leave()],
  ['mark', w => { toHall(w).listen(); besideOf(w, find(w, LID_TILE)); return w.frame().listen().leave() }],
  ['smith', w => seppo(w).talk('named:seppo').listen()],
  ['gift', w => pick(w.run(0.2), GIFT)],   // (it lies beside him)
  ...Object.keys(PIECES).map(kind => [kind, w => hand(kind)(has(w, PIECES[kind].item) ? w : beat(w, kind))]),
  ['three', w => w.listen()],
  ['jaw', w => { toChurch(w).listen(); w.beside('named:vaino'); until(w, () => flags(w).jaw, 'Väinö takes the jaw', 5); return w.listen().leave() }],
  ['crack', w => toChurch(w).talk('named:vaino').listen().leave()],
  ['words', w => {
    toAnvil(w).run(0.1)
    while (w.lead.attackMode !== 'melee') w.change()   // (the blows are the Warrior's)
    for (let n = 0; n < BLOWS; n++) w.swing().run(BLOW_GAP + 0.1)
    until(w, () => building(w).at === 'crypt', 'he coughs', 10)
    return out(w.listen())
  }],
  ['whole', w => seppo(w).talk('named:seppo').listen()],
  ['forged', w => w.run(0.2)],
  ['set', w => { toHall(w).listen(); besideOf(w, find(w, LID_TILE)); return until(w, () => flags(w).set, 'it goes under its lid', 5) }],
  ['turned', w => until(atLid(w), () => flags(w).turned, 'the Count turns it')],
  ['flood', w => until(atLid(w), () => flags(w).flood, 'herring')],
  ['stolen', w => { until(atLid(w), () => flags(w).stolen, 'she thanks'); return w.listen().leave() }],
  ['eagle', w => {
    until(toRoof(w), () => w.state.entities.some(e => e.type === 'louhi'), 'the eagle', 5)
    const louhi = () => w.state.entities.find(e => e.type === 'louhi')
    louhi().hp = 1
    until(w, () => { if (louhi()) w.strike(louhi(), 5); return flags(w).eagle }, 'she can be struck')
    return pick(w.listen(), SAMPO)
  }],
]
export const ENDS = {
  castle: w => { atLid(w).listen(); until(w, w.asked, 'the lid asks', 5); return w.choose(true).run(0.2).listen().leave() },
  fountain: w => { if (w.state.cave) out(hall(w)); by(w, 'fountain'); until(w, w.asked, 'the fountain asks', 5); return w.choose(true).run(0.2).listen() },
}
