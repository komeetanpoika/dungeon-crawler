import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { drawTile, isFlickerVisible, shakeOffset, drawEnemySwing, drawEntity, drawMeleeSwing, drawRiteCeremony, playerSpriteKey, Renderer, drawHero, drawHealthBars, drawFrog, drawPriceTags } from '../renderer/render/canvas.js'
import { registerMonsters, clearMonsters } from '../renderer/systems/monsters.js'
import { TILE } from '../renderer/systems/entities.js'
import { CAMPFIRE_DURATION, CAMPFIRE_FADE, campfireAlpha } from '../renderer/systems/campfire.js'
import { createMap } from '../renderer/systems/map.js'
import { SPRITES } from '../renderer/render/sprites.js'
import { readPng } from '../tools/png-read.mjs'
import { readFileSync } from 'node:fs'
import { gearWearing } from './helpers/garb.js'
import { HERO_PART_TILES } from '../renderer/data/hero-parts.js'
import { makeWornContents } from '../renderer/systems/entities.js'
import { hazeClearRect } from '../renderer/render/weather.js'

// Minimal ctx that records drawImage calls by the sprite passed in. `ops`
// records any other method call (name + args) via the Proxy fallback below,
// so callers that need e.g. ellipse/beginPath/fill need not extend this by
// hand — any method "just works" and is recorded generically.
function recordingCtx() {
  const calls = []
  const ops = []
  let alpha = 1
  let filter = 'none'
  const base = {
    calls,
    ops,
    drawImage: (img) => calls.push(img),
    fillRect: () => {},
    set fillStyle(_v) {},
    get fillStyle() { return '' },
    set globalAlpha(v) { alpha = v },
    get globalAlpha() { return alpha },
    set filter(v) { filter = v },
    get filter() { return filter },
  }
  return new Proxy(base, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver)
      return (...args) => { ops.push({ name: prop, args }) }
    },
  })
}

const SPR = { floor: 'FLOOR', fl: 'SKIN_FL', br: 'OVERLAY_BR' }

describe('drawTile furniture shadows', () => {
  it('draws deco, the shadow from above, its own shadow, then the thing', () => {
    const ctx = recordingCtx()
    const spr = { s: 'S', d: 'D', 'a#below': 'A_BELOW', 'o#cast': 'O_CAST', o: 'O' }
    drawTile(ctx, TILE.FLOOR, 0, 0, 32, spr, { skin: 's', deco: 'd', castAbove: 'a', overlay: 'o' })
    assert.deepEqual(ctx.calls, ['S', 'D', 'A_BELOW', 'O_CAST', 'O'])
  })
})

describe('drawTile overlay', () => {
  it('draws the overlay on top of the skin', () => {
    const ctx = recordingCtx()
    drawTile(ctx, TILE.FLOOR, 0, 0, 32, SPR, { skin: 'fl', overlay: 'br' })
    assert.deepEqual(ctx.calls, ['SKIN_FL', 'OVERLAY_BR'])
  })

  it('draws the overlay on top of the default tile sprite (no skin)', () => {
    const ctx = recordingCtx()
    drawTile(ctx, TILE.FLOOR, 0, 0, 32, SPR, { overlay: 'br' })
    assert.deepEqual(ctx.calls, ['FLOOR', 'OVERLAY_BR'])
  })

  it('draws no overlay when none is set', () => {
    const ctx = recordingCtx()
    drawTile(ctx, TILE.FLOOR, 0, 0, 32, SPR, { skin: 'fl' })
    assert.deepEqual(ctx.calls, ['SKIN_FL'])
  })

  // a house floor: the planks, a rug on them, a table on the rug
  it('draws the deco layer between the skin and the overlay', () => {
    const ctx = recordingCtx()
    drawTile(ctx, TILE.FLOOR, 0, 0, 32, { ...SPR, rg: 'DECO_RUG' }, { skin: 'fl', deco: 'rg', overlay: 'br' })
    assert.deepEqual(ctx.calls, ['SKIN_FL', 'DECO_RUG', 'OVERLAY_BR'])
  })

  it('draws the deco layer over the default sprite too', () => {
    const ctx = recordingCtx()
    drawTile(ctx, TILE.FLOOR, 0, 0, 32, { ...SPR, rg: 'DECO_RUG' }, { deco: 'rg' })
    assert.deepEqual(ctx.calls, ['FLOOR', 'DECO_RUG'])
  })
})

describe('isFlickerVisible', () => {
  it('is always visible when not invulnerable', () => {
    assert.equal(isFlickerVisible(0), true)
    assert.equal(isFlickerVisible(undefined), true)
    assert.equal(isFlickerVisible(-1), true)
  })

  it('alternates on the interval boundary (default interval 0.06)', () => {
    assert.equal(isFlickerVisible(0.03), true)   // bucket 0
    assert.equal(isFlickerVisible(0.09), false)  // bucket 1
    assert.equal(isFlickerVisible(0.15), true)   // bucket 2
  })
})

describe('shakeOffset', () => {
  it('is zero at rest', () => {
    const { x, y } = shakeOffset(0)
    assert.equal(x, 0); assert.equal(y, 0)
  })
  it('grows with magnitude and stays within ±shake', () => {
    const { x, y } = shakeOffset(6)
    assert.ok(Math.abs(x) <= 6 && Math.abs(y) <= 6)
    assert.ok(Math.abs(x) + Math.abs(y) > 0)
  })
})

// Mock ctx with the full 2D-context surface the swing renderer touches.
function swingCtx() {
  const images = []
  let strokes = 0
  return {
    images,
    get strokes() { return strokes },
    drawImage: (img) => images.push(img),
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    beginPath() {}, arc() {}, stroke() { strokes++ }, moveTo() {}, lineTo() {},
    fillRect() {},
    set fillStyle(_v) {}, get fillStyle() { return '' },
    set strokeStyle(_v) {}, get strokeStyle() { return '' },
    set lineWidth(_v) {}, get lineWidth() { return 0 },
    set lineCap(_v) {}, get lineCap() { return '' },
    set globalAlpha(_v) {}, get globalAlpha() { return 1 },
  }
}

describe('drawEnemySwing', () => {
  const sprites = { weapon_sword: 'SWORD', weapon_club: 'CLUB' }

  it('draws the weapon sprite during a sword swing', () => {
    const ctx = swingCtx()
    const e = { px: 100, py: 100, attack: { weaponId: 'sword', phase: 'swing', timer: 0.1, duration: 0.25, angle: 0 } }
    drawEnemySwing(ctx, e, sprites, 0, 0, 32)
    assert.ok(ctx.images.includes('SWORD'))
  })

  it('draws the weapon sprite raised during a windup (telegraph)', () => {
    const ctx = swingCtx()
    const e = { px: 100, py: 100, attack: { weaponId: 'club', phase: 'windup', timer: 0.2, duration: 0.4, angle: 0 } }
    drawEnemySwing(ctx, e, sprites, 0, 0, 32)
    assert.ok(ctx.images.includes('CLUB'))
    assert.equal(ctx.strokes, 0, 'telegraph pose has no swing trail')
  })

  it('draws procedural marks (no sprite image) for claw and pincer swings', () => {
    for (const weaponId of ['claw', 'pincer', 'dragon_claw']) {
      const ctx = swingCtx()
      const e = { px: 100, py: 100, attack: { weaponId, phase: 'swing', timer: 0.1, duration: 0.2, angle: 0 } }
      drawEnemySwing(ctx, e, sprites, 0, 0, 32)
      assert.equal(ctx.images.length, 0, `${weaponId} uses no sprite`)
      assert.ok(ctx.strokes > 0, `${weaponId} draws procedural marks/trail strokes`)
    }
  })

  it('draws nothing without an active attack', () => {
    const ctx = swingCtx()
    drawEnemySwing(ctx, { px: 100, py: 100 }, sprites, 0, 0, 32)
    assert.equal(ctx.images.length, 0)
  })
})

describe('drawEntity — held idle weapons', () => {
  const sprites = { guard: 'GUARD', cyclops: 'CYC', weapon_sword: 'SWORD', weapon_club: 'CLUB' }

  it('guard carries a sword at idle', () => {
    const ctx = swingCtx()
    drawEntity(ctx, { type: 'guard', facing: 'east', walkPhase: 0, swayAmp: 0 }, 0, 0, 32, sprites)
    assert.deepEqual(ctx.images, ['GUARD', 'SWORD'])
  })

  it('guard hides the idle sword while swinging', () => {
    const ctx = swingCtx()
    const attack = { weaponId: 'sword', phase: 'swing', timer: 0.1, duration: 0.25, angle: 0 }
    drawEntity(ctx, { type: 'guard', facing: 'east', walkPhase: 0, swayAmp: 0, attack }, 0, 0, 32, sprites)
    assert.deepEqual(ctx.images, ['GUARD'])
  })

  it('cyclops carries a club at idle and hides it while swinging', () => {
    const ctx = swingCtx()
    drawEntity(ctx, { type: 'cyclops', state: 'chase' }, 0, 0, 32, sprites)
    assert.deepEqual(ctx.images, ['CYC', 'CLUB'])

    const ctx2 = swingCtx()
    const attack = { weaponId: 'club', phase: 'swing', timer: 0.1, duration: 0.3, angle: 0 }
    drawEntity(ctx2, { type: 'cyclops', state: 'chase', attack }, 0, 0, 32, sprites)
    assert.deepEqual(ctx2.images, ['CYC'])
  })

  it('cyclops raises the club during slam states', () => {
    for (const s of ['slam_windup', 'slamming']) {
      const ctx = swingCtx()
      drawEntity(ctx, { type: 'cyclops', state: s }, 0, 0, 32, sprites)
      assert.deepEqual(ctx.images, ['CYC', 'CLUB'], `club drawn during ${s}`)
    }
  })

  it('player carries their weapon at idle and hides it while swinging', () => {
    const psprites = { player_base: 'PLAYER', weapon_sword: 'SWORD' }
    const idle = { type: 'player', facing: 'east', walkPhase: 0, swayAmp: 0, weapon: { weaponType: 'sword' } }

    const ctx = swingCtx()
    drawEntity(ctx, idle, 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['PLAYER', 'SWORD'])

    const ctx2 = swingCtx()
    drawEntity(ctx2, { ...idle, attackTimer: 0.1, attackDuration: 0.2 }, 0, 0, 32, psprites)
    assert.deepEqual(ctx2.images, ['PLAYER'], 'no carried sword while the swing animates')
  })

  it('player carries the ranged weapon in ranged stance', () => {
    const psprites = { player_ranged: 'PLAYER', weapon_sword: 'SWORD', weapon_shortbow: 'BOW' }
    const p = { type: 'player', facing: 'east', walkPhase: 0, swayAmp: 0,
                weapon: { weaponType: 'sword' }, ranged: { weaponType: 'shortbow' }, attackMode: 'ranged' }
    const ctx = swingCtx()
    drawEntity(ctx, p, 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['PLAYER', 'BOW'])
  })

  it('ranged stance with no ranged weapon shows an empty hand', () => {
    const psprites = { player_ranged: 'PLAYER', weapon_sword: 'SWORD' }
    const p = { type: 'player', facing: 'east', walkPhase: 0, swayAmp: 0,
                weapon: { weaponType: 'sword' }, ranged: null, attackMode: 'ranged' }
    const ctx = swingCtx()
    drawEntity(ctx, p, 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['PLAYER'])
  })

  it('a floating ranged weapon renders its sprite', () => {
    const ctx = swingCtx()
    drawEntity(ctx, { type: 'floating_item', progress: 1,
                      contents: { type: 'ranged', weaponType: 'shortbow' } },
               0, 0, 32, { weapon_shortbow: 'BOW' })
    assert.deepEqual(ctx.images, ['BOW'])
  })
})

describe('Renderer DPR-aware resize', () => {
  function fakeCanvas(w, h) {
    const ctx = {
      transforms: [],
      setTransform(...args) { this.transforms.push(args) },
      imageSmoothingEnabled: true,
    }
    return { offsetWidth: w, offsetHeight: h, width: 0, height: 0, getContext: () => ctx, ctx }
  }

  it('scales the backing store by devicePixelRatio, keeps logical view size', () => {
    const prev = globalThis.devicePixelRatio
    globalThis.devicePixelRatio = 2
    const c = fakeCanvas(400, 300)
    const r = new Renderer(c)
    r.ratioCap = 2
    r.resize()
    assert.equal(c.width, 800)
    assert.equal(c.height, 600)
    assert.equal(r.viewW, 400)
    assert.equal(r.viewH, 300)
    assert.deepEqual(c.ctx.transforms.at(-1), [2, 0, 0, 2, 0, 0])
    assert.equal(c.ctx.imageSmoothingEnabled, false)
    globalThis.devicePixelRatio = prev
  })

  // a phone's 2.625 is drawn at 1.5 and scaled up by the page (render/frame-budget.js)
  it('caps the backing store ratio, and takes a cap of its own', () => {
    const prev = globalThis.devicePixelRatio
    globalThis.devicePixelRatio = 2.625
    const c = fakeCanvas(915, 412)
    const r = new Renderer(c)
    r.resize()
    assert.deepEqual([c.width, c.height], [Math.round(915 * 1.5), Math.round(412 * 1.5)])
    assert.deepEqual([r.viewW, r.viewH], [915, 412])
    assert.equal(r.viewDpr, 1.5)
    assert.deepEqual(c.ctx.transforms.at(-1), [1.5, 0, 0, 1.5, 0, 0])
    assert.equal(r.fit(), false)   // the cap is what fit() compares, not the screen's ratio
    r.ratioCap = 2.625
    assert.equal(r.fit(), true)
    assert.deepEqual([c.width, c.height], [Math.round(915 * 2.625), Math.round(412 * 2.625)])
    globalThis.devicePixelRatio = prev
  })

  it('defaults to dpr 1 when devicePixelRatio is undefined', () => {
    const prev = globalThis.devicePixelRatio
    delete globalThis.devicePixelRatio
    const c = fakeCanvas(400, 300)
    const r = new Renderer(c)
    r.resize()
    assert.equal(c.width, 400)
    assert.equal(r.viewW, 400)
    globalThis.devicePixelRatio = prev
  })

  it('centers the camera using logical size, not backing-store size', () => {
    const prev = globalThis.devicePixelRatio
    globalThis.devicePixelRatio = 2
    const c = fakeCanvas(400, 300)
    const r = new Renderer(c)
    r.resize()
    r.updateCamera({ px: 1000, py: 500 }, 0)
    assert.equal(r.camX, 1000 - 200)  // viewW/2, not canvas.width/2
    assert.equal(r.camY, 500 - 150)
    globalThis.devicePixelRatio = prev
  })

  // a house smaller than the window is framed whole, wherever the player stands in it
  it('centres a frame that fits the view on that axis, and follows the player on one that does not', () => {
    const c = fakeCanvas(400, 300)
    const r = new Renderer(c)
    r.resize()
    r.updateCamera({ px: 40, py: 250 }, 0, null, { w: 320, h: 640 })
    assert.equal(r.camX, (320 - 400) / 2)   // 320 wide fits: centred
    assert.equal(r.camY, 250 - 150)          // 640 tall does not: follows
    r.updateCamera({ px: 40, py: 250 }, 0, null, null)
    assert.equal(r.camX, 40 - 200)
  })

  // fit(): the buffer follows the canvas's box on the page. A phone turned on
  // its side changes the box; a buffer left at the old size is drawn stretched.
  describe('fit', () => {
    it('leaves a buffer that already matches the box alone', () => {
      const c = fakeCanvas(400, 300)
      const r = new Renderer(c)
      r.resize()
      const sized = c.ctx.transforms.length
      assert.equal(r.fit(), false)
      assert.equal(c.ctx.transforms.length, sized)   // no reallocation: that would blank the frame
    })

    it('resizes when the box changed: a portrait view turned to landscape', () => {
      const c = fakeCanvas(412, 915)
      const r = new Renderer(c)
      r.resize()
      c.offsetWidth = 915; c.offsetHeight = 412
      assert.equal(r.fit(), true)
      assert.deepEqual([r.viewW, r.viewH], [915, 412])
      assert.deepEqual([c.width, c.height], [915, 412])
      assert.equal(r.fit(), false)
    })

    it('resizes when only the device pixel ratio changed', () => {
      const prev = globalThis.devicePixelRatio
      globalThis.devicePixelRatio = 1
      const c = fakeCanvas(400, 300)
      const r = new Renderer(c)
      r.ratioCap = 2
      r.resize()
      globalThis.devicePixelRatio = 2
      assert.equal(r.fit(), true)
      assert.deepEqual([c.width, c.height], [800, 600])
      assert.deepEqual([r.viewW, r.viewH], [400, 300])
      globalThis.devicePixelRatio = prev
    })

    it('sizes a renderer that was never sized', () => {
      const c = fakeCanvas(400, 300)
      const r = new Renderer(c)
      assert.equal(r.fit(), true)
      assert.deepEqual([c.width, c.height, r.viewW, r.viewH], [400, 300, 400, 300])
    })
  })
})

describe('drawRiteCeremony', () => {
  // Records every kind of draw the ceremony makes.
  function riteCtx() {
    const ops = { images: [], texts: [], strokes: 0, alphas: [] }
    let alpha = 1
    return {
      ops,
      save: () => {}, restore: () => {},
      set globalAlpha(v) { alpha = v }, get globalAlpha() { return alpha },
      drawImage: (img) => ops.images.push({ img, alpha }),
      fillText: (ch) => ops.texts.push({ ch, alpha }),
      beginPath: () => {}, moveTo: () => {}, lineTo: () => {},
      stroke: () => { ops.strokes++ },
      ellipse: () => {}, arc: () => {}, fill: () => {}, fillRect: () => {},
      set strokeStyle(_v) {}, set fillStyle(_v) {}, set lineWidth(_v) {},
      set lineCap(_v) {}, set font(_v) {}, set textAlign(_v) {},
    }
  }

  const wiz = (beam, alpha = 1) => ({ px: 100, py: 100, alpha, beam })

  it('draws one sprite per wizard at its fade-in alpha', () => {
    const ctx = riteCtx()
    const fx = { wizards: [wiz(0, 0.5), wiz(0, 0.5), wiz(0, 0.5)], glyphs: [], lift: 0 }
    drawRiteCeremony(ctx, fx, 0, 0, 32, 'WIZ', { px: 160, py: 160 })
    assert.equal(ctx.ops.images.length, 3)
    for (const d of ctx.ops.images) { assert.equal(d.img, 'WIZ'); assert.equal(d.alpha, 0.5) }
  })

  it('strokes a beam only for wizards whose beam is on', () => {
    const ctx = riteCtx()
    const fx = { wizards: [wiz(1), wiz(0.5), wiz(0)], glyphs: [], lift: 0 }
    drawRiteCeremony(ctx, fx, 0, 0, 32, 'WIZ', { px: 160, py: 160 })
    assert.ok(ctx.ops.strokes >= 2, 'two lit beams stroke')
    const off = riteCtx()
    drawRiteCeremony(off, { wizards: [wiz(0), wiz(0)], glyphs: [], lift: 0 }, 0, 0, 32, 'WIZ', { px: 160, py: 160 })
    assert.equal(off.ops.strokes, 0)
  })

  it('renders each glyph as text', () => {
    const ctx = riteCtx()
    const fx = { wizards: [wiz(0)], glyphs: [{ px: 90, py: 80, alpha: 0.7, char: 'ᚠ' }], lift: 0 }
    drawRiteCeremony(ctx, fx, 0, 0, 32, 'WIZ', { px: 160, py: 160 })
    assert.deepEqual(ctx.ops.texts, [{ ch: 'ᚠ', alpha: 0.7 }])
  })

  it('draws nothing without wizards', () => {
    const ctx = riteCtx()
    drawRiteCeremony(ctx, { wizards: [], glyphs: [], lift: 0 }, 0, 0, 32, 'WIZ', { px: 160, py: 160 })
    assert.equal(ctx.ops.images.length + ctx.ops.texts.length + ctx.ops.strokes, 0)
  })
})

describe('player stance sprites', () => {
  const SPR2 = { player_base: 'BASE', player_melee_heavy: 'HEAVY', player_ranged: 'RANGED', player_magic: 'MAGIC' }

  it('picks the sprite for the stance; the tabard, not Heavy steel, makes the Warrior a knight', () => {
    assert.equal(playerSpriteKey({ attackMode: 'melee' }, 'melee'), 'player_base')
    assert.equal(playerSpriteKey({ attackMode: 'melee', gear: gearWearing('plate') }, 'melee'), 'player_melee_heavy')
    assert.equal(playerSpriteKey({ attackMode: 'melee', talents: ['heavy_steel'] }, 'melee'), 'player_base')
    assert.equal(playerSpriteKey({ attackMode: 'ranged', gear: gearWearing('ranger') }, 'ranged'), 'player_ranged')
    assert.equal(playerSpriteKey({ attackMode: 'magic', gear: gearWearing('robe') }, 'magic'), 'player_magic')
  })

  function playerCtx() {
    const images = []
    let alpha = 1
    return {
      images,
      save: () => {}, restore: () => {}, translate: () => {}, rotate: () => {}, scale: () => {},
      set globalAlpha(v) { alpha = v }, get globalAlpha() { return alpha },
      drawImage: (img, dx, dy, dw) => images.push({ img, alpha, dw }),
      fillRect: () => {}, beginPath: () => {}, arc: () => {}, stroke: () => {}, fill: () => {},
      set fillStyle(_v) {}, set strokeStyle(_v) {}, set lineWidth(_v) {},
    }
  }
  const player = over => ({ type: 'player', facing: 'east', attackMode: 'melee', attackTimer: 0, ...over })

  it('draws the stance sprite for a settled player', () => {
    const ctx = playerCtx()
    drawEntity(ctx, player({ attackMode: 'magic' }), 0, 0, 32, SPR2)
    assert.deepEqual(ctx.images, [{ img: 'MAGIC', alpha: 1, dw: 32 }])
  })

  it('an old Leather Coat still lying on a saved floor is drawn as the jerkin it will be', () => {
    const ctx = playerCtx()
    drawEntity(ctx, { type: 'floating_item', contents: { type: 'garb', garbType: 'leather', name: 'Leather Coat' } }, 0, 0, 32, { gear_leather: 'JERKIN' })
    assert.deepEqual(ctx.images.map(i => i.img), ['JERKIN'])
    const piece = playerCtx()
    drawEntity(piece, { type: 'floating_item', contents: { type: 'boots', gearType: 'elk' } }, 0, 0, 32, { gear_elk: 'BOOTS' })
    assert.deepEqual(piece.images.map(i => i.img), ['BOOTS'])
  })

  // With the overlays loaded the hero is one composed picture (render/hero-look.js).
  const DRESS = () => ({ ...SPR2, ...Object.fromEntries(HERO_PART_TILES.map(n => [n, n.toUpperCase()])) })
  const withDocument = fn => {
    const had = globalThis.document, made = []
    globalThis.document = { createElement: () => { const c = { layers: [], getContext: () => ({ drawImage: img => c.layers.push(img), fillRect: () => {}, set fillStyle(_v) {}, set imageSmoothingEnabled(_v) {} }) }; made.push(c); return c } }
    try { return fn(made) } finally { globalThis.document = had }
  }
  const wornPiece = key => { const { type, ...p } = makeWornContents(key); return p }

  it('a dressed hero is one picture, composed from what the character wears', () => withDocument(made => {
    const ctx = playerCtx()
    const gear = gearWearing('plate')
    gear.melee.head = wornPiece('helm'); gear.melee.armor = wornPiece('chain'); gear.melee.boots = wornPiece('elk')
    drawEntity(ctx, player({ gear }), 0, 0, 32, DRESS())
    assert.equal(ctx.images.length, 1, 'one blit for the hero')
    assert.ok(ctx.images[0].img === made[0])
    assert.equal(ctx.images[0].dw, 32)
    assert.deepEqual(made[0].layers, ['HERO_FEET_ELK', 'HERO_BODY_CHAIN', 'HERO_HEAD_HELM'])
  }))

  it('an arena hero stays the whole figure of its class', () => withDocument(made => {
    const ctx = playerCtx()
    drawEntity(ctx, player({ cls: 'warrior', gear: gearWearing('plate') }), 0, 0, 32, DRESS())
    assert.deepEqual(ctx.images, [{ img: 'HEAVY', alpha: 1, dw: 32 }])
    assert.equal(made.length, 0)
  }))

  const SPR3 = { weapon_sword: 'SWORD', weapon_buckler: 'BUCKLER', weapon_dagger: 'DAGGER' }

  it('draws the offhand item beside the main hand, and larger when the shield is raised', () => {
    const base = playerCtx()
    drawEntity(base, player({ weapon: { weaponType: 'sword' } }), 0, 0, 32, SPR3)
    const withOff = playerCtx()
    drawEntity(withOff, player({ weapon: { weaponType: 'sword' },
      gear: { melee: { off: { kind: 'shield', weaponType: 'buckler' }, garb: null } } }), 0, 0, 32, SPR3)
    assert.equal(withOff.images.length, base.images.length + 1)
    const raised = playerCtx()
    drawEntity(raised, player({ weapon: { weaponType: 'sword' }, blocking: true,
      gear: { melee: { off: { kind: 'shield', weaponType: 'buckler' }, garb: null } } }), 0, 0, 32, SPR3)
    const maxDw = imgs => Math.max(...imgs.map(i => i.dw))
    assert.ok(maxDw(raised.images) > maxDw(withOff.images))
  })

  it('the swing draws the hand that swung', () => {
    const p = { px: 50, py: 50, attackTimer: 0.1, attackDuration: 0.2, attackFacing: 'east', attackStyle: 'snap',
      weapon: { weaponType: 'sword' }, attackMode: 'melee', swingHand: 'off',
      gear: { melee: { off: { kind: 'weapon', weaponType: 'dagger' }, garb: null } } }
    const c = playerCtx()
    drawMeleeSwing(c, p, { weapon_sword: 'SWORD', weapon_dagger: 'DAGGER' }, 0, 0, 32)
    assert.ok(c.images.some(i => i.img === 'DAGGER'))
  })
})

describe('drawEntity — magic stance held weapon', () => {
  const psprites = { player_magic: 'MAGIC', weapon_sword: 'SWORD', weapon_sparkwand: 'WAND', weapon_shortbow: 'BOW' }
  const mage = over => ({ type: 'player', facing: 'east', walkPhase: 0, swayAmp: 0, attackMode: 'magic',
    weapon: { weaponType: 'sword' }, ranged: null, ...over })

  it('never carries the melee weapon in magic stance', () => {
    const ctx = swingCtx()
    drawEntity(ctx, mage(), 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['MAGIC'])
  })

  it('carries a wand in magic stance', () => {
    const ctx = swingCtx()
    drawEntity(ctx, mage({ wand: { weaponType: 'sparkwand' } }), 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['MAGIC', 'WAND'])
  })

  it('a bow stays on the back in magic stance', () => {
    const ctx = swingCtx()
    drawEntity(ctx, mage({ ranged: { weaponType: 'shortbow', kind: 'bow' } }), 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['MAGIC'])
  })
})

describe('trees never show damage', () => {
  it('a chopped-but-standing tree cell draws exactly like an untouched one', () => {
    const spr = { ow_grass_0: 'G', ow_tree_small: 'T' }
    const a = recordingCtx(), b = recordingCtx()
    drawTile(a, TILE.WALL, 0, 0, 32, spr, { skin: 'ow_grass_0', overlay: 'ow_tree_small' })
    drawTile(b, TILE.WALL, 0, 0, 32, spr, { skin: 'ow_grass_0', overlay: 'ow_tree_small', chopHp: 1 })
    assert.deepEqual(a.calls, b.calls)
  })
})

describe('floating consumables use atlas sprites', () => {
  for (const [type, key] of [['meat', 'item_meat'], ['cooked_meat', 'item_meat_cooked'], ['lumber', 'item_lumber'], ['deadwood', 'item_deadwood'],
                            ['mushroom', 'ow_mushroom'], ['clapper', 'item_clapper'], ['fleece', 'item_fleece']])
    it(`${type} draws ${key}`, () => {
      const ctx = recordingCtx()
      ctx.fillText = () => {}
      drawEntity(ctx, { type: 'floating_item', contents: { type } }, 0, 0, 32, { [key]: key.toUpperCase() })
      assert.deepEqual(ctx.calls, [key.toUpperCase()])
    })

  it('a shield and a garb on the ground draw their sprites, not the ? glyph', () => {
    const ctx = recordingCtx()
    const sprites = { weapon_buckler: 'BUCKLER', garb_ranger: 'COAT' }
    drawEntity(ctx, { type: 'floating_item', contents: { type: 'shield', weaponType: 'buckler' } }, 0, 0, 32, sprites)
    drawEntity(ctx, { type: 'floating_item', contents: { type: 'garb', garbType: 'ranger' } }, 0, 0, 32, sprites)
    assert.deepEqual(ctx.calls, ['BUCKLER', 'COAT'])
    assert.deepEqual(ctx.ops.filter(o => o.name === 'fillText'), [])
  })

  it('an old outfit pickup still draws', () => {
    const ctx = recordingCtx()
    drawEntity(ctx, { type: 'floating_item', contents: { type: 'outfit', outfitType: 'ranger' } }, 0, 0, 32, { garb_ranger: 'COAT' })
    assert.deepEqual(ctx.calls, ['COAT'])
  })
})

describe('drawEntity — campfire', () => {
  it('draws prop_campfire scaled by campfireAlpha and restores globalAlpha after', () => {
    const ctx = recordingCtx()
    const fire = { type: 'campfire', t: CAMPFIRE_DURATION - CAMPFIRE_FADE / 2 }
    let seenAlpha
    const sprites = {
      get prop_campfire() { return 'FIRE' },
    }
    const origDrawImage = ctx.drawImage
    ctx.drawImage = (img) => { seenAlpha = ctx.globalAlpha; origDrawImage(img) }
    drawEntity(ctx, fire, 0, 0, 32, sprites)
    assert.deepEqual(ctx.calls, ['FIRE'])
    assert.equal(seenAlpha, campfireAlpha(fire))
    assert.equal(ctx.globalAlpha, 1)
  })

  it('draws nothing when the sprite is missing', () => {
    const ctx = recordingCtx()
    drawEntity(ctx, { type: 'campfire', t: 0 }, 0, 0, 32, {})
    assert.deepEqual(ctx.calls, [])
  })
})

describe('drawEntity — echo', () => {
  it('draws two trail steps plus the body (three drawImage) and a glow ellipse, and restores state', () => {
    const ctx = recordingCtx()
    const entity = { type: 'echo', fadeA: 1, t: 0.3, px: 100, py: 100,
      trail: [{ px: 96, py: 100 }, { px: 92, py: 100 }, { px: 88, py: 100 }] }
    drawEntity(ctx, entity, 100, 100, 32, { player_magic: 'WIZ' })
    assert.deepEqual(ctx.calls, ['WIZ', 'WIZ', 'WIZ'])
    assert.equal(ctx.ops.filter(o => o.name === 'ellipse').length, 1)
    assert.equal(ctx.globalAlpha, 1)
    assert.equal(ctx.filter, 'none')
  })

  it('draws nothing when fadeA is 0', () => {
    const ctx = recordingCtx()
    drawEntity(ctx, { type: 'echo', fadeA: 0 }, 0, 0, 32, { player_magic: 'WIZ' })
    assert.deepEqual(ctx.calls, [])
    assert.deepEqual(ctx.ops, [])
  })
})

describe('drawEntity — blue campfire', () => {
  it('applies a blue-hue filter for deadwood fires and restores it', () => {
    const ctx = recordingCtx(); ctx.filter = 'none'
    let seen = null
    const origDraw = ctx.drawImage
    ctx.drawImage = function (...a) { seen = this.filter; return origDraw.apply(this, a) }
    drawEntity(ctx, { type: 'campfire', t: 0, fuel: 'deadwood' }, 0, 0, 32, { prop_campfire: 'F' })
    assert.deepEqual(ctx.calls, ['F'])
    assert.match(seen, /hue-rotate\(19\ddeg\)/)
    assert.equal(ctx.filter, 'none')
  })
})

// Records draws with the composite op in force so the two weather blits
// (multiply wash, fog) can be told apart from everything else. Shared with
// the wand/bow effect-layer tests further down, which need the same ordering.
function orderCtx() {
  const ops = []
  let gco = 'source-over', alpha = 1, fs = '', filter = 'none', smooth = false
  const stack = []
  const base = {
    ops,
    drawImage: (img) => ops.push({ name: 'drawImage', img, gco, filter, alpha }),
    fillRect: (...a) => ops.push({ name: 'fillRect', a, gco, fs, alpha }),
    clearRect: () => {},
    createRadialGradient: () => ({ addColorStop() {} }),
    setTransform() {},
    save: () => { ops.push({ name: 'save' }); stack.push({ gco, alpha, filter, smooth }) },
    restore: () => { ops.push({ name: 'restore' }); const s = stack.pop(); if (s) ({ gco, alpha, filter, smooth } = s) },
    get fillStyle() { return fs }, set fillStyle(v) { fs = v },
    get globalAlpha() { return alpha }, set globalAlpha(v) { alpha = v },
    get globalCompositeOperation() { return gco }, set globalCompositeOperation(v) { gco = v },
    get filter() { return filter }, set filter(v) { filter = v },
    get imageSmoothingEnabled() { return smooth }, set imageSmoothingEnabled(v) { smooth = v },
  }
  return new Proxy(base, {
    get(t, p, r) { if (p in t) return Reflect.get(t, p, r); return (...args) => { ops.push({ name: p, args, alpha }) } },
  })
}

function stubLayer() {
  const canvas = { id: 'LAYER', width: 0, height: 0 }, mask = { id: 'MASK', width: 0, height: 0 }
  const layer = { canvas, ctx: orderCtx(), mask, maskCtx: orderCtx(), w: 32, h: 24, k: 0.25, resized: [],
    resize(w, h) { layer.resized.push([w, h]) } }
  return layer
}

function scene(weather, entities = [], extra = {}) {
  const map = createMap(4, 3)
  for (const row of map) for (const c of row) { c.tile = TILE.FLOOR; c.explored = true; c.visible = true }
  const player = { x: 1, y: 1, px: 48, py: 48, facing: 'south', invulnTimer: 0, hp: 5, maxHp: 5, inventory: [] }
  return { map, player, entities, projectiles: [], shockwaves: [], hitEffects: [],
    fireZones: [{ tiles: [{ x: 0, y: 0 }], age: 0 }],
    feedback: { floats: [{ px: 48, py: 40, text: '1', kind: 'damage', t: 0 }], bubble: null, banner: null, toasts: [] },
    weather, ...extra }
}

function renderScene(weather, { entities = [], sprites = {}, ...extra } = {}) {
  const ctx = orderCtx()
  const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
  const layer = stubLayer()
  const r = new Renderer(canvas, { weatherLayer: layer })
  r.viewW = 128; r.viewH = 96
  r.sprites = { ...r.sprites, ...sprites }
  const state = scene(weather, entities, extra)
  r.updateCamera(state.player, 0)
  r.render(state, null)
  return { ops: ctx.ops, layer, ctx }
}

describe('Renderer.render: champions', () => {
  it('the render loop draws a champion scaled about its feet, with one glow beneath it and no shadow or filter', () => {
    const crab = { type: 'crab', x: 2, y: 1, px: 80, py: 48, hp: 8, maxHp: 8, champion: true }
    const { ops, ctx } = renderScene(null, { entities: [crab], sprites: { crab: 'CRAB' } })
    const at = ops.findIndex(o => o.name === 'scale' && o.args[0] === 1.4 && o.args[1] === 1.4)
    assert.ok(at > 0, 'scaled by 1.4')
    assert.equal(ops[at - 1].name, 'translate')
    assert.ok(ops.slice(0, at).some(o => o.name === 'save'), 'inside a save')
    const body = ops.findIndex((o, i) => i > at && o.name === 'drawImage' && o.img === 'CRAB')
    const after = ops.findIndex((o, i) => i > body && o.name === 'restore')
    assert.ok(body > at && after > body, 'the body is drawn inside, then restored')
    const glow = ops.slice(0, at).filter(o => o.name === 'fill' && o.args.length === 0)
    assert.equal(glow.length, 1)
    assert.ok(!('shadowBlur' in ctx) && ctx.filter === 'none')
    assert.equal(ops.filter(o => o.name === 'scale' && o.args[0] === 1.4).length, 1, 'only the champion is scaled')
  })

  it('a frozen champion is tinted, and leaves the filter off for the next entity and the next frame', () => {
    const champ = { type: 'crab', x: 1, y: 1, px: 48, py: 48, hp: 8, maxHp: 8, champion: true, frozen: true }
    const next = { type: 'crab', x: 2, y: 1, px: 80, py: 48, hp: 2, maxHp: 2 }
    const { ops, ctx } = renderScene(null, { entities: [champ, next], sprites: { crab: 'CRAB' } })
    const crabs = ops.filter(o => o.name === 'drawImage' && o.img === 'CRAB')
    assert.equal(crabs.length, 2)
    assert.match(crabs[0].filter, /saturate\(0\.4\)/, 'the champion is tinted')
    assert.equal(crabs[1].filter, 'none', 'the next entity is not')
    assert.equal(ctx.filter, 'none')
  })
})

describe('Renderer.render behind a building', () => {
  // the hero on a walked-under cell (wilds/over.js) at (1,1): a wall's face
  // south of him, a tower's body west of him, more of the walk east of him
  function behind({ over = true } = {}) {
    const map = createMap(4, 3)
    for (const row of map) for (const c of row) { c.tile = TILE.FLOOR; c.explored = true; c.visible = true }
    if (over) { map[1][1].over = true; map[1][2].over = true }
    map[2][1].tile = TILE.WALL
    map[1][0].tile = TILE.WALL
    const ctx = orderCtx()
    const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    const r = new Renderer(canvas, { weatherLayer: stubLayer() })
    r.viewW = 128; r.viewH = 96
    r.sprites = { ...r.sprites, crab: 'CRAB' }
    const crab = { type: 'crab', x: 2, y: 1 }
    const state = { ...scene(null, [crab]), map }
    r.updateCamera(state.player, 0)
    r.render(state, null)
    return { ops: ctx.ops, r }
  }
  const S = 32

  it('clips whoever stands there at the solid cells beside and below him', () => {
    const { ops, r } = behind()
    const rects = ops.filter(o => o.name === 'rect').map(o => o.args)
    // the crab at (2,1): solid below only (no map row there: nothing), so it is not clipped; the hero is
    const hero = rects.find(a => a[0] === Math.round(1 * S - r.camX))
    assert.ok(hero, `clipped at his cell's west edge (${JSON.stringify(rects)})`)
    assert.equal(hero[1] + hero[3], Math.round(2 * S - r.camY), 'and at its south edge')
    assert.ok(hero[0] + hero[2] > 1e4 && hero[1] < -1e4, 'open to the east and the north')
    const clips = ops.filter(o => o.name === 'clip').length, saves = ops.filter(o => o.name === 'rect').length
    assert.equal(clips, saves)
  })

  it('clips nobody on ordinary ground', () => {
    const { ops } = behind({ over: false })
    assert.equal(ops.filter(o => o.name === 'clip').length, 0)
  })
})

describe('Renderer.render weather layers', () => {

  // The first flame rect is the fire-zone loop's red '#ef4444' fill.
  const flameIdx = ops => ops.findIndex(o => o.name === 'fillRect' && o.fs === '#ef4444')
  const feedbackIdx = ops => ops.findIndex(o => o.name === 'fillText' || o.name === 'strokeText' || o.name === 'font')

  it('draws no weather when the map has none', () => {
    const { ops } = renderScene(null)
    assert.equal(ops.some(o => o.name === 'drawImage' && o.img.id === 'LAYER'), false)
  })

  it('blits the multiply wash after the entities and before the flames', () => {
    const fog = { cx: 1, cy: 1, radius: 2, cells: [] }
    const look = { dark: 0.85, ambient: [40, 60, 120], fog: 0, t: 0, lights: [] }
    // A crab entity resolves to a plain sprites.crab drawImage — pins the
    // wash after actual entity draws, not just after the tile loop.
    const crab = { type: 'crab', x: 2, y: 1 }
    const { ops, ctx } = renderScene({ dayCycle: true, t: 0, fog, look }, { entities: [crab], sprites: { crab: 'CRAB' } })
    const entityDraw = ops.findIndex(o => o.name === 'drawImage' && o.img === 'CRAB')
    assert.ok(entityDraw >= 0, 'entity sprite drawn')
    const wash = ops.findIndex(o => o.name === 'fillRect' && o.gco === 'multiply')
    assert.ok(wash >= 0, 'wash drawn')
    assert.ok(wash < flameIdx(ops), 'wash before flames')
    assert.ok(wash > entityDraw, 'wash after the entity sprite')
    assert.equal(ctx.globalCompositeOperation, 'source-over', 'ctx gco settled')
    assert.equal(ctx.globalAlpha, 1, 'ctx alpha settled')
    assert.equal(ctx.filter, 'none', 'ctx filter settled')
  })

  it('blits the fog after the flames and before the feedback layer', () => {
    const fog = { cx: 1, cy: 1, radius: 2, cells: [{ x: 1, y: 1, w: 1 }] }
    const look = { dark: 0, ambient: [255, 255, 255], fog: 1, t: 0, lights: [] }
    const { ops, ctx } = renderScene({ dayCycle: true, t: 0, fog, look })
    const fogBlit = ops.findIndex(o => o.name === 'drawImage' && o.img.id === 'LAYER' && o.gco === 'source-over')
    assert.ok(fogBlit >= 0, 'fog drawn')
    assert.ok(fogBlit > flameIdx(ops), 'fog after flames')
    const fb = feedbackIdx(ops)
    assert.ok(fb >= 0, 'feedback drawn')
    assert.ok(fogBlit < fb, 'fog before feedback')
    assert.equal(ops.some(o => o.name === 'drawImage' && o.gco === 'multiply'), false, 'no wash by day')
    assert.equal(ctx.globalCompositeOperation, 'source-over', 'ctx gco settled')
    assert.equal(ctx.globalAlpha, 1, 'ctx alpha settled')
    assert.equal(ctx.filter, 'none', 'ctx filter settled')
  })

  // Under a full sandstorm the haze is whole past its patch (render/weather.js
  // hazeClearRect), so the world is drawn only in the square round it: the
  // clip goes on before the background and comes off before the haze, and
  // only at full strength with the haze to be drawn.
  describe('under a sandstorm', () => {
    const storm = s => ({ dark: 0, ambient: [255, 255, 255], fog: 0, t: 0, lights: [], storm: { s, wind: 0, px: 48, py: 48, r: 4 } })
    function stormScene(look, { clipToHaze = true, layer = true, fx = null } = {}) {
      const ctx = orderCtx()
      // save and restore recorded in order, beside the draws
      const { save, restore } = ctx
      ctx.save = () => { ctx.ops.push({ name: 'save' }); save() }
      ctx.restore = () => { ctx.ops.push({ name: 'restore' }); restore() }
      const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
      const r = new Renderer(canvas, layer ? { weatherLayer: stubLayer() } : {})
      r.viewW = 128; r.viewH = 96
      r.clipToHaze = clipToHaze
      const state = scene({ dayCycle: true, t: 0, look })
      r.updateCamera(state.player, 0)
      r.render(state, fx)
      return { ops: ctx.ops, r, look }
    }
    // the clip's rect and its index, the save before it, the restore that ends it
    const clipOf = ops => {
      const at = ops.findIndex(o => o.name === 'clip')
      if (at < 0) return null
      let depth = 0, end = -1
      for (let i = at + 1; i < ops.length && end < 0; i++) {
        if (ops[i].name === 'save') depth++
        else if (ops[i].name === 'restore') { if (depth === 0) end = i; else depth-- }
      }
      return { at, rect: ops[at - 1], save: ops.findLastIndex((o, i) => i < at && o.name === 'save'), end }
    }

    it('at full strength the world is clipped to the square round the clear patch, up to the haze', () => {
      const { ops, r, look } = stormScene(storm(1))
      const c = clipOf(ops)
      assert.ok(c, 'no clip')
      const want = hazeClearRect(look, { camX: r.camX, camY: r.camY }, r.S)
      assert.equal(c.rect.name, 'rect')
      assert.deepEqual(c.rect.args, [want.x, want.y, want.w, want.h])
      const bg = ops.findIndex(o => o.name === 'fillRect' && o.fs === '#000')
      const haze = ops.findIndex(o => o.name === 'drawImage' && o.img.id === 'LAYER')
      assert.ok(c.save >= 0 && c.save < c.at && c.at < bg, 'clipped before the background')
      assert.ok(c.end > bg && c.end < haze, 'the clip ends before the haze')
      assert.equal(ops[haze].alpha, 1, 'the haze laid on whole')
      // what comes after the haze is not clipped: the fire zone's flames and the floats
      assert.equal(ops.filter(o => o.name === 'clip').length, 1)
    })

    it('no clip while the storm rises or dies down, with no storm, without the haze, or switched off', () => {
      for (const [name, look, opts] of [
        ['rising', storm(0.9), {}], ['none', storm(0), {}], ['no storm', { dark: 0, ambient: [255, 255, 255], fog: 0, t: 0, lights: [] }, {}],
        ['no weather layer', storm(1), { layer: false }], ['switched off', storm(1), { clipToHaze: false }],
        ['the rite\'s blur', storm(1), { fx: { blur: 2, greenAlpha: 0, wobbleX: 0, wobbleY: 0 } }],
      ]) {
        const { ops } = stormScene(look, opts)
        assert.equal(ops.filter(o => o.name === 'clip').length, 0, name)
      }
    })
  })

  it('skips weather when look is null (underground)', () => {
    const fog = { cx: 1, cy: 1, radius: 2, cells: [{ x: 1, y: 1, w: 1 }] }
    const { ops } = renderScene({ dayCycle: true, t: 0, fog, look: null })
    assert.equal(ops.some(o => o.name === 'drawImage' && o.img.id === 'LAYER'), false)
  })

  it('resizes the layer with the view', () => {
    const ctx = orderCtx()
    const canvas = { width: 0, height: 0, offsetWidth: 200, offsetHeight: 100, getContext: () => ctx }
    const layer = stubLayer()
    const r = new Renderer(canvas, { weatherLayer: layer })
    r.resize()
    assert.deepEqual(layer.resized.at(-1), [200, 100])
  })

  it('has no layer when there is no document and no injection', () => {
    const ctx = orderCtx()
    const canvas = { width: 0, height: 0, offsetWidth: 200, offsetHeight: 100, getContext: () => ctx }
    const r = new Renderer(canvas)
    assert.equal(r.weatherLayer, null)
    assert.equal(r.lightLayer, null)
    assert.doesNotThrow(() => r.resize())
  })
})

describe('Renderer.render: the light pass', () => {
  it('is drawn after the night wash and before the flames, with the camera and the view', () => {
    const calls = []
    const lightLayer = { draw: (ctx, state, view) => { ctx.ops.push({ name: 'LIGHT' }); calls.push({ state, view }) } }
    const ctx = orderCtx()
    const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    const r = new Renderer(canvas, { weatherLayer: stubLayer(), lightLayer })
    r.viewW = 128; r.viewH = 96
    const look = { dark: 0.85, ambient: [40, 60, 120], fog: 0, t: 0, lights: [] }
    const state = scene({ dayCycle: true, t: 0, fog: { cx: 1, cy: 1, radius: 2, cells: [] }, look })
    r.updateCamera(state.player, 0)
    r.render(state, null)
    const light = ctx.ops.findIndex(o => o.name === 'LIGHT')
    const wash = ctx.ops.findIndex(o => o.name === 'fillRect' && o.gco === 'multiply')
    const flame = ctx.ops.findIndex(o => o.name === 'fillRect' && o.fs === '#ef4444')
    assert.ok(wash >= 0 && flame >= 0, 'the wash and the flames are drawn')
    assert.ok(light > wash, 'after the night wash')
    assert.ok(light < flame, 'before the flames')
    assert.equal(calls.length, 1)
    assert.ok(calls[0].state === state)
    assert.deepEqual(calls[0].view, { camX: r.camX, camY: r.camY, W: 128, H: 96, S: 32, dpr: 1 })
  })

  it('is handed the pixel ratio the buffer was sized for', () => {
    const views = []
    const lightLayer = { draw: (ctx, state, view) => views.push(view) }
    const ctx = orderCtx()
    const canvas = { width: 192, height: 144, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    const r = new Renderer(canvas, { weatherLayer: stubLayer(), lightLayer })
    r.viewW = 128; r.viewH = 96; r.viewDpr = 1.5
    const state = scene(null)
    r.updateCamera(state.player, 0)
    r.render(state, null)
    assert.equal(views.length, 1)
    assert.equal(views[0].dpr, 1.5)
  })

  // The light readout, one line on its own switch (lightCostOn): the pass's
  // mean time over the last second, its mode and its counts. frames: [clock
  // ms, stats the pass leaves] each; returns the text the last frame wrote
  // and that frame's draw calls.
  function readout(frames, { debug = false, lightCostOn = true } = {}) {
    const lightLayer = { stats: { ms: 0, mode: null, full: 0, plain: 0 }, draw() { Object.assign(lightLayer.stats, at) } }
    let at = null, clock = 0
    const ctx = orderCtx()
    const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    const r = new Renderer(canvas, { weatherLayer: stubLayer(), lightLayer })
    r.viewW = 128; r.viewH = 96
    r.debug = debug; r.lightCostOn = lightCostOn
    r.now = () => clock
    const state = scene(null)
    r.updateCamera(state.player, 0)
    let texts = [], ops = []
    for (const [t, stats] of frames) {
      clock = t; at = stats
      const from = ctx.ops.length
      r.render(state, null)
      ops = ctx.ops.slice(from)
      texts = ops.filter(o => o.name === 'fillText').map(o => o.args[0])
    }
    texts.ops = ops
    return texts
  }
  const full = ms => ({ ms, mode: 'full', full: 2, plain: 1, fixed: 5 })
  const lines = texts => texts.filter(s => s.startsWith('light'))

  it('the readout is off by default', () => {
    const ctx = orderCtx()
    const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    assert.equal(new Renderer(canvas, { weatherLayer: stubLayer() }).lightCostOn, false)
  })

  it('the readout is the mean of the last second, the mode and the counts', () => {
    const texts = readout([[0, full(4)], [500, full(2)], [1200, full(3)]])
    const line = lines(texts)
    assert.equal(line.length, 1, JSON.stringify(texts))
    assert.match(line[0], /2\.50 ms/)          // 4 ms at 0 s is over a second old: (2 + 3) / 2
    assert.match(line[0], /· full ·/)
    assert.match(line[0], /2 full, 1 plain, 5 fixed/)
  })

  it('the readout says plain while the pass is plain', () => {
    const [line] = lines(readout([[0, { ms: 1, mode: 'plain', full: 0, plain: 3, fixed: 0 }]]))
    assert.match(line, /· plain ·/)
    assert.match(line, /0 full, 3 plain, 0 fixed/)
  })

  it('no readout while the pass has nothing to do', () => {
    assert.deepEqual(lines(readout([[0, full(2)], [16, { ms: 0, mode: null, full: 0, plain: 0 }]])), [])
  })

  it('the readout rides its own switch, not the debug overlay', () => {
    assert.deepEqual(lines(readout([[0, full(2)]], { debug: true, lightCostOn: false })), [])
    assert.equal(lines(readout([[0, full(2)]], { debug: false, lightCostOn: true })).length, 1)
  })

  it('the debug overlay draws its cells\' coordinates as before, and the readout is drawn last', () => {
    const plain = readout([[0, full(2)]], { debug: true, lightCostOn: false })
    assert.ok(plain.includes('0,0') && plain.includes('3,2'), JSON.stringify(plain))
    assert.ok(!readout([[0, full(2)]], { debug: false, lightCostOn: false }).includes('0,0'))
    const both = readout([[0, full(2)]], { debug: true, lightCostOn: true })
    assert.ok(both.includes('0,0'))
    const last = both.ops.findLastIndex(o => o.name === 'fillText')
    assert.match(both.ops[last].args[0], /^light /)
  })
})

// The fog of war dims what is out of sight; in a dark dungeon the light pass's
// dark and the hero's light already do, so the fog goes there (the owner:
// "two systems doing the same thing"). Everywhere else it is as it was.
describe('Renderer.render: no sight fog where the light pass draws the dark', () => {
  // the 4 × 3 scene with (3, 0) explored and out of sight and (3, 2) only
  // guessed at; the fog rects drawn (the theme's black at 0.65)
  function fogRects(light) {
    const ctx = orderCtx()
    const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    const r = new Renderer(canvas, { weatherLayer: stubLayer() })
    r.viewW = 128; r.viewH = 96
    const state = scene(null, [], { light })
    state.map[0][3].visible = false
    Object.assign(state.map[2][3], { explored: false, visible: false, guessed: true })
    r.updateCamera(state.player, 0)
    r.render(state, null)
    return ctx.ops.filter(o => o.name === 'fillRect' && o.fs === 'rgba(0,0,0,0.65)').map(o => o.a)
  }
  const look = o => ({ dark: 0.4, ambient: [52, 56, 104], kind: 'dungeon', lights: [], fixtures: [], mode: 'full', t: 0, ...o })

  it('with no light look the fog is as it was: the cell out of sight and the guessed one', () => {
    const today = fogRects(null)
    assert.equal(today.length, 2, JSON.stringify(today))
    assert.deepEqual(today, [[Math.round(3 * 32 + 16), 0, 32, 32], [Math.round(3 * 32 + 16), 64, 32, 32]])
  })

  it('in a dark dungeon the cell out of sight is not fogged; the guessed one still is', () => {
    assert.deepEqual(fogRects(look()), [fogRects(null)[1]])
  })

  it('where the pass draws no dark of its own the fog stays: no dark, out of doors, indoors', () => {
    const today = fogRects(null)
    assert.deepEqual(fogRects(look({ dark: 0 })), today)
    assert.deepEqual(fogRects(look({ dark: 0, ambient: [0, 0, 0], kind: 'open' })), today)
    assert.deepEqual(fogRects(look({ dark: 0, ambient: [0, 0, 0], kind: 'interior' })), today)
  })
})

// What the dressing hung and laid that the light pass lit (state.light.fixtures,
// systems/light.js lightLook) is drawn again after the pass, where the tile
// layer drew it, so it glows in the dark.
describe('Renderer.render: the light-givers drawn again over the dark', () => {
  // the 4 × 3 scene (camera at -16, 0) drawn with a light layer that marks
  // where it ran; drawImage recorded with its numbers and the alpha it was drawn at
  const TORCH = { width: 16, height: 16 }, CANDLE = { width: 16, height: 16 }
  function fixtureFrame(light, { sprites = { in_torch: TORCH, in_candle: CANDLE }, entities = [] } = {}) {
    const ctx = orderCtx()
    ctx.globalAlpha = 1
    ctx.drawImage = (img, ...a) => ctx.ops.push({ name: 'drawImage', img, a, gco: ctx.globalCompositeOperation, alpha: ctx.globalAlpha })
    const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    const lightLayer = { draw: c => c.ops.push({ name: 'LIGHT' }) }
    const r = new Renderer(canvas, { weatherLayer: stubLayer(), lightLayer })
    r.viewW = 128; r.viewH = 96
    r.sprites = { ...r.sprites, ...sprites }
    const state = scene(null, entities, { light })
    r.updateCamera(state.player, 0)
    r.render(state, null)
    return ctx.ops
  }
  const look = (fixtures, t = 0) => ({ dark: 0.7, ambient: [52, 56, 104], kind: 'dungeon', lights: [], fixtures, mode: 'full', t })
  const draws = (ops, img) => ops.filter(o => o.name === 'drawImage' && o.img === img)
  const torch = (x, y, ph = 0) => ({ x, y, name: 'in_torch', hung: true, ph })

  it('a torch is drawn whole, exactly over its cell as the tile layer draws it, after the pass and before the fire’s flames', () => {
    const ops = fixtureFrame(look([torch(2, 0)]))
    const ds = draws(ops, TORCH)
    assert.equal(ds.length, 2, 'its head and handle, and its flame')
    const light = ops.findIndex(o => o.name === 'LIGHT'), flame = ops.findIndex(o => o.name === 'fillRect' && o.fs === '#ef4444')
    for (const d of ds) assert.ok(ops.indexOf(d) > light && ops.indexOf(d) < flame, 'after the pass, before the flames')
    // source rows 6-16 to the cell's rows 12-32, rows 0-6 to 0-12: together the 16 × 16 picture on the 32 × 32 cell
    const rects = ds.map(d => d.a).sort((a, b) => a[1] - b[1])
    assert.deepEqual(rects[0], [0, 0, 16, 6, 2 * 32 + 16, 0, 32, 12])
    assert.deepEqual(rects[1], [0, 6, 16, 10, 2 * 32 + 16, 12, 32, 20])
    assert.ok(!ops.some(o => o.name === 'scale'), 'never mirrored: a mirrored flame would leave the baked one showing beside it')
  })

  it('its flame flickers in two frames, by strength, over the same pixels', () => {
    // ph 0: the flicker 0.07 sin 9t + 0.04 sin 23t is 0 at t 0 and below 0 at t 0.4
    const flameAlpha = t => draws(fixtureFrame(look([torch(2, 0)], t)), TORCH).find(d => d.a[1] === 0).alpha
    assert.equal(flameAlpha(0), 1)
    assert.ok(flameAlpha(0.4) < 1 && flameAlpha(0.4) > 0.4, `${flameAlpha(0.4)}`)
    const handle = draws(fixtureFrame(look([torch(2, 0)], 0.4)), TORCH).find(d => d.a[1] === 6)
    assert.equal(handle.alpha, 1, 'the handle stays')
  })

  it('a candle or a crystal: its picture once over its cell; none under someone standing on it', () => {
    const candle = { x: 2, y: 2, name: 'in_candle', hung: false, ph: 0 }
    const [d] = draws(fixtureFrame(look([candle])), CANDLE)
    assert.deepEqual(d.a, [2 * 32 + 16, 64, 32, 32])
    // the hero stands on (1, 1): a candle there would be drawn over his feet
    assert.equal(draws(fixtureFrame(look([{ ...candle, x: 1, y: 1 }])), CANDLE).length, 0)
    assert.equal(draws(fixtureFrame(look([candle]), { entities: [{ type: 'monster', x: 2, y: 2, px: 80, py: 80, hp: 1, maxHp: 1 }] }), CANDLE).length, 0, 'nor under a foe')
  })

  it('none over somebody whose picture reaches into its cell: south of it, or pressed to the wall under it', () => {
    const candle = { x: 2, y: 1, name: 'in_candle', hung: false, ph: 0 }
    const foe = py => ({ type: 'monster', x: 2, y: 2, px: 80, py, hp: 1, maxHp: 1 })
    // in the middle of the cell south of it, he covers his own cell alone
    assert.equal(draws(fixtureFrame(look([candle]), { entities: [foe(80)] }), CANDLE).length, 1)
    assert.equal(draws(fixtureFrame(look([torch(2, 1)]), { entities: [foe(80)] }), TORCH).length, 2)
    // ten pixels north of that his head is in the cell above: a lying one and a hung one alike stay under him
    assert.equal(draws(fixtureFrame(look([candle]), { entities: [foe(70)] }), CANDLE).length, 0)
    assert.equal(draws(fixtureFrame(look([torch(2, 1)]), { entities: [foe(70)] }), TORCH).length, 0)
    // the hero in the middle of (1, 1): the torch on the face north of him is drawn
    assert.equal(draws(fixtureFrame(look([torch(1, 0)])), TORCH).length, 2)
    // a tomb's head is on the face north of its cell: a torch there is behind it
    assert.equal(draws(fixtureFrame(look([torch(3, 1)]), { entities: [{ type: 'tomb', x: 3, y: 2 }] }), TORCH).length, 0)
    assert.equal(draws(fixtureFrame(look([torch(3, 0)]), { entities: [{ type: 'tomb', x: 3, y: 2 }] }), TORCH).length, 2)
  })

  it('none when the light look is null (the pass off), or out of view, or with no picture', () => {
    assert.equal(draws(fixtureFrame(null), TORCH).length, 0)
    assert.equal(draws(fixtureFrame(look([torch(9, 0)])), TORCH).length, 0)
    assert.equal(fixtureFrame(look([torch(2, 0)]), { sprites: {} }).filter(o => o.name === 'drawImage' && o.img === undefined).length, 0)
  })
})

describe('drawEntity — the wand hand', () => {
  const psprites = { player_base: 'BASE', player_magic: 'MAGIC', player_ranged: 'RANGED',
                     weapon_sword: 'SWORD', weapon_frostwand: 'WAND', weapon_hunterbow: 'BOW' }
  const mage = over => ({ type: 'player', facing: 'east', walkPhase: 0, swayAmp: 0, attackMode: 'magic',
    weapon: { weaponType: 'sword' }, ranged: null, wand: null, ...over })

  it('carries the wand-hand wand in magic stance', () => {
    const ctx = swingCtx()
    drawEntity(ctx, mage({ wand: { weaponType: 'frostwand' } }), 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['MAGIC', 'WAND'])
  })

  it('is barehanded in magic stance with an empty wand hand', () => {
    const ctx = swingCtx()
    drawEntity(ctx, mage({ ranged: { weaponType: 'hunterbow', kind: 'bow' } }), 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['MAGIC'])
  })

  it('still carries the bow in ranged stance while a wand is in the other hand', () => {
    const ctx = swingCtx()
    drawEntity(ctx, mage({ attackMode: 'ranged', ranged: { weaponType: 'hunterbow', kind: 'bow' },
      wand: { weaponType: 'frostwand' } }), 0, 0, 32, psprites)
    assert.deepEqual(ctx.images, ['RANGED', 'BOW'])
  })
})

describe('Renderer.render — ranged and wand effect layers', () => {
  const NIGHT = { dark: 0.85, ambient: [40, 60, 120], fog: 0, t: 0, lights: [] }
  const night = () => ({ dayCycle: true, t: 0, fog: { cx: 1, cy: 1, radius: 2, cells: [] }, look: NIGHT })
  const rectOf = (ops, fs) => ops.find(o => o.name === 'fillRect' && o.fs === fs)
  const idx = (ops, pred) => ops.findIndex(pred)
  const crab = { type: 'crab', x: 2, y: 1 }
  const CRAB = { crab: 'CRAB' }
  const crabIdx = ops => idx(ops, o => o.name === 'drawImage' && o.img === 'CRAB')
  const washIdx = ops => idx(ops, o => o.name === 'fillRect' && o.gco === 'multiply')

  it('draws a sling stone as a 4x4 square', () => {
    const { ops } = renderScene(null, {
      projectiles: [{ px: 48, py: 48, dx: 1, dy: 0, shape: 'stone', color: '#a8a29e' }] })
    const r = rectOf(ops, '#a8a29e')
    assert.ok(r, 'stone drawn in its own colour')
    assert.deepEqual(r.a.slice(2), [4, 4])
  })

  it('draws a crossbow quarrel as a 3x8 dart along its travel axis', () => {
    const across = renderScene(null, {
      projectiles: [{ px: 48, py: 48, dx: 1, dy: 0, shape: 'quarrel', color: '#e5e7eb' }] })
    assert.deepEqual(rectOf(across.ops, '#e5e7eb').a.slice(2), [8, 3])
    const down = renderScene(null, {
      projectiles: [{ px: 48, py: 48, dx: 0, dy: 1, shape: 'quarrel', color: '#e5e7eb' }] })
    assert.deepEqual(rectOf(down.ops, '#e5e7eb').a.slice(2), [3, 8])
  })

  it("keeps a wand bolt a 4x4 square — only the crossbow's quarrel is a dart", () => {
    // spells.js tags every fireball tier shape:'bolt' too, so the dart must not
    // key on it: an orange stick where a fireball should be is the regression.
    const { ops } = renderScene(null, {
      projectiles: [{ px: 48, py: 48, dx: 1, dy: 0, shape: 'bolt', color: '#f97316' }] })
    assert.deepEqual(rectOf(ops, '#f97316').a.slice(2), [4, 4])
  })

  it('gives a spark a trail behind its 4x4 head', () => {
    const { ops } = renderScene(null, {
      projectiles: [{ px: 48, py: 48, dx: 1, dy: 0, shape: 'spark', color: '#22d3ee' }] })
    assert.deepEqual(rectOf(ops, '#22d3ee').a.slice(2), [4, 4])
    assert.ok(ops.some(o => o.name === 'lineTo'), 'trail stroked behind the head')
  })

  it('tints a frozen enemy and settles the filter afterwards', () => {
    const { ops, ctx } = renderScene(null, { entities: [{ ...crab, frozen: true }], sprites: CRAB })
    const draw = ops.find(o => o.name === 'drawImage' && o.img === 'CRAB')
    assert.match(draw.filter, /saturate\(0\.4\)/)
    assert.ok(rectOf(ops, '#bfdbfe'), 'pale-blue sheen over the frozen enemy')
    assert.equal(ctx.filter, 'none')
  })

  it('leaves an unfrozen enemy untinted', () => {
    const { ops } = renderScene(null, { entities: [crab], sprites: CRAB })
    assert.equal(ops.find(o => o.name === 'drawImage' && o.img === 'CRAB').filter, 'none')
    assert.equal(rectOf(ops, '#bfdbfe'), undefined)
  })

  it('scribbles bramble thorns under the entities', () => {
    const { ops } = renderScene(null, { entities: [crab], sprites: CRAB,
      zones: [{ kind: 'bramble', tiles: [{ x: 0, y: 0 }], age: 0, dur: 6 }] })
    const strokes = ops.filter(o => o.name === 'stroke')
    assert.equal(strokes.length, 3, 'three thorn strokes per cell')
    assert.ok(idx(ops, o => o.name === 'stroke') < crabIdx(ops), 'thorns under the entities')
  })

  it('fades a bramble patch out over its final second', () => {
    const zone = age => renderScene(null, { zones: [{ kind: 'bramble', tiles: [{ x: 0, y: 0 }], age, dur: 6 }] })
    const alphaAt = age => zone(age).ops.find(o => o.name === 'stroke').alpha
    assert.equal(alphaAt(0), 0.6)
    assert.ok(alphaAt(5.5) < 0.6 && alphaAt(5.5) > 0)
    assert.equal(alphaAt(6), 0)
  })

  it('crackles a sigil ring on a pending lightning mark, with the zones', () => {
    const { ops } = renderScene(null, { entities: [crab], sprites: CRAB,
      lightning: [{ x: 1, y: 1, t: 0.2, delay: 0.6 }] })
    const arc = idx(ops, o => o.name === 'arc')
    assert.ok(arc >= 0, 'sigil ring drawn')
    assert.ok(arc < crabIdx(ops), 'sigil under the entities')
  })

  it('lights the 3x3 and forks a bolt down after the night wash', () => {
    const { ops } = renderScene(night(), { strikes: [{ x: 1, y: 1, t: 0 }] })
    const lit = idx(ops, o => o.name === 'fillRect' && o.fs === '#e9d5ff')
    assert.ok(lit >= 0, 'struck cells lit')
    assert.ok(lit > washIdx(ops), 'the strike shows through the night wash')
    assert.ok(ops.some(o => o.name === 'lineTo'), 'jagged bolt stroked')
  })

  it('whites the screen out while state.flash runs, over the night wash', () => {
    const { ops } = renderScene(night(), { flash: 0.12 })
    const flash = idx(ops, o => o.name === 'fillRect' && String(o.fs).startsWith('rgba(255,255,255,'))
    assert.ok(flash >= 0, 'flash drawn')
    assert.ok(flash > washIdx(ops), 'flash after the night wash')
    assert.deepEqual(ops[flash].a, [0, 0, 128, 96], 'full screen')
  })

  it('draws no flash when state.flash is spent', () => {
    const { ops } = renderScene(night(), { flash: 0 })
    assert.equal(ops.some(o => o.name === 'fillRect' && String(o.fs).startsWith('rgba(255,255,255,')), false)
  })

  it('trails three fading silhouettes behind a blink', () => {
    const { ops } = renderScene(null, { sprites: { player_base: 'BASE' },
      blinkTrail: { from: { px: 16, py: 48 }, to: { px: 144, py: 48 }, t: 0.05 } })
    // scene()'s player stub has no `type`, so the only silhouettes here are
    // the ghosts — all faded, and fainter the closer they sit to the arrival.
    const draws = ops.filter(o => o.name === 'drawImage' && o.img === 'BASE')
    assert.equal(draws.length, 3)
    assert.ok(draws.every(o => o.alpha > 0 && o.alpha < 1))
    assert.ok(draws[0].alpha > draws[2].alpha)
  })
})

describe('the ranged/wand tiles (tools/make-ranged-tiles.mjs)', () => {
  // Cheap guard that the art the new roster names actually shipped: a wand or
  // bow whose PNG is missing renders as nothing at all in the hand, which is
  // easy to miss and hard to trace back to a rename.
  const NAMES = ['weapon_hunterbow', 'weapon_splitbow', 'weapon_crossbow', 'weapon_sling',
    'weapon_frostwand', 'weapon_bramblewand', 'weapon_blinkwand',
    'item_arrows', 'item_bolts', 'item_stones']

  for (const name of NAMES) it(`${name} is a registered 16x16 tile`, () => {
    assert.equal(SPRITES[name], name, 'registered in render/sprites.js')
    const file = new URL(`../renderer/assets/tiles/${name}.png`, import.meta.url).pathname
    const { width, height, pixels } = readPng(file)
    assert.equal(width, 16); assert.equal(height, 16)
    assert.ok(pixels.some((_, i) => i % 4 === 3 && pixels[i] === 255), 'has opaque pixels')
  })
})

// ── The mushroom trip ──────────────────────────────────────────────────────
// The rainbow washes over the finished world; the sprites drawn individually
// are looked up through a wheel of hue-rotated copies, while the chunk-baked
// tile layer keeps the plain ones — a chunk baked in rainbow would stay that
// colour long after the trip ended.

function stubTranceLayer() {
  const canvas = { id: 'TRANCE', width: 0, height: 0 }
  const layer = { canvas, ctx: orderCtx(), w: 32, h: 24, k: 0.25, resized: [],
    resize(w, h) { layer.resized.push([w, h]) } }
  return layer
}

function stubTileLayer() {
  const seen = []
  return { seen, draw(ctx, map, sprites, S, camX, camY, W, H, fogAlpha, hue = 0, sat = 1) {
    seen.push(sprites); seen.at(-1).__trip = { hue, sat }
  } }
}

function stubHueWheel() {
  const asked = []
  let frames = 0
  return { asked, built: 0, get frames() { return frames },
    beginFrame() { frames++ }, clear() {},
    variant(key, img, hue) { asked.push({ key, hue }); return { id: `HUE:${key}` } } }
}

function renderTrip(fx, { entities = [], sprites = {}, player = {} } = {}) {
  const ctx = orderCtx()
  const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
  const tranceLayer = stubTranceLayer(), tileLayer = stubTileLayer(), hueWheel = stubHueWheel()
  const r = new Renderer(canvas, { weatherLayer: stubLayer(), tranceLayer, tileLayer, hueWheel })
  r.viewW = 128; r.viewH = 96
  r.sprites = { ...r.sprites, ...sprites }
  const state = scene(null, entities)
  Object.assign(state.player, player)
  r.updateCamera(state.player, 0)
  r.render(state, fx)
  return { ops: ctx.ops, ctx, tranceLayer, tileLayer, hueWheel, renderer: r }
}

const noTrip = { wobbleX: 0, wobbleY: 0, blur: 0, greenAlpha: 0, tintAlpha: 0, wash: 0,
  level: 0, colour: 0, rainbow: { alpha: 0, blobs: [] }, lift: 0, wizards: [], glyphs: [] }
const tripping = {
  ...noTrip, tintAlpha: 0.18, level: 1, colour: 1,
  rainbow: { alpha: 1, blobs: [{ x: 0.5, y: 0.5, r: 0.3, hue: 200 }] },
}

describe('Renderer.render — the trip', () => {
  const feedbackIdx = ops => ops.findIndex(o => o.name === 'fillText' || o.name === 'strokeText' || o.name === 'font')

  it('leaves the frame alone when nobody has eaten a mushroom', () => {
    const { ops, tileLayer } = renderTrip(noTrip)
    assert.equal(ops.some(o => o.name === 'drawImage' && o.img.id === 'TRANCE'), false)
    assert.deepEqual(tileLayer.seen[0].__trip, { hue: 0, sat: 1 }, 'the world keeps its own colours')
  })

  it('turns the world with the trip clock and saturates it with the colour ramp', () => {
    const trip = (colour, tranceHue) => renderTrip(
      { ...tripping, level: 1, colour, rainbow: { alpha: colour, blobs: [] } },
      { player: { tranceHue } }).tileLayer.seen[0].__trip
    assert.ok(trip(0.5, 3).hue > trip(0.5, 0.2).hue, 'further round the wheel as the clock runs')
    assert.equal(trip(0.5, 0).hue, 0, 'the world starts in its own colours')
    assert.ok(trip(1, 1).sat > trip(0.1, 1).sat, 'and takes more colour as the ramp climbs')
  })

  it('leaves the world its own colours while only the sway has arrived', () => {
    const { tileLayer, hueWheel } = renderTrip(
      { ...tripping, level: 0.4, colour: 0, tintAlpha: 0, rainbow: { alpha: 0, blobs: [] } },
      { entities: [{ type: 'crab', x: 2, y: 1 }],
        sprites: { crab: { width: 32, height: 32, id: 'CRAB' } }, player: { tranceHue: 3 } })
    assert.deepEqual(tileLayer.seen[0].__trip, { hue: 0, sat: 1 }, 'the ground is untouched')
    assert.equal(hueWheel.asked.length, 0, 'and no sprite is asked for a colour')
  })

  it('blits the rainbow over the world, under the speech bubbles', () => {
    const { ops } = renderTrip(tripping)
    const blit = ops.findIndex(o => o.name === 'drawImage' && o.img.id === 'TRANCE')
    assert.ok(blit >= 0, 'rainbow reaches the frame')
    assert.ok(blit < feedbackIdx(ops), 'text stays readable above it')
  })

  it('recolours the sprites drawn one by one but not the baked tile layer', () => {
    const crab = { type: 'crab', x: 2, y: 1 }
    const { ops, tileLayer, hueWheel } = renderTrip(tripping, {
      entities: [crab], sprites: { crab: { width: 32, height: 32, id: 'CRAB' } },
      player: { tranceHue: 3 },
    })
    assert.equal(tileLayer.seen[0].crab.id, 'CRAB', 'the tile layer bakes plain sprites')
    assert.ok(tileLayer.seen[0].__trip.hue > 0, 'but is asked to blit them recoloured')
    assert.ok(ops.some(o => o.name === 'drawImage' && o.img?.id === 'HUE:crab'), 'the crab is recoloured')
    assert.equal(hueWheel.frames, 1, 'the per-frame build budget is reset once a frame')
  })

  it('gives two kinds of thing different colours at the same moment', () => {
    const img = { width: 32, height: 32 }
    const { hueWheel } = renderTrip(tripping, {
      entities: [{ type: 'crab', x: 2, y: 1 }, { type: 'monster', variant: 'weak', x: 0, y: 1 }],
      sprites: { crab: { ...img, id: 'CRAB' }, monster_weak: { ...img, id: 'MONSTER' } },
      player: { tranceHue: 3 },
    })
    const hueOf = key => hueWheel.asked.find(a => a.key === key)?.hue
    assert.ok(hueOf('crab') !== undefined && hueOf('monster_weak') !== undefined, 'both asked for a colour')
    assert.notEqual(hueOf('crab'), hueOf('monster_weak'))
  })

  it('hands the sprites back untouched once the trip is over', () => {
    const crab = { type: 'crab', x: 2, y: 1 }
    const { ops } = renderTrip(noTrip, {
      entities: [crab], sprites: { crab: { width: 32, height: 32, id: 'CRAB' } },
    })
    assert.ok(ops.some(o => o.name === 'drawImage' && o.img?.id === 'CRAB'), 'plain crab again')
  })

  it('holds a sprite in its own colour until the trip clock has run', () => {
    const img = { width: 32, height: 32 }
    const hueAt = tranceHue => {
      const { hueWheel } = renderTrip(tripping,
        { entities: [{ type: 'crab', x: 2, y: 1 }], sprites: { crab: { ...img, id: 'CRAB' } },
          player: { tranceHue } })
      return hueWheel.asked.find(a => a.key === 'crab').hue
    }
    assert.equal(hueAt(0), 0, 'its own colour before the clock has run')
    assert.ok(hueAt(3) > 30, 'right round the wheel once it has')
  })

  it('washes the whole frame out while the call carries the player', () => {
    const { ops } = renderTrip({ ...noTrip, wash: 1 })
    const fill = ops.find(o => o.name === 'fillRect' && o.a?.[2] === 128 && o.a?.[3] === 96 && o.alpha === 1 && o.fs === '#eafff0')
    assert.ok(fill, 'the view is covered')
  })

  it('settles the context after the trip is painted', () => {
    const { ctx } = renderTrip({ ...tripping, wash: 0.5 })
    assert.equal(ctx.globalCompositeOperation, 'source-over')
    assert.equal(ctx.globalAlpha, 1)
    assert.equal(ctx.filter, 'none')
  })

  it('resizes the trance layer with the view', () => {
    const ctx = orderCtx()
    const canvas = { width: 0, height: 0, offsetWidth: 200, offsetHeight: 100, getContext: () => ctx }
    const tranceLayer = stubTranceLayer()
    const r = new Renderer(canvas, { weatherLayer: stubLayer(), tranceLayer })
    r.resize()
    assert.deepEqual(tranceLayer.resized.at(-1), [200, 100])
  })
})

describe('a bound hero', () => {
  function heroCtx() {
    const ops = []
    let filter = 'none', alpha = 1, fs = ''
    const stack = []
    const base = {
      ops,
      drawImage: (img, x, y) => ops.push({ name: 'drawImage', img, x, y, filter, alpha }),
      fillRect: (...a) => ops.push({ name: 'fillRect', a, fs }),
      arc: (...a) => ops.push({ name: 'arc', a }),
      ellipse: (...a) => ops.push({ name: 'ellipse', a }),
      translate: (x, y) => ops.push({ name: 'translate', x, y }),
      save: () => stack.push({ filter, alpha, fs }),
      restore: () => { ({ filter, alpha, fs } = stack.pop()) },
      get filter() { return filter }, set filter(v) { filter = v },
      get globalAlpha() { return alpha }, set globalAlpha(v) { alpha = v },
      get fillStyle() { return fs }, set fillStyle(v) { fs = v },
    }
    return new Proxy(base, { get(t, p, r) { return p in t ? Reflect.get(t, p, r) : () => {} } })
  }
  const hero = over => ({ type: 'player', x: 1, y: 1, px: 48, py: 48, facing: 'south', invulnTimer: 0,
    hp: 5, maxHp: 5, attackMode: 'melee', ...over })
  const SPR = { player_base: 'PLAYER' }
  const sprite = ctx => ctx.ops.find(o => o.name === 'drawImage' && o.img === 'PLAYER')

  it('is drawn icy while frozen, the way a frozen enemy is', () => {
    const ctx = heroCtx()
    drawHero(ctx, hero({ ice: { t: 1, dur: 1.5 } }), SPR, 0, 0, 32)
    assert.match(sprite(ctx).filter, /saturate\(0\.4\)/)
    assert.ok(ctx.ops.some(o => o.name === 'fillRect' && o.fs === '#bfdbfe'), 'pale-blue sheen')
    assert.equal(ctx.filter, 'none')
  })

  it('is drawn plainly once the ice is gone', () => {
    const ctx = heroCtx()
    drawHero(ctx, hero(), SPR, 0, 0, 32)
    assert.equal(sprite(ctx).filter, 'none')
    assert.ok(!ctx.ops.some(o => o.name === 'fillRect' && o.fs === '#bfdbfe'))
  })

  it('shakes side to side with each struggle in a grip', () => {
    // the sprite is placed by the translate before it
    const at = held => {
      const c = heroCtx(); drawHero(c, hero({ held }), SPR, 0, 0, 32)
      return c.ops.slice(0, c.ops.indexOf(sprite(c))).filter(o => o.name === 'translate').at(-1).x
    }
    const still = at({ presses: 1, jolt: 0, side: 1 })
    assert.ok(at({ presses: 1, jolt: 1, side: 1 }) > still)
    assert.ok(at({ presses: 1, jolt: 1, side: -1 }) < still)
  })

  it('a fainted hero is drawn lying', () => {
    const rots = h => {
      const c = heroCtx(); const r = []
      const p = new Proxy(c, { get: (t, k) => k === 'rotate' ? a => r.push(a) : Reflect.get(t, k) })
      drawHero(p, hero(h), SPR, 0, 0, 32)
      return r
    }
    assert.ok(!rots({}).some(a => Math.abs(a) === Math.PI / 2))
    assert.ok(rots({ fainted: true, hp: 0 }).some(a => Math.abs(a) === Math.PI / 2))
  })

  it('a fainted hero lies faded, holding nothing, with no swing, wind-up ring or Ward drawn', () => {
    const SW = { ...SPR, weapon_longsword: 'SWORD' }
    const sword = { type: 'weapon', weaponType: 'longsword' }
    // mid-swing with a wind-up ring and a Ward of two blows: the arc and the sword, the ring, the shell
    const busy = { weapon: sword, attackTimer: 0.15, attackDuration: 0.22, attackStyle: 'arc', attackFacing: 'south', charging: { t: 0.5 }, shell: { hits: 2, t: 3 } }
    const ops = over => { const c = heroCtx(); drawHero(c, hero(over), SW, 0, 0, 32); return c.ops }
    const has = (list, name, img) => list.some(o => o.name === name && (img === undefined || o.img === img))
    const up = ops(busy)
    assert.ok(has(up, 'drawImage', 'SWORD'), 'standing: the swung sword')
    assert.ok(has(up, 'arc'), 'standing: the swing\'s trail and the wind-up ring')
    assert.ok(has(up, 'ellipse'), 'standing: the Ward')
    assert.ok(has(ops({ weapon: sword }), 'drawImage', 'SWORD'), 'standing idle: the sword in the hand')
    for (const [label, over] of [['busy', busy], ['idle', { weapon: sword }]]) {
      const down = ops({ ...over, fainted: true, hp: 0 })
      assert.ok(!has(down, 'drawImage', 'SWORD'), `${label}: no sword, held or swung`)
      assert.ok(!has(down, 'arc'), `${label}: no swing arc and no wind-up ring`)
      assert.ok(!has(down, 'ellipse'), `${label}: no Ward`)
      assert.equal(down.find(o => o.name === 'drawImage' && o.img === 'PLAYER')?.alpha, 0.6, `${label}: the body faded to 0.6`)
    }
  })

  it('a monster’s effects are drawn over the hero', async () => {
    clearMonsters()
    const rig = { RIG_ID: 'r', PARAM_SCHEMA: [], drawMonster: () => {} }
    const drawFx = ctx => { ctx.fillStyle = '#123456'; ctx.fillRect(0, 0, 4, 4) }
    await registerMonsters([{ name: 'fxbeast', rig: 'r', hooks: true }],
      { loadRig: async () => rig, loadHooks: async () => ({ drawFx }), warn: () => {} })
    const { ops } = renderScene(null, { entities: [{ type: 'fxbeast', x: 2, y: 1, px: 80, py: 48, hp: 3 }],
      sprites: { player_base: 'PLAYER' }, player: hero() })
    clearMonsters()
    const heroAt = ops.findIndex(o => o.name === 'drawImage' && o.img === 'PLAYER')
    const fxAt = ops.findIndex(o => o.name === 'fillRect' && o.fs === '#123456')
    assert.ok(heroAt >= 0 && fxAt > heroAt, `fx ${fxAt} after hero ${heroAt}`)
  })
})

// Health bars: a tile-sized enemy's bar sits just above its tile; a tall rig
// that names its drawnTop (monsteri, 3 tiles of drawing above its feet) gets
// its bar above that head instead of across its belly.
describe('drawHealthBars', () => {
  const S = 32
  const at = (type, x, y) => ({ type, x, y, px: x * S + 16, py: y * S + 16, hp: 2, maxHp: 4, inCombat: true })
  function bars(e) {
    const rects = []
    const ctx = { set fillStyle(_v) {}, get fillStyle() { return '' }, fillRect: (x, y, w, h) => rects.push({ x, y, w, h }) }
    const map = createMap(12, 12)
    map[e.y][e.x].visible = true
    drawHealthBars(ctx, [e], map, 0, 0, S, { entities: [e] })
    return rects
  }

  it('keeps a tile-sized enemy’s bar just above its tile', () => {
    const e = at('guard', 3, 3)
    const [bg, fill] = bars(e)
    assert.equal(bg.y, e.py - S / 2 - 7)
    assert.equal(fill.w, S / 2)
  })

  it('puts a tall monster’s bar above the head its rig names', async () => {
    clearMonsters()
    const def = JSON.parse(readFileSync('renderer/data/monsters/monsteri.json', 'utf8'))
    await registerMonsters([def], { loadHooks: async () => ({}), warn: () => {} })
    try {
      const { drawnTop, PARAM_SCHEMA } = await import('../renderer/render/monster-rigs/monsteri.js')
      const params = Object.fromEntries(PARAM_SCHEMA.map(p => [p.key, def.params[p.key] ?? p.default]))
      const e = at('monsteri', 5, 8)
      const [bg] = bars(e)
      assert.ok(bg.y + bg.h <= e.py + drawnTop(params, S), `bar bottom ${bg.y + bg.h} above the head at ${e.py + drawnTop(params, S)}`)
      assert.ok(bg.y >= e.py + drawnTop(params, S) - 12, 'not floating far above it')
      assert.equal(bg.x, e.px - S / 2, 'still centred over the monster')
    } finally { clearMonsters() }
  })

  it('a champion\'s bar shows out of a fight, 1.5 tiles wide and centred, with its rim', () => {
    const e = { ...at('guard', 3, 3), inCombat: false, champion: true }
    const rects = []
    const fills = []
    let fs = ''
    const ctx = { set fillStyle(v) { fs = v }, get fillStyle() { return fs }, fillRect: (x, y, w, h) => { rects.push({ x, y, w, h }); fills.push(fs) } }
    const map = createMap(12, 12)
    map[e.y][e.x].visible = true
    drawHealthBars(ctx, [e], map, 0, 0, S, { entities: [e] })
    assert.equal(rects.length, 3)
    const [rim, bg, fill] = rects
    assert.equal(bg.w, S * 1.5)
    assert.equal(bg.x + bg.w / 2, e.px, 'centred over it')
    assert.equal(fills[0], '#8a6a1c')
    assert.ok(rim.x === bg.x - 1 && rim.w === bg.w + 2 && rim.y === bg.y - 1 && rim.h === bg.h + 2)
    assert.equal(fill.w, bg.w / 2)
    assert.ok(bg.y + bg.h <= e.py + S / 2 - S * 1.4, 'above the head as drawn, 1.4 tiles up from its feet')
    assert.equal(bars({ ...at('guard', 3, 3), inCombat: false }).length, 0, 'an ordinary one out of a fight has none')
  })

  it('draws none over one of a tribe at peace, whatever an old fight left on it', () => {
    assert.equal(bars({ ...at('guard', 3, 3), peaceful: true }).length, 0)
    assert.equal(bars({ ...at('guard', 3, 3), peaceful: false }).length, 2)
  })
})

// The coven's hex (systems/hex.js): a frog where the hero stood.
describe('the hexed hero', () => {
  function frogCtx() {
    const ops = []
    let fs = '', alpha = 1
    const base = {
      ops,
      drawImage: img => ops.push({ name: 'drawImage', img }),
      fillRect: (x, y, w, h) => ops.push({ name: 'fillRect', x, y, w, h, fs }),
      scale: (x, y) => ops.push({ name: 'scale', x, y }),
      translate: (x, y) => ops.push({ name: 'translate', x, y }),
      arc: (...a) => ops.push({ name: 'arc', a }),
      get fillStyle() { return fs }, set fillStyle(v) { fs = v },
      get globalAlpha() { return alpha }, set globalAlpha(v) { alpha = v },
    }
    return new Proxy(base, { get(t, p, r) { return p in t ? Reflect.get(t, p, r) : () => {} } })
  }
  const SPR = { player_base: 'PLAYER', weapon_sword: 'SWORD', weapon_buckler: 'SHIELD' }
  const hero = (over = {}) => ({ type: 'player', x: 1, y: 1, px: 48, py: 48, facing: 'east', invulnTimer: 0, hp: 5, maxHp: 5,
    attackMode: 'melee', walkPhase: 0, swayAmp: 0, weapon: { weaponType: 'sword' },
    gear: { melee: { off: { kind: 'shield', weaponType: 'buckler' }, garb: null } }, ...over })
  const images = ctx => ctx.ops.filter(o => o.name === 'drawImage').map(o => o.img)
  const greens = ctx => ctx.ops.filter(o => o.name === 'fillRect' && o.fs === '#63c048')

  it('is drawn as himself, with what he holds, until he is hexed', () => {
    const ctx = frogCtx()
    drawEntity(ctx, hero(), 32, 32, 32, SPR)
    assert.deepEqual(images(ctx), ['PLAYER', 'SWORD', 'SHIELD'])
    assert.equal(greens(ctx).length, 0)
  })

  it('a frog is drawn in code in his place: no hero sprite, and nothing in its hands', () => {
    const ctx = frogCtx()
    drawEntity(ctx, hero({ hex: { t: 3, dur: 4 } }), 32, 32, 32, SPR)
    assert.deepEqual(images(ctx), [])
    assert.ok(greens(ctx).length >= 3, 'a green body')
    // small: every rect within the tile it stands on
    const feet = ctx.ops.find(o => o.name === 'translate')
    for (const r of ctx.ops.filter(o => o.name === 'fillRect')) {
      assert.ok(Math.abs(r.x) <= 16 && Math.abs(r.x + r.w) <= 20, `x ${r.x}..${r.x + r.w}`)
      assert.ok(feet.y + r.y >= 32 && feet.y + r.y + r.h <= 64 + 1, `y ${feet.y + r.y}`)
    }
  })

  it('looks the way he faces: mirrored for west', () => {
    const flipOf = facing => {
      const ctx = frogCtx()
      drawEntity(ctx, hero({ hex: { t: 3, dur: 4 }, facing }), 32, 32, 32, SPR)
      return ctx.ops.find(o => o.name === 'scale').x
    }
    assert.equal(flipOf('east'), 1)
    assert.equal(flipOf('west'), -1)
    assert.equal(flipOf('south'), 1)
  })

  it('hops while he moves: off the ground at mid-stride, down again when he stands', () => {
    const liftOf = over => {
      const ctx = frogCtx()
      drawFrog(ctx, hero({ hex: { t: 3, dur: 4 }, ...over }), 32, 32, 32)
      return ctx.ops.filter(o => o.name === 'translate').at(-1).y
    }
    assert.equal(liftOf({ walkPhase: 0, swayAmp: 0 }), 0)
    assert.equal(liftOf({ walkPhase: Math.PI / 2, swayAmp: 0 }), 0, 'standing still mid-stride: no hop')
    assert.ok(liftOf({ walkPhase: Math.PI / 2, swayAmp: 1 }) < -3)
    assert.equal(liftOf({ walkPhase: Math.PI, swayAmp: 1 }), 0)
  })

  it('swings nothing and winds up nothing, even with a swing or a charge left on him', () => {
    const ctx = frogCtx()
    drawHero(ctx, hero({ hex: { t: 3, dur: 4 }, attackTimer: 0.1, attackDuration: 0.2, attackStyle: 'arc', attackFacing: 'east',
      charging: { t: 0.5 } }), SPR, 0, 0, 32)
    assert.deepEqual(images(ctx), [])
    assert.equal(ctx.ops.filter(o => o.name === 'arc').length, 0)
  })

  it('flickers through his i-frames as he would', () => {
    const ctx = frogCtx()
    drawHero(ctx, hero({ hex: { t: 3, dur: 4 }, invulnTimer: 0.07 }), SPR, 0, 0, 32)
    assert.equal(greens(ctx).length, 0)
  })
})

// A ware's price (systems/trade.js), drawn over it.
describe('drawPriceTags', () => {
  const S = 32
  function tagCtx() {
    const ops = []
    let fs = '', alpha = 1
    const stack = []
    const base = {
      ops,
      drawImage: (img, x, y, w, h) => ops.push({ name: 'drawImage', img, x, y, w, h, alpha }),
      fillRect: (x, y, w, h) => ops.push({ name: 'fillRect', x, y, w, h, fs, alpha }),
      fillText: (text, x, y) => ops.push({ name: 'fillText', text, x, y, fs, alpha }),
      save: () => stack.push({ fs, alpha }),
      restore: () => { ({ fs, alpha } = stack.pop()) },
      get fillStyle() { return fs }, set fillStyle(v) { fs = v },
      get globalAlpha() { return alpha }, set globalAlpha(v) { alpha = v },
    }
    return new Proxy(base, { get(t, p, r) { return p in t ? Reflect.get(t, p, r) : () => {} } })
  }
  const SPR = { item_meat_cooked: 'COOKED', item_lumber: 'LUMBER', ow_mushroom: 'SHROOM', potion: 'POTION' }
  const ware = (x, y, price, over = {}) => ({ type: 'floating_item', contents: { type: 'potion', amount: 4 }, price, tribe: 'norpat',
    x, y, px: x * S + 16, py: y * S + 16, progress: 1, ...over })
  const scene = (entities, state = {}) => {
    const map = createMap(12, 12)
    for (const e of entities) map[e.y][e.x].visible = true
    const ctx = tagCtx()
    drawPriceTags(ctx, entities, map, 0, 0, S, SPR, { player: { inventory: [] }, ...state })
    return ctx.ops
  }

  it('shows the icon the sack shows for the price, and the count, above the ware', () => {
    const w = ware(4, 5, { item: 'cooked_meat', count: 2 })
    const ops = scene([w])
    const icon = ops.find(o => o.name === 'drawImage')
    assert.equal(icon.img, 'COOKED')
    assert.ok(icon.w <= 16 && icon.h <= 16, 'small')
    const text = ops.find(o => o.name === 'fillText')
    assert.equal(text.text, '×2')
    assert.ok(icon.y + icon.h <= w.py - S / 2, 'over the ware, not on it')
    assert.ok(icon.x >= w.px - S && text.x <= w.px + S, 'centred on it')
  })

  it('takes each price\'s own icon', () => {
    const ops = scene([ware(2, 2, { item: 'lumber', count: 3 }), ware(4, 2, { item: 'mushroom', count: 1 })])
    assert.deepEqual(ops.filter(o => o.name === 'drawImage').map(o => o.img), ['LUMBER', 'SHROOM'])
    assert.deepEqual(ops.filter(o => o.name === 'fillText').map(o => o.text), ['×3', '×1'])
  })

  it('draws none over a thing with no price, or over a ware out of sight', () => {
    const plain = { type: 'floating_item', contents: { type: 'potion' }, x: 2, y: 2, px: 80, py: 80, progress: 1 }
    assert.equal(scene([plain]).length, 0)
    const map = createMap(12, 12)
    const ctx = tagCtx()
    drawPriceTags(ctx, [ware(4, 5, { item: 'lumber', count: 1 })], map, 0, 0, S, SPR, {})
    assert.equal(ctx.ops.length, 0)
  })

  it('the count is red while the hero is short of the price, and pale once he carries it', () => {
    const price = { item: 'cooked_meat', count: 2 }
    const colour = inventory => scene([ware(4, 5, price)], { player: { inventory } }).find(o => o.name === 'fillText').fs
    const short = colour([{ kind: 'cooked_meat', stackable: true, count: 1 }])
    const has = colour([{ kind: 'cooked_meat', stackable: true, count: 2 }])
    assert.notEqual(short, has)
    assert.equal(short, '#f87171')
  })

  it('is faint while its tribe holds a grudge', () => {
    const alphaOf = state => scene([ware(4, 5, { item: 'lumber', count: 1 })], state).find(o => o.name === 'drawImage').alpha
    assert.equal(alphaOf({}), 1)
    assert.ok(alphaOf({ tribeWrath: { norpat: 100 } }) < 0.5)
    assert.equal(alphaOf({ tribeWrath: { norpat: 0 } }), 1)
  })
})

describe('Renderer.render: a follower is clipped by his own cell', () => {
  it('asks clipBehind about the follower\'s tile, and he is clipped on his own wall face while the plain-cell lead is not', async () => {
    const { makeParty, joinMember } = await import('../renderer/systems/party.js')
    const map = createMap(4, 3)
    for (const row of map) for (const c of row) { c.tile = TILE.FLOOR; c.explored = true; c.visible = true }
    map[1][2].over = true          // the follower's cell, a wall's face south of him
    map[2][2].tile = TILE.WALL
    const ctx = orderCtx()
    const canvas = { width: 128, height: 96, offsetWidth: 128, offsetHeight: 96, getContext: () => ctx }
    const r = new Renderer(canvas, { weatherLayer: stubLayer() })
    r.viewW = 128; r.viewH = 96
    const state = { ...scene(null, []), map }
    state.player = { ...state.player, x: 1, y: 1, hp: 5, maxHp: 5 }
    state.party = makeParty(state.player)
    const archer = joinMember(state, 'ranged')
    archer.x = 2; archer.y = 1; archer.px = 80; archer.py = 48
    const asked = [], real = r.clipBehind.bind(r)
    r.clipBehind = (m, x, y) => { const b = real(m, x, y); asked.push([x, y, b]); return b }
    r.updateCamera(state.player, 0)
    r.render(state, null)
    assert.deepEqual(asked.filter(a => a[0] === 2 && a[1] === 1), [[2, 1, true]], 'the follower is clipped at his own cell')
    assert.deepEqual(asked.filter(a => a[0] === 1 && a[1] === 1), [[1, 1, false]], 'the lead on a plain cell is not')
    const rects = ctx.ops.filter(o => o.name === 'rect').map(o => o.args)
    assert.ok(rects.some(a => a[3] > 0 && a[1] < -1e4 && a[1] + a[3] === Math.round(2 * 32 - r.camY)), 'cut at the wall face\'s top edge')
  })
})

describe('behind a dungeon wall', () => {
  const grid = () => { const map = createMap(5, 4); for (const row of map) for (const c of row) { c.tile = TILE.FLOOR; c.explored = true; c.visible = true } return map }
  const rendererOn = ctx => { const r = new Renderer({ width: 160, height: 128, offsetWidth: 160, offsetHeight: 128, getContext: () => ctx }, { weatherLayer: stubLayer() }); r.camX = 0; r.camY = 0; return r }

  it('north of a wall that stays shut the feet are cut at its edge, and at no other side', () => {
    const map = grid()
    map[1][2].footBehind = 1
    map[2][2].tile = TILE.WALL
    map[1][1].tile = TILE.WALL        // a wall beside him is no reason to cut him there
    const ctx = orderCtx(), r = rendererOn(ctx)
    assert.equal(r.clipBehind(map, 2, 1), true)
    const [l, t, w, h] = ctx.ops.find(o => o.name === 'rect').args
    assert.ok(l < -1e4 && t < -1e4 && w > 1e4, 'open west, north and east')
    assert.equal(t + h, 2 * r.S, 'cut at the wall\'s top edge')
    assert.equal(r.clipBehind(map, 3, 1), false, 'a plain cell is not cut')
  })

  it('nobody is cut at a solid tile that has a picture of its own', () => {
    const map = grid()
    map[1][2].over = true
    map[2][2].tile = TILE.WALL
    const r = rendererOn(orderCtx())
    assert.ok(r.behindBox(map, 2, 1), 'a wall\'s face cuts him, as today')
    map[2][2].lies = 'mn_keep_g_1_1'
    assert.equal(r.behindBox(map, 2, 1), null, 'a square of a big picture says itself what is over him')
  })

  it('a member seen through a top is seen whole: what the wall behind cut of him is drawn again, as faint as the top is open', () => {
    const map = grid()
    map[1][2].over = true
    map[2][2].tile = TILE.WALL
    const ops = []
    const ctx = { globalAlpha: 1, save: () => ops.push(['save', ctx.globalAlpha]), restore: () => { ops.push(['restore']); ctx.globalAlpha = 1 }, beginPath() {}, rect: (...a) => ops.push(['rect', ...a]), clip: rule => ops.push(['clip', rule]) }
    const r = rendererOn(new Proxy(ctx, { get: (t, p) => (p in t ? t[p] : () => {}), set: (t, p, v) => { t[p] = v; return true } }))
    let drawn = []
    const draw = () => drawn.push(r.ctx.globalAlpha)
    r.drawCutAway(map, { x: 2, y: 1 }, draw)
    assert.deepEqual(drawn, [], 'a solid top: nothing more of him is drawn')
    r._see = new Map([[1 * 65536 + 2, 0.4]])
    r.drawCutAway(map, { x: 2, y: 1 }, draw)
    assert.equal(drawn.length, 1)
    assert.ok(Math.abs(drawn[0] - 0.6) < 1e-9, `at 1 - 0.4: ${drawn[0]}`)
    assert.deepEqual(ops.find(o => o[0] === 'clip'), ['clip', 'evenodd'], 'outside the box clipBehind kept')
    const inner = ops.filter(o => o[0] === 'rect')[1]
    assert.equal(inner[2] + inner[4], 2 * r.S, 'the box ends at the wall\'s top edge')
    assert.equal(r.ctx.globalAlpha, 1)
    // on a plain cell, or a cell whose top is open but cuts nothing of him: nothing
    drawn = []
    r._see.set(1 * 65536 + 3, 0.4)
    map[1][3].over = true
    r.drawCutAway(map, { x: 3, y: 1 }, draw)
    r.drawCutAway(map, { x: 1, y: 1 }, draw)
    assert.deepEqual(drawn, [])
  })

  it('a depth\'s tint is laid on what is walked under too: one fill for each run of seen tops', async () => {
    const { tintOver } = await import('../renderer/render/canvas.js')
    const map = grid()
    for (const x of [1, 2, 4]) map[2][x].over = true
    map[3][0].over = true
    map[3][0].explored = false         // never seen: nothing is drawn there, so nothing is tinted
    const fills = []
    const ctx = { fillStyle: '', fillRect: (...a) => fills.push([ctx.fillStyle, ...a]) }
    tintOver(ctx, map, 'rgba(60,10,0,0.35)', 32, 0, 0, 160, 128)
    assert.deepEqual(fills, [['rgba(60,10,0,0.35)', 32, 64, 64, 32], ['rgba(60,10,0,0.35)', 128, 64, 32, 32]])
  })
})

describe('a captive', () => {
  it('is drawn as a bound figure: the Archer\'s sprite and three rope strokes', () => {
    const ops = []
    const base = {
      drawImage: (img) => ops.push({ name: 'drawImage', img }),
      stroke: () => ops.push({ name: 'stroke', style: ss }),
    }
    let ss = ''
    const ctx = new Proxy(base, { get(t, p, r) { return p in t ? Reflect.get(t, p, r) : () => {} }, set(t, p, v) { if (p === 'strokeStyle') ss = v; return true } })
    drawEntity(ctx, { type: 'captive', x: 1, y: 1, px: 48, py: 48 }, 32, 32, 32, { player_ranged: 'PLAYER', player_base: 'PLAYER' })
    assert.ok(ops.some(o => o.name === 'drawImage' && o.img === 'PLAYER'))
    // a light rope that shows on any floor, three turns
    assert.equal(ops.filter(o => o.name === 'stroke' && o.style === '#e8d9a8').length, 3)
  })

  it('sits: the figure is squashed from the feet, and each turn of rope lies over a wider dark outline', () => {
    const ops = []
    let ss = '', lw = 1
    const base = {
      drawImage: (img) => ops.push({ name: 'drawImage', img }),
      stroke: () => ops.push({ name: 'stroke', style: ss, width: lw }),
      translate: (x, y) => ops.push({ name: 'translate', x, y }),
      scale: (x, y) => ops.push({ name: 'scale', x, y }),
    }
    const ctx = new Proxy(base, { get(t, p, r) { return p in t ? Reflect.get(t, p, r) : () => {} },
      set(t, p, v) { if (p === 'strokeStyle') ss = v; if (p === 'lineWidth') lw = v; return true } })
    drawEntity(ctx, { type: 'captive', x: 1, y: 1, px: 48, py: 48 }, 32, 32, 32, { player_ranged: 'PLAYER', player_base: 'PLAYER' })
    const fig = ops.findIndex(o => o.name === 'drawImage' && o.img === 'PLAYER')
    // the squash: a pivot on the tile's foot line (y 32 + 32), then a vertical scale below 1
    const sq = ops.findIndex(o => o.name === 'scale' && o.x === 1 && o.y > 0 && o.y < 1)
    assert.ok(sq >= 0 && sq < fig, `a squash (at ${sq}) before the figure (at ${fig})`)
    assert.ok(ops.slice(0, sq).some(o => o.name === 'translate' && o.y === 64), 'pivoted on the foot line')
    const edge = ops.filter(o => o.name === 'stroke' && o.style === '#3b2a1a')
    const rope = ops.filter(o => o.name === 'stroke' && o.style === '#e8d9a8')
    assert.equal(edge.length, 3)
    assert.equal(rope.length, 3)
    assert.ok(edge.every(e => rope.every(r => e.width === r.width + 2)), 'the outline shows 1 px each side of the rope')
    assert.ok(ops.indexOf(edge.at(-1)) < ops.indexOf(rope[0]), 'the outlines go down first, the rope over them')
    assert.ok(ops.indexOf(rope[0]) > fig, 'the ropes are drawn over the figure')
  })
})
