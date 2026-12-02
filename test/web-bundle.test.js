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
import { bundleWeb } from '../tools/web-bundle.mjs'
import { makeStaticHandler } from '../server/static.js'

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
      assert.ok(page.includes(`<script type="module" src="${name}"></script>`))
      assert.ok(page.includes('<p>kept</p>'))
      assert.ok(!page.includes('first.js') && !page.includes('second.js'))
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
})

describe('bundleWeb on the game', () => {
  const RENDERER = path.resolve('renderer')
  it('bundles without a warning, with every monster rig and hook, and pictures found from the bundle', async () => {
    const { files, warnings } = await bundleWeb(RENDERER)
    assert.deepEqual(warnings, [])
    const name = bundleName(files)
    const js = String(files[name])
    const lazy = [...fs.readdirSync(path.join(RENDERER, 'render/monster-rigs')).map(f => `render/monster-rigs/${f}`),
      ...fs.readdirSync(path.join(RENDERER, 'systems/monsters')).map(f => `systems/monsters/${f}`)].filter(f => f.endsWith('.js'))
    const missing = lazy.filter(f => !js.includes(`// ${f}\n`))
    assert.deepEqual(missing, [], 'loaded by name at run time, so bundled from the folder')
    const urls = [...js.matchAll(/new URL\(\s*(["'])([^"']*)\1,\s*import\.meta\.url\s*\)/g)].map(m => m[2])
    assert.ok(urls.length >= 11, `found ${urls.length}`)
    for (const u of urls) {
      assert.match(u, /^\.\/(?!\.)/, `${u} is relative to the bundle`)
      assert.ok(fs.existsSync(path.join(RENDERER, u)), `${u} exists`)
    }
    assert.ok(js.includes('"../tools/monster-bench/bench.js"'), 'the Electron-only bench stays outside')
    assert.equal(String(files['index.html']).match(/<script type="module"/g).length, 1)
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

  it('lets nothing else be kept', () => {
    const res = fakeRes()
    handler({ url: '/', headers: { 'accept-encoding': 'gzip' } }, res)
    assert.equal(String(res.body), '<!doctype html>')
    assert.equal(res.headers['cache-control'], undefined)
    assert.equal(res.headers['content-encoding'], undefined)
  })
})
