// The game's side of the piece worker (piece-worker.js): pieces asked for
// ahead of the player, made on another thread and taken in when they are
// ready. What a piece is depends on more than its place (its deal, the tale
// it carries: world.js pieceArgs), so an answer is kept under all it was
// asked with, and one the world no longer wants is simply never asked after.
//
//   ask(args)    have the piece made, unless it is on its way or here
//   take(args)   the piece if it has come, else null; given out once
//   open(args)   the same, unpacked a part at each call: null until it is whole
//   scout(world) have the next moves of the window gone through (scout.js),
//                unless that was done for the world as it is
//   walk(key)    what a scout found (world.js placeWalkable), else undefined
//   noteWalk     what the game found itself, kept with the scouts' answers
//   busy         how many are on their way
//   dead         true once the worker has failed: the caller makes its own
//
// Without a Worker (the tests, an old browser) or when it fails to load,
// everything falls back to pieces made on the spot, as before.
import { unpackSteps } from './piece-pack.js'
import { scoutNote, scoutMark } from './scout.js'
import { learnFacts } from './facts.js'

const KEEP = 32         // answers nobody has taken; the oldest go first
const KEEP_WALKS = 4000

export function makePieceSource(makeWorker) {
  const coming = new Map(), here = new Map()   // key -> id | the steps of its unpacking
  const walks = new Map()
  let worker = null, nextId = 1, scouted = null
  const source = { dead: false, get busy() { return coming.size }, ask, take, open, scout, walk: key => walks.get(key), noteWalk, close }
  const die = why => {
    if (source.dead) return
    source.dead = true
    coming.clear(); here.clear()
    try { worker?.terminate() } catch {}
    worker = null
    if (why) console.warn(`wilds: no piece worker (${why}); pieces are made on the game's own thread`)
  }
  try {
    worker = makeWorker()
    worker.onmessage = ({ data }) => {
      let key = null
      for (const [k, id] of coming) if (id === data.id) { key = k; break }
      if (key === null) return
      coming.delete(key)
      if (data.error) { die(data.error); return }
      for (const [k, ok] of data.walks ?? []) noteWalk(k, ok)
      learnFacts(data.facts ?? [])
      if (data.packed) hold(key, data.packed)
      for (const p of data.pieces ?? []) hold(JSON.stringify(p.args), p.packed)
    }
    worker.onerror = e => { e?.preventDefault?.(); die(e?.message || 'it did not load') }
    worker.onmessageerror = () => die('an answer could not be read')
  } catch (e) { die(e?.message ?? String(e)) }

  function hold(key, packed) {
    here.set(key, unpackSteps(packed))
    if (here.size > KEEP) here.delete(here.keys().next().value)
  }
  function noteWalk(key, ok) {
    if (walks.size >= KEEP_WALKS) walks.clear()
    walks.set(key, ok)
  }
  function scout(world) {
    const mark = `${world.seed}:${scoutMark(world)}`
    if (source.dead || mark === scouted || coming.has('scout')) return
    scouted = mark
    const id = nextId++
    coming.set('scout', id)
    worker.postMessage({ id, note: scoutNote(world) })
  }
  function ask(args) {
    const key = JSON.stringify(args)
    if (source.dead || coming.has(key) || here.has(key)) return
    const id = nextId++
    coming.set(key, id)
    worker.postMessage({ id, args })
  }
  function open(args) {
    if (!here.size) return null
    const key = JSON.stringify(args), step = here.get(key)?.next()
    if (!step?.done) return null
    here.delete(key)
    return step.value
  }
  function take(args) {
    const key = JSON.stringify(args)
    while (here.has(key)) { const piece = open(args); if (piece) return piece }
    return null
  }
  function close() { die(null) }
  return source
}

// The one source of the running game, made on first need. The web bundle
// names the worker's own bundle (tools/web-bundle.mjs); the files build and
// Electron load the module itself.
let shared = null
export function pieceSource() {
  if (typeof Worker === 'undefined') return null
  return shared ??= makePieceSource(() => {
    const baked = globalThis.__webData?.pieceWorker
    return new Worker(baked ? new URL(baked, document.baseURI) : new URL('./piece-worker.js', import.meta.url), { type: 'module' })
  })
}
