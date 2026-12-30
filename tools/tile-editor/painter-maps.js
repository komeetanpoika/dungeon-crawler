// Pure store helpers for Build-tab painted maps. No DOM.
// Store shape: { [ruleset]: { active: string|null, maps: { [name]: SerializedMap } } }
// SerializedMap: { w, h, base, overlay, props, scenery? }; grids are grid[row][col] = tileName | null.

// `base`, `overlay`, and `props` must stay congruent in size (callers resize them
// together); the stored w/h are taken from `base`. `props` cells are small objects,
// so they are deep-copied; omitting `props` yields an all-null grid.
// `scenery` is the layer of pictures placed by hand (below); a map with none
// has no such key, so it is saved exactly as it was before the layer existed.
export function serializeGrid(base, overlay, props, scenery) {
  const copy = (g) => g.map(row => row.slice())
  const blankProps = base.map(row => row.map(() => null))
  const copyProps = (g) => g.map(row => row.map(c => (c ? { ...c } : null)))
  return {
    w: base[0]?.length ?? 0,
    h: base.length,
    base: copy(base),
    overlay: copy(overlay),
    props: props ? copyProps(props) : blankProps,
    ...(scenery?.length ? { scenery: scenery.map(s => ({ pic: s.pic, x: s.x, y: s.y, flip: !!s.flip })) } : {}),
  }
}

// --- Scenery placed by hand ---
// A map's `scenery` is [{ pic, x, y, flip }]: a scenery picture by name, the
// art pixel its foot stands on (16 to a cell, off the grid) and whether it is
// mirrored. tools/scenery-lab/read-patch.mjs reads density, spread and mix
// from it. These return a new list and leave the one given alone.
export const ART = 16   // art pixels to a cell

export function placeScenery(list, pic, x, y, flip = false) {
  return [...list, { pic, x: Math.floor(x), y: Math.floor(y), flip: !!flip }]
}

// The index of the picture whose foot is nearest (x, y), or -1 when the
// list is empty or none stands within `max` art pixels.
export function nearestScenery(list, x, y, max = Infinity) {
  let best = -1, bestD = max * max
  list.forEach((s, i) => {
    const d = (s.x - x) ** 2 + (s.y - y) ** 2
    if (d <= bestD) { best = i; bestD = d }
  })
  return best
}

export function removeNearestScenery(list, x, y, max = Infinity) {
  const i = nearestScenery(list, x, y, max)
  return i < 0 ? list : list.filter((_, j) => j !== i)
}

// The pictures whose foot still stands on a map of w x h cells.
export function sceneryWithin(list, w, h) {
  return list.filter(s => s.x >= 0 && s.y >= 0 && s.x < w * ART && s.y < h * ART)
}

function bucket(store, ruleset) {
  store[ruleset] = store[ruleset] ?? { active: null, maps: {} }
  return store[ruleset]
}

// A cell in words: its numbers (a command that refuses a painted map names
// cells by them), its ground, what stands on it and its way if set by hand;
// nothing off the map.
export function cellText({ base, overlay, props }, x, y) {
  if (base[y]?.[x] === undefined) return ''
  const way = props[y][x]?.collision
  return `${x}, ${y}: ${[base[y][x], overlay[y][x]].filter(Boolean).join(', ') || 'empty'}${way ? ` (${way})` : ''}`
}

export function applyMap(store, ruleset, name, serialized) {
  const b = bucket(store, ruleset)
  b.maps[name] = serialized
  b.active = name
  return store
}

export function renameMap(store, ruleset, from, to) {
  const b = store[ruleset]
  if (!b || !b.maps[from] || from === to || b.maps[to]) return store
  // Rebuild to preserve insertion order with the key swapped in place.
  const rebuilt = {}
  for (const [k, v] of Object.entries(b.maps)) rebuilt[k === from ? to : k] = v
  b.maps = rebuilt
  if (b.active === from) b.active = to
  return store
}

export function deleteMap(store, ruleset, name) {
  const b = store[ruleset]
  if (!b || !b.maps[name]) return store
  delete b.maps[name]
  if (b.active === name) b.active = Object.keys(b.maps)[0] ?? null
  return store
}

export function listMaps(store, ruleset) {
  return Object.keys(store[ruleset]?.maps ?? {})
}

export function getActive(store, ruleset) {
  const b = store[ruleset]
  if (!b) return null
  if (b.active && b.maps[b.active]) return b.active
  return Object.keys(b.maps ?? {})[0] ?? null
}

export function getMap(store, ruleset, name) {
  return store[ruleset]?.maps?.[name] ?? null
}

// --- Handover cases (renderer/data/scenery-cases.json) ---
// A case is a painter map prepared for someone to take over in the editor
// (tools/scenery-lab/handover.mjs): cells cut from the game's own world,
// with what the editor needs beside them (a note, the look to show it
// under, where it lies in the world). The file is { [name]: map } and is
// never mixed with painter-maps.json: the editor opened with --case works
// on the cases alone.

// The w x h cells of a piece from (x, y), as a painter map: what each cell
// is made of (its skin) on the base layer, what stands on it on the overlay
// layer, no properties. Outside the piece a cell is empty.
export function caseFromPiece(cells, x, y, w, h) {
  const cut = pick => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => pick(cells[y + r]?.[x + c]) ?? null))
  return { w, h, base: cut(c => c?.skin), overlay: cut(c => c?.overlay), props: cut(() => null) }
}

// What a map record carries beside the layers serializeGrid writes (a
// case's note, look, spot, world and start): the painter keeps it and saves it
// back with the map. A plain painted map carries nothing.
const LAYER_KEYS = new Set(['w', 'h', 'base', 'overlay', 'props', 'scenery'])
export function extraOf(map) {
  return Object.fromEntries(Object.entries(map ?? {}).filter(([k]) => !LAYER_KEYS.has(k)))
}

// A case session's store: the cases as the maps of one bucket, so the
// painter's own store helpers work on them, and back again for saving.
export const CASES = 'cases'
export const casesAsStore = (cases, active) => ({ [CASES]: { active: cases?.[active] ? active : null, maps: cases ?? {} } })
export const casesOfStore = store => store[CASES]?.maps ?? {}
