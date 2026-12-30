// One 80 x 80 piece of land laid by the Wilds' generator to somebody's plan:
// the ground, rock, water and woods of terrain.js, trails, one built thing and a
// few small ones. Scenery only: what is built stands empty, its fire burnt out,
// its torches taken down, its doorway dead; no creature, no chest, no village,
// no road. The Wilds' own pieces are made by piece.js and features.js, which
// know nothing of plans.
//
// What a plan answers. X, Y are world tiles; every answer is pure (the same
// question, asked by a piece and by its neighbour, has one answer):
//
//   country(X, Y)       'forest', 'autumn', 'marsh' or 'mountain'
//   kind(X, Y, biome, fMass, fWater, fMud)
//                       'mass' (mountain rock), 'water' or 'land'. It is given the
//                       tile's country and the noise the Wilds decides these by
//   trees(X, Y)         added to the noise that decides where wood grows (0 as in
//                       the Wilds, 0.3 thick wood, -1 none but the odd one)
//   bare(X, Y, fMass)   whether mountain ground shows as stone there, not grass
//   gate(wx, wy, side)  where a trail crosses that edge of the piece and whether
//                       it does: { at, open, road: false, wet: false }. A piece's
//                       N is the S of the piece above it, its W the E of the piece
//                       to its left: one edge, one answer
//   main(wx, wy)        what is built in the piece, { kind, x, y } in the piece's
//                       own cells, where its trails meet; or null: nothing built,
//                       no trail (a gate open all the same is a way out into land
//                       whose trails somebody else lays), no small things
//                         camp graves den ruin statue shrine tower quarry rest
//                         bend: the trails meet and nothing stands there
//   small(wx, wy)       the small things that may lie about, in order: 'rocks'
//                       (a knot of stones), 'mushrooms', 'nest'
//   built(X, Y)         what the plan itself puts there once the pieces are laid:
//                       0 nothing, 1 a tile one walks on, 2 one that stops him, 3
//                       land behind what towers up. No trail goes through a 2, no
//                       small thing lies on any of them
//
// Pure in (seed, wx, wy, plan); DOM-free.
import { PIECE, FRAME } from './layout.js'
import { makeTerrain } from './terrain.js'
import { makeSites } from './sites.js'
import { hash, hashInt, mulberry32 } from './rand.js'
import { KITS } from './growth.js'
import { MTN } from '../terrain/mountain.js'

// Each kind: the ground opened for it, and how sites.js builds it.
const MAIN = {
  camp:   { pad: 6, build: (sites, x, y) => sites.camp(x, y, 'bandits') },
  graves: { pad: 6, build: (sites, x, y) => sites.camp(x, y, 'graves') },
  den:    { pad: 6, build: (sites, x, y) => sites.camp(x, y, 'den') },
  ruin:   { pad: 8, build: (sites, x, y) => sites.ruin(x, y) },
  tower:  { pad: 8, build: (sites, x, y) => sites.tower(x, y) },
  statue: { pad: 7, build: (sites, x, y) => sites.statue(x, y) },
  quarry: { pad: 7, build: (sites, x, y) => sites.quarry(x, y) },
  rest:   { pad: 5, build: (sites, x, y) => sites.rest(x, y) },
  shrine: { pad: 5, build: (sites, x, y) => sites.shrine(x, y) },
  bend:   { pad: 3, build: () => {} },
}
const SMALL = ['rocks', 'mushrooms', 'nest'], SMALL_PAD = 2
// how far small things keep from the main one's pad, from each other, and how
// often a place is looked for before one is left out (features.js looks 60 times)
const FROM_MAIN = 8, APART = 10, TRIES = 40
const COLD_FIRE = 'ow_prop_campfire_cold', TORCH = 'ow_prop_torch'
const SIDES = ['N', 'E', 'S', 'W'], N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const rocksOf = biome => biome === 'mountain' ? MTN.rock : KITS.ROCKS_MOSS

// The piece (wx, wy) of `plan`. `b` is the raw builder, the piece with the
// terrain's MARGIN round it and before the edge passes (terrain.js finish), so
// that whoever joins pieces draws the edges once over all of them; `main` what
// plan.main said, `small` the small things there was room for, [{ kind, x, y }];
// `way(x, y)` whether a trail runs over a cell (on bare stone none is seen).
export function layPlannedPiece(seed, wx, wy, plan) {
  const main = plan.main(wx, wy), asked = plan.small(wx, wy)
  if (main && !MAIN[main.kind]) throw new Error(`planned-piece: nobody knows how to build a '${main.kind}'`)
  for (const kind of asked) if (!SMALL.includes(kind)) throw new Error(`planned-piece: no small thing is called '${kind}'`)
  const t = makeTerrain(seed, wx, wy, 0, { plan })
  if (!main) return { b: t.b, main: null, small: [], way: t.onPath }

  const { pad, build } = MAIN[main.kind], { x: mx, y: my } = main
  const rng = mulberry32(hashInt(seed, wx, wy, 500))
  const ri = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1))
  const pick = a => a[Math.floor(rng() * a.length)]
  const taken = new Set()
  const hold = (x, y) => { taken.add(y * PIECE + x) }
  const isTaken = (x, y) => taken.has(y * PIECE + x)
  // (features.js freeSpot: a free cell nobody holds between rMin and rMax of (cx, cy), or null)
  const freeSpot = (cx, cy, rMin, rMax, ok = null) => {
    const fits = (x, y) => t.free(x, y) && !isTaken(x, y) && (!ok || ok(x, y))
    for (let tries = 0; tries < 80; tries++) {
      const a = rng() * Math.PI * 2, r = rMin + rng() * (rMax - rMin)
      const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r)
      if (fits(x, y)) return { x, y }
    }
    for (let r = rMin; r <= rMax + 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && fits(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy }
    }
    return null
  }

  // the ground it stands on, and a trail two wide from every open gate to its
  // middle; one that finds no way (water too wide to bridge) is tried again when
  // the others are laid, whose bridges it may walk
  t.open(mx, my, pad)
  const from = side => { const g = t.gateInner(side); return t.path(g.x, g.y, mx, my, 2) }
  const open = SIDES.filter(side => t.gateOpen(side))
  const later = open.filter(side => !from(side))
  for (const side of later) from(side)

  // where the small things lie: off the trails, on or beside ground he gets to
  // from the main thing
  const small = []
  const walked = t.reach(mx, my, 1), builtOn = (x, y) => plan.built(wx * PIECE + x, wy * PIECE + y) > 0
  const round = (x, y, r, says) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (says(x + dx, y + dy)) return true
    return false
  }
  for (const kind of asked) for (let tries = 0; tries < TRIES; tries++) {
    const x = ri(FRAME + 5, PIECE - FRAME - 6), y = ri(FRAME + 5, PIECE - FRAME - 6)
    if (Math.hypot(x - mx, y - my) < pad + FROM_MAIN || small.some(s => Math.hypot(x - s.x, y - s.y) < APART)) continue
    if (round(x, y, SMALL_PAD + 1, t.onPath) || round(x, y, SMALL_PAD + 1, builtOn) || !round(x, y, SMALL_PAD, (px, py) => Math.hypot(px - x, py - y) <= SMALL_PAD && walked[py * PIECE + px] === 1)) continue
    small.push({ kind, x, y })
    break
  }
  for (const s of small) t.open(s.x, s.y, SMALL_PAD)
  // (a trail one wide leads to each; one it finds no way to is left out, its ground a clearing)
  const reached = small.filter(s => t.path(s.x, s.y, mx, my, 1))

  const sites = makeSites({
    t, rng, pick, ri, hold, freeSpot, pad,
    taken: isTaken, rocks: rocksOf(t.biome(mx, my)), sandy: false, desert: false,
    hash: (x, y, salt) => hash(seed, wx * PIECE + x, wy * PIECE + y, salt),
    // nobody is home and nothing is lit: of what a site spawns only its fire is
    // seen, burnt out; its doorway stays the wall it is drawn on
    spawn: s => { if (s.kind === 'campfire') t.setProp(s.x, s.y, COLD_FIRE); hold(s.x, s.y); return s },
    place: () => null,
    npc: () => null,
    door: (x, y) => { hold(x, y); return { x, y } },
  })
  build(sites, mx, my)
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (t.propAt(x, y) === TORCH) t.clear(x, y)

  for (const { kind, x, y } of reached) {
    // (a single mushroom is no obstacle: walked over, as a small stone is there)
    if (kind === 'mushrooms') { t.setProp(x, y, 'ow_mushroom', { walkable: true }); hold(x, y) }
    else if (kind === 'nest') sites.nest(x, y)
    else {
      // (features.js: a knot of rocks round the end of the trail)
      const rocks = rocksOf(t.biome(x, y))
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if ((!dx && !dy) || dx * dx + dy * dy > 5 || t.onPath(x + dx, y + dy) || !t.free(x + dx, y + dy) || rng() > 0.6) continue
        t.setProp(x + dx, y + dy, pick(rocks)); hold(x + dx, y + dy)
      }
    }
  }

  // Dressing (a gravestone, a fallen stone) that turns out to stand in the one
  // way a trail had left is taken up again (features.js clearWay): from the first
  // gate every other one, the main thing and each small one are walked to over
  // trail and opened ground alone, past as few pieces of it as will do.
  const loose = new Set(sites.dressing.map(d => d.y * PIECE + d.x))
  const clearWay = (start, goal) => {
    const prev = new Int32Array(PIECE * PIECE).fill(-2)
    let now = [start.y * PIECE + start.x], next = []
    prev[now[0]] = -1
    while (now.length) {
      for (let q = 0; q < now.length; q++) {
        const i = now[q], x = i % PIECE, y = (i / PIECE) | 0
        if (goal(x, y)) {
          for (let k = i; k >= 0; k = prev[k]) if (loose.has(k) && !t.walkable(k % PIECE, (k / PIECE) | 0)) t.clear(k % PIECE, (k / PIECE) | 0)
          return
        }
        for (const [dx, dy] of N4) {
          const nx = x + dx, ny = y + dy, n = ny * PIECE + nx
          if (!t.inside(nx, ny) || !(t.onPath(nx, ny) || t.onSite(nx, ny)) || prev[n] !== -2) continue
          if (t.walkable(nx, ny)) { prev[n] = i; now.push(n) } else if (loose.has(n)) { prev[n] = i; next.push(n) }
        }
      }
      now = next; next = []
    }
  }
  if (open.length) {
    const start = t.gateInner(open[0])
    for (const side of open.slice(1)) { const g = t.gateInner(side); clearWay(start, (x, y) => x === g.x && y === g.y) }
    for (const s of [main, ...reached]) clearWay(start, (x, y) => Math.hypot(x - s.x, y - s.y) <= SMALL_PAD)
  }
  return { b: t.b, main, small: reached, way: t.onPath }
}
