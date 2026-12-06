// The lab's page: one panel a technique, all drawing the same instant of the
// same scene with the game's Renderer and then lighting it their own way.
import { Renderer } from '/render/canvas.js'
import { S, loadData, dungeonScene, wildsScene } from '/lab/scene.js'
import { makeSim, resetSim, step, fire, lightsOf, blockersOf, walkHero } from '/lab/sim.js'
import { makeStamps, makeCells, makePixels } from '/lab/tech.js'
import { makeGl } from '/lab/tech-gl.js'

const $ = id => document.getElementById(id)
const TECHS = [
  { id: 'off', name: 'Today', text: 'The game as it is. A fireball is a small square; only fires that stand still open the night.' },
  { id: 'stamp', name: 'A · Glow stamps', text: 'A ready-made picture of a glow added on at each light; the night pass the game has punches a hole for it. Knows nothing of walls.' },
  { id: 'cells', name: 'B · Cell lightmap', text: 'One value of light a map cell, walls in the way, stretched smooth over the frame. Light keeps to the room it is in; no shadows, always soft.' },
  { id: 'pixels', name: 'C · Pixel lightmap', text: 'Light worked out for every pixel of the art, in JS. Walls, pillars and trees throw shadows that swing as the shot flies by, bodies short ones; a wall’s face is lit only from in front.' },
  { id: 'gl', name: 'D · Shader', text: 'Every screen pixel on the graphics card: what C does with soft-edged shadows, the stone’s own relief catching the light, and the air wavering over a fire. Needs a real graphics card.' },
]

const data = await loadData()
const scenes = { dungeon: dungeonScene(data), wilds: wildsScene() }
let scene = scenes.dungeon
const sim = makeSim()
const opts = { style: 'banded', dark: scene.dark, speed: 1, auto: true, lantern: false, cursorOn: false, cursor: null }

function makePanel(tech, box) {
  const canvas = document.createElement('canvas')
  box.append(canvas)
  const r = new Renderer(canvas, {})
  const p = { tech, box, canvas, r, impl: null, glCanvas: null }
  if (tech.id === 'stamp') p.impl = makeStamps()
  if (tech.id === 'cells') p.impl = makeCells()
  if (tech.id === 'pixels') p.impl = makePixels()
  if (tech.id === 'gl') {
    p.glCanvas = document.createElement('canvas')
    box.append(p.glCanvas)
    try { p.impl = makeGl(p.glCanvas) } catch (e) { console.error('shader:', e) }
    if (!p.impl) { p.glCanvas.remove(); p.glCanvas = null }
  }
  return p
}

// The dark as it multiplies the frame: white with none, the place's night colour at full.
const mulOf = dark => scene.ambient.map(c => 1 + (c / 255 - 1) * dark)

// What the game's own night pass is handed for this panel: nothing in the
// lightmap panels (they do the dark themselves), the fires that stand still
// as today, and in A every light as one more hole.
function weatherFor(p, lights) {
  const id = p.tech.id
  if (id === 'cells' || id === 'pixels' || id === 'gl') return null
  const dark = id === 'off' ? (scene.night ? scene.night.dark : 0) : opts.dark
  if (!(dark > 0)) return null
  const holes = id === 'off'
    ? lights.filter(l => l.kind === 'campfire').map(l => ({ px: l.x, py: l.y, r: l.r / S, strength: 1, grey: false }))
    : lights.map(l => ({ px: Math.round(l.x), py: Math.round(l.y), r: l.r / S * 1.1, strength: Math.min(1, l.a), glow: 0 }))
  return { look: { dark, ambient: scene.ambient, fog: 0, t: sim.t, lights: holes, storm: null, heat: 0 }, fog: null }
}

function draw(p, lights, blockers) {
  const r = p.r
  if (r.viewW === 0) return
  r.camX = Math.round(scene.cam.x * S - r.viewW / 2)
  r.camY = Math.round(scene.cam.y * S - r.viewH / 2)
  scene.state.weather = weatherFor(p, lights)
  r.render(scene.state)
  if (!p.impl) return
  const ctx = r.ctx
  p.impl.apply({ ctx, W: r.viewW, H: r.viewH, camX: r.camX, camY: r.camY, lights, blockers, scene,
    style: opts.style, mul: mulOf(opts.dark), t: sim.t })
}

// ---- the page ---------------------------------------------------------------------
const panels = TECHS.map(tech => {
  const fig = document.createElement('figure')
  const box = document.createElement('div')
  box.className = 'view'
  const cap = document.createElement('figcaption')
  cap.innerHTML = `<b>${tech.name}</b><span class="cost" data-cost="${tech.id}"></span>`
  const text = document.createElement('p')
  text.textContent = tech.text
  fig.append(box, cap, text)
  $('grid').append(fig)
  const p = makePanel(tech, box)
  p.fig = fig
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
  box.onmousemove = ev => { opts.cursor = toWorld(ev) }
  box.onmouseleave = () => { opts.cursor = null }
  box.onclick = ev => fire(scene, ev.shiftKey ? 'frost' : 'fire', toWorld(ev))
  return p
})
const shown = p => p.box.offsetWidth > 0
function fitAll() { for (const p of panels) if (shown(p)) p.r.resize() }
addEventListener('resize', fitAll)

function setScene(key) {
  scene = scenes[key]
  resetSim(sim, scene)
  opts.dark = scene.dark
  $('dark').value = opts.dark; $('darkV').textContent = opts.dark.toFixed(2)
}
$('scene').onchange = () => setScene($('scene').value)
$('dark').oninput = () => { opts.dark = Number($('dark').value); $('darkV').textContent = opts.dark.toFixed(2) }
$('style').onchange = () => { opts.style = $('style').value }
$('speed').onchange = () => { opts.speed = Number($('speed').value) }
$('auto').onchange = () => { opts.auto = $('auto').checked }
$('lantern').onchange = () => { opts.lantern = $('lantern').checked }
$('cursor').onchange = () => { opts.cursorOn = $('cursor').checked }

const q = new URLSearchParams(location.search)
if (q.get('scene')) $('scene').value = q.get('scene')
if (q.get('style')) { $('style').value = q.get('style'); opts.style = q.get('style') }
if (q.get('lantern')) { $('lantern').checked = true; opts.lantern = true }
setScene($('scene').value)
if (q.get('dark')) { opts.dark = Number(q.get('dark')); $('dark').value = opts.dark; $('darkV').textContent = opts.dark.toFixed(2) }

await panels[0].r.loadSprites(data.spriteNames)
for (const p of panels) p.r.sprites = panels[0].r.sprites
fitAll()

let last = performance.now(), held = false
function frame(now) {
  const dt = Math.min(now - last, 100) / 1000 * opts.speed
  last = now
  if (!held) {
    step(sim, scene, dt, { auto: opts.auto })
    const lights = lightsOf(sim, scene, { lantern: opts.lantern, cursor: opts.cursorOn ? opts.cursor : null })
    const blockers = blockersOf(scene)
    for (const p of panels) if (shown(p)) draw(p, lights, blockers)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

// ---- measuring --------------------------------------------------------------------
// Each technique alone on a 1024 x 704 view, the same scripted seconds, with
// the frame forced out of the browser's queue every time (reading one pixel
// back), so the time is the whole cost of the frame and not just the JS.
// `one`: a shot, its burst and its fire. `many`: eight lights at once.
function manyLights() {
  const out = [], c = scene.cam
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + sim.t * 0.8
    out.push({ x: (c.x + Math.cos(a) * (3 + i % 3 * 2.2)) * S, y: (c.y + Math.sin(a) * (2 + i % 2 * 2.5)) * S, r: 3.6 * S,
      rgb: i % 2 ? [255, 140, 50] : [110, 190, 255], a: 1, kind: 'fire' })
  }
  return out
}
async function measure({ frames = 150, rounds = 3, skip = [] } = {}) {
  held = true
  const box = $('benchBox')
  const bp = TECHS.map(tech => { const view = document.createElement('div'); view.style.cssText = 'position:absolute;inset:0'; box.append(view); const p = makePanel(tech, view); p.r.sprites = panels[0].r.sprites; p.r.resize(); return p })
  const flush = p => p.glCanvas ? p.impl.flush() : p.r.ctx.getImageData(0, 0, 1, 1)
  const out = {}
  const pl = scene.state.player, home = { px: pl.px, py: pl.py, facing: pl.facing }
  for (const mode of ['quiet', 'one', 'many']) {   // quiet: the place with no shot in it (and the hero's light, if that is on)
    const best = TECHS.map(() => Infinity)
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < bp.length; i++) {
        if (skip.includes(TECHS[i].id)) { best[i] = NaN; continue }
        resetSim(sim, scene)
        Object.assign(pl, home); sim.head = 0
        const blockers = blockersOf(scene)
        for (let f = 0; f < 20; f++) { draw(bp[i], mode === 'many' ? manyLights() : [], blockers); flush(bp[i]) }   // warm: tiles baked, stamps made
        const t0 = performance.now()
        for (let f = 0; f < frames; f++) {
          step(sim, scene, 1 / 60, { auto: mode === 'one' })
          if (opts.lantern) walkHero(sim, scene)   // 1.5 px a frame, so the hero's light moves every frame
          draw(bp[i], mode === 'many' ? manyLights() : lightsOf(sim, scene, { lantern: opts.lantern }), blockers)
          flush(bp[i])
        }
        best[i] = Math.min(best[i], (performance.now() - t0) / frames)
        await new Promise(r => setTimeout(r, 0))
      }
    }
    out[mode] = best
  }
  box.replaceChildren()
  resetSim(sim, scene)
  Object.assign(pl, home)
  held = false
  last = performance.now()
  return { scene: scene.key, style: opts.style, dark: opts.dark, dpr: devicePixelRatio, techs: TECHS.map(t => t.id), ...out }
}
function showBench(res, title) {
  const row = (name, i) => `<tr><td>${name}</td>` + ['one', 'many'].map(m =>
    `<td>${res[m][i].toFixed(2)}</td><td>${i ? (res[m][i] - res[m][0] >= 0 ? '+' : '') + (res[m][i] - res[m][0]).toFixed(2) : ''}</td>`).join('') + '</tr>'
  $('bench').innerHTML = `<p>${title}</p><table><tr><th></th><th>a shot: ms a frame</th><th>over today</th><th>eight lights: ms a frame</th><th>over today</th></tr>` +
    TECHS.map((t, i) => row(t.name, i)).join('') + '</table>'
}
$('run').onclick = async () => {
  $('run').disabled = true; $('run').textContent = 'measuring…'
  const res = await measure()
  showBench(res, `This browser, ${res.scene}, 1024 × 704 at ${res.dpr}× pixels, best of three:`)
  $('run').disabled = false; $('run').textContent = 'measure this browser'
}
// What each costs on a software canvas (the desktop build's kind), measured
// headless by shoot.mjs --bench and kept in bench.json: shown by each name.
function showKept(kept) {
  const res = kept?.[scene.key]
  for (const el of document.querySelectorAll('[data-cost]')) {
    const i = TECHS.findIndex(t => t.id === el.dataset.cost)
    el.textContent = !res ? '' : i === 0 ? `${res.one[0].toFixed(1)} ms a frame` :
      `+${(res.one[i] - res.one[0]).toFixed(1)} ms a shot · +${(res.many[i] - res.many[0]).toFixed(1)} ms eight lights`
    el.title = 'software canvas, 1024 × 704, over the frame as it is today'
  }
}
const keptBench = await fetch('/lab/bench.json').then(r => (r.ok ? r.json() : null)).catch(() => null)
showKept(keptBench)
$('scene').addEventListener('change', () => showKept(keptBench))
window.lab = { panels, sim, scenes, opts, measure, setScene, get scene() { return scene } }
document.body.dataset.ready = '1'
