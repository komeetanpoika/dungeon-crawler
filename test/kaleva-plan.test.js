// The mountain's plan (renderer/pocket/plan-mountain.js: numbers) and the
// rules that turn a plan into land (renderer/pocket/plan.js). Places are
// [across, depth]: tiles across the region's map, and tiles in from the city.
// What the generator lays from it: kaleva-planned.test.js.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { makePlan } from '../renderer/pocket/plan.js'
import { MOUNTAIN_PLAN as P } from '../renderer/pocket/plan-mountain.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { STAMPS } from '../renderer/pocket/kaleva-kit.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { noise2 } from '../renderer/wilds/rand.js'
import { WATER_FIELD, MUD_FIELD } from '../renderer/wilds/water-field.js'
import { loadMonuments } from '../tools/pocket/monuments.mjs'

const T = kalevaMouth('mountain'), monuments = loadMonuments(), plan = makePlan(P, T, monuments)
const world = (x, d) => { const c = T.cell(x, d); return plan.tileOf(c.x, c.y) }
// the kind of a tile as the generator asks it: with its own noise
function kindOf(plan, X, Y) {
  const f = ({ salt, freq, octaves }) => noise2(P.seed + salt, X, Y, { freq, octaves })
  return plan.kind(X, Y, plan.country(X, Y), f({ salt: 12, freq: 1 / 18, octaves: 3 }), f(WATER_FIELD), f(MUD_FIELD))
}
const kindAt = (x, d) => kindOf(plan, ...world(x, d))
const landAt = (x, d) => plan.at(...world(x, d)).kind
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const toLine = (pts, x, d) => {
  let best = Infinity
  for (let i = 1; i < pts.length; i++) {
    const [ax, ad] = pts[i - 1], [bx, bd] = pts[i], vx = bx - ax, vd = bd - ad
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (d - ad) * vd) / (vx * vx + vd * vd)))
    best = Math.min(best, Math.hypot(x - ax - t * vx, d - ad - t * vd))
  }
  return best
}
// the pieces the region lies in: from the row its rock ends in (north of it the
// map is rock alone) to the row of the entrance (south of it is the city's side)
const PIECES = [], FAR = 22
{ const a = plan.pieceOf(0, FAR), b = plan.pieceOf(T.w - 1, T.cell(0, 0).y); for (let wy = a.wy; wy <= b.wy; wy++) for (let wx = a.wx; wx <= b.wx; wx++) PIECES.push([wx, wy]) }

test('a cell of the region is a tile of the generator\'s world, in a piece of 80', () => {
  assert.deepEqual(plan.tileOf(0, 0), [P.world.X, P.world.Y])
  const p = plan.pieceOf(224, 234), [X, Y] = plan.tileOf(224, 234)
  assert.deepEqual([p.wx * PIECE + p.lx, p.wy * PIECE + p.ly], [X, Y])
  assert.ok(p.lx >= 0 && p.lx < PIECE && p.ly >= 0 && p.ly < PIECE)
  assert.equal(PIECES.length, 42, '7 by 6 pieces')
  assert.equal(plan.pieceOf(0, FAR).ly, 0)
  // the generated land begins on a piece's edge, right behind the entrance
  assert.equal(plan.pieceOf(240, T.cell(240, T.mouth.length).y).ly, PIECE - 1)
})

test('each country lies round its own spot', () => {
  assert.equal(P.lands.length, 25)
  for (const [kind, x, d] of P.lands) assert.equal(landAt(x, d), kind, `${x},${d}`)
})

test('every lake is water along its line', () => {
  for (const w of [...P.waters, P.strip.pond]) for (const [x, d] of w.pts) assert.equal(kindAt(x, d), 'water', `${x},${d}`)
})

test('every pass is open in the middle', () => {
  assert.equal(P.gaps.length, 10)
  for (const [x, d] of P.gaps) {
    let rock = 0
    for (let dd = -3; dd <= 3; dd++) for (let dx = -3; dx <= 3; dx++) if (kindAt(x + dx, d + dd) === 'mass') rock++
    assert.ok(rock <= 3, `${x},${d}: ${rock} of 49 cells are rock`)
  }
})

describe('each pass shows the country ahead before he is in it', () => {
  // he walks north through it, seeing 14 tiles and, in the window, 10 rows
  for (const [x, d] of P.gaps) {
    const behind = landAt(x, d - 28), ahead = landAt(x, d + 28)
    if (x === 300) { test('at 300 across bare stone lies on both sides', () => assert.deepEqual([behind, ahead], ['stone', 'stone'])); continue }
    test(`at ${x}, ${d}: from ${behind} to ${ahead}`, () => {
      assert.notEqual(ahead, behind)
      let sees = null, inIt = null
      for (let k = -28; k <= 28; k++) {
        if (kindAt(x, d + k) === 'mass') continue
        if (inIt === null && landAt(x, d + k) === ahead) inIt = k
        if (sees !== null) continue
        let n = 0
        for (let dd = -10; dd <= 10; dd++) for (let dx = -14; dx <= 14; dx++)
          if (Math.hypot(dx, dd) <= 14 && kindAt(x + dx, d + k + dd) !== 'mass' && landAt(x + dx, d + k + dd) === ahead) n++
        if (n >= 12) sees = k
      }
      assert.ok(sees !== null && inIt !== null && sees < inIt, `in sight at ${sees}, in it at ${inIt}`)
    })
  }
})

test('a way the plan keeps open holds back everything', () => {
  for (const [i, way] of P.ways.entries()) {
    const shut = [], xs = way.map(p => p[0]), ds = way.map(p => p[1])
    for (let d = Math.min(...ds) - 1; d <= Math.max(...ds) + 1; d++) for (let x = Math.min(...xs) - 1; x <= Math.max(...xs) + 1; x++)
      if (toLine(way, x, d) <= 1 && kindAt(x, d) !== 'land') shut.push(`${x},${d}: ${kindAt(x, d)}`)
    assert.deepEqual(shut, [], `way ${i}`)
  }
})

test('rock closes the region', () => {
  const open = []
  for (let d = 66; d < T.deep.depth; d++) for (let x = 0; x < T.deep.along; x++)
    if ((x < 24 || x >= T.deep.along - 24 || d > 382) && kindAt(x, d) !== 'mass') open.push(`${x},${d}`)
  assert.deepEqual(open.slice(0, 8), [], `${open.length} cells`)
})

test('the crater stands round the bowl', () => {
  const { x, d } = P.place
  assert.deepEqual([x, d], [224, 251])
  const firstRock = deg => { const a = deg * Math.PI / 180; let r = 1; while (r < 60 && kindAt(Math.round(x + r * Math.cos(a)), Math.round(d + r * Math.sin(a))) !== 'mass') r++; return r }
  // (deeper in is north on the map)
  for (const [name, deg] of [['east', 0], ['north-east', 45], ['north', 90], ['north-west', 135], ['west', 180]]) {
    const r = firstRock(deg)
    assert.ok(r >= 13 && r <= 20, `${name}: rock ${r} off`)
  }
  // (open to the south-west, by the bowl's way: above; on the finished land, where
  // the lock keeps its own ground clear too: kaleva-monuments.test.js)
})

test('no rock where the eagle stands, nor behind it', () => {
  const rock = []
  for (let d = P.place.d; d < P.crater.notch.d; d++) for (let x = -9; x <= 9; x++) if (kindAt(P.place.x + x, d) === 'mass') rock.push(`${x},${d}`)
  assert.deepEqual(rock, [])
})

test('round every rock the country is the mountain\'s', () => {
  let n = 0
  for (let d = 66; d < 372; d += 3) for (let x = 24; x < 456; x += 3) {
    const [X, Y] = world(x, d)
    if (kindAt(x, d) !== 'mass') continue
    n++
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (plan.rockAt(X + dx, Y + dy) > 0.44) assert.equal(plan.country(X + dx, Y + dy), 'mountain', `${x + dx},${d - dy}`)
  }
  assert.ok(n > 1000, `${n} looked at`)
})

test('the ground is bare where the land is stone or scorched, and grass where it is not', () => {
  const share = kind => {
    let bare = 0, n = 0
    for (const [k, x, d] of P.lands) if (k === kind) for (let dd = -10; dd <= 10; dd++) for (let dx = -10; dx <= 10; dx++) if (kindAt(x + dx, d + dd) === 'land') { n++; if (plan.bare(...world(x + dx, d + dd))) bare++ }
    return bare / n
  }
  const is = Object.fromEntries(['scorched', 'stone', 'pines', 'golden', 'bog', 'meadow'].map(k => [k, share(k)]))
  // (elsewhere stone shows at the foot of the rocks)
  assert.ok(is.scorched > 0.95 && is.stone > 0.5, JSON.stringify(is))
  for (const k of ['pines', 'golden', 'bog', 'meadow']) assert.ok(is[k] < 0.4, JSON.stringify(is))
})

test('a gate is one thing seen from two pieces', () => {
  for (const [wx, wy] of PIECES) {
    assert.deepEqual(plan.gate(wx, wy, 'N'), plan.gate(wx, wy - 1, 'S'), `${wx},${wy} N`)
    assert.deepEqual(plan.gate(wx, wy, 'W'), plan.gate(wx - 1, wy, 'E'), `${wx},${wy} W`)
    for (const side of ['N', 'E', 'S', 'W']) {
      const g = plan.gate(wx, wy, side)
      assert.ok(Number.isInteger(g.at) && g.at >= 20 && g.at < 60 && typeof g.open === 'boolean' && g.road === false && g.wet === false, `${wx},${wy} ${side}: ${JSON.stringify(g)}`)
    }
  }
})

describe('where a trail crosses from piece to piece', () => {
  const open = PIECES.flatMap(([wx, wy]) => ['E', 'S'].map(side => ({ wx, wy, side, g: plan.gate(wx, wy, side) }))).filter(e => e.g.open)
  const beyond = e => e.side === 'E' ? [e.wx + 1, e.wy] : [e.wx, e.wy + 1]

  test('only between two pieces where something is built', () => {
    assert.ok(open.length >= 12, `${open.length} of them`)
    for (const e of open) assert.ok(plan.main(e.wx, e.wy) && plan.main(...beyond(e)), JSON.stringify(e))
  })

  test('where a bridge of 8 gets it over what water lies there, the generator\'s own pools too', () => {
    for (const e of open) for (let lane = 0; lane < 2; lane++) {
      let run = 0, line = ''
      for (let k = -12; k < 12; k++) {
        const [X, Y] = e.side === 'E' ? [(e.wx + 1) * PIECE + k, e.wy * PIECE + e.g.at + lane] : [e.wx * PIECE + e.g.at + lane, (e.wy + 1) * PIECE + k]
        const wet = kindOf(plan, X, Y) === 'water'
        line += wet ? '~' : '.'
        run = wet ? run + 1 : 0
        assert.ok(run <= 8 && !(wet && (k <= -6 || k >= 5)), `${JSON.stringify(e)}: ${line}`)
      }
    }
  })

  test('out of the entrance by one gate, north at 241', () => {
    const fire = plan.pieceOf(P.strip.fire[0], T.cell(...P.strip.fire).y), g = plan.gate(fire.wx, fire.wy, 'N')
    assert.ok(g.open)
    assert.deepEqual(plan.tileOf(241, 0)[0], fire.wx * PIECE + g.at)
    for (const side of ['E', 'S', 'W']) assert.ok(!plan.gate(fire.wx, fire.wy, side).open, side)
  })
})

test('what is built, one thing to a piece, stands where the plan says', () => {
  // (and where the trail to a place kept as a picture ends, there the trails of
  // its piece meet: the standing stones and the lock have none)
  const ways = P.monuments.filter(([id]) => monuments[id].way).map(([id, x, d]) => ['bend', x + monuments[id].way.dx, d - monuments[id].way.dy])
  assert.deepEqual([P.mains.length, ways.length, P.monuments.length], [15, 5, 7])
  const seen = new Set()
  for (const [kind, x, d] of [...P.mains, ...ways]) {
    const c = T.cell(x, d), p = plan.pieceOf(c.x, c.y)
    assert.deepEqual(plan.main(p.wx, p.wy), { kind, x: p.lx, y: p.ly }, `${kind} ${x},${d}`)
    seen.add(`${p.wx},${p.wy}`)
  }
  assert.equal(seen.size, 20)
  for (const [wx, wy] of PIECES) if (!seen.has(`${wx},${wy}`)) assert.equal(plan.main(wx, wy), null, `${wx},${wy}`)
})

test('two things in one piece, or one at its very edge, are refused by name', () => {
  const planOf = more => () => makePlan({ ...P, ...more }, T, monuments)
  assert.throws(planOf({ mains: [...P.mains, ['camp', 90, 100]] }), /plan: .*camp.*90, 100.*graves/)
  assert.throws(planOf({ mains: [['camp', 42, 100]] }), /plan: .*camp.*42, 100.*edge/)
  assert.throws(planOf({ mains: [...P.mains, ['camp', 170, 100]] }), /plan: the keep.*with the camp/)
})

test('a place whose picture is not at hand is refused by name', () => {
  const { keep, ...rest } = monuments
  assert.ok(keep)
  assert.throws(() => makePlan(P, T, rest), { message: 'plan: the keep is not at hand' })
})

test('what a place has on a tile is told by the tile of the generator\'s world', () => {
  let n = 0
  for (const [id, x, d] of P.monuments) for (const c of monuments[id].cells) {
    assert.equal(plan.built(...world(x + c.dx, d - c.dy)), c.kind === 'land' ? (c.stands ? 3 : 1) : c.kind === 'open' ? 1 : 2, `${id} ${c.dx},${c.dy}`)
    n++
  }
  assert.ok(n > 1500, `${n} tiles`)
  assert.equal(plan.built(...world(240, 200)), 0)
})

test('one to three small things a piece, none in the entrance', () => {
  const kinds = new Set(), counts = new Set()
  for (const [wx, wy] of PIECES) {
    const s = plan.small(wx, wy)
    if (wy === PIECES.at(-1)[1]) { assert.deepEqual(s, [], `${wx},${wy}`); continue }
    assert.ok(s.length >= 1 && s.length <= 3, `${wx},${wy}: ${s}`)
    counts.add(s.length); for (const k of s) { assert.ok(['rocks', 'mushrooms', 'nest'].includes(k), k); kinds.add(k) }
  }
  assert.equal(kinds.size, 3); assert.equal(counts.size, 3)
})

test('the landmarks, the bowl and the fire stand on land, every cairn within 4 of it', () => {
  const wet = []
  const look = (what, x, d) => { if (kindAt(x, d) !== 'land') wet.push(`${what} ${x},${d}: ${kindAt(x, d)}`) }
  assert.deepEqual(P.landmarks.map(m => m.id), ['boulder', 'leaning', 'slag'])
  for (const m of P.landmarks) {
    const { w, h } = STAMPS[m.id]
    for (let dd = -Math.ceil(h / 2); dd <= Math.ceil(h / 2); dd++) for (let dx = -Math.ceil(w / 2); dx <= Math.ceil(w / 2); dx++) look(m.id, m.x + dx, m.d + dd)
  }
  for (let dd = -9; dd <= 9; dd++) for (let dx = -9; dx <= 9; dx++) if (Math.hypot(dx, dd) <= 9.5) look('the bowl', P.place.x + dx, P.place.d + dd)
  look('the fire', ...P.strip.fire)
  assert.deepEqual(wet, [])
  for (const c of P.cairns) for (const [x, d] of c.pts) {
    let land = false
    for (let dd = -4; dd <= 4; dd++) for (let dx = -4; dx <= 4; dx++) if (Math.hypot(dx, dd) <= 4 && kindAt(x + dx, d + dd) === 'land') land = true
    assert.ok(land, `a cairn at ${x},${d}`)
  }
})

test('nothing built stands within 30 of a landmark or the bowl, but what is in it', () => {
  const kept = [...P.landmarks.map(m => [m.x, m.d]), [P.place.x, P.place.d]]
  for (const [kind, x, d] of P.mains) if (kind !== 'den' && kind !== 'bend' && kind !== 'rest') for (const k of kept)
    assert.ok(near([x, d], k) >= 30, `${kind} ${x},${d} is ${near([x, d], k).toFixed(0)} from ${k}`)
  // (of a place kept as a picture its nearest tile)
  for (const [id, x, d] of P.monuments) if (id !== 'lock') for (const c of monuments[id].cells) for (const k of kept)
    assert.ok(near([x + c.dx, d - c.dy], k) >= 30, `the ${id}'s ${c.dx},${c.dy} is ${near([x + c.dx, d - c.dy], k).toFixed(0)} from ${k}`)
})

test('two plans side by side do not disturb each other', () => {
  const other = makePlan({ ...P, seed: P.seed + 1, lands: P.lands.map(([k, x, d]) => ['bog', x, d]), ridges: [], waters: [] }, T, monuments)
  const fresh = makePlan(P, T, monuments), was = [], now = []
  for (let d = 5; d < 380; d += 25) for (let x = 5; x < 480; x += 25) {
    const [X, Y] = world(x, d)
    was.push([kindOf(plan, X, Y), plan.country(X, Y), plan.trees(X, Y), plan.bare(X, Y)])
    kindOf(other, X, Y); other.country(X, Y); other.trees(X, Y); other.bare(X, Y)
    now.push([kindOf(fresh, X, Y), fresh.country(X, Y), fresh.trees(X, Y), fresh.bare(X, Y)])
  }
  assert.deepEqual(now, was)
  assert.equal(other.at(...world(240, 26)).kind, 'bog')
})
