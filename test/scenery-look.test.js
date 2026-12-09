import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { LOOKS, DEFAULT_LOOK } from '../renderer/data/scenery.js'

const { lookFrom, benchQuery } = createRequire(import.meta.url)('../tools/monster-bench/argv.cjs')

// look.js reads the address once: each case gets a module of its own
let n = 0
async function lookAt(search) {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'location')
  if (search === undefined) delete globalThis.location
  else Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true })
  try {
    const m = await import(`../renderer/scenery/look.js?case=${n++}`)
    m.lookAsked()   // read the address now, while it is this case's
    return m
  } finally {
    if (had) Object.defineProperty(globalThis, 'location', had); else delete globalThis.location
  }
}

test('with no look in the address the game draws its default, the deep wood, and wants its tiles', async () => {
  for (const search of [undefined, '', '?foo=1', '?look=', '?look=nosuchlook', '?look=__proto__']) {
    const m = await lookAt(search)
    assert.equal(m.lookAsked(), false, String(search))
    assert.equal(m.activeLook(), DEFAULT_LOOK)
    assert.equal(m.wantsPictures(), true)
  }
  assert.equal(DEFAULT_LOOK, 'crossings')
})

test('?look= chooses a look, and only then are its tiles wanted', async () => {
  const m = await lookAt('?look=deepwood')
  assert.equal(m.lookAsked(), true)
  assert.equal(m.activeLook(), 'deepwood')
  assert.equal(m.wantsPictures(), true)
  // today asked for by name is still a look asked for: the switch key works
  const t = await lookAt('?look=today')
  assert.equal(t.lookAsked(), true)
  assert.equal(t.activeLook(), 'today')
})

test('the next look goes round every look and back', async () => {
  const m = await lookAt('?look=today')
  const seen = [m.activeLook()]
  for (let i = 0; i < Object.keys(LOOKS).length; i++) seen.push(m.nextLook())
  assert.deepEqual(seen.slice(0, -1), m.lookNames())
  assert.equal(seen.at(-1), 'today')
  assert.equal(m.setLook('nosuchlook'), 'today', 'an unknown name falls back to the address\'s')
  // with no look in the address an unknown name falls back to the default
  const d = await lookAt('')
  assert.equal(d.setLook('nosuchlook'), DEFAULT_LOOK)
})

test('Electron passes --look on as ?look=', () => {
  assert.equal(lookFrom(['electron', '.', '--look', 'menu']), 'menu')
  assert.equal(lookFrom(['electron', '.']), null)
  assert.equal(lookFrom(['electron', '.', '--look']), null)
  assert.equal(benchQuery(['electron', '.', '--look', 'menu']), 'look=menu')
  assert.ok(!benchQuery(['electron', '.']))
  // nothing but a plain name gets into the address
  assert.equal(lookFrom(['electron', '.', '--look', 'a&b=c']), null)
})
