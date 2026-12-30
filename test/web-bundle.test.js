// The web build's JS in one bundle (tools/web-bundle.mjs), built in the Docker
// image and by `npm run web:bundled`; the server sends it gzipped and lets the
// browser keep it (server/static.js).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { bundleWeb, bakedData } from '../tools/web-bundle.mjs'
import { makeStaticHandler } from '../server/static.js'
import { checkedBundle } from '../server/bundle-files.js'

const fixture = files => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-bundle-'))
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), body)
  }
  return dir
}
const bundleName = files => Object.keys(files).find(n => /^bundle-\w+\.js$/.test(n))

describe('bundleWeb on a small page', () => {
  it('bundles the page\'s module scripts in order, as one module graph, and rewrites the page', async () => {
    const dir = fixture({
      'index.html': '<!doctype html><html><body>\n<p>kept</p>\n  <script type="module" src="first.js"></script>\n  <script type="module" src="sub/second.js"></script>\n</body></html>\n',
      'shared.js': "globalThis.__order.push('shared')\nexport const box = { n: 0 }\n",
      'first.js': "import { box } from './shared.js'\nbox.n++\nglobalThis.__order.push('first')\n",
      'sub/second.js': "import { box } from '../shared.js'\nimport { pic } from './pic.js'\nbox.n++\nglobalThis.__order.push('second')\nglobalThis.__box = box\nglobalThis.__pic = pic\n",
      'sub/pic.js': "export const pic = new URL('../assets/x.png', import.meta.url).href\n",
      'assets/x.png': 'not really a png',
    })
    const out = path.join(dir, 'out')
    try {
      const { files, warnings } = await bundleWeb(dir)
      assert.deepEqual(warnings, [])
      const name = bundleName(files)
      assert.ok(name, `a hashed bundle among ${Object.keys(files)}`)
      assert.deepEqual(Object.keys(files).sort(), ['index.html', name, `${name}.gz`].sort())
      assert.ok(gunzipSync(files[`${name}.gz`]).equals(files[name]), 'the .gz is the bundle')
      const page = String(files['index.html'])
      assert.equal(page.match(/<script type="module"/g).length, 1)
      const tag = page.match(/<script type="module" .*?<\/script>/)[0]
      assert.ok(tag.startsWith(`<script type="module" src="${name}" onerror="`), tag)
      // the bundle not found (a deploy between the page and it): the page's own scripts, in order, which every image still has
      const fallback = tag.match(/onerror="([^"]*)"/)[1].replace(/&quot;/g, '"')
      assert.ok(fallback.indexOf('./first.js') < fallback.indexOf('./sub/second.js') && fallback.includes('await import('), fallback)
      assert.ok(page.includes('<p>kept</p>'))
      assert.ok(!/src="(sub\/)?(first|second)\.js"/.test(page), 'no tag loads the scripts themselves')
      fs.mkdirSync(out)
      fs.writeFileSync(path.join(out, name), files[name])
      globalThis.__order = []
      await import(pathToFileURL(path.join(out, name)).href)
      assert.deepEqual(globalThis.__order, ['shared', 'first', 'second'])
      assert.equal(globalThis.__box.n, 2, 'both scripts share one copy of shared.js')
      assert.equal(globalThis.__pic, pathToFileURL(path.join(out, 'assets/x.png')).href, 'the picture is found from where the bundle sits')
    } finally {
      for (const k of ['__order', '__box', '__pic']) delete globalThis[k]
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('minifies the bundle, which still runs the same', async () => {
    const dir = fixture({
      'index.html': '<!doctype html><html><head></head><body>\n  <script type="module" src="one.js"></script>\n</body></html>\n',
      'one.js': 'const aNameOnlyTheSourceHas = 41\nfunction addOneTo (value) {\n    return value + 1\n}\nglobalThis.__min = addOneTo(aNameOnlyTheSourceHas)\n',
    })
    try {
      const { files, warnings } = await bundleWeb(dir)
      assert.deepEqual(warnings, [])
      const name = bundleName(files)
      const js = String(files[name])
      assert.ok(!js.includes('aNameOnlyTheSourceHas') && !js.includes('addOneTo'), js)
      assert.ok(!js.includes('\n    '), 'no indentation left')
      const out = path.join(dir, 'out')
      fs.mkdirSync(out)
      fs.writeFileSync(path.join(out, name), files[name])
      await import(pathToFileURL(path.join(out, name)).href)
      assert.equal(globalThis.__min, 42)
    } finally {
      delete globalThis.__min
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('preloads the tile sheet index on the page it rewrites, and leaves the source page alone', async () => {
    const source = '<!doctype html><html><head>\n<title>t</title>\n</head><body>\n  <script type="module" src="one.js"></script>\n</body></html>\n'
    const dir = fixture({ 'index.html': source, 'one.js': 'globalThis.__x = 1\n' })
    try {
      const { files } = await bundleWeb(dir)
      const page = String(files['index.html'])
      const preload = '<link rel="preload" href="assets/tile-sheet.json" as="fetch" crossorigin>'
      assert.equal(page.split(preload).length - 1, 1, page)
      assert.ok(page.indexOf(preload) < page.indexOf('</head>'), 'in the head')
      assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), source)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('bakedData: the data the web build carries inside the bundle', () => {
  const RULES = { depth1: { tiles: ['a'] } }, STRUCT = { hut: [[1, 2]] }, A = { name: 'a', hp: 3 }, B = { name: 'b', hp: 4 }
  const data = (extra = {}) => fixture({
    'data/rulesets.json': JSON.stringify(RULES, null, 2), 'data/structures.json': JSON.stringify(STRUCT, null, 2),
    'data/monsters/index.json': '["a", "b"]', 'data/monsters/a.json': JSON.stringify(A, null, 2), 'data/monsters/b.json': JSON.stringify(B), ...extra,
  })

  it('reads the rulesets, the structures and every monster def the index lists, in its order, as compact JSON text', () => {
    const dir = data()
    try {
      const { data: baked, warnings } = bakedData(dir)
      assert.deepEqual(warnings, [])
      assert.deepEqual(JSON.parse(baked.rulesets), RULES)
      assert.deepEqual(JSON.parse(baked.structures), STRUCT)
      assert.deepEqual(baked.monsters.map(t => JSON.parse(t)), [A, B])
      assert.ok(!baked.rulesets.includes('\n'), 'compact')
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  for (const [what, b] of [['missing', undefined], ['not JSON', '{bad']]) {
    it(`warns, naming it, when a def the index lists is ${what}`, () => {
      const dir = data()
      if (b === undefined) fs.rmSync(path.join(dir, 'data/monsters/b.json')); else fs.writeFileSync(path.join(dir, 'data/monsters/b.json'), b)
      try {
        const { data: baked, warnings } = bakedData(dir)
        assert.equal(warnings.length, 1)
        assert.match(warnings[0], /data\/monsters\/b\.json/)
        assert.deepEqual(baked.monsters.map(t => JSON.parse(t)), [A])
      } finally { fs.rmSync(dir, { recursive: true, force: true }) }
    })
  }

  it('carries nothing, and says nothing, for a folder without data', () => {
    const dir = fixture({ 'index.html': '<p></p>' })
    try {
      assert.deepEqual(bakedData(dir), { data: {}, warnings: [] })
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('sets the data before any of the page\'s scripts runs, and fails the bundle on a bad def', async () => {
    const dir = data({
      'index.html': '<!doctype html><html><head></head><body>\n  <script type="module" src="one.js"></script>\n</body></html>\n',
      'one.js': 'globalThis.__seen = globalThis.__webData\n',
    })
    try {
      const { files, warnings } = await bundleWeb(dir)
      assert.deepEqual(warnings, [])
      const name = bundleName(files)
      const out = path.join(dir, 'out')
      fs.mkdirSync(out)
      fs.writeFileSync(path.join(out, name), files[name])
      await import(pathToFileURL(path.join(out, name)).href)
      assert.deepEqual(JSON.parse(globalThis.__seen.rulesets), RULES)
      assert.equal(globalThis.__seen.monsters.length, 2)
      fs.rmSync(path.join(dir, 'data/monsters/b.json'))
      const broken = await bundleWeb(dir)
      assert.equal(broken.warnings.length, 1)
      assert.match(broken.warnings[0], /b\.json/)
    } finally {
      delete globalThis.__seen
      delete globalThis.__webData
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('bundleWeb on the game', () => {
  it('carries the piece worker as a file of its own, whole, which the bundle asks for by name', async () => {
    const { files } = await bundleWeb(path.resolve('renderer'))
    const worker = Object.keys(files).find(n => /^worker-\w+\.js$/.test(n))
    assert.ok(worker, `a hashed worker among ${Object.keys(files)}`)
    assert.ok(gunzipSync(files[`${worker}.gz`]).equals(files[worker]))
    assert.ok(String(files[bundleName(files)]).includes(worker), 'the bundle names it')
    assert.ok(Object.hasOwn(checkedBundle(files).files, worker) && Object.hasOwn(checkedBundle(files).files, `${worker}.gz`), 'the server serves it')
    // run as the browser runs it: a piece asked for comes back packed
    const dir = fixture({ 'worker.mjs': files[worker] })
    const sent = []
    globalThis.self = { postMessage: m => sent.push(m) }
    try {
      await import(pathToFileURL(path.join(dir, 'worker.mjs')).href)
      globalThis.self.onmessage({ data: { id: 4, args: [7, 3, -2, 0, null, null] } })
      assert.equal(sent.length, 1)
      assert.equal(sent[0].error, undefined)
      const { unpackPiece } = await import('../renderer/wilds/piece-pack.js')
      const { generatePiece } = await import('../renderer/wilds/piece.js')
      assert.ok(JSON.stringify(unpackPiece(sent[0].packed)) === JSON.stringify(generatePiece(7, 3, -2, 0, null, null)))
    } finally { delete globalThis.self; fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('carries every monster the index lists, and the rulesets and structures as they are on disk', () => {
    const R = path.resolve('renderer')
    const { data: baked, warnings } = bakedData(R)
    assert.deepEqual(warnings, [])
    const read = f => JSON.parse(fs.readFileSync(path.join(R, f), 'utf8'))
    const names = read('data/monsters/index.json')
    assert.deepEqual(baked.monsters.map(t => JSON.parse(t)), names.map(n => read(`data/monsters/${n}.json`)))
    assert.deepEqual(JSON.parse(baked.rulesets), read('data/rulesets.json'))
    assert.deepEqual(JSON.parse(baked.structures), read('data/structures.json'))
  })

  const RENDERER = path.resolve('renderer')
  let whole = null
  const theGame = () => whole ??= bundleWeb(RENDERER)
  it('bundles without a warning, with every monster rig and hook, and pictures found from the bundle', async () => {
    const { files, warnings, inputs } = await theGame()
    assert.deepEqual(warnings, [])
    const name = bundleName(files)
    const js = String(files[name])
    const lazy = [...fs.readdirSync(path.join(RENDERER, 'render/monster-rigs')).map(f => `render/monster-rigs/${f}`),
      ...fs.readdirSync(path.join(RENDERER, 'systems/monsters')).map(f => `systems/monsters/${f}`)].filter(f => f.endsWith('.js'))
    assert.ok(Array.isArray(inputs) && inputs.includes('game.js'), 'bundleWeb lists the files it bundled')
    const missing = lazy.filter(f => !inputs.includes(f))
    assert.deepEqual(missing, [], 'loaded by name at run time, so bundled from the folder')
    const urls = [...js.matchAll(/new URL\(\s*(["'])([^"']*)\1,\s*import\.meta\.url\s*\)/g)].map(m => m[2])
    assert.ok(urls.length >= 11, `found ${urls.length}`)
    assert.equal(js.split('import.meta').length - 1, urls.length, 'every import.meta in the game is a literal URL the bundle step rewrote')
    for (const u of urls) {
      assert.match(u, /^\.\/(?!\.)/, `${u} is relative to the bundle`)
      assert.ok(fs.existsSync(path.join(RENDERER, u)), `${u} exists`)
    }
    assert.ok(js.includes('"../tools/monster-bench/bench.js"'), 'the Electron-only bench stays outside')
    assert.ok(js.includes('globalThis.__webData='), 'the data rides inside')
    assert.equal(String(files['index.html']).match(/<script type="module"/g).length, 1)
  })

  // The game runs from Safari 15.4 and Chrome 98 on (`structuredClone`,
  // `Object.hasOwn`, `.at`). The modules run before the title comes up, whatever
  // map they are for: one call there of something newer, and on an older phone
  // the page stays empty. The bundler does not rewrite such calls.
  it('calls nothing that an older phone\'s browser does not have', async () => {
    const NEWER = /\.(?:toSorted|toReversed|toSpliced|groupBy|withResolvers|fromAsync|isWellFormed|toWellFormed)\(/
    const { inputs } = await theGame()
    const calls = inputs.flatMap(f => fs.readFileSync(path.join(RENDERER, f), 'utf8').split('\n').flatMap((line, i) => NEWER.test(line) ? [`${f}:${i + 1}`] : []))
    assert.deepEqual(calls, [])
  })
})

describe('the static handler sends the bundle gzipped and keepable', () => {
  const fakeRes = () => {
    const res = {}
    res.writeHead = (code, headers) => { res.statusCode = code; res.headers = headers }
    res.end = body => { res.body = body }
    return res
  }
  const js = Buffer.from('console.log(1)'), gz = Buffer.from('gzipped')
  const handler = makeStaticHandler('/nowhere', { files: {
    'index.html': () => Buffer.from('<!doctype html>'),
    'bundle-AB12CD34.js': () => js, 'bundle-AB12CD34.js.gz': () => gz,
  } })

  it('gzips for a browser that accepts it, and says the answer depends on that', () => {
    const res = fakeRes()
    handler({ url: '/bundle-AB12CD34.js', headers: { 'accept-encoding': 'gzip, deflate, br' } }, res)
    assert.equal(res.statusCode, 200)
    assert.equal(res.headers['content-encoding'], 'gzip')
    assert.equal(res.headers['content-type'], 'text/javascript; charset=utf-8')
    assert.equal(res.headers.vary, 'Accept-Encoding')
    assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable')
    assert.ok(res.body === gz)
  })

  it('sends it plain otherwise', () => {
    const res = fakeRes()
    handler({ url: '/bundle-AB12CD34.js', headers: {} }, res)
    assert.equal(res.headers['content-encoding'], undefined)
    assert.equal(res.headers.vary, 'Accept-Encoding')
    assert.ok(res.body === js)
  })

  it('says its length, and tells the browser to ask again for the page that names the bundle', () => {
    const res = fakeRes()
    handler({ url: '/', headers: { 'accept-encoding': 'gzip' } }, res)
    assert.equal(String(res.body), '<!doctype html>')
    assert.equal(res.headers['cache-control'], 'no-cache')
    assert.equal(res.headers['content-encoding'], undefined)
    assert.equal(res.headers['content-length'], 15)
    const js = fakeRes()
    handler({ url: '/bundle-AB12CD34.js', headers: { 'accept-encoding': 'gzip' } }, js)
    assert.equal(js.headers['content-length'], gz.length)
  })
})

describe('checkedBundle: a bundle folder is used whole or not at all', () => {
  const page = name => Buffer.from(`<p>x</p>\n<script type="module" src="${name}" onerror="..."></script>\n`)
  it('takes the page, the bundle it names and that bundle\'s .gz, and nothing else', () => {
    const { files, name } = checkedBundle({
      'index.html': page('bundle-abcdef1234.js'), 'bundle-abcdef1234.js': Buffer.from('a'), 'bundle-abcdef1234.js.gz': Buffer.from('b'),
      'bundle-0000000000.js': Buffer.from('an old one'),
    })
    assert.equal(name, 'bundle-abcdef1234.js')
    assert.deepEqual(Object.keys(files).sort(), ['bundle-abcdef1234.js', 'bundle-abcdef1234.js.gz', 'index.html'])
  })
  it('refuses a page without its bundle, or a folder without a page that names one', () => {
    assert.throws(() => checkedBundle({ 'index.html': page('bundle-abcdef1234.js') }), /bundle-abcdef1234\.js/)
    assert.throws(() => checkedBundle({ 'bundle-abcdef1234.js': Buffer.from('a') }), /index\.html/)
    assert.throws(() => checkedBundle({ 'index.html': Buffer.from('<p>no bundle</p>') }), /names no bundle/)
  })
})

describe('the deploy uploads what the Dockerfile copies', () => {
  it('every file or folder a COPY takes from the build context is allowed by .gcloudignore', () => {
    const allowed = new Set(fs.readFileSync('.gcloudignore', 'utf8').split('\n').filter(l => l.startsWith('!/')).map(l => l.slice(2).replace(/\/$/, '')))
    const sources = fs.readFileSync('Dockerfile', 'utf8').split('\n')
      .filter(l => /^COPY\s/.test(l) && !l.includes('--from'))
      .flatMap(l => l.trim().split(/\s+/).slice(1, -1))
      .map(src => src.replace(/\/$/, ''))
    assert.ok(sources.includes('tools/web-bundle.mjs'))
    for (const src of sources) assert.ok(allowed.has(src), `${src} is uploaded (.gcloudignore)`)
  })
})
