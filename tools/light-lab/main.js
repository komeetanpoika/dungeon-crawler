// The light lab: the game's light pass beside the game without it, over the
// same instant of the same place. Both panels are the game's own Renderer,
// handed the frame as game.js hands it: "Today" with state.light null,
// "Light" with systems/light.js lightLook set into state.light for the draw
// and taken away after it. No light maths lives here: tune the numbers in
// renderer/data/light.js and reload.
import { Renderer } from '/render/canvas.js'
import { makeLightLayer } from '/render/light.js'
import { lightLook } from '/systems/light.js'
import { weatherLook } from '/systems/weather.js'
import { DUNGEON_DARK, LIGHTS, FIXTURES } from '/data/light.js'
import { S, CLOCK, loadData, dungeonScene, villageScene, sight, fullSight } from '/lab/scene.js'
import { makeSim, resetSim, step, fire, walkHero, circle } from '/lab/sim.js'
import { makeCampfire } from '/systems/campfire.js'

const $ = id => document.getElementById(id)
const PANELS = [
  { id: 'today', name: 'Today', lit: false,
    text: 'The game without the light pass (state.light null): a dungeon has no dark, and at night only the night wash’s holes round fires open it.' },
  { id: 'light', name: 'Light', lit: true,
    text: 'The game’s light pass: the dungeon’s dark and the hero’s light, the torches and candles of its dressing and the stairs’ glow, and what fireballs, sparks and fire light, walls and bodies throwing shadows. In the corner: the pass’s own time, its mode, and how many lights it worked out in full, drew plain and baked as fixed.' },
]
// Each place: the scene it is drawn from and, in the village, the hour.
const PLACES = {
  dungeon: { scene: 'dungeon', clock: null },
  night: { scene: 'village', clock: CLOCK.night },
  day: { scene: 'village', clock: CLOCK.day },
}

// A mode's `shot` is one of the place's scripted shots (by index) or its own,
// cast from `from` (a cell) instead of the hero's home: no path from the
// pillar room into the east corridor misses its column and its monster, so
// the corridor shot is cast from the corridor's mouth. `fires`: cells where
// campfires burn for the mode (eternal), taken away after it.
const CORRIDOR_SHOT = { kind: 'fireball', from: [52, 25], to: { x: 56.5 * S, y: 25.5 * S } }
const SIX_FIRES = [[45, 22], [49, 22], [45, 24], [51, 24], [45, 27], [51, 27]]
// The budget's gates: what the Light panel's frame may cost over the Today
// panel's, on a 1024 x 704 view, in ms. The dark and the lights' strengths
// are the game's own (data/light.js), whatever the sliders say.
// `placeLights`: the catacombs' own lights, what its dressing hung and laid
// that gives light and the stairs' glow (systems/light.js), on for the mode.
// They are off in the others, so those weigh what they always weighed
// (quiet: the hero's light alone); the panels on the page show them, as the
// game does. They are fixed lights, baked per chunk (render/light-bake.js),
// so torches should cost what quiet does. `sight`: what is in sight is what
// the hero sees as he walks, as on the page and in the game; left out (every
// mode here), every explored cell is in sight, as before the catacombs had
// sight, so the figures stand beside the runs before it.
const MODES = [
  { id: 'quiet', place: 'dungeon', gate: 2, frames: 150, text: 'catacombs: the dark, the hero walking with his light' },
  { id: 'one', place: 'dungeon', gate: 4, shot: 0, text: 'catacombs: the same and a fireball’s flight, burst and fire (in the open: its fire is lit by one light)' },
  { id: 'one-corridor', place: 'dungeon', gate: 4, shot: CORRIDOR_SHOT, text: 'catacombs: the same, the fireball bursting down the east corridor (its fire is lit by three lights)' },
  { id: 'cap', place: 'dungeon', gate: 6, frames: 150, circle: 7, text: 'catacombs: the same and seven fireballs in flight (the cap’s worth worked per pixel, the rest plain)' },
  { id: 'day', place: 'day', gate: 0, frames: 150, text: 'village by day, no lights: the pass must not run' },
  { id: 'night', place: 'night', gate: null, shot: 0, text: 'village by night, its campfire and a fireball (for information: the night wash still draws the night)' },
  { id: 'fires', place: 'dungeon', gate: null, frames: 150, fires: SIX_FIRES, text: 'catacombs: six fires burning in the pillar room and the hero walking (for information: still lights, kept, take no place under the cap)' },
  { id: 'torches', place: 'dungeon', gate: null, frames: 150, placeLights: true, text: 'catacombs: the hero walking among the place’s own lights, the torches and candles its dressing put there and the stairs’ glow (for information: fixed lights, baked, so about what quiet costs)' },
]

// The mode's campfires into the dungeon's state, any other mode's out.
function labFires(sc, cells = []) {
  sc.state.entities = [...sc.state.entities.filter(e => !e.labFire),
    ...cells.map(([x, y]) => Object.assign(makeCampfire(x, y, { eternal: true }), { labFire: true }))]
}

const data = await loadData()
const scenes = { dungeon: dungeonScene(data), village: villageScene() }
for (const sc of Object.values(scenes)) { const p = sc.state.player; sc.home = { px: p.px, py: p.py, x: p.x, y: p.y, facing: p.facing } }
const sim = makeSim()
const opts = { place: 'dungeon', dark: DUNGEON_DARK[2].dark, hero: LIGHTS.hero.a, torch: FIXTURES.in_torch.a, mode: 'full', speed: 1, auto: true, circle: 0 }
let scene = scenes.dungeon

// The place's state as it is at the start: no shots, the hero at home.
function usePlace(key) {
  const place = PLACES[key]
  scene = scenes[place.scene]
  if (place.clock !== null) scene.save.clock = place.clock
  resetSim(sim, scene)
  Object.assign(scene.state.player, scene.home)
  sight(scene)
  sim.head = 0
}

// What the light pass is told this frame (systems/light.js lightLook), the
// dark slider standing in for a dungeon's own dark and the hero and torch
// sliders for the strengths of the hero's light and of the torches (the
// game's own numbers scaled to them, so the hero's flicker stays). Out of
// doors the pass draws no dark of its own (the night wash does), so the dark
// slider is off there. placeLights: false leaves out the place's own lights
// (a bench mode's switch).
function lookFor(st, { mode, dark, hero, torch, placeLights = true }) {
  const look = lightLook(st, { t: sim.t, mode, placeLights })
  if (!look) return look
  if (look.kind === 'dungeon') look.dark = dark
  for (const l of look.lights) {
    if (l.carrier) l.a *= hero / LIGHTS.hero.a
    else if (l.fixed && l.id?.startsWith('t')) l.a *= torch / FIXTURES.in_torch.a
  }
  return look
}

// One panel's frame as game.js draws it: the camera on the place's middle,
// state.light set for this draw only. Returns the look it was drawn with.
// (The weather's look is the caller's: it is the same for both panels.)
function draw(p, { mode = opts.mode, dark = opts.dark, hero = opts.hero, torch = opts.torch, placeLights = true } = {}) {
  const r = p.r, st = scene.state
  if (r.viewW === 0) return null
  r.camX = Math.round(scene.cam.x * S - r.viewW / 2)
  r.camY = Math.round(scene.cam.y * S - r.viewH / 2)
  st.light = p.lit ? lookFor(st, { mode, dark, hero, torch, placeLights }) : null
  r.render(st)
  const look = st.light
  st.light = null
  return look
}
const weatherNow = () => { const st = scene.state; if (st.weather) st.weather.look = weatherLook(st, scene.save) }

// ---- the page ---------------------------------------------------------------------
const panels = PANELS.map(def => {
  const fig = document.createElement('figure')
  const box = document.createElement('div')
  box.className = 'view'
  const cap = document.createElement('figcaption')
  cap.innerHTML = `<b>${def.name}</b><span class="cost" data-cost="${def.id}"></span>`
  const text = document.createElement('p')
  text.textContent = def.text
  fig.append(box, cap, text)
  $('grid').append(fig)
  const canvas = document.createElement('canvas')
  box.append(canvas)
  const p = { ...def, fig, box, r: new Renderer(canvas, {}) }
  p.r.lightCostOn = def.lit
  cap.onclick = () => {
    const solo = $('grid').classList.contains('solo') && fig.classList.contains('on')
    for (const q of panels) q.fig.classList.remove('on')
    $('grid').classList.toggle('solo', !solo)
    if (!solo) fig.classList.add('on')
    fitAll()
  }
  const toWorld = ev => {
    const b = box.getBoundingClientRect()
    return { x: (ev.clientX - b.left) / b.width * p.r.viewW + p.r.camX, y: (ev.clientY - b.top) / b.height * p.r.viewH + p.r.camY }
  }
  box.onclick = ev => fire(scene, ev.shiftKey ? 'spark' : 'fireball', toWorld(ev))
  return p
})
const shown = p => p.box.offsetWidth > 0
function fitAll() { for (const p of panels) if (shown(p)) p.r.resize() }
addEventListener('resize', fitAll)

// The three sliders as opts has them: the dark and the torches belong to a
// dungeon (the dark slider is off out of doors, and there are no torches);
// the hero carries his light in a dungeon alone too.
function showDark() {
  const indoors = PLACES[opts.place].scene === 'dungeon'
  for (const k of ['dark', 'hero', 'torch']) {
    $(k).disabled = !indoors
    $(k).value = indoors ? opts[k] : 0
    $(k + 'V').textContent = indoors ? opts[k].toFixed(2) : '—'
  }
}
function setPlace(key) {
  opts.place = key
  usePlace(key)
  showDark()
  showKept(keptBench)
}
$('place').onchange = () => setPlace($('place').value)
for (const k of ['dark', 'hero', 'torch']) $(k).oninput = () => { opts[k] = Number($(k).value); showDark() }
$('mode').onchange = () => { opts.mode = $('mode').value }
$('speed').onchange = () => { opts.speed = Number($('speed').value) }
$('auto').onchange = () => { opts.auto = $('auto').checked }

// ?place=dungeon|night|day  ?dark=0.7&hero=0.5&torch=0.7  ?mode=plain
const q = new URLSearchParams(location.search)
if (PLACES[q.get('place')]) $('place').value = q.get('place')
if (q.get('mode') === 'plain') { $('mode').value = 'plain'; opts.mode = 'plain' }
for (const k of ['dark', 'hero', 'torch']) if (q.get(k) !== null && Number.isFinite(Number(q.get(k)))) opts[k] = Number(q.get(k))

await panels[0].r.loadSprites(data.spriteNames)
for (const p of panels) p.r.sprites = panels[0].r.sprites
const keptBench = await fetch('/lab/bench.json').then(r => (r.ok ? r.json() : null)).catch(() => null)
setPlace($('place').value)
fitAll()

let last = performance.now(), held = false
function frame(now) {
  const dt = Math.min(now - last, 100) / 1000 * opts.speed
  last = now
  if (!held) {
    // (opts.circle: the bench's worst case at the cap, held for a picture)
    if (opts.circle) { sim.t += dt; circle(scene, sim.t, opts.circle) } else step(sim, scene, dt, { auto: opts.auto })
    weatherNow()
    for (const p of panels) if (shown(p)) draw(p)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

// ---- measuring --------------------------------------------------------------------
const WARM = 20, SHOT_MAX = 600   // frames: before timing; at most for a shot to burn out

// A layer for the bench: the game's own, made fresh for each timed run so no
// run inherits another's kept work, and on a clock that stands still, so its
// watchdog never turns the pass plain mid-measure (the bench weighs the mode
// asked for). Its draw is timed from outside: `js` sums the pass's own time.
function benchLayer() {
  const layer = makeLightLayer(() => document.createElement('canvas'), { now: () => 0 })
  const timed = { stats: layer.stats, js: 0, draw(...a) { const t = performance.now(); layer.draw(...a); timed.js += performance.now() - t } }
  return timed
}

// One timed run of a mode on one panel: ms a frame (the draw and the frame
// forced out of the browser's queue by reading a pixel back, so the time is
// the whole cost of the frame and not just the JS), and for a shot each
// phase's own mean, with the most lights the pass worked in full and drew
// plain, and the most in view at once (the two together in one frame).
function runMode(m, p) {
  const st = () => scene.state
  const seeing = m.sight === true
  const setup = () => {
    usePlace(m.place)
    if (!seeing) fullSight(scene)
    labFires(scene, m.fires)
    if (m.shot !== undefined) {
      const s = typeof m.shot === 'number' ? scene.shots[m.shot] : m.shot
      if (s.from) {
        const [x, y] = s.from
        Object.assign(st().player, { x, y, px: x * S + S / 2, py: y * S + S / 2 })
      }
      fire(scene, s.kind, s.to)
    }
  }
  const advance = () => {
    if (m.circle) { sim.t += 1 / 60; circle(scene, sim.t, m.circle) } else step(sim, scene, 1 / 60, { auto: false })
    walkHero(sim, scene)
    if (seeing) sight(scene)
    weatherNow()
  }
  const flush = () => p.r.ctx.getImageData(0, 0, 1, 1)
  p.r.lightLayer = benchLayer()
  setup()
  const how = { mode: 'full', dark: DUNGEON_DARK[2].dark, hero: LIGHTS.hero.a, torch: FIXTURES.in_torch.a, placeLights: !!m.placeLights }
  for (let f = 0; f < WARM; f++) { advance(); draw(p, how); flush() }   // tiles baked, pictures made
  setup()
  p.r.lightLayer.js = 0
  const phases = { flight: [], burst: [], fire: [] }
  let sum = 0, n = 0, lit = 0, full = 0, plain = 0, inView = 0, fixed = 0, chunks = 0, baked = 0
  const burntOut = () => !st().projectiles.length && !st().shockwaves.length && !st().fireZones.length
  const done = () => (m.shot !== undefined ? burntOut() || n >= SHOT_MAX : n >= m.frames)
  while (!done()) {
    advance()
    const phase = st().projectiles.length ? 'flight' : st().shockwaves.length ? 'burst' : 'fire'
    const t0 = performance.now()
    const look = draw(p, how)
    flush()
    const ms = performance.now() - t0
    sum += ms; n++
    if (m.shot !== undefined) phases[phase].push(ms)
    if (look) lit++
    const ls = p.r.lightLayer.stats
    full = Math.max(full, ls.full); plain = Math.max(plain, ls.plain); inView = Math.max(inView, ls.full + ls.plain)
    fixed = Math.max(fixed, ls.fixed ?? 0); chunks = Math.max(chunks, ls.chunks ?? 0); baked += ls.baked ?? 0
  }
  const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN)
  return { ms: sum / n, js: p.r.lightLayer.js / n, frames: n, lit, full, plain, inView, fixed, chunks, baked,
    phases: m.shot === undefined ? null : Object.fromEntries(Object.entries(phases).map(([k, a]) => [k, mean(a)])) }
}

// Every mode, `rounds` times over, the two panels taking turns within a round
// (which goes first swaps each round): each panel's best round is kept, and
// what the light costs is the Light panel's best less the Today panel's, from
// the same call. ms a frame, rounded to 0.01.
async function measure({ rounds = 3 } = {}) {
  held = true
  const box = $('benchBox')
  const bench = PANELS.map(def => {
    const view = document.createElement('div')
    view.style.cssText = 'position:absolute;inset:0'
    box.append(view)
    const canvas = document.createElement('canvas')
    view.append(canvas)
    const r = new Renderer(canvas, {})
    r.sprites = panels[0].r.sprites
    r.resize()
    return { ...def, r }
  })
  const r2 = v => Math.round(v * 100) / 100
  const modes = {}
  try {
    for (const m of MODES) {
      const best = bench.map(() => null)
      for (let round = 0; round < rounds; round++) {
        for (const i of round % 2 ? [1, 0] : [0, 1]) {
          const got = runMode(m, bench[i])
          if (!best[i] || got.ms < best[i].ms) best[i] = got
          await new Promise(res => setTimeout(res, 0))
        }
      }
      const [today, light] = best
      modes[m.id] = { today: r2(today.ms), light: r2(light.ms), over: r2(light.ms - today.ms), gate: m.gate, js: r2(light.js),
        frames: light.frames, lit: light.lit, full: light.full, plain: light.plain, inView: light.inView,
        fixed: light.fixed, chunks: light.chunks, baked: light.baked,
        ...(light.phases && { phases: Object.fromEntries(Object.keys(light.phases).map(k => [k, r2(light.phases[k] - today.phases[k])])) }) }
    }
  } finally {
    box.replaceChildren()
    labFires(scenes.dungeon)
    usePlace(opts.place)
    held = false
    last = performance.now()
  }
  return { view: '1024x704', dpr: devicePixelRatio, rounds, modes }
}

// A row a mode: Today, Light, what the light costs over today, its gate. A
// gate of 0 asks that the pass never run (its difference is only noise then).
function benchTable(modes) {
  const verdict = m => (m.gate === null ? 'for information' : m.gate === 0 ? (m.lit === 0 ? 'met: the pass never ran' : `MISSED: the pass ran on ${m.lit} frames`)
    : m.over <= m.gate ? 'met' : 'MISSED')
  const fixedOf = m => (m.fixed ? `; ${m.fixed} fixed, ${m.chunks} chunks laid, ${m.baked} baked while timed` : '')
  return '<table><tr><th>what is on screen</th><th>Today ms</th><th>Light ms</th><th>light costs</th><th>gate</th><th></th><th>lights full / plain (in view)</th></tr>' +
    MODES.filter(d => modes[d.id]).map(d => {
      const m = modes[d.id]
      return `<tr><td>${d.text}</td><td>${m.today.toFixed(2)}</td><td>${m.light.toFixed(2)}</td><td>${m.over >= 0 ? '+' : ''}${m.over.toFixed(2)}</td>` +
        `<td>${m.gate === null ? '' : '≤ ' + m.gate.toFixed(1)}</td><td>${verdict(m)}</td><td>${m.full} / ${m.plain} (${m.inView})${fixedOf(m)}</td></tr>`
    }).join('') + '</table>'
}
$('run').onclick = async () => {
  $('run').disabled = true; $('run').textContent = 'measuring…'
  const res = await measure()
  $('bench').innerHTML = `<p>This browser, 1024 × 704 at ${res.dpr}× pixels, best of ${res.rounds} (each run of Light less the Today run beside it):</p>` + benchTable(res.modes)
  $('run').disabled = false; $('run').textContent = 'measure this browser'
}

// What the light costs on a software canvas (the desktop build's kind),
// measured headless by shoot.mjs --bench and kept in bench.json: shown by
// each name, for the place on screen.
function showKept(kept) {
  const best = kept?.best
  const here = MODES.filter(m => m.place === opts.place && best?.[m.id])
  const tip = best ? `software canvas, 1024 × 704, ${kept.date}, load ${kept.runs.map(r => r.load.toFixed(2)).join(' / ')}${kept.provisional ? ', provisional (a busy machine)' : ''}` : ''
  for (const el of document.querySelectorAll('[data-cost]')) {
    el.title = tip
    if (!here.length) { el.textContent = ''; continue }
    if (el.dataset.cost === 'today') el.textContent = `${best[here[0].id].today.toFixed(1)} ms a frame`
    else {
      const name = { quiet: 'quiet', one: 'a shot', 'one-corridor': 'a shot in a corridor', cap: 'at the cap', day: 'by day', night: 'a shot by night', fires: 'six fires', torches: 'torches' }
      const over = v => (Math.abs(v) < 0.05 ? '±0.0' : (v > 0 ? '+' : '') + v.toFixed(1))
      el.textContent = here.map(m => `${over(best[m.id].over)} ms ${name[m.id]}`).join(' · ') +
        (kept.provisional ? ' (provisional)' : '')
    }
  }
}
window.lab = { panels, sim, scenes, opts, measure, setPlace, usePlace, MODES, get scene() { return scene } }
document.body.dataset.ready = '1'
