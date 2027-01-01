// Moving the running game when the window re-centres: every position the
// state holds, in tiles or in pixels, shifts by the same amount so nothing
// in the game notices that the map under it was swapped.
//
// Positions are found by shape rather than from a list of entity types:
// an object with numeric `x` and `y` holds a tile, one with `px` and `py` a
// pixel position, plus a few pixel pairs under other names. That covers
// entities, their AI state (paths, patrol points, last-seen and home tiles),
// projectiles, ground zones and effects without each system registering.
const TILE_SIZE = 32
// px/py everywhere; start/target on floating items; x0..y1 on lightning arcs;
// cx/cy on the rite; prevPx/prevPy on a rig's pose (its facing is the
// direction it moved since); lastPx/lastPy on a projectile (where it bursts
// when it meets a wall); _wpx/_wpy the walk-sway anchor.
const PIXEL_PAIRS = [['px', 'py'], ['startPx', 'startPy'], ['targetPx', 'targetPy'], ['x0', 'y0'], ['x1', 'y1'], ['cx', 'cy'],
  ['prevPx', 'prevPy'], ['lastPx', 'lastPy'], ['_wpx', '_wpy']]
// each name of a pair -> its other half, whether it runs across, and how many of its units a tile is
const AXIS = new Map([['x', 'y', 1], ...PIXEL_PAIRS.map(([kx, ky]) => [kx, ky, TILE_SIZE])]
  .flatMap(([kx, ky, tile]) => [[kx, { other: ky, across: true, tile }], [ky, { other: kx, across: false, tile }]]))
const num = v => typeof v === 'number' && Number.isFinite(v)
const plain = v => v !== null && typeof v === 'object' && !ArrayBuffer.isView(v) && !(v instanceof Map) && !(v instanceof Set)

export function shiftDeep(value, dxTiles, dyTiles, seen = new Set()) {
  if (!plain(value) || seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) {
    for (const item of value) shiftDeep(item, dxTiles, dyTiles, seen)
    return
  }
  // (every creature and all it holds, in the one frame the window moves: each
  // key is looked at once)
  for (const key of Object.keys(value)) {
    const v = value[key]
    if (typeof v === 'number') {
      const a = AXIS.get(key)
      if (a !== undefined && num(v) && num(value[a.other])) value[key] = v + (a.across ? dxTiles : dyTiles) * a.tile
    } else if (typeof v === 'object' && key.charCodeAt(0) !== 95) {
      // private caches (FOV lists, nav scratch) hold no positions of their own
      shiftDeep(v, dxTiles, dyTiles, seen)
    }
  }
}

const LISTS = ['entities', 'projectiles', 'zones', 'fireZones', 'lightning', 'strikes', 'shockwaves', 'arcs',
  'hitEffects', 'caveEntrances', 'houseDoors', 'signs']
// (the party's members, the driven one already moved as `player` and passed
// over by `seen`; with them each follower's walk state and the camera's glide;
// `water`: the rings and drops about who wades, systems/wade.js)
const SINGLES = ['player', 'party', 'blinkTrail', 'lastBossTile', 'tripPull', 'rite', 'water']

export function shiftState(state, dxTiles, dyTiles) {
  const seen = new Set()
  for (const key of SINGLES) shiftDeep(state[key], dxTiles, dyTiles, seen)
  for (const key of LISTS) shiftDeep(state[key], dxTiles, dyTiles, seen)
  shiftDeep(state.feedback?.floats, dxTiles, dyTiles, seen)
  // caches keyed to the old map or the old tiles
  delete state._flowFields
  if (state.player) { state.player._fovMap = null; state.player._fovLitMap = null }
}
