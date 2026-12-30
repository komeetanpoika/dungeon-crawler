// Build tab: paint a room with real tile sprites on two layers (base + overlay),
// tag them, then derive base-skin rules AND overlay placement rules from the
// painting into the active ruleset. Deps come from editor.js:
//   state      - { rulesets, active } shared ruleset state
//   imageFor   - async (name) => HTMLImageElement (cached)
//   tileNames  - Promise<string[]> of all library tile names
//   pictureDefs - () => scenery picture defs: the built-in ones and those
//                 drawn in the Draw tab (renderer/data/scenery-pictures.json)
//   caseName   - the handover case the editor was opened on (--case), or null.
//                With one, the maps shown are the cases of
//                renderer/data/scenery-cases.json (a region's entrance has a
//                file of its own: map-files.cjs), whatever the ruleset, and
//                painter-maps.json is never read or written.
//
// With a look chosen, what stands on the cells is drawn by the game's own
// scenery code (renderer/scenery/, through redraw.js), so painting cells
// shows what the game would draw. The scenery layer places pictures by hand
// at free positions; they are saved on the map as `scenery`.
//
// Nothing is drawn at once: what changed is noted (redraw.js) and drawn with
// the next frame, only round the cells that were painted.
//
// A case may carry `palette: [names]`, the only tiles then offered, and
// `fixed: true`: it is neither resized, renamed nor deleted here.

import { createHistory, snapshotLayers } from './history.js'
import { deriveRules } from './derive-rules.js'
import { renderSample } from './sample-preview.js'
import {
  serializeGrid, applyMap, renameMap, deleteMap,
  listMaps, getActive, getMap, cellText,
  ART, placeScenery, removeNearestScenery, sceneryWithin,
  extraOf, CASES, casesAsStore, casesOfStore,
} from './painter-maps.js'
import { LOOKS, DEFAULT_LOOK, KEEP_SEEN, pictureTiles } from '../../renderer/data/scenery.js'
import { backToFront } from '../../renderer/scenery/place.js'
import { buildPictures, ready } from '../../renderer/scenery/pictures.js'
import { drawItems } from '../../renderer/scenery/draw.js'
import { textPrompt } from './text-prompt.js'
import { toast } from './toast.js'
import { makeRedraw, makeStanding, namesOf } from './redraw.js'
import { splitTone } from '../../renderer/data/kaleva-tones.js'
import { setProperty, exportStructure } from './structure-lib.js'
import { brushStatus, bestCoveringRuleset } from './tag-edit.js'

// Merge a derived fragment into a ruleset: overwrite tile weights/tags and each
// painted tag's role + adjacency (+ overlays on base tags), but preserve any
// hand-authored allow/forbid/directional on tags that already exist. Unpainted
// tags are left untouched.
function mergeFragment(ruleset, frag) {
  ruleset.tiles = ruleset.tiles ?? {}
  ruleset.tags = ruleset.tags ?? {}
  for (const [name, def] of Object.entries(frag.tiles)) ruleset.tiles[name] = def
  for (const [tag, def] of Object.entries(frag.tags)) {
    const existing = ruleset.tags[tag]
    if (!existing) { ruleset.tags[tag] = def; continue }
    const merged = { ...existing, role: def.role, adjacency: def.adjacency }
    if (def.overlays) merged.overlays = def.overlays
    ruleset.tags[tag] = merged
  }
}

const CELL = 26  // px per cell on the paint canvas
const REMOVE_WITHIN = 24   // art pixels: a right-click further than this from every picture removes none

export function initMapPainter({ state, imageFor, tileNames, pictureDefs, caseName = null }) {
  const canvas = document.getElementById('paint-canvas')
  const ctx = canvas.getContext('2d')
  const paletteEl = document.getElementById('paint-palette')
  const wInput = document.getElementById('paint-w')
  const hInput = document.getElementById('paint-h')
  const resizeBtn = document.getElementById('paint-resize')

  const blank = (w, h) => Array.from({ length: h }, () => Array.from({ length: w }, () => null))
  const grid = {
    base: blank(Number(wInput.value), Number(hInput.value)),
    overlay: blank(Number(wInput.value), Number(hInput.value)),
    props: blank(Number(wInput.value), Number(hInput.value)),
    scenery: [],             // pictures placed by hand: [{ pic, x, y, flip }], art pixels
  }
  let mapExtra = {}          // what the map carries beside its layers (a case's note, look, world): saved back with it
  let active = null          // active brush tile name; null = eraser
  let eraseBtn = null        // the ✖ erase palette button (for active styling)
  let layer = 'base'         // 'base' | 'overlay' | 'properties' | 'scenery' — what a click changes
  let propMode = 'collision'        // collision | interaction | structure
  let collisionVal = 'walkable'
  let interactionVal = 'door'
  let painting = false
  const images = new Map()   // name -> Image
  const redraw = makeRedraw({ draw: box => render(box) })
  const standing = makeStanding()   // what the look makes of the cells, as last drawn

  // --- Undo/redo (one stroke or resize = one step) ---
  const history = createHistory(50)
  const undoBtn = document.getElementById('paint-undo')
  const redoBtn = document.getElementById('paint-redo')
  function updateHistoryButtons() {
    undoBtn.disabled = !history.canUndo
    redoBtn.disabled = !history.canRedo
  }
  function resetHistory() { history.clear(); updateHistoryButtons() }
  // one step back restores the pictures placed by hand too
  const snapshot = () => ({ ...snapshotLayers(grid), scenery: grid.scenery.map(s => ({ ...s })) })
  function restoreSnapshot(snap) {
    grid.base = snap.base
    grid.overlay = snap.overlay
    grid.props = snap.props
    grid.scenery = snap.scenery ?? []
    wInput.value = grid.base[0].length
    hInput.value = grid.base.length
    sizeCanvas(); redraw.all()
    persistDebounced()
    updateHistoryButtons()
  }
  function doUndo() {
    const snap = history.undo(snapshot())
    if (snap) restoreSnapshot(snap)
  }
  function doRedo() {
    const snap = history.redo(snapshot())
    if (snap) restoreSnapshot(snap)
  }
  undoBtn.addEventListener('click', doUndo)
  redoBtn.addEventListener('click', doRedo)
  window.addEventListener('keydown', (e) => {
    if (document.getElementById('build-view').style.display === 'none') return
    const t = e.target
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return
    if (!(e.ctrlKey || e.metaKey)) return
    const key = e.key.toLowerCase()
    if (key === 'z' && !e.shiftKey) { e.preventDefault(); doUndo() }
    else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); doRedo() }
  })

  // --- Painted-map persistence (issue #2) ---
  const pickerEl = document.getElementById('paint-map-picker')
  let store = {}             // { ruleset: { active, maps } } loaded from disk
  let loadedRuleset = null   // the ruleset whose map is currently in the grid
  let activeMap = null       // the map name currently in the grid
  let statusEl = null        // status text inside the picker (created once, reused)
  let saveTimer = null
  const DEFAULT_W = 16, DEFAULT_H = 12   // blank-map size when none is implied

  const sanitizeMapName = (raw) =>
    (raw ?? '').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '')

  const setStatus = (t) => { if (statusEl) statusEl.textContent = t }

  function currentSerialized() { return { ...serializeGrid(grid.base, grid.overlay, grid.props, grid.scenery), ...mapExtra } }

  function loadGrid(map) {
    grid.base = map.base.map(r => r.slice())
    grid.overlay = map.overlay.map(r => r.slice())
    grid.props = map.props ? map.props.map(r => r.map(c => (c ? { ...c } : null))) : blank(map.w, map.h)
    grid.scenery = (map.scenery ?? []).map(s => ({ ...s }))
    if (grid.scenery.length) ensurePictures()
    // a case says where it lies in the world and which look to show it under
    mapExtra = structuredClone(extraOf(map))
    Object.assign(world, { offX: 0, offY: 0, seed: 0 }, mapExtra.world)
    if (Object.hasOwn(LOOKS, mapExtra.look ?? '')) setLook(mapExtra.look)
    offerTiles()
    wInput.value = map.w
    hInput.value = map.h
    sizeCanvas(); redraw.all()
    // (and which cell to open on)
    if (mapExtra.start) {
      const stage = canvas.parentElement, { x, y } = mapExtra.start
      stage.scrollTo((x + 0.5) * CELL + canvas.offsetLeft - stage.offsetLeft - stage.clientWidth / 2, (y + 0.5) * CELL + canvas.offsetTop - stage.offsetTop - stage.clientHeight / 2)
    }
    // Fetch every tile image the map references; ensureImage re-renders as
    // each arrives, so the saved painting appears without user interaction.
    const used = new Set([...grid.base.flat(), ...grid.overlay.flat()].filter(Boolean))
    for (const name of used) ensureImage(name)
    resetHistory()
  }

  // Single funnel for disk writes: always cancels any pending debounced save so a
  // mutation can't be clobbered by a stale timer firing against post-change state.
  function saveStore() {
    clearTimeout(saveTimer)
    saveTimer = null
    // a case session saves its cases, and nothing else
    return caseName ? window.editorAPI.saveSceneryCases(casesOfStore(store)) : window.editorAPI.savePainterMaps(store)
  }
  function persistNow() {
    if (!loadedRuleset || !activeMap) { clearTimeout(saveTimer); return }
    applyMap(store, loadedRuleset, activeMap, currentSerialized())
    setStatus('saving…')
    saveStore().then(() => setStatus('saved ✓')).catch(() => setStatus('save failed'))
  }
  function persistDebounced() {
    if (!loadedRuleset || !activeMap) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(persistNow, 400)
  }
  // (the window closed right after a stroke: what still waits is saved first)
  window.addEventListener('beforeunload', () => { if (saveTimer) persistNow() })

  function sizeCanvas() {
    canvas.width = grid.base[0].length * CELL
    canvas.height = grid.base.length * CELL
  }
  // --- Scenery: the look, the pictures, and what is placed by hand ---
  const lookSel = document.getElementById('paint-look')
  const pictureSel = document.getElementById('paint-picture')
  const flipBox = document.getElementById('paint-flip')
  const countEl = document.getElementById('scenery-count')
  const OFF = 'today'           // the look with no recipes: every cell draws its own tile, as the Build tab always did
  let lookName = OFF            // (one paints tiles: the game's look, DEFAULT_LOOK, is a choice in the list)
  let pictures = null           // the scenery pictures (renderer/scenery/pictures.js), built once they are needed
  let building = null           // the build under way
  let hover = null              // the art pixel under the pointer, on the scenery layer
  // Where the map lies in the world (the recipes scatter by world tile and
  // seed): a painted map counts its own cells and has seed 0, as the game's
  // maps without a world do.
  const world = { offX: 0, offY: 0, seed: 0 }

  // Build the pictures from their tiles' images. A tile that is not on disk
  // is passed over: its picture is then left out, and a look that needs it
  // draws as today until it is there (as in the game).
  function ensurePictures(again = false) {
    if (building && !again) return building
    const run = building = (async () => {
      const defs = pictureDefs()
      const sprites = {}
      await Promise.all(pictureTiles(defs).map(async name => {
        try { const img = await imageFor(name); if (img?.naturalWidth) sprites[name] = img } catch { /* not on disk */ }
      }))
      if (building !== run) return   // a later build took over
      // (made at the size they are drawn: copied, not stretched each time, and the same wherever a redraw cuts them)
      pictures = buildPictures(sprites, () => document.createElement('canvas'), defs, CELL / ART)
      renderPictureChooser()
      redraw.all()
    })()
    return building
  }
  // A picture drawn or redrawn in the Draw tab shows here at once.
  document.addEventListener('pictures-changed', () => { if (building) ensurePictures(true) })

  function renderPictureChooser() {
    const was = pictureSel.value
    pictureSel.innerHTML = ''
    for (const name of Object.keys(pictures ?? {}).filter(n => !n.endsWith('#flip')).sort()) pictureSel.add(new Option(name, name))
    if ([...pictureSel.options].some(o => o.value === was)) pictureSel.value = was
  }

  for (const name of Object.keys(LOOKS)) lookSel.add(new Option(name === OFF ? 'off (one tile to a cell)' : name === DEFAULT_LOOK ? `${name} (the game's)` : name, name))
  lookSel.value = lookName
  function setLook(name) {
    lookName = Object.hasOwn(LOOKS, name ?? '') ? name : OFF
    lookSel.value = lookName
    if (lookName !== OFF) ensurePictures()
    redraw.all()
  }
  lookSel.addEventListener('change', () => setLook(lookSel.value))

  // What the scenery code is to draw: null while every cell draws its own
  // tile and nothing is placed by hand (the Build tab as it always was).
  // A look whose pictures are not all built draws as today, as in the game.
  function sceneryNow() {
    const want = LOOKS[lookName]
    const drawn = Object.keys(want.recipes).length > 0
    if (!pictures || (!drawn && !grid.scenery.length && layer !== 'scenery')) return null
    return { look: drawn && ready(want, pictures) ? want : LOOKS[OFF], pictures }
  }

  // What stands on the cells `at`, in the game's order (render/tile-layer.js
  // drawOverGround): what lies on the ground, the cells that keep their own
  // tile, the standing pictures back to front (the ones placed by hand among
  // them), and last what no crown may hide.
  function drawStanding(sc, at) {
    const k = CELL / ART
    const items = [...standing.items(at), ...grid.scenery.map(s => ({ ...s, under: false }))].sort(backToFront)
    let n = 0
    while (n < items.length && items[n].under) n++
    const tile = (x, y, name) => { const img = images.get(name); if (img) ctx.drawImage(img, x * CELL, y * CELL, CELL, CELL) }
    drawItems(ctx, items.slice(0, n), sc.pictures, k)
    const late = []
    for (let y = at.y0; y <= at.y1; y++) for (let x = at.x0; x <= at.x1; x++) {
      const o = grid.overlay[y][x]
      if (!o) continue
      if (KEEP_SEEN.has(o)) late.push([x, y, o])
      else if (standing.own(x, y)) tile(x, y, o)
    }
    drawItems(ctx, items.slice(n), sc.pictures, k)
    for (const [x, y, o] of late) tile(x, y, o)
  }

  // On the scenery layer: a dot on every foot placed by hand (what a
  // right-click removes), and the chosen picture under the pointer.
  function drawSceneryHints(sc) {
    const k = CELL / ART
    ctx.fillStyle = '#ff5ccd'
    for (const s of grid.scenery) ctx.fillRect(Math.round(s.x * k) - 1, Math.round(s.y * k) - 1, 3, 3)
    if (!hover || !pictureSel.value) return
    ctx.globalAlpha = 0.6
    drawItems(ctx, [{ pic: pictureSel.value, x: hover.x, y: hover.y, flip: flipBox.checked }], sc.pictures, k)
    ctx.globalAlpha = 1
  }

  // The property marks of a cell (on the props layer).
  function drawProps(x, y) {
    const p = grid.props[y][x]
    if (p?.collision === 'wall')      { ctx.fillStyle = '#c0303060'; ctx.fillRect(x * CELL, y * CELL, CELL, CELL) }
    else if (p?.collision === 'walkable') { ctx.fillStyle = '#30a05060'; ctx.fillRect(x * CELL, y * CELL, CELL, CELL) }
    if (p?.interaction) {
      ctx.fillStyle = '#fff'
      ctx.font = `${CELL - 8}px monospace`
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(p.interaction.type === 'door' ? '⌷' : '◆', x * CELL + CELL / 2, y * CELL + CELL / 2)
    }
    if (p?.structure) { ctx.strokeStyle = '#5cf'; ctx.lineWidth = 2
      ctx.strokeRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2); ctx.lineWidth = 1 }
  }

  // Draw the map: all of it, or what has changed since the cells of `box` did.
  function render(box) {
    const h = grid.base.length, w = grid.base[0]?.length ?? 0, sc = sceneryNow(), nameAt = namesOf(grid)
    const at = sc ? standing.work({ look: sc.look, nameAt, w, h, ...world }, box) : box ?? { x0: 0, y0: 0, x1: w - 1, y1: h - 1 }
    countEl.textContent = grid.scenery.length ? `${grid.scenery.length} placed on this map` : ''
    ctx.save()
    ctx.beginPath()
    ctx.rect(at.x0 * CELL, at.y0 * CELL, (at.x1 - at.x0 + 1) * CELL, (at.y1 - at.y0 + 1) * CELL)
    ctx.clip()
    ctx.imageSmoothingEnabled = false
    for (let y = at.y0; y <= at.y1; y++) {
      for (let x = at.x0; x <= at.x1; x++) {
        ctx.fillStyle = '#15151d'
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL)
        const b = grid.base[y][x], bi = b && images.get(b)
        if (bi) ctx.drawImage(bi, x * CELL, y * CELL, CELL, CELL)
        if (sc) continue   // what stands on the cells comes after all the ground: a picture reaches over its neighbours
        const o = grid.overlay[y][x], oi = o && images.get(o)
        if (oi) ctx.drawImage(oi, x * CELL, y * CELL, CELL, CELL)
        if (layer === 'properties') drawProps(x, y)
        ctx.strokeStyle = layer === 'overlay' ? '#7fd6' : '#0006'
        ctx.strokeRect(x * CELL + 0.5, y * CELL + 0.5, CELL, CELL)
      }
    }
    if (sc) {
      drawStanding(sc, at)
      // the marks and the cell lines over the pictures, the lines fainter so the picture reads
      if (layer === 'properties') for (let y = at.y0; y <= at.y1; y++) for (let x = at.x0; x <= at.x1; x++) drawProps(x, y)
      ctx.lineWidth = 1
      ctx.strokeStyle = layer === 'overlay' ? '#7fd4' : '#0003'
      ctx.beginPath()
      for (let x = at.x0; x <= at.x1; x++) { ctx.moveTo(x * CELL + 0.5, at.y0 * CELL); ctx.lineTo(x * CELL + 0.5, (at.y1 + 1) * CELL) }
      for (let y = at.y0; y <= at.y1; y++) { ctx.moveTo(at.x0 * CELL, y * CELL + 0.5); ctx.lineTo((at.x1 + 1) * CELL, y * CELL + 0.5) }
      ctx.stroke()
      if (layer === 'scenery') drawSceneryHints(sc)
    }
    ctx.restore()
  }
  function gridUses(name) {
    return grid.base.some(r => r.includes(name)) || grid.overlay.some(r => r.includes(name))
  }
  async function ensureImage(name) {
    if (!name || images.has(name)) return
    images.set(name, await imageFor(name))
    if (gridUses(name)) redraw.all()
  }

  function markActive(name) {
    paletteEl.querySelectorAll('img').forEach(i => i.classList.toggle('active', i.dataset.name === name))
    if (eraseBtn) eraseBtn.classList.toggle('active', name == null)
  }
  function setActive(name) {
    active = name
    markActive(name)
    if (name) ensureImage(name)
    renderBrushStatus()
  }

  // Append one tile thumbnail to the palette (skip if already present), so a
  // tile saved in the Draw tab shows up here without restarting the editor.
  function addPaletteTile(name, src) {
    if (paletteEl.querySelector(`img[data-name="${CSS.escape(name)}"]`)) return
    const img = document.createElement('img')
    img.src = src
    img.title = name
    img.dataset.name = name
    img.addEventListener('click', () => setActive(name))
    paletteEl.appendChild(img)
  }
  // The tiles on offer: every one there is, or those the case names.
  let library = [], offered = null
  function offerTiles() {
    const names = mapExtra.palette ?? library
    if (names === offered) return
    offered = names
    buildPalette(names)
  }
  async function buildPalette(names) {
    paletteEl.innerHTML = ''
    eraseBtn = document.createElement('button')
    eraseBtn.className = 'erase'
    eraseBtn.textContent = '✖ erase'
    eraseBtn.addEventListener('click', () => setActive(null))
    paletteEl.appendChild(eraseBtn)
    for (const name of names) {
      // (a case may name one that is not on disk; ground in other colours has no file)
      const src = splitTone(name).tone ? (await imageFor(name)).src : await window.editorAPI.readTile(name).catch(() => null)
      if (offered !== names) return   // another list is being put up
      if (src) addPaletteTile(name, src)
    }
    markActive(active)   // reflect the current brush (null = erase) after a rebuild
  }
  // A tile saved elsewhere in the editor (Draw tab) becomes paintable here.
  document.addEventListener('tile-saved', async ({ detail: { name } }) => { if (!mapExtra.palette) addPaletteTile(name, await window.editorAPI.readTile(name)) })

  function setLayer(which) {
    layer = which
    document.getElementById('layer-base').classList.toggle('on', which === 'base')
    document.getElementById('layer-overlay').classList.toggle('on', which === 'overlay')
    document.getElementById('layer-properties').classList.toggle('on', which === 'properties')
    document.getElementById('layer-scenery').classList.toggle('on', which === 'scenery')
    document.getElementById('prop-controls').style.display = which === 'properties' ? 'block' : 'none'
    document.getElementById('scenery-controls').style.display = which === 'scenery' ? 'block' : 'none'
    hover = null
    if (which === 'scenery') ensurePictures()
    redraw.all()
  }
  document.getElementById('layer-base').addEventListener('click', () => setLayer('base'))
  document.getElementById('layer-overlay').addEventListener('click', () => setLayer('overlay'))
  document.getElementById('layer-properties').addEventListener('click', () => setLayer('properties'))
  document.getElementById('layer-scenery').addEventListener('click', () => setLayer('scenery'))

  document.querySelectorAll('#prop-mode [data-prop]').forEach(btn =>
    btn.addEventListener('click', () => {
      propMode = btn.dataset.prop
      document.querySelectorAll('#prop-mode [data-prop]').forEach(b => b.classList.toggle('on', b === btn))
      // The label now lives inside each value row, so only the rows toggle.
      document.getElementById('prop-collision-vals').style.display = propMode === 'collision' ? 'flex' : 'none'
      document.getElementById('prop-interaction-vals').style.display = propMode === 'interaction' ? 'flex' : 'none'
    }))
  document.querySelectorAll('#prop-collision-vals [data-collision]').forEach(btn =>
    btn.addEventListener('click', () => {
      collisionVal = btn.dataset.collision
      document.querySelectorAll('#prop-collision-vals [data-collision]').forEach(b => b.classList.toggle('on', b === btn))
    }))
  document.querySelectorAll('#prop-interaction-vals [data-interaction]').forEach(btn =>
    btn.addEventListener('click', () => {
      interactionVal = btn.dataset.interaction
      document.querySelectorAll('#prop-interaction-vals [data-interaction]').forEach(b => b.classList.toggle('on', b === btn))
    }))

  function mkBtn(label, onClick) {
    const b = document.createElement('button')
    b.textContent = label
    b.disabled = !loadedRuleset || !!mapExtra.fixed
    b.addEventListener('click', onClick)
    return b
  }

  function renderPicker() {
    pickerEl.innerHTML = ''
    for (const el of [wInput, hInput, resizeBtn]) el.disabled = !!mapExtra.fixed
    const sel = document.createElement('select')
    sel.style.flex = '1'
    for (const n of (loadedRuleset ? listMaps(store, loadedRuleset) : [])) {
      const o = document.createElement('option')
      o.value = o.textContent = n
      o.selected = n === activeMap
      sel.appendChild(o)
    }
    sel.disabled = !loadedRuleset
    sel.addEventListener('change', () => switchMap(sel.value))

    // Reuse one status node so an in-flight 'saving…' → 'saved ✓' message set
    // from an async save survives the re-render that follows a picker action.
    if (!statusEl) {
      statusEl = document.createElement('span')
      statusEl.style.cssText = 'color:#7a7; font-size:11px; width:100%'
    }

    pickerEl.append(sel, mkBtn('+ new', onNew), mkBtn('✎', onRename), mkBtn('🗑', onDelete), statusEl)
    if (caseName) {
      // what this session works on, and what whoever prepared the case asks for
      const note = document.createElement('div')
      note.id = 'paint-case-note'
      note.style.cssText = 'color:#7fd; font-size:11px; width:100%'
      note.textContent = `handover case${mapExtra.note ? `: ${mapExtra.note}` : ''}`
      pickerEl.append(note)
    }
  }

  function switchMap(name) {
    persistNow()
    activeMap = name
    const map = getMap(store, loadedRuleset, name)
    if (map) loadGrid(map)
    store[loadedRuleset].active = name
    saveStore()
    renderPicker()
  }

  async function onNew() {
    if (!loadedRuleset) return
    const name = sanitizeMapName(await textPrompt('New map name (e.g. corner-variant):'))
    if (!name) return
    if (listMaps(store, loadedRuleset).includes(name)) { setStatus(`"${name}" already exists`); return }
    persistNow()                 // flush the outgoing map
    const w = (Number(wInput.value) | 0) || DEFAULT_W
    const h = (Number(hInput.value) | 0) || DEFAULT_H
    grid.base = blank(w, h)
    grid.overlay = blank(w, h)
    grid.props = blank(w, h)
    grid.scenery = []
    mapExtra = {}
    activeMap = name
    sizeCanvas(); redraw.all()
    resetHistory()
    persistNow()                 // seed the new (empty) map
    renderPicker()
  }

  async function onRename() {
    if (!loadedRuleset || !activeMap) return
    const name = sanitizeMapName(await textPrompt(`Rename "${activeMap}" to:`))
    if (!name || name === activeMap) return
    if (listMaps(store, loadedRuleset).includes(name)) { setStatus(`"${name}" already exists`); return }
    renameMap(store, loadedRuleset, activeMap, name)
    activeMap = name
    saveStore()
    setStatus('renamed')
    renderPicker()
  }

  function onDelete() {
    if (!loadedRuleset || !activeMap) return
    if (!confirm(`Delete map "${activeMap}"?`)) return
    deleteMap(store, loadedRuleset, activeMap)
    activeMap = getActive(store, loadedRuleset)
    const map = activeMap && getMap(store, loadedRuleset, activeMap)
    if (map) loadGrid(map)
    else {
      // Deleted the last map — start a fresh blank "main".
      activeMap = 'main'
      grid.base = blank(DEFAULT_W, DEFAULT_H); grid.overlay = blank(DEFAULT_W, DEFAULT_H); grid.props = blank(DEFAULT_W, DEFAULT_H)
      grid.scenery = []
      mapExtra = {}
      sizeCanvas(); redraw.all()
      resetHistory()
      applyMap(store, loadedRuleset, 'main', currentSerialized())
    }
    saveStore()
    setStatus('deleted')
    renderPicker()
  }

  function loadActiveMapFor(ruleset) {
    loadedRuleset = ruleset
    if (!ruleset) { activeMap = null; renderPicker(); return }
    let name = getActive(store, ruleset)
    if (!name) {
      // Seed "main" from the current grid (preserves any in-memory painting).
      name = 'main'
      applyMap(store, ruleset, name, currentSerialized())
      saveStore()
    }
    activeMap = name
    // Heal a stale active pointer in-memory (getActive is a pure getter and may
    // have fallen back to the first map); the corrected value persists on next save.
    if (store[ruleset]) store[ruleset].active = name
    const map = getMap(store, ruleset, name)
    if (map) loadGrid(map)
    renderPicker()
  }

  function cellAt(ev) {
    const r = canvas.getBoundingClientRect()
    return { x: Math.floor((ev.clientX - r.left) / CELL), y: Math.floor((ev.clientY - r.top) / CELL) }
  }
  function paint(ev) {
    const { x, y } = cellAt(ev)
    if (grid.base[y]?.[x] === undefined) return
    if (layer === 'properties') {
      const payload = propMode === 'collision' ? collisionVal
        : propMode === 'interaction' ? interactionVal : undefined
      grid.props[y][x] = setProperty(grid.props[y][x], propMode, payload)
    } else {
      grid[layer][y][x] = active     // active === null erases the active layer's slot
    }
    redraw.touch(x, y)
    persistDebounced()
  }
  // The scenery layer: a click places the chosen picture with its foot at
  // the pointer, a right-click removes the nearest one.
  function artAt(ev) {
    const r = canvas.getBoundingClientRect()
    return { x: Math.floor((ev.clientX - r.left) / CELL * ART), y: Math.floor((ev.clientY - r.top) / CELL * ART) }
  }
  const touchArt = ({ x, y }) => redraw.touch(Math.floor(x / ART), Math.floor(y / ART))
  function sceneryClick(ev) {
    const { x, y } = artAt(ev)
    let next = grid.scenery
    if (ev.button === 2) next = removeNearestScenery(grid.scenery, x, y, REMOVE_WITHIN)
    else if (ev.button === 0 && pictureSel.value) next = placeScenery(grid.scenery, pictureSel.value, x, y, flipBox.checked)
    if (next === grid.scenery) return
    history.push(snapshot())
    updateHistoryButtons()
    for (const s of [...grid.scenery, ...next]) if (grid.scenery.includes(s) !== next.includes(s)) touchArt(s)
    grid.scenery = next
    persistDebounced()
  }
  canvas.addEventListener('contextmenu', e => { if (layer === 'scenery') e.preventDefault() })
  // the chosen picture under the pointer: away from where it was, and where it is now
  function hoverAt(at) {
    if (hover) touchArt(hover)
    hover = at
    if (hover) touchArt(hover)
  }
  // the cell under the pointer, in words
  const cellEl = document.getElementById('paint-cell')
  function tellCell(ev) {
    const { x, y } = cellAt(ev), text = cellText(grid, x, y)
    if (cellEl.textContent !== text) cellEl.textContent = text
  }
  canvas.addEventListener('mouseleave', () => { hoverAt(null); cellEl.textContent = '' })
  flipBox.addEventListener('change', () => redraw.all())

  canvas.addEventListener('mousedown', e => {
    if (layer === 'scenery') { sceneryClick(e); return }
    history.push(snapshot())
    updateHistoryButtons()
    painting = true
    paint(e)
    tellCell(e)
  })
  canvas.addEventListener('mousemove', e => {
    if (layer === 'scenery') hoverAt(artAt(e))
    else if (painting) paint(e)
    tellCell(e)
  })
  window.addEventListener('mouseup', () => { painting = false })

  resizeBtn.addEventListener('click', () => {
    history.push(snapshot())
    updateHistoryButtons()
    const w = Math.max(2, Math.min(60, Number(wInput.value) | 0))
    const h = Math.max(2, Math.min(40, Number(hInput.value) | 0))
    const resize = (g) => Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => g[y]?.[x] ?? null))
    grid.base = resize(grid.base)
    grid.overlay = resize(grid.overlay)
    grid.props = resize(grid.props)
    grid.scenery = sceneryWithin(grid.scenery, w, h)
    sizeCanvas(); redraw.all()
    persistDebounced()
  })

  const taggingEl = document.getElementById('paint-tagging')
  const reportEl = document.getElementById('derive-report')
  const previewCanvas = document.getElementById('paint-preview')

  // Read-only read-out of the active brush. Tag editing lives in the Rules tab;
  // clicking here hands this tile over to it, so retagging mid-paint is one
  // click out and one click back.
  function renderBrushStatus() {
    const rs = state.rulesets[state.active]
    const st = brushStatus(rs, active)
    // The markup still carries .label from before this migration: display:block
    // makes .rlab's flex basis inert, and text-transform:uppercase would render
    // TILE_0048 · CASTLE.FLOOR — the identifier case-folding .grp.ident exists
    // to prevent. Claim the element as a .row here.
    taggingEl.className = 'row'
    taggingEl.innerHTML = ''
    const lab = document.createElement('span')
    lab.className = 'rlab'
    lab.textContent = 'brush'
    const val = document.createElement('span')
    val.style.cssText = 'flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap'
    // `untagged` already means "there is a brush and it has no tag", so no
    // separate emptiness check is needed here.
    val.style.color = st.untagged ? '#d9a441' : '#9a9'
    val.textContent = st.text
    if (active) {
      val.style.cursor = 'pointer'
      // The row clips at 240px and the tag is the half that disappears, so the
      // tooltip has to carry the whole thing, not just the affordance.
      val.title = `${st.text} — open in Rules`
      val.addEventListener('click', () => {
        if (!rs) { toast('Create a ruleset first (+ new in the header).', 'error'); return }
        document.dispatchEvent(new CustomEvent('assign-tile', { detail: { tile: active, tag: st.tag } }))
      })
    }
    taggingEl.append(lab, val)
  }

  function tileMetaFromRuleset(rs) {
    const meta = new Map()
    for (const [name, def] of Object.entries(rs.tiles ?? {})) {
      const tag0 = def.tags?.[0]
      const role = tag0 && rs.tags?.[tag0]?.role
      if (def.tags?.length && role) meta.set(name, { role, tags: def.tags })
    }
    return meta
  }

  async function refreshPreview() {
    const rs = state.rulesets[state.active]
    if (!rs) return
    await Promise.all(Object.keys(rs.tiles ?? {}).map(ensureImage))
    renderSample(previewCanvas, rs, images)
  }

  // A derive that reports nothing in the same dim grey as a success reads as a
  // dead button. Failures go amber; the next success clears it.
  function fail(msg) { reportEl.style.color = '#d9a441'; reportEl.textContent = msg }
  function ok(msg)   { reportEl.style.color = '#9a9';    reportEl.textContent = msg }

  document.getElementById('derive-btn').addEventListener('click', async () => {
    persistNow()
    const rs = state.rulesets[state.active]
    if (!rs) { fail('Select or create a ruleset first (top bar).'); return }
    const frag = deriveRules(grid.base, grid.overlay, tileMetaFromRuleset(rs))
    if (Object.keys(frag.tiles).length === 0) {
      // Say which ruleset came up empty and which one actually knows these
      // tiles. A painting stored under one ruleset but derived under another
      // yields nothing, and the old "paint some tagged tiles first" blamed the
      // user for the one thing they had already done.
      const painted = new Set([...grid.base.flat(), ...grid.overlay.flat()].filter(Boolean))
      const best = bestCoveringRuleset(state.rulesets, painted, state.active)
      fail(painted.size === 0
        ? 'Nothing derived — the canvas is empty.'
        : `Nothing derived — none of the ${painted.size} painted tiles are tagged in "${state.active}".` +
          (best
            ? ` ${best.count} of them are tagged in "${best.name}" — switch ruleset in the header.`
            : ' Tag them in the Rules tab.'))
      return
    }
    mergeFragment(rs, frag)
    try {
      await window.editorAPI.saveRulesets(state.rulesets)
      document.dispatchEvent(new Event('ruleset-changed'))
      const adj = Object.values(frag.tags).reduce((s, t) =>
        s + ['n', 'e', 's', 'w'].reduce((a, d) => a + Object.keys(t.adjacency[d]).length, 0), 0)
      ok(`Derived ${Object.keys(frag.tiles).length} tiles, ${Object.keys(frag.tags).length} tags, ${adj} adjacencies` +
        (frag.skipped ? ` — ${frag.skipped} untagged cells skipped` : ''))
      refreshPreview()
    } catch (err) {
      fail(`Save failed: ${err.message}`)
    }
  })
  document.getElementById('paint-reroll').addEventListener('click', refreshPreview)

  document.getElementById('export-structure').addEventListener('click', async () => {
    const reportEl = document.getElementById('export-report')
    const name = sanitizeMapName(document.getElementById('structure-name').value)
    if (!name) { reportEl.textContent = 'Enter a structure name first.'; return }
    const rs = state.rulesets[state.active]
    const structure = exportStructure(grid.base, grid.overlay, grid.props, tileMetaFromRuleset(rs ?? { tiles: {}, tags: {} }))
    if (!structure) { reportEl.textContent = 'Mark some cells as "structure" (and paint a base tile there) first.'; return }
    const depth = Number(document.getElementById('structure-depth').value) | 0
    if (depth >= 1 && depth <= 10) structure.targetDepth = depth
    try {
      const store = (await window.editorAPI.loadStructures()) ?? {}
      store[name] = structure
      await window.editorAPI.saveStructures(store)
      reportEl.textContent = `Saved "${name}" — ${structure.cells.length} cells, ${structure.w}×${structure.h}` +
        (structure.targetDepth ? ` → depth ${structure.targetDepth}` : '')
    } catch (err) {
      reportEl.textContent = `Save failed: ${err?.message ?? err}`
    }
  })

  // Ignore ruleset-changed until the store has loaded from disk: initRulesets()
  // is async, so its initial dispatch can arrive before loadPainterMaps()
  // resolves. Acting early would seed a blank "main" against an empty store and
  // save it over the real file. The load IIFE below performs the first load.
  //
  // Also ignore it when the ruleset didn't actually switch: the Build tab's own
  // "Derive rules" button and the Draw tab's "Save tile" both dispatch this event
  // after saving, but neither changes state.active. Reloading anyway would wipe
  // the undo/redo history (loadActiveMapFor -> loadGrid -> resetHistory) for no
  // reason — derive already flushed via persistNow() above, and tile-save doesn't
  // touch the painter-maps store at all, so a same-ruleset dispatch is a data
  // no-op here and skipping it just avoids losing history and a pointless redraw.
  let storeLoaded = false
  document.addEventListener('ruleset-changed', () => {
    if (!storeLoaded) return
    if (caseName) return           // a case belongs to no ruleset: switching one changes no map
    if (state.active === loadedRuleset) return
    persistNow()                 // flush the outgoing ruleset's map first
    loadActiveMapFor(state.active)
  })

  document.addEventListener('rules-edited', renderBrushStatus)
  document.addEventListener('ruleset-changed', renderBrushStatus)
  renderBrushStatus()

  tileNames.then(names => { library = names; offerTiles() }).catch(err => {
    console.error('[map-painter] palette load failed:', err)
    toast('Could not load Build palette: ' + (err?.message ?? err), 'error')
  })
  sizeCanvas()
  redraw.all()
  renderPicker()                 // disabled placeholder until the store loads
  ;(async () => {
    try {
      store = caseName
        ? casesAsStore((await window.editorAPI.loadSceneryCases()) ?? {}, caseName)
        : (await window.editorAPI.loadPainterMaps()) ?? {}
    } catch (err) {
      console.error('[map-painter] painter-maps load failed:', err)
      toast('Could not load saved maps: ' + (err?.message ?? err), 'error')
      store = caseName ? casesAsStore({}, caseName) : {}
    }
    storeLoaded = true
    if (!caseName) { loadActiveMapFor(state.active); return }
    // A case that is not in the file is not made up: the painter stays
    // empty and saves nothing (no map is loaded, so nothing persists).
    if (!getMap(store, CASES, caseName)) {
      toast(`No case "${caseName}" in renderer/data/scenery-cases.json`, 'error')
      loadActiveMapFor(null)
      return
    }
    loadActiveMapFor(CASES)
  })()
}
