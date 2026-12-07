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
}

export const seeKey = (col, row) => row * 65536 + col

// the share (0..1) of a body's box, S wide and tall round (px, py), that lies on walked-under cells
export function behindShare(map, px, py, S) {
  const x0 = px - S / 2, y0 = py - S / 2, x1 = x0 + S, y1 = y0 + S
  let on = 0
  for (let row = Math.floor(y0 / S); row * S < y1; row++) {
    for (let col = Math.floor(x0 / S); col * S < x1; col++) {
      if (!map[row]?.[col]?.over) continue
      on += Math.max(0, Math.min(x1, (col + 1) * S) - Math.max(x0, col * S)) * Math.max(0, Math.min(y1, (row + 1) * S) - Math.max(y0, row * S))
    }
  }
  return on / (S * S)
}

// What each top should be drawn at, for these bodies ({ px, py }): a Map of
// seeKey → opacity (below 1) holding only the tops that open. `out` is reused.
export function seeTargets(map, bodies, S, out = new Map()) {
  out.clear()
  for (const b of bodies) {
    if (!b || !(behindShare(map, b.px, b.py, S) > BEHIND.engage)) continue
    const bx = b.px / S, by = b.py / S
    for (let row = Math.floor(by - BEHIND.rows); row <= Math.floor(by + BEHIND.rows); row++) {
      if (Math.abs(row + 0.5 - by) > BEHIND.rows) continue
      for (let col = Math.floor(bx - BEHIND.far); col <= Math.floor(bx + BEHIND.far); col++) {
        if (!map[row]?.[col]?.over) continue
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
