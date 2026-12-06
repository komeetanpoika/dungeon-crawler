// What each kind of dungeon holds besides its foes and chests, laid out when
// the level is made (systems/map.js generateLevel, for a depth whose config
// names a `kind`); what each then does is systems/dungeon-mechanics.js.
//
//   keep    spike plates across its corridors (`spikes`: bands, some in pairs
//           out of step); a share of its chests are mimics (`mimic`)
//   crypt   tombs against the walls of its rooms (`tombs`): loot in most, the
//           restless dead in the rest; whatever dies there rises once
//   cavern  loose roof over its tunnels (`rockfalls`), glow crystals in its
//           chambers (`crystals`), bats roosting in flocks (`flocks`)
//
// It rolls Math.random like the rest of the generator and only adds spawns:
// no cell changes kind. What lies on the floor goes to the front of the
// spawns, so it is drawn under whoever walks over it.
import { TILE, isWalkable } from './entities.js'

const roll = () => Math.random()
const shuffled = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const key = (x, y) => `${x},${y}`

// How long a band of plates stays down, shows its points and stands up; a
// band's `off` shifts it in the cycle (dungeon-mechanics.js spikeFrame).
export const SPIKES = { down: 1.3, warn: 0.45, up: 0.65 }
export const SPIKE_CYCLE = SPIKES.down + SPIKES.warn + SPIKES.up

export function furnish({ map, rooms, entitySpawns, cfg, spawnC, cave = null }) {
  const h = map.length, w = map[0].length
  const at = (x, y) => map[y]?.[x]
  const open = (x, y) => { const c = at(x, y); return !!c && (c.tile === TILE.FLOOR || c.tile === TILE.SAND) }
  const walk = (x, y) => { const c = at(x, y); return !!c && isWalkable(c.tile, c) }
  const wall = (x, y) => { const c = at(x, y); return !c || c.tile === TILE.WALL }
  const taken = new Set(entitySpawns.map(e => key(e.x, e.y)))
  const far = (x, y, n = 8) => Math.abs(x - spawnC.x) + Math.abs(y - spawnC.y) > n && !(x <= 4 && y <= 11)
  const lying = [], standing = []

  if (cfg.kind === 'keep') {
    // ── spike plates: a band right across a corridor, wall to wall ────────
    const bands = []
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      if (!open(x, y) || at(x, y).roomId != null || !far(x, y)) continue
      for (const [dx, dy] of [[1, 0], [0, 1]]) {            // the band runs along (dx,dy); one walks across it
        if (!wall(x - dx, y - dy)) continue                   // (start at the band's first cell)
        const cells = []
        for (let i = 0; i < 4 && open(x + dx * i, y + dy * i); i++) cells.push({ x: x + dx * i, y: y + dy * i })
        if (cells.length > 3 || !wall(x + dx * cells.length, y + dy * cells.length)) continue
        // corridor, not a room's mouth: two cells on, both ways, are corridor as wide as this
        const through = cells.every(c => [-2, -1, 1, 2].every(s => { const n = at(c.x + dy * s, c.y + dx * s); return open(c.x + dy * s, c.y + dx * s) && n.roomId == null }) && at(c.x, c.y).roomId == null && !taken.has(key(c.x, c.y)))
        if (through) bands.push({ cells, dx, dy })
      }
    }
    const placed = []
    const apart = (a, b) => Math.abs(a.cells[0].x - b.cells[0].x) + Math.abs(a.cells[0].y - b.cells[0].y)
    for (const band of shuffled(bands)) {
      if (placed.length >= (cfg.spikes ?? 0)) break
      if (placed.some(p => apart(p, band) < 7)) continue
      const off = Math.floor(roll() * 5) * 0.48
      placed.push(band)
      for (const c of band.cells) { lying.push({ kind: 'spikes', x: c.x, y: c.y, off }); taken.add(key(c.x, c.y)) }
      // some in pairs: a second band two cells on, half a cycle behind
      if (roll() < 0.4) {
        const twin = band.cells.map(c => ({ x: c.x + band.dy * 2, y: c.y + band.dx * 2 }))
        if (twin.every(c => open(c.x, c.y) && at(c.x, c.y).roomId == null && !taken.has(key(c.x, c.y))))
          for (const c of twin) { lying.push({ kind: 'spikes', x: c.x, y: c.y, off: off + SPIKE_CYCLE / 2 }); taken.add(key(c.x, c.y)) }
      }
    }
    // ── mimics among the chests ───────────────────────────────────────────
    for (const e of entitySpawns) if (e.kind === 'chest' && !e.contents && far(e.x, e.y, 12) && roll() < (cfg.mimics ?? 0)) e.mimic = true
  }

  if (cfg.kind === 'crypt') {
    // ── tombs: head to a wall, in a room, ground on the other three sides ─
    const spots = []
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const c = at(x, y)
      if (!open(x, y) || c.roomId == null || c.locked || !far(x, y) || taken.has(key(x, y))) continue
      if (!wall(x, y - 1) || at(x, y - 1).tile !== TILE.WALL || !walk(x - 1, y) || !walk(x + 1, y) || !walk(x, y + 1)) continue
      spots.push({ x, y, room: c.roomId })
    }
    const perRoom = new Map(), tombs = []
    for (const s of shuffled(spots)) {
      if (tombs.length >= (cfg.tombs ?? 0)) break
      if ((perRoom.get(s.room) ?? 0) >= 2 || tombs.some(t => Math.abs(t.x - s.x) + Math.abs(t.y - s.y) < 2)) continue
      perRoom.set(s.room, (perRoom.get(s.room) ?? 0) + 1)
      tombs.push(s)
      taken.add(key(s.x, s.y))
      lying.push({ kind: 'tomb', x: s.x, y: s.y, holds: roll() < (cfg.restless ?? 0.4) ? 'dead' : 'loot' })
    }
  }

  if (cfg.kind === 'cavern') {
    const hallId = cave?.hall?.room.id ?? null
    // ── loose roof over the tunnels ───────────────────────────────────────
    const falls = []
    const tunnels = []
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++)
      if (open(x, y) && at(x, y).roomId == null && far(x, y, 10) && !taken.has(key(x, y))) tunnels.push({ x, y })
    for (const t of shuffled(tunnels)) {
      if (falls.length >= (cfg.rockfalls ?? 0)) break
      if (falls.some(f => Math.abs(f.x - t.x) + Math.abs(f.y - t.y) < 7)) continue
      falls.push(t)
      taken.add(key(t.x, t.y))
      lying.push({ kind: 'rockfall', x: t.x, y: t.y })
    }
    // ── glow crystals: at the foot of a chamber's wall ────────────────────
    const feet = []
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const c = at(x, y)
      if (open(x, y) && c.roomId != null && c.roomId !== hallId && far(x, y) && !taken.has(key(x, y)) && at(x, y - 1).tile === TILE.WALL && walk(x, y + 1)) feet.push({ x, y, room: c.roomId })
    }
    const lit = new Set()
    for (const f of shuffled(feet)) {
      if (lit.size >= (cfg.crystals ?? 0)) break
      if (lit.has(f.room)) continue
      lit.add(f.room)
      taken.add(key(f.x, f.y))
      lying.push({ kind: 'crystal', x: f.x, y: f.y })
    }
    // ── bats: a flock to a chamber, off its middle ────────────────────────
    const roosts = shuffled(rooms.filter(r => !r.hall && far(r.center.x, r.center.y, 14)))
    for (const r of roosts.slice(0, cfg.flocks ?? 0)) {
      const t = roll() * Math.PI * 2, cx = Math.round(r.center.x + Math.cos(t) * 2.5), cy = Math.round(r.center.y + Math.sin(t) * 2)
      let n = 3 + Math.floor(roll() * 2)
      for (const [dx, dy] of shuffled([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]])) {
        const x = cx + dx, y = cy + dy
        if (n <= 0 || !open(x, y) || at(x, y).roomId !== r.id || taken.has(key(x, y))) continue
        taken.add(key(x, y))
        standing.push({ kind: 'monster', variant: 'weak', x, y, flock: r.id })
        n--
      }
    }
  }

  entitySpawns.unshift(...lying)
  entitySpawns.push(...standing)
}
