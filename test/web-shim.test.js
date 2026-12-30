// renderer/web-shim.js: the browser's stand-in for Electron's preload bridge.
// In the web bundle the data rides inside (globalThis.__webData, set by
// tools/web-bundle.mjs); the files build fetches it.
import { describe, it, afterEach } from 'node:test'
import assert from 'node:assert/strict'

const RULES = { depth1: { tiles: ['a'] } }, STRUCT = { hut: [[1, 2]] }, A = { name: 'a' }, B = { name: 'b' }
const FILES = {
  './data/rulesets.json': RULES, './data/structures.json': STRUCT,
  './data/monsters/index.json': ['a', 'b'], './data/monsters/a.json': A, './data/monsters/b.json': B,
}

let fresh = 0
// A new copy of the shim in a page with no saveAPI yet; returns its saveAPI and the URLs it fetched.
async function shim(webData) {
  const fetched = []
  globalThis.window = { addEventListener () {} }
  globalThis.document = { addEventListener () {} }
  globalThis.fetch = async url => {
    fetched.push(url)
    return url in FILES ? { ok: true, json: async () => structuredClone(FILES[url]) } : { ok: false }
  }
  if (webData) globalThis.__webData = webData; else delete globalThis.__webData
  await import(`../renderer/web-shim.js?copy=${++fresh}`)
  return { api: globalThis.window.saveAPI, fetched }
}

afterEach(() => { for (const k of ['window', 'document', 'fetch', '__webData', 'localStorage']) delete globalThis[k] })

describe('web-shim with the data inside the bundle', () => {
  const baked = () => ({ rulesets: JSON.stringify(RULES), structures: JSON.stringify(STRUCT), monsters: [JSON.stringify(A), JSON.stringify(B)] })

  it('reads the rulesets, structures and monsters from it, without a request', async () => {
    const { api, fetched } = await shim(baked())
    assert.deepEqual(await api.loadRulesets(), RULES)
    assert.deepEqual(await api.loadStructures(), STRUCT)
    assert.deepEqual(await api.loadMonsters(), [A, B])
    assert.deepEqual(fetched, [])
  })

  it('hands each caller its own copy, as a fetch would', async () => {
    const { api, fetched } = await shim(baked())
    const first = await api.loadRulesets()
    first.depth1.tiles.push('changed')
    const second = await api.loadRulesets()
    assert.ok(first !== second)
    assert.deepEqual(second, RULES)
    assert.deepEqual(fetched, [], 'both from the bundle')
  })

  it('leaves out a def that does not parse, as a failed fetch does', async () => {
    const { api } = await shim({ ...baked(), monsters: [JSON.stringify(A), '{bad'] })
    assert.deepEqual(await api.loadMonsters(), [A])
  })

  it('fetches what the bundle does not carry', async () => {
    const { api, fetched } = await shim({ rulesets: JSON.stringify(RULES) })
    assert.deepEqual(await api.loadRulesets(), RULES)
    assert.deepEqual(await api.loadStructures(), STRUCT)
    assert.deepEqual(fetched, ['./data/structures.json'])
  })
})

describe('web-shim without a bundle (npm run web, or the bundle\'s fallback to the files)', () => {
  it('fetches the rulesets, structures and every monster def', async () => {
    const { api, fetched } = await shim(null)
    assert.deepEqual(await api.loadRulesets(), RULES)
    assert.deepEqual(await api.loadStructures(), STRUCT)
    assert.deepEqual(await api.loadMonsters(), [A, B])
    assert.deepEqual(fetched.sort(), Object.keys(FILES).sort())
  })
})

describe('web-shim: the Kalevanlinna map\'s stored land', () => {
  it('fetches a region\'s file and gives its bytes; one that is not there is an error, not an empty land', async () => {
    const { api } = await shim()
    const asked = []
    globalThis.fetch = async url => {
      asked.push(url)
      return url.endsWith('marsh.land') ? { ok: true, arrayBuffer: async () => new Uint8Array([31, 139, 8]).buffer } : { ok: false, status: 404 }
    }
    const bytes = await api.loadPocketLand('marsh')
    assert.ok(bytes instanceof Uint8Array)
    assert.deepEqual([...bytes], [31, 139, 8])
    await assert.rejects(api.loadPocketLand('strand'), /404/)
    assert.deepEqual(asked, ['./data/pocket/marsh.land', './data/pocket/strand.land'])
  })

  // (the browser holds a second request for a file back while a first is still
  // out, 20 s in Chromium: seen with a server that never answered the first)
  it('asked for again, it lets go of a request for the same file that is still out', async () => {
    const { api } = await shim(), signals = []
    globalThis.fetch = (url, { signal } = {}) => new Promise((_, no) => { signals.push(signal); signal?.addEventListener('abort', () => no(signal.reason)) })
    const first = api.loadPocketLand('marsh')
    api.loadPocketLand('strand')
    api.loadPocketLand('marsh')
    assert.deepEqual(signals.map(s => s?.aborted), [true, false, false])
    await assert.rejects(first, { name: 'AbortError' })
  })
})

describe('the Kalevanlinna map\'s save in a browser', () => {
  const KEY = 'dungeon-crawler-kaleva'
  const storage = (over = {}) => { const kept = {}; return { kept, getItem: k => kept[k] ?? null, setItem (k, v) { kept[k] = String(v) }, removeItem (k) { delete kept[k] }, ...over } }
  const page = async s => { const { api } = await shim(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...(typeof s === 'function' ? { get: s } : { value: s }) }); return api }

  it('is kept as it is, a text, under a name of its own', async () => {
    const s = storage(), api = await page(s)
    assert.equal(await api.loadKaleva(), null)
    await api.saveKaleva('{"half":')
    assert.deepEqual([s.kept, await api.loadKaleva()], [{ [KEY]: '{"half":' }, '{"half":'])
  })

  it('says so when the browser keeps nothing', async () => {
    const full = await page(storage({ setItem () { throw new Error('QuotaExceededError') } }))
    await assert.rejects(full.saveKaleva('{}'), /Quota/)
    assert.equal(await full.loadKaleva(), null)
    const shut = await page(() => { throw new Error('SecurityError') })
    await assert.rejects(shut.saveKaleva('{}'), /Security/)
    assert.equal(await shut.loadKaleva(), null)
  })

  it('is put aside under a second name', async () => {
    const s = storage(), api = await page(s)
    await api.asideKaleva()
    assert.deepEqual(s.kept, {}, 'there was none')
    await api.saveKaleva('broken'); await api.asideKaleva()
    assert.deepEqual(s.kept, { [`${KEY}-broken`]: 'broken' })
  })
})
