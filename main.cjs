const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')
const { readMonsters, updateMonster } = require('./tools/monster-lab/monster-files.cjs')
const { benchNameFrom, benchQuery } = require('./tools/monster-bench/argv.cjs')
const { shouldReload } = require('./tools/monster-bench/watch-filter.cjs')
const { watchTree } = require('./tools/monster-bench/watcher.cjs')
const { tilePng } = require('./tools/tile-editor/tile-files.cjs')
const { caseNameFrom, caseAsked, makeMapFiles } = require('./tools/tile-editor/map-files.cjs')
const { writeSafely, readSaved } = require('./safe-write.cjs')

// WSL2/WSLg: the hardware GPU process fails to initialize and can hang the
// app before any window appears — always use software rendering.
app.disableHardwareAcceleration()

const SAVE_DIR = path.join(app.getPath('userData'), 'dungeon-crawler')
const RUN_FILE = path.join(SAVE_DIR, 'run.json')
const META_FILE = path.join(SAVE_DIR, 'meta.json')
const CAVES_FILE = path.join(SAVE_DIR, 'caves.json')
const TIMEWARP_FILE = path.join(SAVE_DIR, 'timewarp.json')
const WILDS_FILE = path.join(SAVE_DIR, 'wilds.json')
// The Kalevanlinna map's save, and where one that cannot be read is put aside.
const KALEVA_FILE = path.join(SAVE_DIR, 'kaleva.json')
const KALEVA_ASIDE = path.join(SAVE_DIR, 'kaleva-broken.json')
const RULESETS_FILE = path.join(__dirname, 'renderer', 'data', 'rulesets.json')
const PAINTER_MAPS_FILE = path.join(__dirname, 'renderer', 'data', 'painter-maps.json')
const STRUCTURES_FILE = path.join(__dirname, 'renderer', 'data', 'structures.json')
const SCENERY_PICTURES_FILE = path.join(__dirname, 'renderer', 'data', 'scenery-pictures.json')
const SCENERY_CASES_FILE = path.join(__dirname, 'renderer', 'data', 'scenery-cases.json')
// ... and an entrance being painted (npm run entrance), which is not kept in the repository.
const STRIP_CASES_FILE = path.join(__dirname, 'renderer', 'data', 'strip-cases.generated.json')
const POCKET_LAND_DIR = path.join(__dirname, 'renderer', 'data', 'pocket')
// `--editor --case <name>`: the editor opened on a handover case
// (tools/scenery-lab/handover.mjs). In that session painter-maps.json is
// neither read nor written (tools/tile-editor/map-files.cjs).
const CASE = caseNameFrom(process.argv)
// A case asked for by a name that cannot be one: stop here. Going on would
// open the painter's own maps, which a case session must never touch.
if (caseAsked(process.argv) && !CASE) {
  console.error('--case needs a name of small letters, digits, - and _ (see tools/scenery-lab/handover.mjs)')
  app.exit(2)
}
const mapFiles = makeMapFiles({ painterFile: PAINTER_MAPS_FILE, casesFile: SCENERY_CASES_FILE, stripsFile: STRIP_CASES_FILE, caseName: CASE })
const ARENA_CONFIG_FILE = path.join(__dirname, 'arena-config.json')
const TILES_DIR = path.join(__dirname, 'renderer', 'assets', 'tiles')
const MONSTERS_DIR = path.join(__dirname, 'renderer', 'data', 'monsters')
// `npm run bench -- <name>`: the monster bench (tools/monster-bench/). Its
// save handler and file watcher exist only in this mode.
const BENCH = benchNameFrom(process.argv)
let benchLastWrite = null

function createWindow() {
  const win = new BrowserWindow({
    width: 1024,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
    },
  })
  const search = benchQuery(process.argv)
  win.loadFile('renderer/index.html', search ? { search } : undefined)
  if (BENCH) watchForBench(win)
}

// While the bench runs, a saved change to the game's code or data reloads
// the page (debounced), which re-enters the bench on the same monster.
function watchForBench(win) {
  let timer = null
  const watcher = watchTree(path.join(__dirname, 'renderer'), file => {
    const rel = 'renderer/' + file
    if (!shouldReload(rel, Date.now(), benchLastWrite)) return
    clearTimeout(timer)
    timer = setTimeout(() => { if (!win.isDestroyed()) win.webContents.send('bench-files-changed', rel) }, 300)
  }, { onError: err => console.warn(`bench watch: ${err.message}`) })
  win.on('closed', () => { clearTimeout(timer); watcher.close() })
}

function createEditorWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    webPreferences: {
      preload: path.join(__dirname, 'tools', 'tile-editor', 'editor-preload.cjs'),
      contextIsolation: true,
    },
  })
  win.loadFile('tools/tile-editor/index.html', CASE ? { search: `case=${CASE}` } : undefined)
}

app.whenReady().then(() => {
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  if (process.argv.includes('--editor')) createEditorWindow()
  else createWindow()
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
})

ipcMain.handle('save-meta', (_e, data) => fs.writeFileSync(META_FILE, JSON.stringify(data)))
ipcMain.handle('load-meta', () => {
  try { return JSON.parse(fs.readFileSync(META_FILE, 'utf8')) } catch { return null }
})
ipcMain.handle('delete-run', () => { try { fs.unlinkSync(RUN_FILE) } catch {} })
ipcMain.handle('save-caves', (_e, data) => fs.writeFileSync(CAVES_FILE, JSON.stringify(data)))
ipcMain.handle('load-caves', () => {
  try { return JSON.parse(fs.readFileSync(CAVES_FILE, 'utf8')) } catch { return null }
})
ipcMain.handle('save-timewarp', (_e, data) => fs.writeFileSync(TIMEWARP_FILE, JSON.stringify(data)))
ipcMain.handle('load-timewarp', () => {
  try { return JSON.parse(fs.readFileSync(TIMEWARP_FILE, 'utf8')) } catch { return null }
})
ipcMain.handle('save-wilds', (_e, data) => fs.writeFileSync(WILDS_FILE, JSON.stringify(data)))
ipcMain.handle('load-wilds', () => {
  try { return JSON.parse(fs.readFileSync(WILDS_FILE, 'utf8')) } catch { return null }
})
// (a text, read and judged by renderer/pocket/life-save.js. What goes wrong here is told: only a file that is not there is none.)
ipcMain.handle('save-kaleva', (_e, text) => writeSafely(KALEVA_FILE, text))
ipcMain.handle('load-kaleva', () => readSaved(KALEVA_FILE))
ipcMain.handle('aside-kaleva', () => fs.renameSync(KALEVA_FILE, KALEVA_ASIDE))
ipcMain.handle('open-editor', () => createEditorWindow())
ipcMain.handle('quit-app', () => app.quit())
ipcMain.handle('load-rulesets', () => {
  try { return JSON.parse(fs.readFileSync(RULESETS_FILE, 'utf8')) } catch { return {} }
})
ipcMain.handle('save-rulesets', (_e, data) =>
  fs.writeFileSync(RULESETS_FILE, JSON.stringify(data, null, 2)))
ipcMain.handle('load-monsters', () => {
  const { defs, warnings } = readMonsters(MONSTERS_DIR)
  for (const w of warnings) console.warn(w)
  return defs
})

ipcMain.handle('load-painter-maps', () => mapFiles.loadPainterMaps())
ipcMain.handle('save-painter-maps', (_e, data) => mapFiles.savePainterMaps(data))
ipcMain.handle('load-scenery-cases', () => mapFiles.loadCases())
ipcMain.handle('save-scenery-cases', (_e, data) => mapFiles.saveCases(data))

ipcMain.handle('load-structures', () => {
  try { return JSON.parse(fs.readFileSync(STRUCTURES_FILE, 'utf8')) } catch { return {} }
})
ipcMain.handle('save-structures', (_e, data) =>
  fs.writeFileSync(STRUCTURES_FILE, JSON.stringify(data, null, 2)))

// Scenery pictures drawn in the editor: name -> { w, h, foot, empty? }; the
// pictures themselves are 16x16 pieces in the tiles folder. The game reads
// the file too, when a look that draws scenery is on.
ipcMain.handle('load-scenery-pictures', () => {
  try { return JSON.parse(fs.readFileSync(SCENERY_PICTURES_FILE, 'utf8')) } catch { return {} }
})
ipcMain.handle('save-scenery-pictures', (_e, data) =>
  fs.writeFileSync(SCENERY_PICTURES_FILE, JSON.stringify(data, null, 2)))

// A region of the Kalevanlinna map as stored, gzipped (tools/pocket/lay-land.mjs
// writes it), asked for when that map is opened; only a region's name is a file.
ipcMain.handle('load-pocket-land', async (_e, name) => {
  const { REGIONS } = await import('./renderer/pocket/kaleva.js')
  if (!REGIONS.includes(name)) throw new Error(`no stored land "${name}"`)
  return fs.promises.readFile(path.join(POCKET_LAND_DIR, `${name}.land`))
})

ipcMain.handle('bench-save-monster', (_e, name, patch) => {
  if (!BENCH || name !== BENCH) throw new Error(`bench: refusing to save "${name}"`)
  benchLastWrite = { rel: `renderer/data/monsters/${name}.json`, at: Date.now() }
  return updateMonster(MONSTERS_DIR, name, patch)
})

ipcMain.handle('load-arena-config', () => {
  if (!fs.existsSync(ARENA_CONFIG_FILE)) return { config: null, error: null }
  try { return { config: JSON.parse(fs.readFileSync(ARENA_CONFIG_FILE, 'utf8')), error: null } }
  catch (e) { return { config: null, error: `arena-config.json: ${e.message}` } }
})

ipcMain.handle('editor-list-tiles', () =>
  fs.readdirSync(TILES_DIR).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4)).sort())
ipcMain.handle('editor-read-tile', (_e, name) =>
  // data: URL so the editor canvas stays untainted (file:// images taint it)
  'data:image/png;base64,' +
  fs.readFileSync(path.join(TILES_DIR, `${path.basename(name)}.png`)).toString('base64'))
ipcMain.handle('editor-tile-exists', (_e, name) =>
  fs.existsSync(path.join(TILES_DIR, `${path.basename(name)}.png`)))
ipcMain.handle('editor-save-tile', (_e, name, dataURL) => {
  // Kenney originals are never writable: only custom_ tiles and the pieces of
  // scenery pictures (sc_<name>_<col>_<row>), and only at 16x16. Enforced
  // here (tools/tile-editor/tile-files.cjs), not just in the UI.
  fs.writeFileSync(path.join(TILES_DIR, `${name}.png`), tilePng(name, dataURL))
})
