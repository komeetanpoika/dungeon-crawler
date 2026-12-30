// Whoever of the party stands behind a wall shows through it.
//
// A cell that is walked under (`over`: the back row of a dungeon wall,
// dungeon/dress.js; the north row of a wall or a roof and a gate's arch in
// the city, wilds/over.js) is drawn over the people, so someone under it was
// hidden whole. Now, once more than ENGAGE of a party member's body is on
// such cells, the stretch of top over him turns see-through: the cells near
// him at OPACITY, feathered back to solid a few cells along the wall. Under
// ENGAGE the top stays solid and he is simply partly behind it.
//
// The squares of a big picture (render/sheet.js, pocket/monuments.js) say two
// things more. `hides`, 16 bits, `1 << (row * 4 + col)`: which sixteenths of
// the cell are painted, for a stone's top covers a corner of one cell and the
// whole of the next; without it all of the cell is. `thing`: every cell of the
// same number opens as one, whole and not feathered, when any of it is over
// him, so a black stone or a stone eagle is never seen through in part; 0
// never opens (the ring of the copper bowl, which hides less than half of
// anyone) but counts as hiding him. What stands up out of a thing without being
// on any cell (the flame of a lit bowl, render/lock.js) is handed in as boxes,
// `more`: { x0, y0, x1, y1, thing }, window px.
//
// Pure of drawing: the renderer asks seeTargets() each frame, steps the
// opacities it holds with stepSee() (a short fade, so a brush against a wall
// does not flicker), and hands them to tileLayer.drawOver and tintOver.
// Monsters do not open a wall, but are seen through one a member opened.
export const BEHIND = {
  engage: 0.4,    // the share of a body on walked-under cells past which the top opens
  opacity: 0.4,   // how solid an opened top is drawn
  near: 1.6,      // cells along the wall, from the body, that are fully opened
  far: 3.2,       // ...and where the top is solid again
  rows: 1.25,     // cells north or south of the body a top may be and still open (a rim that steps)
  fade: 0.14,     // seconds from solid to opened, and back
  thing: 20,      // cells from the body within which a thing's cells are looked for
}

export const seeKey = (col, row) => row * 65536 + col

// how much of the box x0..x1, y0..y1 lies on the square of side `s` whose corner is (x, y)
const overlap = (x0, y0, x1, y1, x, y, s) =>
  Math.max(0, Math.min(x1, x + s) - Math.max(x0, x)) * Math.max(0, Math.min(y1, y + s) - Math.max(y0, y))

// The share (0..1) of a body's box, S wide and tall round (px, py), that lies
// behind walked-under cells and `more`. Each of them some of him is behind is
// handed to `each`.
export function behindShare(map, px, py, S, each = null, more = null) {
  const x0 = px - S / 2, y0 = py - S / 2, x1 = x0 + S, y1 = y0 + S, q = S / 4
  let on = 0
  for (let row = Math.floor(y0 / S); row * S < y1; row++) {
    for (let col = Math.floor(x0 / S); col * S < x1; col++) {
      const cell = map[row]?.[col]
      if (!cell?.over) continue
      let part = 0
      if (cell.hides === undefined) part = overlap(x0, y0, x1, y1, col * S, row * S, S)
      else for (let i = 0; i < 16; i++) if (cell.hides >> i & 1) part += overlap(x0, y0, x1, y1, col * S + (i & 3) * q, row * S + (i >> 2) * q, q)
      if (part > 0) { on += part; each?.(cell) }
    }
  }
  if (more) for (const m of more) {
    const part = Math.max(0, Math.min(x1, m.x1) - Math.max(x0, m.x0)) * Math.max(0, Math.min(y1, m.y1) - Math.max(y0, m.y0))
    if (part > 0) { on += part; each?.(m) }
  }
  return on / (S * S)
}

// What each top should be drawn at, for these bodies ({ px, py }): a Map of
// seeKey → opacity (below 1) holding only the tops that open. `out` is reused.
export function seeTargets(map, bodies, S, out = new Map(), more = null) {
  out.clear()
  for (const b of bodies) {
    let plain = false, things = null
    const note = cell => { if (cell.thing === undefined) plain = true; else if (cell.thing > 0) (things ??= new Set()).add(cell.thing) }
    if (!b || !(behindShare(map, b.px, b.py, S, note, more) > BEHIND.engage)) continue
    const bx = b.px / S, by = b.py / S
    if (things) openThings(map, things, Math.floor(bx), Math.floor(by), out)
    if (!plain) continue
    for (let row = Math.floor(by - BEHIND.rows); row <= Math.floor(by + BEHIND.rows); row++) {
      if (Math.abs(row + 0.5 - by) > BEHIND.rows) continue
      for (let col = Math.floor(bx - BEHIND.far); col <= Math.floor(bx + BEHIND.far); col++) {
        const cell = map[row]?.[col]
        if (!cell?.over || cell.thing !== undefined) continue
        const d = Math.abs(col + 0.5 - bx)
        if (d >= BEHIND.far) continue
        const open = d <= BEHIND.near ? 1 : (BEHIND.far - d) / (BEHIND.far - BEHIND.near)
        const opacity = 1 - open * (1 - BEHIND.opacity), key = seeKey(col, row)
        if (opacity < (out.get(key) ?? 1)) out.set(key, opacity)
      }
    }
  }
  return out
}

// every cell of these things round (x, y), at the opened opacity
function openThings(map, things, x, y, out) {
  const r = BEHIND.thing
  for (let row = Math.max(0, y - r); row <= Math.min(map.length - 1, y + r); row++) {
    for (let col = Math.max(0, x - r); col <= x + r; col++) {
      const cell = map[row][col]
      if (cell?.over && things.has(cell.thing)) out.set(seeKey(col, row), BEHIND.opacity)
    }
  }
}

// The opacities as drawn (`current`, a Map the caller keeps) moved toward the
// targets by dt seconds; a top back at solid leaves the map. Returns current.
export function stepSee(current, targets, dt) {
  const step = (1 - BEHIND.opacity) * dt / BEHIND.fade
  for (const [key, to] of targets) {
    const at = current.get(key) ?? 1
    current.set(key, at > to ? Math.max(to, at - step) : Math.min(to, at + step))
  }
  for (const [key, at] of current) {
    if (targets.has(key)) continue
    const next = at + step
    if (next >= 1) current.delete(key)
    else current.set(key, next)
  }
  return current
}
