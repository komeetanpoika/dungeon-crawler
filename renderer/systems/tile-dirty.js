// Tile-change notices for the renderer's cached tile layer. Map cells are
// plain objects mutated in place (a felled tree, a pier gap opened), and the
// tile layer keeps baked chunk images of them — so anything that changes a
// cell's tile/overlay/skin after generation calls markTileDirty and the
// layer rebakes that chunk on its next frame. Exploration needs no mark: the
// layer notices newly explored cells itself.
const dirty = new WeakMap()   // map -> flat [x, y, x, y, ...]
const versions = new WeakMap()   // map -> how many marks it has had (never reset)

// A map that something else holds a copy of in its cells (the Kalevanlinna
// pocket: a region's zone is the same cell objects on two maps) may ask to be
// told which cell was marked. None by default: a map nobody watches costs one
// lookup per mark.
const watchers = new WeakMap()   // map -> (x, y) => void
export function watchTiles(map, fn) { watchers.set(map, fn) }

export function markTileDirty(map, x, y) {
  watchers.get(map)?.(x, y)
  let list = dirty.get(map)
  if (!list) dirty.set(map, list = [])
  list.push(x, y)
  versions.set(map, (versions.get(map) ?? 0) + 1)
}

// The same cell changed on another map that holds it too (the pocket): no
// chunk to bake there, but what is cached by version (the light's grids) is out of date.
export function bumpTileVersion(map) { versions.set(map, (versions.get(map) ?? 0) + 1) }

// How many times a map has been marked; 0 for one never marked. Lets a cache
// built from the tiles (the light's solid grid) know when it is stale.
export function tileVersion(map) {
  return versions.get(map) ?? 0
}

// Hand the pending notices for a map to the caller and forget them.
export function takeDirtyTiles(map) {
  const list = dirty.get(map)
  if (list) dirty.delete(map)
  return list ?? null
}
