// What the birch-bark map of the Kalevanlinna map knows (renderer/pocket/bark.js): in the city where the party is, in a
// region only which landmarks it has come to, roughly how far it is to the next and roughly which way. The party walks
// the real land here (helpers/life.js).
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { ready, lived } from './helpers/life.js'
import { chainOf, barkOf, barkLine, COME, STEPS } from '../renderer/pocket/bark.js'
import { readLife } from '../renderer/pocket/life-save.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { REGIONS } from '../renderer/pocket/kaleva.js'

before(ready)

const FIRST = { mountain: [234, 446], marsh: [346, 247], strand: [267, 168] }
const look = w => barkOf(w.pocket, w.life, w.lead)
const on = (w, change = () => {}) => { const r = JSON.parse(w.text()); change(r.life); return lived({ text: JSON.stringify(r) }) }
const end = region => { const p = LIFE[region].places.find(q => q.kind === 'end'); return `${region}/${p.id}/${p.who[0][0]}` }

describe('the landmarks on the bark', () => {
  it('stand where the places of the list stand, the guardian\'s last', () => {
    const { pocket } = lived()
    for (const region of REGIONS) {
      const chain = chainOf(pocket, region), last = LIFE[region].places.find(p => p.kind === 'end').at
      assert.ok(chain.length === (region === 'mountain' ? 4 : 5), region)
      assert.ok(Math.hypot(chain.at(-1).x - last[0], chain.at(-1).y - last[1]) <= 10, `${region}: the guardian's place`)
    }
    const at = (region, id) => { const { x, y } = chainOf(pocket, region).find(m => m.id === id); return [x, y] }
    for (const [region, id, place] of [['mountain', 'leaning', 'stone'], ['marsh', 'birch', 'birch'], ['strand', 'tower', 'tower']]) {
      const [x, y] = at(region, id), [px, py] = LIFE[region].places.find(p => p.id === place).at
      assert.ok(Math.hypot(x - px, y - py) <= 10, `${region}: ${id}`)
    }
  })

  for (const region of ['mountain', 'marsh']) it(`are burnt in one after the other by whoever walks the shortest way: the ${region}`, () => {
    const w = lived({ where: region, at: FIRST[region] }), chain = chainOf(w.pocket, region), order = []
    const note = () => { for (const id of w.life.record.seen[region] ?? []) if (!order.includes(id)) order.push(id) }
    for (const { x, y } of chain) { const [sx, sy] = [x, y]; w.walkTo(sx, sy, note, () => Math.hypot(w.lead.x - sx, w.lead.y - sy) < COME - 1); w.frame(); note() }
    assert.deepEqual(order, chain.map(m => m.id))
  })

  it('are burnt in one after the other where the sea draws back: the strand', () => {
    const w = lived({ where: 'strand', at: FIRST.strand }), chain = chainOf(w.pocket, 'strand'), { tide } = w.pocket.regions.strand
    for (const [n, { id }] of chain.entries()) {
      const z = tide.zones[tide.level]
      w.walkTo((z.x0 + z.x1) >> 1, (z.y0 + z.y1) >> 1, null, () => !!w.state.ebb)
      do w.frame(); while (w.state.ebb)   // (while it draws back the world stands still)
      assert.deepEqual(w.life.record.seen?.strand, chain.slice(0, n + 1).map(m => m.id), `${id}: they stand at ${w.lead.x},${w.lead.y}, it at ${chain[n].x},${chain[n].y}`)
      for (let i = 0; i < 400 && w.pocket.regions.strand.map._navJob; i++) w.frame()
    }
  })

  it('are kept: gone on with, they are there, and a record that says nothing of them is as good', () => {
    const w = lived({ where: 'mountain', at: FIRST.mountain }), { x, y } = chainOf(w.pocket, 'mountain')[0]
    w.put(x, y + 3).frame()
    assert.deepEqual(w.life.record.seen, { mountain: ['boulder'] })
    assert.deepEqual(on(w).life.record.seen, { mountain: ['boulder'] })
    assert.deepEqual(look(on(w, life => { delete life.seen }).frame()).seen, ['boulder'], 'burnt in anew where it stands')
    for (const seen of [[], { mountain: 'boulder' }, { nowhere: [] }, { mountain: [3] }]) {
      const r = JSON.parse(w.text()); r.life.seen = seen
      assert.equal(readLife(JSON.stringify(r)).broken, true, JSON.stringify(seen))
    }
  })
})

describe('what the bark tells in a region', () => {
  it('is never where they are', () => {
    const w = lived({ where: 'marsh', at: FIRST.marsh }), view = look(w)
    assert.ok(!('x' in view) && !('y' in view), JSON.stringify(view))
  })

  it('is the next one, how far along they are and which way, and that is all: neither tells one tile from the one beside it', () => {
    const w = lived({ where: 'mountain', at: FIRST.mountain }), chain = chainOf(w.pocket, 'mountain'), seen = new Set()
    const first = look(w)
    assert.deepEqual([first.seen, first.next, first.won], [[], 'boulder', false])
    assert.ok(first.step < STEPS && first.step >= 0)
    const way = (from, to) => Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) & 7
    assert.equal(first.dir, way(w.lead, chain[0]))
    w.walkTo(chain[0].x, chain[0].y, () => seen.add(JSON.stringify(look(w))), () => Math.hypot(w.lead.x - chain[0].x, w.lead.y - chain[0].y) < COME - 1)
    assert.ok(seen.size > 2 && seen.size < 24, `${seen.size} different pictures on the way to the first`)
    w.frame()
    assert.deepEqual([look(w).seen, look(w).next, look(w).step], [['boulder'], 'leaning', 0])
    assert.equal(look(w).dir, way(w.lead, chain[1]))
  })

  it('leaves out one they went past without seeing it, and goes on from the furthest', () => {
    const w = lived({ where: 'mountain', at: FIRST.mountain }), { x, y } = chainOf(w.pocket, 'mountain')[1]
    w.put(x, y + 3).frame()
    assert.deepEqual([look(w).seen, look(w).next], [['leaning'], 'slag'])
  })

  it('blows no way at all beside what it leads to', () => {
    const w = lived({ where: 'mountain', at: FIRST.mountain }), { x, y } = chainOf(w.pocket, 'mountain').at(-1)
    w.put(x, y + 6).frame()
    assert.deepEqual([look(w).seen, look(w).next, look(w).dir, look(w).step], [['end'], 'end', null, STEPS - 1])
  })

  it('leads home when the guardian is dead, and says so in the city too', () => {
    const w = on(lived({ where: 'mountain', at: FIRST.mountain }), life => { life.gone[end('mountain')] = 0 }), view = look(w), { topology: T } = w.pocket.regions.mountain
    const home = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, 0)
    assert.deepEqual([view.won, view.next], [true, 'home'])
    assert.equal(view.dir, Math.round(Math.atan2(home.y - w.lead.y, home.x - w.lead.x) / (Math.PI / 4)) & 7)
    const city = look(lived({ text: JSON.stringify({ ...JSON.parse(w.text()), life: { ...JSON.parse(w.text()).life, where: 'outside', at: { x: 191, y: 158 } } }) }))
    assert.deepEqual(city, { where: 'outside', x: 191, y: 158, won: ['mountain'] })
  })

  it('has the fire they would wake at by the landmark nearest to it, and none that burns in another region', () => {
    const w = lived({ where: 'mountain', at: [229, 449] }).run(1)
    assert.equal(w.life.record.fire, 'mountain/fire/fire')
    assert.equal(look(w).wake, null, 'by no landmark yet: where the way begins')
    const { x, y } = chainOf(w.pocket, 'mountain')[1]
    w.put(x, y + 3).run(0.2)
    w.life.record.fire = 'mountain/stone/fire'
    assert.equal(look(w).wake, 'leaning')
    w.life.record.fire = 'marsh/birch/fire'
    assert.equal(look(w).wake, undefined)
  })
})

describe('the line under the bark held up', () => {
  it('says it in the signposts\' words', () => {
    const say = (seen, next, won = false) => barkLine({ where: 'mountain', seen, next, won })
    assert.equal(say([], 'boulder'), 'The copper mountain. First, the split boulder.')
    assert.equal(say(['boulder'], 'leaning'), 'Past the split boulder. Next, the leaning stone.')
    assert.equal(say(['boulder', 'leaning', 'slag'], 'end'), 'Past the slag heaps. Next, the copper bowl.')
    assert.equal(say(['slag', 'end'], 'end'), 'This is the copper bowl.')
    assert.equal(say(['slag', 'end'], 'home', true), 'It is done here. The sparks blow home.')
    assert.equal(barkLine({ where: 'outside', won: [] }), 'Kalevanlinna.')
  })
})
