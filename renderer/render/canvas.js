import { seeKey, seeTargets, stepSee } from './see-behind.js'
import { visibleFollowers } from '../systems/party.js'
import { drawSunbeam } from './sunbeam.js'
import { FACING_ANGLE, isWalkable, makeGarbContents } from '../systems/entities.js'
import { heroPicture, lookParts, playerSpriteKey, SPRITE_BASE, SPRITE_TINT } from './hero-look.js'
import { loadSprites, loadMoreSprites, cpuCanvas } from './sprites.js'
import { walkTilt } from '../systems/walk.js'
import { drawDragonBoss } from './dragonboss.js'
import { drawDragonBossPixel } from './dragonboss-pixel.js'
import { PIXEL_SKIN } from '../systems/dragonboss.js'
import { LIFT_TILES, dragonSeen } from './dragon-fx.js'
import { DRAGON } from '../data/dragon-boss.js'
import { WEAPONS, getEnemyWeapon } from '../systems/enemy-attack.js'
import { getSwingArc, CHARGE } from '../systems/melee.js'
import { GUST_CHARGE } from '../systems/magic.js'
import { DRAW_CHARGE } from '../systems/ranged.js'
import { FLOAT_DUR, BUBBLE_DUR, BANNER_DUR, HIT_LIFE, ambientSpeakers } from '../systems/feedback.js'
import { spriteKeyFor, REACT_TIME } from '../systems/npc.js'
import { vendorOf } from '../systems/coin.js'
import { drawNpcSheet } from './npc-sheets.js'
import { NPC_SPECIES } from '../data/npcs.js'
import { campfireAlpha, flareScale, isBlueFire } from '../systems/campfire.js'
import { creatureAlpha } from '../systems/creatures.js'
import { ERUPT_TIME } from '../systems/monsters/maahinen.js'
import { getMonsterDef, drawGeneratedMonster, isStoryCreature, drawMonsterFx, drawnTop, posedHead } from '../systems/monsters.js'
import { STRIKE_LIFE, LIGHTNING } from '../systems/spells/lightning.js'
import { makeWeatherLayer, drawNight, drawFog, drawHaze, drawHeat, hazeClearRect } from './weather.js'
import { makeLightLayer } from './light.js'
import { drawLockFires, drawLockGlow, lockFlames, lockShine } from './lock.js'
import { drawPike } from './pike.js'
import { drawShore, drawShoreAir } from './shore.js'
import { torchFlicker } from '../systems/torches.js'
import { makeTranceLayer, makeHueWheel, drawRainbow, drawWash } from './trance.js'
import { isPoisoned } from '../systems/poison.js'
import { isFrog } from '../systems/hex.js'
import { canPay } from '../systems/trade.js'
import { wrathOf } from '../systems/tribes.js'
import { iconSpriteFor } from './icons.js'
import { spriteHue } from '../systems/rites.js'
import { drawTile } from './tiles.js'
import { makeTileLayer, makeDirectTileLayer, CHUNK } from './tile-layer.js'
import { makeTrackLayer } from './track.js'
import { makeEbbView, readyEbb } from './ebb.js'
import { drawComboFx, drawArrowTrail, drawBuffSpot, drawBuffUnder, drawBuffOver } from './pvp-fx.js'
import { BUFF_COLORS } from '../data/pvp.js'
import { CHAMPION } from '../data/champion.js'
import { scaleOf, feetBelow } from '../systems/champion.js'
import { arrestFade } from '../wilds/city/crime.js'
import { drawCityGround, drawCityOver, drawCityAir, drawCityGlow, drawCartAt } from './city-fx.js'
import { LOOKS, PICTURES, pictureTiles } from '../data/scenery.js'
import { activeLook } from '../scenery/look.js'
import { buildPictures, readyOnce, pictureDefsFromFile, wholeDefs } from '../scenery/pictures.js'
import { BOX, CELL } from '../scenery/place.js'
import { drawItems, coverItems } from '../scenery/draw.js'
import { THING_TYPES, drawDungeonThing, mimicLift } from './dungeon-things.js'
import { backingRatio, MAX_BACKING_RATIO, groundCam } from './frame-budget.js'

// how solid a crown is drawn over whoever stands behind it (a look with cover 'ghost')
const COVER_ALPHA = 0.5

const TILE_SIZE = 32

export { drawTile }

function drawWeapon(ctx, weaponType, px, py, S, sprites) {
  const key = `weapon_${weaponType}`
  const s = sprites[key]
  if (s) {
    ctx.fillStyle = '#1e1612'
    ctx.fillRect(px, py, S, S)
    ctx.drawImage(s, px, py, S, S)
  }
}

function drawPotion(ctx, px, py, S, sprite) {
  if (sprite) ctx.drawImage(sprite, px, py, S, S)
}

function drawImg(ctx, sprite, px, py, w, h, flip = false) {
  if (!flip) { ctx.drawImage(sprite, px, py, w, h); return }
  ctx.save()
  ctx.translate(px + w, py)
  ctx.scale(-1, 1)
  ctx.drawImage(sprite, 0, 0, w, h)
  ctx.restore()
}

// Weapon gripped in the hand. Walker local space: origin at the feet,
// un-flipped (facing east); the grip (bottom-center of the weapon tile) sits
// in the palm at mid-body, blade tilted slightly outward. Sized between the
// old carried icon (0.55S) and the swing animation's weapon (1S).
const GRIP_SCALE = 0.8
function drawHeldWeapon(ctx, ws, S) {
  const hw = Math.round(S * GRIP_SCALE)
  ctx.save()
  ctx.translate(-S * 0.30, -S * 0.34)
  ctx.rotate(-0.35)
  ctx.drawImage(ws, -hw / 2, -hw * 0.85, hw, hw)
  ctx.restore()
}

// The other hand: the offhand item mirrored across the body at the same grip
// scale as the main hand. A raised shield comes up in front, larger, so the
// block reads at a glance.
function drawOffhandItem(ctx, ws, S, raised) {
  const hw = Math.round(S * (raised ? 0.9 : GRIP_SCALE))
  ctx.save()
  if (raised) ctx.translate(S * 0.05, -S * 0.5)
  else { ctx.translate(S * 0.30, -S * 0.34); ctx.rotate(0.35) }
  ctx.scale(-1, 1)
  ctx.drawImage(ws, -hw / 2, -hw * 0.85, hw, hw)
  ctx.restore()
}

function drawWalker(ctx, sprite, px, py, S, flip, tiltDeg, heldWeapon = null) {
  ctx.save()
  ctx.translate(px + S / 2, py + S)        // pivot at the feet (center-bottom)
  ctx.rotate(tiltDeg * Math.PI / 180)
  ctx.scale(flip ? -1 : 1, 1)
  ctx.drawImage(sprite, -S / 2, -S, S, S)
  if (heldWeapon) drawHeldWeapon(ctx, heldWeapon, S)
  ctx.restore()
}

// The hexed hero (systems/hex.js): a small green frog where he stood, drawn
// in code on the sprites' 16-px grid, squatting on the tile's floor. It looks
// the way he faces (mirrored for west, as his own sprite is) and hops while
// he moves: the walk's own stride (systems/walk.js) lifts it off its shadow
// and stretches the hind leg. px, py: the tile's top-left on screen.
const FROG = { skin: '#63c048', dark: '#2a6426', belly: '#dceba0', eye: '#f7f4d6', pupil: '#16210f' }
export function drawFrog(ctx, hero, px, py, S) {
  const u = S / 16
  const amp = hero.swayAmp ?? 0
  const hop = Math.abs(Math.sin(hero.walkPhase ?? 0)) * amp        // 0 on the ground .. 1 at the top
  const lift = Math.round(hop * 3 * u)
  const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x * u), Math.round(y * u), Math.round(w * u), Math.round(h * u)) }
  ctx.save()
  ctx.translate(px + S / 2, py + S - Math.round(2 * u))   // its feet, a little up from the tile's edge
  ctx.scale(hero.facing === 'west' ? -1 : 1, 1)           // drawn looking east
  const a = ctx.globalAlpha
  ctx.globalAlpha = a * 0.28
  r(-4 + hop, -1, 9 - 2 * hop, 1.5, '#000000')            // its shadow, smaller under a hop
  ctx.globalAlpha = a
  ctx.translate(0, 0 - lift)
  // hind leg: folded at rest, kicked out behind in the air
  if (hop > 0.35) { r(-8, -3, 4, 2, FROG.dark); r(-9, -2, 2, 2, FROG.dark) }
  else { r(-6, -5, 4, 4, FROG.dark); r(-7, -1, 4, 1, FROG.dark) }
  // body and head
  r(-4, -7, 8, 6, FROG.skin)
  r(-5, -5, 1, 3, FROG.skin)
  r(2, -8, 4, 6, FROG.skin)
  r(6, -6, 1, 3, FROG.skin)
  r(-3, -8, 5, 1, FROG.dark)                               // the back's ridge
  r(-1, -3, 6, 2, FROG.belly)                              // pale belly and throat
  r(3, -4, 4, 1, FROG.dark)                                // the wide mouth
  // the eye on its bulge
  r(2, -10, 3, 2, FROG.skin)
  r(3, -10, 2, 2, FROG.eye)
  r(4, -9, 1, 1, FROG.pupil)
  // front leg
  r(3, -2, 2, 2, FROG.dark)
  r(3, 0, 3, 1, FROG.dark)
  ctx.restore()
}

// Whether to draw the player this frame. Flickers while invulnerable (i-frames).
export function isFlickerVisible(invulnTimer, interval = 0.06) {
  if (!(invulnTimer > 0)) return true
  return Math.floor(invulnTimer / interval) % 2 === 0
}

// The player's look is what the character being played wears: one picture
// composed of a head, a body and feet (render/hero-look.js heroPicture). The
// four whole figures it replaced are still what an arena hero is drawn as.
export { playerSpriteKey }

// A ring is one pixel on the hand: every few seconds it catches the light.
// Walker local space (origin at the feet, un-flipped), like drawHeldWeapon.
const GLINT_EVERY = 3, GLINT_FOR = 0.15
function drawRingGlint(ctx, entity, S) {
  if (entity.cls) return
  const ring = lookParts(entity).ring
  if (!ring || (performance.now() / 1000) % GLINT_EVERY > GLINT_FOR) return
  const u = S / 16
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(-S / 2 + ring.at[0] * u, -S + ring.at[1] * u, u, u)
}

// Elk-hide Boots on a sprint kick a pale puff up behind the heels, a step at
// a time (four pixels on a foot cannot say "these run like weather").
function drawBootPuff(ctx, hero, hx, hy, S) {
  if (!hero.sprinting || hero.cls || hero.gear?.[hero.attackMode ?? 'melee']?.boots?.gearType !== 'elk') return
  const u = S / 16, step = Math.floor((hero.walkPhase ?? 0) / (Math.PI / 2)) % 2
  ctx.save()
  ctx.fillStyle = '#f4f1e6'
  ctx.globalAlpha *= 0.6
  ctx.fillRect(hx + (step ? 3 : 11) * u, hy + S - 2 * u, 2 * u, u)
  ctx.fillRect(hx + (step ? 12 : 4) * u, hy + S - u, u, u)
  ctx.restore()
}

// The bound captive (a placeholder look): the share of its height the figure
// keeps sitting on the floor, the rope and the dark edge that makes it show on
// any floor (the edge 1 px wider each side), and the three turns: rows as
// shares of the tile from its top (below the face of the sitting figure, so
// it reads as someone tied up), running from `from` to `to` across it.
const CAPTIVE = { sit: 0.72, rope: '#e8d9a8', ropeEdge: '#3b2a1a', ropeWidth: 2, turns: [0.72, 0.84, 0.96], from: 0.18, to: 0.82 }

export function drawEntity(ctx, entity, px, py, S, sprites) {
  if (entity.type === 'door') {
    const s = sprites[`door_${entity.frame}`]
    if (s) ctx.drawImage(s, px, py, S, S)
    return
  }
  if (entity.type === 'key') {
    // (tools/make-dungeon-tiles.mjs draws it; the emoji only where its tile is not loaded)
    if (sprites.dg_key) { ctx.drawImage(sprites.dg_key, px, py, S, S); return }
    ctx.save()
    ctx.font = `${Math.round(S * 0.9)}px serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('🔑', px + S / 2, py + S / 2)
    ctx.restore()
    return
  }
  if (entity.type === 'treasure') {
    const s = sprites[`weapon_${entity.weaponType}`] ?? sprites.treasure
    if (s) {
      const prevFilter = ctx.filter
      ctx.filter = 'sepia(1) saturate(3) brightness(1.15)'  // gold tint — placeholder treasure
      ctx.drawImage(s, px, py, S, S)
      ctx.filter = prevFilter
    }
    return
  }
  if (entity.type === 'chest') {
    const s = sprites[`chest_${entity.frame}`]
    if (s) ctx.drawImage(s, px, py - mimicLift(entity, S), S, S)
    return
  }
  if (THING_TYPES.has(entity.type)) return drawDungeonThing(ctx, entity, px, py, S, sprites)
  if (entity.type === 'dragon') {
    if (sprites.dragon) {
      const ds = S * 3
      const flip = entity.facing === 'west'
      drawImg(ctx, sprites.dragon, px - S, py - S * 2, ds, ds, flip)
    }
    return
  }
  if (entity.type === 'weapon') {
    drawWeapon(ctx, entity.weaponType, px, py, S, sprites)
    return
  }
  if (entity.type === 'potion') {
    drawPotion(ctx, px, py, S, sprites.potion)
    return
  }
  if (entity.type === 'campfire') {
    if (entity.stand) return   // part of a picture, over the people: render/lock.js
    // a fire in a brazier (the copper mountain's) is the lit bowl, not logs on the ground
    const s = (entity.brazier && sprites.prop_brazier_lit) || sprites.prop_campfire
    if (!s) return
    const prev = ctx.globalAlpha, prevF = ctx.filter
    ctx.globalAlpha = prev * campfireAlpha(entity)
    // Deadwood burns blue: the orange flame swung round the hue wheel, kept saturated.
    if (isBlueFire(entity)) ctx.filter = 'hue-rotate(195deg) saturate(1.1) brightness(1.15)'
    const D = S * flareScale(entity)   // (up from its foot)
    ctx.drawImage(s, px + (S - D) / 2, py + S - D, D, D)
    ctx.filter = prevF; ctx.globalAlpha = prev
    return
  }
  if (entity.type === 'echo') {
    const s = sprites.player_magic
    const fade = entity.fadeA ?? 0
    if (!s || fade <= 0) return
    const bob = Math.round(Math.sin((entity.t ?? 0) * 2.2 * Math.PI * 2) * 3)
    const prevA = ctx.globalAlpha, prevF = ctx.filter
    ctx.fillStyle = `rgba(120,200,255,${(0.18 * fade).toFixed(3)})`
    ctx.beginPath()
    ctx.ellipse(px + S / 2, py + S - 2, S * 0.45, S * 0.18, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.filter = 'hue-rotate(160deg) saturate(0.6)'
    const trail = entity.trail ?? []
    for (const [j, a] of [[2, 0.12], [1, 0.25]]) {
      const tr = trail[j]
      if (!tr) continue
      ctx.globalAlpha = prevA * 0.55 * fade * a
      ctx.drawImage(s, px + Math.round(tr.px - entity.px), py + Math.round(tr.py - entity.py) + bob, S, S)
    }
    ctx.globalAlpha = prevA * 0.55 * fade
    ctx.drawImage(s, px, py + bob, S, S)
    ctx.filter = prevF; ctx.globalAlpha = prevA
    return
  }
  if (entity.type === 'captive') {
    // A bound ranger (a placeholder look, CAPTIVE above): the Archer in the
    // coat, holding nothing (attackTimer 1 hides the held weapon), sat on the
    // floor (drawn shorter, squashed from the feet), three light ropes across
    // over a dark edge.
    const { type, ...coat } = makeGarbContents('ranger')
    ctx.save()
    ctx.translate(0, py + S)
    ctx.scale(1, CAPTIVE.sit)
    ctx.translate(0, -(py + S))
    drawEntity(ctx, { type: 'player', attackMode: 'ranged', facing: 'south', gear: { ranged: { garb: coat } }, attackTimer: 1 }, px, py, S, sprites)
    ctx.restore()
    ctx.save()
    for (const [style, width] of [[CAPTIVE.ropeEdge, CAPTIVE.ropeWidth + 2], [CAPTIVE.rope, CAPTIVE.ropeWidth]]) {
      ctx.strokeStyle = style; ctx.lineWidth = width
      for (const f of CAPTIVE.turns) {
        const y = Math.round(py + S * f)
        ctx.beginPath(); ctx.moveTo(px + S * CAPTIVE.from, y); ctx.lineTo(px + S * CAPTIVE.to, y); ctx.stroke()
      }
    }
    ctx.restore()
    return
  }
  if (entity.type === 'floating_item') {
    const c = entity.contents
    if (c.type === 'weapon' || c.type === 'ranged' || c.type === 'wand' || c.type === 'shield') {
      const s = sprites[`weapon_${c.weaponType}`]
      if (s) ctx.drawImage(s, px, py, S, S)  // no background fill — item is airborne
    } else if (c.type === 'garb' || c.type === 'outfit') {   // 'outfit': a cave saved before the rename
      // (a Leather Coat from before armor had a slot, still lying in a saved
      // cave or chest, is the Leather Jerkin it becomes when picked up)
      const type = c.garbType ?? c.outfitType
      const s = type === 'leather' ? sprites.gear_leather : sprites[`garb_${type}`]
      if (s) ctx.drawImage(s, px, py, S, S)  // no background fill — item is airborne
    } else if (c.gearType) {
      // a worn piece: headwear, armor, boots or a ring
      const s = sprites[`gear_${c.gearType}`]
      if (s) ctx.drawImage(s, px, py, S, S)
    } else if (c.type === 'potion') {
      drawPotion(ctx, px, py, S, sprites.potion)
    } else if (c.type === 'ammo') {
      // A dropped bundle shows its ammo kind, not the bow it came from.
      const s = sprites[{ arrow: 'item_arrows', bolt: 'item_bolts', stone: 'item_stones' }[c.ammoKind]]
      if (s) ctx.drawImage(s, px, py, S, S)
    } else {
      const key = { mushroom: 'ow_mushroom', meat: 'item_meat', cooked_meat: 'item_meat_cooked', lumber: 'item_lumber',
                    deadwood: 'item_deadwood', greywood: 'item_deadwood', clapper: 'item_clapper', fleece: 'item_fleece',
                    beer: 'item_beer', sausage: 'item_sausage', sampo_sea: 'item_sampo_sea', sampo_mountain: 'item_sampo_mountain',
                    sampo_marsh: 'item_sampo_marsh', pike_jaw: 'item_pike_jaw', sampo: 'item_sampo', herring: 'item_herring',
                    bread: 'item_bread', turnip: 'item_turnip', coins: 'item_coin' }[c.type]
      const s = key && sprites[key]
      if (s) ctx.drawImage(s, px, py, S, S)
      else { ctx.font = `${Math.round(S*0.8)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', px + S/2, py + S/2) }
    }
    return
  }
  if (entity.type === 'prop') {
    const s = sprites[entity.propType]
    if (entity.isFountainBasin) {
      // Draw only top 11/16 rows — floor tile beneath shows through bottom 5 rows
      if (s) ctx.drawImage(s, 0, 0, 16, 11, px, py, S, Math.round(S * 11 / 16))
      if (entity.flowing) drawBasinRipple(ctx, px, py, S, entity.fountainTime ?? 0)
      return
    }
    if (entity.isFountainWall) {
      if (s) ctx.drawImage(s, px, py, S, S)
      if (entity.flowing) drawGargoyleStream(ctx, px, py, S, entity.fountainTime ?? 0)
      return
    }
    if (s) ctx.drawImage(s, px, py, S, S)
    return
  }
  if (entity.type === 'cyclops') {
    const S2 = S * 2
    const shakeX = entity.state === 'charge_windup' ? Math.sin(Date.now() * 0.03) * 3 : 0
    const savedAlpha = ctx.globalAlpha
    if (entity.state === 'stunned') ctx.globalAlpha = 0.6
    if (sprites.cyclops) ctx.drawImage(sprites.cyclops, px - Math.round(S / 2) + shakeX, py - Math.round(S / 2), S2, S2)
    if (sprites.weapon_club && !entity.attack) {
      const cw = Math.round(S * 1.1)
      ctx.save()
      ctx.translate(px + S / 2 + shakeX, py + S / 2)   // body center of the 2S sprite
      if (entity.state === 'slam_windup' || entity.state === 'slamming') {
        // club raised overhead, quivering through the windup
        const q = entity.state === 'slam_windup' ? Math.sin(Date.now() * 0.04) * 0.06 : 0
        ctx.rotate(q)
        ctx.drawImage(sprites.weapon_club, -cw / 2, -Math.round(S2 * 0.95), cw, cw)
      } else {
        // gripped in its fist, tilted outward
        ctx.translate(-S * 0.75, S * 0.45)
        ctx.rotate(-0.45)
        ctx.drawImage(sprites.weapon_club, -cw / 2, -Math.round(cw * 0.85), cw, cw)
      }
      ctx.restore()
    }
    ctx.globalAlpha = savedAlpha
    return
  }
  if (entity.type === 'wizard') {
    if (sprites.wizard) drawWalker(ctx, sprites.wizard, px, py, S, false, walkTilt(entity))
    if (entity.shieldTimer > 0) {
      ctx.save()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.globalAlpha = 0.8
      ctx.beginPath()
      ctx.arc(px + S / 2, py + S / 2, S * 0.8, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
    return
  }
  if (entity.type === 'guard') {
    const flip = entity.facing === 'west'
    const held = entity.attack ? null : sprites.weapon_sword   // the swing draws it instead
    if (sprites.guard) drawWalker(ctx, sprites.guard, px, py, S, flip, walkTilt(entity), held)
    return
  }
  if (entity.type === 'npc') {
    const def = NPC_SPECIES[entity.species]
    const flip = entity.facing === 'west'
    if (def?.sheet) { drawNpcSheet(ctx, entity, def.sheet, px, py, S, flip); return }
    const key = spriteKeyFor(entity)
    // a hostile walker looks alert, but the city's people keep their own look
    // (a watchman after the player is still the watch)
    const s = (entity.hostile && def?.walker && def.faction !== 'city' ? sprites.guard_alert : null) ?? sprites[key]
    if (!s) return
    if (def?.walker) { drawWalker(ctx, s, px, py, S, flip, walkTilt(entity)); return }
    const rt = entity.ai?.reactTimer ?? 0
    const hop = rt > 0 ? Math.round(6 * Math.sin(Math.PI * (1 - rt / REACT_TIME))) : 0
    drawImg(ctx, s, px, py - hop, S, S, flip)
    return
  }
  if (entity.type === 'crab') {
    if (sprites.crab) ctx.drawImage(sprites.crab, px, py, S, S)
    return
  }
  if (entity.type === 'pvp_pickup') {
    if (entity.kind === 'buff') { drawBuffSpot(ctx, entity, sprites, px, py, S); return }
    const key = { flask: 'potion', quiver: 'item_arrows', rune: 'weapon_ukonvasara' }[entity.kind]
    const s = sprites[key]
    if (entity.kind === 'rune') drawRuneGlow(ctx, px + S / 2, py + S / 2, S)
    if (s) ctx.drawImage(s, px, py, S, S)
    return
  }
  if (entity.type === 'player' || entity.type === 'hero') {
    // the coven's hex (systems/hex.js): a frog in his place, with nothing in its hands
    if (isFrog(entity)) { drawFrog(ctx, entity, px, py, S); return }
    const flip = entity.facing === 'west'
    const tilt = walkTilt(entity)
    ctx.save()
    ctx.translate(px + S / 2, py + S)        // pivot at the feet
    ctx.rotate(tilt * Math.PI / 180)
    ctx.scale(flip ? -1 : 1, 1)              // flip handled here, so draw un-flipped below
    const s = heroPicture(entity, entity.attackMode ?? 'melee', sprites)
    if (s) ctx.drawImage(s, -S / 2, -S, S, S)
    drawRingGlint(ctx, entity, S)
    if (!(entity.attackTimer > 0)) {   // the swing animation draws the melee weapon instead
      // One hand per stance: the bow in ranged, the wand hand in magic (a bow
      // stays slung there), the blade in melee.
      const held = entity.attackMode === 'ranged' ? entity.ranged
        : entity.attackMode === 'magic' ? entity.wand
        : entity.weapon
      const ws = held && sprites[`weapon_${held.weaponType}`]
      if (ws) drawHeldWeapon(ctx, ws, S)
      const off = entity.gear?.[entity.attackMode ?? 'melee']?.off
      if (off && off.kind !== 'consumable') {
        const os = sprites[`weapon_${off.weaponType}`]
        if (os) drawOffhandItem(ctx, os, S, !!entity.blocking && off.kind === 'shield')
      }
    }
    ctx.restore()
    return
  }
  if (entity.type === 'wild_mushroom') {
    const s = sprites.ow_mushroom
    const deg = Math.round(((entity.hueT ?? 0) * 60) % 360)
    ctx.save()
    ctx.filter = `hue-rotate(${deg}deg) saturate(1.6)`
    if (s) ctx.drawImage(s, px, py, S, S)
    else { ctx.font = `${Math.round(S * 0.8)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🍄', px + S / 2, py + S / 2) }
    ctx.restore()
    return
  }
  const flip = entity.facing === 'west'
  const s = (() => {
    switch (entity.type) {
      case 'monster': return sprites[`monster_${entity.variant ?? 'weak'}`]
      case 'trap':    return entity.triggered ? null : sprites.trap
      case 'puzzle':  return entity.solved ? null : sprites.puzzle
      default: return null
    }
  })()
  if (s) drawImg(ctx, s, px, py, S, S, flip)
}

// A blade turned by the dragon's scales: a few pale sparks flying from where
// it struck, and no red flash, so a blow that did nothing never looks like one
// that did. (px, py) is the world point, not a tile. Fades over HIT_LIFE like
// the flash below.
function drawGlance(ctx, px, py, camX, camY, S, t = 0) {
  const k = Math.min(1, t / HIT_LIFE), x = Math.round(px - camX), y = Math.round(py - camY)
  ctx.save()
  ctx.globalAlpha = 1 - k * 0.7
  ctx.strokeStyle = '#f4f1e6'
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + 0.4, r0 = S * (0.12 + 0.3 * k), r1 = S * (0.3 + 0.45 * k)
    ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1)
  }
  ctx.stroke()
  ctx.restore()
}

// A blow's flash, fading over its HIT_LIFE (systems/feedback.js ageHitEffects)
function drawHitEffect(ctx, x, y, camX, camY, S, t = 0) {
  const px = Math.round(x * S - camX)
  const py = Math.round(y * S - camY)
  ctx.save()
  ctx.globalAlpha = Math.max(0.25, 1 - t / HIT_LIFE)
  ctx.fillStyle = 'rgba(255, 70, 0, 0.72)'
  ctx.fillRect(px, py, S, S)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(px + 5, py + 5); ctx.lineTo(px + S - 5, py + S - 5)
  ctx.moveTo(px + S - 5, py + 5); ctx.lineTo(px + 5, py + S - 5)
  ctx.stroke()
  ctx.restore()
}

// The icy tint a frozen enemy wears: desaturated and lifted, then a pale sheen
// over the cell so the freeze reads even on an already-pale sprite.
const FROZEN_FILTER = 'saturate(0.4) brightness(1.3)'
// a poisoned hero (systems/poison.js) goes a sickly green
const POISON_FILTER = 'sepia(0.8) hue-rotate(50deg) saturate(2.2)'

function drawFrozenSheen(ctx, px, py, S) {
  ctx.save()
  ctx.globalAlpha = 0.35
  ctx.fillStyle = '#bfdbfe'
  ctx.fillRect(px, py, S, S)
  ctx.restore()
}

const ZONE_FADE = 1   // seconds a patch spends fading out at the end of its life

// Ground zones (systems/spells.js's `zone` primitive). Only bramble exists so
// far; the switch is here so a second kind is a case, not a rewrite. Three
// thorn strokes per cell, seeded by the cell coords rather than the wall clock
// so the scribble sits still for the patch's whole life.
function drawZones(ctx, zones, camX, camY, S) {
  for (const z of zones ?? []) {
    if (z.kind !== 'bramble') continue
    const fade = Math.max(0, Math.min(1, (z.dur - (z.age ?? 0)) / ZONE_FADE))
    ctx.save()
    ctx.globalAlpha = 0.6 * fade
    ctx.strokeStyle = '#365314'
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    for (const t of z.tiles ?? []) {
      const tx = Math.round(t.x * S - camX), ty = Math.round(t.y * S - camY)
      for (let i = 0; i < 3; i++) {
        const lean = (t.x * 7 + t.y * 13 + i * 5) % 5
        ctx.beginPath()
        ctx.moveTo(tx + 3 + lean * 2, ty + S - 3)
        ctx.lineTo(tx + S - 4 - i * 4, ty + 3 + lean)
        ctx.stroke()
      }
    }
    ctx.restore()
  }
}

// Call Lightning, before the strike: a dashed ring spinning over the marked
// cell, drawn as six arc segments so no setLineDash support is assumed. The
// alpha crackles off the mark's own age — again, no wall clock.
function drawLightningMarks(ctx, marks, camX, camY, S) {
  for (const m of marks ?? []) {
    if (m.struck) continue
    const t = m.t ?? 0
    const cx = Math.round(m.x * S - camX) + S / 2
    const cy = Math.round(m.y * S - camY) + S / 2
    ctx.save()
    ctx.strokeStyle = '#a78bfa'
    ctx.lineWidth = 2
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 30)
    for (let i = 0; i < 6; i++) {
      const a0 = t * 6 + i * (Math.PI / 3)
      ctx.beginPath()
      ctx.arc(cx, cy, S * 0.38, a0, a0 + Math.PI / 5)
      ctx.stroke()
    }
    ctx.restore()
  }
}

// Call Lightning, the strike itself: the 3×3 lit pale violet and a jagged bolt
// down from the top of the screen. The zig is seeded by the tile so a strike
// does not shimmer between frames of its 0.15 s.
function drawLightningBolts(ctx, strikes, camX, camY, S) {
  for (const s of strikes ?? []) {
    const k = Math.max(0, 1 - (s.t ?? 0) / STRIKE_LIFE)
    if (k <= 0) continue
    const cx = Math.round(s.x * S - camX) + S / 2
    const cy = Math.round(s.y * S - camY) + S / 2
    ctx.save()
    ctx.globalAlpha = 0.5 * k
    ctx.fillStyle = '#e9d5ff'
    ctx.fillRect(Math.round((s.x - 1) * S - camX), Math.round((s.y - 1) * S - camY), S * 3, S * 3)
    ctx.globalAlpha = k
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(cx, 0)
    const steps = 6
    for (let i = 1; i <= steps; i++) {
      const zig = i === steps ? 0 : Math.sin(s.x * 3 + s.y * 5 + i * 2.7) * S * 0.45
      ctx.lineTo(cx + zig, (cy * i) / steps)
    }
    ctx.stroke()
    ctx.restore()
  }
}

// Ukonvasara's lightning (systems/hammer.js): a jagged arc between two
// points — chain hops enemy to enemy, and the shock's short stroke down onto
// the enemy. Zig seeded by the endpoints so an arc holds still for its life.
function drawArcs(ctx, arcs, camX, camY, S) {
  for (const a of arcs ?? []) {
    const k = Math.max(0, 1 - (a.t ?? 0) / (a.dur || 1))
    if (k <= 0) continue
    const x0 = a.x0 - camX, y0 = a.y0 - camY, x1 = a.x1 - camX, y1 = a.y1 - camY
    const dx = x1 - x0, dy = y1 - y0
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len, ny = dx / len          // normal, for the zig
    const steps = Math.max(3, Math.min(8, Math.round(len / (S * 0.5))))
    ctx.save()
    ctx.lineJoin = 'round'
    for (const [width, colour, alpha] of [[5, '#a78bfa', 0.45], [2, '#ffffff', 1]]) {
      ctx.globalAlpha = alpha * k
      ctx.strokeStyle = colour
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      for (let i = 1; i <= steps; i++) {
        const f = i / steps
        const zig = i === steps ? 0 : Math.sin(a.x0 * 0.7 + a.y1 * 1.3 + i * 2.9) * S * 0.3
        ctx.lineTo(x0 + dx * f + nx * zig, y0 + dy * f + ny * zig)
      }
      ctx.stroke()
    }
    ctx.restore()
  }
}

// The storm cloud a shocked enemy wears (systems/hammer.js applyShock): a
// puff of three lumps with a darker belly, bobbing gently, sitting where the
// shock's strokes come down from. Exported for the unit test's fake ctx.
export function drawShockCloud(ctx, cx, cy, S, t = 0) {
  const bob = Math.sin(t * 4) * S * 0.04
  const y = cy + bob
  const r = S * 0.16
  const lumps = [[-r * 1.1, 0, r * 0.85], [0, -r * 0.55, r], [r * 1.1, 0, r * 0.85]]
  ctx.save()
  ctx.globalAlpha = 0.95
  for (const [fill, dy] of [['#6b7280', r * 0.35], ['#e5e7eb', 0]]) {   // belly, then body
    ctx.fillStyle = fill
    ctx.beginPath()
    for (const [lx, ly, lr] of lumps) {
      ctx.moveTo(cx + lx + lr, y + ly + dy)
      ctx.arc(cx + lx, y + ly + dy, lr, 0, Math.PI * 2)
    }
    ctx.fill()
  }
  ctx.restore()
}

// The whiff's cloud over the hero (systems/hammer.js applyRain): the same
// puff, with rain streaks falling from its belly onto the player. Streaks
// scroll with time; `frac` (0→1 over the cloud's life) thins them at the end.
export function drawRainCloud(ctx, cx, cy, S, t = 0, frac = 0) {
  drawShockCloud(ctx, cx, cy, S, t)
  const fade = Math.min(1, (1 - frac) * 3)
  const r = S * 0.16
  ctx.save()
  ctx.strokeStyle = '#93c5fd'
  ctx.lineWidth = 1
  ctx.globalAlpha = 0.8 * fade
  ctx.beginPath()
  const drops = 5
  for (let i = 0; i < drops; i++) {
    const x = cx - r * 1.6 + (i / (drops - 1)) * r * 3.2
    const phase = (t * 3.2 + i * 0.37) % 1          // each streak on its own beat
    const top = cy + r * 0.5 + phase * S * 0.9
    ctx.moveTo(x, top)
    ctx.lineTo(x - S * 0.02, top + S * 0.14)
  }
  ctx.stroke()
  ctx.restore()
}

// The white-out a strike leaves behind. Drawn over the night wash on purpose —
// the whole point of Call Lightning at night is that it lights the map.
function drawFlash(ctx, flash, W, H) {
  if (!(flash > 0)) return
  const a = Math.min(1, flash / LIGHTNING.flash) * 0.85
  ctx.save()
  ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
}

// How long a blink trail lives; game.js decays state.blinkTrail.t on it.
export const BLINK_DUR = 0.2

// Blink: three silhouettes strung between where the wizard was and where he is,
// fading out over the trail's fifth of a second.
function drawBlinkTrail(ctx, trail, player, sprites, camX, camY, S) {
  if (!trail?.from || !trail?.to) return
  const s = heroPicture(player, player.attackMode ?? 'melee', sprites)
  if (!s) return
  const fade = Math.max(0, 1 - (trail.t ?? 0) / BLINK_DUR)
  if (fade <= 0) return
  ctx.save()
  for (let i = 1; i <= 3; i++) {
    const f = i / 4
    ctx.globalAlpha = fade * 0.4 * (1 - f * 0.5)
    const px = Math.round(trail.from.px + (trail.to.px - trail.from.px) * f - S / 2 - camX)
    const py = Math.round(trail.from.py + (trail.to.py - trail.from.py) * f - S / 2 - camY)
    ctx.drawImage(s, px, py, S, S)
  }
  ctx.restore()
}

// PvP: the heroes the local view should draw besides its own — living, and
// standing on a cell the local hero can see.
export function otherHeroes(state) {
  return (state.heroes ?? []).filter(h => h !== state.player && !h.dead && state.map?.[h.y]?.[h.x]?.visible)
}

// The power rune's gold halo, on the floating rune and on whoever holds it.
function drawRuneGlow(ctx, cx, cy, S) {
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.strokeStyle = '#facc15'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, S * 0.62, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

// Another hero's name and a thin hp bar above the sprite.
function drawHeroTag(ctx, hero, hx, hy, S) {
  const frac = Math.max(0, Math.min(1, hero.hp / (hero.maxHp || 1)))
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(hx, hy - 6, S, 4)
  ctx.fillStyle = '#ef4444'
  ctx.fillRect(hx, hy - 6, Math.round(S * frac), 4)
  ctx.font = '10px monospace'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#e5e7eb'
  ctx.fillText(hero.name ?? '', hx + S / 2, hy - 9)
  ctx.restore()
}

// One hero, drawn the way the player always was: blink ghosts, the sprite
// (flickering through i-frames), the grab and trance washes, the swing, the
// charge ring and the rain cloud. Returns the sprite's top-left on screen.
export function drawHero(ctx, hero, sprites, camX, camY, S, { lift = 0, trail = null, greenAlpha = 0 } = {}) {
  if (hero.dead) return null
  // Held in a grip (systems/player-bind.js), each struggle jolts the hero sideways.
  const jolt = hero.held ? Math.round(hero.held.jolt * 3) * hero.held.side : 0
  const hx = (hero.px !== undefined ? Math.round(hero.px - S / 2 - camX) : Math.round(hero.x * S - camX)) + jolt
  const hy = (hero.py !== undefined ? Math.round(hero.py - S / 2 - camY) : Math.round(hero.y * S - camY)) - lift
  drawBlinkTrail(ctx, trail, hero, sprites, camX, camY, S)
  if (hero.rune) drawRuneGlow(ctx, hx + S / 2, hy + S / 2, S)
  if (hero.buffs) drawBuffUnder(ctx, hero, hx + S / 2, hy + S / 2, S)
  // Frozen solid, the hero takes the same icy tint and sheen as a frozen enemy.
  const tint = hero.ice ? FROZEN_FILTER : isPoisoned(hero) ? POISON_FILTER : null
  const prevFilter = tint ? ctx.filter : null
  if (tint) ctx.filter = tint
  if (hero.fainted) {
    // A fainted party member lies where they fell: turned a quarter about the
    // feet, faded, holding nothing and not flickering (a placeholder look).
    ctx.save()
    ctx.globalAlpha *= 0.6
    ctx.translate(hx + S / 2, hy + S)
    ctx.rotate(Math.PI / 2)
    ctx.translate(-(hx + S / 2), -(hy + S))
    drawEntity(ctx, { ...hero, attackTimer: 1 }, hx, hy, S, sprites)   // a swing in progress is what hides the held weapon
    ctx.restore()
  } else if (isFlickerVisible(hero.invulnTimer)) drawEntity(ctx, hero, hx, hy, S, sprites)
  if (tint) ctx.filter = prevFilter
  drawBootPuff(ctx, hero, hx, hy, S)
  if (hero.ice) drawFrozenSheen(ctx, hx, hy, S)
  if (hero.buffs) drawBuffOver(ctx, hero, hx, hy, S)
  if (hero.grabbed) {
    ctx.save()
    ctx.globalAlpha = 0.45
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(hx, hy, S, S)
    ctx.restore()
  }
  if (greenAlpha > 0) {
    ctx.save()
    ctx.globalAlpha = Math.min(0.6, greenAlpha * 1.6)
    ctx.fillStyle = '#4ade80'
    ctx.fillRect(hx, hy, S, S)
    ctx.restore()
  }
  // (a frog swings and winds up nothing: systems/hex.js; nor does one who
  // has fainted, who wears no Ward either: systems/party-faint.js)
  if (!isFrog(hero) && !hero.fainted) {
    drawMeleeSwing(ctx, hero, sprites, camX, camY, S)
    drawChargeRing(ctx, hero, camX, camY)
  }
  if (!hero.fainted) drawShell(ctx, hero, camX, camY, S)
  drawComboFx(ctx, hero, camX, camY)
  if (hero.rain) drawRainCloud(ctx, hx + S / 2, hy - 14, S, hero.rain.t, hero.rain.t / hero.rain.dur)
  return { px: hx, py: hy }
}

// The coach (wilds/coach-ride.js), drawn as Kalevanlinna's carts are
// (city-fx.js drawCartAt): the cart on the hero's cell, the horse a cell
// ahead, bobbing while it rolls; on the bench the coachman who left his post
// for it (a villager's face where none did, from the city), and the hero
// sitting on top, standing still.
function drawCoach(ctx, ride, player, sprites, camX, camY, S) {
  const bob = ride.rolling && Math.floor(ride.t * 7) % 2 ? 1 : 0
  const x = Math.round(player.px - S / 2 - camX), y = Math.round(player.py - S / 2 - camY) - bob
  const driver = sprites[(ride.man && spriteKeyFor(ride.man)) || 'npc_villager'] ?? null
  drawCartAt(ctx, sprites, x, y, ride.dir, bob, driver, S, (rx, ry) => drawEntity(ctx, player, rx, ry, S, sprites))
}

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3) }
function easeInOutCubic(t) { return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2 }

// Per-style default trail tints — the player's original colors.
const SWING_TINTS = { snap: [255, 230, 80], arc: [180, 180, 255], slash: [150, 220, 255], spin: [255, 140, 50],
  thrust: [200, 220, 255], lunge: [255, 240, 160], smash: [214, 211, 209], lash: [190, 130, 80], reap: [190, 255, 200] }
// Styles that go straight out and come back, where the others sweep: the
// weapon keeps a hand's size and travels, in place of growing to its reach.
const STRAIGHT = { thrust: 1.35, lunge: 1.2, lash: 1 }   // the most the weapon tile is scaled

// The drawn swing is derived from the same wedge the hit test uses, as
// fractions of that wedge's reach: the trail's centreline, its stroke width and
// the blade tip all stay inside the reach, so nothing ever looks like it should
// have connected when it didn't.
const TRAIL_RADIUS = 0.80
const TRAIL_WIDTH  = 0.24
const BLADE_TIP    = 0.72
const SPRITE_LEN   = 0.9    // the weapon tile is drawn 0.9 tiles long, grip to tip

// Where the blade is at swing progress t ∈ [0,1]. Angles are offsets from the
// facing direction; radius/trailWidth are pixels at a 32px tile. `reachOverride`
// sizes the swing to a wielder that is not the player — enemy weapons carry
// their own reach.
export function swingPose(style, t, reachOverride = null) {
  const { halfAngle } = getSwingArc(style)
  const reach = reachOverride ?? getSwingArc(style).reach
  const pose = {
    radius: reach * TRAIL_RADIUS,
    trailWidth: reach * TRAIL_WIDTH,
    wscale: (reach * BLADE_TIP) / (TILE_SIZE * SPRITE_LEN),
    from: -halfAngle,
    angle: 0,
  }
  if (STRAIGHT[style]) {
    // Spear, rapier, whip: out fast along the facing, back slower. `push` is
    // how far the grip has travelled (px at a 32px tile); the tip stops just
    // short of the reach.
    const out = t < 0.4 ? easeOutCubic(t / 0.4) : 1 - easeInOutCubic((t - 0.4) / 0.6)
    pose.from = 0
    pose.angle = 0
    pose.wscale = Math.min(pose.wscale, STRAIGHT[style])
    pose.out = out
    pose.tip = reach * 0.95
    pose.push = Math.max(0, pose.tip - TILE_SIZE * SPRITE_LEN * pose.wscale) * out
  } else if (style === 'spin') {
    // Axe: a full whirl, so the sweep is the circle rather than the wedge.
    pose.from = 0
    pose.angle = easeInOutCubic(t) * Math.PI * 2
  } else if (style === 'snap') {
    // Dagger: flicks out fast, then recoils a touch — a poke, not a sweep.
    const raw = t < 0.65 ? easeOutCubic(t / 0.65) : 1 - Math.sin((t - 0.65) / 0.35 * Math.PI) * 0.12
    pose.angle = (raw * 2 - 1) * halfAngle
  } else {
    // Sword/longsword: sweep the whole wedge, fast out of the windup.
    pose.angle = (easeOutCubic(t) * 2 - 1) * halfAngle
  }
  return pose
}

// Shared swing core: rotates a weapon sprite (or draws natural-attack marks)
// around (cx, cy) with a colored arc trail. t ∈ [0,1] is swing progress.
// opts: { baseAngle, tint: [r,g,b], reach, marks: 'claw'|'pincer'|null }
function drawSwing(ctx, cx, cy, ws, style, t, S, opts = {}) {
  const alpha = t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2
  const base = opts.baseAngle ?? 0
  const [r, g, b] = opts.tint ?? SWING_TINTS[style] ?? [200, 200, 200]

  function trail(a0, a1, radius, width) {
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1)
    if (hi - lo < 0.01) return
    ctx.save()
    ctx.strokeStyle = `rgba(${r},${g},${b},${alpha * 0.4})`
    ctx.lineWidth = width; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.arc(cx, cy, radius, lo, hi); ctx.stroke()
    ctx.restore()
  }

  function weapon(angle, wscale = 1, push = 0) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    if (push) ctx.translate(push, 0)
    // Weapon tiles are drawn tip-up, so a +90° turn points the blade along the
    // swing angle — outward along the arm, not back over the shoulder.
    ctx.rotate(Math.PI / 2)
    ctx.scale(wscale, wscale)
    ctx.globalAlpha = alpha
    if (ws) {
      ctx.drawImage(ws, -S/2, -S * 0.9, S, S)
    } else if (opts.marks === 'claw') {
      // three claw lines raking outward
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`
      ctx.lineWidth = 2; ctx.lineCap = 'round'
      for (const off of [-5, 0, 5]) {
        ctx.beginPath(); ctx.moveTo(off, -S * 0.25); ctx.lineTo(off * 1.4, -S * 0.75); ctx.stroke()
      }
    } else if (opts.marks === 'pincer') {
      // two arcs closing like a pincer
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`
      ctx.lineWidth = 3; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(-4, -S * 0.5, S * 0.22, -Math.PI * 0.2, Math.PI * 0.8); ctx.stroke()
      ctx.beginPath(); ctx.arc( 4, -S * 0.5, S * 0.22, Math.PI * 0.2, -Math.PI * 0.8, true); ctx.stroke()
    } else {
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 4; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -S * 0.9); ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.restore()
  }

  const pose = swingPose(style, t, opts.reach)
  const R = pose.radius * S / TILE_SIZE
  const W = pose.trailWidth * S / TILE_SIZE

  if (pose.push !== undefined) {
    // A straight style: a thin streak along the line the point travels, and
    // the weapon pushed out along it. The whip's thong is drawn, not a tile:
    // a wavering line out to the full reach with a crack at its end.
    const k = S / TILE_SIZE
    const far = pose.tip * pose.out * k
    const ux = Math.cos(base), uy = Math.sin(base)
    ctx.save()
    ctx.lineCap = 'round'
    if (style === 'lash') {
      // drawn twice: the pack's dark outline under a tan thong, so it reads on any ground
      const steps = 10
      const thong = () => {
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        for (let i = 1; i <= steps; i++) {
          const d = (far * i) / steps
          const wave = Math.sin((i / steps) * Math.PI * 3 + t * 14) * 5 * k * (1 - pose.out * 0.7) * (1 - i / steps * 0.5)
          ctx.lineTo(cx + ux * d - uy * wave, cy + uy * d + ux * wave)
        }
        ctx.stroke()
      }
      ctx.strokeStyle = `rgba(63,38,49,${alpha})`; ctx.lineWidth = 4.5 * k; thong()
      ctx.strokeStyle = `rgba(214,150,96,${alpha})`; ctx.lineWidth = 2 * k; thong()
      if (pose.out > 0.85) {
        ctx.strokeStyle = `rgba(255,255,255,${alpha})`
        ctx.lineWidth = 1.5
        const tx = cx + ux * far, ty = cy + uy * far
        for (const a of [0.6, -0.6, 2.2, -2.2]) {
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + Math.cos(base + a) * 5 * k, ty + Math.sin(base + a) * 5 * k); ctx.stroke()
        }
      }
    } else {
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha * 0.45})`
      ctx.lineWidth = Math.max(2, W * 0.35)
      ctx.beginPath(); ctx.moveTo(cx + ux * S * 0.3, cy + uy * S * 0.3); ctx.lineTo(cx + ux * far, cy + uy * far); ctx.stroke()
    }
    ctx.restore()
    weapon(base, pose.wscale, style === 'lash' ? 0 : pose.push * k)
    return
  }
  if (style === 'spin') {
    // Axe: full 360° whirl with a fading trail smeared inside the reach
    for (let i = 2; i >= 0; i--) {
      const ta = Math.max(0, t - i * 0.07)
      trail(base, base + swingPose(style, ta, opts.reach).angle, R - i * 4, W - i * 3)
    }
  } else {
    trail(base + pose.from, base + pose.angle, R, W)
  }
  weapon(base + pose.angle, pose.wscale)
}

export function drawMeleeSwing(ctx, player, sprites, camX, camY, S) {
  if (!(player.attackTimer > 0) || !(player.attackDuration > 0)) return
  const t = 1 - player.attackTimer / player.attackDuration
  const base = FACING_ANGLE[player.attackFacing] ?? 0
  const off = player.gear?.[player.attackMode ?? 'melee']?.off
  const swung = player.swingHand === 'off' && off?.kind === 'weapon' ? off : player.weapon
  const ws = sprites[`weapon_${swung?.weaponType}`]
  const reach = getSwingArc(player.attackStyle).reach * (player.attackReachMul ?? 1)
  drawSwing(ctx, player.px - camX, player.py - camY, ws, player.attackStyle, t, S, { baseAngle: base, reach })
}

// Dizzy orbit over a stunned enemy: three pale dots circling, phase driven
// by the stun timer so no wall clock is needed.
function drawStunStars(ctx, cx, cy, t) {
  ctx.save()
  ctx.fillStyle = '#fde68a'
  for (let i = 0; i < 3; i++) {
    const a = t * 6 + i * (Math.PI * 2 / 3)
    ctx.beginPath()
    ctx.arc(cx + Math.cos(a) * 8, cy + Math.sin(a) * 3, 2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

// What gear left on an enemy (systems/afflict.js): venom drips green from
// it, fire licks orange over it, and a sleeper breathes out a rising z. All
// plain rects and one glyph, phased off the affliction's own clock: no
// filter, no wall clock.
function drawAfflictions(ctx, e, cx, top, S) {
  const k = S / 32
  ctx.save()
  const venom = e.dots?.venom, burn = e.dots?.burn
  if (venom) {
    const ph = (venom.t * 1.4) % 1
    ctx.fillStyle = '#84cc16'
    for (const [dx, off] of [[-7, 0], [1, 0.4], [8, 0.75]]) {
      const f = (ph + off) % 1
      ctx.globalAlpha = 1 - f
      ctx.fillRect(Math.round(cx + dx * k), Math.round(top + (10 + f * 14) * k), Math.ceil(2 * k), Math.ceil(3 * k))
    }
  }
  if (burn) {
    const ph = (burn.t * 3) % 1
    for (const [dx, off] of [[-8, 0], [-1, 0.33], [6, 0.66]]) {
      const f = (ph + off) % 1
      ctx.globalAlpha = 1 - f * 0.8
      ctx.fillStyle = f < 0.5 ? '#f97316' : '#fde047'
      const h = (4 + (1 - f) * 5) * k
      ctx.fillRect(Math.round(cx + dx * k), Math.round(top + (6 - f * 8) * k - h), Math.ceil(3 * k), Math.ceil(h))
    }
  }
  if (e.asleep && e.stunTimer > 0) {
    const f = (e.stunTimer * 0.7) % 1
    ctx.globalAlpha = f
    ctx.fillStyle = '#c7d2fe'
    ctx.font = `bold ${Math.round(9 * k)}px monospace`
    ctx.textAlign = 'center'
    ctx.fillText('z', cx + (6 + (1 - f) * 6) * k, top - (2 + (1 - f) * 10) * k)
  }
  ctx.restore()
}

// The Ward Wand's shell on the hero (systems/shell.js): a pale ring, one
// band a blow it will still take, thinning out over its last two seconds.
export function drawShell(ctx, player, camX, camY, S) {
  const s = player.shell
  if (!s || !(s.hits > 0)) return
  const cx = player.px - camX, cy = player.py - camY
  ctx.save()
  ctx.globalAlpha = Math.min(1, s.t / 2) * 0.8
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 2
  for (let i = 0; i < s.hits; i++) {
    ctx.beginPath()
    ctx.ellipse(cx, cy - S * 0.12, S * (0.62 + i * 0.12), S * (0.7 + i * 0.12), 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

// Wind-up ring: fills while a charge weapon is held, stepping colour at each
// release tier — white (tap), gold (full swing), red (overcharged).
export function drawChargeRing(ctx, player, camX, camY) {
  if (!player.charging) return
  // A spell wind-up and a bow draw use their own thresholds regardless of the
  // equipped weapon — a melee charge weapon may still be holstered in the
  // magic or ranged stance.
  const c = player.charging.kind === 'spell' ? GUST_CHARGE
    : player.charging.kind === 'draw' ? DRAW_CHARGE
    : CHARGE[player.weapon?.weaponType]
  if (!c) return
  const t = player.charging.t
  const frac = Math.min(1, t / c.over)
  const color = t >= c.over ? '#e5484d' : t >= c.full ? '#f5a524' : '#e6e8e3'
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.globalAlpha = 0.9
  ctx.beginPath()
  ctx.arc(player.px - camX, player.py - camY, 14, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2)
  ctx.stroke()
  if (frac >= 1) {   // fully wound: a faint pulse so "ready" reads at a glance
    ctx.globalAlpha = 0.35
    ctx.beginPath()
    ctx.arc(player.px - camX, player.py - camY, 17, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

// Per-weapon enemy swing presentation: which art to use, in what colour. How
// big it is drawn is not a choice here — that comes from the weapon's reach.
const ENEMY_SWING = {
  sword:       { spriteKey: 'weapon_sword', tint: [180, 180, 255] },
  club:        { spriteKey: 'weapon_club',  tint: [255, 170, 60] },
  claw:        { marks: 'claw',   tint: [220, 220, 200] },
  dragon_claw: { marks: 'claw',   tint: [255, 150, 60] },
  pincer:      { marks: 'pincer', tint: [255, 90, 90] },
}

function drawWindupPose(ctx, cx, cy, ws, baseAngle, style, k, S, cfg, reach) {
  const quiver = Math.sin(Date.now() * 0.04) * 0.08 * k
  // Hold the weapon where the swing will start, so the telegraph shows the
  // side the blow is coming from — at the size it will strike at.
  const pose = swingPose(style, 0, reach)
  const angle = baseAngle + pose.from + quiver
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(angle)
  ctx.rotate(Math.PI / 2)
  ctx.scale(pose.wscale, pose.wscale)
  ctx.globalAlpha = 0.55 + 0.45 * k
  if (ws) {
    ctx.drawImage(ws, -S/2, -S * 0.9, S, S)
  } else {
    // natural-attack tell: a faint ring that tightens as the strike nears
    const [r, g, b] = cfg.tint ?? [220, 220, 220]
    ctx.strokeStyle = `rgba(${r},${g},${b},${0.3 + 0.5 * k})`
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0, -S * 0.5, S * 0.2 + k * 4, 0, Math.PI * 2); ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.restore()
}

export function drawEnemySwing(ctx, e, sprites, camX, camY, S) {
  const a = e.attack
  if (!a) return
  const cfg = ENEMY_SWING[a.weaponId] ?? {}
  // The wielder's own weapon, so per-entity weaponOverrides show up on screen.
  const w = getEnemyWeapon(e) ?? WEAPONS[a.weaponId] ?? {}
  const style = w.style ?? 'arc'
  const cx = e.px - camX, cy = e.py - camY
  const ws = cfg.spriteKey ? sprites[cfg.spriteKey] : null
  const k = a.duration > 0 ? 1 - a.timer / a.duration : 1
  if (a.phase === 'windup') {
    drawWindupPose(ctx, cx, cy, ws, a.angle, style, k, S, cfg, w.reach)
    return
  }
  drawSwing(ctx, cx, cy, ws, style, k, S,
    { baseAngle: a.angle, tint: cfg.tint, marks: cfg.marks, reach: w.reach })
}

const FIRE_PAL = [
  null, '#3d0000', '#7a0800', '#c22000', '#e85000',
  '#f97316', '#fbbf24', '#fde68a', '#ffffff',
]
const BREATH_CELL = 4
const BREATH_CONE_MAX = 200
const BREATH_CONE_HALF = Math.PI * 0.21

// ── Fountain animation ─────────────────────────────────────────────────────
// Pixels that differ between empty/full basin sprite (16×16 sprite space)
const BASIN_WATER_PX = [
  [7,0],[8,0],[7,1],[8,1],
  [4,2],[5,2],[6,2],[7,2],[8,2],[9,2],[10,2],[11,2],
  [4,3],[5,3],[6,3],[7,3],[8,3],[9,3],[10,3],[11,3],
  [4,4],[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],[11,4],
  [4,5],[5,5],[6,5],[7,5],[8,5],[9,5],[10,5],[11,5],
  [4,6],[5,6],[6,6],[7,6],[8,6],[9,6],[10,6],[11,6],
]
// Pixels that differ between dry/flow gargoyle sprite (16×16 sprite space)
const GARG_STREAM_PX = [
  [7,10],[8,10],[7,11],[8,11],[7,12],[8,12],
  [7,13],[8,13],[7,14],[8,14],[7,15],[8,15],
]
// Water palette extracted from basin sprites
const W_DARK  = [37, 149, 106]
const W_MID   = [67, 225, 179]
const W_LIGHT = [105, 255, 212]

function waterLerp(a, b, t) {
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]
}
function waterColor(s) {
  if (s < 0.33) return waterLerp(W_DARK,  W_MID,   s / 0.33)
  if (s < 0.66) return waterLerp(W_MID,   W_LIGHT, (s - 0.33) / 0.33)
  return               waterLerp(W_LIGHT, W_DARK,  (s - 0.66) / 0.34)
}

// Ripple expanding from top-center of basin (where stream enters water)
function drawBasinRipple(ctx, px, py, S, t) {
  const SC = S / 16
  for (const [spx, spy] of BASIN_WATER_PX) {
    const dx = spx + 0.5 - 7.5, dy = spy + 0.5 - 0.0
    const dist = Math.sqrt(dx * dx + dy * dy)
    const phase = t * 2.5 - dist * 1.8
    const s = (Math.sin(phase) + 1) / 2
    const amp = Math.max(0, 1 - dist / 9)
    const blend = s * amp + 0.5 * (1 - amp)
    const [r, g, b] = waterColor(blend)
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(Math.round(px + spx * SC), Math.round(py + spy * SC), Math.ceil(SC), Math.ceil(SC))
  }
}

// Stream cycling downward from gargoyle mouth
function drawGargoyleStream(ctx, px, py, S, t) {
  const SC = S / 16
  for (const [spx, spy] of GARG_STREAM_PX) {
    const phase = t * 4 - spy * 0.7
    const s = (Math.sin(phase) + 1) / 2
    const [r, g, b] = waterColor(s)
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(Math.round(px + spx * SC), Math.round(py + spy * SC), Math.ceil(SC), Math.ceil(SC))
  }
}

function drawDragonBreath(ctx, dragon, camX, camY) {
  if (!dragon || dragon.breathState === 'idle') return
  const cx = dragon.px - camX
  const cy = dragon.py - camY

  if (dragon.breathState === 'charge') {
    const t = dragon.breathProgress ?? 0
    const flicker = Math.sin(Date.now() * 0.012) * 0.5 + 0.5
    const rings = Math.round(t * 5) + 1
    ctx.save()
    ctx.lineWidth = BREATH_CELL
    for (let r = 1; r <= rings; r++) {
      const heat = Math.min(8, Math.max(1, Math.round((7 - r) * flicker + 1)))
      ctx.globalAlpha = flicker * (1 - r * 0.16)
      ctx.strokeStyle = FIRE_PAL[heat]
      const hw = r * BREATH_CELL * 2
      ctx.strokeRect(cx - hw, cy - hw, hw * 2, hw * 2)
    }
    ctx.globalAlpha = 1
    ctx.restore()
  }

  if (dragon.breathState === 'exhale') {
    const t = dragon.breathProgress ?? 0
    const coneLen = BREATH_CONE_MAX * Math.min(1, t * 2.5)
    const gridCols = Math.ceil(coneLen / BREATH_CELL)

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(dragon.breathAngle)

    for (let gx = 0; gx < gridCols; gx++) {
      const worldX = gx * BREATH_CELL
      const halfW = Math.tan(BREATH_CONE_HALF) * worldX
      const halfCells = Math.ceil(halfW / BREATH_CELL) + 1
      const progress = gx / Math.max(1, gridCols)

      for (let gy = -halfCells; gy <= halfCells; gy++) {
        const worldY = gy * BREATH_CELL
        const edgeDist = halfW > 0 ? Math.abs(worldY) / halfW : 0
        if (edgeDist > 1) continue
        if (progress > 0.3 && Math.random() < 0.15) continue

        const edgeFall = 1 - edgeDist * edgeDist
        const tipFall  = 1 - progress * 0.4
        const flicker  = 0.85 + Math.sin(gx * 0.8 + gy * 1.2) * 0.15
        const heat = Math.min(8, Math.max(1, Math.round(edgeFall * tipFall * flicker * 7 + 1)))

        ctx.globalAlpha = Math.min(1, edgeFall * 1.4)
        ctx.fillStyle = FIRE_PAL[heat]
        ctx.fillRect(gx * BREATH_CELL, gy * BREATH_CELL, BREATH_CELL, BREATH_CELL)
      }
    }
    ctx.globalAlpha = 1
    ctx.restore()

    // Particles
    if (dragon.breathParticles) {
      for (const p of dragon.breathParticles) {
        if (p.life <= 0) continue
        const px = Math.round((p.x - camX) / BREATH_CELL) * BREATH_CELL
        const py = Math.round((p.y - camY) / BREATH_CELL) * BREATH_CELL
        const heat = Math.min(8, Math.max(1, Math.round(p.heat)))
        ctx.globalAlpha = p.life * 0.9
        ctx.fillStyle = FIRE_PAL[heat]
        ctx.fillRect(px, py, BREATH_CELL, BREATH_CELL)
      }
      ctx.globalAlpha = 1
    }
  }
}

// A champion's glow: one radial-gradient ellipse on the ground under its feet
// (no blur and no filter: the canvas is software-drawn). (fx, fy) is where
// its feet are on the screen.
function drawChampionGlow(ctx, fx, fy, S, k) {
  const rx = S * 0.6 * k, ry = S * 0.28 * k
  ctx.save()
  ctx.translate(fx, fy - S * 0.1)
  ctx.scale(1, ry / rx)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
  g.addColorStop(0, CHAMPION.glow + 'cc')
  g.addColorStop(1, CHAMPION.glow + '00')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, rx, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

// The dragon boss's bar: four tiles wide over its body, notched where its
// second and third phases begin (data/dragon-boss.js), so the fight's length
// can be read. It rides up with a dragon in the air.
function drawDragonBar(ctx, e, camX, camY, S) {
  const w = S * 4, h = 6
  const x = Math.round(e.px - camX - w / 2)
  const y = Math.round(e.py - camY - S * 2.4 - (e.lift ?? 0) * LIFT_TILES * S)
  const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp))
  ctx.fillStyle = '#111'
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2)
  ctx.fillStyle = ratio > DRAGON.phaseAt[0] ? '#c0392b' : ratio > DRAGON.phaseAt[1] ? '#e67e22' : '#f1c40f'
  ctx.fillRect(x, y, Math.round(ratio * w), h)
  ctx.fillStyle = '#111'
  for (const at of DRAGON.phaseAt) ctx.fillRect(x + Math.round(at * w) - 1, y, 2, h)
}

// The bar sits just above the entity's tile — or, for a tall rig that names
// where its drawing tops out, just above that head.
export function drawHealthBars(ctx, entities, map, camX, camY, S, state) {
  for (const e of entities) {
    if ((!e.inCombat && !e.champion) || e.hp === undefined || e.maxHp === undefined) continue
    if (e.dying > 0 || e.peaceful) continue   // (one of a tribe at peace is in no fight: systems/tribes.js)
    if (isStoryCreature(e) && creatureAlpha(e, state) === 0) continue
    if (!(e.type === 'dragon_boss' ? dragonSeen(map, e) : map[e.y]?.[e.x]?.visible)) continue
    if (e.type === 'dragon_boss') { drawDragonBar(ctx, e, camX, camY, S); continue }
    const px = e.px !== undefined ? Math.round(e.px - S/2 - camX) : Math.round(e.x * S - camX)
    const top = e.py !== undefined ? drawnTop(e, S) : null
    let py = top !== null ? Math.round(e.py + top - camY)
      : e.py !== undefined ? Math.round(e.py - S/2 - camY) : Math.round(e.y * S - camY)
    let bx = px, bw = S
    if (e.champion && e.py !== undefined) {
      // A champion is drawn bigger about its feet, so its head is higher by
      // the same factor; its bar is wider, centred, and has a rim.
      const k = scaleOf(e), feet = e.py + feetBelow(S) - camY
      py = Math.round(feet + ((top ?? -S / 2) - S / 2) * k)
      bw = Math.round(CHAMPION.bar.tiles * S)
      bx = Math.round(e.px - camX - bw / 2)
      ctx.fillStyle = CHAMPION.bar.rim
      ctx.fillRect(bx - 1, py - 8, bw + 2, 6)
    }
    const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp))
    const color = ratio > 0.6 ? '#22c55e' : ratio > 0.3 ? '#facc15' : '#ef4444'
    ctx.fillStyle = '#111'
    ctx.fillRect(bx, py - 7, bw, 4)
    ctx.fillStyle = color
    ctx.fillRect(bx, py - 7, Math.round(ratio * bw), 4)
  }
}

// A ware's price (systems/trade.js): over every priced thing in view, a small
// dark tag with the icon of what it is paid in (the atlas sprite the sack
// panel shows for it, render/icons.js) and how many. The count is pale when
// the hero carries the price and red when he is short; the whole tag is faint
// while the ware's tribe holds a grudge and sells nothing.
const TAG = { icon: 14, h: 16, pad: 2, plate: 'rgba(24, 18, 14, 0.82)', rim: '#6b5a3a', has: '#fff3c4', short: '#f87171' }
export function drawPriceTags(ctx, entities, map, camX, camY, S, sprites, state) {
  for (const e of entities) {
    if (e.type !== 'floating_item' || !e.price) continue
    if (!map[e.y]?.[e.x]?.visible) continue
    const icon = sprites[iconSpriteFor({ kind: e.price.item })]
    const text = `×${e.price.count}`
    const w = TAG.pad * 3 + TAG.icon + text.length * 6
    const x = Math.round(e.px - camX - w / 2), y = Math.round(e.py - S / 2 - camY) - TAG.h - 1
    ctx.save()
    if (wrathOf(state, e.tribe) > 0) ctx.globalAlpha *= 0.35
    ctx.fillStyle = TAG.rim
    ctx.fillRect(x - 1, y - 1, w + 2, TAG.h + 2)
    ctx.fillStyle = TAG.plate
    ctx.fillRect(x, y, w, TAG.h)
    if (icon) ctx.drawImage(icon, x + TAG.pad, y + 1, TAG.icon, TAG.icon)
    ctx.font = 'bold 10px monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = state?.player && !canPay(state.player, e.price) ? TAG.short : TAG.has
    ctx.fillText(text, x + TAG.pad * 2 + TAG.icon, y + TAG.h / 2 + 1)
    ctx.restore()
  }
}

// Someone who trades for coin (systems/coin.js vendorOf) wears a small coin
// over their head, bobbing: it is how a stranger tells the smith from his
// neighbours, and a stallholder at her stall from one on her way to church.
const VENDOR_MARK = 14
export function drawVendorMarks(ctx, entities, map, camX, camY, S, sprites, t = 0) {
  const coin = sprites.item_coin
  if (!coin) return
  for (const e of entities) {
    if (e.type !== 'npc' || !vendorOf(e) || !map[e.y]?.[e.x]?.visible) continue
    const bob = Math.round(2 * Math.sin(t * 3 + e.px * 0.05))
    ctx.drawImage(coin, Math.round(e.px - camX - VENDOR_MARK / 2), Math.round(e.py - camY - S / 2 - VENDOR_MARK - 3 + bob), VENDOR_MARK, VENDOR_MARK)
  }
}

// Maahinen eruption telegraph: a brown dust ring expanding from 8 to 40 px
// over ERUPT_TIME, reusing the cyclops slam-ring drawing style. The
// entity's own countdown timer (running ERUPT_TIME -> 0) drives progress.
const ERUPT_RING_MIN = 8
const ERUPT_RING_MAX = 40

function drawEruptRing(ctx, e, camX, camY) {
  const cx = Math.round(e.px - camX)
  const cy = Math.round(e.py - camY)
  const progress = 1 - Math.max(0, Math.min(1, (e.timer ?? 0) / ERUPT_TIME))
  const radius = ERUPT_RING_MIN + (ERUPT_RING_MAX - ERUPT_RING_MIN) * progress
  ctx.save()
  ctx.strokeStyle = `rgba(120,80,45,${Math.max(0, 1 - progress)})`
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function drawCyclopsEffects(ctx, cyclops, camX, camY) {
  if (!cyclops) return
  const cx = Math.round(cyclops.px - camX)
  const cy = Math.round(cyclops.py - camY)

  if (cyclops.state === 'slam_windup') {
    ctx.save()
    ctx.strokeStyle = '#f97316'
    ctx.lineWidth = 3
    ctx.globalAlpha = 0.7
    ctx.beginPath()
    ctx.arc(cx, cy, 20, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  if (cyclops.slamRing) {
    const { radius, maxRadius } = cyclops.slamRing
    const alpha = maxRadius > 0 ? 1 - radius / maxRadius : 0
    ctx.save()
    ctx.strokeStyle = '#f97316'
    ctx.lineWidth = 4
    ctx.globalAlpha = Math.max(0, alpha)
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

// The seven-wizard rite: white-robed figures on a ring, chant glyphs, and
// beams converging on the (possibly levitating) player. All positions and
// alphas come pre-computed in fx (systems/rites.js riteVisuals); target is
// the player's ground-anchored center in world px.
export function drawRiteCeremony(ctx, fx, camX, camY, S, wizardSprite, target) {
  const wizards = fx?.wizards ?? []
  if (!wizards.length) return
  const lift = fx.lift ?? 0
  const tx = target.px - camX
  const ty = target.py - lift - camY

  // Ground shadow stays behind while the player rises
  if (lift > 0) {
    ctx.save()
    ctx.globalAlpha = 0.3 * (1 - lift / 60)
    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.ellipse(target.px - camX, target.py - camY + S * 0.4, S * 0.35, S * 0.12, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  ctx.save()
  for (const w of wizards) {
    if (w.beam > 0) {
      const wx = w.px - camX, wy = w.py - camY
      ctx.lineCap = 'round'
      ctx.globalAlpha = 0.25 * w.beam
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 6
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(tx, ty); ctx.stroke()
      ctx.globalAlpha = 0.9 * w.beam
      ctx.strokeStyle = '#fef3c7'
      ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(tx, ty); ctx.stroke()
    }
  }
  for (const w of wizards) {
    ctx.globalAlpha = w.alpha
    ctx.drawImage(wizardSprite, Math.round(w.px - S / 2 - camX), Math.round(w.py - S / 2 - camY), S, S)
  }
  ctx.font = 'bold 15px serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f8fafc'
  for (const g of fx.glyphs ?? []) {
    ctx.globalAlpha = g.alpha
    ctx.fillText(g.char, Math.round(g.px - camX), Math.round(g.py - camY))
  }
  ctx.restore()
}

export function shakeOffset(shake) {
  if (!shake || shake <= 0) return { x: 0, y: 0 }
  return { x: (Math.random() * 2 - 1) * shake, y: (Math.random() * 2 - 1) * shake }
}

// Boss skins pick a renderer, nothing else: type, AI, hitboxes and damage are
// shared, so an unknown skin must still draw the real boss rather than nothing.
export function drawBossBySkin(ctx, e, camX, camY, S, sprites,
                               impl = { vector: drawDragonBoss, pixel: drawDragonBossPixel }) {
  if (e.skin === PIXEL_SKIN) impl.pixel(ctx, e, camX, camY, S, sprites)
  else impl.vector(ctx, e, camX, camY, S)
}

// What the dressing hung and laid that gives light, those the light pass lit
// this frame (state.light.fixtures, systems/light.js), drawn again after the
// pass: the tile layer drew them under the dark, and this is the same
// picture on the same cell (as tiles.js drawTile lays it), so they glow. A
// torch's flame (its art's top rows) flickers in two frames, drawn fainter
// while the flicker dips (systems/torches.js torchFlicker): over the same
// pixels as the flame the dark took, so none of that shows beside it, as it
// would beside a mirrored flame. One whose cell somebody's picture reaches
// into is not drawn again: he is in front of it (on it, south of it, under
// it at the wall), and it would come out over his feet or his head.
const TORCH_ART = 16, TORCH_FLAME = 6, FLAME_DIP = 0.6
function drawFixtures(ctx, fixtures, sprites, t, camX, camY, S, W, H, state) {
  let covered = null
  for (const f of fixtures) {
    const img = sprites[f.name]
    if (!img) continue
    const x = Math.round(f.x * S - camX), y = Math.round(f.y * S - camY)
    if (x + S <= 0 || x >= W || y + S <= 0 || y >= H) continue
    covered ??= coveredCells(state, S)
    if (covered.has(`${f.x},${f.y}`)) continue
    if (f.name !== 'in_torch') { ctx.drawImage(img, x, y, S, S); continue }
    const aw = img.width || TORCH_ART, ah = img.height || TORCH_ART
    const sy = Math.round(ah * TORCH_FLAME / TORCH_ART), dy = Math.round(S * TORCH_FLAME / TORCH_ART)
    ctx.drawImage(img, 0, sy, aw, ah - sy, x, y + dy, S, S - dy)
    const dip = torchFlicker(t, f.ph) < 0
    if (dip) ctx.globalAlpha = FLAME_DIP
    ctx.drawImage(img, 0, 0, aw, sy, x, y, S, dy)
    if (dip) ctx.globalAlpha = 1
  }
}

// The cells somebody's picture reaches into: the hero, the party, every
// creature (a picture is a cell wide and tall round the body's middle, and
// its outer eighth is mostly air, so a body in the middle of its cell covers
// that cell alone), and a tomb, whose head is on the wall's face north of it.
function coveredCells(state, S) {
  const out = new Set(), air = S / 8
  const add = b => {
    const cx = b.px ?? b.x * S + S / 2, cy = b.py ?? b.y * S + S / 2
    const x0 = Math.floor((cx - S / 2 + air) / S), x1 = Math.floor((cx + S / 2 - air - 1) / S)
    const y0 = Math.floor((cy - S / 2 + air) / S), y1 = Math.floor((cy + S / 2 - air - 1) / S)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.add(`${x},${y}`)
  }
  for (const b of [state.player, ...visibleFollowers(state)]) if (b) add(b)
  for (const e of state.entities ?? []) {
    if (e.maxHp !== undefined) add(e)
    else if (e.type === 'tomb') { out.add(`${e.x},${e.y}`); out.add(`${e.x},${e.y - 1}`) }
  }
  return out
}

// A depth's tint on the cells that are walked under (their tops are drawn
// after the people, so the frame's own tint fill missed them): one fill for
// each run of such cells along a row.
export function tintOver(ctx, map, tint, S, camX, camY, W, H, see = null) {
  const c0 = Math.max(0, Math.floor(camX / S)), c1 = Math.min(map[0].length - 1, Math.floor((camX + W) / S))
  const r0 = Math.max(0, Math.floor(camY / S)), r1 = Math.min(map.length - 1, Math.floor((camY + H) / S))
  ctx.fillStyle = tint
  // (on the ground's whole device pixels, as the tops are: frame-budget.js groundCam)
  const gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
  for (let y = r0; y <= r1; y++) {
    const row = map[y]
    for (let x = c0; x <= c1; x++) {
      if (!row[x].over || !row[x].explored) continue
      // (a top that is seen through takes as much of the tint as there is of it)
      const a = see?.get(seeKey(x, y)) ?? 1
      let end = x
      while (end < c1 && row[end + 1].over && row[end + 1].explored && (see?.get(seeKey(end + 1, y)) ?? 1) === a) end++
      if (a < 1) ctx.globalAlpha = a
      ctx.fillRect(x * S - gx, y * S - gy, (end - x + 1) * S, S)
      if (a < 1) ctx.globalAlpha = 1
      x = end
    }
  }
}

export class Renderer {
  // `weatherLayer` is injectable for tests; in the app it is the pair of
  // quarter-resolution offscreen canvases the weather passes paint through.
  // `tileLayer` likewise: the chunk cache in the app, the direct per-cell
  // path where there is no document to make offscreen canvases from.
  constructor(canvas, { weatherLayer, tileLayer, tranceLayer, hueWheel, lightLayer } = {}) {
    this.canvas = canvas
    // (opaque, as every frame is: the browser need not blend it with the page behind)
    this.ctx = canvas.getContext('2d', { alpha: false })
    this.ctx.imageSmoothingEnabled = false
    // the most device pixels a CSS px the canvas is drawn at (frame-budget.js; game.js sets a phone's, and ?dpr=)
    this.ratioCap = MAX_BACKING_RATIO
    this.S = TILE_SIZE
    this.viewW = canvas.width
    this.viewH = canvas.height
    this.camX = 0
    this.camY = 0
    this.debug = false
    // The light pass's cost in the corner (_drawLightCost), on its own switch
    // so the tools' --dcdebug pictures stay as they were; and its time each
    // frame of the last second ({ t, ms }; t by `now`, in ms).
    this.lightCostOn = false
    this.lightCost = []
    this.now = () => performance.now()
    // Under a full sandstorm the world is drawn only where the haze lets it
    // show (render()); false draws it all, for a side-by-side check.
    this.clipToHaze = true
    this.sprites = {}
    // The light of the lock in the Kalevanlinna map's bowl, three pictures
    // (render/lock.js; game.js sets it with that map's others).
    this.lockArt = null
    // The ground its map has painted (tile-layer.js setBeds): game.js sets it on the
    // Kalevanlinna map, null on every other.
    this.beds = null
    this._given = { weatherLayer, tileLayer, tranceLayer, hueWheel, lightLayer }
    this.makeLayers()
    // A browser that loses its graphics process (a phone short of memory, a
    // tab come back to) gives the canvas back blank, and every image kept
    // with it: they are all made again.
    canvas.addEventListener?.('contextrestored', () => this.madeAnew())
  }

  // The offscreen canvases a frame is painted through and from.
  makeLayers() {
    const { weatherLayer, tileLayer, tranceLayer, hueWheel, lightLayer } = this._given
    const dom = typeof document !== 'undefined', createCanvas = () => document.createElement('canvas')
    this.weatherLayer = weatherLayer ?? (dom ? makeWeatherLayer(createCanvas) : null)
    // The light pass (render/light.js), injectable likewise. It sizes its own
    // buffers from the view it is handed each frame, so resize() leaves it be.
    this.lightLayer = lightLayer ?? (dom ? makeLightLayer(createCanvas) : null)
    this.tileLayer = tileLayer ?? (dom ? makeTileLayer(createCanvas) : makeDirectTileLayer())
    this.trackLayer = dom ? makeTrackLayer(createCanvas) : null
    // The strand's ebb (render/ebb.js). Its pictures lie in the page's own memory: a lost graphics process takes none of them.
    this.ebbView ??= dom ? makeEbbView(() => cpuCanvas(1, 1)) : null
    // The mushroom trip's two pieces, injectable like the layers above.
    this.tranceLayer = tranceLayer ?? (dom ? makeTranceLayer(createCanvas) : null)
    this.hueWheel = hueWheel ?? (dom ? makeHueWheel(createCanvas) : null)
  }

  // Everything drawn once and kept, thrown away: the next frame draws it anew.
  madeAnew() {
    this.makeLayers()
    this._whiteWizard = undefined
    this.coverScratch = null
    this.resize()
  }

  async loadSprites(extraNames = []) {
    this.sprites = await loadSprites(extraNames)
  }
  // More tiles by file name, into the loaded set; ones already there are not fetched again.
  async addSprites(names) {
    await loadMoreSprites(this.sprites, names)
  }

  // Rite wizards wear white: the enemy wizard sprite desaturated and
  // brightened once into an offscreen canvas. Falls back to the plain
  // sprite where offscreen canvases or filters are unavailable.
  whiteWizardSprite() {
    if (this._whiteWizard === undefined) {
      this._whiteWizard = null
      const src = this.sprites.wizard
      try {
        const c = document.createElement('canvas')
        c.width = src.width
        c.height = src.height
        const cx = c.getContext('2d')
        cx.imageSmoothingEnabled = false
        cx.filter = 'saturate(0) brightness(1.7)'
        cx.drawImage(src, 0, 0)
        this._whiteWizard = c
      } catch { /* keep the fallback */ }
    }
    return this._whiteWizard ?? this.sprites.wizard
  }

  resize() {
    // Backing store at devicePixelRatio, up to ratioCap (a phone's 2.6 to 3.5
    // cost a frame its pixels: render/frame-budget.js), the page scaling it to
    // the screen pixelated; all camera/view math stays in logical CSS pixels
    // via viewW/viewH.
    const dpr = backingRatio(globalThis.devicePixelRatio, this.ratioCap)
    this.viewDpr = dpr
    this.viewW = this.canvas.offsetWidth
    this.viewH = this.canvas.offsetHeight
    this.canvas.width = Math.round(this.viewW * dpr)
    this.canvas.height = Math.round(this.viewH * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.ctx.imageSmoothingEnabled = false
    this.weatherLayer?.resize(this.viewW, this.viewH)
    this.tranceLayer?.resize(this.viewW, this.viewH)
  }

  // resize(), but only when the canvas's box on the page or the device pixel
  // ratio is no longer what the buffer was sized for; true when it resized.
  // A buffer left at an old size is drawn stretched over the new box (a phone
  // turned on its side: 2.2 times too wide), and resizing one that still fits
  // would blank the frame for nothing.
  fit() {
    const dpr = backingRatio(globalThis.devicePixelRatio, this.ratioCap)
    if (this.viewDpr === dpr && this.viewW === this.canvas.offsetWidth && this.viewH === this.canvas.offsetHeight) return false
    this.resize()
    return true
  }

  // The scenery the tile layer bakes this frame (scenery/): the active look,
  // its pictures built from the loaded tiles, and where the map lies in the
  // world (game.js sets `sceneryWorld` out of doors in the Wilds; any other
  // map counts its own cells). The pictures are built again while the look
  // lacks one (the Wilds' tiles arrive after the title's), about once a
  // second; until then the tile layer draws as it did without scenery.
  // A map with scenery of its own (data/scenery-kaleva.js) sets `mapScenery`,
  // { look: a look -> that look with the map's own, pictures: their defs };
  // it is set once their tiles are loaded, so they are built the once.
  sceneryNow() {
    const look = LOOKS[activeLook()]
    if (!look || typeof document === 'undefined') return null
    let any = false
    for (const _ in look.recipes) { any = true; break }
    if (!any) return null
    this._filePictures ??= this.loadFilePictures()
    const build = (defs, how) => buildPictures(this.sprites, () => cpuCanvas(1, 1), defs, TILE_SIZE / CELL, how)
    if (this._picturesOf !== this.sprites || (!readyOnce(look, this._pictures) && --this._picturesWait <= 0)) {
      this._pictures = build(this.pictureDefs ?? PICTURES)
      this._picturesOf = this.sprites
      this._picturesWait = 60
    }
    const w = this.sceneryWorld, at = { offX: w?.offX ?? 0, offY: w?.offY ?? 0, seed: w?.seed ?? 0, offAt: w?.offAt ?? null }
    const own = this.mapScenery
    if (!own) return { look, pictures: this._pictures, ...at }
    if (this._mapPictures?.own !== own || this._mapPictures.on !== this._pictures) this._mapPictures = { own, on: this._pictures, all: { ...this._pictures, ...build(own.pictures, { oneSheet: true }) } }
    return { look: own.look(look), pictures: this._mapPictures.all, ...at }
  }

  // The pictures drawn in the editor (data/scenery-pictures.json) join the
  // built-in ones, a picture of the same name taking the built-in one's
  // place, and their pieces are loaded. Asked for once, the first frame a
  // look that draws scenery is on: the default look never asks. A picture
  // whose pieces do not all load is left out (pictures.js wholeDefs).
  async loadFilePictures() {
    try {
      const defs = pictureDefsFromFile(await globalThis.saveAPI?.loadSceneryPictures?.())
      const tiles = pictureTiles(defs)
      if (!tiles.length) return
      await this.addSprites(tiles)
      this.pictureDefs = { ...(this.pictureDefs ?? PICTURES), ...wholeDefs(defs, this.sprites) }
      this._picturesOf = null   // (built again, with them)
    } catch (e) { console.warn('Scenery pictures failed to load', e) }
  }

  // Once a frame on the Kalevanlinna map's strand (game.js), before the sea draws back and while it does: some
  // more of the pictures of it; whether they are there. True where there are to be none.
  readyEbb(tide, ebb) {
    if (!this.ebbView) return true
    if (this.scenery === undefined) return false
    return readyEbb(this.ebbView, tide, ebb, { sprites: this.sprites, scenery: this.scenery, beds: this.beds?.paint ?? null, w: this.viewW, h: this.viewH })
  }
  // the cells in view when the camera is on (px, py)
  boxRound({ px, py }) {
    const { S, viewW, viewH } = this, at = v => Math.floor(v / S)
    return { x0: at(px - viewW / 2), y0: at(py - viewH / 2), x1: at(px + viewW / 2), y1: at(py + viewH / 2) }
  }

  // Whoever stands behind a crown shows through it, in a look whose cover
  // is 'ghost': the scenery whose foot lies south of theirs and reaches into
  // their box is drawn over them again, see-through, cut to the box. (The
  // baked crown round them is untouched: the same picture over itself.)
  // The rail of the cell they walk (a bridge's south handrail, its parapet:
  // scenery/draw.js coverItems) is drawn over them too, but as it is, not
  // see-through: it is low, and they are behind it. (The user, walking the
  // stone bridges: "I'd also get rid of the translucency on the bridge when
  // you walk behind the railing".)
  // (mx, my): the person's middle in map pixels. Returns how many pictures.
  drawCover(ctx, map, mx, my) {
    const sc = this.tileLayer.scenery
    if (!sc || sc.look.cover !== 'ghost' || this.coverOff) return 0
    const { S } = this, k = S / CELL
    const col = Math.floor(mx / S), row = Math.floor(my / S)
    const items = this.tileLayer.standing(map, col - 1 - BOX.side, row, col + 2 + BOX.side, row + 2 + BOX.up)
    if (!items.length) return 0
    const box = { x0: (mx - S / 2) / k - 1, y0: (my - S * 0.75) / k, x1: (mx + S / 2) / k + 1, y1: (my + S / 2) / k + 1 }
    const all = coverItems(items, sc.pictures, box, (my + S / 2) / k - 1)
    if (!all.length) return 0
    // (on the ground's whole device pixels, as the chunks are: frame-budget.js groundCam)
    const ox = groundCam(ctx, this.camX), oy = groundCam(ctx, this.camY)
    const bx = Math.round(box.x0 * k) - ox, by = Math.round(box.y0 * k) - oy
    const bw = Math.round((box.x1 - box.x0) * k), bh = Math.round((box.y1 - box.y0) * k)
    let over = all
    if (all.some(it => it.rail)) {
      over = all.filter(it => !it.rail)
      ctx.save()
      ctx.beginPath()
      ctx.rect(bx, by, bw, bh)
      ctx.clip()
      drawItems(ctx, all.filter(it => it.rail), sc.pictures, k, ox, oy)
      ctx.restore()
      if (!over.length) return all.length
    }
    const scratch = this.coverScratch ??= typeof document !== 'undefined' ? document.createElement('canvas') : null
    if (scratch) {
      // the crowns drawn solid on a scrap, the scrap laid on once: two
      // crowns over one person are no thicker than one
      if (scratch.width < bw || scratch.height < bh) { scratch.width = bw; scratch.height = bh }
      const g = scratch.getContext('2d')
      g.imageSmoothingEnabled = false
      g.clearRect(0, 0, bw, bh)
      drawItems(g, over, sc.pictures, k, ox + bx, oy + by)
      const was = ctx.globalAlpha
      ctx.globalAlpha = COVER_ALPHA
      ctx.drawImage(scratch, 0, 0, bw, bh, bx, by, bw, bh)
      ctx.globalAlpha = was
      return all.length
    }
    // (no document: the node tests) straight on, cut to the box
    ctx.save()
    ctx.beginPath()
    ctx.rect(bx, by, bw, bh)
    ctx.clip()
    ctx.globalAlpha = COVER_ALPHA
    drawItems(ctx, over, sc.pictures, k, ox, oy)
    ctx.restore()
    return all.length
  }

  // The Wilds window re-centred by (dxTiles, dyTiles): move the tile cache
  // along (tile-layer.js rekey) so the visible chunks are not baked again.
  // `another`: onto another map that has most of the same cells, { offX, offY } the
  // world tile of its cell (0, 0). `keep`: the pocket's maps, which are the same only
  // inside that rectangle of the new map's cells (tile-layer.js rekey).
  rekeyTiles(oldMap, map, dxTiles, dyTiles, { another = null, keep = null } = {}) {
    this.tileLayer.rekey?.(oldMap, map, dxTiles / CHUNK, dyTiles / CHUNK, { another, keep })
  }

  // `frame`: { w, h } in px of a map to keep whole in view (a house): on an
  // axis where it fits the window it is centred, on the other the camera
  // follows the player as everywhere else.
  updateCamera(player, shake = 0, fx = null, frame = null) {
    const px = player.px ?? (player.x * this.S + this.S / 2)
    const py = player.py ?? (player.y * this.S + this.S / 2)
    const o = shakeOffset(shake)
    this.camX = (frame && frame.w <= this.viewW ? (frame.w - this.viewW) / 2 : px - this.viewW / 2) + o.x
    this.camY = (frame && frame.h <= this.viewH ? (frame.h - this.viewH) / 2 : py - this.viewH / 2) + o.y
    if (fx) { this.camX += fx.wobbleX; this.camY += fx.wobbleY }
  }

  // Once the trip's colours arrive, every sprite looked up here comes back
  // hue-rotated: each kind of thing on its own colour, cycling at its own rate
  // off the trip's colour clock. The wheel builds a couple of images per frame,
  // so anything not recoloured yet is drawn plain that frame and picked up on a
  // later one.
  _tripSprites(base, fx, player) {
    const wheel = this.hueWheel
    const colour = fx?.colour ?? 0
    if (!wheel || !(colour > 0)) {
      if (wheel?.built) wheel.clear()
      return base
    }
    wheel.beginFrame()
    const t = player.tranceHue ?? 0
    // (the hero is composed from the plain overlays and recoloured as one
    // picture: render/hero-look.js asks for these two)
    const tint = (name, img) => wheel.variant(name, img, spriteHue(name, t))
    return new Proxy(base, {
      get(target, key) {
        if (key === SPRITE_BASE) return target
        if (key === SPRITE_TINT) return tint
        const img = target[key]
        if (!img || typeof key !== 'string') return img
        return wheel.variant(key, img, spriteHue(key, t))
      },
    })
  }

  // Someone standing on a cell that is walked under (wilds/over.js) is behind
  // that building: the tile layer's top covers what of him is on such cells,
  // but a sprite reaches a few pixels onto the solid cells beside and below
  // (pushed up against the wall's face from behind, his feet would show on
  // it). Clip him at every side whose neighbour is solid and not walked under.
  // Returns true if the context was saved and clipped (restore it after).
  // The tops the party is seen through this frame, faded toward what
  // seeTargets asks for: a Map for drawOver and tintOver, or null when every
  // top is solid. Kept for one map: on another, every top starts solid.
  seeBehind(state, map) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (this._seeMap !== map) { this._seeMap = map; this._see = new Map(); this._seeWant = new Map() }
    const dt = Math.max(0, Math.min(0.1, (now - (this._seeAt ?? now)) / 1000))
    this._seeAt = now
    const S = this.S, at = b => ({ px: b.px ?? b.x * S + S / 2, py: b.py ?? b.y * S + S / 2 })
    const bodies = state.player ? [at(state.player), ...visibleFollowers(state).map(at)] : []
    const flames = this.lockArt && state.lock ? lockFlames(state.lock, map, S) : null
    stepSee(this._see, seeTargets(map, bodies, S, this._seeWant, flames), dt)
    return this._see.size ? this._see : null
  }

  clipBehind(map, x, y) {
    const box = this.behindBox(map, x, y)
    if (!box) return false
    const { ctx } = this
    ctx.save()
    ctx.beginPath()
    ctx.rect(box.l, box.t, box.r - box.l, box.b - box.t)
    ctx.clip()
    return true
  }

  // the box clipBehind keeps of whoever stands on (x, y), or null when nothing of him is cut
  // (a solid cell with a square of a big picture on it, `lies`, cuts nobody:
  // what of it is in front of him is drawn over him, sheet.js)
  behindBox(map, x, y) {
    const here = map[y]?.[x]
    // (north of a dungeon wall that is not walked under, he stands behind it
    // all the same: his feet are cut at its edge, dungeon/dress.js `footBehind`)
    if (!here?.over && !here?.footBehind) return null
    const shut = (dx, dy) => { const c = map[y + dy]?.[x + dx]; return !!c && !c.over && !c.lies && !isWalkable(c.tile, c) }
    const under = !!here.over
    const w = under && shut(-1, 0), e = under && shut(1, 0), n = under && shut(0, -1), s = shut(0, 1)
    if (!w && !e && !n && !s) return null
    const { S, camX, camY } = this, FAR = 1e5
    return {
      l: w ? Math.round(x * S - camX) : -FAR, r: e ? Math.round((x + 1) * S - camX) : FAR,
      t: n ? Math.round(y * S - camY) : -FAR, b: s ? Math.round((y + 1) * S - camY) : FAR,
    }
  }

  // A member of the party seen through a top is seen whole: what clipBehind
  // cut of him (his feet on the wall behind) is drawn again outside the box,
  // as faint as the top over him is open, so he is the same ghost all over
  // (the top at opacity a over him = him at 1 - a over the wall).
  drawCutAway(map, body, draw) {
    const a = map[body.y]?.[body.x]?.over ? this._see?.get(seeKey(body.x, body.y)) : undefined
    if (a === undefined || a >= 1) return
    const box = this.behindBox(map, body.x, body.y)
    if (!box) return
    const { ctx } = this, FAR = 2e5
    ctx.save()
    ctx.beginPath()
    ctx.rect(-FAR, -FAR, 2 * FAR, 2 * FAR)
    ctx.rect(box.l, box.t, box.r - box.l, box.b - box.t)
    ctx.clip('evenodd')
    ctx.globalAlpha *= 1 - a
    draw()
    ctx.restore()
  }

  render(state, fx = null) {
    const { ctx, S, camX, camY } = this
    const { map, entities: rawEntities, player } = state
    const entities = rawEntities ?? []

    if (!map || !map.length || !map[0]) return
    if (!player) return
    const W = this.viewW, H = this.viewH
    if (W === 0 || H === 0) return

    // The chunk-baked tile layer keeps the plain sprites — a chunk baked mid-trip
    // would hold that colour long after the trip ended.
    const baseSprites = this.sprites
    const sprites = this._tripSprites(baseSprites, fx, player)

    // A sandstorm at full strength lays whole haze over all but the patch
    // round the hero (render/weather.js hazeClearRect): the world, from the
    // background to the last thing under the haze, is drawn only in the
    // square round that patch. Nothing in between reads the frame back but
    // the rite's blur, so a frame with the blur is never clipped.
    const look = state.weather?.look
    const hazeClip = this.clipToHaze && look && this.weatherLayer && !(fx?.blur > 0) ? hazeClearRect(look, { camX, camY }, S) : null
    if (hazeClip) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(hazeClip.x, hazeClip.y, hazeClip.w, hazeClip.h)
      ctx.clip()
    }

    const theme = state.theme ?? { bgColor: '#000', tint: null, fogAlpha: 0.65 }
    ctx.fillStyle = theme.bgColor
    ctx.fillRect(0, 0, W, H)

    const c0 = Math.max(0, Math.floor(camX / S))
    const c1 = Math.min(map[0].length, Math.ceil((camX + W) / S))
    const r0 = Math.max(0, Math.floor(camY / S))
    const r1 = Math.min(map.length, Math.ceil((camY + H) / S))

    // The world turns colour too: one hue for the whole ground and saturation
    // lifted so the shift reads at all against the forest's muted greens. Both
    // ride the colour ramp, which arrives long after the sway.
    const colour = fx?.colour ?? 0
    const worldHue = colour > 0 ? spriteHue('world', player.tranceHue ?? 0) : 0
    this.tileLayer.setScenery?.(this.scenery = this.sceneryNow())
    this.tileLayer.setBeds?.(this.beds)
    // (in a trip the world is another colour than the pictures: no cover then)
    this.coverOff = colour > 0
    // Where the light pass draws a dungeon's dark, that dark and the hero's
    // light say what is out of sight: the fog of war would dim it a second
    // time, so it is left off there (cells only guessed at are fogged still).
    const sightFog = !(state.light?.kind === 'dungeon' && state.light.dark > 0)
    // (with the hero's own track over an endless plain, and where he came out of it: render/track.js)
    const track = this.trackLayer && this.sceneryWorld && (state.cave ? state.cave.land?.track : state.trodden)
    // (while the sea draws back its own pictures stand for the layer's, and that is handed what he will see then;
    // before it goes the two are the same, and its own may not be there yet)
    const ebb = state.ebb?.t > 0 && this.ebbView?.on(state.ebb.to) ? state.ebb : null, sea = ebb && { camX, camY, W, H, S, fogAlpha: theme.fogAlpha, bg: theme.bgColor }
    if (ebb) {
      if (this.beds?.key === ebb.to) this.ebbView.hand(this.tileLayer, map, S, this.boxRound(ebb.home))
      this.ebbView.ground(ctx, ebb, sea)
    } else this.tileLayer.draw(ctx, map, baseSprites, S, camX, camY, W, H, theme.fogAlpha, worldHue, 1 + 0.6 * colour, sightFog,
      track ? tiles => this.trackLayer.draw(ctx, { map, track, ox: this.sceneryWorld.offX, oy: this.sceneryWorld.offY }, tiles, S, camX, camY, W, H) : null)

    // Whoever of the party is more than 40 % behind a top is seen through it
    // (render/see-behind.js): the stretch over him fades to see-through.
    const see = this.seeBehind(state, map)

    // Depth tint overlay (after tiles, before entities)
    if (theme.tint) {
      ctx.fillStyle = theme.tint
      ctx.fillRect(0, 0, W, H)
    }

    // Ground effects lie on the floor, so they go on with the tiles: bramble
    // patches and the sigils of lightning marks that have not struck yet.
    drawZones(ctx, state.zones, camX, camY, S)
    drawLightningMarks(ctx, state.lightning, camX, camY, S)
    // the pike's shadow, down in the water of its pond (the Kalevanlinna map's marsh)
    if (state.pike) drawPike(ctx, state.pike, map, { camX, camY, w: W, h: H }, S, baseSprites)
    // the whirl, the seals and the standing gulls of its strand
    const shoreCam = state.shore ? { camX, camY, w: W, h: H, map, sprites: baseSprites, see, all: !!ebb } : null
    if (shoreCam) drawShore(ctx, state.shore, shoreCam, S)
    // Päivölä's sunbeam lies on the floor too (render/sunbeam.js)
    if (state.cave?.sun) drawSunbeam(ctx, state.cave.sun, map, camX, camY, S, (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000)
    // Kalevanlinna's banners, sails, birds on the ground and carts: with the
    // floor, under the people (render/city-fx.js)
    if (state.cityRun && !state.cave) drawCityGround(ctx, state, sprites, camX, camY, S, W, H)

    for (const e of entities) {
      let margin = getMonsterDef(e.type) ? 3 : e.type === 'dragon' ? 5 : e.type === 'dragon_boss' ? 11 : e.type === 'cyclops' ? 2 : 0
      const grown = e.champion ? scaleOf(e) : 1
      if (grown !== 1) margin = Math.ceil((margin + 1) * grown)
      if (e.x + margin < c0 || e.x - margin >= c1 || e.y + margin < r0 || e.y - margin >= r1) continue
      if (!(e.type === 'dragon_boss' ? dragonSeen(map, e) : map[e.y]?.[e.x]?.visible)) continue
      const epx = e.px !== undefined ? Math.round(e.px - S/2 - camX) : Math.round(e.x * S - camX)
      const epy = e.py !== undefined ? Math.round(e.py - S/2 - camY) : Math.round(e.y * S - camY)
      // Rime's freeze tints whatever the enemy is drawn by, so it wraps the
      // whole draw rather than living inside drawEntity.
      const behind = this.clipBehind(map, e.x, e.y)
      // A champion is drawn bigger about its feet, with everything its draw
      // holds (a rig's weapon, its swing) inside the one transform.
      if (grown !== 1) {
        const fx = epx + S / 2, fy = epy + S / 2 + feetBelow(S)
        drawChampionGlow(ctx, fx, fy, S, grown)
        ctx.save()
        ctx.translate(fx, fy)
        ctx.scale(grown, grown)
        ctx.translate(-fx, -fy)
      }
      // The tint goes on after the champion's save, glow and transform: set
      // before them, the restore below would put it back for every later draw.
      const prevFilter = e.frozen ? ctx.filter : null
      if (e.frozen) ctx.filter = FROZEN_FILTER
      if (getMonsterDef(e.type)) {
        drawGeneratedMonster(ctx, e, epx + S / 2, epy + S / 2, S, state)
        if (e.state === 'erupting') drawEruptRing(ctx, e, camX, camY)
      }
      else if (e.type === 'dragon_boss') drawBossBySkin(ctx, e, camX, camY, S, sprites)
      else drawEntity(ctx, e, epx, epy, S, sprites)
      if (e.frozen) { ctx.filter = prevFilter; drawFrozenSheen(ctx, epx, epy, S) }
      if (e.attack) drawEnemySwing(ctx, e, sprites, camX, camY, S)
      if (e.stunTimer > 0 && !e.asleep) drawStunStars(ctx, epx + S / 2, epy - 4, e.stunTimer)   // (a sleeper has its z, not stars)
      if (e.shock) drawShockCloud(ctx, epx + S / 2, epy - 14, S, e.shock.tickT + e.shock.left)
      if (e.dots || e.asleep) {
        const head = posedHead(e, S)   // (null but for one held in a pose)
        drawAfflictions(ctx, e, epx + S / 2 + (head?.x ?? 0), head ? epy + S / 2 + drawnTop(e, S) : epy, S)
      }
      if (grown !== 1) ctx.restore()
      if (behind) ctx.restore()
      // (only the living are behind a crown: a chest or a thing lying about is drawn in front, in plain sight)
      if (!margin && e.hp !== undefined) this.drawCover(ctx, map, e.px ?? e.x * S + S / 2, e.py ?? e.y * S + S / 2)
    }
    const lift = Math.round(fx?.lift ?? 0)
    if (fx?.wizards?.length) {
      drawRiteCeremony(ctx, fx, camX, camY, S, this.whiteWizardSprite(), {
        px: player.px ?? player.x * S + S / 2,
        py: player.py ?? player.y * S + S / 2,
      })
    }
    // PvP: every other hero first, each with its name and hp; the local hero
    // is drawn last, on top, exactly as the single-player hero always was.
    for (const h of otherHeroes(state)) {
      const at = drawHero(ctx, h, sprites, camX, camY, S, { trail: h.blinkTrail })
      if (at) {
        if (h.stunTimer > 0) drawStunStars(ctx, at.px + S / 2, at.py - 4, h.stunTimer)
        if (h.shock) drawShockCloud(ctx, at.px + S / 2, at.py - 14, S, h.shock.tickT + h.shock.left)
        drawHeroTag(ctx, h, at.px, at.py, S)
        this.drawCover(ctx, map, h.px ?? h.x * S + S / 2, h.py ?? h.y * S + S / 2)
      }
    }
    // The blink ghosts belong with the player: behind him, in front of the floor.
    // On the coach he sits on top of it, among the people as he is on foot,
    // so a gate's arch or a roof's top row goes over him and the coach alike.
    // Each follower stands behind (or not) by his own cell, not the lead's.
    for (const m of visibleFollowers(state)) {
      const behindM = this.clipBehind(map, m.x, m.y)
      drawHero(ctx, m, sprites, camX, camY, S, { trail: null })
      if (behindM) { ctx.restore(); this.drawCutAway(map, m, () => drawHero(ctx, m, sprites, camX, camY, S, { trail: null })) }
      this.drawCover(ctx, map, m.px ?? m.x * S + S / 2, m.py ?? m.y * S + S / 2)
    }
    const heroBehind = this.clipBehind(map, player.x, player.y)
    if (state.coachRide) drawCoach(ctx, state.coachRide, player, sprites, camX, camY, S)
    else drawHero(ctx, player, sprites, camX, camY, S,
      { lift, trail: player.blinkTrail ?? state.blinkTrail, greenAlpha: fx?.greenAlpha ?? 0 })
    if (heroBehind) {
      ctx.restore()
      if (!state.coachRide) this.drawCutAway(map, player, () => drawHero(ctx, player, sprites, camX, camY, S, { lift }))
    }
    if (!state.coachRide) this.drawCover(ctx, map, player.px ?? player.x * S + S / 2, player.py ?? player.y * S + S / 2)
    drawMonsterFx(ctx, entities, map, camX, camY, S)
    const dragon = entities.find(e => e.type === 'dragon')
    if (dragon) drawDragonBreath(ctx, dragon, camX, camY)
    const cyclops = entities.find(e => e.type === 'cyclops')
    if (cyclops) drawCyclopsEffects(ctx, cyclops, camX, camY)

    // Draw projectiles. Arrows and crossbow quarrels are elongated along their
    // travel axis (the quarrel shorter and fatter); sparks trail; stones, wand
    // bolts, fireballs and enemy shots stay 4x4 squares.
    for (const p of state.projectiles ?? []) {
      const bpx = Math.round(p.px - camX)
      const bpy = Math.round(p.py - camY)
      const flat = Math.abs(p.dx) >= Math.abs(p.dy)   // travelling more across than down
      ctx.fillStyle = p.color ?? '#facc15'   // every spawner sets a colour; this is belt-and-braces
      if (p.shape === 'dart') {
        // the blowpipe's dart: a sliver
        if (flat) ctx.fillRect(bpx - 3, bpy, 5, 1)
        else ctx.fillRect(bpx, bpy - 3, 1, 5)
      } else if (p.shape === 'arrow') {
        if (p.trail) drawArrowTrail(ctx, p, bpx, bpy)   // a double shot's band-tinted tail
        if (flat) ctx.fillRect(bpx - 4, bpy - 1, 8, 2)
        else ctx.fillRect(bpx - 1, bpy - 4, 2, 8)
      } else if (p.shape === 'quarrel') {
        if (flat) ctx.fillRect(bpx - 4, bpy - 2, 8, 3)
        else ctx.fillRect(bpx - 2, bpy - 4, 3, 8)
      } else {
        if (p.shape === 'spark') {
          // A short tail behind the head, in the wand's colour — the spark is
          // the fastest thing on screen and reads as a smear without it.
          const len = Math.hypot(p.dx, p.dy) || 1
          ctx.save()
          ctx.globalAlpha = 0.5
          ctx.strokeStyle = p.color ?? '#facc15'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(bpx - (p.dx / len) * 7, bpy - (p.dy / len) * 7)
          ctx.lineTo(bpx, bpy)
          ctx.stroke()
          ctx.restore()
        }
        ctx.fillRect(bpx - 2, bpy - 2, 4, 4)
      }
    }

    // What is walked under goes over all of the above: the top row of a roof
    // or a wall, a gate's arch (wilds/over.js), and the pennants that fly from
    // them. Whoever stands there is behind it.
    if (ebb) this.ebbView.tops(ctx, ebb, sea, see)
    else this.tileLayer.drawOver?.(ctx, map, baseSprites, S, camX, camY, W, H, theme.fogAlpha,
      worldHue, 1 + 0.6 * colour, see, sightFog)
    // the fires of the copper bowl's lock, over whoever stands behind one
    const lock = this.lockArt ? state.lock : null
    if (lock) drawLockFires(ctx, lock, this.lockArt, { camX, camY }, S, see, state.weather?.t ?? 0)
    // the flame on the strand's tower, and its gulls in the air
    if (shoreCam) drawShoreAir(ctx, state.shore, shoreCam, S)
    // (a depth's tint was laid over the tiles before the people: what is drawn
    // over them gets it here, or the back of a dungeon wall would be another
    // colour than the wall it belongs to)
    if (theme.tint) tintOver(ctx, map, theme.tint, S, camX, camY, W, H, see)
    if (state.cityRun && !state.cave) drawCityOver(ctx, state, sprites, camX, camY, S, W, H)
    // Health bars after that, so the bar of someone under a roof still shows above it.
    drawHealthBars(ctx, entities, map, camX, camY, S, state)
    // and what a tribe's wares cost, over everyone who stands about them
    drawPriceTags(ctx, entities, map, camX, camY, S, sprites, state)
    // and a coin over whoever trades for it
    drawVendorMarks(ctx, entities, map, camX, camY, S, sprites, performance.now() / 1000)

    // Kalevanlinna's smoke, birds in the air, turnips, notes and bells: over
    // the people, under the night
    if (state.cityRun && !state.cave) drawCityAir(ctx, state, sprites, camX, camY, S, W, H)

    // Rite ceremony: blur the finished frame onto itself, wash it green.
    if (fx && (fx.blur > 0 || fx.greenAlpha > 0)) {
      if (fx.blur > 0) {
        ctx.save()
        ctx.filter = `blur(${fx.blur.toFixed(1)}px)`
        ctx.drawImage(this.canvas, 0, 0, this.canvas.width, this.canvas.height, 0, 0, this.viewW, this.viewH)
        ctx.restore()
      }
      if (fx.greenAlpha > 0) {
        ctx.fillStyle = `rgba(74, 222, 128, ${fx.greenAlpha})`
        ctx.fillRect(0, 0, this.viewW, this.viewH)
      }
    }

    if (hazeClip) ctx.restore()

    // Weather, pass one: a sandstorm's haze (wilds/storm.js), the day's heat
    // shimmer at the screen's edges (wilds/heat.js), then the night wash with
    // holes punched around fires, over them and before the flames so they
    // stay bright. look is null underground.
    if (look && this.weatherLayer) {
      drawHaze(ctx, this.weatherLayer, look, { camX, camY }, { W, H }, S)
      drawHeat(ctx, this.weatherLayer, look, { W, H })
      this.weatherLayer.shines = lock && { lock: lockShine(this.lockArt) }
      drawNight(ctx, this.weatherLayer, look, { camX, camY }, { W, H }, S)
      if (lock) drawLockGlow(ctx, lock, this.lockArt, { camX, camY }, S, look, map, see, this.weatherLayer)
    }
    // The light pass where the night is: a dark dungeon, and what fires and
    // spells light, with the walls' shadows. state.light (systems/light.js
    // lightLook) is null where there is nothing to light.
    this.lightLayer?.draw(ctx, state, { camX, camY, W, H, S, dpr: this.viewDpr ?? 1 })
    // Kalevanlinna's lit windows and the smith's sparks stay bright in the dark
    if (state.cityRun && !state.cave) drawCityGlow(ctx, state, sprites, look, camX, camY, S)
    // and so do a dark dungeon's torches, candles and crystals, as the fire's flames below
    if (state.light?.fixtures?.length) drawFixtures(ctx, state.light.fixtures, baseSprites, state.light.t ?? 0, camX, camY, S, W, H, state)

    // Fireball zones: flickering flames per burning tile. Deterministic
    // flicker seeded by zone age + tile coords (no wall-clock), fading over
    // the final 0.7 s of the zone's 3 s life.
    for (const z of state.fireZones ?? []) {
      const fade = Math.max(0, Math.min(1, (3.0 - z.age) / 0.7))
      for (const t of z.tiles) {
        const fx = Math.round(t.x * S - camX), fy = Math.round(t.y * S - camY)
        const phase = z.age * 10 + t.x * 7 + t.y * 13
        const flick = 0.75 + 0.25 * Math.sin(phase)
        ctx.save()
        ctx.globalAlpha = 0.35 * fade * flick
        ctx.fillStyle = '#ef4444'
        ctx.fillRect(fx + 2, fy + 2, S - 4, S - 4)
        ctx.globalAlpha = 0.7 * fade * flick
        ctx.fillStyle = '#f97316'
        const h = S * 0.5 * (0.7 + 0.3 * Math.sin(phase * 1.7))
        ctx.fillRect(fx + 6, fy + S - 6 - h, S - 12, h)
        ctx.globalAlpha = 0.8 * fade
        ctx.fillStyle = '#fbbf24'
        const h2 = S * 0.28 * (0.7 + 0.3 * Math.sin(phase * 2.3 + 1))
        ctx.fillRect(fx + 10, fy + S - 6 - h2, S - 20, h2)
        ctx.restore()
      }
    }

    // Maunonmiekka shockwaves: expanding crimson rings that fade out
    for (const w of state.shockwaves ?? []) {
      const k = Math.min(1, w.t / w.dur)
      ctx.save()
      ctx.strokeStyle = w.color ?? '#dc2626'
      ctx.lineWidth = 3
      ctx.globalAlpha = Math.max(0, 1 - k)
      ctx.beginPath()
      ctx.arc(w.px - camX, w.py - camY, w.maxRadius * k, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    if (state.hitEffects?.length > 0) {
      for (const { x, y, t, glance, px, py } of state.hitEffects) {
        if (x < c0 || x >= c1 || y < r0 || y >= r1) continue
        if (glance) drawGlance(ctx, px, py, camX, camY, S, t)
        else drawHitEffect(ctx, x, y, camX, camY, S, t)
      }
    }

    // Call Lightning's strike lands after the night wash so the bolt, the lit
    // 3×3 and the white-out show at full strength in the dark — that flash
    // through the weather layer is the spell's whole signature. Still under the
    // mist and the feedback layer.
    drawLightningBolts(ctx, state.strikes, camX, camY, S)
    drawArcs(ctx, state.arcs, camX, camY, S)
    drawFlash(ctx, state.flash, W, H)

    // Weather, pass two: mist over the water, planks, creatures and player —
    // under floats, bubbles and banners.
    if (look && this.weatherLayer) {
      drawFog(ctx, this.weatherLayer, look, state.weather.fog, { camX, camY }, { W, H }, S, map)
    }

    // The trip goes over the finished world — weather and all — but under the
    // floats, bubbles and banners, which have to stay readable.
    if (fx?.tintAlpha > 0) {
      ctx.save()
      ctx.globalAlpha = fx.tintAlpha
      ctx.fillStyle = '#4ade80'
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }
    drawRainbow(ctx, this.tranceLayer, fx?.rainbow, { W, H })
    drawWash(ctx, fx?.wash ?? 0, { W, H })
    // Kalevanlinna's watch takes the player: black, then the stocks
    const dark = arrestFade(state.player?.stocks)
    if (dark > 0) {
      ctx.save()
      ctx.globalAlpha = Math.min(1, dark)
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }

    this._drawFeedback(state)

    if (this.debug) this._drawDebug(state, c0, c1, r0, r1)
    if (this.lightCostOn) this._drawLightCost()
  }

  // Prominent message layer: rising damage/heal numbers, the city people's
  // own speech bubbles, one speech/thought bubble above the player (or the
  // one speaking to them), and a centered banner for milestone events.
  _drawFeedback(state) {
    const { ctx, camX, camY } = this
    const fb = state.feedback
    if (!fb) return
    if (fb.floats.length) {
      ctx.save()
      ctx.font = 'bold 13px monospace'
      ctx.textAlign = 'center'
      const COLORS = { taken: '#ef4444', armor: '#9ca3af', dealt: '#f8fafc', heal: '#4ade80', coin: '#f2c14e', ...BUFF_COLORS }   // a buff float is its buff's colour (2b)
      for (const f of fb.floats) {
        const k = f.t / FLOAT_DUR
        const x = Math.round(f.px - camX), y = Math.round(f.py - camY - 14 - k * 22)
        ctx.globalAlpha = Math.max(0, k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4)
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(0,0,0,0.8)'
        ctx.strokeText(f.text, x, y)
        ctx.fillStyle = COLORS[f.kind] ?? '#fff'
        ctx.fillText(f.text, x, y)
      }
      ctx.restore()
    }
    // Kalevanlinna's people say their scene lines over their own heads: the
    // nearest few on screen, nearest drawn last (on top), under the single bubble
    if (state.cityRun && state.entities) {
      const v = this._sayView ??= { x0: 0, y0: 0, x1: 0, y1: 0 }
      v.x0 = camX - 32; v.x1 = camX + this.viewW + 32; v.y0 = camY; v.y1 = camY + this.viewH + 48
      const near = ambientSpeakers(state.entities, v, state.player, { skip: fb.bubble?.anchorId ?? null })
      for (let i = near.length - 1; i >= 0; i--) {
        const s = near[i].city.say
        this._drawBubble(near[i], { text: s.text, kind: 'speech', t: s.t, dur: s.dur })
      }
    }
    if (fb.bubble) {
      const anchor = (fb.bubble.anchorId && state.entities.find(e => e.id === fb.bubble.anchorId)) || fb.bubble.at || state.player
      this._drawBubble(anchor, fb.bubble)
    }
    if (fb.banner) this._drawBanner(fb.banner)
  }

  _drawBubble(anchor, b) {
    const { ctx, camX, camY, viewW } = this
    const px = Math.round(anchor.px - camX), py = Math.round(anchor.py - camY)
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, b.t / 0.12, ((b.dur ?? BUBBLE_DUR) - b.t) / 0.3))
    ctx.font = '12px monospace'
    const lines = ['']
    for (const w of b.text.split(' ')) {
      const cand = lines.at(-1) ? lines.at(-1) + ' ' + w : w
      if (ctx.measureText(cand).width > 190 && lines.at(-1)) lines.push(w)
      else lines[lines.length - 1] = cand
    }
    const padX = 8, lh = 15
    const bw = Math.ceil(Math.max(...lines.map(l => ctx.measureText(l).width))) + padX * 2
    const bh = lines.length * lh + 11
    const tailY = py - 34
    const bx = Math.max(4, Math.min(px - (bw >> 1), viewW - bw - 4))
    const by = tailY - bh
    ctx.fillStyle = 'rgba(250,250,245,0.95)'
    ctx.strokeStyle = '#1c1917'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 6); ctx.fill(); ctx.stroke()
    if (b.kind === 'speech') {
      ctx.beginPath()
      ctx.moveTo(px - 5, tailY - 1); ctx.lineTo(px + 6, tailY - 1); ctx.lineTo(px, tailY + 7)
      ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(px - 4, tailY - 1); ctx.lineTo(px + 5, tailY - 1); ctx.stroke()
    } else {
      for (const [r, dy] of [[3, 4], [2, 10]]) {
        ctx.beginPath(); ctx.arc(px, tailY + dy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      }
    }
    ctx.fillStyle = '#1c1917'
    ctx.textAlign = 'center'
    lines.forEach((l, i) => ctx.fillText(l, bx + (bw >> 1), by + (i + 1) * lh - 1))
    ctx.restore()
  }

  _drawBanner(b) {
    const { ctx, viewW } = this
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, b.t / 0.2, (BANNER_DUR - b.t) / 0.4))
    ctx.font = 'bold 16px monospace'
    const bw = Math.ceil(ctx.measureText(b.text).width) + 36
    const bh = 40
    const bx = Math.round((viewW - bw) / 2), by = 56
    ctx.fillStyle = 'rgba(12,12,18,0.88)'
    ctx.strokeStyle = '#b89030'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 4); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#f5f0e6'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(b.text, bx + bw / 2, by + bh / 2)
    ctx.restore()
  }

  _drawDebug(state, c0, c1, r0, r1) {
    const { ctx, S, camX, camY } = this
    if (state.noiseMap) {
      for (const [key, val] of Object.entries(state.noiseMap)) {
        const [x, y] = key.split(',').map(Number)
        if (x < c0 || x >= c1 || y < r0 || y >= r1) continue
        ctx.fillStyle = `rgba(255,200,0,${Math.min(0.6, val / 10)})`
        ctx.fillRect(Math.round(x * S - camX), Math.round(y * S - camY), S, S)
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.4)'
    ctx.font = '9px monospace'
    ctx.textBaseline = 'top'
    for (let row = r0; row < r1; row++)
      for (let col = c0; col < c1; col++)
        ctx.fillText(`${col},${row}`, Math.round(col * S - camX), Math.round(row * S - camY) + 9)
  }

  // One line in the bottom left corner: the light pass's own time (its stats,
  // render/light.js) as the mean of the last second, its mode, and how many
  // lights it worked out in full, drew plain and baked as fixed. None while it
  // has nothing to do.
  _drawLightCost() {
    const stats = this.lightLayer?.stats
    if (!stats) return
    const now = this.now(), kept = this.lightCost
    if (stats.mode) kept.push({ t: now, ms: stats.ms })
    while (kept.length && kept[0].t <= now - 1000) kept.shift()
    if (!stats.mode || !kept.length) return
    let sum = 0
    for (const k of kept) sum += k.ms
    const text = `light ${(sum / kept.length).toFixed(2)} ms · ${stats.mode} · ${stats.full} full, ${stats.plain} plain, ${stats.fixed ?? 0} fixed`
    const { ctx } = this
    ctx.save()
    ctx.font = 'bold 12px monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(0,0,0,0.8)'
    ctx.strokeText(text, 10, this.viewH - 10)
    ctx.fillStyle = '#f8fafc'
    ctx.fillText(text, 10, this.viewH - 10)
    ctx.restore()
  }
}
