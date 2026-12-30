import { TILE } from '../systems/entities.js'
import { DUNE_PREFIX } from '../wilds/desert.js'
import { isHardpanSkin } from '../wilds/desert-art.js'
import { drawSprite } from './sheet.js'
import { named } from '../data/kaleva-tones.js'

// Land the hero has only guessed at (behind a dune crest: `cell.guessed`,
// systems/entities.js computePlayerFOV) is drawn as plain desert, under the
// fog: its own ground when that is desert ground (the sand, rippled, shaded
// or slip face, a dune's crest, hardpan), else GUESS_SAND; never what stands
// on it. Sand fraying into grass (ow_sand_edge_*) counts as other ground: its
// grass would show.
export const GUESS_SAND = 'ow_sand_0'
const isDesertGround = n => typeof n === 'string'
  && ((n.startsWith('ow_sand') && !n.startsWith('ow_sand_edge')) || n.startsWith(DUNE_PREFIX) || isHardpanSkin(n))
export const guessSkin = cell => isDesertGround(cell?.skin) ? cell.skin : GUESS_SAND

// a cell's ground: in its tone's colours where it has one (data/kaleva-tones.js) and they are made
const groundOf = (cell, sprites) => (cell.tone && sprites[named(cell.skin, cell.tone)]) || sprites[cell.skin]

// One map cell's art: the skin/default sprite, stair depth shading, and the
// deco (a rug) and overlay prop on top. Pure function of the cell and sprites — nothing here
// depends on time or camera, which is what lets tile-layer.js bake it.
function drawOverlay(ctx, tileObj, px, py, S, sprites, bare = false) {
  // A house floor carries a third layer between its ground and what stands
  // on it: the rug under a table (renderer/interior/).
  if (tileObj?.deco && sprites[tileObj.deco]) drawSprite(ctx, sprites[tileObj.deco], px, py, S, S)
  // furniture shadows (render/interior-shade.js): what stands above falls on
  // this cell, then this cell's own thing throws its shadow, then it stands
  if (tileObj?.castAbove && sprites[`${tileObj.castAbove}#below`]) drawSprite(ctx, sprites[`${tileObj.castAbove}#below`], px, py, S, S)
  if (bare) return
  if (tileObj?.overlay && sprites[`${tileObj.overlay}#cast`]) drawSprite(ctx, sprites[`${tileObj.overlay}#cast`], px, py, S, S)
  if (tileObj?.overlay && sprites[tileObj.overlay]) {
    drawSprite(ctx, sprites[tileObj.overlay], px, py, S, S)
  }
}

// `part`: 'all' draws the whole cell. A cell that is walked under
// (`over`, wilds/over.js) is drawn in two goes round the people: 'under' its
// ground, 'over' what stands on it; 'over' draws nothing of any other cell.
// 'guess' draws a cell only guessed at (guessSkin), whatever it is.
// 'bare' draws the whole cell but what stands on it (its overlay): scenery
// stands there in its place (scenery/place.js hidesOverlay), or the overlay
// is drawn after the scenery, on its own, by 'overlay'.
// 'lies' draws the square of a big picture that lies on the cell's ground
// (`lies`, render/sheet.js), and nothing else: the tile layer lays it over
// the ground and what the scenery puts on it, under all that stands. No other
// part draws it.
export function drawTile(ctx, tileId, px, py, S, sprites, tileObj = null, part = 'all') {
  if (part === 'guess') { const g = sprites[guessSkin(tileObj)]; if (g) drawSprite(ctx, g, px, py, S, S); return }
  if (part === 'lies') { const l = sprites[tileObj?.lies]; if (l) drawSprite(ctx, l, px, py, S, S); return }
  if (part === 'overlay') {
    if (!tileObj?.overlay) return
    const cast = sprites[`${tileObj.overlay}#cast`], o = sprites[tileObj.overlay]
    if (cast) drawSprite(ctx, cast, px, py, S, S)
    if (o) drawSprite(ctx, o, px, py, S, S)
    return
  }
  const bare = part === 'bare'
  if (part !== 'all' && !bare) {
    if (part === 'over') { if (tileObj?.over) drawOverlay(ctx, tileObj, px, py, S, sprites); return }
    if (tileObj?.over) { const g = groundOf(tileObj, sprites) ?? sprites.floor; if (g) drawSprite(ctx, g, px, py, S, S); return }
  }
  if (tileId === TILE.STAIR) {
    const w   = tileObj?.stairWidth ?? 1
    const col = tileObj?.stairCol   ?? 0
    let s
    if (w === 3) {
      s = col === 0 ? sprites.stair_left : col === 1 ? sprites.stair_mid : sprites.stair_right
    }
    s = s ?? sprites.stair
    if (s) drawSprite(ctx, s, px, py, S, S)
    else { ctx.fillStyle = '#111'; ctx.fillRect(px, py, S, S) }
    const depth = tileObj?.stairDepth
    if (depth > 0) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(depth / 7, 1) * 0.85})`
      ctx.fillRect(px, py, S, S)
    }
    return
  }
  if (tileId === TILE.SNARE) {
    if (sprites.floor) drawSprite(ctx, sprites.floor, px, py, S, S)
    ctx.fillStyle = 'rgba(0, 200, 200, 0.35)'
    ctx.fillRect(px, py, S, S)
    return
  }
  // Decoration-pass skin (only ever set on floor/wall cells)
  const ground = tileObj?.skin && groundOf(tileObj, sprites)
  if (ground) {
    drawSprite(ctx, ground, px, py, S, S)
    drawOverlay(ctx, tileObj, px, py, S, sprites, bare)
    return
  }
  const s = (() => {
    switch (tileId) {
      case TILE.WALL:        return sprites.wall
      case TILE.FLOOR:       return sprites.floor
      case TILE.FLOOR_WOOD:  return sprites.floor_wood
      case TILE.COLUMN:      return sprites.column
      case TILE.DOOR:        return sprites.door
      case TILE.STAIRS_DOWN: return sprites.stairs_dn
      case TILE.STAIRS_UP:   return sprites.stairs_up
      case TILE.TREASURE:    return sprites.treasure
      case TILE.SHRINE:      return sprites.shrine
      case TILE.SAND:        return sprites.sand
      default: return null
    }
  })()
  if (s) drawSprite(ctx, s, px, py, S, S)
  else { ctx.fillStyle = '#111'; ctx.fillRect(px, py, S, S) }
  if (tileId === TILE.STAIRS_DOWN && tileObj?.stairDepth > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(tileObj.stairDepth / 7, 1) * 0.85})`
    ctx.fillRect(px, py, S, S)
  }
  drawOverlay(ctx, tileObj, px, py, S, sprites, bare)
}
