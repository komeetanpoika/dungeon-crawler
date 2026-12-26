// The shape of a way home: so many steps, wound to one side and back so that
// it is a trail and not a ruled line. In a frame of its own, f steps forward
// and s steps aside, from { f: 0, s: 0 }; land.js lays it on the ground.
//
// A shape never goes back, never strays to the other side of its first line,
// and has no bend that could be cut across: it is walked in exactly the steps
// it was asked for. Pure.
const TAIL = 6           // the last steps, straight up to the door
const WIDEST = 9         // the most a way swings aside
const LEAST = 4          // the fewest steps aside in all: less is a ruled line
// Forward steps to each step aside. The swings are cosines, and under this
// one would be steeper than a step aside a step forward.
const GENTLE = 1.7

const EDGES = [[1, 0], [-1, 0], [0, 1], [0, -1]]

// `swings` half waves, `aside` steps wide, over `wave` steps forward.
function wind(swings, aside, wave) {
  const cells = [{ f: 0, s: 0 }]
  let s = 0
  for (let f = 1; f <= wave; f++) {
    cells.push({ f, s })
    const to = Math.round(aside * (1 - Math.cos(Math.PI * swings * f / wave)) / 2)
    while (s !== to) { s += Math.sign(to - s); cells.push({ f, s }) }
  }
  for (let i = 1; i <= TAIL; i++) cells.push({ f: wave + i, s })
  return cells
}

// Does the way touch itself anywhere but from one step to the next?
function crosses(cells) {
  const at = new Map(cells.map((c, i) => [c.f * 1000 + c.s, i]))
  return cells.some((c, i) => EDGES.some(([df, ds]) => { const j = at.get((c.f + df) * 1000 + c.s + ds); return j !== undefined && Math.abs(j - i) !== 1 }))
}

// Every shape a way of `steps` steps can take, in an order dealt by `rng`:
// [{ cells: [{ f, s }, ...] }], steps + 1 cells each. The caller takes the
// first one that suits the ground.
export function wayShapes(steps, rng) {
  const out = []
  for (let swings = 1; swings <= 3; swings++) for (let aside = 2; aside <= WIDEST; aside++) {
    const wave = steps - TAIL - swings * aside
    if (swings * aside < LEAST || wave < GENTLE * swings * aside) continue
    const cells = wind(swings, aside, wave)
    if (cells.length === steps + 1 && !crosses(cells)) out.push({ cells, order: rng() })
  }
  return out.sort((a, b) => a.order - b.order).map(({ cells }) => ({ cells }))
}
