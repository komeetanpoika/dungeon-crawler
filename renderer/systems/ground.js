// A creature's ground: the tiles it never leaves, measured by foot.
// (Only entities.js is imported here, so that nav.js can import from this file.)
import { isWalkable } from './entities.js'

// The one rule of a step: to any of the eight neighbours, cutting no corner.
export const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
const open = (map, x, y) => { const c = map[y]?.[x]; return !!c && isWalkable(c.tile, c) }
export const canStep = (map, x, y, a, b) => open(map, x + a, y + b) && (!a || !b || (open(map, x + a, y) && open(map, x, y + b)))

// Every tile within `most` steps of (x, y), itself among them, nearest first:
// y * w + x → how many steps.
export function stepsFrom(map, x, y, most) {
  const w = map[0].length, steps = new Map([[y * w + x, 0]])
  for (const [i, n] of steps) {
    if (n >= most) break
    const u = i % w, v = (i - u) / w
    for (const [a, b] of STEPS) {
      const k = (v + b) * w + u + a
      if (!steps.has(k) && canStep(map, u, v, a, b)) steps.set(k, n + 1)
    }
  }
  return steps
}

// A ground is a box of tiles: its corner `at`, and in `bits` a byte a tile, 1 where its owner may stand. A creature
// holds its own (ownGround), so that the ground moves with it when its map does (wilds/shift.js finds `at`, and none
// of the other names there); the bytes are there once for all of a camp.
function boxed(tiles) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of tiles) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, bits = new Uint8Array(w * h)
  for (const [x, y] of tiles) bits[(y - y0) * w + x - x0] = 1
  return { at: { x: x0, y: y0 }, w, h, bits }
}
const tilesOf = g => [...g.bits.keys()].filter(i => g.bits[i]).map(i => [g.at.x + i % g.w, g.at.y + Math.floor(i / g.w)])

export function groundOf(map, x, y, steps) {
  const w = map[0].length
  return boxed([...stepsFrom(map, x, y, steps).keys()].map(i => [i % w, Math.floor(i / w)]))
}
// One ground round many posts, [x, y, steps] each: every tile within so many steps of one of them. (Each tile is come to
// first with the most steps still left to go.)
export function groundAlong(map, posts) {
  const steps = groundSteps(map, posts)
  for (;;) { const { done, value } = steps.next(); if (done) return value }
}
// The same, one step farther out at each `next()`.
export function* groundSteps(map, posts) {
  const w = map[0].length, seen = new Set()
  let level = []
  for (let left = Math.max(...posts.map(p => p[2])); left >= 0; left--) {
    for (const [x, y, n] of posts) if (n === left && !seen.has(y * w + x)) { seen.add(y * w + x); level.push(y * w + x) }
    const next = []
    if (left) for (const i of level) {
      const u = i % w, v = (i - u) / w
      for (const [a, b] of STEPS) {
        const k = (v + b) * w + u + a
        if (!seen.has(k) && canStep(map, u, v, a, b)) { seen.add(k); next.push(k) }
      }
    }
    level = next
    yield
  }
  return boxed([...seen].map(i => [i % w, Math.floor(i / w)]))
}
export const ownGround = g => ({ ...g, at: { ...g.at } })
export function onGround(g, x, y) {
  const u = x - g.at.x, v = y - g.at.y
  return u >= 0 && v >= 0 && u < g.w && v < g.h && g.bits[v * g.w + u] === 1
}
// Whether a step from (x, y) by (a, b) stays on it, the two tiles a slanting step passes between among them.
export const keepsOn = (g, x, y, a, b) => onGround(g, x + a, y + b) && (!a || !b || (onGround(g, x + a, y) && onGround(g, x, y + b)))
// its tile nearest to (x, y)
export function nearestOn(g, x, y) {
  const far = ([u, v]) => Math.hypot(u - x, v - y), [u, v] = tilesOf(g).reduce((a, b) => (far(b) < far(a) ? b : a))
  return { x: u, y: v }
}

// The rounds of one whose post is (x, y): three tiles at most of its ground, at most `steps` from the post by foot,
// the first as far as it goes and each next as far from those before as can be (3 tiles at least); none where one is
// walked behind (wilds/over.js). With no steps, the post.
export function roundsOn(map, g, x, y, steps) {
  const w = map[0].length, points = []
  const near = [...stepsFrom(map, x, y, steps)].map(([i, n]) => ({ x: i % w, y: Math.floor(i / w), n })).filter(t => onGround(g, t.x, t.y) && !map[t.y][t.x].over)
  const apart = t => Math.min(...points.map(p => Math.hypot(p.x - t.x, p.y - t.y)))
  while (points.length < 3 && near.length) {
    const good = points.length ? apart : t => t.n
    const next = near.reduce((a, t) => (good(t) > good(a) ? t : a))
    if (points.length && apart(next) < 3) break
    points.push(next)
  }
  return points.length ? points.map(p => ({ x: p.x, y: p.y })) : [{ x, y }]
}
