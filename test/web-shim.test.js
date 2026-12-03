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

afterEach(() => { for (const k of ['window', 'document', 'fetch', '__webData']) delete globalThis[k] })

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
