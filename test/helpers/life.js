// The Kalevanlinna map with its life on it, for the tests of renderer/pocket/life.js and what belongs to it: a run
// begun by the game's own code on the real land, with its party of three, and the people of the list made, moved, hurt
// and buried by that code too (helpers/game-parts.js). The land is built once a test file, in `before(ready)`, about
// two seconds.
import { readFileSync } from 'node:fs'
import { gameParts } from './game-parts.js'
import { storedLand } from '../../tools/pocket/lay-land.mjs'
import { makeKaleva } from '../../renderer/pocket/kaleva-session.js'
import { tickPocket } from '../../renderer/pocket/session.js'
import { tickLife } from '../../renderer/pocket/life.js'
import { tickTown, landThings } from '../../renderer/pocket/kaleva-town.js'
import { tickBowl } from '../../renderer/pocket/kaleva-bowl.js'
import { tickMarsh } from '../../renderer/pocket/kaleva-pike.js'
import { tickShore } from '../../renderer/pocket/kaleva-shore.js'
import { freshSave, readLife, writeLife } from '../../renderer/pocket/life-save.js'
import { turnTiles } from '../../renderer/pocket/kaleva-tide.js'
import { tickStrand, callEbb } from '../../renderer/pocket/kaleva-ebb.js'
import { registerMonsters } from '../../renderer/systems/monsters.js'
import { getInitialMeta } from '../../renderer/systems/meta.js'
import { joinedKeys, adoptLead, switchLead } from '../../renderer/systems/party.js'
import { nearestPeacefulNpc } from '../../renderer/systems/npc.js'
import { heroFight } from '../../renderer/systems/hero-step.js'
import { neutralInput } from '../../renderer/systems/hero-input.js'
import { makeSfx, drainSfx } from '../../renderer/systems/sfx.js'
import { drainToasts, tickFeedback } from '../../renderer/systems/feedback.js'
import { advanceClock } from '../../renderer/systems/weather.js'
import { buildNavGrid, findPath, tickNav } from '../../renderer/systems/nav.js'
import { stepsFrom } from '../../renderer/systems/ground.js'
import { isWalkable } from '../../renderer/systems/entities.js'
import { mulberry32 } from '../../renderer/interior/rng.js'
import { KALEVA_DEPTH } from '../../renderer/data/levels.js'
import { DAY_START } from '../../renderer/data/weather.js'

const S = 32, DT = 1 / 30, WALK = 120, VIEW = { w: 1024, h: 693 }
const KINDS = ['ogre', 'mohkale', 'louhija', 'rumpali', 'vuorenkuningas', 'klovni', 'pohjanvahti',
  'pullopete', 'noita', 'kuppari', 'kyy', 'para', 'syojatar', 'hauki',
  'rantarapu', 'norppakauppias', 'norppalaulaja', 'norppavahti', 'mursu', 'kumistin', 'ikuturso']
const put = (b, x, y) => Object.assign(b, { x, y, px: x * S + S / 2, py: y * S + S / 2 })

let stored = null, pocket = null, built = null, G = null
// what the game's functions find beside their imports; what they would do with a page or a save, they do not do here.
// (The state is `world.state`: whoever falls wakes in a new one, so nothing below keeps it.)
const none = () => {}
const world = {
  state: null, runMode: 'pocket', bench: null, wildsWorld: null, npcDirty: false, activeSave: null, pocketRun: null, kalevaBuilt: null,
  meta: getInitialMeta(), rulesets: {}, structures: {}, renderer: null, location: { search: '' }, wildsFog: true, randomSeed: null,
  kills: 0, noteHeroKill() { world.kills++ }, persistIfSurface: none, persistRun: none, resetNpcs: none, respawnNpcs: none, releaseAllKeys: none, updateHUD: none,
  arriveOnMap: none, enterWilds: none, keepKaleva: none, taleHooks: null, wildsHooks: null,
  enterCave: none, crossInto: none, crossOut: none, boardCoach: none, throttledThink: none, PHASE: { PLAYING: 1 }, phase: 1,
  setPhase: none, resumeGame: none, openTrade: () => false, asked: null, menu: { showChoice(ask) { world.asked = ask } },
  endRun() { throw new Error('the run has ended') },
}

// an open tile beside a point, straight ones first; beside somebody the one nearest to where he stands on his
export function nextTo(map, { x, y, px = x * S + S / 2, py = y * S + S / 2 }) {
  const far = ([X, Y]) => Math.hypot(X * S + S / 2 - px, Y * S + S / 2 - py)
  const at = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dy]) => [x + dx, y + dy]).sort((a, b) => far(a) - far(b)).find(([X, Y]) => map[Y]?.[X] && isWalkable(map[Y][X].tile, map[Y][X]) && !map[Y][X].over)
  if (!at) throw new Error(`nowhere to stand beside ${x},${y}`)
  return at
}

export async function ready() {
  if (G) return
  // (Louhi is on no list: the story brings her, wilds/city/sampo-end.js)
  const defs = [...KINDS, 'louhi'].map(k => JSON.parse(readFileSync(new URL(`../../renderer/data/monsters/${k}.json`, import.meta.url), 'utf8')))
  await registerMonsters(defs, { warn: m => { throw new Error(m) } })
  G = await gameParts(['startNewRun', 'hurtEntity', 'detonateFireball', 'nextCheat', 'plotCheat', 'cityHooks', 'tickArrest', 'tickStory', 'heroHooks', 'dropInventoryItem'], world, {
    talkFrame: ['npc', '    // someone with a part of the Sampo\'s story to tell tells it;', '    if (sign) { openSign(sign); return }'],
    doorsFrame: ['player, onFoot', '  // Cave entrance — walking into an arch', '  // Waystone. Timewarp: a resolved'],
    coachFrame: ['', '  // The coach (wilds/coach.js): stepping onto', '  // Key pickup — walk onto'],
    outFrame: ['', '  // Flush NPC deaths and wrath.', '  // In an endless land (renderer/endless/session.js) the land'],
    flamesFrame: ['delta', '  // Lingering fireball flames', '  // Bramble patches: root what walks in'],
    foesFrame: ['delta, player', '  // The tribes (systems/tribes.js): their grudges run down', '  // Advance fountain animation timers'],
    chestFrame: ['player, map, onFoot', '  // Chest interaction (walk onto chest tile)', '  // What the kind of dungeon does: plates'],
    pickFrame: ['player, onFoot', '  // Floating item pickup (step onto landing tile', '  // A bound captive in a cave\'s boss room'],
    blowsFrame: ['delta, map', '  // Advance in-flight enemy melee attacks', '  // Flush NPC deaths and wrath.'],
    arcsFrame: ['delta', '  // Advance Maunonmiekka shockwave rings', '  // Campfires burn out after a minute.'],
    firesFrame: ['delta', '  // Campfires burn out after a minute.', '  // Walk animation'],
    fallFrame: ['player, delta', '  // The party (systems/party-faint.js): a member at 0 health faints', '  // Boss gating: remember the living boss'],
  })
  delete G.cityHooks.now   // (the town's work a frame goes by count then, however busy the computer is)
  stored = storedLand()
}
// The land built with the sea at `sea`: the one there is, unless an ebb has run on it since it was built.
export function land(sea) {
  const tide = pocket?.regions.strand.tide
  if (built !== sea || tide.level !== sea || tide.turned) { pocket = makeKaleva(stored, { sea }); built = sea }
  return pocket
}

// A new run, the party by the city; or in a region (`where`), come in by its mouth and set down on `at`. Or one gone on
// with from what was written of it (`text`). `sea`: how many ebbs have run on the strand of a new one. `town`: with the
// people of its city, on a screen of `half` as many tiles each way.
// (One at a time: the land is one, and a new one takes it over. The game's dice are its seed's, so that what a test
// sees it sees every time.)
export function lived({ where = 'outside', at = null, seed = 1, clock = DAY_START, sea = 0, text = null, town = false, half = { w: 20, h: 12 } } = {}) {
  Math.random = mulberry32(seed)
  world.randomSeed = () => seed
  world.activeSave = text === null ? Object.assign(freshSave(seed), { clock }) : readLife(text).save
  if (text === null) world.activeSave.life.sea = sea
  world.kalevaBuilt = land(world.activeSave.life.sea)
  world.kills = 0
  world.location.search = town ? '' : '?town=off'
  G.cityHooks.viewHalf = () => half
  G.startNewRun(KALEVA_DEPTH)
  const { life } = pocket
  const bodies = () => joinedKeys(world.state.party).map(k => world.state.party.members[k])
  // a frame under a roof: the map outside stands still
  function indoorsFrame(dt) {
    if (pocket.town) G.tickStory(dt)
    adoptLead(world.state)   // (the giant coughs it out onto another floor)
    const { state } = world
    G.chestFrame(state.player, state.map, true)
    G.pickFrame(state.player, true)
    G.doorsFrame(state.player, true)
    if (world.state !== state) return
    G.foesFrame(dt, state.player)
    G.blowsFrame(dt, state.map)
    G.outFrame()
    if (world.state !== state) return
    if (!w.mortal) for (const b of bodies()) b.hp = b.maxHp
    G.fallFrame(world.state.player, dt)
    tickFeedback(world.state.feedback, dt)
  }
  const w = {
    pocket, life, save: world.activeSave, t: 0, shots: 0, cues: {},
    mortal: false,   // (else nobody of the party loses any health)
    get state() { return world.state },
    get lead() { return world.state.player },
    get party() { return bodies() },
    get kills() { return world.kills },   // how many the party has been told it killed
    // a fireball of the driven one's that bursts on that tile
    burst(x, y) { G.detonateFireball(x * S + S / 2, y * S + S / 2); return w },
    put(x, y) { adoptLead(world.state); for (const b of bodies()) put(b, x, y); return w },
    frame(dt = DT, each = null) {
      const { state } = world
      w.t += dt
      adoptLead(state)
      state.sfx ??= makeSfx()
      if (town) for (const b of bodies()) b.invulnTimer = Math.max(0, (b.invulnTimer ?? 0) - dt)   // (hero-step.js, which is not run here)
      if (state.cave) { indoorsFrame(dt); each?.(); return w }
      // (while an ebb runs the world stands still)
      if (pocket.where === 'strand' && tickStrand(state, pocket.regions.strand.tide, dt)) { each?.(); return w }
      advanceClock(w.save, dt)
      if (tickPocket(state, pocket, VIEW).switched) landThings(state, pocket)
      tickBowl(state, pocket.where === 'mountain' ? pocket.regions.mountain.place : null, dt)
      tickLife(state, pocket, life, dt, { clock: w.save.clock })
      if (pocket.town) { tickTown(state, pocket, dt, G.cityHooks); G.tickArrest(dt); G.tickStory(dt) }
      tickMarsh(state, pocket.where === 'marsh' ? pocket.regions.marsh.place : null, dt)
      tickShore(state, pocket.where === 'strand' ? pocket.regions.strand.tide : null, dt)
      tickNav(pocket.regions.strand.map, Infinity)   // (in the game a little a frame)
      G.chestFrame(state.player, state.map, true)
      G.pickFrame(state.player, true)
      G.doorsFrame(state.player, true)
      if (world.state !== state) { each?.(); return w }   // (gone in by a door: the rest of the frame is not run)
      G.coachFrame()
      G.flamesFrame(dt)
      G.foesFrame(dt, state.player)
      G.blowsFrame(dt, state.map)
      G.outFrame()
      G.arcsFrame(dt)
      G.firesFrame(dt)
      w.shots += state.projectiles.length; state.projectiles = []
      if (!w.mortal) for (const b of bodies()) b.hp = b.maxHp
      G.fallFrame(state.player, dt)
      if (town) tickFeedback(state.feedback, dt)
      for (const { name } of drainSfx(state)) w.cues[name] = (w.cues[name] ?? 0) + 1
      each?.()
      return w
    },
    run(seconds, each) { for (let n = Math.round(seconds / DT); n > 0; n--) w.frame(DT, each); return w },
    // All three down at once, and what the game says as they wake (null: it says nothing).
    fall() {
      const { mortal } = w
      adoptLead(world.state)
      w.mortal = true; for (const b of bodies()) b.hp = 0
      w.frame(); w.mortal = mortal
      return drainToasts(world.state)[0]?.title ?? null
    },
    // The party walks to a tile at the hero's pace, by the way the game's foes would find; `until()` ends it early.
    walkTo(x, y, each, until = () => false) {
      const way = findPath(buildNavGrid(world.state.map), w.lead.x, w.lead.y, x, y, 1)
      if (!way) throw new Error(`no way to ${x},${y}`)
      for (const t of way) {
        const to = { px: t.x * S + S / 2, py: t.y * S + S / 2 }
        for (;;) {
          const { px, py } = w.lead, d = Math.hypot(to.px - px, to.py - py), step = Math.min(d, WALK * DT)
          if (!d || until()) break
          for (const b of bodies()) { b.px = px + (to.px - px) / d * step; b.py = py + (to.py - py) / d * step; b.x = Math.floor(b.px / S); b.y = Math.floor(b.py / S) }
          w.frame(DT, each)
        }
      }
      return w
    },
    // It goes about for so long, to one tile after another within 20 steps of `at`.
    wander([x, y], seconds, seed, each) {
      const rng = mulberry32(seed), { map } = world.state, W = map[0].length, near = [...stepsFrom(map, x, y, 20).keys()], end = w.t + seconds
      while (w.t < end) { const i = near[Math.floor(rng() * near.length)]; w.walkTo(i % W, Math.floor(i / W), each, () => w.t >= end) }
      return w
    },
    // over a mouth's line, in the middle of the mouth
    walkIn(region = 'mountain') {
      const T = pocket.regions[region].topology, c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, T.lines.in), { X, Y } = T.toOutside(c.x, c.y)
      w.put(X, Y).frame()
      if (pocket.where !== region) throw new Error(`still on ${pocket.where}`)
      return w
    },
    walkOut() {
      const T = pocket.regions[pocket.where].topology, c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, T.lines.out)
      w.put(c.x, c.y).frame()
      if (pocket.where !== 'outside') throw new Error(`still on ${pocket.where}`)
      return w
    },
    listOf: map => (map === pocket.where ? world.state.entities : pocket.kept[map]),
    everything: () => ['outside', ...Object.keys(pocket.regions)].flatMap(w.listOf),
    names: () => w.everything().map(e => e.lifeKey).filter(Boolean).sort(),
    at: name => w.everything().find(e => e.lifeKey === name) ?? null,
    // which map it is on, or null. (To be compared, unlike `at`: a failing comparison of two creatures never ends.)
    list: name => ['outside', ...Object.keys(pocket.regions)].find(m => w.listOf(m).some(e => e.lifeKey === name)) ?? null,
    lying: () => world.state.entities.filter(e => e.type === 'floating_item').map(e => e.contents),
    kill(...names) { for (const n of names) w.at(n).hp = 0; w.frame(); return w },
    open(name) { const { x, y } = w.at(name); w.put(x, y).frame(); return w },
    standBy(name) { const { x, y } = w.at(name); w.put(x, y + 1).frame(); return w },
    // The ebbs up to that one run: on the strand as in the game, one after the other, until the view is home; else the
    // land is there at once.
    ebb(to, each) {
      const { tide } = pocket.regions.strand
      if (pocket.where !== 'strand') while (tide.level < to) turnTiles(tide, tide.level + 1)
      else for (let n = to - tide.level; n > 0; n--) { callEbb(world.state, tide); do w.frame(DT, each); while (world.state.ebb) }
      return w
    },
    // in by the city's door, by its label or as it is; and out again by the house's own
    enter(door) {
      const { x, y } = typeof door === 'string' ? pocket.outside.doors.find(d => d.label === door) : door
      w.put(x, y + 1).frame(); w.put(x, y).frame()
      return w
    },
    leave() { const { stairs } = world.state.cave; w.frame(); w.put(stairs.x, stairs.y).frame(); return w },
    // the driven one's blow
    strike(e, damage = 0) { G.hurtEntity(e, damage, { source: 'player' }); w.frame(); return w },
    // The interact key beside a person of the city; and frames until whoever tells something has told it.
    // (Somebody else, or a hen, may stand nearer for a moment.)
    talk(id) {
      const nearest = () => nearestPeacefulNpc(world.state)
      for (let n = 600; w.beside(id) && nearest()?.id !== id; n--) { if (n < 0) throw new Error(`${nearest()?.species} stands nearer than ${id}`); w.frame() }
      G.talkFrame(nearest())
      return w
    },
    listen(most = 120) { for (let n = most / DT; world.state.telling || world.state.feedback.bubble; n--) { if (n < 0) throw new Error('it never ends'); w.frame() } return w },
    // The bag's own button: that thing is put down beside the driven one, and lies there.
    drop(kind) { G.dropInventoryItem(w.lead.inventory.findIndex(i => i.kind === kind)); return w },
    // The next of the three is driven, as by its key.
    change() { if (!switchLead(world.state)) throw new Error('nobody to change to'); return w },
    // to a tile next to that person (who is on this map, or in this house)
    beside(id) {
      const e = world.state.entities.find(o => o.id === id && o.type === 'npc')
      if (!e) throw new Error(`${id} is not here`)
      return w.put(...nextTo(world.state.map, e))
    },
    // The driven one's own blow, with whatever is in its hands, as soon as it can. (Its arms rest only here: a frame
    // does not work them.)
    swing() {
      const work = attack => heroFight(world.state, world.state.player, { ...neutralInput(), attack }, DT, G.heroHooks, false)
      do work(false); while (world.state.player.meleeCooldown > 0)
      work(true); work(false)
      return w
    },
    // the menu of the last question: its first button, or its second
    asked: () => world.asked?.title ?? null,
    choose(yes) { const { buttons } = world.asked; world.asked = null; buttons[yes ? 0 : 1].onSelect(); return w },
    // the cheat of that name
    next() { G.nextCheat(); return w },
    // and the story's own
    plot() { G.plotCheat(); return w },
    text: () => writeLife(world.state, pocket, life, w.save),
    cue: name => w.cues[name] ?? 0,
  }
  if (where !== 'outside') { w.walkIn(where); if (at) w.put(...at) }
  return w
}
