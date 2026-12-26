// The web build's JS in one bundle: the module scripts of renderer/index.html,
// in their order, as one file. A browser pays a fixed cost for every request,
// and the title waited 13 s on its 308 modules. Built in the Docker image
// (Dockerfile) and by `npm run web:bundled`; Electron and `npm run web` load the
// files themselves, so an edit shows on a reload as before.
//
//   node tools/web-bundle.mjs <rendererDir> <outDir>
//
// writes index.html (its module tags replaced by one for the bundle, and the
// tile sheet's index preloaded), bundle-<hash>.js (minified), worker-<hash>.js
// (the Wilds' piece worker, a graph of its own since it runs on another thread)
// and the .gz of both; tools/web-server.mjs serves them (BUNDLE_DIR). Fails on
// any esbuild warning, so a deploy never ships a bundle that may behave unlike
// the files.
import * as esbuild from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

// The tile sheet's index, which render/sprites.js fetches once the bundle runs:
// asked for with the page, it comes in alongside the bundle instead of after it.
const PRELOAD = '<link rel="preload" href="assets/tile-sheet.json" as="fetch" crossorigin>'
const MODULE_TAG = /^[ \t]*<script type="module" src="([^"]+)"><\/script>[ \t]*\n?/gm
// new URL('<relative>', import.meta.url): a picture found from the module's own
// file (the monster rigs, the NPC sheets), so the monster lab and Studio, which
// load rigs from other pages, find it too.
const ASSET_URL = /new URL\(\s*(['"])(\.\.?\/[^'"]+)\1\s*,\s*import\.meta\.url\s*\)/g

// In the bundle import.meta.url is the bundle's, and the bundle sits in the
// root: each such path is pointed at the same file seen from there.
const assetUrlsFromRoot = root => ({
  name: 'asset-urls-from-root',
  setup(build) {
    build.onLoad({ filter: /\.js$/ }, async args => {
      const src = await fs.promises.readFile(args.path, 'utf8')
      if (!src.includes('import.meta.url')) return undefined
      const contents = src.replace(ASSET_URL, (_, __, rel) => {
        const fromRoot = path.relative(root, path.resolve(path.dirname(args.path), rel)).split(path.sep).join('/')
        return `new URL(${JSON.stringify(`./${fromRoot}`)}, import.meta.url)`
      })
      return { contents, loader: 'js' }
    })
  },
})

// The data web-shim.js would fetch before the title can show (rulesets, monster
// defs, structures: 41 requests, each waiting on the one before), carried in the
// bundle instead as JSON text, which the shim parses on each call as a fetch
// would. The scenery pictures drawn in the editor ride along, so a look that
// draws them costs the web build no request. A part whose file is absent is left out. A def the index lists that is
// missing or not JSON is a warning, which fails the build: where the shim would
// skip it at run time, a deploy should not ship without it unnoticed.
// { data: { rulesets?, structures?, 'scenery-pictures'?, monsters?: [string] }, warnings: [string] }
export function bakedData(rendererDir) {
  const at = f => path.join(rendererDir, 'data', f)
  const compact = f => JSON.stringify(JSON.parse(fs.readFileSync(at(f), 'utf8')))
  const data = {}, warnings = []
  for (const part of ['rulesets', 'structures', 'scenery-pictures']) if (fs.existsSync(at(`${part}.json`))) data[part] = compact(`${part}.json`)
  if (fs.existsSync(at('monsters/index.json'))) {
    data.monsters = []
    for (const name of JSON.parse(fs.readFileSync(at('monsters/index.json'), 'utf8'))) {
      // the shim's own rule for a def's name (web-shim.js loadMonsters)
      if (typeof name !== 'string' || !/^[a-z0-9_]+$/.test(name)) { warnings.push(`data/monsters/index.json: ${JSON.stringify(name)} is not a def name`); continue }
      try { data.monsters.push(compact(`monsters/${name}.json`)) } catch (e) { warnings.push(`data/monsters/${name}.json: ${e.code === 'ENOENT' ? 'missing' : e.message}`) }
    }
  }
  return { data, warnings }
}

// The baked data as the bundle's first module, so it is set before any of the
// page's scripts runs (game.js asks for the rulesets as it starts).
const WEB_DATA = 'web-data'
const webDataModule = data => ({
  name: WEB_DATA,
  setup(build) {
    build.onResolve({ filter: new RegExp(`^${WEB_DATA}$`) }, () => ({ path: WEB_DATA, namespace: WEB_DATA }))
    build.onLoad({ filter: /.*/, namespace: WEB_DATA }, () => ({ contents: `globalThis.__webData = ${JSON.stringify(data)}`, loader: 'js' }))
  },
})

const hashOf = js => createHash('sha256').update(js).digest('hex').slice(0, 10)

// The Wilds' piece worker (renderer/wilds/piece-worker.js) and all it imports,
// in one file: { name, js, warnings }, or null for a page that has none. The
// bundle is told its name (__webData.pieceWorker: wilds/piece-source.js).
const PIECE_WORKER = 'wilds/piece-worker.js'
async function bundleWorker(root) {
  if (!fs.existsSync(path.join(root, PIECE_WORKER))) return null
  const result = await esbuild.build({
    entryPoints: [path.join(root, PIECE_WORKER)], absWorkingDir: root, bundle: true, format: 'esm', minify: true,
    write: false, outfile: path.join(root, 'worker.js'), plugins: [assetUrlsFromRoot(root)], logLevel: 'silent',
  })
  const js = Buffer.from(result.outputFiles[0].contents)
  return { name: `worker-${hashOf(js)}.js`, js, warnings: result.warnings }
}

// { files: { name: Buffer }, warnings: [string], inputs: [string] }
export async function bundleWeb(rendererDir) {
  const root = path.resolve(rendererDir)
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  const entries = [...page.matchAll(MODULE_TAG)].map(m => m[1])
  if (!entries.length) throw new Error(`${root}/index.html has no module scripts`)
  const baked = bakedData(root), worker = await bundleWorker(root)
  if (worker) baked.data.pieceWorker = worker.name
  // One entry importing the page's scripts in order: one module graph, run in
  // the order the browser runs the tags, so a module two scripts share is one module.
  const imports = [WEB_DATA, ...entries.map(e => `./${e}`)]
  const result = await esbuild.build({
    stdin: { contents: imports.map(e => `import ${JSON.stringify(e)}`).join('\n'), resolveDir: root, sourcefile: 'index.html' },
    absWorkingDir: root,
    bundle: true,
    format: 'esm',
    minify: true,
    metafile: true,
    write: false,
    outfile: path.join(root, 'bundle.js'),
    external: ['../tools/*'],   // the monster bench, Electron-only
    plugins: [webDataModule(baked.data), assetUrlsFromRoot(root)],
    logLevel: 'silent',
  })
  const js = Buffer.from(result.outputFiles[0].contents)
  const name = `bundle-${hashOf(js)}.js`
  // Should the bundle not load (the page came from one deploy and the bundle
  // was asked of the next), the page's own scripts, which every image still
  // carries, are imported in their order instead.
  const fallback = `(async()=>{for(const s of ${JSON.stringify(entries.map(e => `./${e}`))})await import(s)})()`.replace(/"/g, '&quot;')
  let first = true
  const index = page.replace(MODULE_TAG, tag => {
    if (!first) return ''
    first = false
    return tag.replace(/src="[^"]+"/, `src="${name}" onerror="${fallback}"`)
  }).replace('</head>', `${PRELOAD}\n</head>`)
  const warnings = [...baked.warnings, ...[...result.warnings, ...(worker?.warnings ?? [])].map(w => `${w.text}${w.location ? ` (${w.location.file}:${w.location.line})` : ''}`)]
  // The files inside, relative to the renderer folder: minified, the bundle has no path comments to tell.
  const inputs = Object.keys(result.metafile.inputs).filter(f => !f.startsWith('<') && !f.startsWith(`${WEB_DATA}:`))
  const files = { 'index.html': Buffer.from(index), [name]: js, [`${name}.gz`]: gzipSync(js, { level: 9 }) }
  if (worker) Object.assign(files, { [worker.name]: worker.js, [`${worker.name}.gz`]: gzipSync(worker.js, { level: 9 }) })
  return { files, warnings, inputs }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, out] = process.argv.slice(2)
  if (!dir || !out) { console.error('usage: node tools/web-bundle.mjs <rendererDir> <outDir>'); process.exit(2) }
  const { files, warnings } = await bundleWeb(dir)
  if (warnings.length) { console.error(`web bundle: ${warnings.length} warning(s), not written:\n${warnings.join('\n')}`); process.exit(1) }
  fs.mkdirSync(out, { recursive: true })
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(out, name), body)
  const [js, gz] = Object.keys(files).filter(n => n.startsWith('bundle-'))
  console.log(`web bundle: ${js}, ${Math.round(files[js].length / 1024)} KiB (${Math.round(files[gz].length / 1024)} KiB gzipped) in ${out}`)
}
