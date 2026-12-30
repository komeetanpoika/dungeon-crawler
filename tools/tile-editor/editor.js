import { PixelEditor, gridCanvas } from './pixel-editor.js'
import { dataURLToImageData, extractPalette } from './palette.js'
import { buildLibrary } from './library.js'
import {
  SIZE, sanitizeTileName, tileNameHint, canWrap, validSize, imageDataToGrid,
  splitPieces, joinPieces, pictureEntry, sanitizePictureName, pictureNameProblem, toneTile,
} from './lib.js'
import { PICTURES } from '../../renderer/data/scenery.js'
import { splitTone } from '../../renderer/data/kaleva-tones.js'
import { pictureDefsFromFile, withFilePictures, pictureBox, pieceTile } from '../../renderer/scenery/pictures.js'
import { fitsBox } from '../../renderer/scenery/place.js'
import { initRulesUI } from './rules-ui.js'
import { renderSample } from './sample-preview.js'
import { textPrompt } from './text-prompt.js'
import { initMapPainter } from './map-painter.js'
import { toast } from './toast.js'

const drawView = document.getElementById('draw-view')
const rulesView = document.getElementById('rules-view')
const tabDraw = document.getElementById('tab-draw')
const tabRules = document.getElementById('tab-rules')
const saveTileBtn = document.getElementById('save-tile')
const saveRulesBtn = document.getElementById('save-rules')
const buildView = document.getElementById('build-view')
const tabBuild = document.getElementById('tab-build')
let library   // set once buildLibrary resolves; declared here so showTab can reach it
// `--editor --case <name>` (main.cjs): the editor opened on a handover case
// (tools/scenery-lab/handover.mjs). It starts in the Build tab, on the case.
const caseName = new URLSearchParams(location.search).get('case')
// Every tile on disk, for the Draw and Rules tabs, takes some seconds to read
// and holds the page meanwhile: in a case session it waits until one of those
// tabs is first shown.
let wantTiles = null
const tilesWanted = caseName ? new Promise(res => { wantTiles = res }) : Promise.resolve()

function showTab(tab) {
  drawView.style.display  = tab === 'draw'  ? 'flex' : 'none'
  rulesView.style.display = tab === 'rules' ? 'flex' : 'none'
  buildView.style.display = tab === 'build' ? 'flex' : 'none'
  tabDraw.classList.toggle('active',  tab === 'draw')
  tabRules.classList.toggle('active', tab === 'rules')
  tabBuild.classList.toggle('active', tab === 'build')
  saveTileBtn.style.display     = tab === 'draw'  ? '' : 'none'
  saveRulesBtn.style.display    = tab === 'rules' ? '' : 'none'
  // The shared bottom library strip belongs to the Draw tab only.
  document.getElementById('library-bar').style.display = tab === 'build' ? 'none' : ''
  library?.setPickMode(null)   // a mode must never survive leaving the tab that set it
  if (tab !== 'build') wantTiles?.()
  document.dispatchEvent(new CustomEvent('tab-changed', { detail: { tab } }))
}
tabDraw.addEventListener('click', () => showTab('draw'))
tabRules.addEventListener('click', () => showTab('rules'))
tabBuild.addEventListener('click', () => showTab('build'))
// The Build tab hands its brush to the Rules tab to be tagged.
document.addEventListener('assign-tile', () => showTab('rules'))
if (caseName) document.title = `Tile Editor: case ${caseName}`
showTab(caseName ? 'build' : 'draw')

const preview1x = document.getElementById('preview-1x')
const preview3x = document.getElementById('preview-3x')

const preview3xCap = document.getElementById('preview-3x-cap')

function renderPreviews() {
  const tile = pixelEditor.toCanvas()
  preview1x.width = tile.width
  preview1x.height = tile.height
  preview1x.getContext('2d').drawImage(tile, 0, 0)
  const c3 = preview3x.getContext('2d')
  if (canWrap(tile.width, tile.height)) {
    // a tile repeats: show it meeting itself
    preview3x.width = preview3x.height = 96
    c3.imageSmoothingEnabled = false
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++)
      c3.drawImage(tile, x * 32, y * 32, 32, 32)
    preview3xCap.textContent = '3×3 seamless'
  } else {
    // a picture stands alone: show it at the game's size (two screen pixels to one)
    preview3x.width = tile.width * 2
    preview3x.height = tile.height * 2
    c3.imageSmoothingEnabled = false
    c3.drawImage(tile, 0, 0, tile.width * 2, tile.height * 2)
    preview3xCap.textContent = 'as in the game'
  }
}

const pixelEditor = new PixelEditor(document.getElementById('pixel-canvas'), {
  onChange: () => { renderPreviews(); syncDrawing() },
  onPickColor: (hex) => setActiveColor(hex),
})

let activeColor = '#5a5a72ff'
function setActiveColor(hex) {
  activeColor = hex.length === 7 ? hex + 'ff' : hex
  pixelEditor.color = activeColor
  document.querySelectorAll('#palette .swatch').forEach(s =>
    s.classList.toggle('active', s.dataset.color === activeColor))
}

// Toolbar
document.querySelectorAll('#toolbar [data-tool]').forEach(btn => {
  btn.addEventListener('click', () => {
    pixelEditor.tool = btn.dataset.tool
    document.querySelectorAll('#toolbar [data-tool]').forEach(b =>
      b.classList.toggle('active', b === btn))
    pixelEditor.render()   // the foot marker shows while the foot tool is held
  })
})
document.getElementById('undo').addEventListener('click', () => pixelEditor.undo())
document.getElementById('redo').addEventListener('click', () => pixelEditor.redo())
const wrapBtn = document.getElementById('wrap-toggle')
function syncWrap() {
  // only a single tile wraps; a picture larger than that never does
  wrapBtn.disabled = !canWrap(pixelEditor.w, pixelEditor.h)
  wrapBtn.textContent = pixelEditor.wrapping ? '⟳ wrap ON' : '⟳ wrap OFF'
  wrapBtn.classList.toggle('on', pixelEditor.wrapping)
}
wrapBtn.addEventListener('click', () => {
  pixelEditor.wrap = !pixelEditor.wrap
  syncWrap()
})
document.getElementById('custom-color').addEventListener('input', e =>
  setActiveColor(e.target.value))

renderPreviews()

// Live validity hint for the tile name; Save tile stays disabled until usable.
const tileNameInput = document.getElementById('tile-name')
const tileNameHintEl = document.getElementById('tile-name-hint')
function updateTileNameHint() {
  // a tile is 16x16: a larger drawing is saved as a picture (below)
  const { valid, text } = canWrap(pixelEditor.w, pixelEditor.h)
    ? tileNameHint(tileNameInput.value)
    : { valid: false, text: 'a picture: saved below' }
  tileNameHintEl.textContent = text
  tileNameHintEl.style.color = valid ? '#7a7' : '#c66'
  saveTileBtn.disabled = !valid
}
tileNameInput.addEventListener('input', updateTileNameHint)
updateTileNameHint()

// Cache of name → ImageData for every tile on disk; reused by the library
// strip and load-as-base in later tasks.
const tileImageData = new Map()

// name → Image for the sample preview
const tileImages = new Map()

async function loadAllTiles() {
  const names = await window.editorAPI.listTiles()
  await Promise.all(names.map(async name => {
    const dataURL = await window.editorAPI.readTile(name)
    tileImageData.set(name, await dataURLToImageData(dataURL))
  }))
  return names
}

function renderPalette(colors) {
  const el = document.getElementById('palette')
  el.innerHTML = ''
  for (const color of colors) {
    const sw = document.createElement('div')
    sw.className = 'swatch'
    sw.dataset.color = color
    sw.style.background = color
    sw.addEventListener('click', () => setActiveColor(color))
    el.appendChild(sw)
  }
}

async function initTiles() {
  const names = await loadAllTiles()
  renderPalette(extractPalette([...tileImageData.values()]))
  return names
}

const tilesReady = tilesWanted.then(initTiles)
tilesReady.catch(err => {
  console.error('[tile-editor] palette load failed:', err)
  toast('Could not load tiles: ' + (err?.message ?? err), 'error')
})

tilesReady.then(async names => {
  library = await buildLibrary(names, {
    onPick: (name) => {
      const data = tileImageData.get(name)
      if (data) pixelEditor.loadImageData(data)
      // Force a conscious new name — originals are never overwritten.
      tileNameInput.value = ''
      updateTileNameHint()
    },
  })
})

const state = { rulesets: {}, active: null }
const rulesetSelect = document.getElementById('ruleset-select')

function renderRulesetSelect() {
  rulesetSelect.innerHTML = ''
  for (const name of Object.keys(state.rulesets)) {
    const opt = document.createElement('option')
    opt.value = name
    opt.textContent = name
    opt.selected = name === state.active
    rulesetSelect.appendChild(opt)
  }
}

rulesetSelect.addEventListener('change', () => {
  state.active = rulesetSelect.value
  document.dispatchEvent(new Event('ruleset-changed'))
})

document.getElementById('new-ruleset').addEventListener('click', async () => {
  const name = ((await textPrompt('Ruleset name (e.g. catacombs):')) ?? '').trim().toLowerCase()
  if (!name) return
  if (!state.rulesets[name]) state.rulesets[name] = { tiles: {}, tags: {} }
  state.active = name
  renderRulesetSelect()
  document.dispatchEvent(new Event('ruleset-changed'))
})

async function initRulesets() {
  try {
    state.rulesets = (await window.editorAPI.loadRulesets()) ?? {}
  } catch (err) {
    console.error('[tile-editor] ruleset load failed:', err)
    toast('Could not load rulesets: ' + (err?.message ?? err), 'error')
    state.rulesets = {}
  }
  state.active = Object.keys(state.rulesets)[0] ?? null
  renderRulesetSelect()
  document.dispatchEvent(new Event('ruleset-changed'))
}
initRulesets()

document.getElementById('save-tile').addEventListener('click', async () => {
  const name = sanitizeTileName(tileNameInput.value)
  if (!name) return   // Save is disabled while the name is invalid
  if (await window.editorAPI.tileExists(name) &&
      !confirm(`${name}.png already exists. Overwrite it?`)) return
  try {
    const dataURL = pixelEditor.toCanvas().toDataURL('image/png')
    await window.editorAPI.saveTile(name, dataURL)
    tileImageData.set(name, await dataURLToImageData(dataURL))
    tileImages.delete(name)
    if (library) library.add(name, dataURL)
    // Surface the new tile everywhere it can be used (Draw library above + Build palette).
    document.dispatchEvent(new CustomEvent('tile-saved', { detail: { name } }))
    // Tagging lives in the Rules tab now — a ruleset's tile list is exactly its
    // tagged tiles, so a freshly drawn tile is just a library sprite until it
    // is assigned there.
    toast(`Saved ${name}.png — add it to a tag in Rules.`, 'ok')
  } catch (err) {
    toast(`Save failed: ${err?.message ?? err}`, 'error')
  }
})

// --- Pictures larger than a tile (scenery pictures) ---
// Drawn as one grid, saved as 16x16 pieces sc_<name>_<col>_<row>.png and an
// entry { w, h, foot, empty? } in renderer/data/scenery-pictures.json.
const picW = document.getElementById('pic-w')
const picH = document.getElementById('pic-h')
const picFoot = document.getElementById('pic-foot')
const picOpen = document.getElementById('picture-open')
const picName = document.getElementById('picture-name')
const picHint = document.getElementById('picture-hint')
const savePictureBtn = document.getElementById('save-picture')
// scenery-pictures.json as last read or saved; the Build tab draws from it too
const pictures = { file: {} }
let pictureInHand = null   // the picture last opened or saved: saving it again asks nothing

function updatePictureHint() {
  const name = sanitizePictureName(picName.value)
  const { w, h, foot } = pixelEditor
  // (the game bakes a picture into a fixed room round its cell: one that reaches further would be cut where chunks meet)
  const problem = pictureNameProblem(name, [...tileImageData.keys()])
    ?? (fitsBox({ w, h, fx: foot[0], fy: foot[1] }) ? null : 'the foot is too far from the middle of the bottom for a picture this size')
  picHint.textContent = problem ? `⚠ ${problem}` : `saves as: ${pieceTile(name, 0, 0)}.png${w > SIZE || h > SIZE ? ` … ${pieceTile(name, w / SIZE - 1, h / SIZE - 1)}.png` : ''}`
  picHint.style.color = problem ? '#c66' : '#7a7'
  savePictureBtn.disabled = !!problem
}
picName.addEventListener('input', updatePictureHint)

// Everything beside the drawing that follows its size and foot.
function syncDrawing() {
  picW.value = String(pixelEditor.w)
  picH.value = String(pixelEditor.h)
  picFoot.textContent = pixelEditor.foot.join(', ')
  syncWrap()
  updateTileNameHint()
  updatePictureHint()
}
for (const sel of [picW, picH]) sel.addEventListener('change', () => {
  if (!pixelEditor.setSize(Number(picW.value), Number(picH.value))) syncDrawing()
})

// The pictures that can be opened: the ones drawn here, then the built-in
// ones (opened, redrawn and saved under its own name, one takes the built-in
// picture's place in every look).
function renderPictureOpen() {
  picOpen.innerHTML = ''
  picOpen.add(new Option('choose…', ''))
  const group = (label, names) => {
    if (!names.length) return
    const g = document.createElement('optgroup')
    g.label = label
    for (const n of names) g.appendChild(new Option(n, n))
    picOpen.appendChild(g)
  }
  const mine = Object.keys(pictureDefsFromFile(pictures.file)).sort()
  group('drawn here', mine)
  group('built in', Object.keys(PICTURES).filter(n => !mine.includes(n)).sort())
}

function openPicture(name) {
  const def = pictureDefsFromFile(pictures.file)[name] ?? PICTURES[name]
  if (!def) return
  const { w, h, fx, fy } = pictureBox(def)
  if (!validSize(w, h)) { toast(`${name} is ${w}×${h}: too large to draw here.`, 'error'); return }
  // every tile on disk is in tileImageData; a piece with no file reads as empty
  const pieces = def.tiles.flatMap((row, r) => row.map((tile, c) => {
    const data = tile && tileImageData.get(tile)
    return { col: c, row: r, grid: data ? imageDataToGrid(data.data, SIZE * SIZE) : null }
  }))
  pixelEditor.load(joinPieces(pieces, w, h), w, h, [fx, fy])
  picName.value = name
  pictureInHand = name
  updatePictureHint()
}
picOpen.addEventListener('change', () => {
  const name = picOpen.value
  picOpen.value = ''   // the name field says what is open; the list is only for choosing
  if (name) openPicture(name)
})

picOpen.disabled = true
// (the Build tab's look draws with them too: they do not wait for the tiles)
const picturesRead = (async () => {
  try {
    pictures.file = (await window.editorAPI.loadSceneryPictures()) ?? {}
  } catch (err) {
    console.error('[tile-editor] scenery pictures load failed:', err)
    toast('Could not load scenery pictures: ' + (err?.message ?? err), 'error')
  }
  document.dispatchEvent(new CustomEvent('pictures-changed', { detail: {} }))
})()
Promise.all([tilesReady, picturesRead]).then(() => {
  renderPictureOpen()
  picOpen.disabled = false
  updatePictureHint()
}).catch(() => {})

savePictureBtn.addEventListener('click', async () => {
  const name = sanitizePictureName(picName.value)
  const problem = pictureNameProblem(name, [...tileImageData.keys()])
  if (problem) { toast(problem, 'error'); return }
  const { w, h, grid, foot } = pixelEditor
  const pieces = splitPieces(grid, w, h)
  const drawn = pieces.filter(p => p.grid)
  if (!drawn.length) { toast('Nothing is drawn yet.', 'error'); return }
  try {
    // the file as it is on disk now, so a picture saved meanwhile is kept
    const file = (await window.editorAPI.loadSceneryPictures()) ?? {}
    if ((file[name] || PICTURES[name]) && name !== pictureInHand && !confirm(`Picture "${name}" already exists. Replace it?`)) return
    // the pieces first: an entry is only ever written for pieces that are on disk
    for (const p of drawn) {
      const tile = pieceTile(name, p.col, p.row)
      const dataURL = gridCanvas(p.grid, SIZE, SIZE).toDataURL('image/png')
      await window.editorAPI.saveTile(tile, dataURL)
      tileImageData.set(tile, await dataURLToImageData(dataURL))
      tileImages.delete(tile)
      if (library) library.add(tile, dataURL)
    }
    file[name] = pictureEntry(w, h, foot, pieces)
    await window.editorAPI.saveSceneryPictures(file)
    pictures.file = file
    pictureInHand = name
    renderPictureOpen()
    updatePictureHint()
    document.dispatchEvent(new CustomEvent('pictures-changed', { detail: { name } }))
    toast(`Saved picture ${name}: ${drawn.length} piece${drawn.length === 1 ? '' : 's'}, foot at ${foot.join(', ')}.`, 'ok')
  } catch (err) {
    toast(`Save failed: ${err?.message ?? err}`, 'error')
  }
})
syncDrawing()

initRulesUI(state, {
  pickTile: (prompt, handler) => {
    // buildLibrary resolves after ~139 IPC reads; the Rules tab isn't gated on it.
    if (!library) { toast('Library still loading — try again in a moment.', 'info'); return }
    if (library.picking) { library.setPickMode(null); return }   // a second click cancels
    library.setPickMode(handler, prompt)
  },
})

// A pick belongs to the ruleset it was started in — never let it land in another.
document.addEventListener('ruleset-changed', () => library?.setPickMode(null))

saveRulesBtn.addEventListener('click', async () => {
  try {
    await window.editorAPI.saveRulesets(state.rulesets)
    toast('Rules saved to renderer/data/rulesets.json', 'ok')
  } catch (err) {
    toast(`Save failed: ${err?.message ?? err}`, 'error')
  }
})

const makeCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height })
async function imageFor(name) {
  if (!tileImages.has(name)) {
    const img = new Image(), { skin, tone } = splitTone(name)
    img.src = tone ? toneTile(await imageFor(skin), name, makeCanvas).toDataURL() : await window.editorAPI.readTile(name)
    await new Promise(res => { img.onload = res; img.onerror = res })
    tileImages.set(name, img)
  }
  return tileImages.get(name)
}

const sampleCanvas = document.getElementById('sample-canvas')
async function refreshSample() {
  const rs = state.rulesets[state.active]
  if (rs) await Promise.all(Object.keys(rs.tiles).map(imageFor))
  renderSample(sampleCanvas, rs, tileImages)
}

document.addEventListener('rules-edited', refreshSample)
document.addEventListener('ruleset-changed', refreshSample)
document.getElementById('reroll').addEventListener('click', refreshSample)

initMapPainter({
  state, imageFor, caseName,
  tileNames: caseName ? window.editorAPI.listTiles() : tilesReady,
  pictureDefs: () => withFilePictures(pictures.file),
})
